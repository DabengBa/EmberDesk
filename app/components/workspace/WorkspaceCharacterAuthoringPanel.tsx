import { Stack } from '@astryxdesign/core';
import { lazy, Suspense, useSyncExternalStore } from 'react';
import * as stylex from '@stylexjs/stylex';
import { authoringStyles } from '../../styles/workspace-panels.styles';
import { characterShellStyles } from '../../styles/character-contract.styles';
import {
    getCharacterAuthoringPanelProps,
    getCharacterAuthoringPanelServerProps,
    subscribeCharacterAuthoringPanelProps,
} from '../../lib/characters/authoring-panel-store';

const AuthoringWorkspacePanel = lazy(() => import('../authoring/AuthoringWorkspacePanel').then(m => ({ default: m.AuthoringWorkspacePanel })));

/** Declarative sole-owner of the character authoring editor inside the right nav. */
export function WorkspaceCharacterAuthoringPanel({ detailActionsHost }: { detailActionsHost: HTMLElement | null }) {
    const props = useSyncExternalStore(
        subscribeCharacterAuthoringPanelProps,
        getCharacterAuthoringPanelProps,
        getCharacterAuthoringPanelServerProps,
    );
    if (!props) return null;

    return (
        <Stack
            id="emberdesk-react-character-authoring-panel-host"
            className={`emberdesk-react-authoring-panel-host ${stylex.props(characterShellStyles.authoringPanelHost, authoringStyles.declarativeHost).className ?? ''}`}
        >
            <Suspense fallback={null}>
                <AuthoringWorkspacePanel kind="characterAuthoring" state={props.state} commands={props.commands} detailActionsHost={detailActionsHost} />
            </Suspense>
        </Stack>
    );
}
