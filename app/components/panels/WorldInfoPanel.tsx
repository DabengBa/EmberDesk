import * as stylex from '@stylexjs/stylex';
import type { CSSProperties } from 'react';
import type { StyleXStyles } from '@stylexjs/stylex';
import { WorkspacePanelChrome } from './WorkspacePanelChrome';
import { translate, useTranslated } from '@/compat/i18n.js';
import { dragDropStyles } from '@/styles/workspace-panels.styles';
import { editorSectionStyles, worldInfoDrawerGeometryStyles, worldInfoNativePopupStyles } from '@/styles/world-info-workbench.styles';
import { WorkspaceWorldInfoPanel } from '../workspace/WorkspaceWorldInfoPanel';
import { WorldInfoEditorMirror } from './WorldInfoEditorMirror';
import type { WorldInfoSelectorRuntime } from './world-info-selector-types';

function mergeSx(legacyClass: string, ...styles: ReadonlyArray<StyleXStyles | false | null | undefined>) {
    const sx = stylex.props(...styles);
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

export function WorldInfoPanel({ selectorRuntime }: { selectorRuntime?: WorldInfoSelectorRuntime }) {
    useTranslated('');
    return (
        <WorkspacePanelChrome
            title={translate('World book')}
            icon="fa-solid fa-book-atlas"
            grabberId="WorldInfoheader"
        >
                <div id="wi-holder" {...mergeSx('margin5 wi-workbench', worldInfoDrawerGeometryStyles.holder)}>
                    <WorkspaceWorldInfoPanel />

                    <section id="wiEditorPanel" {...mergeSx('wi-section wi-editor-panel', editorSectionStyles.section, editorSectionStyles.editorPanel)} aria-labelledby="wiEditorPanelTitle">
                        <div {...mergeSx('wi-section-header', editorSectionStyles.header)}>
                            <div {...mergeSx('wi-section-heading', editorSectionStyles.heading)}>
                                <span id="wiEditorPanelTitle" {...mergeSx('wi-section-title', editorSectionStyles.title)}>{translate('World Info Editor')}</span>
                                <span {...mergeSx('wi-section-subtitle', editorSectionStyles.subtitle)}>{translate('Edit entries')}</span>
                            </div>
                        </div>
                        {selectorRuntime && <WorldInfoEditorMirror runtime={selectorRuntime} />}
                        <div id="world_popup" data-deferred-panel="world-info-body" {...stylex.props(dragDropStyles.target, worldInfoNativePopupStyles.root)}>
                            <div className="deferred-panel-placeholder" style={{ "padding": "1em", "color": "var(--SmartThemeQuoteColor)", "textAlign": "center" }}>
                                <i className="fa-solid fa-spinner fa-spin" /> <span >{translate('Loading…')}</span>
                            </div>
                        </div>
                    </section>
                </div>
        </WorkspacePanelChrome>
    );
}
