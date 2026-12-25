import { Button, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { workspaceStartupStyles as startupStyles } from './workspace-startup.styles';

// Loading/failure overlay shown until the native workspace startup resolves.
export function WorkspaceHostStartupOverlay({ startup }: { startup: 'loading' | 'ready' | 'failed' }) {
    return (
            <Stack id="workspace-startup" xstyle={startupStyles.root}>
                <Stack className="workspace-startup-chat" xstyle={startupStyles.chat}>
                    {startup === 'failed' ? (
                        <Stack className="workspace-startup-error" xstyle={startupStyles.error}>
                            <Text as="p" role="alert">{translate('Unable to start the workspace.')}</Text>
                            <Button variant="ghost" size="sm" className="menu_button" xstyle={startupStyles.reloadButton} onClick={() => location.reload()} label={translate('Reload page')} />
                        </Stack>
                    ) : (
                        <>
                            <Stack className="workspace-startup-lines" xstyle={startupStyles.lines} aria-hidden="true">
                                <Stack as="span" direction="horizontal" xstyle={startupStyles.skeletonBar} />
                                <Stack as="span" direction="horizontal" xstyle={[startupStyles.skeletonBar, startupStyles.skeletonBarShort]} />
                            </Stack>
                            <Stack className="workspace-startup-lines workspace-startup-lines-user" xstyle={[startupStyles.lines, startupStyles.linesUser]} aria-hidden="true">
                                <Stack as="span" direction="horizontal" xstyle={startupStyles.skeletonBar} />
                            </Stack>
                            <output className={`workspace-startup-status ${stylex.props(startupStyles.status).className ?? ''}`.trim()}>{translate('Loading workspace…')}</output>
                        </>
                    )}
                </Stack>
                <Stack className="workspace-startup-composer" xstyle={startupStyles.composer} aria-hidden="true">
                    <Stack as="span" direction="horizontal" xstyle={[startupStyles.skeletonBar, startupStyles.composerLeft]} />
                    <Stack as="span" direction="horizontal" xstyle={[startupStyles.skeletonBar, startupStyles.composerRight]} />
                </Stack>
            </Stack>
    );
}
