// Produces the prompt panel and prompt inspector bridges consumed by React.
// Focus/mount remains with E; this module only composes state and commands.

export function createGenerationPromptBridges(ports) {
    const storage = ports.storage ?? globalThis;

    function getPromptPanelBridge(presetService) {
        if (storage.__emberDeskPromptPanelBridge && typeof storage.__emberDeskPromptPanelBridge === 'object') {
            return storage.__emberDeskPromptPanelBridge;
        }

        const getOrderList = () => ports.order() ?? [];
        const ensureOrderList = () => {
            const current = getOrderList();
            if (current.length || !ports.characterSelected()) return current;
            const ensured = ports.ensureOrder();
            return Array.isArray(ensured) && ensured.length ? ensured : getOrderList();
        };

        const panel = ports.createPromptPanelService({
            settings: ports.settings,
            order: getOrderList,
            ensureOrder: ensureOrderList,
            save: ports.save,
            syncTools: ports.syncTools,
            uuid: ports.uuid,
            dirty: ports.dirty,
            normalizePipeline: ports.normalizePipeline,
            triggerTag: ports.triggerTag,
            toolNames: ports.toolNames,
            modelNames: ports.modelNames,
            count: ports.count,
            lastRunCounts: ports.lastRunCounts,
            bindEvents: changed => ports.bindEvents(presetService, changed),
            openInspector: ports.openInspector,
        });
        storage.__emberDeskPromptPanelBridge = panel;
        return panel;
    }

    function getPromptInspectorBridge() {
        if (storage.__emberDeskPromptInspectorBridge && typeof storage.__emberDeskPromptInspectorBridge === 'object') {
            return storage.__emberDeskPromptInspectorBridge;
        }

        const bridge = {
            actions() {
                const target = ports.usesWorkspaceGeneration() && ports.getWorkspaceGenerationTarget();
                const hasHistory = target && (target.temporary
                    ? target.history.length
                    : Boolean(target.version) && ports.getChat().length);
                return [
                    'send',
                    ...(hasHistory ? ['regenerate'] : []),
                    ...(hasHistory && ports.hasContinuableReply() ? ['continue'] : []),
                ];
            },
            preview(round = 0, action = 'send') {
                return ports.usesWorkspaceGeneration()
                    ? ports.previewWorkspaceGeneration(round, action)
                    : ports.previewNextGenerationRequest({ round });
            },
            close() {
                ports.closeInspector();
            },
        };
        storage.__emberDeskPromptInspectorBridge = bridge;
        return bridge;
    }

    return { getPromptPanelBridge, getPromptInspectorBridge };
}
