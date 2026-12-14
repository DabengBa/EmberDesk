import { afterEach, expect, jest, test } from '@jest/globals';
import showdownReal from 'showdown';
import { addShowdownPatch as patchReal } from '../public/scripts/util/showdown-patch.js';
import { markdownUnderscoreExt } from '../public/scripts/showdown-underscore.js';

const makeHtml = jest.fn(text => `<p>${text}</p>`);
const addShowdownPatch = jest.fn();
const converter = { makeHtml };
const showdown = {
    Converter: jest.fn(() => converter),
};

jest.unstable_mockModule('/lib.js', () => ({ showdown }), { virtual: true });
jest.unstable_mockModule('../public/scripts/util/showdown-patch.js', () => ({ addShowdownPatch }));

const markdown = await import('../app/lib/generation/markdown.js');

afterEach(() => {
    jest.clearAllMocks();
});

test('renderWorkspaceMarkdown falls back to raw text before converter initialization', () => {
    expect(markdown.renderWorkspaceMarkdown('*raw*')).toBe('*raw*');
    expect(makeHtml).not.toHaveBeenCalled();
});

test('renderWorkspaceMarkdown uses the live converter after reload', () => {
    const live = markdown.reloadMarkdownProcessor();
    expect(live).toBe(converter);
    expect(markdown.converter).toBe(converter);
    expect(markdown.renderWorkspaceMarkdown('hello')).toBe('<p>hello</p>');
    expect(makeHtml).toHaveBeenCalledWith('hello');
});

test('patchMarkdownProcessor patches the shared showdown instance', () => {
    markdown.patchMarkdownProcessor();
    expect(addShowdownPatch).toHaveBeenCalledWith(showdown);
});

test('document titles and table header IDs encode text in their HTML contexts', () => {
    const document = new showdownReal.Converter({ metadata: true, completeHTMLDocument: true });
    expect(document.makeHtml('---\ntitle: A & B <Notes>\n---\n\nText')).toContain('<title>A &amp; B &lt;Notes&gt;</title>');
    const table = new showdownReal.Converter({ tables: true, tablesHeaderId: true });
    expect(table.makeHtml('| Book "Title" | B |\n|---|---|\n| a | b |')).toContain('<th id="book_&quot;title&quot;">');
});

// Real-renderer compatibility baseline: these are the exact HTML outputs of the
// project's installed showdown with its configured options and underscore
// extension. Any future dependency swap must keep them byte-for-byte.
const REAL_RENDER_SAMPLES = [
    ['link', '[EmberDesk](https://example.com/a_(b)_c) and https://example.com/x', '<p><a href="https://example.com/a_(b)_c">EmberDesk</a> and https://example.com/x</p>'],
    ['table', '| H | B |\n|---|---|\n| a | b |', '<table>\n<thead>\n<tr>\n<th>H</th>\n<th>B</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n</tbody>\n</table>'],
    ['code', '```js\nconst x = 1;\n```\n\n`_literal_` and <span>raw</span>', '<pre><code class="js language-js">const x = 1;\n</code></pre>\n<p><code>_literal_</code> and <span>raw</span></p>'],
    ['emoji', '😄 ~~gone~~ __under__ and _single_', '<p>😄 <del>gone</del> <u>under</u> and <em>single</em></p>'],
    ['nested html', '<div><span>a *b*</span></div>', '<div><span>a *b*</span></div>'],
    ['image dimensions', '![a](https://example.com/a.png =20x30)', '<p><img src="https://example.com/a.png" alt="a" width="20" height="30" /></p>'],
    ['breaks', 'line\n:smile:', '<p>line<br />\n😄</p>'],
];

test.each([
    ['unfinished HTML fence', '```html\n<html><body>draft', /draft/, /<pre>/],
    ['numeric ranges', 'Level 1~10, 11~20', /Level 1~10, 11~20/, /<del>/],
    ['collapsible Markdown', '<details>\n<summary>title</summary>\n\n[map](/map)\n\n</details>', /<a href="\/map">map<\/a>/, /\[map\]/],
])('%s preserves chat rendering', (_name, input, expected, unwanted) => {
    const html = new showdownReal.Converter({ strikethrough: true, simpleLineBreaks: true }).makeHtml(input);
    expect(html).toMatch(expected);
    expect(html).not.toMatch(unwanted);
});

test('real showdown renderer compatibility: links, tables, code, emoji and underscores', () => {
    patchReal(showdownReal);
    const converter = new showdownReal.Converter({
        emoji: true,
        literalMidWordUnderscores: true,
        parseImgDimensions: true,
        tables: true,
        underline: true,
        simpleLineBreaks: true,
        strikethrough: true,
        disableForced4SpacesIndentedSublists: true,
        extensions: [markdownUnderscoreExt()],
    });

    for (const [name, input, expected] of REAL_RENDER_SAMPLES) {
        expect({ name, html: converter.makeHtml(input) }).toEqual({ name, html: expected });
    }
    const spans = '<span>x</span>'.repeat(24);
    expect(converter.makeHtml(`[${spans}](https://example.org)`)).toBe(`<p><a href="https://example.org">${spans}</a></p>`);
});
