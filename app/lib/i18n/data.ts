/**
 * Marks elements whose text content is rendered by React. Writing
 * `textContent` on one of their ancestors would unmount the React children, so
 * the text translation is skipped for those nodes — the React tree owns its own
 * `translate()` calls for the same string.
 */
export const REACT_OWNED_ATTRIBUTE = 'data-react-i18n-children';

export interface I18nAttributeSpec {
    raw: string;
    attributes: string[];
    key: string;
}

function hasReactOwnedChildren(element: Element): boolean {
    return typeof element.hasAttribute === 'function'
        && element.hasAttribute(REACT_OWNED_ATTRIBUTE);
}

export function parseI18nAttributeSpecs(dataI18n: string | null | undefined): I18nAttributeSpec[] {
    return String(dataI18n ?? '')
        .split(';')
        .map(spec => spec.trim())
        .filter(Boolean)
        .map(spec => {
            const attributes: string[] = [];
            let key = spec;

            while (key.startsWith('[')) {
                const closingIndex = key.indexOf(']');
                if (closingIndex <= 1) {
                    break;
                }

                attributes.push(key.slice(1, closingIndex));
                key = key.slice(closingIndex + 1);
            }

            return {
                raw: spec,
                attributes,
                key,
            };
        });
}

export function applyI18nTranslations(
    element: Element,
    dataI18n: string | null | undefined,
    localeData: Record<string, string> | null | undefined,
): void {
    for (const entry of parseI18nAttributeSpecs(dataI18n)) {
        if (!entry.key) {
            continue;
        }

        const localizedValue = localeData?.[entry.key];
        if (localizedValue !== '' && !localizedValue) {
            continue;
        }

        if (entry.attributes.length > 0) {
            for (const attribute of entry.attributes) {
                element.setAttribute(attribute, localizedValue);
            }
            continue;
        }

        if (hasReactOwnedChildren(element)) {
            continue;
        }

        element.textContent = localizedValue;
    }
}
