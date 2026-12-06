import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 avatar preview ownership', () => {
    test('zoomed avatar preview rules have a React StyleX owner, not the mobile stylesheet', () => {
        const base = read('app/styles/workspace-effects.css');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const styles = read('app/styles/workspace-panels.styles.ts');

        expect(fs.existsSync('../public/css/mobile-styles.css')).toBe(false);
        expect(base).not.toMatch(/\.zoomed_avatar\b/);
        expect(host).toMatch(/shellStyles\.zoomedAvatar/);
        expect(styles).toMatch(/zoomedAvatar:\s*\{/);
        expect(styles).toMatch(/zoomedAvatarClose/);
    });

    test('retired mobile rules are preserved by the StyleX owner and clone-attached classes', () => {
        const base = read('app/styles/workspace-effects.css');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const styles = read('app/styles/workspace-panels.styles.ts');

        expect(fs.existsSync('../public/css/mobile-styles.css')).toBe(false);
        expect(base).not.toMatch(/\.zoomed_avatar\b/);
        expect(host).toMatch(/mergeSx\('zoomed_avatar', shellStyles\.zoomedAvatar\)/);
        expect(host).toMatch(/mergeSx\('fa-fw fa-solid fa-circle-xmark dragClose', shellStyles\.zoomedAvatarClose\)/);
        expect(styles).toMatch(/zoomedAvatar:\s*\{[\s\S]*minWidth: '100px'/);
        expect(styles).toMatch(/zoomedAvatar:\s*\{[\s\S]*maxHeight: 'calc\(60dvh - 60px\)'/);
        expect(styles).toMatch(/zoomedAvatar:\s*\{[\s\S]*maxWidth: '90dvw'/);
        expect(styles).toMatch(/zoomedAvatarClose:\s*\{\s*display: 'unset'/);
    });
});
