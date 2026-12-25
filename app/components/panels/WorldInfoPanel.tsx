import { Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';

import { WorkspacePanelChrome } from './WorkspacePanelChrome';
import { useTranslated } from '../../lib/i18n/index.ts';
import { dragDropStyles } from '@/styles/workspace-panels.styles';
import { worldInfoDrawerGeometryStyles } from '@/styles/world-info-workbench.styles';
import { WorkspaceWorldInfoPanel } from '../workspace/WorkspaceWorldInfoPanel';

export function WorldInfoPanel() {
    useTranslated('');
    const holder = stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target);
    return (
        <WorkspacePanelChrome>
            <Stack id="wi-holder" {...holder} className={`margin5 wi-workbench ${holder.className ?? ''}`}>
                <WorkspaceWorldInfoPanel />
                <input type="file" id="world_import_file" accept=".json,.lorebook,.png" name="avatar" multiple hidden />
            </Stack>
        </WorkspacePanelChrome>
    );
}
