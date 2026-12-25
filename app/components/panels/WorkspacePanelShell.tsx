import { Button, Collapsible, Stack, Text } from '@astryxdesign/core';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { workspacePanelStyles } from '../../styles/workspace-panels.styles.js';

type WorkspacePanelKind = 'worldInfo' | 'mainChatMessageList' | 'characterAuthoring';
type WorkspacePanelStatus = 'idle' | 'loading' | 'empty' | 'success' | 'error';
interface WorkspacePanelLegacySlot {
    id: string;
    label: string;
    ready?: boolean;
}
interface WorkspacePanelRecoveryAction {
    id: string;
    label: string;
    disabled?: boolean;
    onClick: () => void;
}

const panelShellStyles = stylex.create({
    fillColumn: {
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 auto',
        minHeight: 0,
        height: '100%',
        overflow: 'hidden',
    },
    diagnostics: {
        color: 'color-mix(in srgb, var(--SmartThemeBodyColor) 72%, var(--SmartThemeBlurTintColor) 28%)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'color-mix(in srgb, var(--SmartThemeBorderColor) 70%, transparent)',
        borderRadius: '5px',
        backgroundColor: 'color-mix(in srgb, var(--SmartThemeBlurTintColor) 70%, var(--black50a) 30%)',
        padding: '2px 5px',
        fontSize: 'calc(var(--mainFontSize) * 0.9)',
    },
});

function getWorkspacePanelVisibleStatusLabel(status: WorkspacePanelStatus) {
    switch (status) {
        case 'loading':
            return 'opening';
        case 'empty':
            return 'needs setup';
        case 'error':
            return 'needs attention';
        case 'idle':
            return 'idle';
        case 'success':
        default:
            return 'ready';
    }
}

export function WorkspacePanelShell({
    kind,
    title,
    status,
    actions = [],
    legacyBoundary,
    hideDiagnostics = false,
    hideTitle = false,
    fillHeight = false,
    slots = [],
    children,
}: {
    kind: WorkspacePanelKind;
    title: string;
    status: WorkspacePanelStatus;
    actions?: WorkspacePanelRecoveryAction[];
    legacyBoundary?: string;
    hideDiagnostics?: boolean;
    hideTitle?: boolean;
    fillHeight?: boolean;
    slots?: WorkspacePanelLegacySlot[];
    children: ReactNode;
}) {
    const boundaryAttributes = legacyBoundary ? {
        [`data-${kind.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}-legacy-boundary`]: legacyBoundary,
    } : {};
    const showStatusBadge = status === 'loading' || status === 'error';
    const fillColumnStyle = fillHeight ? stylex.props(panelShellStyles.fillColumn) : null;

    return (
        <Stack
            as="section"
            {...(fillColumnStyle ?? {})}
            className={`emberdesk-react-workspace-panel${fillColumnStyle?.className ? ` ${fillColumnStyle.className}` : ''}`}
            data-react-workspace-panel={kind}
            data-react-workspace-panel-shell={kind}
            data-workspace-panel-status={status}
            {...boundaryAttributes}
        >
            <Stack
                {...(fillColumnStyle ?? {})}
                className={`flex-container flexFlowColumn gap8${fillColumnStyle?.className ? ` ${fillColumnStyle.className}` : ''}`}
            >
                {!hideTitle || showStatusBadge ? (
                    <Stack className="flex-container justifyspacebetween alignitemscenter gap8">
                        {!hideTitle ? <Stack className="title_restorable">{title}</Stack> : <Stack as="span" direction="horizontal" aria-hidden="true" />}
                        {showStatusBadge ? (
                            <Text
                                as="span"
                                {...stylex.props(
                                    workspacePanelStyles.statusBadge,
                                    status === 'loading' ? workspacePanelStyles.statusBadgeLoading : workspacePanelStyles.statusBadgeError,
                                )}
                                data-workspace-panel-status={status}
                            >
                                {getWorkspacePanelVisibleStatusLabel(status)}
                            </Text>
                        ) : null}
                    </Stack>
                ) : null}
                {actions.length > 0 ? (
                    <Stack
                        {...stylex.props(workspacePanelStyles.recovery)}
                        data-workspace-panel-recovery-state={status}
                    >
                        <Stack {...stylex.props(workspacePanelStyles.recoveryActions)}>
                            {actions.map(action => (
                                <Button
                                    key={action.id}
                                    variant="ghost"
                                    size="sm"
                                    className={`menu_button menu_button_icon ${stylex.props(workspacePanelStyles.recoveryActionButton).className ?? ''}`}
                                    data-workspace-panel-recovery-action={action.id}
                                    onClick={action.onClick}
                                    isDisabled={action.disabled}
                                    label={action.label}
                                />
                            ))}
                        </Stack>
                    </Stack>
                ) : null}
                {children}
                {!hideDiagnostics && (slots.length > 0 || status !== 'idle') ? (
                    <Collapsible
                        defaultIsOpen={false}
                        trigger="Diagnostics"
                        xstyle={panelShellStyles.diagnostics}
                        data-workspace-panel-diagnostics={kind}
                    >
                        <Stack className="flex-container flexFlowColumn gap4">
                            <Stack className="flex-container justifyspacebetween alignitemscenter gap8">
                                <Text as="span">Status</Text>
                                <Text
                                    as="span"
                                    {...stylex.props(
                                        workspacePanelStyles.statusBadge,
                                        status === 'loading' ? workspacePanelStyles.statusBadgeLoading : status === 'error' ? workspacePanelStyles.statusBadgeError : null,
                                    )}
                                    data-workspace-panel-status={status}
                                >{status}</Text>
                            </Stack>
                            {slots.length > 0 ? (
                                <Stack className="flex-container flexFlowColumn gap4" data-workspace-legacy-slots={kind}>
                                    {slots.map(slot => {
                                        return (
                                            <Stack
                                                key={slot.id}
                                                {...stylex.props(workspacePanelStyles.legacySlot)}
                                                data-workspace-legacy-slot={slot.id}
                                                data-workspace-legacy-slot-ready={slot.ready ? 'true' : 'false'}
                                            >
                                                <Text as="span">{slot.label}</Text>
                                                <Text
                                                    as="span"
                                                    {...stylex.props(
                                                        workspacePanelStyles.legacySlotStatus,
                                                        slot.ready ? workspacePanelStyles.legacySlotStatusReady : workspacePanelStyles.legacySlotStatusPending,
                                                    )}
                                                    data-workspace-panel-legacy-ready={slot.ready ? 'true' : 'false'}
                                                >
                                                    {slot.ready ? 'Ready' : 'Legacy'}
                                                </Text>
                                            </Stack>
                                        );
                                    })}
                                </Stack>
                            ) : null}
                        </Stack>
                    </Collapsible>
                ) : null}
            </Stack>
        </Stack>
    );
}
