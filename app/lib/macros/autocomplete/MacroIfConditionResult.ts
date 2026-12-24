/** Special-case autocomplete result builder for {{if}} conditions. */
import { AutoCompleteNameResult } from './AutoCompleteNameResult.ts';
import { buildIfConditionOptions } from './MacroOptionBuilders.ts';
import { macros as macroSystem } from '../macro-system.ts';


export function buildIfConditionResult(context: any, macro: any, identifier: any) {
    // Get the typed condition text and calculate its start position
    const conditionText = context.args[0] || '';
    // Find where the condition argument starts in the macro text
    const separatorMatch = macro.content.match(/^.*?if\s*(?:::?)\s*/);
    const spaceMatch = macro.content.match(/^.*?if\s+/);
    let conditionStartOffset;
    if (separatorMatch) {
        conditionStartOffset = separatorMatch[0].length;
    } else if (spaceMatch) {
        conditionStartOffset = spaceMatch[0].length;
    } else {
        conditionStartOffset = context.identifierStart + identifier.length;
    }
    const conditionStartInText = macro.start + 2 + conditionStartOffset;

    // Build if-condition options using macroContent for padding calculation
    const allMacros = macroSystem.registry.getAllMacros({ excludeHiddenAliases: true });
    const options = buildIfConditionOptions(context, allMacros, macro.content);

    // For variable shorthand in {{if}} condition, adjust identifier and start position
    // Same fix as for regular variable shorthands - identifier must be just the var name
    // Also handle ! inversion prefix: !.var or !$var or !macroName
    const trimmedCondition = conditionText.trim();
    const hasInversion = trimmedCondition.startsWith('!');
    // Trim whitespace after ! to handle "! $myvar" syntax
    const conditionAfterInversion = hasInversion ? trimmedCondition.slice(1).trimStart() : trimmedCondition;
    const isTypingVarShorthand = conditionAfterInversion.startsWith('.') || conditionAfterInversion.startsWith('$');
    let resultIdentifier = conditionText;
    let resultStart = conditionStartInText;

    if (isTypingVarShorthand) {
        // Identifier = just the variable name part (without prefix and without !)
        resultIdentifier = conditionAfterInversion.slice(1);
        // Start = after the ! (if any) and the prefix
        const prefixChar = conditionAfterInversion[0];
        const prefixPosInCondition = conditionText.indexOf(prefixChar, hasInversion ? 1 : 0);
        resultStart = conditionStartInText + prefixPosInCondition + 1;
    } else if (hasInversion && conditionAfterInversion.length === 0) {
        // Just ! (possibly with whitespace) typed - identifier should be empty so other options can match
        resultIdentifier = '';
        // Start at end of actual condition text (including any whitespace after !)
        // This ensures cursor is within the name range for filtering
        resultStart = conditionStartInText + conditionText.length;
    } else if (hasInversion && conditionAfterInversion.length > 0) {
        // Typing a macro name after ! (e.g., !descr) - identifier should be just the macro name
        resultIdentifier = conditionAfterInversion;
        // Start = after the ! and any whitespace, at the beginning of the macro name
        const macroNameStart = trimmedCondition.indexOf(conditionAfterInversion);
        resultStart = conditionStartInText + macroNameStart;
    }

    return new (AutoCompleteNameResult as any)(
        resultIdentifier,
        resultStart,
        options as any,
        false,
        () => isTypingVarShorthand
            ? 'Enter a variable name for the condition'
            : 'Use {{macro}} syntax for dynamic conditions',
        () => isTypingVarShorthand
            ? 'Enter a variable name or select from the list'
            : 'Enter a macro name or {{macro}} for the condition',
    );
}
