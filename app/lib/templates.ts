import DOMPurify from 'dompurify';
import Handlebars from 'handlebars';
import { applyLocale } from './i18n/runtime';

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
    async function fetchTemplateAsync(pathToTemplate: string): Promise<Handlebars.TemplateDelegate> {
        let template = TEMPLATE_CACHE.get(pathToTemplate);
        if (!template) {
            const templateContent = await getUrlAsync(pathToTemplate);
            template = Handlebars.compile(templateContent);
            TEMPLATE_CACHE.set(pathToTemplate, template);
        }
        return template;
    }

    try {
        const pathToTemplate = fullPath ? templateId : `/scripts/templates/${templateId}.html`;
        const template = await fetchTemplateAsync(pathToTemplate);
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
    function fetchTemplateSync(pathToTemplate: string): Handlebars.TemplateDelegate {
        let template = TEMPLATE_CACHE.get(pathToTemplate);
        if (!template) {
            const templateContent = getUrlSync(pathToTemplate);
            template = Handlebars.compile(templateContent);
            TEMPLATE_CACHE.set(pathToTemplate, template);
        }
        return template;
    }

    try {
        const pathToTemplate = fullPath ? templateId : `/scripts/templates/${templateId}.html`;
        const template = fetchTemplateSync(pathToTemplate);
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
