import fs from 'node:fs';

test('React owns popup close and input spacing without duplicate legacy rules', () => {
    const runtime = fs.readFileSync('../app/components/local-dialogs/PopupRuntime.tsx', 'utf8');
    expect(fs.existsSync('../public/css/popup.css')).toBe(false);
    expect(runtime).toContain('popupControlStyles.close');
    expect(runtime).toContain('popupControlStyles.inputs');
    expect(runtime).toContain('popupControlStyles.input');
});
