import { afterEach, expect, jest, test } from '@jest/globals';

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
