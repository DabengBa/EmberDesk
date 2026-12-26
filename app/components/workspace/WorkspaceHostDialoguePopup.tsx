import { Heading, Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { DialoguePopupContent, DialoguePopupControls, DialoguePopupInput } from '../dialogue-popups/DialoguePopups';
import { m3PopupStyles } from '../../styles/m3-dialogues.styles';
import type { WorkspacePanelProps } from './workspace-entry';

// The dialogue overlay is a self-contained native-reuse popup; all content
// comes from the installed dialogue panel props.
export function WorkspaceHostDialoguePopup({ panels }: { panels?: WorkspacePanelProps }) {
    return (
        <Stack id="shadow_popup" xstyle={m3PopupStyles.overlay}>
            <Stack id="dialogue_popup" {...stylex.props(m3PopupStyles.shell)}>
                <Stack id="dialogue_popup_holder" {...stylex.props(m3PopupStyles.holder)}>
                    <Stack id="dialogue_popup_text" {...stylex.props(m3PopupStyles.content)}>
                        <Heading level={3}>text</Heading>
                    </Stack>
                    {panels && <DialoguePopupInput {...panels.dialogue.input} />}
                    <Stack id="dialogue_popup_controls" {...stylex.props(m3PopupStyles.controls)}>
                        {panels && <>
                            <DialoguePopupControls commands={panels.dialogue.commands} />
                            <DialoguePopupContent {...panels.dialogue.content} />
                        </>}
                    </Stack>
                </Stack>
            </Stack>
        </Stack>
    );
}
