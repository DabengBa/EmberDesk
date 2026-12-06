import { describe, expect, test } from '@jest/globals';
import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('workspace host StyleX prop safety', () => {
    test('mergeSx never forwards compiled class-name strings into stylex.props', () => {
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const bridge = read('app/compat/workspace-chat-media-presentation.ts');

        expect(host).toMatch(/type MergeStyleArg = StyleXStyles \| CompiledStyles \| string \| false \| null \| undefined;/);
        expect(host).toMatch(/if \(typeof item === 'string'\) classes\.push\(item\);\n\s*else styles\.push\(item\);/);
        expect(host).toMatch(/\.\.\.styleList: MergeStyleArg\[\]/);
        expect(host).toMatch(/const \[classes, styles\] = splitStyleArgs\(styleList\);/);
        expect(host).toMatch(/stylex\.props\(\.\.\.styles\)/);
        expect(host).toMatch(/withLegacyClass\(\[legacyClass, \.\.\.classes\]\.filter\(Boolean\)\.join\(' '\), sx\)/);
        expect(bridge).toContain('chatMediaPresentationClasses');
    });
});
