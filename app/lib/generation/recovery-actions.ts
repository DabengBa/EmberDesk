// Owns generation auto-recovery status transitions. Row mutation stays with C.

export function createGenerationRecoveryActions(ports: any) {
    function clearGenerationAutoRecoveryStatus(messageId: any) {
        ports.setMessageUiState(messageId, {
            recoveryStatus: null,
            recoveryStage: null,
            failureNoticeVisible: false,
        });
    }

    function showGenerationAutoRecoveryStatus(messageId: any, status: any, recoveryStage = 'primary') {
        ports.setMessageUiState(messageId, {
            recoveryStatus: String(status ?? ''),
            recoveryStage: recoveryStage === 'fallback' ? 'fallback' : 'primary',
            failureNoticeVisible: false,
        });
    }

    function clearGenerationAttemptMessage(messageId: any) {
        const message = ports.getChat()[messageId];
        if (message && !message.is_user && !message.is_system) {
            message.mes = '';
            if (message.extra) {
                delete message.extra.reasoning;
                delete message.extra.reasoning_duration;
                delete message.extra.token_count;
                delete message.extra.time_to_first_token;
            }
        }

        ports.clearMessageUiState(messageId);
        void ports.mountMessageList();
    }

    function isAssistantRecoveryMessageId(messageId: any) {
        const message = ports.getChat()[messageId];
        return typeof messageId === 'number' && messageId >= 0 && message && !message.is_user && !message.is_system;
    }

    async function replaceAssistantRecoveryMessage(messageId: any, options: any) {
        return ports.replaceRecoveryMessage(messageId, {
            ...options,
            render() {
                ports.scheduleRefresh();
            },
        });
    }

    function getGenerationLifecycleStatusLabels() {
        return {
            primaryRetry: ports.t`正在重试`,
            fallback: ports.t`正在使用备用服务商`,
        };
    }

    function showGenerationFailureRecovery(messageId: any) {
        ports.setMessageUiState(messageId, {
            recoveryStatus: null,
            recoveryStage: null,
            failureNoticeVisible: true,
        });
    }

    return {
        clearGenerationAutoRecoveryStatus,
        showGenerationAutoRecoveryStatus,
        clearGenerationAttemptMessage,
        isAssistantRecoveryMessageId,
        replaceAssistantRecoveryMessage,
        getGenerationLifecycleStatusLabels,
        showGenerationFailureRecovery,
    };
}
