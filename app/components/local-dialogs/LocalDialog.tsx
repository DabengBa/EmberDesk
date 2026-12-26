import { useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createWorkspacePortalMount } from '../workspace/workspace-portals';
import { Button, CheckboxInput, Collapsible, Dialog as AstryxDialog, Heading, List, ListItem, RadioList, RadioListItem, Selector, Stack, Text, TextInput, Theme } from '@astryxdesign/core';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { emberDeskTheme } from '../../lib/theme-tokens';
import { popupControlStyles as localDialogStyles } from './popup-controls.styles';

export type LocalDialogScope = 'world-info' | 'presets';
type LocalDialogValue = string | boolean;
type LocalDialogField = { type: 'text' | 'select' | 'radio' | 'checkbox'; name: string; label: string; value?: LocalDialogValue; options?: Array<{ value: string; label: string }> };
type LocalDialogAction = { id: string; label: string; variant?: 'primary' | 'secondary' | 'destructive'; required?: string[] };
export type LocalDialogRequest = { title: string; message?: string; list?: { items: string[]; moreLabel: string }; fields?: LocalDialogField[]; actions: LocalDialogAction[]; initialFocus?: string; closeAction?: string; signal?: AbortSignal; scope?: LocalDialogScope };
export type LocalDialogResult = { action: string; values: Record<string, LocalDialogValue> } | null;

// A second click can otherwise land on a control exposed by the first click.
function protectPointerDismissal(event: ReactMouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) return; // Keyboard activation has no pointer to protect.
    const { clientX, clientY } = event;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 500);
    let blocking = false;
    let nextDialogClick = false;
    const stop = (next: Event) => {
        next.preventDefault();
        next.stopImmediatePropagation();
        if (next.type === 'click') { window.clearTimeout(timer); controller.abort(); }
    };
    document.addEventListener('pointerdown', next => {
        if (next.target instanceof Element && next.target.closest('dialog[data-local-dialog]')) {
            nextDialogClick = true;
            return;
        }
        if (Math.abs(next.clientX - clientX) > 4 || Math.abs(next.clientY - clientY) > 4) {
            window.clearTimeout(timer);
            controller.abort();
            return;
        }
        blocking = true;
        stop(next);
    }, { capture: true, signal: controller.signal });
    for (const type of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) {
        document.addEventListener(type, next => {
            if (type === 'click' && nextDialogClick) {
                nextDialogClick = false;
                if ((next as MouseEvent).detail > 1) stop(next);
                else { window.clearTimeout(timer); controller.abort(); }
                return;
            }
            if (blocking) stop(next);
        }, { capture: true, signal: controller.signal });
    }
}

function Dialog({ request, finish }: { request: LocalDialogRequest; finish: (result: LocalDialogResult) => void }) {
    useTranslated('');
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const [values, setValues] = useState<Record<string, LocalDialogValue>>(() => Object.fromEntries(
        (request.fields ?? []).map(field => [field.name, field.value ?? (field.type === 'checkbox' ? false : field.type === 'select' ? field.options?.[0]?.value ?? '' : '')]),
    ));
    useLayoutEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (request.initialFocus) {
            const target = Array.from(dialog.querySelectorAll<HTMLElement>('[data-local-focus]'))
                .find(element => element.dataset.localFocus === request.initialFocus);
            target?.focus();
        }
    }, [request]);
    const dismiss = () => finish(request.closeAction ? { action: request.closeAction, values } : null);
    const valid = (action: LocalDialogAction) => (action.required ?? []).every(name => {
        const value = values[name];
        return typeof value === 'string' ? value.trim().length > 0 : value === true;
    });
    const choose = (action: LocalDialogAction) => { if (valid(action)) finish({ action: action.id, values }); };
    const update = (name: string, value: LocalDialogValue) => setValues(current => ({ ...current, [name]: value }));
    return <AstryxDialog isOpen onOpenChange={open => { if (!open) dismiss(); }} purpose="form" padding={0} width="auto" ref={ref} data-local-dialog aria-labelledby={titleId} {...stylex.props(localDialogStyles.card)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.target instanceof HTMLInputElement && event.target.type === 'text') {
            event.preventDefault();
            const action = request.actions[0];
            if (action) choose(action);
        }
    }}>
        <form onSubmit={event => { event.preventDefault(); const action = request.actions[0]; if (action) choose(action); }}>
            <Stack gap={3}>
            <Heading level={2} id={titleId}>{request.title}</Heading>
            {request.message && <Text as="p" xstyle={localDialogStyles.message}>{request.message}</Text>}
            {request.list && <>
                <List density="compact" listStyle="disc">{request.list.items.slice(0, 10).map((item) => <ListItem key={item} label={item} />)}</List>
                {request.list.items.length > 10 && <Collapsible defaultIsOpen={false} trigger={request.list.moreLabel}><List density="compact" listStyle="disc">{request.list.items.slice(10).map((item) => <ListItem key={item} label={item} />)}</List></Collapsible>}
            </>}
            {(request.fields ?? []).map(field => <Stack key={field.name} paddingBlock={1}>
                {field.type === 'radio' ? <fieldset {...stylex.props(localDialogStyles.fieldset)}><legend>{field.label}</legend><RadioList label={field.label} isLabelHidden htmlName={field.name} value={String(values[field.name])} onChange={next => update(field.name, next)}>{field.options?.map(option => <RadioListItem key={option.value} value={option.value} label={option.label} data-local-focus={field.name} />)}</RadioList></fieldset>
                    : <Stack as="label" gap={1}><Text as="span">{field.label}</Text>
                        {field.type === 'select' ? <Selector label={field.label} isLabelHidden data-local-focus={field.name} value={String(values[field.name])} onChange={next => update(field.name, next)} options={(field.options ?? []).map(option => ({ value: option.value, label: option.label }))} />
                            : field.type === 'checkbox' ? <CheckboxInput label={field.label} isLabelHidden data-local-focus={field.name} value={Boolean(values[field.name])} onChange={checked => update(field.name, checked)} />
                                : <TextInput label={field.label} isLabelHidden data-local-focus={field.name} value={String(values[field.name])} onChange={next => update(field.name, next)} controlClassName={stylex.props(localDialogStyles.textInput).className} />}
                    </Stack>}
            </Stack>)}
            <Stack direction="horizontal" wrap="wrap" justify="end" gap={2} paddingBlockStart={1}>
                {request.actions.map(action => <Button key={action.id} data-local-focus={action.id} label={translate(action.label)} variant={action.variant} isDisabled={!valid(action)} onClick={event => { if (valid(action)) protectPointerDismissal(event); choose(action); }} />)}
            </Stack>
            </Stack>
        </form>
    </AstryxDialog>;
}

export function mountLocalDialog(host: HTMLElement, request: LocalDialogRequest, finish: (result: LocalDialogResult) => void, fail: (error: unknown) => void): () => void {
    const portal = createWorkspacePortalMount(host, fail);
    try { portal.render(<Theme theme={emberDeskTheme} mode="dark"><Dialog request={request} finish={finish} /></Theme>, true); }
    catch (error) { portal.unmount(); throw error; }
    return () => portal.unmount();
}

// Share the local dialog module with JS callers, including pending loads.
export function disposeLocalDialogScope(scope: LocalDialogScope): void {
    // A monotonic ticket distinguishes a new panel's request from an old
    // panel's request even when both happen in the same clock tick.
    const tickets = globalThis as typeof globalThis & { [key: symbol]: number | ((scope: LocalDialogScope, cutoff: number) => void) | undefined };
    const cutoff = tickets[Symbol.for('emberdesk.local-dialog.ticket')] ?? 0;
    const dispose = tickets[Symbol.for('emberdesk.local-dialog.dispose')];
    if (typeof dispose === 'function' && typeof cutoff === 'number') dispose(scope, cutoff);
    else if (typeof cutoff === 'number') void import('../../lib/dialogs/local-dialogs.ts').then(module => module.disposeLocalDialogs(scope, cutoff)).catch(error => console.error('Local dialog cleanup failed', error));
}
