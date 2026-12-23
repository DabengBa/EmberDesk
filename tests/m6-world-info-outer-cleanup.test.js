import { expect, test } from 'vitest';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('World Info retires its legacy editor shell and routes imports directly through the drawer', () => {
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const ui = readRepoFile('app/lib/world-info/world-info-panel-ui.ts');
    expect(panel).not.toContain('translate(\'World Info Editor\')');
    expect(panel).not.toContain('id="wiEditorPanel"');
    expect(panel).not.toContain('data-deferred-panel="world-info-body"');
    expect(panel).toContain('id="world_import_file"');
    expect(panel).not.toContain('WorldInfoEditorMirror');
    expect(ui).toContain('new DragAndDropHandler(\'#wi-holder\'');
});
