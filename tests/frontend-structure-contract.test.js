import { describe, expect, test } from 'vitest';

import {
    expectButtonAffordance,
    expectContainsMarkers,
    expectDocumentOrder,
    expectNotContainsMarkers,
    expectUniqueMarker,
    getTagByClass,
    getTagById,
    readRepoFile,
} from './helpers/frontend-structure-contract.js';

describe('frontend structure contract helpers', () => {
    test('reads repository files and locates tags by id or class', () => {
        const rightNavPanel = readRepoFile('app/components/right-nav/RightNavPanel.tsx');

        expect(getTagById(rightNavPanel, 'result_info')).toContain('flex-container');
        expect(getTagById(rightNavPanel, 'charListFixedTop')).toContain('className={fixedTop.className}');
    });

    test('checks button affordance and readable marker failures', () => {
        const indexHtml = (readRepoFile('app/components/workspace/WorkspaceHost.tsx') + readRepoFile('app/components/workspace/WorkspaceHostTemplates.tsx') + readRepoFile('app/components/workspace/WorkspaceHostSelectChatPopup.tsx'));

        expectButtonAffordance(getTagByClass(indexHtml, 'editor_maximize'), 'Expand the editor', {
            contractName: 'expand alternate greeting editor button',
        });

        expect(() => getTagByClass(indexHtml, 'missing_contract_class', { contractName: 'sample contract' }))
            .toThrow('sample contract: expected a tag with class "missing_contract_class"');
    });

    test('checks marker presence absence uniqueness and document order', () => {
        const sample = '<section id="first"></section><button id="second" role="button"></button>';

        expectContainsMarkers(sample, ['id="first"', 'id="second"'], { contractName: 'sample markers' });
        expectNotContainsMarkers(sample, ['id="third"'], { contractName: 'sample markers' });
        expectUniqueMarker(sample, 'id="second"', { contractName: 'sample unique marker' });
        expectDocumentOrder(sample, ['id="first"', 'id="second"'], { contractName: 'sample order' });

        expect(() => expectDocumentOrder(sample, ['id="second"', 'id="first"'], { contractName: 'bad order' }))
            .toThrow('bad order: marker id="first" is not after the previous marker');
    });
});
