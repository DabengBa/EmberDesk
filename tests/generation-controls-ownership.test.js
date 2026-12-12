import { expect, jest, test } from '@jest/globals';
import { createGenerationControls, is_send_press, setSending, setStreamingProcessor } from '../app/lib/generation/shared-state.ts';
import { readFileSync } from 'node:fs';

test('generation controls own synchronous presentation and emit end only for a visible stop', () => {
    const style = { display: '', removeProperty: jest.fn(() => { style.display = ''; }) };
    const document = { body: { dataset: {} }, getElementById: () => ({ style }) };
    const calls = [];
    const controls = createGenerationControls({ document, resetTerminal: () => calls.push('reset'), emitEnded: () => calls.push('end'), mountMessageList: () => calls.push('mount') });
    setSending(true);
    setStreamingProcessor(null);
    controls.deactivateSendButtons();
    expect([style.display, document.body.dataset.generating, calls]).toEqual(['flex', 'true', ['reset', 'mount']]);
    controls.deactivateSendButtons();
    expect(calls).toEqual(['reset', 'mount', 'mount']);
    controls.activateSendButtons();
    expect(is_send_press).toBe(false);
    expect([style.display, document.body.dataset.generating, calls]).toEqual(['', undefined, ['reset', 'mount', 'mount', 'end', 'mount']]);
    controls.hideStopButton();
    expect(calls.filter(call => call === 'end')).toHaveLength(1);
    controls.showStopButton();
    controls.hideStopButton();
    expect(calls.filter(call => call === 'end')).toHaveLength(2);
});

test('shell delegates presentation to the native generation owner', () => {
    const shell = readFileSync(new URL('../app/lib/generation/runtime.js', import.meta.url), 'utf8');
    expect(shell).toContain('createGenerationControls({');
    expect(shell).not.toMatch(/function (?:applyGenerationControlState|showStopButton|hideStopButton)\(/);
});
