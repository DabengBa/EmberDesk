import { showdown } from '/lib.js';
import { markdownUnderscoreExt } from '../../../public/scripts/showdown-underscore.js';
import { addShowdownPatch } from '../../../public/scripts/util/showdown-patch.js';

export let converter;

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
