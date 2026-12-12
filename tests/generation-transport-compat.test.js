import { expect, jest, test } from '@jest/globals';
import {
    installGenerationCompatFacade,
    resetGenerationCompatFacadeForTests,
    sendGenerationRequest,
    sendStreamingRequest,
    getGeneratingApi,
    getGeneratingModel,
} from '../app/compat/workspace-generation-compat.js';

test('native macro and tool readers share the live generation model and preserve idle reads', () => {
    resetGenerationCompatFacadeForTests();
    expect(getGeneratingApi()).toBe('');
    expect(getGeneratingModel()).toBe('');
    let active = 'first';
    const model = jest.fn(() => active);
    try {
        installGenerationCompatFacade({}, {}, { getGeneratingApi: () => 'openai', getGeneratingModel: model });
        expect(getGeneratingApi()).toBe('openai');
        expect(getGeneratingModel()).toBe('first');
        expect(model).toHaveBeenLastCalledWith();
        active = 'second';
        const message = { mes: 'example' };
        expect(getGeneratingModel(message)).toBe('second');
        expect(model).toHaveBeenLastCalledWith(message);
    } finally {
        resetGenerationCompatFacadeForTests();
    }
});

function fixture(mainApi = 'openai') {
    resetGenerationCompatFacadeForTests();
    const ports = {
        mainApi: jest.fn(() => mainApi),
        abortController: jest.fn(() => null),
        streamingProcessor: jest.fn(() => null),
        sendOpenAIRequest: jest.fn(async () => ({ text: 'reply' })),
    };
    installGenerationCompatFacade({}, {}, ports);
    return ports;
}

test('generation transport keeps request-local options and uses the current non-streaming abort controller', async () => {
    const ports = fixture();
    const first = new AbortController();
    const second = new AbortController();
    const options = { jsonSchema: { type: 'object' }, trace: { request: 'one' } };
    ports.abortController.mockReturnValueOnce(first).mockReturnValueOnce(second);

    await expect(sendGenerationRequest('normal', { prompt: [{ role: 'user', content: 'hello' }] }, options)).resolves.toEqual({ text: 'reply' });
    await expect(sendGenerationRequest('normal', { prompt: 'again' }, {})).resolves.toEqual({ text: 'reply' });

    expect(ports.sendOpenAIRequest.mock.calls[0]).toEqual(['normal', [{ role: 'user', content: 'hello' }], first.signal, options]);
    expect(ports.sendOpenAIRequest.mock.calls[1]).toEqual(['normal', 'again', second.signal, {}]);
});

test('generation transport rejects unsupported non-streaming APIs with the current API name', async () => {
    const ports = fixture('novel');
    await expect(sendGenerationRequest('normal', { prompt: 'hello' })).rejects.toThrow('sendGenerationRequest: unsupported API: novel');
    expect(ports.sendOpenAIRequest).not.toHaveBeenCalled();
});

test('generation transport rejects a non-streaming abort before touching the streaming processor', async () => {
    const ports = fixture();
    const controller = new AbortController();
    controller.abort();
    ports.abortController.mockReturnValue(controller);

    await expect(sendStreamingRequest('normal', { prompt: 'hello' }, { trace: { request: 'aborted' } })).rejects.toThrow('Generation was aborted.');
    expect(ports.streamingProcessor).not.toHaveBeenCalled();
    expect(ports.sendOpenAIRequest).not.toHaveBeenCalled();
});

test('generation transport selects the streaming abort signal only once streaming is supported', async () => {
    const ports = fixture('novel');
    ports.abortController.mockReturnValue(new AbortController());
    await expect(sendStreamingRequest('normal', { prompt: 'hello' })).rejects.toThrow('Streaming is enabled, but the current API does not support streaming.');
    expect(ports.streamingProcessor).not.toHaveBeenCalled();
    expect(ports.sendOpenAIRequest).not.toHaveBeenCalled();

    resetGenerationCompatFacadeForTests();
    ports.mainApi.mockReturnValue('openai');
    const streamController = new AbortController();
    const streamingProcessor = { abortController: streamController };
    ports.streamingProcessor.mockReturnValue(streamingProcessor);
    installGenerationCompatFacade({}, {}, ports);
    const options = { jsonSchema: { type: 'string' }, trace: { request: 'stream' } };
    await expect(sendStreamingRequest('normal', { prompt: 'streamed' }, options)).resolves.toEqual({ text: 'reply' });
    expect(ports.sendOpenAIRequest).toHaveBeenCalledWith('normal', 'streamed', streamController.signal, options);
});
