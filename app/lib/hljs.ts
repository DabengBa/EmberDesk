import highlightCore from 'highlight.js/lib/core';
import type { HLJSApi } from 'highlight.js';
import bash from 'highlight.js/lib/languages/bash';
import cssLanguage from 'highlight.js/lib/languages/css';
import graphql from 'highlight.js/lib/languages/graphql';
import handlebars from 'highlight.js/lib/languages/handlebars';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';

export type EmberHighlightApi = HLJSApi & {
    loadAllLanguages: () => Promise<void>;
};

// Use a separate instance: importing the full registry later must not mutate it
// until its languages can be installed in the original autodetection order.
const hljs = highlightCore.newInstance() as EmberHighlightApi;
for (const [name, grammar] of Object.entries({
    bash,
    css: cssLanguage,
    graphql,
    handlebars,
    javascript,
    json,
    python,
    typescript,
    xml,
})) {
    hljs.registerLanguage(name, grammar);
}

let fullLanguages: Promise<void> | undefined;
hljs.loadAllLanguages = () => (fullLanguages ??= import('highlight.js').then(({ default: full }) => {
    const existing = new Map(
        hljs.listLanguages().map((name: string) => [name, hljs.getLanguage(name)?.rawDefinition]),
    );
    for (const name of existing.keys()) {
        hljs.unregisterLanguage(name);
    }
    for (const name of full.listLanguages()) {
        const definition = existing.get(name) ?? full.getLanguage(name)?.rawDefinition;
        if (definition) {
            hljs.registerLanguage(name, definition);
        }
        existing.delete(name);
    }
    for (const [name, grammar] of existing) {
        if (grammar) {
            hljs.registerLanguage(name, grammar);
        }
    }
}).catch(error => {
    fullLanguages = undefined;
    throw error;
}));

export { hljs };
export default hljs;
