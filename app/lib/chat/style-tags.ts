import { css, DOMPurify } from '../shared-libs.ts';
import { isMessageCssDeclarationAllowed, isolateMessageAnimation } from './message-css-policy.ts';
import { requireMessageShellContext } from './message-shell-context.ts';
import { substituteParams as substituteWorkspaceParams } from '../macros/substitute.ts';
import { getCharactersOwner } from '../../stores/characters-store.ts';
import { accountStorage } from '../account-storage.ts';
import { toSafeString } from '../utils/string.ts';

const substituteParams = (...args: Parameters<typeof substituteWorkspaceParams>) => substituteWorkspaceParams(...args);
const converter = { makeHtml: (...args: any[]) => requireMessageShellContext().state.converter.makeHtml(...args) };

/**
 * Extracts the contents of all style elements from Markdown-rendered text.
 */
export function getStyleContentsFromMarkdown(text: string): string {
    if (!text) return '';
    const html = converter.makeHtml(substituteParams(text));
    const parsedDocument = new DOMParser().parseFromString(html, 'text/html');
    return Array.from(parsedDocument.querySelectorAll('style'))
        .filter(s => (s.textContent ?? '').trim().length > 0)
        .map(s => (s.textContent ?? '').trim())
        .join('\n\n');
}

function parseStyleTagAttributes(raw: unknown): Map<string, string> {
    const attributes = new Map<string, string>();
    const attributeRegex = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    for (const match of toSafeString(raw ?? '').matchAll(attributeRegex)) {
        attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '');
    }
    return attributes;
}

function safeStyleMedia(value: unknown): string {
    if (typeof value !== 'string') return '';
    const media = value.trim();
    return media.length <= 200 && !/["'<>\\]/.test(media) ? media : '';
}

function escapeAttribute(value: unknown): string {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function protectFencedCode(text: string): { source: string; fences: string[] } {
    const lines = text.split('\n');
    const fences: string[] = [];
    let output = '';
    for (let index = 0; index < lines.length;) {
        const opening = /^ {0,3}(`{3,}|~{3,})/.exec(lines[index]);
        const character = opening?.[1][0];
        const minimumLength = opening?.[1].length ?? 0;
        let end = lines.length;
        if (opening) {
            const closing = new RegExp(`^ {0,3}${character === '`' ? '`' : '~'}{${minimumLength},}[ \\t]*$`);
            for (let cursor = index + 1; cursor < lines.length; cursor++) {
                if (closing.test(lines[cursor])) {
                    end = cursor + 1;
                    break;
                }
            }
            fences.push(lines.slice(index, end).join('\n'));
        }
        output += opening ? `\u0000${fences.length - 1}\u0000` : lines[index];
        if (index < lines.length - 1) output += '\n';
        index = opening ? end : index + 1;
    }
    return { source: output, fences };
}

export function encodeStyleTags(text: string): string {
    const styleRegex = /<style(?=[\t\n\f\r />])((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?:<\/style(?=[\t\n\f\r />])(?:[^>"']|"[^"]*"|'[^']*')*>|$)/gi;
    return text.replaceAll(styleRegex, (_, rawAttributes, cssText) => {
        const attributes = parseStyleTagAttributes(rawAttributes);
        const type = attributes.get('type')?.split(';')[0].trim().toLowerCase();
        if (type && type !== 'text/css') return '';
        const media = safeStyleMedia(attributes.get('media'));
        return `<custom-style${media ? ` data-style-media="${escapeAttribute(media)}"` : ''}>${encodeURIComponent(cssText)}</custom-style>`;
    });
}

export function normalizeStyleTagsForMarkdown(text: unknown): string {
    const { source, fences } = protectFencedCode(toSafeString(text ?? ''));
    const spans: string[] = [];
    const withoutSpans = source.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, span => {
        spans.push(span);
        return `\u0001${spans.length - 1}\u0001`;
    });
    return withoutSpans
        .replace(/<style(?=[\t\n\f\r />])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi, (_, rawAttributes) => `<style ${rawAttributes.replace(/[\t\n\f\r ]+/g, ' ')}>`)
        .replace(/<\/style(?=[\t\n\f\r />])(?:[^>"']|"[^"]*"|'[^']*')*>/gi, '</style>')
        .replace(/\u0001(\d+)\u0001/g, (_, index) => spans[Number(index)])
        .replace(/\u0000(\d+)\u0000/g, (_, index) => fences[Number(index)]);
}

function collectAnimationNames(
    text: string,
    styleDecodeRegex: RegExp,
    animationScope: string,
    animationNames: Map<string, string>,
): void {
    for (const match of text.matchAll(styleDecodeRegex)) {
        try {
            const ast = css.parse(decodeURIComponent(match[2]).replaceAll(/<br\/>/g, ''));
            const collect = (rules: any[] | undefined) => {
                for (const rule of rules ?? []) {
                    if (rule.type === 'keyframes' && /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(rule.name)) {
                        animationNames.set(rule.name, `${animationScope}-${rule.name}`);
                    }
                    collect(rule.rules);
                }
            };
            collect(ast.stylesheet?.rules);
        } catch { /* Invalid styles are discarded by the main parse. */ }
    }
}

interface SanitizeStyleOptions {
    prefix: string;
    isolateStyles: boolean;
    messagePolicy: boolean;
    creatorPolicy: boolean;
    allowExternalMedia: boolean;
    animationNames: Map<string, string>;
}

function isolateAnimation(declaration: { property: string; value: string }, { animationNames }: SanitizeStyleOptions): boolean {
    const property = declaration.property.toLowerCase();
    if (property.includes('\\')) return false;
    if (property !== 'animation' && property !== 'animation-name') return !property.startsWith('-webkit-animation');
    const rewritten = isolateMessageAnimation(property, declaration.value, animationNames);
    if (rewritten === null) return false;
    declaration.value = rewritten;
    return true;
}

function sanitizeSimpleSelector(selector: string): string {
    return selector.split(/\s+/).map(part => part.replace(/\.([\w-]+)/g, (match, className) =>
        className.startsWith('custom-') ? match : `.custom-${className}`)).join(' ');
}

function sanitizeSelector(selector: string): string {
    const pseudoClasses = ['has', 'not', 'where', 'is', 'matches', 'any'];
    const pseudoRegex = new RegExp(`:(${pseudoClasses.join('|')})\\(([^)]+)\\)`, 'g');
    return sanitizeSimpleSelector(selector.replace(pseudoRegex,
        (_match, pseudoClass, content) => `:${pseudoClass}(${sanitizeSimpleSelector(content)})`));
}

function sanitizeRule(rule: any, prefix: string, isolateStyles: boolean): void {
    if (!Array.isArray(rule.selectors)) return;
    if (isolateStyles) {
        rule.selectors = rule.selectors.filter((selector: string) => selector && !/^[\s]*[+~>]/.test(selector) && !selector.includes('\\'));
    }
    for (let i = 0; i < rule.selectors.length; i++) {
        const selector = rule.selectors[i];
        if (selector) rule.selectors[i] = prefix + sanitizeSelector(selector);
    }
}

function sanitizeRuleSet(ruleSet: any, options: SanitizeStyleOptions): void {
    const { isolateStyles, messagePolicy, creatorPolicy, allowExternalMedia, animationNames, prefix } = options;
    if (isolateStyles && Array.isArray(ruleSet.declarations)) {
        ruleSet.declarations = ruleSet.declarations.filter((declaration: any) => declaration.type === 'declaration'
            && (!messagePolicy || isMessageCssDeclarationAllowed(declaration.property, declaration.value, allowExternalMedia))
            && isolateAnimation(declaration, options));
    }
    if (Array.isArray(ruleSet.selectors) || Array.isArray(ruleSet.declarations)) sanitizeRule(ruleSet, prefix, isolateStyles);
    if (Array.isArray(ruleSet.rules)) {
        ruleSet.rules = ruleSet.rules.filter((rule: any) => isolateStyles
            ? ['rule', 'media', 'keyframes', 'keyframe', 'comment', ...(creatorPolicy ? ['supports'] : [])].includes(rule.type)
                && (rule.type !== 'keyframes' || animationNames.has(rule.name))
            : rule.type !== 'import');
        for (const mediaRule of ruleSet.rules) {
            if (isolateStyles && mediaRule.type === 'keyframes') mediaRule.name = animationNames.get(mediaRule.name);
            sanitizeRuleSet(mediaRule, options);
        }
    }
    if (isolateStyles && Array.isArray(ruleSet.keyframes)) {
        for (const keyframe of ruleSet.keyframes) sanitizeRuleSet(keyframe, options);
    }
}

function decodeStyleValue(style: string, rawAttributes: string, options: SanitizeStyleOptions): string {
    try {
        const styleCleaned = decodeURIComponent(style).replaceAll(/<br\/>/g, '');
        const ast = css.parse(styleCleaned);
        if (ast?.stylesheet) sanitizeRuleSet(ast.stylesheet, options);
        const sanitizedCss = css.stringify(ast).replace(/<\/style/gi, tag => tag.replace('/', '\\/'));
        const media = safeStyleMedia(parseStyleTagAttributes(rawAttributes).get('data-style-media'));
        return `<style${media ? ` media="${escapeAttribute(media)}"` : ''}>${sanitizedCss}</style>`;
    } catch {
        return '';
    }
}

export function decodeStyleTags(
    text: string,
    {
        prefix = '.mes_text ',
        messagePolicy = false,
        creatorPolicy = false,
        allowExternalMedia = false,
        animationScope = '',
        animationNames = new Map<string, string>(),
    }: {
        prefix?: string;
        messagePolicy?: boolean;
        creatorPolicy?: boolean;
        allowExternalMedia?: boolean;
        animationScope?: string;
        animationNames?: Map<string, string>;
    } = { prefix: '.mes_text ' },
): string {
    const styleDecodeRegex = /<custom-style((?:\s[^>]*)?)>([\s\S]*?)<\/custom-style>/gms;
    const isolateStyles = messagePolicy || creatorPolicy;
    const options: SanitizeStyleOptions = { prefix, isolateStyles, messagePolicy, creatorPolicy, allowExternalMedia, animationNames };
    if (isolateStyles && /^[a-zA-Z0-9_-]+$/.test(animationScope)) collectAnimationNames(text, styleDecodeRegex, animationScope, animationNames);
    return text.replaceAll(styleDecodeRegex, (_, rawAttributes, style) => decodeStyleValue(style, rawAttributes, options));
}

function isolateCreatorInlineAnimations(html: string, animationNames: Map<string, string>): string {
    const template = document.createElement('template');
    template.innerHTML = html;
    for (const element of template.content.querySelectorAll<HTMLElement>('[style]')) {
        const property = element.style.getPropertyValue('animation') ? 'animation' : 'animation-name';
        const value = element.style.getPropertyValue(property);
        if (!value) continue;
        const rewritten = isolateMessageAnimation(property, value, animationNames);
        if (rewritten === null) element.style.removeProperty(property);
        else element.style.setProperty(property, rewritten, element.style.getPropertyPriority(property));
    }
    return template.innerHTML;
}

export class StylesPreference {
    avatarId: string | null | undefined;

    constructor(avatarId: string | null | undefined) {
        this.avatarId = avatarId;
    }

    get key(): string {
        return `AllowGlobalStyles-${this.avatarId}`;
    }

    exists(): boolean {
        return this.avatarId ? accountStorage.getItem(this.key) !== null : true;
    }

    get(): boolean {
        return this.avatarId ? accountStorage.getItem(this.key) === 'true' : false;
    }

    set(allowed: boolean): void {
        if (this.avatarId) accountStorage.setItem(this.key, String(allowed));
    }
}

export function formatCreatorNotes(text: string, avatarId?: string | null): string {
    const preference = new StylesPreference(avatarId);
    const sanitizeStyles = !preference.get();
    const animationNames = new Map<string, string>();
    const animationScope = sanitizeStyles
        ? `creator-notes-${Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('')}`
        : '';
    const decodeStyleParam = sanitizeStyles
        ? { prefix: '#creator_notes_spoiler ', creatorPolicy: true, animationScope, animationNames }
        : { prefix: '' };
    const config: Record<string, any> = {
        RETURN_DOM: false, RETURN_DOM_FRAGMENT: false, RETURN_TRUSTED_TYPE: false,
        MESSAGE_SANITIZE: true, ADD_TAGS: ['custom-style'], FORBID_TAGS: ['style'],
    };
    let html = converter.makeHtml(substituteParams(text));
    html = encodeStyleTags(html);
    html = DOMPurify.sanitize(html, config) as unknown as string;
    html = decodeStyleTags(html, decodeStyleParam);
    if (sanitizeStyles) html = isolateCreatorInlineAnimations(html, animationNames);
    return html;
}

export function renderCreatorNotesFragment(text?: string | null, avatarId?: string | null): DocumentFragment {
    return (DOMPurify.sanitize(formatCreatorNotes(text ?? '', avatarId), {
        ADD_TAGS: ['style'], FORCE_BODY: true, RETURN_DOM_FRAGMENT: true,
    }) as unknown as DocumentFragment) ?? document.createDocumentFragment();
}

export function getCurrentEntityId(): string | null {
    const charactersOwner = getCharactersOwner();
    const characterId = charactersOwner.getCharacterId();
    return (characterId !== undefined ? charactersOwner.getCharacters()[Number(characterId)]?.avatar : null) ?? null;
}
