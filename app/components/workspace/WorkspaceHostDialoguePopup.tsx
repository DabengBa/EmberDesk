import { Heading } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { DialoguePopupContent, DialoguePopupControls, DialoguePopupInput } from '../dialogue-popups/DialoguePopups';
import { m3PopupStyles } from '../../styles/m3-dialogues.styles';
import type { WorkspacePanelProps } from './workspace-entry';

// The dialogue overlay is a self-contained native-reuse popup; all content
// comes from the installed dialogue panel props.
export function WorkspaceHostDialoguePopup({ panels }: { panels?: WorkspacePanelProps }) {
    return (
        <div id="shadow_popup" {...stylex.props(m3PopupStyles.overlay)}>
            <div id="dialogue_popup" {...stylex.props(m3PopupStyles.shell)}>
                <div id="dialogue_popup_holder" {...stylex.props(m3PopupStyles.holder)}>
                    <div id="dialogue_popup_text" {...stylex.props(m3PopupStyles.content)}>
                        <Heading level={3} className="margin0">text</Heading>
                    </div>
                    {panels && <DialoguePopupInput {...panels.dialogue.input} />}
                    <div id="dialogue_popup_controls" {...stylex.props(m3PopupStyles.controls)}>
                        {panels && <>
                            <DialoguePopupControls commands={panels.dialogue.commands} />
                            <DialoguePopupContent {...panels.dialogue.content} />
                        </>}
                    </div>
                </div>
            </div>
        </div>
    );
}
