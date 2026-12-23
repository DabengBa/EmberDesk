import { expect, vi, test } from 'vitest';
import { accountStorage } from '../app/lib/account-storage.ts';
import { createRegexEmbeddedScripts } from '../app/lib/regex/regex-embedded-scripts.ts';

test('purging a deleted character disallows that character, not the current selection', () => {
    const current = { avatar: 'current.png' };
    const deleted = { avatar: 'deleted.png' };
    const disallowScopedScripts = vi.fn();
    accountStorage.init({});
    accountStorage.replaceState({ 'AlertRegex_deleted.png': 'true' });
    const embedded = createRegexEmbeddedScripts({
        characters: [current], this_chid: 0, disallowScopedScripts,
    });

    embedded.purgeEmbeddedRegexScripts({ character: deleted });

    expect(disallowScopedScripts).toHaveBeenCalledTimes(1);
    expect(disallowScopedScripts).toHaveBeenCalledWith(deleted);
    expect(accountStorage.getState()['AlertRegex_deleted.png']).toBeUndefined();
});
