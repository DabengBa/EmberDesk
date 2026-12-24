import { canUseNegativeLookbehind } from '../utils/index.ts';

// Showdown extension that replaces words surrounded by singular underscores with <em> tags
export const markdownUnderscoreExt = () => {
    try {
        if (!canUseNegativeLookbehind()) {
            console.log('Showdown-underscore extension: Negative lookbehind not supported. Skipping.');
            return [];
        }

        const pattern = new RegExp('(<code(?:\\s+[^>]*)?>[\\s\\S]*?<\\/code>|<style(?:\\s+[^>]*)?>[\\s\\S]*?<\\/style>)|\\b(?<!_)_(?!_)(.*?)(?<!_)_(?!_)\\b', 'gi');
        return [{
            type: 'listener',
            listeners: {
                'makehtml.onEnd': (event: any) => event.input.replace(pattern, (match: any, tag: any, italic: any) =>
                    tag || !italic ? match : '<em>' + italic + '</em>'),
            },
        }];
    } catch (e) {
        console.error('Error in Showdown-underscore extension:', e);
        return [];
    }
};
