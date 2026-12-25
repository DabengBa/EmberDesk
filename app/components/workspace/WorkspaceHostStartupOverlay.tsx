import { Button, Stack, Text } from '@astryxdesign/core';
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
            <Stack id="workspace-startup" {...stylex.props(startupStyles.root)}>
                <Stack {...mergeSx('workspace-startup-chat', startupStyles.chat)}>
                    {startup === 'failed' ? (
                        <Stack {...mergeSx('workspace-startup-error', startupStyles.error)}>
                            <Text as="p" role="alert">{translate('Unable to start the workspace.')}</Text>
                            <Button variant="ghost" size="sm" {...mergeSx('menu_button', startupStyles.reloadButton)} onClick={() => location.reload()} label={translate('Reload page')} />
                        </Stack>
                    ) : (
                        <>
                            <Stack {...mergeSx('workspace-startup-lines', startupStyles.lines)} aria-hidden="true">
                                <Stack as="span" direction="horizontal" {...stylex.props(startupStyles.skeletonBar)} />
                                <Stack as="span" direction="horizontal" {...stylex.props(startupStyles.skeletonBar, startupStyles.skeletonBarShort)} />
                            </Stack>
                            <Stack {...mergeSx('workspace-startup-lines workspace-startup-lines-user', startupStyles.lines, startupStyles.linesUser)} aria-hidden="true">
                                <Stack as="span" direction="horizontal" {...stylex.props(startupStyles.skeletonBar)} />
                            </Stack>
                            <output {...mergeSx('workspace-startup-status', startupStyles.status)}>{translate('Loading workspace…')}</output>
                        </>
                    )}
                </Stack>
                <Stack {...mergeSx('workspace-startup-composer', startupStyles.composer)} aria-hidden="true">
                    <Stack as="span" direction="horizontal" {...stylex.props(startupStyles.skeletonBar, startupStyles.composerLeft)} />
                    <Stack as="span" direction="horizontal" {...stylex.props(startupStyles.skeletonBar, startupStyles.composerRight)} />
                </Stack>
            </Stack>
    );
}
