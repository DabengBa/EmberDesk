import { t } from '../i18n/runtime.ts';
import { inlineSvgIcon } from '../icons/inline-svg';
import { escapeHtml } from '../utils/index.ts';
import { POPUP_RESULT } from './popup.ts';
import { createCascadeConfirmPopup, findCascadeCustomButton } from './world-cascade-dialog-popup.ts';

export interface WorldCascadeItem {
    name: string;
    entryCount: number;
    boundCharacters: unknown[];
    deleteCandidateAvatars: string[];
}

export interface WorldCascadeResult {
    deleteWorlds: string[];
    clearWorldReferences: boolean;
}

export interface DeleteConfirmWithCascadeResult extends WorldCascadeResult {
    confirmed: boolean;
    deleteChats: boolean;
}

/**
 * Shows a standalone cascade dialog (used as fallback when caller cannot embed
 * the cascade section into its own confirmation dialog).
 */
export async function showWorldInfoCascadeDialog(worldInfos: WorldCascadeItem[]): Promise<WorldCascadeResult | null> {
    const html = buildCascadeSectionHtml(worldInfos);
    if (!html) {
        return { deleteWorlds: [], clearWorldReferences: false };
    }

    let capturedCascade: WorldCascadeResult = { deleteWorlds: [], clearWorldReferences: false };

    const confirmPolicy = {
        cancelButton: t`Cancel`,
        defaultResult: POPUP_RESULT.NEGATIVE,
        dangerButton: { classes: ['popup-button-danger'] },
    };
    const popup = createCascadeConfirmPopup({
        content: html,
        okButton: t`Delete selected world books`,
        customButtonText: t`Delete ${worldInfos.length} linked world book(s)`,
        customButtonClasses: confirmPolicy.dangerButton.classes,
        cancelButton: confirmPolicy.cancelButton,
        defaultResult: confirmPolicy.defaultResult,
        onClosing: () => {
            capturedCascade = captureCascadeChoices();
            return true;
        },
        onOpen: (p) => {
            const btn = findCascadeCustomButton(p);
            if (btn) {
                btn.classList.add('popup-button-danger');
                btn.addEventListener('click', () => {
                    document.querySelectorAll<HTMLInputElement>('.world-cascade-checkbox').forEach((cb) => { cb.checked = true; });
                    void p.complete(POPUP_RESULT.AFFIRMATIVE);
                });
            }
        },
    });
    popup.okButton.classList.add('popup-button-danger');

    const result = await popup.show();
    if (!result) {
        return null;
    }

    return capturedCascade;
}

/**
 * Shows a confirmation dialog with integrated world info section and a "Delete All" button.
 */
export async function showDeleteConfirmWithCascade(title: string, content: string): Promise<DeleteConfirmWithCascadeResult> {
    let deleteChats = false;
    let capturedCascade: WorldCascadeResult = { deleteWorlds: [], clearWorldReferences: false };

    const fullContent = title ? `<h3>${title}</h3>${content}` : content;

    const confirmPolicy = {
        defaultResult: POPUP_RESULT.NEGATIVE,
        cancelButton: t`Cancel`,
        dangerButton: { classes: ['popup-button-danger'] },
    };
    const popup = createCascadeConfirmPopup({
        okButton: t`Delete with selected options`,
        content: fullContent,
        customButtonText: t`Delete characters, chats and linked world books`,
        defaultResult: confirmPolicy.defaultResult,
        cancelButton: confirmPolicy.cancelButton,
        customButtonClasses: confirmPolicy.dangerButton.classes,
        onOpen: (p) => {
            const btn = findCascadeCustomButton(p);
            if (btn) {
                btn.classList.add('popup-button-danger');
                btn.addEventListener('click', () => {
                    const chatCb = document.getElementById('del_char_checkbox');
                    if (chatCb instanceof HTMLInputElement) chatCb.checked = true;
                    document.querySelectorAll<HTMLInputElement>('.world-cascade-checkbox').forEach((cb) => { cb.checked = true; });
                    void p.complete(POPUP_RESULT.AFFIRMATIVE);
                });
            }
        },
        onClosing: () => {
            const chatCb = document.getElementById('del_char_checkbox');
            deleteChats = chatCb instanceof HTMLInputElement && chatCb.checked;
            capturedCascade = captureCascadeChoices();
            return true;
        },
    });
    popup.okButton.classList.add('popup-button-danger');

    const result = await popup.show();
    if (!result) {
        return { confirmed: false, deleteChats: false, deleteWorlds: [], clearWorldReferences: false };
    }

    return { confirmed: true, deleteChats, ...capturedCascade };
}

/**
 * Builds the world info section HTML for embedding into the delete confirmation dialog.
 */
export function buildCascadeSectionHtml(worldInfos: WorldCascadeItem[] | null | undefined): string | null {
    if (!worldInfos || worldInfos.length === 0) {
        return null;
    }

    let html = '<div class="world-cascade-section">';
    html += '<div class="world-cascade-section-header">';
    html += inlineSvgIcon('book');
    html += `<span>${t`Linked World Info`}</span>`;
    html += '</div>';
    html += '<div class="world-cascade-list">';

    for (const world of worldInfos) {
        const otherCount = world.boundCharacters.length - world.deleteCandidateAvatars.length;
        const hasWarning = otherCount > 0;

        html += `<div class="world-cascade-item${hasWarning ? ' world-cascade-warn' : ''}">`;
        html += '<label class="world-cascade-label">';
        html += `<input type="checkbox" class="world-cascade-checkbox" data-world="${escapeAttr(world.name)}">`;
        html += `<strong>${escapeHtml(world.name)}</strong>`;
        html += `<span class="world-cascade-meta">${world.entryCount} ${t`entries`}</span>`;
        html += '</label>';

        if (hasWarning) {
            html += '<div class="world-cascade-warning">';
            html += inlineSvgIcon('triangle-exclamation');
            html += `<span>${otherCount} ${t`other character(s) are still using this world info.`}</span>`;
            html += '</div>';
        }

        html += '</div>';
    }

    html += '</div>';

    html += '</div>';
    return html;
}

/**
 * Captures cascade checkbox values from the popup DOM.
 * Call this inside an onClosing handler, before the DOM is removed.
 */
export function captureCascadeChoices(): WorldCascadeResult {
    const deleteWorlds: string[] = [];
    const checkboxes = document.querySelectorAll<HTMLInputElement>('.world-cascade-checkbox');
    for (const cb of checkboxes) {
        if (cb.checked && cb.dataset.world !== undefined) {
            deleteWorlds.push(cb.dataset.world);
        }
    }
    return { deleteWorlds, clearWorldReferences: false };
}

function escapeAttr(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
