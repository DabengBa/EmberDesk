import fs from 'node:fs';

test('mobile composer rules have React StyleX owners, not mobile stylesheet owners', () => {
    const composer = fs.readFileSync('../app/components/composer/ChatComposer.tsx', 'utf8');
    const composerFields = fs.readFileSync('../app/components/composer/ChatComposerFields.tsx', 'utf8');
    const workspace = fs.readFileSync('../app/components/workspace/WorkspaceHost.tsx', 'utf8');
    expect(fs.existsSync('../public/css/mobile-styles.css')).toBe(false);
    expect(composerFields).toContain('composerStyles.leftControls');
    expect(composerFields).toContain('composerStyles.rightControls');
    expect(workspace).toContain('composerStyles.mobileForm');
});
