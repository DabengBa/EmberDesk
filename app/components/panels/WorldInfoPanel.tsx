import * as stylex from '@stylexjs/stylex';

import { WorkspacePanelChrome } from './WorkspacePanelChrome';
import { translate, useTranslated } from '@/compat/i18n.js';
import { dragDropStyles } from '@/styles/workspace-panels.styles';
import { worldInfoDrawerGeometryStyles, worldInfoNativePopupStyles } from '@/styles/world-info-workbench.styles';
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
                {selectorRuntime && <WorldInfoEditorMirror runtime={selectorRuntime} />}
                <section id="wiEditorPanel" hidden>
                    <div id="world_popup" data-deferred-panel="world-info-body" {...stylex.props(worldInfoNativePopupStyles.root)}>
                        <div className="deferred-panel-placeholder" style={{ padding: '1em', color: 'var(--SmartThemeQuoteColor)', textAlign: 'center' }}>
                            <i className="fa-solid fa-spinner fa-spin" /> <span>{translate('Loading…')}</span>
                        </div>
                    </div>
                </section>
            </div>
        </WorkspacePanelChrome>
    );
}
