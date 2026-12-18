import { DOMPurify } from '/react/login/workspace/foundation.js';

function trimSerializedWhitespace(value, start) {
    let index = start ? 0 : value.length - 1;
    while (index >= 0 && index < value.length) {
        const character = value[index];
        if (!/\s/u.test(character) || character === '\u00a0') break;
        index += start ? 1 : -1;
    }
    return start ? value.slice(index) : value.slice(0, index + 1);
}

function replaceUnknownElementLineBreaks(node) {
    if (node.firstChild?.nodeType === Node.TEXT_NODE) node.firstChild.data = trimSerializedWhitespace(node.firstChild.data, true);
    if (node.lastChild?.nodeType === Node.TEXT_NODE) node.lastChild.data = trimSerializedWhitespace(node.lastChild.data, false);

    /** @type {Text[]} */
    const candidates = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const textNode = /** @type {Text} */ (walker.currentNode);
        if (!textNode.data.includes('\n')) continue;
        if (textNode.parentElement && textNode.parentElement.closest('pre')) continue;
        candidates.push(textNode);
    }

    for (const textNode of candidates) {
        const parts = textNode.data.split('\n');
        const frag = document.createDocumentFragment();
        parts.forEach((part, idx) => {
            if (part.length) frag.appendChild(document.createTextNode(part));
            if (idx < parts.length - 1) frag.appendChild(document.createElement('br'));
        });
        textNode.replaceWith(frag);
    }
}

function sanitizeMessageAttribute(node, data, config) {
    if (!config.MESSAGE_SANITIZE) return;
    const permittedNodeTypes = ['BUTTON', 'DIV'];
    if (config.MESSAGE_ALLOW_SYSTEM_UI && node.classList.contains('menu_button') && permittedNodeTypes.includes(node.nodeName)) return;
    if (data.attrName === 'class' && data.attrValue) {
        data.attrValue = data.attrValue.split(' ').map(v => {
            if (v.startsWith('fa-') || v.startsWith('note-') || v === 'monospace') return v;
            return 'custom-' + v;
        }).join(' ');
    }
}

export function addDOMPurifyHooks() {
    DOMPurify.addHook('afterSanitizeAttributes', node => {
        if ('target' in node) {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener');
        }
    });
    DOMPurify.addHook('uponSanitizeAttribute', sanitizeMessageAttribute);
    DOMPurify.addHook('uponSanitizeElement', (node, _data, config) => {
        if (!config.MESSAGE_SANITIZE) return;
        if (node instanceof HTMLUnknownElement) replaceUnknownElementLineBreaks(node);
        if (!(node instanceof Element)) return;
    });
}
