import { createStore } from 'zustand/vanilla';

/** DOM-independent state for the main-chat composer. */

export type ComposerSelectionDirection = 'none' | 'forward' | 'backward';

export interface ComposerSnapshot {
    value: string;
    contextKey: string | null;
    revision: number;
    contextRevision: number;
    selectionStart: number;
    selectionEnd: number;
    selectionDirection: ComposerSelectionDirection;
    focused: boolean;
    composing: boolean;
    focusRequest: number;
}

export interface SetComposerValueOptions {
    expected?: ComposerSnapshot;
    selectionStart?: number;
    selectionEnd?: number;
    selectionDirection?: ComposerSelectionDirection;
}

export interface ComposerInteractionPatch {
    selectionStart?: number;
    selectionEnd?: number;
    selectionDirection?: ComposerSelectionDirection;
    focused?: boolean;
    composing?: boolean;
}

const composerStore = createStore<ComposerSnapshot>(() => ({
    value: '',
    contextKey: null,
    revision: 0,
    contextRevision: 0,
    selectionStart: 0,
    selectionEnd: 0,
    selectionDirection: 'none',
    focused: false,
    composing: false,
    focusRequest: 0,
}));

const composerDrafts = new Map<string | null, string>();
let draftContextReady = false;

function publish(next: Partial<ComposerSnapshot>): void {
    const current = composerStore.getState();
    if ((Object.keys(next) as Array<keyof ComposerSnapshot>).every(key => next[key] === current[key])) {
        return;
    }
    composerStore.setState(next);
}

function selectionFor(
    value: string,
    start: number,
    end: number,
    direction: string | undefined,
): Pick<ComposerSnapshot, 'selectionStart' | 'selectionEnd' | 'selectionDirection'> {
    const clamp = (position: number) => {
        const safe = Number.isFinite(position) ? Math.trunc(position) : value.length;
        return Math.max(0, Math.min(value.length, safe));
    };
    const selectionEnd = clamp(end);
    const selectionDirection: ComposerSelectionDirection = (
        direction === 'forward' || direction === 'backward' || direction === 'none'
            ? direction
            : 'none'
    );
    return {
        selectionStart: Math.min(clamp(start), selectionEnd),
        selectionEnd,
        selectionDirection,
    };
}

export function getComposerSnapshot(): ComposerSnapshot {
    return composerStore.getState();
}

export function subscribeComposerState(listener: () => void): () => void {
    return composerStore.subscribe(() => {
        listener();
    });
}

export function getComposerValue(): string {
    return composerStore.getState().value;
}

export function subscribeComposerValue(listener: (value: string) => void): () => void {
    return composerStore.subscribe((next, previous) => {
        if (next.value !== previous.value) {
            listener(next.value);
        }
    });
}

export function setComposerValue(value: string, options: SetComposerValueOptions = {}): boolean {
    const snapshot = composerStore.getState();
    const { expected } = options;
    if (expected && (expected.contextKey !== snapshot.contextKey || expected.revision !== snapshot.revision)) {
        return false;
    }
    const nextValue = String(value ?? '');
    const selection = selectionFor(
        nextValue,
        options.selectionStart ?? nextValue.length,
        options.selectionEnd ?? nextValue.length,
        options.selectionDirection ?? 'none',
    );
    publish({
        value: nextValue,
        revision: snapshot.revision + Number(nextValue !== snapshot.value),
        ...selection,
    });
    return true;
}

export function clearComposerValue(options: SetComposerValueOptions = {}): boolean {
    return setComposerValue('', options);
}

export function updateComposerInteraction(patch: ComposerInteractionPatch): void {
    const snapshot = composerStore.getState();
    const selection = selectionFor(
        snapshot.value,
        patch.selectionStart ?? snapshot.selectionStart,
        patch.selectionEnd ?? snapshot.selectionEnd,
        patch.selectionDirection ?? snapshot.selectionDirection,
    );
    publish({
        ...selection,
        focused: patch.focused === undefined ? snapshot.focused : Boolean(patch.focused),
        composing: patch.composing === undefined ? snapshot.composing : Boolean(patch.composing),
    });
}

export function requestComposerFocus(): void {
    publish({ focusRequest: composerStore.getState().focusRequest + 1 });
}

function scopedDraftKey(avatarId: string | null | undefined, chatId: string | number | null | undefined): string {
    return JSON.stringify([avatarId == null ? null : String(avatarId), chatId == null ? '' : String(chatId)]);
}

export function setComposerDraftContext(
    contextKey: string | number | null | undefined | { avatarId?: string | null; chatId?: string | number | null },
): void {
    const snapshot = composerStore.getState();
    const nextKey = contextKey && typeof contextKey === 'object'
        ? scopedDraftKey(contextKey.avatarId, contextKey.chatId)
        : contextKey === null || contextKey === undefined ? '' : String(contextKey);
    if (!draftContextReady) {
        draftContextReady = true;
        publish({ contextKey: nextKey, revision: snapshot.revision + 1, contextRevision: snapshot.contextRevision + 1 });
        return;
    }
    if (nextKey === snapshot.contextKey) {
        return;
    }
    composerDrafts.set(snapshot.contextKey, snapshot.value);
    const value = composerDrafts.get(nextKey) ?? '';
    publish({
        contextKey: nextKey,
        value,
        revision: snapshot.revision + 1,
        contextRevision: snapshot.contextRevision + 1,
        ...selectionFor(value, value.length, value.length, 'none'),
    });
}

export function renameComposerDraftContext(
    oldFileName: string,
    newFileName: string,
    avatarId?: string | null,
): void {
    const snapshot = composerStore.getState();
    const oldName = String(oldFileName ?? '').replace(/\.jsonl$/i, '');
    const newName = String(newFileName ?? '').replace(/\.jsonl$/i, '');
    const from = avatarId === undefined ? oldName : scopedDraftKey(avatarId, oldName);
    const to = avatarId === undefined ? newName : scopedDraftKey(avatarId, newName);
    if (from === to) {
        return;
    }
    const isActive = draftContextReady && snapshot.contextKey === from;
    const hadDraft = composerDrafts.has(from);
    if (!hadDraft && !isActive) {
        return;
    }
    if (hadDraft) {
        composerDrafts.set(to, composerDrafts.get(from) ?? '');
        composerDrafts.delete(from);
    }
    publish({
        contextKey: isActive ? to : snapshot.contextKey,
        revision: snapshot.revision + 1,
        contextRevision: snapshot.contextRevision + Number(isActive),
    });
}
