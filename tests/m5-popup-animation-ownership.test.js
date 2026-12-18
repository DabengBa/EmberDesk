import fs from 'node:fs';

test('native popup animation and backdrop are owned by the React StyleX runtime', () => {
    const runtime = fs.readFileSync('../app/components/local-dialogs/PopupRuntime.tsx', 'utf8');
    const styles = fs.readFileSync('../app/components/local-dialogs/popup-animation.styles.ts', 'utf8');

    expect(fs.existsSync('../public/css/popup.css')).toBe(false);
    expect(runtime).toContain('popupAnimationStyles.shell');
    expect(runtime).toContain('options.animation ?? \'fast\'');
    expect(styles).toContain('stylex.keyframes');
    expect(styles).toContain('var(--animation-duration-slow)');
    expect(styles).toContain('var(--animation-duration)');
    expect(styles).toContain(':is(.popup[opening])');
    expect(styles).toContain('::backdrop');
    expect(styles).toContain('#toast-container');
    expect(styles).toContain('body.no-blur');
});

test('popup phase effects keep native showModal and afterAnimation timing', () => {
    const runtime = fs.readFileSync('../app/components/local-dialogs/PopupRuntime.tsx', 'utf8');
    expect(runtime).toContain('refs.dlg.setAttribute(\'opening\', \'\')');
    expect(runtime).toContain('refs.dlg.showModal()');
    expect(runtime).toContain('services.afterAnimation(refs.dlg');
    expect(runtime).toContain('refs.dlg.removeAttribute(\'opening\')');
    expect(runtime).toContain('refs.dlg.setAttribute(\'closing\', \'\')');
    expect(runtime).toContain('queueMicrotask(close)');
});
