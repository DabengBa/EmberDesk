import { flushSync } from 'react-dom';
import { transitionOpacity } from '../../public/scripts/chat-ui-motion.js';
import { t } from '../lib/i18n/index.ts';

import { createDialogueController, createDialoguePresentationController, createLegacyDialogueRuntime, getWorkspaceBulkDeleteController } from '../lib/dialogue-service';
import { animation_duration, animation_easing } from '../lib/workspace-motion';

export { getWorkspaceBulkDeleteController } from '../lib/dialogue-service';

export function createWorkspaceBulkDeleteProps(deleteFrom: (index: number) => Promise<boolean>, requestComposerFocus: () => void) {
    return {
        controller: getWorkspaceBulkDeleteController(),
        deletingLabel: () => t`Deleting messages…`,
        deleteFrom,
        requestComposerFocus,
    };
}

function createRuntime(
    controller: Parameters<typeof createLegacyDialogueRuntime>[0]['controller'],
    presentation: Parameters<typeof createLegacyDialogueRuntime>[0]['presentation'],
) {
    return createLegacyDialogueRuntime({
        controller,
        document,
        presentation,
        transitionOpacity: (element, options) => transitionOpacity(element as HTMLElement, options),
        getAnimationDuration: () => animation_duration,
        getAnimationEasing: () => animation_easing,
        translate: t,
        isNode: content => content instanceof Node,
    });
}

let runtime: ReturnType<typeof createRuntime> | undefined;

export function callPopup(...args: Parameters<ReturnType<typeof createRuntime>['callPopup']>) {
    return (runtime ??= createRuntime(null, null)).callPopup(...args);
}

export function runDialoguePopupCommand(command: string) {
    return (runtime ??= createRuntime(null, null)).runDialoguePopupCommand(command);
}

export function createWorkspaceDialogueProps() {
    const controller = createDialogueController();
    const shadow = document.getElementById('shadow_popup');
    let fadeOutFinished = Promise.resolve();
    const presentation = createDialoguePresentationController({
        show: () => { if (shadow) shadow.style.display = 'block'; },
        fadeIn: () => transitionOpacity(shadow, { opacity: 1, duration: animation_duration, easing: animation_easing }),
        fadeOut: () => {
            fadeOutFinished = new Promise<void>(resolve => {
                if (!shadow) return resolve();
                transitionOpacity(shadow, { opacity: 0, duration: animation_duration, easing: animation_easing, settled: resolve });
            });
        },
        hide: kind => {
            const shadowPopup = document.getElementById('shadow_popup');
            const dialoguePopup = document.getElementById('dialogue_popup');
            if (shadowPopup) shadowPopup.style.display = 'none';
            dialoguePopup?.classList.remove('large_dialogue_popup');
            if (kind === 'confirm') dialoguePopup?.classList.remove('wide_dialogue_popup');
        },
        schedule: callback => { void fadeOutFinished.then(callback); },
    });
    runtime = createRuntime(controller, {
        open: content => flushSync(() => presentation.open(content)),
        close: kind => presentation.close(kind),
    });
    return {
        input: { controller },
        content: { controller: presentation, renderContent: runtime.replaceDialogueContent },
        commands: {
            confirmDialoguePopup: () => runDialoguePopupCommand('confirmDialoguePopup'),
            cancelDialoguePopup: () => runDialoguePopupCommand('cancelDialoguePopup'),
        },
    };
}
