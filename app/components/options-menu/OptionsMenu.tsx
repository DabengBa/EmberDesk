import { Divider, Stack } from '@astryxdesign/core';
import { ContractButton } from '../contract/ContractButton';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import type { createPopper } from '../../lib/dom/floating-position';
import { cancelOpacity, transitionOpacity } from '../../lib/chat/ui-motion';
import { createOptionsMenuController } from '../../lib/history-panel-service';
import { optionsMenuStyles as styles } from './options-menu.styles';
import { getOptionsMenuBranchVisibilityState, subscribeOptionsMenuBranchVisibility } from './options-menu-state';

function mergeSx(
    legacyClass: string,
    ...styleList: ReadonlyArray<StyleXStyles | false | null | undefined>
): { className: string; style?: CSSProperties } {
    const sx = stylex.props(...styleList);
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

export type OptionsMenuRuntime = {
    button: HTMLElement;
    menu: HTMLElement;
    createPopper: typeof createPopper;
    getMotion(): { duration: number; easing: string };
    onOpen(): void;
};

export function OptionsMenu({ canRegenerate = false, canContinue = false, onCommand, runtime: suppliedRuntime, getRuntime, closeRef }: {
    canRegenerate?: boolean;
    canContinue?: boolean;
    onCommand?: (id: string) => void;
    runtime?: OptionsMenuRuntime;
    getRuntime?: () => OptionsMenuRuntime | undefined;
    closeRef: RefObject<(() => void) | null>;
}) {
    const branchVisibility = useSyncExternalStore(subscribeOptionsMenuBranchVisibility, getOptionsMenuBranchVisibilityState);
    const [rubyAvailable, setRubyAvailable] = useState(false);
    useEffect(() => {
        const status = (event: Event) => setRubyAvailable(Boolean((event as CustomEvent<{ available: boolean }>).detail?.available));
        document.addEventListener('emberdesk:ruby-status', status);
        return () => document.removeEventListener('emberdesk:ruby-status', status);
    }, []);
    const showBackToMain = branchVisibility.showBackToMain;
    const runCommand = (id: string) => (event: React.MouseEvent<HTMLButtonElement>) => {
        if (!onCommand) return;
        event.stopPropagation();
        onCommand(id);
    };
    useLayoutEffect(() => {
        const runtime = suppliedRuntime ?? getRuntime?.();
        if (!runtime) return;
        const { button, menu } = runtime;
        let popper: ReturnType<typeof createPopper> | undefined;
        const controller = createOptionsMenuController({
            show() {
                button.setAttribute('aria-expanded', 'true');
                if (getComputedStyle(menu).display === 'none') {
                    menu.style.opacity = '0';
                    menu.style.display = 'block';
                }
                transitionOpacity(menu, { ...runtime.getMotion(), opacity: 1 });
                popper ??= runtime.createPopper(button, menu, { placement: 'top-start', modifiers: [{ name: 'offset', options: { offset: [0, 7] } }] });
                void popper.update();
                runtime.onOpen();
            },
            hide() {
                button.setAttribute('aria-expanded', 'false');
                transitionOpacity(menu, { ...runtime.getMotion(), opacity: 0, complete: () => { menu.style.display = 'none'; } });
                void popper?.update();
            },
            focus: () => button.focus(),
        });
        const detach = controller.attach(button, button.ownerDocument, () => menu.matches(':hover, :focus-within') || button.matches(':hover, :focus'));
        closeRef.current = controller.close;
        return () => {
            closeRef.current = null;
            detach();
            cancelOpacity(menu);
            popper?.destroy();
            menu.style.display = 'none';
            button.setAttribute('aria-expanded', 'false');
        };
    }, [suppliedRuntime, getRuntime, closeRef]);

    return (
        <>
        <Stack {...mergeSx('options-content', styles.content)}>
            <ContractButton className="displayNone" variant="ghost" xstyle={[styles.item, styles.hiddenItem]} label="Close chat" />
            <ContractButton id="option_regenerate" variant="ghost" xstyle={styles.item} label="Regenerate reply" icon={<i className="fa-solid fa-rotate-right" aria-hidden="true" />} tabIndex={0} disabled={!canRegenerate} onClick={runCommand('option_regenerate')} />
            <ContractButton id="option_continue" variant="ghost" xstyle={styles.item} label="Continue reply" icon={<i className="fa-solid fa-forward" aria-hidden="true" />} tabIndex={0} disabled={!canContinue} onClick={runCommand('option_continue')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <ContractButton id="option_start_new_chat" variant="ghost" xstyle={styles.item} label="Start new chat" icon={<i className="fa-solid fa-comment-medical" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_start_new_chat')} />
            <ContractButton id="option_select_chat" variant="ghost" xstyle={styles.item} label="Manage chat files" icon={<i className="fa-solid fa-folder-open" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_select_chat')} />
            <ContractButton id="option_close_chat" variant="ghost" xstyle={styles.item} label="Close chat" icon={<i className="fa-solid fa-comment-slash" aria-hidden="true" />} onClick={runCommand('option_close_chat')} />
            <ContractButton id="option_back_to_main" variant="ghost" xstyle={styles.item} label="Back to parent chat" icon={<i className="fa-solid fa-arrow-left" aria-hidden="true" />} style={showBackToMain ? undefined : { display: 'none' }} onClick={runCommand('option_back_to_main')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <ContractButton id="option_chat_memory" variant="ghost" xstyle={styles.item} label="Chat memory" icon={<i className="fa-solid fa-brain" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_chat_memory')} />
            {rubyAvailable && <ContractButton id="option_ruby" variant="ghost" xstyle={styles.item} label="Story analysis (Ruby)" tabIndex={0} onClick={event => { document.dispatchEvent(new Event('emberdesk:ruby-open')); runCommand('option_ruby')(event); }} />}
            <ContractButton id="option_wire_log" variant="ghost" xstyle={styles.item} label="Wire Log" icon={<i className="fa-solid fa-diagram-project" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_wire_log')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <ContractButton id="option_delete_mes" variant="ghost" xstyle={[styles.item, styles.dangerItem]} label="Delete messages" icon={<i className="fa-solid fa-trash-can" aria-hidden="true" />} tabIndex={0} className="options-menu-danger" onClick={runCommand('option_delete_mes')} />
        </Stack>
        </>
    );
}
