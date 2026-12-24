/**
 * CST document-item and structural helper functions.
 *
 * @module MacroCstWalkerDocument
 */
import { MacroRegistry } from './MacroRegistry.ts';
import { MacroFlagType } from './MacroFlags.ts';

export function extractMacroPadding(macroNode: any, text: any) {
    const children = macroNode.children || {};
    const startToken = /** @type {IToken?} */ ((children['Macro.Start'] || [])[0]);
    const endToken = /** @type {IToken?} */ ((children['Macro.End'] || [])[0]);

    if (!startToken || !endToken) {
        return { paddingBefore: '', paddingAfter: '' };
    }

    // Get the raw text inside the macro (between {{ and }})
    const innerStart = startToken.endOffset + 1;
    const innerEnd = endToken.startOffset;
    const innerText = text.slice(innerStart, innerEnd);

    // Extract leading whitespace (paddingBefore)
    const leadingMatch = innerText.match(/^(\s*)/);
    const paddingBefore = leadingMatch ? leadingMatch[1] : '';

    // Extract trailing whitespace (paddingAfter)
    const trailingMatch = innerText.match(/(\s*)$/);
    const paddingAfter = trailingMatch ? trailingMatch[1] : '';

    return { paddingBefore, paddingAfter };
}

export function collectDocumentItems(cst: any) {
    const plaintextTokens = /** @type {IToken[]} */ (cst.children.plaintext || []);
    const macroNodes = /** @type {CstNode[]} */ (cst.children.macro || []);

    /** @type {Array<DocumentItem>} */
    const items = [];

    for (const token of plaintextTokens) {
        if (typeof token.startOffset !== 'number' || typeof token.endOffset !== 'number') {
            continue;
        }

        items.push({
            type: 'plaintext',
            startOffset: token.startOffset,
            endOffset: token.endOffset,
            token,
        });
    }

    for (const macroNode of macroNodes) {
        const children = macroNode.children || {};
        const endToken = /** @type {IToken?} */ ((children['Macro.End'] || [])[0]);

        // If the end token was inserted during error recovery, treat this macro as plaintext
        if (isRecoveryToken(endToken)) {
            // Flatten the incomplete macro: collect its tokens as plaintext but keep nested macros
            flattenIncompleteMacro(macroNode, endToken, items);
            continue;
        }

        const range = getMacroRange(macroNode);
        items.push({
            type: 'macro',
            startOffset: range.startOffset,
            endOffset: range.endOffset,
            node: macroNode,
        });
    }

    items.sort((a, b) => {
        if (a.startOffset !== b.startOffset) {
            return a.startOffset - b.startOffset;
        }
        return a.endOffset - b.endOffset;
    });

    return items;
}

export function getMacroRange(macroNode: any) {
    const startToken = /** @type {IToken?} */ (((macroNode.children || {})['Macro.Start'] || [])[0]);
    const endToken = /** @type {IToken?} */ (((macroNode.children || {})['Macro.End'] || [])[0]);

    if (startToken && endToken) {
        return { startOffset: startToken.startOffset, endOffset: endToken.endOffset };
    }
    if (macroNode.location) {
        return { startOffset: macroNode.location.startOffset, endOffset: macroNode.location.endOffset };
    }
    return { startOffset: 0, endOffset: 0 };
}

function flattenIncompleteMacro(macroNode: any, excludeToken: any, items: any) {
    const children = macroNode.children || {};

    for (const key of Object.keys(children)) {
        for (const element of children[key] || []) {
            // Skip the recovery-inserted token
            if (element === excludeToken) continue;

            // Handle IToken - add as plaintext
            if ('startOffset' in element && typeof element.startOffset === 'number') {
                items.push({
                    type: 'plaintext',
                    startOffset: element.startOffset,
                    endOffset: element.endOffset ?? element.startOffset,
                    token: element,
                });
            } else if ('children' in element) {
                // Handle nested CstNode (macro or argument)
                const nestedChildren = element.children || {};
                const nestedEnd = /** @type {IToken?} */ ((nestedChildren['Macro.End'] || [])[0]);
                const nestedStart = /** @type {IToken?} */ ((nestedChildren['Macro.Start'] || [])[0]);

                // Check if this is a complete macro node
                if (nestedStart && nestedEnd) {
                    if (!isRecoveryToken(nestedEnd)) {
                        // Complete nested macro - add as macro item
                        const range = getMacroRange(element);
                        items.push({
                            type: 'macro',
                            startOffset: range.startOffset,
                            endOffset: range.endOffset,
                            node: element,
                        });
                    } else {
                        // Another incomplete nested macro - recurse
                        flattenIncompleteMacro(element, nestedEnd, items);
                    }
                } else {
                    // Not a macro node (e.g., arguments, argument) - recurse into it
                    flattenIncompleteMacro(element, excludeToken, items);
                }
            }
        }
    }
}

function isRecoveryToken(token: any) {
    return token?.isInsertedInRecovery === true
        || typeof token?.startOffset !== 'number'
        || Number.isNaN(token?.startOffset);
}

export function getArgumentLocation(argNode: any) {
    const children = argNode.children || {};
    let startOffset = Number.POSITIVE_INFINITY;
    let endOffset = Number.NEGATIVE_INFINITY;

    for (const key of Object.keys(children)) {
        for (const element of children[key] || []) {
            if (isCstNode(element)) {
                const location = element.location;
                if (!location) {
                    continue;
                }

                if (location.startOffset < startOffset) {
                    startOffset = location.startOffset;
                }
                if (location.endOffset > endOffset) {
                    endOffset = location.endOffset;
                }
            } else if (element) {
                if (element.startOffset < startOffset) {
                    startOffset = element.startOffset;
                }
                if (element.endOffset > endOffset) {
                    endOffset = element.endOffset;
                }
            }
        }
    }

    if (!Number.isFinite(startOffset) || !Number.isFinite(endOffset)) {
        return null;
    }

    return { startOffset, endOffset };
}

function isCstNode(value: any) {
    return !!value && typeof value === 'object' && 'name' in value && 'children' in value;
}

export function processScopedMacros(items: any, _text: any) {
    const macroInfos = collectMacroInfos(items);
    const pairs = findScopedPairs(macroInfos);

    for (const info of macroInfos) {
        if (info.isClosing && !info.matched) {
            info.item.keepRaw = true;
        }
    }
    if (pairs.length === 0) {
        return items;
    }

    /** @type {Set<number>} */
    const itemsToRemove = new Set();
    for (const pair of pairs) {
        mergeScopedPair(items, pair, itemsToRemove);
    }

    return items.filter((_: any, index: any) => !itemsToRemove.has(index));
}

/**
 * @param {Array<DocumentItem>} items
 */
function collectMacroInfos(items: any) {
    /** @type {Array<{ index: number, item: DocumentItemMacro, name: string, isClosing: boolean, matched: boolean }>} */
    const macroInfos = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type !== 'macro') continue;

        const info = extractMacroInfo(item.node);
        if (!info) continue;

        macroInfos.push({ index: i, item, name: info.name, isClosing: info.isClosing, matched: false });
    }
    return macroInfos;
}

/**
 * @param {Array<any>} macroInfos
 * @returns {Array<{ openingIndex: number, closingIndex: number }>}
 */
function findScopedPairs(macroInfos: any) {
    /** @type {Array<{ openingIndex: number, closingIndex: number }>} */
    const pairs = [];
    /** @type {Set<number>} */
    const insideScope = new Set();

    for (let i = 0; i < macroInfos.length; i++) {
        const openInfo = macroInfos[i];
        if (openInfo.isClosing || openInfo.matched || insideScope.has(openInfo.index)) continue;

        const closingIdx = findMatchingClosingMacro(macroInfos, i);
        if (closingIdx === -1) continue;

        if (!canAcceptScopedContent(openInfo.item.node, openInfo.name)) {
            openInfo.item.keepRaw = true;
            macroInfos[closingIdx].item.keepRaw = true;
            openInfo.matched = true;
            macroInfos[closingIdx].matched = true;
            continue;
        }

        openInfo.matched = true;
        macroInfos[closingIdx].matched = true;
        const closingIndex = macroInfos[closingIdx].index;
        pairs.push({ openingIndex: openInfo.index, closingIndex });

        for (let j = openInfo.index + 1; j < closingIndex; j++) {
            insideScope.add(j);
        }
    }
    return pairs;
}

/**
 * @param {Array<DocumentItem>} items
 * @param {{ openingIndex: number, closingIndex: number }} pair
 * @param {Set<number>} itemsToRemove
 */
function mergeScopedPair(items: any, pair: any, itemsToRemove: any) {
    const openingItem = /** @type {DocumentItemMacro} */ (items[pair.openingIndex]);
    const closingItem = /** @type {DocumentItemMacro} */ (items[pair.closingIndex]);

    openingItem.scopedContent = {
        startOffset: openingItem.endOffset + 1,
        endOffset: closingItem.startOffset - 1,
        closingEndOffset: closingItem.endOffset,
    };

    itemsToRemove.add(pair.closingIndex);
    for (let j = pair.openingIndex + 1; j < pair.closingIndex; j++) {
        itemsToRemove.add(j);
    }
}

export function extractMacroInfo(macroNode: any) {
    const children = macroNode.children || {};

    // Check if this is a variable expression - they can't be scoped
    const variableExprNode = (children.variableExpr || [])[0];
    if (variableExprNode) {
        return null; // Variable expressions don't support scoped content
    }

    // Regular macro - get info from macroBody
    const macroBodyNode = /** @type {CstNode?} */ ((children.macroBody || [])[0]);
    const bodyChildren = macroBodyNode?.children || {};

    const identifierTokens = /** @type {IToken[]} */ (bodyChildren['Macro.identifier'] || []);
    const name = identifierTokens[0]?.image || '';

    if (!name) return null;

    // Check for closing block flag (inside macroBody)
    const flagTokens = /** @type {IToken[]} */ (children.flags || []);
    const isClosing = flagTokens.some((token: any) => token.image === MacroFlagType.CLOSING_BLOCK);

    return { name, isClosing };
}

export function canAcceptScopedContent(macroNode: any, macroName: any) {
    const def = MacroRegistry.getPrimaryMacro(macroName);
    if (!def) {
        // Unknown macro - allow scoped content (will be handled as unknown macro later)
        return true;
    }

    // Count current arguments in the macro (now inside macroBody)
    const children = macroNode.children || {};
    const macroBodyNode = /** @type {CstNode?} */ ((children.macroBody || [])[0]);
    const bodyChildren = macroBodyNode?.children || {};
    const argumentsNode = /** @type {CstNode?} */ ((bodyChildren.arguments || [])[0]);
    const argumentNodes = /** @type {CstNode[]} */ (argumentsNode?.children?.argument || []);
    const currentArgCount = argumentNodes.length;

    // List-arg macros don't support scoped content - they accept arbitrary inline args instead
    if (def.list) {
        return false;
    }

    // Check if adding 1 more argument (scoped content) would be valid
    const newArgCount = currentArgCount + 1;

    // Without list: newArgCount must be between minArgs and maxArgs
    return newArgCount >= def.minArgs && newArgCount <= def.maxArgs;
}

function findMatchingClosingMacro(macroInfos: any, openingIdx: any) {
    const openInfo = macroInfos[openingIdx];
    const targetName = openInfo.name;
    let depth = 1;

    for (let i = openingIdx + 1; i < macroInfos.length; i++) {
        const info = macroInfos[i];

        // Only consider macros with the same name (case-insensitive)
        if (info.name.toLowerCase() !== targetName.toLowerCase()) continue;

        // Skip already matched macros
        if (info.matched) continue;

        if (info.isClosing) {
            depth--;
            if (depth === 0) {
                return i;
            }
        } else {
            // Only increment depth for opening macros that can accept scoped content
            // Inline macros (e.g., {{if condition::content}}) don't need closing tags
            if (canAcceptScopedContent(info.item.node, info.name)) {
                depth++;
            }
        }
    }

    return -1; // No matching closing macro found
}
