import * as stylex from '@stylexjs/stylex';
import { SelectChatPopup } from '../select-chat/SelectChatPopup';
import { m3SelectChatStyles } from '../../styles/m3-dialogues.styles';
import { popupSafariStyles } from '../local-dialogs/popup-safari.styles';
import { dragDropStyles } from '@/styles/workspace-panels.styles';
import type { WorkspacePanelProps } from './workspace-entry';

// The chat-history selection popup is a declarative overlay; it renders the
// installed panel props and carries no host state.
export function WorkspaceHostSelectChatPopup({ panels }: { panels?: WorkspacePanelProps }) {
    return (
        <dialog id="shadow_select_chat_popup" {...stylex.props(m3SelectChatStyles.shadow)} aria-labelledby="selectChatPopupHeaderText">
            <div id="select_chat_popup" {...stylex.props(m3SelectChatStyles.shell, popupSafariStyles.selectChat, dragDropStyles.target)}>
                <div {...stylex.props(m3SelectChatStyles.host)} id="emberdesk-react-select-chat-host">
                    {panels && <SelectChatPopup {...panels.history} />}
                </div>
            </div>
        </dialog>
    );
}
