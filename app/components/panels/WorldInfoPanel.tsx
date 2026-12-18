import * as stylex from '@stylexjs/stylex';

import { WorkspacePanelChrome } from './WorkspacePanelChrome';
import { useTranslated } from '@/compat/i18n.js';
import { dragDropStyles } from '@/styles/workspace-panels.styles';
import { worldInfoDrawerGeometryStyles } from '@/styles/world-info-workbench.styles';
import { WorkspaceWorldInfoPanel } from '../workspace/WorkspaceWorldInfoPanel';
import { WorldInfoEditorMirror } from './WorldInfoEditorMirror';
import type { WorldInfoSelectorRuntime } from './world-info-selector-types';

export function WorldInfoPanel({ selectorRuntime }: { selectorRuntime?: WorldInfoSelectorRuntime }) {
    useTranslated('');
    const holder = stylex.props(worldInfoDrawerGeometryStyles.holder, dragDropStyles.target);
    return (
        <WorkspacePanelChrome>
            <div id="wi-holder" {...holder} className={`margin5 wi-workbench ${holder.className ?? ''}`}>
                <WorkspaceWorldInfoPanel />
                <input type="file" id="world_import_file" accept=".json,.lorebook,.png" name="avatar" multiple hidden />
                {selectorRuntime && <WorldInfoEditorMirror runtime={selectorRuntime} />}
            </div>
        </WorkspacePanelChrome>
    );
}
