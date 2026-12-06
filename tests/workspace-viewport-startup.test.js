import { expect, jest, test } from '@jest/globals';
import { fixViewport } from '../app/lib/workspace-startup.ts';

test.each([['desktop Firefox', 'Firefox/131', false], ['iOS Firefox', 'FxiOS/131.0', true]])('%s viewport startup', async (_name, userAgent, affected) => {
    const body = { style: { position: '' } };
    let release;
    const delay = jest.fn(() => new Promise(resolve => { release = resolve; }));
    const result = fixViewport(delay, { userAgent }, { body });
    expect(body.style.position).toBe(affected ? 'absolute' : '');
    if (affected) {
        expect(delay).toHaveBeenCalledWith(1);
        release();
    } else {
        expect(delay).not.toHaveBeenCalled();
    }
    await result;
    expect(body.style.position).toBe('');
});
