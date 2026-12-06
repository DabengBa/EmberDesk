import { useLayoutEffect } from 'react';
import type { ComponentProps } from 'react';
import type { ChatComposer } from '../composer/ChatComposer';
import type { CharacterPopup } from '../character-popup/CharacterPopup';
import type { RightNavPanel } from '../right-nav/RightNavPanel';
import type { WorkspacePromptPanel } from './WorkspacePromptPanel';
import type { SelectChatPopup } from '../select-chat/SelectChatPopup';
import type { WorldInfoSelectorRuntime } from '../panels/world-info-selector-types';
import type { ReactWorkspaceShellChromeProps, WorkspaceOptionsMenu } from '../../workspace-panels';
import type { DialogueDelMesRuntime, DialoguePopupContent, DialoguePopupControls, DialoguePopupInput } from '../dialogue-popups/DialoguePopups';
import { installWorkspaceI18n } from '../../compat/i18n.js';

import {
    activateWorkspaceRouteRuntime,
    applyWorkspaceRouteTargetFromRuntime,
    captureWorkspaceInitialRouteTarget,
} from '../../lib/workspace-route-bridge';
import { installWorkspaceRouteTargetHandler } from '../../stores/workspace-session-store';

/* Font Awesome variants were previously injected alongside the retired legacy
   stylesheet; they only need a stable insertion point in the document head. */
const legacyFontStylesheets = ['/css/brands.min.css', '/css/bright.min.css'] as const;

export function useWorkspacePresentation() {
    useLayoutEffect(() => {
        const { body, documentElement } = document;
        body.classList.remove('login');
        body.classList.add('no-blur');

        const fontAwesomeAnchor = document.head.querySelector('link[rel="stylesheet"][href="/css/fontawesome.min.css"]');
        const links = legacyFontStylesheets.map(path => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = path;
            if (fontAwesomeAnchor) {
                document.head.insertBefore(link, fontAwesomeAnchor.nextSibling);
            } else {
                document.head.append(link);
            }
            return link;
        });

        const updateHeight = () => documentElement.style.setProperty('--doc-height', `${window.innerHeight}px`);
        updateHeight();
        window.addEventListener('resize', updateHeight);
        return () => {
            for (const link of links) link.remove();
            window.removeEventListener('resize', updateHeight);
            documentElement.style.removeProperty('--doc-height');
            body.classList.remove('no-blur');
            body.classList.add('login');
        };
    }, []);
}

function loadClassicScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.addEventListener('load', () => resolve(), { once: true });
        script.addEventListener('error', () => reject(new Error(`Unable to load ${src}`)), { once: true });
        document.head.append(script);
    });
}

let startup: Promise<void> | undefined;

export type WorkspacePanelProps = {
    chrome: ReactWorkspaceShellChromeProps;
    composer: ComponentProps<typeof ChatComposer>;
    character: ComponentProps<typeof CharacterPopup>;
    library: ComponentProps<typeof RightNavPanel>;
    prompt: ComponentProps<typeof WorkspacePromptPanel>;
    history: ComponentProps<typeof SelectChatPopup>;
    worldInfoSelector: WorldInfoSelectorRuntime;
    options: ComponentProps<typeof WorkspaceOptionsMenu>;
    bulkDelete: DialogueDelMesRuntime;
    dialogue: {
        input: ComponentProps<typeof DialoguePopupInput>;
        content: ComponentProps<typeof DialoguePopupContent>;
        commands: NonNullable<ComponentProps<typeof DialoguePopupControls>>['commands'];
    };
    exportCharacter(format: string): void;
};

export function startWorkspace(commitPanels: (panels: WorkspacePanelProps) => void, revealWorkspace: () => void): Promise<void> {
    // StrictMode can run mount effects twice. The native workspace has one runtime per document.
    return startup ??= (async () => {
        captureWorkspaceInitialRouteTarget();
        activateWorkspaceRouteRuntime();
        installWorkspaceRouteTargetHandler(applyWorkspaceRouteTargetFromRuntime);
        const { prepareWorkspacePanels } = await import('../../compat/workspace-panels-entry');
        await prepareWorkspacePanels();

        await loadClassicScript('/lib/polyfill.js');
        // Use original URLs so dependencies and the browser entry share module state.
        // Preserve the original graph root: importing /script.js first breaks its i18n/power-user cycle.
        // Absolute URLs also prevent Vite dev from appending ?import to native module identities.
        const eventsPath = new URL('/lib/eventemitter.js', location.href).href;
        await import(/* @vite-ignore */ eventsPath);
        const i18nPath = new URL('/scripts/i18n.js', location.href).href;
        installWorkspaceI18n(await import(/* @vite-ignore */ i18nPath));
        const runtimePath = new URL('/script.js', location.href).href;
        const { startWorkspaceRuntime } = await import(/* @vite-ignore */ runtimePath);
        const { installFrontendFrameRuntime } = await import('../../compat/frontend-frames');
        await installFrontendFrameRuntime();
        await startWorkspaceRuntime(commitPanels, revealWorkspace);
    })();
}
