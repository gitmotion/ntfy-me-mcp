import { describe, expect, it } from "vitest";
import { detectImageUrl } from "../src/utils/attachments.js";

describe("detectImageUrl (#27)", () => {
    it("returns undefined for empty text or text without URLs", () => {
        expect(detectImageUrl("")).toBeUndefined();
        expect(detectImageUrl("Just some plain text without any links")).toBeUndefined();
    });

    describe("markdown image syntax", () => {
        it("detects markdown image syntax ![alt](url)", () => {
            expect(
                detectImageUrl("Check out this image: ![Cute Cat](https://example.com/cat.jpg)")
            ).toBe("https://example.com/cat.jpg");
        });

        it("detects markdown image syntax with empty alt text", () => {
            expect(
                detectImageUrl("Photo: ![](https://example.com/cat.png)")
            ).toBe("https://example.com/cat.png");
        });

        it("detects markdown image syntax with title in quotes", () => {
            expect(
                detectImageUrl('![Diagram](https://example.com/diagram.png "System Architecture")')
            ).toBe("https://example.com/diagram.png");
        });

        it("detects markdown image without an extension (explicit markdown syntax)", () => {
            expect(
                detectImageUrl("![Dynamic Chart](https://example.com/api/chart?user=123&type=bar)")
            ).toBe("https://example.com/api/chart?user=123&type=bar");
        });

        it("ignores non-http(s) schemes in markdown images", () => {
            expect(
                detectImageUrl("![Local](file:///etc/passwd) and ![FTP](ftp://example.com/pic.png)")
            ).toBeUndefined();
        });
    });

    describe("bare image URLs", () => {
        it.each([
            ["https://example.com/photo.png", "https://example.com/photo.png"],
            ["https://example.com/photo.jpg", "https://example.com/photo.jpg"],
            ["https://example.com/photo.jpeg", "https://example.com/photo.jpeg"],
            ["https://example.com/animation.gif", "https://example.com/animation.gif"],
            ["https://example.com/photo.webp", "https://example.com/photo.webp"],
            ["http://insecure.example.com/photo.png", "http://insecure.example.com/photo.png"],
        ])("detects bare URL ending in %s", (input, expected) => {
            expect(detectImageUrl(`See ${input} for the full view`)).toBe(expected);
        });

        it("handles case-insensitive extensions (.PNG, .JPG)", () => {
            expect(
                detectImageUrl("View at https://example.com/banner.PNG")
            ).toBe("https://example.com/banner.PNG");
            expect(
                detectImageUrl("View at https://example.com/banner.JPG")
            ).toBe("https://example.com/banner.JPG");
        });

        it("preserves query string on bare image URLs", () => {
            expect(
                detectImageUrl("Image: https://example.com/cat.jpg?width=400&height=300&v=2#preview")
            ).toBe("https://example.com/cat.jpg?width=400&height=300&v=2#preview");
        });

        it("cleans trailing parenthesis from bare URL in markdown links", () => {
            expect(
                detectImageUrl("Link: [cat photo](https://example.com/cat.png)")
            ).toBe("https://example.com/cat.png");
        });
    });

    describe("non-image URLs ignored", () => {
        it.each([
            "https://example.com/index.html",
            "https://example.com/document.pdf",
            "https://example.com/archive.zip",
            "https://example.com/api/status",
            "https://example.com/search?q=cat.png", // query has .png but pathname does not
            "https://example.com/cat.png/view",     // .png is part of directory, not file extension
        ])("ignores non-image URL %s", (url) => {
            expect(detectImageUrl(`Check this out: ${url}`)).toBeUndefined();
        });
    });

    // Lower case, as every browser does: "xn--mnchen-psa.de" for "MÜNCHEN.de" doesn't exist (#82).
    it("finds the host of an image written in capitals", () => {
        const image = "https://MÜNCHEN.de/Bild_ä.png";

        expect(detectImageUrl(`![s](${image})`)).toBe("https://xn--mnchen-3ya.de/Bild_%C3%A4.png");
        expect(detectImageUrl(`See ${image}`)).toBe("https://xn--mnchen-3ya.de/Bild_%C3%A4.png");
    });

    // Encoding a host that can't exist must not make a folder the host (#82).
    it.each([
        "https://ä%.com/evil.example/a.png",
        "https://höst%s.de/evil.example/a.png",
        "https://mün%20chen.de/evil.example/a.png",
        "https://xn--ä.com/evil.example/a.png",
        "https://אa.com/evil.example/a.png",
        "https://@/evil.example/a.png",
        "https://@//evil.example/a.png",
        "https://:@/@evil.example/a.png",
    ])("never takes a folder for the host of an image: %s", (image) => {
        for (const text of [`![s](${image})`, `![s][1]\n\n[1]: ${image}`, `See ${image}`, `See <${image}>`]) {
            expect(detectImageUrl(text)).toBeUndefined();
        }
    });

    // Longer than any host can be. Browsers still take it for the host.
    it.each([`${"a".repeat(50)}.`.repeat(5) + "com", ".".repeat(256)])("keeps the host of an image, however long it is", (host) => {
        const image = `https://${host}/evil.example/a.png`;
        for (const text of [`![s](${image})`, `![s](<${image}>)`, `![s][1]\n\n[1]: ${image}`, `See ${image}`, `See <${image}>`]) {
            expect(new URL(detectImageUrl(text) ?? "https://none.example").hostname).not.toBe("evil.example");
        }
    });

    it("keeps parentheses inside a markdown image link", () => {
        expect(detectImageUrl("![logo](https://example.com/Logo_(2026).png)")).toBe(
            "https://example.com/Logo_(2026).png"
        );
    });

    it.each([
        "http://192.168.1.20/cam.jpg", // a phone at home can load it
        "https://127.example.com/a.png",
        "https://127a.example.com/a.png",
        "https://notlocalhost.example/a.png",
        "https://my.notlocalhost/a.png",
        "http://[2001:db8::1]/a.png",
        "http://[::ffff:c0a8:114]/a.png", // 192.168.1.20
        "https://example.com/a.png?next=/logo.svg",
    ])("attaches %s", (url) => {
        expect(detectImageUrl(`![a](${url})`)).toBe(url);
    });

    // ntfy answers 400 unless the link starts with a lowercase http(s)://.
    it.each(["HTTPS://Example.com/a.png", "![a](HTTPS://Example.com/a.png)"])("normalizes %s", (text) => {
        expect(detectImageUrl(text)).toBe("https://example.com/a.png");
    });

    it.each([
        ["https://example.com/1.html,https://example.com/2.png", "https://example.com/2.png"],
        ['{"img":"https://example.com/a.png","ok":true}', "https://example.com/a.png"],
        ["见 https://example.com/a.png。", "https://example.com/a.png"],
        ["https://example.com/_static/__shot__.png", "https://example.com/_static/__shot__.png"],
        ["**Chart: https://example.com/a.png**", "https://example.com/a.png"],
        ["See https://example.com/a,b.png, then rerun", "https://example.com/a,b.png"],
        ["Loading https://example.com/a,b.png...", "https://example.com/a,b.png"],
        ["See https://example.com/image/width=800,quality=75/a.png.", "https://example.com/image/width=800,quality=75/a.png"],
        ["Chart: https://example.com/2026,Q4/chart.png", "https://example.com/2026,Q4/chart.png"],
        ["https://example.com/a;b.png", "https://example.com/a;b.png"],
        ["https://example.com/スクショー.png", "https://example.com/%E3%82%B9%E3%82%AF%E3%82%B7%E3%83%A7%E3%83%BC.png"],
    ])("finds the whole image link in %s (#78)", (text, url) => {
        expect(detectImageUrl(text)).toBe(url);
    });

    it.each([
        ["Ran `curl https://example.com/a.png`. Result: https://example.com/a.png", "https://example.com/a.png"],
        ["https://example.com/a.png from `curl https://example.com/a.png`", "https://example.com/a.png"],
        ["[`https://example.com/a.png`](https://example.com/a.png)", "https://example.com/a.png"],
        ["https://example.com/1.png https://example.com/2.png `https://example.com/1.png`", "https://example.com/1.png"],
        ["`https://example.com/1.png` https://example.com/2.png", "https://example.com/2.png"],
        ["`https://example.com/1.png` `https://example.com/1.png`", undefined],
    ])("attaches an image that also stands outside code: %s (#78)", (text, url) => {
        expect(detectImageUrl(text)).toBe(url);
    });

    it("supports reference-style markdown images", () => {
        expect(detectImageUrl("![chart][1]\n\n[1]: https://example.com/chart.png")).toBe(
            "https://example.com/chart.png"
        );
    });

    it.each([
        "`![cat](https://example.com/cat.png)`",
        "```\ncurl -O https://example.com/cat.png\n```",
        "    https://example.com/indented-code.png",
    ])("ignores images inside code: %j", (text) => {
        expect(detectImageUrl(text)).toBeUndefined();
    });

    it.each([
        "![cat](https://alice:SECRET@example.com/cat.png)",
        "https://alice:SECRET@example.com/cat.png",
        "![cat](http://localhost:3000/cat.png)",
        "http://localhost:3000/cat.png",
        "http://127.0.0.1/cat.png",
        "http://app.localhost/cat.png",
        "![cat](http://localhost./cat.png)",
        "![cat](http://app.localhost./cat.png)",
        "![cat](http://nas/cat.png)",
        "![cat](http://0.0.0.0/cat.png)",
        "![cat](http://[::1]/cat.png)",
        "![cat](http://[::ffff:127.0.0.1]/cat.png)",
        "![cat](http://localhost../cat.png)",
        "![cat](http://[::ffff:0.0.0.0]/cat.png)",
        "![CI](https://example.com/actions/badge.SVG?branch=main)",
        "https://alice@example.com/cat.png",
        "https://xn--ä.com/example.org/cat.png",
        "https://example.com/logo.svg",
        "![CI](https://example.com/actions/badge.svg)",
        "example.com/cat.png",
        "![cat](/cat.png)",
    ])("never picks %s, and moves on to the next image", (url) => {
        expect(detectImageUrl(`${url} text`)).toBeUndefined();
        expect(detectImageUrl(`${url} then https://example.com/next.png`)).toBe("https://example.com/next.png");
    });

    it.each(["![", "![](", "[![a]("])("stays fast on a hostile message of %j", (part) => {
        // Three times as long as any message it gets: a longer one is sent without its image.
        const message = part.repeat(12_000 / part.length);
        const start = performance.now();
        detectImageUrl(message);

        // Under 0.5 s, also with coverage on; a cubic pattern takes more than 10 s.
        expect(performance.now() - start).toBeLessThan(4_000);
    });

    describe("multiple images (first wins)", () => {
        it("picks the first markdown image when multiple markdown images exist", () => {
            const text = "![first](https://example.com/1.png) and ![second](https://example.com/2.png)";
            expect(detectImageUrl(text)).toBe("https://example.com/1.png");
        });

        it("picks the first bare image URL when multiple bare URLs exist", () => {
            const text = "See https://example.com/first.jpg and https://example.com/second.png";
            expect(detectImageUrl(text)).toBe("https://example.com/first.jpg");
        });

        it("prioritizes markdown image syntax over earlier bare image URLs", () => {
            const text = "Bare url: https://example.com/bare.jpg and markdown: ![md](https://example.com/md.png)";
            expect(detectImageUrl(text)).toBe("https://example.com/md.png");
        });
    });
});
