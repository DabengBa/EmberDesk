import { afterEach, expect, jest, test } from '@jest/globals';
import showdownReal from 'showdown';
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

// Real-renderer compatibility baseline: these are the exact HTML outputs of the
// project's installed showdown with its configured options and underscore
// extension. Any future dependency swap must keep them byte-for-byte.
const REAL_RENDER_SAMPLES = [
    ['link', '[EmberDesk](https://example.com/a_(b)_c) and https://example.com/x', '<p><a href="https://example.com/a_(b)_c">EmberDesk</a> and https://example.com/x</p>'],
    ['table', '| H | B |\n|---|---|\n| a | b |', '<table>\n<thead>\n<tr>\n<th>H</th>\n<th>B</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>a</td>\n<td>b</td>\n</tr>\n</tbody>\n</table>'],
    ['code', '```js\nconst x = 1;\n```\n\n`_literal_` and <span>raw</span>', '<pre><code class="js language-js">const x = 1;\n</code></pre>\n<p><code>_literal_</code> and <span>raw</span></p>'],
    ['emoji', '😄 ~~gone~~ __under__ and _single_', '<p>😄 <del>gone</del> <u>under</u> and <em>single</em></p>'],
    ['nested html', '<div><span>a *b*</span></div>', '<div><span>a *b*</span></div>'],
];

test('real showdown renderer compatibility: links, tables, code, emoji and underscores', () => {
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
});
