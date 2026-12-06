import { AiConfigPanel } from '../ai-config/AiConfigPanel';
import { PresetSaveButton } from '../ai-config/PresetActionsMenu';
import { PromptInspectorButton, PromptManagerAddButton, PromptManagerList, type PromptPanelBridge } from '../prompt-panel/PromptPanel';
import type { PresetService } from '../../lib/preset-service';

export function WorkspacePromptPanel({ bridge, presetService }: { bridge: PromptPanelBridge; presetService: PresetService }) {
    return <AiConfigPanel presetService={presetService} promptList={<PromptManagerList bridge={bridge} />} presetSaveButton={(onSave, busy) => <PresetSaveButton bridge={bridge} onSave={onSave} disabled={busy} />} promptHeaderActions={<><PromptInspectorButton bridge={bridge} /><PromptManagerAddButton bridge={bridge} /></>} />;
}
