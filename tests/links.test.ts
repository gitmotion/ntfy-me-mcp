import { describe, expect, it } from "vitest";
import { isSameLink, readLinks } from "../src/utils/links.js";

// Links as people write them. Several hold characters that sentences use too.
const LINKS = [
    "https://example.com",
    "https://example.com/",
    "https://example.com/run/5",
    "https://github.com/gitmotion/ntfy-me-mcp/pull/77#issuecomment-1",
    "https://ci.example.com:8443/job/api/12/console?raw=1&full=true",
    "https://example.com/a_b_c/__init__.py",
    "https://example.com/~user/file-name.tar.gz",
    "https://en.wikipedia.org/wiki/Rust_(programming_language)",
    "https://www.google.com/maps/@48.8566,2.3522,15z",
    "https://res.cloudinary.com/demo/image/upload/w_400,h_300/sample",
    "https://fr.wikipedia.org/wiki/Élysée",
    "https://www.münchen.de/rathaus",
    "https://ja.wikipedia.org/wiki/東京",
    "https://grafana.example.com/d/abc/x?var-host=a,b&from=now-6h",
    "https://example.com/app;jsessionid=1A2B",
    "https://example.com/#!/runs/12",
    "https://example.com/list?filter[state]=open",
    "https://jira.example.software/browse/AB-12",
    "http://192.168.1.20:3000/d/x",
    "https://example.com/p?q=%22a%20b%22",
    "https://web.archive.org/web/2020/https://example.com/x",
    "https://example.com/it's/ok",
];

// What stands before and after a link in real messages.
const SURROUNDINGS: [name: string, before: string, after: string][] = [
    ["nothing", "", ""],
    ["a sentence", "See ", " for details"],
    ["the end of a sentence", "See ", "."],
    ["a comma", "See ", ", then rerun"],
    ["a question", "Did you see ", "?"],
    ["an exclamation", "Look at ", "!"],
    ["a colon", "At ", ": 3 failures"],
    ["a semicolon", "At ", "; retrying"],
    ["an ellipsis", "Loading ", "..."],
    ["parentheses", "(see ", ")"],
    ["parentheses and a period", "(see ", ")."],
    ["square brackets", "[", "]"],
    ["angle brackets", "<", ">"],
    ["double quotes", 'at "', '"'],
    ["single quotes", "at '", "'"],
    ["curly quotes", "at “", "”"],
    ["guillemets", "at « ", " »"],
    ["bold", "**", "**"],
    ["bold and a colon", "**", "**: failed"],
    ["italic with *", "*", "*"],
    ["italic with _", "_", "_"],
    ["strikethrough", "~~", "~~"],
    ["inline code", "run `", "` now"],
    ["a markdown link", "[the run](", ")"],
    ["a markdown link with a title", "[the run](", ' "CI")'],
    ["a markdown link and a period", "See [the run](", ")."],
    ["a markdown link in parentheses", "([run](", "))"],
    ["a list", "- a\n- ", "\n- b"],
    ["a table", "| run | ok |\n|---|---|\n| ", " | yes |"],
    ["a table without spaces", "|run|ok|\n|---|---|\n|", "|yes|"],
    ["a code block", "```\ncurl ", "\n```"],
    ["JSON", '{"url": "', '", "ok": true}'],
    ["JSON without spaces", '{"url":"', '","ok":true}'],
    ["JSON inside JSON", '{\\"url\\":\\"', '\\",\\"ok\\":true}'],
    ["a Python dict", "{'url': '", "', 'ok': True}"],
    ["a Python dict without spaces", "{'url':'", "','ok':True}"],
    ["an HTML link", '<a href="', '">run</a>'],
    ["HTML text", "<b>", "</b>"],
    ["escaped HTML", "&lt;a href=&quot;", "&quot;&gt;run&lt;/a&gt;"],
    ["a Slack link", "<", "|the run>"],
    ["a setting", "url=", " status=1"],
    ["a dash", "", "—failed"],
    ["an arrow", "", "→done"],
    ["an emoji", "", "✅"],
    ["a footnote", "See [1].\n\n[1]: ", ""],
    ["a footnote mark", "See ", "[^1] for details"],
    ["a log line", "[INFO]: ", ", took 3 s"],
    ["a line break", "Run:\n", "\nDone"],
    ["Chinese punctuation", "请看", "，谢谢"],
    ["a Chinese full stop", "请看 ", "。"],
    ["Chinese parentheses", "（", "）"],
    ["Japanese brackets", "「", "」"],
    ["a glued Japanese word", "", "を見てください"],
    ["a glued Korean ending", "", "으로 이동"],
    ["Arabic punctuation", "انظر ", "، شكرا"],
];

const asRead = (link: string) => decodeURI(new URL(link).href);
const linksIn = (text: string) => [...readLinks(text)].map(asRead);

describe("readLinks (#78)", () => {
    it.each(SURROUNDINGS)("reads every link whole in %s", (_name, before, after) => {
        // "東京を見て": nothing tells where the name in the link ends and the sentence goes on.
        const gluesTwoWords = (link: string) => /^[を으]/.test(after) && link.endsWith("東京");
        const links = LINKS.filter((link) => !gluesTwoWords(link));

        expect(links.map((link) => linksIn(before + link + after))).toEqual(links.map((link) => [asRead(link)]));
    });

    it.each([
        ["joined by commas", "https://example.com/1,https://example.com/2", ["https://example.com/1", "https://example.com/2"]],
        ["joined by semicolons and bars", "https://a.io/1;https://a.io/2|https://a.io/3", ["https://a.io/1", "https://a.io/2", "https://a.io/3"]],
        ["in one JSON object", '{"a":"https://a.io/1","b":"https://a.io/2"}', ["https://a.io/1", "https://a.io/2"]],
        ["as a link's text and target", "[https://a.io/1](https://a.io/2)", ["https://a.io/1", "https://a.io/2"]],
        ["with an arrow between", "https://a.io/1→https://a.io/2", ["https://a.io/1", "https://a.io/2"]],
    ])("separates links %s", (_name, text, links) => {
        expect(linksIn(text)).toEqual(links);
    });

    it.each([
        ["https://example.com/my\\_file", "https://example.com/my_file"],
        ["https://example.com/i?a=1&amp;b=2", "https://example.com/i?a=1&b=2"],
        ["![a](https://example.com/i?a=1&#x26;b=2)", "https://example.com/i?a=1&b=2"],
        ['{"url":"https://example.com/i?a=1\\u0026b=2"}', "https://example.com/i?a=1&b=2"],
        ["GET https://example.com/run\\nDone", "https://example.com/run"],
        ["https://example.com/a[1].png", "https://example.com/a%5B1%5D.png"],
        ["https://www.münchen.de/rathaus", "https://www.xn--mnchen-3ya.de/rathaus"],
    ])("undoes and applies escapes: %s", (text, link) => {
        expect([...readLinks(text)]).toEqual([link]);
    });

    // The target of a markdown link ends at its closing mark, whatever is in it.
    it.each([
        ["[a](https://example.com/hi!)", "https://example.com/hi!"],
        ["[a](https://example.com/c.png?)", "https://example.com/c.png?"],
        ["[a](https://example.com/cat*)", "https://example.com/cat*"],
        ["[a]( https://example.com/x )", "https://example.com/x"],
        ["[a](<https://example.com/my file>)", "https://example.com/my%20file"],
        ["[1]: <https://example.com/my file>", "https://example.com/my%20file"],
        ['![c](https://example.com/c?d={"a":"b"})', "https://example.com/c?d=%7B%22a%22:%22b%22%7D"],
        ['https://example.com/c?d={"a":"b"}', "https://example.com/c?d=%7B%22a%22:%22b%22%7D"],
    ])("reads %s to its end", (text, link) => {
        expect([...readLinks(text)]).toEqual([link]);
    });

    it.each([
        "https://en.wikipedia.org/wiki/Michelson–Morley_experiment",
        "https://ja.wikipedia.org/wiki/レオナルド・ダ・ヴィンチ",
        "https://ca.wikipedia.org/wiki/Paral·lel",
        "https://fa.wikipedia.org/wiki/نیم\u200cفاصله",
        "https://hi.wikipedia.org/wiki/हिन्दी",
        "https://example.com/日本.png",
        "https://example.com/JR東日本/route",
        "https://api.example.com/users/{id}/keys",
    ])("keeps the name in %s", (link) => {
        expect(linksIn(`See ${link}.`)).toEqual([asRead(link)]);
    });

    it.each(["", "no links", "example.com/x", "www.example.com", "ftp://example.com/x", "a@example.com"])(
        "finds nothing in %j",
        (text) => {
            expect([...readLinks(text)]).toEqual([]);
        }
    );

    it.each(["http://", "http://a.co,", "http://a.co/(", "http://a.co/&amp;", "http://a.co/\\_", "http://a.co/東", "](<http://a.co "])(
        "stays fast on 160 KB of %j",
        (part) => {
            const text = part.repeat(Math.ceil(160_000 / part.length));
            const start = performance.now();
            for (const link of readLinks(text)) {
                expect(link).toBeTruthy();
            }

            // About 0.1 s; anything quadratic takes minutes.
            expect(performance.now() - start).toBeLessThan(2_000);
        }
    );
});

describe("isSameLink", () => {
    it.each([
        ["https://example.com/a[1].png", "https://example.com/a%5B1%5D.png", true],
        ["https://Example.com", "https://example.com/", true],
        ["https://example.com/日本", "https://example.com/%E6%97%A5%E6%9C%AC", true],
        ["https://example.com/a", "https://example.com/a?b", false],
        ["https://example.com/a", "https://example.org/a", false],
        ["https://", "https://", false],
    ])("%s and %s: %s", (link, otherLink, same) => {
        expect(isSameLink(link, otherLink)).toBe(same);
    });
});
