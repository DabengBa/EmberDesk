import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function expectTemplateFragment(source, templateId, fragment) {
    const templateStart = `<div id="${templateId}" className="template_element">`;
    const matcher = new RegExp(`${escapeRegex(templateStart)}[\\s\\S]*?${escapeRegex(fragment)}`);
    expect(source).toMatch(matcher);
}

describe('thumbnail lazy image loading templates', () => {
    test('workspace templates include lazy-loading and async-decoding on list avatar images', () => {
        const indexHtml = read('app/components/workspace/WorkspaceHostTemplates.tsx');

        expectTemplateFragment(indexHtml, 'character_template', '<img alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />');
        expectTemplateFragment(indexHtml, 'inline_avatar_template', '<img {...mergeSx(\'\', characterListStyles.inlineAvatarImage)} alt="" src="/img/No-Image-Placeholder.svg" loading="lazy" decoding="async" />');

        expect(indexHtml).not.toContain('id="group_member_template"');
        expect(indexHtml).not.toContain('id="group_avatars_template"');
    });

    test('character past chats show one thumbnail in the header rather than one per row', () => {
        const shellSource = read('app/lib/chat/history-ops.js');
        const selectChatSource = read('app/components/select-chat/SelectChatList.tsx');

        expect(shellSource).toContain("avatarImg: String(chatDetails?.avatarImgURL ?? '')");
        expect(shellSource).toContain('avatarImgURL: getThumbnailUrl(\'avatar\', characters[thisChid].avatar)');
        expect(shellSource).not.toContain('replaceWith(groupAvatar.clone())');
        expect(selectChatSource).not.toContain('<img');
        const popup = read('app/components/select-chat/SelectChatPopup.tsx');
        expect(popup.match(/src=\{listState\.avatarImg\}/g)).toHaveLength(1);
    });
});
