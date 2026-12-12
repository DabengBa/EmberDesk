import { expect, test } from '@jest/globals';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('World Info keeps its native mount hidden and routes imports through the visible drawer', () => {
    const panel = readRepoFile('app/components/panels/WorldInfoPanel.tsx');
    const ui = readRepoFile('public/scripts/world-info-panel-ui.js');
    expect(panel).not.toContain("translate('World Info Editor')");
    expect(panel).toMatch(/<section id="wiEditorPanel"[^>]*\bhidden\b/);
    expect(panel).toContain('id="world_popup" data-deferred-panel="world-info-body"');
    expect(panel).toContain('<WorldInfoEditorMirror runtime={selectorRuntime} />');
    expect(ui).toContain("new DragAndDropHandler('#wi-holder'");
});
