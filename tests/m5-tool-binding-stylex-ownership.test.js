import { expect, test } from '@jest/globals';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('tool binding row state is owned by StyleX without losing native hooks', () => {
    const panel = read('app/components/regex/ToolBindingsPanel.tsx');
    const styles = read('app/components/regex/tool-bindings.styles.ts');
    const legacy = read('app/styles/workspace-effects.css');
    expect(panel).toContain('toolBindingStyles.toggleOn');
    expect(panel).toContain('toolBindingStyles.toggleOff');
    expect(panel).toContain('toolBindingStyles.disabledName');
    expect(panel).toContain('binding.enabled');
    expect(panel).toContain('tool-binding-enabled');
    expect(styles).toContain("display: 'none'");
    expect(styles).toContain('opacity: 0.55');
    expect(legacy).not.toContain('.tool-binding-toggle-on');
});
