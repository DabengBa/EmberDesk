import { Button, Divider, Stack } from '@astryxdesign/core';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import type { createPopper } from '../../lib/dom/floating-position';
import { cancelOpacity, transitionOpacity } from '../../lib/chat/ui-motion';
import { createOptionsMenuController } from '../../lib/history-panel-service';
import { optionsMenuStyles as styles } from './options-menu.styles';
import { getOptionsMenuBranchVisibilityState, subscribeOptionsMenuBranchVisibility } from './options-menu-state';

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
    useTranslated('');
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
        <Stack className="options-content" xstyle={styles.content}>
            <Button className="displayNone" variant="ghost" xstyle={[styles.item, styles.hiddenItem]} label={translate('Close chat')} />
            <Button id="option_regenerate" variant="ghost" xstyle={styles.item} label={translate('Regenerate reply')} icon={<i className="fa-solid fa-rotate-right" aria-hidden="true" />} tabIndex={0} isDisabled={!canRegenerate} onClick={runCommand('option_regenerate')} />
            <Button id="option_continue" variant="ghost" xstyle={styles.item} label={translate('Continue reply')} icon={<i className="fa-solid fa-forward" aria-hidden="true" />} tabIndex={0} isDisabled={!canContinue} onClick={runCommand('option_continue')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <Button id="option_start_new_chat" variant="ghost" xstyle={styles.item} label={translate('Start new chat')} icon={<i className="fa-solid fa-comment-medical" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_start_new_chat')} />
            <Button id="option_select_chat" variant="ghost" xstyle={styles.item} label={translate('Manage chat files')} icon={<i className="fa-solid fa-folder-open" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_select_chat')} />
            <Button id="option_close_chat" variant="ghost" xstyle={styles.item} label={translate('Close chat')} icon={<i className="fa-solid fa-comment-slash" aria-hidden="true" />} onClick={runCommand('option_close_chat')} />
            <Button id="option_back_to_main" variant="ghost" xstyle={styles.item} label={translate('Back to parent chat')} icon={<i className="fa-solid fa-arrow-left" aria-hidden="true" />} style={showBackToMain ? undefined : { display: 'none' }} onClick={runCommand('option_back_to_main')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <Button id="option_chat_memory" variant="ghost" xstyle={styles.item} label={translate('Chat memory')} icon={<i className="fa-solid fa-brain" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_chat_memory')} />
            {rubyAvailable && <Button id="option_ruby" variant="ghost" xstyle={styles.item} label={translate('Story analysis (Ruby)')} tabIndex={0} onClick={event => { document.dispatchEvent(new Event('emberdesk:ruby-open')); runCommand('option_ruby')(event); }} />}
            <Button id="option_wire_log" variant="ghost" xstyle={styles.item} label={translate('Wire Log')} icon={<i className="fa-solid fa-diagram-project" aria-hidden="true" />} tabIndex={0} onClick={runCommand('option_wire_log')} />
            <Divider variant="subtle" xstyle={styles.divider} />
            <Button id="option_delete_mes" variant="ghost" xstyle={[styles.item, styles.dangerItem]} label={translate('Delete messages')} icon={<i className="fa-solid fa-trash-can" aria-hidden="true" />} tabIndex={0} className="options-menu-danger" onClick={runCommand('option_delete_mes')} />
        </Stack>
        </>
    );
}
