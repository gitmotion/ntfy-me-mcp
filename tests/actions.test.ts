import { describe, it, expect } from 'vitest';
import { processActions } from '../src/utils/actions.js';
import { detectImageUrl } from '../src/utils/attachments.js';

describe('processActions', () => {
    it('returns empty array for text with no URLs', () => {
        expect(processActions('just some plain text')).toEqual([]);
    });

    it('returns empty array for empty string', () => {
        expect(processActions('')).toEqual([]);
    });

    it('extracts a single URL and creates a view action', () => {
        const result = processActions('Check out https://example.com');
        expect(result).toHaveLength(1);
        expect(result[0]).toEqual({
            action: 'view',
            label: 'Open example',
            url: 'https://example.com',
            clear: true,
        });
    });

    it('extracts up to 3 URLs max from text with more than 3', () => {
        const text =
            'Links: https://one.com https://two.com https://three.com https://four.com https://five.com';
        const result = processActions(text);
        expect(result).toHaveLength(3);
        expect(result.map(a => a.url)).toEqual([
            'https://one.com',
            'https://two.com',
            'https://three.com',
        ]);
    });

    it('sets action to "view" and clear to true on every result', () => {
        const result = processActions('https://a.io https://b.dev');
        for (const action of result) {
            expect(action.action).toBe('view');
            expect(action.clear).toBe(true);
        }
    });

    it('strips www. prefix from label', () => {
        const result = processActions('https://www.github.com/repo');
        expect(result[0].label).toBe('Open github');
    });

    it('strips common TLDs (.com, .org, .net, .io, .dev) from label', () => {
        const cases = [
            { url: 'https://example.com', expected: 'Open example' },
            { url: 'https://example.org', expected: 'Open example' },
            { url: 'https://example.net', expected: 'Open example' },
            { url: 'https://example.io', expected: 'Open example' },
            { url: 'https://example.dev', expected: 'Open example' },
        ];
        for (const { url, expected } of cases) {
            const result = processActions(url);
            expect(result[0].label).toBe(expected);
        }
    });

    it('keeps non-common TLDs in the label', () => {
        const result = processActions('https://example.xyz/page');
        expect(result[0].label).toBe('Open example.xyz');
    });

    it('handles URLs with paths and query params', () => {
        const result = processActions(
            'Visit https://example.com/path/to/page?foo=bar&baz=1#section',
        );
        expect(result).toHaveLength(1);
        expect(result[0].url).toBe(
            'https://example.com/path/to/page?foo=bar&baz=1#section',
        );
        expect(result[0].label).toBe('Open example');
    });

    it('cleans trailing parenthesis from markdown-style URLs', () => {
        // Markdown link like [text](https://example.com) — the regex may capture the trailing )
        const result = processActions('see [link](https://example.com)');
        expect(result).toHaveLength(1);
        expect(result[0].url).not.toMatch(/\)$/);
    });

    it('keeps trailing parenthesis when URL itself contains matching parens', () => {
        // Wikipedia-style URL with balanced parens
        const result = processActions(
            'https://en.wikipedia.org/wiki/Rust_(programming_language)',
        );
        expect(result).toHaveLength(1);
        expect(result[0].url).toBe(
            'https://en.wikipedia.org/wiki/Rust_(programming_language)',
        );
    });

    it('opens the whole link, whatever is in it (#78)', () => {
        const maps = 'https://www.google.com/maps/@48.8566,2.3522,15z';
        const result = processActions(`Meet at ${maps}, then https://fr.wikipedia.org/wiki/Élysée.`);
        expect(result.map(({ url }) => url)).toEqual([maps, 'https://fr.wikipedia.org/wiki/%C3%89lys%C3%A9e']);
    });

    it('names a site the way people write it (#78)', () => {
        const [action] = processActions('https://www.münchen.de/rathaus');
        expect(action).toMatchObject({ label: 'Open münchen.de', url: 'https://www.xn--mnchen-3ya.de/rathaus' });
    });

    it('gives a repeated link one button, and leaves room for the next ones (#78)', () => {
        const text = 'https://a.io https://a.io [https://b.io](https://b.io) https://c.io https://d.io';
        expect(processActions(text).map(({ url }) => url)).toEqual(['https://a.io', 'https://b.io', 'https://c.io']);
    });

    // The label must not name a site that the link doesn't lead to.
    it.each([
        ['https://www.straße.example/x', 'Open straße.example'],
        ['https://łódź.pl', 'Open łódź.pl'],
        ['https://xn--mnchen-3ya.de', 'Open münchen.de'],
        ['https://xn--pple-43d.com/login', 'Open xn--pple-43d'], // "аpple" with a Cyrillic "а"
        ['https://gıthub.com/login', 'Open xn--gthub-n4a'], // "gıthub" without its dot
        ['https://例え.jp', 'Open xn--r8jz45g.jp'],
    ])('labels %s with %s (#78)', (link, label) => {
        expect(processActions(link).map((action) => action.label)).toEqual([label]);
    });

    it.each([
        'http://localhost:3000/x',
        'http://localhost.:3000/x',
        'http://app.localhost:3000/x',
        'http://app.LOCALHOST./x',
        'http://app.localhost%2e/x',
        'http://nas/x',
        'http://123/x',
        // Numbers that stand for an address. Programs disagree on some: 8.0.0.1 or 10.0.0.1.
        'http://20261222/x',
        'http://010.0.0.1/x',
        'http://0x7f.1/x',
        'http://123/?0.0.0.123',
        '[x](http://123\\\\0.0.0.123/x)',
        '[x](http://123\\\\x.y)',
        '[x](<http://1\t23/x>)',
        'http://[::1]/x',
        'http://[::ffff:127.0.0.1]/x',
        'https://',
        'http://a b',
        'https://*.example.com/x',
        'https://xn--ä.example.com/x',
        'https://ä.xn--a.example.com/example.org/x',
        'https://{host}.example.com/x',
    ])('makes no button for %s', (link) => {
        expect(processActions(link)).toEqual([]);
    });

    it.each(['http://192.168.1.20:3000/x', 'http://nas.local/x', 'http://example.com./x', 'https://notlocalhost.example/x'])(
        'makes a button for %s',
        (link) => {
            expect(processActions(link).map(({ url }) => url)).toEqual([link]);
        }
    );

    it('handles http (non-https) URLs', () => {
        const result = processActions('http://legacy-site.org/old');
        expect(result).toHaveLength(1);
        expect(result[0].url).toBe('http://legacy-site.org/old');
    });

    it('handles multiple URLs embedded in prose', () => {
        const text =
            'Go to https://docs.example.com for docs and https://api.example.com/v2 for the API.';
        const result = processActions(text);
        expect(result).toHaveLength(2);
        expect(result[0].url).toBe('https://docs.example.com');
        expect(result[1].url).toBe('https://api.example.com/v2');
    });

    it.each([
        ['Done, see https://example.com/run.', 'https://example.com/run'],
        ['(see https://example.com/run).', 'https://example.com/run'],
        ['Did you check https://example.com/run?', 'https://example.com/run'],
        ['From https://example.com/run: it failed', 'https://example.com/run'],
        ['[wiki](https://example.com/A_(b))', 'https://example.com/A_(b)'],
        ['https://example.com/A_(b)', 'https://example.com/A_(b)'],
        ['https://example.com/run?id=1&x=.y', 'https://example.com/run?id=1&x=.y'],
    ])('links to the URL without what surrounds it: %s', (text, url) => {
        expect(processActions(text).map((action) => action.url)).toEqual([url]);
    });

    it('keeps a link that only looks like the attached image', () => {
        const result = processActions('https://example.org/x,b.png', 'https://example.com/x,b.png');
        expect(result.map(({ url }) => url)).toEqual(['https://example.org/x,b.png']);
    });

    // Checked as written: programs that don't read an address as browsers do see another host in
    // "https://example.com\\@example.org".
    it.each([
        ['[x](<https://MÜNCHEN.de >)', 'https://xn--mnchen-3ya.de/'],
        ['[x](<https://ex\tample.com/ä b>)', 'https://example.com/%C3%A4%20b'],
        ['[x](https://example.com\\\\@example.org/a)', 'https://example.com/@example.org/a'],
        ['[x](<https://example.com\\\\@example.org/a>)', 'https://example.com/@example.org/a'],
        ['<https://example.com\\\\@example.org/a>', 'https://example.com/@example.org/a'],
        ['[x](https://a.example%2Ecom/a)', 'https://a.example.com/a'],
        ['https://m%C3%BCnchen.de/a', 'https://xn--mnchen-3ya.de/a'],
        ['http://192.168.1.10:80/admin', 'http://192.168.1.10/admin'],
        ['https://MÜNCHEN.de/a[1].png', 'https://xn--mnchen-3ya.de/a%5B1%5D.png'],
        // As it is written, as long as that is the browser's host.
        ['https://example.com', 'https://example.com'],
        ['https://Example.com:8443/x', 'https://Example.com:8443/x'],
    ])('opens the host that a browser would, for every program: %s', (text, url) => {
        expect(processActions(text).map((action) => action.url)).toEqual([url]);
    });

    it('makes no button for a link with embedded credentials', () => {
        const text = 'https://alice:SECRET@example.com/a then https://example.com/b';
        expect(processActions(text).map(({ url }) => url)).toEqual(['https://example.com/b']);
    });

    // Read whole, so that no button opens the part before the "@".
    it.each(['https://github.com@example.org/x', 'https://bücher.de@example.org/x', 'https://bücher%.de@example.org/x', 'https://a.b%40c.com:pw@example.org/x', 'https://a.b:SECRET@example.org'])(
        'makes no button for a part of %s',
        (text) => {
            expect(processActions(text)).toEqual([]);
        }
    );

    it('does not count links that get no button toward the three', () => {
        const refused = 'https://a:b@example.com/1 https://a:b@example.com/2 https://a:b@example.com/3';
        expect(processActions(`${refused} https://example.com/4`).map(({ url }) => url)).toEqual(['https://example.com/4']);
    });

    describe('the attached image (#27)', () => {
        it('gets no button, and the next links take its place', () => {
            const text = 'https://example.com/cat.png https://example.com/1 https://example.com/2 https://example.com/3';
            const result = processActions(text, 'https://example.com/cat.png');
            expect(result.map(({ url }) => url)).toEqual([
                'https://example.com/1',
                'https://example.com/2',
                'https://example.com/3',
            ]);
        });

        it.each([
            ['https://Example.com/cat.png', 'https://example.com/cat.png'],
            ['![cat](https://example.com/cat_(1).png)', 'https://example.com/cat_(1).png'],
            ['Screenshot: https://example.com/cat.png.', 'https://example.com/cat.png'],
            ['https://example.com/w_400,h_300/cat.png, done', 'https://example.com/w_400,h_300/cat.png'],
            ['![cat](https://example.com/w_400,h_300/cat.png)', 'https://example.com/w_400,h_300/cat.png'],
            ['https://example.com/日本.png', 'https://example.com/%E6%97%A5%E6%9C%AC.png'],
            ['![a](https://example.com/a.png)text', 'https://example.com/a.png'],
            ['https://example.com/a.png。次', 'https://example.com/a.png'],
            ['"https://example.com/a,b.png"', 'https://example.com/a,b.png'],
            ['<https://example.com/a,b.png>', 'https://example.com/a,b.png'],
            ['`https://example.com/a,b.png`', 'https://example.com/a,b.png'],
            ["*'https://example.com/a,b.png'*", 'https://example.com/a,b.png'],
            ['[https://example.com/a,b.png]', 'https://example.com/a,b.png'],
            ['![a](https://example.com/a[1].png)', 'https://example.com/a%5B1%5D.png'],
        ])('is recognized in %s', (text, attachedUrl) => {
            expect(processActions(text, attachedUrl)).toEqual([]);
        });

        it.each([
            ['https://example.com/a,b.png', 'https://example.com/a,b.png'],
            ['https://example.com/é.png', 'https://example.com/%C3%A9.png'],
        ])('keeps only the link around a clickable image %s', (image, attachedUrl) => {
            const result = processActions(`[![a](${image})](https://example.com/run)`, attachedUrl);
            expect(result.map(({ url }) => url)).toEqual(['https://example.com/run']);
        });

        it('stays fast on a hostile message', () => {
            const text = `${'http://a.co,'.repeat(100)}${','.repeat(2_800)}x`;
            const start = performance.now();
            processActions(text, 'https://example.com/a.png');

            // Milliseconds; trimming the end with a regex takes over a second.
            expect(performance.now() - start).toBeLessThan(500);
        });

        // The pattern stops inside these links; what it found would be a broken button (#70).
        it.each([
            '![c](https://example.com/chart?c={"type":"bar"})',
            '![a](https://example.com/my\\_cat.png)',
            '![a](https://example.com/i?a=1&amp;b=2)',
            '![a](<https://example.com/my cat.png>)',
            '![a](https://example.com/img?q=hi!)',
            '“https://example.com/a,b.png”',
            '「https://example.com/a,b.png」',
            'https://example.com/a,b.png…',
            '![a]( <https://example.com/my cat.png> )',
            '![a][1]\n\n[1]: <https://example.com/my cat.png>',
            '![a]( https://example.com/a"b.png )',
            '![a](https://example.com/i?a=1&#38;b=2)',
        ])('gets no button in %s', (text) => {
            const attachedUrl = detectImageUrl(text);

            expect(attachedUrl).toBeDefined();
            expect(processActions(text, attachedUrl)).toEqual([]);
        });

        it.each([
            ['https://example.com/cat, and https://example.com/cat.png', 'https://example.com/cat'],
            ['See https://example.com/cat… https://example.com/cat.png', 'https://example.com/cat'],
            ['“https://example.com/cat” https://example.com/cat.png', 'https://example.com/cat'],
            ['[page](https://example.com/cat) https://example.com/cat.png', 'https://example.com/cat'],
            ['[page](<https://example.com/cat>) https://example.com/cat.png', 'https://example.com/cat'],
            ['**https://example.com/cat** https://example.com/cat.png', 'https://example.com/cat'],
            ['https://example.com https://example.com/cat.png', 'https://example.com'],
            ['**https://example.com/cat**: failed https://example.com/cat.png', 'https://example.com/cat'],
            ['| https://example.com/cat| ok | https://example.com/cat.png', 'https://example.com/cat'],
            ['<b>https://example.com/cat</b> https://example.com/cat.png', 'https://example.com/cat'],
            ['https://example.com/cat—failed https://example.com/cat.png', 'https://example.com/cat'],
            ['„https://example.com/cat“ https://example.com/cat.png', 'https://example.com/cat'],
            ['https://example.com/cat。截图 https://example.com/cat.png', 'https://example.com/cat'],
            ['https://example.com/catを見て https://example.com/cat.png', 'https://example.com/cat'],
            ['https://example.com/cat✅ https://example.com/cat.png', 'https://example.com/cat'],
        ])('leaves a link that only starts the same way: %s', (text, url) => {
            const result = processActions(text, 'https://example.com/cat.png');
            expect(result.map((action) => action.url)).toEqual([url]);
        });
    });
});
