import showdown from 'showdown';
import { markdownUnderscoreExt } from './showdown-underscore.ts';
import { addShowdownPatch } from './showdown-patch.ts';

export let converter: any;

export function patchMarkdownProcessor() {
    addShowdownPatch(showdown);
}

export function reloadMarkdownProcessor() {
    converter = new showdown.Converter({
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

    return converter;
}

/**
 * Render Markdown with the live shared converter.
 *
 * The converter is created during workspace UI initialization; until then,
 * return the input unchanged to mirror the legacy runtime accessor fallback.
 * @param {string} text
 * @returns {string}
 */
export function renderWorkspaceMarkdown(text: any) {
    return converter ? converter.makeHtml(text) : text;
}
