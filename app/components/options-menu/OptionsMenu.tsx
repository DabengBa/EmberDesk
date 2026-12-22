import { ContractButton } from '../contract/ContractButton';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react';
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

function MenuIcon({ children }: { children: ReactNode }) {
    return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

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
        <div {...mergeSx('options-content', styles.content)}>
            <ContractButton className="displayNone" variant="ghost" xstyle={[styles.item, styles.hiddenItem]} label="Close chat" />
            <ContractButton id="option_regenerate" variant="ghost" xstyle={styles.item} label="Regenerate reply" icon={<MenuIcon><path d="M20 7v5h-5" /><path d="M19 12a7 7 0 1 0 1 4" /></MenuIcon>} tabIndex={0} disabled={!canRegenerate} onClick={runCommand('option_regenerate')} />
            <ContractButton id="option_continue" variant="ghost" xstyle={styles.item} label="Continue reply" icon={<MenuIcon><path d="m5 5 8 7-8 7zM14 5l6 7-6 7z" /></MenuIcon>} tabIndex={0} disabled={!canContinue} onClick={runCommand('option_continue')} />
            <hr />
            <ContractButton id="option_start_new_chat" variant="ghost" xstyle={styles.item} label="Start new chat" icon={<MenuIcon><path d="M4 5h16v11H9l-5 4zM12 8v5M9.5 10.5h5" /></MenuIcon>} tabIndex={0} onClick={runCommand('option_start_new_chat')} />
            <ContractButton id="option_select_chat" variant="ghost" xstyle={styles.item} label="Manage chat files" icon={<MenuIcon><path d="M3 6h7l2 2h9v11H3z" /><path d="M3 6V5h7l2 2" /></MenuIcon>} tabIndex={0} onClick={runCommand('option_select_chat')} />
            <ContractButton id="option_close_chat" variant="ghost" xstyle={styles.item} label="Close chat" icon={<MenuIcon><path d="M5 5h14v11H9l-4 3zM9 9l6 5M15 9l-6 5" /></MenuIcon>} onClick={runCommand('option_close_chat')} />
            <ContractButton id="option_back_to_main" variant="ghost" xstyle={styles.item} label="Back to parent chat" icon={<MenuIcon><path d="m9 7-5 5 5 5M4 12h16" /></MenuIcon>} style={showBackToMain ? undefined : { display: 'none' }} onClick={runCommand('option_back_to_main')} />
            <hr />
            <ContractButton id="option_chat_memory" variant="ghost" xstyle={styles.item} label="Chat memory" icon={<MenuIcon><path d="M12 5a3 3 0 0 0-5-2 3 3 0 0 0-3 4 4 4 0 0 0 0 7 3 3 0 0 0 3 5 3 3 0 0 0 5 1zM12 5a3 3 0 0 1 5-2 3 3 0 0 1 3 4 4 4 0 0 1 0 7 3 3 0 0 1-3 5 3 3 0 0 1-5 1zM8 8c0 2 1 3 4 3M16 15c0-2-1-3-4-3" /></MenuIcon>} tabIndex={0} onClick={runCommand('option_chat_memory')} />
            {rubyAvailable && <ContractButton id="option_ruby" variant="ghost" xstyle={styles.item} label="Story analysis (Ruby)" tabIndex={0} onClick={event => { document.dispatchEvent(new Event('emberdesk:ruby-open')); runCommand('option_ruby')(event); }} />}
            <ContractButton id="option_wire_log" variant="ghost" xstyle={styles.item} label="Wire Log" icon={<MenuIcon><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-4h12v4" /></MenuIcon>} tabIndex={0} onClick={runCommand('option_wire_log')} />
            <hr />
            <ContractButton id="option_delete_mes" variant="ghost" xstyle={[styles.item, styles.dangerItem]} label="Delete messages" icon={<MenuIcon><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></MenuIcon>} tabIndex={0} className="options-menu-danger" onClick={runCommand('option_delete_mes')} />
        </div>
        </>
    );
}
