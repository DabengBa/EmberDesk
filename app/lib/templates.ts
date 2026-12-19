import DOMPurify from 'dompurify';
import Handlebars from 'handlebars';
import { applyLocale } from './i18n/runtime';
import assistantNoteTemplate from './templates/assistantNote.html?raw';
import charTagImportTemplate from './templates/charTagImport.html?raw';
import chatLorebookTemplate from './templates/chatLorebook.html?raw';
import chatRenameTemplate from './templates/chatRename.html?raw';
import deleteConfirmTemplate from './templates/deleteConfirm.html?raw';
import deleteTagTemplate from './templates/deleteTag.html?raw';
import duplicateConfirmTemplate from './templates/duplicateConfirm.html?raw';
import exportPresetTemplate from './templates/exportPreset.html?raw';
import formattingTemplate from './templates/formatting.html?raw';
import globalStylesPopupTemplate from './templates/globalStylesPopup.html?raw';
import globalStylesPreferenceTemplate from './templates/globalStylesPreference.html?raw';
import helpTemplate from './templates/help.html?raw';
import hotkeysTemplate from './templates/hotkeys.html?raw';
import newChatConfirmTemplate from './templates/newChatConfirm.html?raw';
import quotaErrorTemplate from './templates/quotaError.html?raw';
import samplerSelectorTemplate from './templates/samplerSelector.html?raw';
import scenarioOverrideTemplate from './templates/scenarioOverride.html?raw';

const BUILTIN_TEMPLATES: Record<string, string> = {
    assistantNote: assistantNoteTemplate,
    charTagImport: charTagImportTemplate,
    chatLorebook: chatLorebookTemplate,
    chatRename: chatRenameTemplate,
    deleteConfirm: deleteConfirmTemplate,
    deleteTag: deleteTagTemplate,
    duplicateConfirm: duplicateConfirmTemplate,
    exportPreset: exportPresetTemplate,
    formatting: formattingTemplate,
    globalStylesPopup: globalStylesPopupTemplate,
    globalStylesPreference: globalStylesPreferenceTemplate,
    help: helpTemplate,
    hotkeys: hotkeysTemplate,
    newChatConfirm: newChatConfirmTemplate,
    quotaError: quotaErrorTemplate,
    samplerSelector: samplerSelectorTemplate,
    scenarioOverride: scenarioOverrideTemplate,
};

function notifyTemplateError(): void {
    void import('../compat/workspace-notifications.js').then(({ default: toastr }) => {
        toastr.error('Check the DevTools console for more information.', 'Error rendering template');
    }).catch(() => {});
}

const TEMPLATE_CACHE = new Map<string, Handlebars.TemplateDelegate>();

export async function renderTemplateFragment(
    templateId: string,
    templateData: Record<string, any> = {},
): Promise<DocumentFragment> {
    const markup = await renderTemplateAsync(templateId, templateData, false, false);
    const fragment = DOMPurify.sanitize(markup ?? '', { RETURN_DOM_FRAGMENT: true }) ?? document.createDocumentFragment();
    applyLocale(fragment);
    return fragment;
}

function getUrlSync(url: string): string {
    console.debug('Loading URL synchronously', url);
    const request = new XMLHttpRequest();
    request.open('GET', url, false);
    request.send();

    if (request.status >= 200 && request.status < 300) {
        return request.responseText;
    }

    throw new Error(`Error loading ${url}: ${request.status} ${request.statusText}`);
}

function getUrlAsync(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', url, true);
        request.onload = () => {
            if (request.status >= 200 && request.status < 300) {
                resolve(request.responseText);
            } else {
                reject(new Error(`Error loading ${url}: ${request.status} ${request.statusText}`));
            }
        };
        request.onerror = () => {
            reject(new Error(`Error loading ${url}: ${request.status} ${request.statusText}`));
        };
        request.send();
    });
}

const INFLIGHT_TEMPLATES = new Map<string, Promise<Handlebars.TemplateDelegate>>();

/**
 * Renders a Handlebars template asynchronously.
 */
export async function renderTemplateAsync(
    templateId: string,
    templateData: Record<string, any> = {},
    sanitize = true,
    localize = true,
    fullPath = false,
): Promise<string | undefined> {
    async function fetchTemplateAsync(templateKey: string, isFullPath: boolean): Promise<Handlebars.TemplateDelegate> {
        const cached = TEMPLATE_CACHE.get(templateKey);
        if (cached) return cached;
        const inflight = INFLIGHT_TEMPLATES.get(templateKey);
        if (inflight) return inflight;
        const promise = (async () => {
            const templateContent = !isFullPath && Object.prototype.hasOwnProperty.call(BUILTIN_TEMPLATES, templateKey)
                ? BUILTIN_TEMPLATES[templateKey]
                : await getUrlAsync(templateKey);
            const compiled = Handlebars.compile(templateContent);
            TEMPLATE_CACHE.set(templateKey, compiled);
            return compiled;
        })();
        INFLIGHT_TEMPLATES.set(templateKey, promise);
        try {
            return await promise;
        } finally {
            INFLIGHT_TEMPLATES.delete(templateKey);
        }
    }

    try {
        const template = await fetchTemplateAsync(templateId, fullPath);
        let result = template(templateData);

        if (sanitize) {
            result = DOMPurify.sanitize(result);
        }

        if (localize) {
            result = applyLocale(result);
        }

        return result;
    } catch (err) {
        console.error('Error rendering template', templateId, templateData, err);
        notifyTemplateError();
        return undefined;
    }
}

/**
 * Renders a Handlebars template synchronously.
 * @deprecated Use renderTemplateAsync instead.
 */
export function renderTemplate(
    templateId: string,
    templateData: Record<string, any> = {},
    sanitize = true,
    localize = true,
    fullPath = false,
): string | undefined {
    function fetchTemplateSync(templateKey: string, isFullPath: boolean): Handlebars.TemplateDelegate {
        let template = TEMPLATE_CACHE.get(templateKey);
        if (!template) {
            const templateContent = !isFullPath && Object.prototype.hasOwnProperty.call(BUILTIN_TEMPLATES, templateKey)
                ? BUILTIN_TEMPLATES[templateKey]
                : getUrlSync(templateKey);
            template = Handlebars.compile(templateContent);
            TEMPLATE_CACHE.set(templateKey, template);
        }
        return template;
    }

    try {
        const template = fetchTemplateSync(templateId, fullPath);
        let result = template(templateData);

        if (sanitize) {
            result = DOMPurify.sanitize(result);
        }

        if (localize) {
            result = applyLocale(result);
        }

        return result;
    } catch (err) {
        console.error('Error rendering template', templateId, templateData, err);
        notifyTemplateError();
        return undefined;
    }
}
