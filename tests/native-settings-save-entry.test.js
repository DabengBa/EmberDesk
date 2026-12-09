import { afterEach, expect, jest, test } from '@jest/globals';

const {
    installSharedSettingsSave,
    requestSettingsSave,
    resetSharedSettingsSave,
} = await import('/react/login/workspace/settings.js');

afterEach(() => {
    resetSharedSettingsSave();
});

test('settings entry forwards to the installed lifecycle writer with its loop counter', () => {
    const save = jest.fn();
    const restore = installSharedSettingsSave(save);
    expect(requestSettingsSave(7)).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(7);
    restore();
    expect(requestSettingsSave(8)).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
});

test('settings entry is a no-op before the lifecycle writer is installed', () => {
    expect(requestSettingsSave()).toBeUndefined();
});
