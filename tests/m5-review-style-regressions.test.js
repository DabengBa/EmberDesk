import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('native visibility hooks hide templates and dynamically hidden controls', () => {
    const css = read('app/styles/workspace-effects.css');
    expect(css).toMatch(/\.template_element\s*\{\s*display:\s*none\s*!important/);
    expect(css).toMatch(/\.displayNone\s*\{\s*display:\s*none\s*!important/);
});

test('tag management owns flex layout for header and sort row', () => {
    const component = read('app/components/tags/TagManagement.tsx');
    const styles = read('app/components/tags/tag-management.styles.ts');
    expect(component).toContain('styles.header');
    expect(component).toContain('styles.sortRow');
    expect(styles).toMatch(/header:\s*\{[^}]*display:\s*'flex'/);
    expect(styles).toMatch(/sortRow:\s*\{[^}]*display:\s*'flex'/);
});
