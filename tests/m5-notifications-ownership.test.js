import fs from 'node:fs';

test('native notifications are owned by a compiled Vite entry and no legacy stylesheet remains', () => {
    const shim = fs.readFileSync('../public/scripts/notifications.js', 'utf8');
    const owner = fs.readFileSync('../app/compat/workspace-notifications.js', 'utf8');
    const styles = fs.readFileSync('../app/styles/notifications.styles.ts', 'utf8');
    const viteConfig = fs.readFileSync('../vite.config.ts', 'utf8');
    const workspaceEntry = fs.readFileSync('../app/components/workspace/workspace-entry.ts', 'utf8');

    expect(fs.existsSync('../public/css/notifications.css')).toBe(false);
    expect(shim).toContain('export * from \'/react/login/workspace/notifications.js\'');
    expect(shim).toContain('export { default } from \'/react/login/workspace/notifications.js\'');
    expect(owner).toContain('import { DOMPurify } from \'/lib.js\'');
    expect(owner).toContain('import * as stylex from \'@stylexjs/stylex\'');
    expect(owner).toContain('import { notificationStyles } from \'@/styles/notifications.styles\'');
    expect(owner).toContain('globalThis.emberDeskNotifications = notifications');
    expect(owner).toContain('export function setNotificationHtml');
    expect(owner).toContain('export { notifications }');
    expect(styles).toContain('stylex.create(');
    expect(styles).toContain('#toast-container');
    expect(styles).toContain('topRight:');
    expect(styles).toContain('bottomLeft:');
    expect(viteConfig).toContain('\'workspace/notifications\': \'/app/compat/workspace-notifications.js\'');
    expect(viteConfig).toContain('\'app/compat/workspace-notifications.js\'');
    expect(workspaceEntry).not.toContain('/css/notifications.css');
});
