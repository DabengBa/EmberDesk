import { MacroRegistry, MacroCategory } from '../engine/MacroRegistry.ts';
import { MACRO_VARIABLE_SHORTHAND_PATTERN } from '../engine/MacroLexer.ts';
import { MacroParser } from '../engine/MacroParser.ts';
import { MacroCstWalker } from '../engine/MacroCstWalker.ts';
import { isFalseBoolean } from '../../utils/index.ts';

/**
 * Registers the scoped conditional macros.
 *
 * @param {string} elseMarker - Marker emitted by {{else}} and consumed by the engine.
 */
export function registerConditionalMacros(elseMarker: any) {
    // {{if condition}}content{{/if}} -> conditional content
    // {{if condition}}then-content{{else}}else-content{{/if}} -> conditional with else branch
    // {{if !condition}}content{{/if}} -> inverted conditional (negated)
    MacroRegistry.registerMacro('if', {
        category: MacroCategory.UTILITY,
        description: 'Conditional macro. Returns the content if the condition is truthy, otherwise returns nothing (or the else branch if present). Prefix the condition with ! to invert. If the condition is a registered macro name (without braces), it will be resolved first. Variable shorthands (.varname for local, $varname for global) are also supported.',
        unnamedArgs: [
            {
                name: 'condition',
                description: 'The condition to evaluate. Prefix with ! to invert. Can be a macro name (auto-resolved), variable shorthand (.var or $var), or a value. Falsy: empty string, "false", "off", "0".',
            },
            {
                name: 'content',
                description: 'The content to return if condition is truthy (typically provided as scoped content). May contain {{else}} to define an else branch.',
            },
        ],
        displayOverride: '{{if condition}}then{{else}}other{{/if}}',
        exampleUsage: [
            '{{if description}}# Description\n{{description}}{{/if}}',
            '{{if charVersion}}{{charVersion}}{{else}}No version{{/if}}',
            '{{if !description}}No description defined{{/if}}',
            '{{if {{getvar::showHeader}}}}# Header{{/if}}',
            '{{if .myvar}}Local var exists{{/if}}',
            '{{if $globalFlag}}Global flag is set{{/if}}',
        ],
        returns: 'The content if condition is truthy, else branch or empty string otherwise.',
        delayArgResolution: true,
        handler: ({ unnamedArgs: [rawCondition, rawContent], flags, resolve, trimContent }: any) => {
            let inverted = false;
            let condition = rawCondition;
            if (/^\s*!/.test(rawCondition)) {
                inverted = true;
                condition = rawCondition.replace(/^\s*!\s*/, '');
            }

            condition = resolve(condition);

            const varShorthandRegex = new RegExp(`^([.$])(${MACRO_VARIABLE_SHORTHAND_PATTERN.source})$`);
            const varShorthandMatch = condition.match(varShorthandRegex);
            if (varShorthandMatch) {
                const [, prefix, varName] = varShorthandMatch;
                const varMacro = prefix === '.' ? 'getvar' : 'getglobalvar';
                condition = resolve(`{{${varMacro}::${varName}}}`);
            } else {
                const macroDef = MacroRegistry.getPrimaryMacro(condition);
                if (macroDef && macroDef.minArgs === 0) {
                    condition = resolve(`{{${condition}}}`);
                }
            }

            let isFalsy = condition === '' || isFalseBoolean(condition);
            if (inverted) isFalsy = !isFalsy;

            const { thenBranch, elseBranch } = splitOnTopLevelElse(rawContent);

            const chosenBranch = !isFalsy ? thenBranch : elseBranch;
            if (chosenBranch === undefined) {
                return '';
            }

            let result = resolve(chosenBranch);
            if (!flags.preserveWhitespace) {
                result = trimContent(result);
            }
            return result;
        },
    });

    MacroRegistry.registerMacro('else', {
        category: MacroCategory.UTILITY,
        description: 'Marks the else branch inside a scoped {{if}} block. Only works inside {{if}}...{{/if}}. If used outside, returns an invisible marker.',
        exampleUsage: [
            '{{if condition}}true branch{{else}}false branch{{/if}}',
        ],
        returns: 'Invisible marker (consumed by the enclosing {{if}} macro).',
        handler: () => elseMarker,
    });
}

/**
 * Splits raw content on the first {{else}} macro at nesting depth 0.
 *
 * @param {string} content
 * @returns {{ thenBranch: string, elseBranch: string | undefined }}
 */
function splitOnTopLevelElse(content: any) {
    const { cst } = MacroParser.parseDocument(content);
    const macroNodes = /** @type {import('chevrotain').CstNode[]} */ (cst?.children?.macro || []);

    let depth = 0;
    for (const macroNode of macroNodes) {
        const info = MacroCstWalker.extractMacroInfo(macroNode);
        if (!info) continue;

        if (info.name === 'if' && !info.isClosing && info.argCount === 1) {
            depth++;
        } else if (info.name === 'if' && info.isClosing) {
            depth--;
        } else if (info.name === 'else' && depth === 0) {
            return {
                thenBranch: content.slice(0, info.startOffset),
                elseBranch: content.slice(info.endOffset + 1),
            };
        }
    }

    return { thenBranch: content, elseBranch: undefined };
}
