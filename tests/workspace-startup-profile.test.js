import { expect, test } from '@jest/globals';
import { createWorkspaceStartupProfile } from '../app/lib/workspace-startup-profile.js';

test('records marks and successful and failed startup stages without changing their results', async () => {
    const profile = { marks: [], stages: [] };
    const times = [1.234, 2, 4.126, 5, 8];
    const profiler = createWorkspaceStartupProfile(profile, () => times.shift());
    profiler.markStartup('start', { extra: true });
    expect(await profiler.measureStartupStage('ok', async () => 42)).toBe(42);
    const failure = new Error('failed');
    await expect(profiler.measureStartupStage('bad', async () => { throw failure; })).rejects.toBe(failure);
    expect(profile.marks).toEqual([{ name: 'start', timeMs: 1.23, extra: true }]);
    expect(profile.stages).toEqual([
        { name: 'ok', startTimeMs: 2, endTimeMs: 4.13, durationMs: 2.13, error: null },
        { name: 'bad', startTimeMs: 5, endTimeMs: 8, durationMs: 3, error: 'failed' },
    ]);
});
