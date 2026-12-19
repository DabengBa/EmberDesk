import { useEffect, useReducer } from 'react';
import { translate } from './runtime.ts';

export * from './ui-locale.ts';
export * from './data.ts';
export * from './runtime.ts';

/**
 * Passive re-render on `i18n:applied` (fired by `applyLocale`) for
 * props that cannot carry `data-i18n` (Astryx `tooltip`, computed strings).
 */
export function useTranslated(text: string, key: string | null = null): string {
    const [, bumpLocale] = useReducer((v: number) => v + 1, 0);
    useEffect(() => {
        const handler = () => bumpLocale();
        document.addEventListener('i18n:applied', handler);
        return () => document.removeEventListener('i18n:applied', handler);
    }, []);
    return translate(text, key);
}
