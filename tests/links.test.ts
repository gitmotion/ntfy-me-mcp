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
    "https://api.example.com/items?fields=id,name",
    "https://en.wikipedia.org/wiki/Paris,_Texas",
    "https://en.wikipedia.org/wiki/Rock_'n'_Roll",
    "https://en.wikipedia.org/wiki/C♯_(musical_note)",
    "https://github.com/x/y/blob/main/app/[id]/page.tsx",
    "https://github.com/x/y/tree/main/app/[slug]",
    "https://x.com/some_user_",
    "https://my_site.example.com/~",
    "https://web.archive.org/web/*/https://example.com",
    "https://res.cloudinary.com/demo/image/upload/w_400,h_300,c_fill/x.jpg",
    "https://kibana.example.com/app#/discover?_g=(time:(from:now-15m,to:now))",
    "https://git.example.com/?p=x.git;a=commit;h=abc",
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
    ["a phrase in bold", "**Deploy done: ", "**"],
    ["a phrase in bold with a period", "**Visit ", ".**"],
    ["bold and a glued note", "**", "**(3 failures)"],
    ["bold and a glued word", "**", "**(flaky)"],
    ["bold italic", "***", "***"],
    ["a phrase in italic with *", "*See ", "*"],
    ["a phrase in italic with _", "_See ", "_"],
    ["a phrase in bold with _", "__See ", "__"],
    ["a sentence in italic with _", "_See ", "._"],
    ["italic with a name in it", "_See my_file at ", "_"],
    ["a name with _ before it", "my_file: ", ""],
    ["a loose _ before it", "a _ b ", ""],
    ["an unclosed _ on the line before", "_a\n", ""],
    ["a home folder before it", "cd ~/x; curl ", ""],
    ["a struck phrase", "~~old ", "~~"],
    ["quotes in italic", "_'", "'_"],
    ["curly quotes in italic", "_‘", "’_"],
    ["a star for a note", "", "* (expires)"],
    ["a glued note", "", "(expires today)"],
    ["a possessive", "Check ", "'s status page"],
    ["a curly possessive", "Check ", "’s status page"],
    ["an en dash", "", "–up"],
    ["a CSV cell", "1,", ",failed"],
    ["a cell between semicolons", "1;", ";failed"],
    ["log fields", "url=", ",status=500"],
    ["log fields with semicolons", "url=", ";status=500"],
    ["a loose object", "{url:", ",status:500}"],
    ["a command", "curl ", ";echo done"],
    ["a pipe", "curl ", "|jq ."],
    ["a quoted argument", "curl '", "' -H 'x: y'"],
    ["a subshell", "$(curl ", ")"],
    ["a Turkish ending", "", "'da hata var"],
    ["a contraction", "", "'ll be down"],
    ["one star and a glued note", "*", "*(flaky)"],
    ["one star and a colon", "*", "*:failed"],
    ["BBCode", "[url]", "[/url]"],
    ["a citation", "As ", "[1] says"],
    ["two citations", "As ", "[1][2]."],
    ["AsciiDoc", "", "[the run]"],
    ["org mode", "[[", "][the run]]"],
    ["a phrase in a Python dict", "{'msg':'failed at ", "','ok':True}"],
    ["a tuple", "('", "', 200)"],
    ["HTML with single quotes", "<a href='", "'>run</a>"],
    ["HTML without quotes", "<a href=", ">run</a>"],
    ["escaped single quotes", "href=&#39;", "&#39;"],
    ["escaped tags", "&lt;b&gt;", "&lt;/b&gt;"],
    ["a line break in JSON", '{"msg":"See ', '\\nDone"}'],
    ["a terminal colour", "\u001b[31m", "\u001b[0m"],
    ["a glued Japanese word", "", "を見てください"],
    ["a glued Korean ending", "", "으로 이동"],
    ["Arabic punctuation", "انظر ", "، شكرا"],
];

/**
 * Where nothing in the text can tell: a name glued to the next word, and a row or fields separated by a
 * character that the link has too.
 */
function isUndecidable(before: string, link: string, after: string): boolean {
    return (
        (/^[を으]/.test(after) && /(?:東京|[_~])$/.test(link)) ||
        (before === "1," && /,(?!to:)/.test(link)) ||
        (/^(?:1;|url=|<a href=)$/.test(before) && /;\w+=/.test(link))
    );
}

const asRead = (link: string) => decodeURI(new URL(link).href);
const linksIn = (text: string) => [...readLinks(text)].map(asRead);

describe("readLinks (#78)", () => {
    it.each(SURROUNDINGS)("reads every link whole in %s", (_name, before, after) => {
        const links = LINKS.filter((link) => !isUndecidable(before, link, after));

        expect(links.map((link) => linksIn(before + link + after))).toEqual(links.map((link) => [asRead(link)]));
    });

    it.each([
        ["joined by commas", "https://example.com/1,https://example.com/2", ["https://example.com/1", "https://example.com/2"]],
        ["joined by commas, with a query", "https://a.io/?a=1,https://a.io/2", ["https://a.io/?a=1", "https://a.io/2"]],
        ["joined by semicolons and bars", "https://a.io/1;https://a.io/2|https://a.io/3", ["https://a.io/1", "https://a.io/2", "https://a.io/3"]],
        ["in one JSON object", '{"a":"https://a.io/1","b":"https://a.io/2"}', ["https://a.io/1", "https://a.io/2"]],
        ["as a link's text and target", "[https://a.io/1](https://a.io/2)", ["https://a.io/1", "https://a.io/2"]],
        ["with an arrow between", "https://a.io/1→https://a.io/2", ["https://a.io/1", "https://a.io/2"]],
        ["one in brackets after the other", "https://a.io/1(https://a.io/2)", ["https://a.io/1", "https://a.io/2"]],
        ["with a Japanese word between", "https://a.io/1とhttps://a.io/2.png", ["https://a.io/1", "https://a.io/2.png"]],
        ["with a middle dot between", "https://a.io/1・https://a.io/2", ["https://a.io/1", "https://a.io/2"]],
        ["with the scheme doubled", "https://https://a.io/1", ["https://a.io/1"]],
        ...[",", ";", "→", "，", "、", '"', "|"].map((mark): [string, string, string[]] => [
            `in the same angle brackets, with ${mark}`,
            `<https://a.io/1${mark}http://a.io/2>`,
            ["https://a.io/1", "http://a.io/2"],
        ]),
    ])("separates links %s", (_name, text, links) => {
        expect(linksIn(text)).toEqual(links);
    });

    it.each([
        ["https://example.com/my\\_file", "https://example.com/my_file"],
        ["https://example.com/run\\-5\\.", "https://example.com/run-5"],
        ["https://my\\-site\\.example\\.com/x", "https://my-site.example.com/x"],
        ["https://example.com/i?a=1&amp;b=2", "https://example.com/i?a=1&b=2"],
        ["https://example.com/i?a=1&copy=2", "https://example.com/i?a=1&copy=2"],
        ["https://example.com/i?a=1&nosuch;b", "https://example.com/i?a=1&nosuch"],
        ["https://example.com/it&#39;s/ok", "https://example.com/it's/ok"],
        ["https://fr.wikipedia.org/wiki/L&#39;amour", "https://fr.wikipedia.org/wiki/L'amour"],
        ['{"url":"https://fr.wikipedia.org/wiki/L\\u0027amour"}', "https://fr.wikipedia.org/wiki/L'amour"],
        ["https://example.com/x&nbsp;now", "https://example.com/x"],
        ["https://example.com/x&NonBreakingSpace", "https://example.com/x&NonBreakingSpace"],
        ["https://example.com/x&DownArrow;now", "https://example.com/x"],
        ["![a](https://example.com/i?a=1&#x26;b=2)", "https://example.com/i?a=1&b=2"],
        ['{"url":"https://example.com/i?a=1\\u0026b=2"}', "https://example.com/i?a=1&b=2"],
        ['{"url":"https://example.com/i?a\\u003D1"}', "https://example.com/i?a=1"],
        ['{"html":"\\u003ca href=https://example.com/x\\u003e"}', "https://example.com/x"],
        ['{"url":"https://ja.wikipedia.org/wiki/\\u6771\\u4eac"}', "https://ja.wikipedia.org/wiki/%E6%9D%B1%E4%BA%AC"],
        ["C:\\https://example.com/x\\y", "https://example.com/x"],
        ["GET https://example.com/run\\nDone", "https://example.com/run"],
        ["https://example.com/a[1].png", "https://example.com/a%5B1%5D.png"],
        ["https://www.münchen.de/rathaus", "https://www.xn--mnchen-3ya.de/rathaus"],
        ["https://MÜNCHEN.de/x", "https://xn--mnchen-3ya.de/x"],
        ["https://mu\u0308nchen.de/x", "https://xn--mnchen-3ya.de/x"],
        ["http://[2001:db8::1]:8080/x", "http://[2001:db8::1]:8080/x"],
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
        ["[a](<https://example.com/a\\>b>)", "https://example.com/a%3Eb"],
        ["[a](<https://example.com/x\nand more>)", "https://example.com/x"],
        ["[a](https://example.com/a\\)b.png)", "https://example.com/a)b.png"],
        ["[a](https://example.com/a\\(b.png)", "https://example.com/a(b.png"],
        ["[a](https://example.com/a_(b)_c) and (d)", "https://example.com/a_(b)_c"],
        ["[a](https://example.com/hi! 'title')", "https://example.com/hi!"],
        ["[a](https://example.com/x, see", "https://example.com/x"],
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
        "https://example.com/4×4",
        "https://example.com/C♯",
        "https://example.com/A♭",
        "https://example.com/wiki/It’s_a_trap",
        "https://example.com/a,b.png",
        "https://example.com/a,b,c.png",
        "https://example.com/a;b.png",
        "https://example.com/it's.png",
        "https://example.com/before–after.png",
        "https://example.com/スクリーンショット.png",
        "https://example.com/サーバー/status",
        "https://example.com/レポート2026年Q4.png",
        "https://example.com/2026,Q4/chart.png",
        "https://example.com/7,114884,30245,title.html",
        "https://example.com/gridpoints/TOP/31,80/forecast",
        "https://example.com/cdn-cgi/image/width=800,quality=75/photo",
        "https://example.com/place/St,+London",
        "https://example.com/place/St,%20London",
        "https://example.com/x#a,b",
        "https://example.com/wiki/O'Brien",
        "https://example.com/wiki/2024–2025",
        "https://example.com/wiki/君を忘れない",
        "http://[::ffff:1.2.3.4]/x",
        "https://example.com/maps/@-33.8,-151.2,4z",
        "https://example.com/a東京?b",
        "https://example.com/a東京#b",
        "https://example.com/?a東京=b",
        "https://example.com/?a東京&b",
        "https://example.com/a東京_b",
        "https://example.com/a東京-b",
        "https://example.com/a東京%20b",
        "https://example.com/JR東日本2/route",
        "https://example.com/aที่นี่/b",
        // Every kind of file that a name with a comma can end in, and a long name.
        ...["png", "jpg", "jpeg", "gif", "webp", "svg", "htm", "html", "pdf", "PNG"].map((type) => `https://example.com/a,b.${type}`),
        `https://example.com/a,${"long-name-".repeat(9)}.png`,
        // What can follow a short ending after an apostrophe, if the link goes on.
        ...["/ok", "?a=1", "#a", "=1", "&a=1", "%20ok", "+ok", "-ok", "_ok", "'ok/x"].map((rest) => `https://example.com/it's${rest}`),
        // A French or Italian article or pronoun, joined to its word (#82).
        "https://fr.wikipedia.org/wiki/L'amour",
        "https://fr.wikipedia.org/wiki/L’amour",
        "https://fr.wikipedia.org/wiki/Aujourd'hui",
        "https://fr.wikipedia.org/wiki/Robe_d'été",
        "https://example.com/Ce_qu'elle",
        "https://fr.wikipedia.org/wiki/Mer-d'huile",
        "https://fr.wikipedia.org/wiki/L'yeuse",
        ...["ète", "êtra", "ère", "âme", "île", "ïambe", "ôter", "œuvre", "über"].map((word) => `https://example.com/l'${word}`),
        "https://it.wikipedia.org/wiki/Commedia_dell'arte",
        ...["dall'alto", "nell'acqua", "sull'isola", "jusqu'ici", "lorsqu'elle", "puisqu'elle", "presqu'île", "quelqu'une"].map((name) => `https://example.com/${name}`),
        "https://example.com/?title=L'amour",
        "https://example.com/l'eau",
        // Brackets that end a parameter (#82).
        "https://example.com/api?ids[]",
        "https://example.com/api?sort=up&ids[]",
        "https://example.com/api?ids=[1]",
        "https://example.com/api?ids=[1]&sort=[2]",
        "https://example.com/list?ids[]=[1]",
    ])("keeps the name in %s", (link) => {
        expect(linksIn(`See ${link}.`)).toEqual([asRead(link)]);
    });

    it.each([
        ["Thai", "ดู"],
        ["Lao", "ເບິ່ງ"],
        ["Khmer", "មើល"],
        ["Burmese", "ကြည့်"],
        ["Chinese", "查看"],
        ["Katakana", "テスト"],
        ["an override of the text direction", "\u202Egnp.exe"],
        ["an isolate", "\u2066x"],
        ["a direction mark", "\u200Fx"],
        ["an invisible space", "\u200Bx"],
        ["a byte order mark", "\uFEFFx"],
        ["a word joiner", "\u2060x"],
        ["a soft hyphen", "\u00ADx"],
        ["an Arabic letter mark", "\u061Cx"],
        ["a wave dash", "〜x"],
        ["a horizontal bar", "―x"],
        ["a middle dot before a space", "· next"],
        ["a Japanese particle", "をご覧ください"],
        ["a control character", "\u0007x"],
        ["another link in brackets", "(https://a.io/2)"],
        ["a date in the next cell", ",2026/12/22"],
        ["a file in a longer row", ",build.log,3"],
        ["a report in a longer row", ",report.pdf,3"],
        ["a link in the next cell", ",https://a.io/b.png"],
        ["not available in the next cell", ",N/A"],
        ["a version in the next cell", ",v1.2"],
    ])("ends a link at %s", (_name, after) => {
        expect(linksIn(`https://example.com/run${after}`)[0]).toBe("https://example.com/run");
        expect(linksIn(`https://example.com/${after}`)[0]).toBe("https://example.com/");
    });

    it.each([
        ["https://example.com/run[logs]", "https://example.com/run"],
        ["https://example.com/Rust_(lang)[flaky]", "https://example.com/Rust_(lang)"],
        ["https://example.com/docs/をご覧ください", "https://example.com/docs/"],
        ["**https://example.com/run**failed", "https://example.com/run"],
        ["请打开https://example.com/run/12查看详情，附件report.pdf", "https://example.com/run/12"],
        ["https://example.com/run/12で失敗しました。画像はerror.pngです", "https://example.com/run/12"],
        ["https://example.com/run/12,failed→report.html", "https://example.com/run/12"],
        ["https://example.com/run/12[]", "https://example.com/run/12"],
        ["https://example.com/list?ids[]=1[]", "https://example.com/list?ids[]=1"],
        ["https://example.com/list?page[the_log]", "https://example.com/list?page"],
        ["url: https://example.com/x?a=1,status: 500", "https://example.com/x?a=1"],
        ["_See https://example.com/title,1.html_", "https://example.com/title,1.html"],
        ["https://example.com/v1.5,failed", "https://example.com/v1.5"],
        ["__See https://example.com/x_ now", "https://example.com/x_"],
        ["https://example.com/?a=1,", "https://example.com/?a=1"],
        // Quotes that are escaped end a link too, whatever file name follows (#82).
        ["&#39;https://example.com/run/12&#39;,&#39;a.png&#39;", "https://example.com/run/12"],
        ["https://example.com/run/12,&#39;a.png&#39;", "https://example.com/run/12"],
        ["&quot;https://example.com/run/12&quot;,&quot;a.png&quot;", "https://example.com/run/12"],
        ["{\\'a\\':\\'https://example.com/run/12\\',\\'b\\':\\'a.png\\'}", "https://example.com/run/12"],
        // The next field has the same mark with the same space, not only the same mark (#82).
        ["Link: https://example.com/?var-host=a,b:c", "https://example.com/?var-host=a,b:c"],
        ["Dashboard: https://example.com/?var-host=web,db:9100", "https://example.com/?var-host=web,db:9100"],
        ["url:https://example.com/x?a=1,status:500", "https://example.com/x?a=1"],
        // In a path, the same mark is enough: a comma there is rarely part of the link.
        ["Link: https://example.com/run/12,file:report.pdf", "https://example.com/run/12"],
        ["url = https://example.com/run/12,img=a.png", "https://example.com/run/12"],
        ["URL: https://example.com/run/12;report:a.pdf", "https://example.com/run/12"],
        // BBCode, also behind a parameter without a value.
        ["[url]https://example.com/x?t=[/url]", "https://example.com/x?t="],
        ["https://example.com/run查看,&#39;a.png&#39;", "https://example.com/run"],
        ["url = https://example.com/x?a=1,status = 500", "https://example.com/x?a=1,status"],
        // Angle brackets show where a link ends (#82).
        ["<https://example.com/a,b>", "https://example.com/a,b"],
        ["<HTTPS://example.com/a,b>", "https://example.com/a,b"],
        ["<https://example.com/a,b>; rel=next", "https://example.com/a,b"],
        ["<https://example.com/hi!>", "https://example.com/hi!"],
        ["<https://example.com/run[1]>", "https://example.com/run[1]"],
        ["<https://example.com/a,failed|the run>", "https://example.com/a"],
        ["<https://example.com/a|run>", "https://example.com/a"],
        ["<https://web.archive.org/web/2020/https://example.com/a,b>", "https://web.archive.org/web/2020/https://example.com/a,b"],
        ["<https://example.com/login?next=https://example.com/hi!>", "https://example.com/login?next=https://example.com/hi!"],
        ["x <https://example.com/a,b and y> 1", "https://example.com/a"],
        // A short word after an apostrophe that is no such article.
        ["https://example.com/x's page", "https://example.com/x"],
        ["https://example.com/x'e git", "https://example.com/x"],
        ["https://example.com/x'in sonucu", "https://example.com/x"],
        ["https://example.com/x'den sonra", "https://example.com/x"],
        ["https://example.com/run'daki hata", "https://example.com/run"],
        ["https://example.com/run'inden", "https://example.com/run"],
        // Longer than a quick look: the text before a link, and what stands in brackets behind it.
        [`_${"See ".repeat(60)}https://example.com/x_`, "https://example.com/x"],
        [`https://example.com/run[${"note-".repeat(7)}]`, "https://example.com/run"],
    ])("reads only the link in %s", (text, link) => {
        expect(linksIn(text)).toEqual([link]);
    });

    it.each(["'s page", "’s page", ",up", ";up", "–up", "!up", "$up", "[1]", "(up)", "*up", "&up", "=up", "を見て"])(
        "ends a host at %s",
        (after) => {
            expect(linksIn(`https://example.com${after}`)).toEqual(["https://example.com/"]);
        }
    );

    it.each(["", "no links", "example.com/x", "www.example.com", "ftp://example.com/x", "a@example.com"])(
        "finds nothing in %j",
        (text) => {
            expect([...readLinks(text)]).toEqual([]);
        }
    );

    it.each([
        ...["http://", "http://a.co,", "http://a.co/(a", "http://a.co/&amp;", "http://a.co/\\_", "http://a.co/東"].map((part) => [part, ""]),
        ...["<http://a.co/x", "<http://a.co/x,", "http://a.co/l'", "http://a.co/x,&#39;", "](<http://a.co ", "](http://a.co", "_a http://a.co/_ ", "http://a.co/x[", "http://a.co/x,a_b,"].map((part) => [part, ""]),
        ["1東", "/x"],
        ["(", ")"],
        ["東", ".a"],
        ["[1]", "x"],
        ["[/a]", "x"],
    ])("stays fast on 240 KB of %j", (part, last) => {
        const text = `http://a.co/${part.repeat(Math.ceil(240_000 / part.length))}${last}`;
        const start = performance.now();
        for (const link of readLinks(text)) {
            expect(link).toBeTruthy();
        }

        // Under 0.5 s, also with coverage on; a quadratic pattern takes 5 s or more.
        expect(performance.now() - start).toBeLessThan(4_000);
    });

    // Longer than what is looked at for a closing bracket, so it is read like any other link.
    it("reads a very long link in angle brackets", () => {
        const link = `https://example.com/${"a".repeat(9_000)}`;

        expect([...readLinks(`<${link}>`)]).toEqual([link]);
    });

    it("stays fast on a host as long as the message", () => {
        const text = `https://${Array.from({ length: 20_000 }, (_, index) => String.fromCodePoint(0x4e00 + index)).join("")}.com`;
        const start = performance.now();
        expect([...readLinks(text)]).toEqual([]); // No host is that long.
        expect(performance.now() - start).toBeLessThan(2_000);
    });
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
