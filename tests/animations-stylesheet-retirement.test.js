import fs from 'node:fs';


const read = relativePath => fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');


test('legacy animations.css is no longer part of the served stylesheet graph', () => {
    const entries = [
        'index.html',
        'app/styles/workspace-effects.css',
        'app/components/workspace/workspace-entry.ts',
    ];

    for (const entry of entries) {
        expect(read(entry)).not.toMatch(/animations\.css/);
    }
    expect(fs.existsSync(new URL('../public/css/animations.css', import.meta.url))).toBe(false);
});

test('flash keeps the native class contract and matching local keyframes', () => {
    const css = read('app/styles/workspace-effects.css');

    expect(css).toMatch(/\.animated\s*\{[^}]*animation-duration:\s*var\(--animation-duration, 3s\)/);
    expect(css).toMatch(/\.flash\s*\{\s*animation-name:\s*emberdesk-flash/);
    expect(css).toMatch(/@keyframes emberdesk-flash\s*\{[\s\S]*?25%,\s*75%\s*\{\s*opacity:\s*0\.2/);
    expect(read('public/scripts/utils.js')).toContain('element.classList.add(\'flash\', \'animated\')');

});

test('legacy pulse migration keeps its keyframe semantics in StyleX', () => {

    const styles = read('app/styles/workspace-panels.drag-drop-styles.styles.ts');
    const host = read('app/components/workspace/WorkspaceHost.tsx');
    const worldInfoPanel = read('app/components/panels/WorldInfoPanel.tsx');


    expect(styles).toMatch(/const pulse = stylex\.keyframes\(\{[\s\S]*?'0%, 100%': \{ transform: 'scale\(1\)', filter: 'brightness\(1\.1\)' \}[\s\S]*?'50%': \{ transform: 'scale\(1\.01\)', filter: 'brightness\(1\.3\)' \}/);
    expect(styles).toMatch(/':is\(\.dragover:not\(\.no_animation\)\)':\s*\{\s*\[motionOk\]:\s*\{\s*animationName: pulse/);
    expect(host).toContain('dragDropStyles.target');
    expect(worldInfoPanel).toContain('const holder = stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target);');
    expect(worldInfoPanel).toContain('id="wi-holder" {...holder}');
});

test('legacy drawer scroll animation keeps its behavior in StyleX', () => {
    const styles = read('app/styles/workspace-panels.drawer-animation-styles.styles.ts');
    const host = read('app/components/workspace/WorkspaceHost.tsx');

    expect(styles).toMatch(/const hideScroll = stylex\.keyframes\(\{\s*'from, to': \{ overflowY: 'hidden' \}/);
    expect(styles).toContain('\'@supports selector(::-webkit-scrollbar-thumb)\'');
    expect(styles).toMatch(/animationName:\s*hideScroll/);
    expect(styles).toMatch(/animationDuration:\s*'var\(--animation-duration-2x\)'/);
    expect(styles).toMatch(/animationFillMode:\s*'backwards'/);
    expect(host).toContain('drawerAnimationStyles.open');
});
