import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 chat presentation stylesheet ownership', () => {
    const styleSources = [
        read('app/styles/m3-chat.styles.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part1.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part2.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part3.ts'),
    ];

    test('React-owned message typography, controls and narrow rules have one StyleX owner', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = styleSources.join('\n');
        const host = read('app/components/main-chat/MainChatMessageRow.tsx');

        // Replaced declarations must not remain as parallel global owners.
        expect(base).not.toMatch(/\.mes_block\s*\{[^}]*padding-top:/);
        expect(base).not.toMatch(/\.ch_name\s*\{\s*font-weight:\s*bolder/);
        expect(base).not.toMatch(/\.ch_name \.timestamp\s*\{[^}]*opacity:/);
        expect(base).not.toMatch(/\.ch_name \.mes_ghost\s*\{[^}]*opacity:/);
        expect(base).not.toMatch(/\.mes_buttons,\s*\.extraMesButtons\s*\{/);
        expect(base).not.toMatch(/\.extraMesButtons\.visible\s*\{/);
        expect(base).not.toMatch(/\.extraMesButtons\.visible \.mes_menu_label\s*\{/);
        expect(base).not.toMatch(/\.generation_failure_notice\s*\{/);
        expect(base).not.toMatch(/\.generation_reply_retry\s*\{/);
        expect(base).not.toMatch(/\.mes_reasoning_actions\s*\{/);

        // Turn-card surfaces and user accents are owned by the React row owner.
        expect(base).not.toMatch(/#chat > \.mes\[data-turn-card\] \.mes_block \{/);
        expect(base).not.toMatch(/#chat > \.mes\[data-turn-card\]\[is_user="true"\] \.mes_block \{/);
        expect(styles).toMatch(/turnCardBlock:\s*\{[\s\S]*backgroundColor: 'transparent'/);
        expect(styles).toMatch(/turnCardUserBlock:\s*\{[\s\S]*backgroundColor: '#22201D'/);
        expect(host).toContain('turnCard && m3ChatStyles.turnCardBlock');
        expect(host).toContain('turnCard && message.role === \'user\' && m3ChatStyles.turnCardUserBlock');

        expect(base).not.toMatch(/\.mes \.mes_video_container \.mes_img_swipes \{/);
        expect(base).not.toMatch(/\.mes_img_swipes \.right_menu_button/);

        // Message text typography is owned by the existing React row owner.
        expect(styles).toMatch(/nameRow:\s*\{[\s\S]*fontWeight: 'bolder'/);

        expect(styles).toMatch(/timestamp:\s*\{[\s\S]*fontSize: 'calc\(var\(--mainFontSize\) \* 0\.7\)'/);
        expect(styles).toMatch(/timestamp:\s*\{[^}]*opacity: 0\.6,/);
        expect(styles).toMatch(/text:\s*\{[\s\S]*textAlign: 'left'/);
        expect(styles).toMatch(/\[NARROW\]: \{[\s\S]*flexWrap: 'wrap'/);
        expect(styles).toMatch(/assistantNote:\s*\{[\s\S]*':is\(div\[data-type="assistant_note"\]:has\(\.assistant_note_export\)\)'/);
        expect(styles).toMatch(/assistantNote:[\s\S]*':is\(div\[data-type="assistant_note"\]:has\(\.assistant_note_export\) > div\)'/);

        // Controls and responsive variations are owned by existing constants.
        expect(styles).toMatch(/menuGroup:\s*\{[\s\S]*flexDirection: 'column'/);
        expect(styles).toMatch(/menuGroupDivider:[\s\S]*':is\(\+ \.mes_menu_group\)'/);
        expect(styles).toMatch(/menuLabel:\s*\{[\s\S]*fontSize: 'calc\(var\(--mainFontSize\) \* 0\.85\)'/);
        expect(styles).toMatch(/extraActionsVisible:\s*\{[\s\S]*actionButton:\s*\{/);
        expect(styles).toMatch(/actionButton:\s*\{[\s\S]*destructiveAction:\s*\{/);
        expect(styles).toMatch(/generationFailure:\s*\{[\s\S]*retryRow:\s*\{/);
        expect(styles).toMatch(/editButton:\s*\{[\s\S]*reasoningAction:\s*\{/);
        expect(styles).toMatch(/editDone:\s*\{[\s\S]*editCancel:\s*\{/);
        expect(styles).toMatch(/editDone:\s*\{[^}]*backgroundColor: 'rgb\(200 138 59 \/ 18%\)'/);
        expect(styles).toMatch(/editCancel:\s*\{[^}]*color: 'var\(--chat-meta-color\)'/);
        expect(styles).toMatch(/\[NARROW\]: \{[\s\S]*minWidth: 'calc\(var\(--avatar-base-width\) \* 0\.82\)'/);

        expect(host).not.toContain('mes_ghost');
        expect(host).toContain('appendSx(\'mes_menu_group\', m3ChatStyles.menuGroup, m3ChatStyles.menuGroupDivider)');
        expect(host).toContain('appendSx(\'mes_menu_label\', m3ChatStyles.menuLabel)');
        expect(host).toContain('appendSx(\'generation_failure_notice\', m3ChatStyles.generationFailure)');
        expect(host).toContain('appendSx(\'generation_reply_retry\', m3ChatStyles.retryRow)');
        expect(host).toContain('appendSx(\'menu_button\', m3ChatStyles.retryButton)');
        expect(host).toContain('appendSx(\'mes_reasoning_actions flex-container\', m3ChatStyles.reasoningActions)');
        expect(host).toContain('appendSx(\'mes_edit_done menu_button fa-solid fa-check\', m3ChatStyles.editButton, m3ChatStyles.editDone)');
        expect(host).toContain('appendSx(\'mes_edit_cancel menu_button fa-solid fa-xmark\', m3ChatStyles.editButton, m3ChatStyles.editCancel)');
        expect(host).toContain('appendSx(\'mes_edit_delete menu_button fa-solid fa-trash-can\', m3ChatStyles.editButton, m3ChatStyles.destructiveAction)');
        expect(host).toContain('appendSx(\'mes_button mes_edit_delete fa-solid fa-trash-can\', m3ChatStyles.actionButton, m3ChatStyles.menuActionButton, m3ChatStyles.destructiveAction)');
        for (const legacyClass of ['mes_edit_copy', 'mes_edit_add_reasoning', 'mes_edit_up', 'mes_edit_down']) {
            expect(host).toContain(`appendSx('${legacyClass} menu_button`);
        }
        expect(host.match(/appendSx\('mes_edit_[^']*menu_button[^']*', m3ChatStyles\.editButton/g)).toHaveLength(7);
        expect(host).toContain('appendSx(\'mes_text\', m3ChatStyles.text, m3ChatStyles.documentText, m3ChatStyles.assistantNote)');
        expect(host).toContain('appendSx(\'mes_file_wrapper\', m3ChatStyles.fileWrapper)');
    });

    test('generation status animation is owned by StyleX rather than global CSS', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = styleSources.join('\n');
        const host = read('app/components/main-chat/MainChatMessageRow.tsx');

        expect(base).not.toMatch(/@keyframes chat-generation-status-enter/);
        expect(base).not.toMatch(/@keyframes chat-generation-status-spin/);
        expect(base).not.toMatch(/\.generation_(?:auto_recovery|regeneration)_status \.fa-circle-notch/);

        expect(styles).toContain('const MOTION_OK = \'@media (prefers-reduced-motion: no-preference)\'');
        expect(styles).toMatch(/const generationStatusEnter = stylex\.keyframes\(\{[\s\S]*transform: 'translateY\(3px\)'/);
        expect(styles).toMatch(/const generationStatusSpin = stylex\.keyframes\(\{[\s\S]*transform: 'rotate\(360deg\)'/);
        expect(styles).toMatch(/generationStatus:\s*\{[\s\S]*animationName: generationStatusEnter/);
        expect(styles).toMatch(/generationStatusSpinner:\s*\{[\s\S]*animationName: generationStatusSpin/);
        expect(styles).not.toMatch(/animationName:\s*'chat-generation-status-/);

        expect(host).toContain('appendSx(\'generation_regeneration_status\', m3ChatStyles.generationStatus)');
        expect(host).toContain('appendSx(\'generation_auto_recovery_status\', m3ChatStyles.generationStatus)');
        expect(host.match(/appendSx\('fa-solid fa-circle-notch', m3ChatStyles\.generationStatusSpinner\)/g)).toHaveLength(2);
    });
});
