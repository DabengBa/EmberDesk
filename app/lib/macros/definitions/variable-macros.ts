import { MacroRegistry, MacroCategory, MacroValueType } from '../engine/MacroRegistry.ts';
import { getMacroShellContext } from '../shell-context.ts';

/**
 * Registers variable-related {{...}} macros that operate on local and global
 * variables (e.g. {{setvar}}, {{getvar}}, {{incvar}}, etc.).
 */
export function registerVariableMacros() {
    const ctx = getMacroShellContext();
    registerScope(ctx, 'local', 'var');
    registerScope(ctx, 'global', 'globalvar');
}

function registerScope(ctx: any, scope: any, suffix: any) {
    const nameArg = (action: any) => ({
        name: 'name',
        type: MacroValueType.STRING,
        description: `The name of the ${scope} variable to ${action}.`,
    });

    for (const action of ['set', 'add']) {
        const setting = action === 'set';
        const macro = action + suffix;
        MacroRegistry.registerMacro(macro, {
            category: MacroCategory.VARIABLE,
            unnamedArgs: [
                nameArg(setting ? 'set' : 'add to'),
                {
                    name: 'value',
                    type: [MacroValueType.STRING, MacroValueType.NUMBER],
                    description: setting ? `The value to set the ${scope} variable to.` : `The value to add to the ${scope} variable.`,
                },
            ],
            description: setting
                ? `Sets a ${scope} variable to the given value.`
                : `Adds a value to an existing ${scope} variable (numeric or string append). If the variable does not exist, it will be created.`,
            returns: '',
            exampleUsage: [`{{${macro}::${setting ? 'myvar' : 'mystrvar'}::foo}}`, `{{${macro}::myintvar::3}}`],
            handler: ({ unnamedArgs: [name, value] }: any) => {
                ctx.variables[scope][action](name, value);
                return '';
            },
        });
    }

    for (const [action, verb] of [['inc', 'increment'], ['dec', 'decrement']]) {
        const macro = action + suffix;
        MacroRegistry.registerMacro(macro, {
            category: MacroCategory.VARIABLE,
            unnamedArgs: [nameArg(verb)],
            description: `${action === 'inc' ? 'Increments' : 'Decrements'} a ${scope} variable by 1 and returns the new value. If the variable does not exist, it will be created.`,
            returns: `The new value of the ${scope} variable.`,
            returnType: MacroValueType.NUMBER,
            exampleUsage: [`{{${macro}::myintvar}}`, `{{${macro} some-${scope}-int-var}}`],
            handler: ({ unnamedArgs: [name], normalize }: any) => normalize(ctx.variables[scope][action](name)),
        });
    }

    MacroRegistry.registerMacro(`get${suffix}`, {
        category: MacroCategory.VARIABLE,
        unnamedArgs: [nameArg('get')],
        description: `Gets the value of a ${scope} variable.`,
        returns: `The value of the ${scope} variable.`,
        returnType: [MacroValueType.STRING, MacroValueType.NUMBER],
        exampleUsage: [`{{get${suffix}::myvar}}`, `{{get${suffix} myintvar}}`],
        handler: ({ unnamedArgs: [name], normalize }: any) => {
            const result = ctx.variables[scope].get(name);
            return normalize(result);
        },
    });

    MacroRegistry.registerMacro(`has${suffix}`, {
        aliases: [{ alias: `${suffix}exists` }],
        category: MacroCategory.VARIABLE,
        unnamedArgs: [nameArg('check')],
        description: `Checks if a ${scope} variable exists.`,
        returns: '"true" if the variable exists, "false" otherwise.',
        returnType: MacroValueType.STRING,
        exampleUsage: [`{{has${suffix}::myvar}}`, `{{has${suffix} some-${scope}-var}}`],
        handler: ({ unnamedArgs: [name] }: any) => {
            return ctx.variables[scope].has(name) ? 'true' : 'false';
        },
    });

    MacroRegistry.registerMacro(`delete${suffix}`, {
        aliases: [{ alias: `flush${suffix}` }],
        category: MacroCategory.VARIABLE,
        unnamedArgs: [nameArg('delete')],
        description: `Deletes a ${scope} variable.`,
        returns: '',
        exampleUsage: [`{{delete${suffix}::myvar}}`, `{{delete${suffix} some-${scope}-var}}`],
        handler: ({ unnamedArgs: [name] }: any) => {
            ctx.variables[scope].del(name);
            return '';
        },
    });
}
