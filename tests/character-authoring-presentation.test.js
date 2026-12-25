import fs from 'node:fs';

const source = [
    'app/components/authoring/AuthoringWorkspacePanel.tsx',
    'app/components/authoring/AuthoringWorkspacePanelParts.tsx',
].map(sourcePath => fs.readFileSync(new URL(`../${sourcePath}`, import.meta.url), 'utf8')).join('\n');
const styles = [
    'app/styles/workspace-panels.styles.ts',
    'app/styles/workspace-panels.authoring-styles.styles-part1.ts',
    'app/styles/workspace-panels.authoring-styles.styles-part2.ts',
    'app/styles/workspace-panels.authoring-styles.styles-part3.ts',
].map(stylePath => fs.readFileSync(new URL(`../${stylePath}`, import.meta.url), 'utf8')).join('\n');

describe('character authoring presentation', () => {
    test('omits unsupported-field notice and alternate greeting content preview', () => {
        const panel = source.slice(source.indexOf('    return (\n        <WorkspacePanelShell'), source.indexOf('export function AuthoringFieldLabel('));
        expect(panel).not.toMatch(/(?:title|content|text|label)=\{[^}]*unsupportedFields/);
        expect(panel).not.toContain('authoringStyles.panelWarning');
        expect(panel).not.toContain('authoringStyles.greetingPreview');
    });

    test('localizes mode labels and character counts as complete phrases', () => {
        const panel = source.slice(source.indexOf('export function AuthoringWorkspacePanel('));
        // The editing-mode kicker was removed; the header keeps save status only.
        expect(panel).not.toContain('\'Editing\'');
        expect(panel).toContain('translate(\'${0} characters\').replace(\'${0}\', String(descriptionValue.length))');
    });

    test('makes long-text expansion discoverable and gives toolbar actions a shared hierarchy', () => {
        expect(source).toContain('tooltip={translate(\'Maximize editing\')}');
        // Icon-only expand affordance — no visible 'Expand' label text.
        expect(source).not.toContain('{translate(\'Expand\')}');
        expect(source).toContain('fa-solid fa-expand');
        expect(styles).toContain('resize: \'vertical\'');
        expect(styles).toContain('secondaryText:');
        expect(source).toContain('authoringStyles.toolbar');
        expect(source).toContain('authoringStyles.toolbarButton');
        expect(styles).toContain('toolbar:');
    });
});
