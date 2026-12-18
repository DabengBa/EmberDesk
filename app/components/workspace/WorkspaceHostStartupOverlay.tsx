import * as stylex from '@stylexjs/stylex';
import type { CSSProperties } from 'react';
import type { CompiledStyles, StyleXStyles } from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { workspaceStartupStyles as startupStyles } from './workspace-startup.styles';

type MergeStyleArg = StyleXStyles | CompiledStyles | string | false | null | undefined;
type MergeSx = (legacyClass: string, ...styleList: MergeStyleArg[]) => { className: string; style?: CSSProperties };

// Loading/failure overlay shown until the native workspace startup resolves.
export function WorkspaceHostStartupOverlay({ mergeSx, startup }: { mergeSx: MergeSx; startup: 'loading' | 'ready' | 'failed' }) {
    return (
            <div id="workspace-startup" {...stylex.props(startupStyles.root)}>
                <div {...mergeSx('workspace-startup-chat', startupStyles.chat)}>
                    {startup === 'failed' ? (
                        <div {...mergeSx('workspace-startup-error', startupStyles.error)}>
                            <p role="alert">{translate('Unable to start the workspace.')}</p>
                            <button type="button" {...mergeSx('menu_button', startupStyles.reloadButton)} onClick={() => location.reload()}>
                                {translate('Reload page')}
                            </button>
                        </div>
                    ) : (
                        <>
                            <div {...mergeSx('workspace-startup-lines', startupStyles.lines)} aria-hidden="true">
                                <span {...stylex.props(startupStyles.skeletonBar)} />
                                <span {...stylex.props(startupStyles.skeletonBar, startupStyles.skeletonBarShort)} />
                            </div>
                            <div {...mergeSx('workspace-startup-lines workspace-startup-lines-user', startupStyles.lines, startupStyles.linesUser)} aria-hidden="true">
                                <span {...stylex.props(startupStyles.skeletonBar)} />
                            </div>
                            <output {...mergeSx('workspace-startup-status', startupStyles.status)}>{translate('Loading workspace…')}</output>
                        </>
                    )}
                </div>
                <div {...mergeSx('workspace-startup-composer', startupStyles.composer)} aria-hidden="true">
                    <span {...stylex.props(startupStyles.skeletonBar, startupStyles.composerLeft)} />
                    <span {...stylex.props(startupStyles.skeletonBar, startupStyles.composerRight)} />
                </div>
            </div>
    );
}
