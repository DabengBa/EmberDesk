/** Keep sibling spans in long link labels from exhausting Showdown's nesting limit. */
export function addShowdownPatch(showdown: any) {
    showdown.subParser('makehtml.unhashHTMLSpans', (text: any, options: any, globals: any) => {
        function dispatch(phase: any, value: any) {
            const event = new showdown.Event(`makehtml.unhashHTMLSpans.${phase}`, value);
            event.setOutput(value)._setGlobals(globals)._setOptions(options);
            return globals.converter.dispatch(event).output;
        }

        let html = dispatch('onStart', text);
        // Resolve all siblings in one pass per level, rather than one pass per span.
        for (let depth = 0; depth < 10000 && html.includes('¨C'); depth++) {
            const expanded = html.replace(/¨C(\d+)C/g, (token: any, index: any) => globals.gHtmlSpans[index] ?? token);
            if (expanded === html) break;
            html = expanded;
        }
        return dispatch('onEnd', html);
    });
}
