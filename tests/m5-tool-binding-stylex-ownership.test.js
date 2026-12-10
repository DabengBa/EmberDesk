import { expect, test } from '@jest/globals';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('tool binding rows use StyleX and the shared switch', () => {
    const panel = read('app/components/regex/ToolBindingsPanel.tsx');
    const styles = read('app/components/regex/tool-bindings.styles.ts');
    const legacy = read('app/styles/workspace-effects.css');
    expect(panel).toContain('toolBindingStyles.row');
    expect(panel).toContain('toolBindingStyles.disabledName');
    expect(panel).toMatch(/<FieldSwitch[^>]*checked=\{binding\.enabled\}/);
    expect(panel).not.toContain('regex-script-label');
    expect(styles).toContain('opacity: 0.55');
    expect(legacy).not.toContain('.tool-binding-toggle-on');
});
