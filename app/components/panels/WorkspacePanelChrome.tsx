import { Stack, Text } from '@astryxdesign/core';
import { AppIcon } from '@/components/icons/AppIcon';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { drawerChromeStyles, mobileShellStyles, settingsDrawerStyles } from '@/styles/workspace-panels.styles';

/**
 * Shared chrome for the top-center drawer panels (正则 / 世界书 / 设置 /
 * 消息渲染设置): an optional drag grabber, one title row, and a body that
 * fills the rest of the drawer. The header carries no controls — drawers
 * close via their shell nav entry, sibling-drawer mutual exclusion, or
 * Escape, and lock state lives only on the legacy side panels.
 */
export function WorkspacePanelChrome({
    title,
    icon,
    grabberId,
    settingsBody = false,
    children,
}: {
    title?: ReactNode;
    icon?: string;
    /** id for the drag grabber (legacy drag handlers resolve `#${hostId}header`). */
    grabberId?: string;
    settingsBody?: boolean;
    children: ReactNode;
}) {
    return (
        <Stack className={`workspace-panel-chrome ${stylex.props(drawerChromeStyles.panel).className ?? ''}`}>
            {grabberId ? <Stack id={grabberId} className={`drag-grabber ${stylex.props(mobileShellStyles.dragHandle).className ?? ''}`} aria-hidden="true"><AppIcon name="grip" /></Stack> : null}
            {title != null ? <Stack as="header" xstyle={drawerChromeStyles.header} className="wpc-header">
                <Stack className={`wpc-title ${stylex.props(drawerChromeStyles.title).className ?? ''}`}>
                    {icon ? <AppIcon name={icon} className={`wpc-title-icon ${stylex.props(drawerChromeStyles.titleIcon).className ?? ''}`} /> : null}
                    <Text as="span">{title}</Text>
                </Stack>
            </Stack> : null}
            <Stack className={`wpc-body ${stylex.props(drawerChromeStyles.body, settingsBody && settingsDrawerStyles.body).className ?? ''}`}>{children}</Stack>
        </Stack>
    );
}
