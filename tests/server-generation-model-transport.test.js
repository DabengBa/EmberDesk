import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { ProxyAgent } from 'proxy-agent';
import { PrivateRequestAgent } from '../src/private-request-filter.ts';
import { streamServerModel } from '../src/server-generation-model-transport.ts';
import { createWireLogRecorder } from '../src/wire-log-recorder.ts';

let server;
let baseUrl;
const received = [];
const toolCall = { id: 'call_1', type: 'function', function: { name: 'submit_story', arguments: '{"content":"你好"}' } };
beforeAll(async () => {
    server = http.createServer(async (request, response) => {
        let body = '';
        for await (const chunk of request) body += chunk;
        const parameters = JSON.parse(body);
        received.push({ url: request.url, authorization: request.headers.authorization, body: parameters });
        if (parameters.model === 'reject-tool') return response.writeHead(400).end('secret-provider-body');
        if (parameters.model === 'o3' && ('max_tokens' in parameters || 'temperature' in parameters)) {
            response.writeHead(400).end();
            return;
        }
        if (['o1', 'o1-2024-12-17', 'json-tool', 'json-error'].includes(parameters.model)) {
            const message = parameters.model === 'json-tool' ? { role: 'assistant', content: null, reasoning_content: 'reason',
                reasoning_details: [{ text: 'rea' }, { text: 'son' }], tool_calls: [{ ...toolCall, extra_content: { google: { thought_signature: 'sig' } } }] } : { content: '你好' };
            const completion = parameters.model === 'json-error' ? { error: { message: 'Failed' } } : { choices: [{ message }] };
            response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(completion));
            return;
        }
        response.writeHead(200, { 'content-type': 'text/event-stream' });

        if (parameters.model === 'sse-tool') {
            for (const delta of [
                { role: 'assistant', reasoning_content: 'rea', reasoning_details: [{ text: 'rea' }], tool_calls: [{ index: 0, id: toolCall.id, type: toolCall.type, function: { name: 'submit_story', arguments: '{' } }] },
                { reasoning_content: 'son', reasoning_details: [{ text: 'son' }], tool_calls: [{ index: 0, function: { arguments: '"content":"你好"}' }, extra_content: { google: { thought_signature: 'sig' } } }] },
                { reasoning_content: null },
            ]) response.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
            response.end('data: [DONE]\n\n');
            return;
        }
        response.write('data: {"choices":[{"delta":{"content":"hel');
        response.end('lo"}}]}\n\ndata: [DONE]\n\n');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
});
afterAll(async () => new Promise(resolve => server.close(resolve)));

test.each(['capture-body', 'no-capture'])('records standalone diagnostics in %s mode', async capture => {
    const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'pipeline-wire-'));
    const recorder = createWireLogRecorder({ storeRoot, captureBody: capture === 'capture-body' });
    const input = { baseUrl: `${baseUrl}/secret-gateway-path`, apiKey: 'fixture-provider-key', messages: [{ role: 'user', content: 'secret-input' },
        { role: 'assistant', reasoning_content: 'secret-reason', tool_calls: [{ ...toolCall, extra_content: { google: { thought_signature: 'secret-signature' } } }] },
        { role: 'tool', tool_call_id: toolCall.id, content: 'secret-result' }], maxTokens: 12, signal: new AbortController().signal, emit() {},
    diagnostics: { recorder, mode: 'standard', context: { type: 'normal', source: 'openai' } } };
    try {
        await streamServerModel({ ...input, model: 'local' });
        await expect(streamServerModel({ ...input, model: 'reject-tool' })).rejects.toThrow('400');
        await recorder.flush();
        const files = (await fs.readdir(storeRoot, { recursive: true })).filter(file => file.endsWith('.json'));
        const records = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(storeRoot, file), 'utf8'))));
        expect(records.map(record => record.status).sort()).toEqual(['completed', 'error']);
        for (const record of records) {
            expect(record.context).toMatchObject({ type: 'normal', source: 'openai' });
            expect(record.request.url).toBe(`${new URL(baseUrl).origin}/chat/completions`);
            expect(record.request.headers).toMatchObject({ 'content-type': 'application/json', authorization: '***redacted***' });
            expect(record.request.messageCount).toBe(3);
            expect(record.request.toolCount).toBe(0);
            expect(record.request.body === null).toBe(capture === 'no-capture');
            if (capture === 'capture-body') {
                expect(JSON.stringify(record.request.body)).toContain('secret-input');
            } else {
                expect(JSON.stringify(record)).not.toMatch(/secret-input|secret-signature|secret-reason/);
            }
            expect(JSON.stringify(record.response ?? {})).not.toContain('secret-provider-body');
            if (record.status === 'error') expect(record.error?.code).toBe('HTTP_400');
        }
        const completed = records.find(record => record.status === 'completed');
        expect(completed.response).toMatchObject({ status: 200, statusText: 'OK', streamed: true, chunks: expect.any(Number),
            ttftMs: expect.any(Number), bytes: expect.any(Number) });
        // Body capture is controlled by the recorder. The transport hands it
        // the parsed completion in standard mode and applies no body override.
        expect(completed.response.body?.assembled?.content ?? null).toBe(capture === 'capture-body' ? 'hello' : null);
    } finally {
        await fs.rm(storeRoot, { recursive: true, force: true });
    }
});

test('records skeleton diagnostics without raw payloads even when body capture is enabled', async () => {
    const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'pipeline-wire-'));
    const recorder = createWireLogRecorder({ storeRoot, captureBody: true });
    const input = { baseUrl: `${baseUrl}/secret-gateway-path`, model: 'local', messages: [{ role: 'user', content: 'secret-input' },
        { role: 'assistant', reasoning_content: 'secret-reason', tool_calls: [{ ...toolCall, extra_content: { google: { thought_signature: 'secret-signature' } } }] },
        { role: 'tool', tool_call_id: toolCall.id, content: 'secret-result' }], maxTokens: 12, signal: new AbortController().signal, emit() {},
    diagnostics: { recorder, mode: 'skeleton', context: { pipelineRun: 'run-fixture', pipelineStep: 'second' } } };
    try {
        await streamServerModel(input);
        await recorder.flush();
        const files = (await fs.readdir(storeRoot, { recursive: true })).filter(file => file.endsWith('.json'));
        const [record] = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(storeRoot, file), 'utf8'))));
        expect(record.status).toBe('completed');
        expect(record.context).toMatchObject({ pipelineRun: 'run-fixture', pipelineStep: 'second' });
        expect(record.request).toMatchObject({ url: `${new URL(baseUrl).origin}/chat/completions`, headers: {}, body: null,
            bytes: expect.any(Number), messageCount: 3, toolCount: 0, skeleton: [
                { role: 'user', call: false, receipt: false, messageExtensions: false, calls: [] },
                { role: 'assistant', call: true, receipt: false, messageExtensions: true, calls: [{ name: 'submit_story', origin: 1, extensions: true, signature: true }] },
                { role: 'tool', call: false, receipt: true, origin: 1, messageExtensions: false, calls: [] },
            ] });
        expect(record.response).toMatchObject({ status: 200, statusText: 'OK', streamed: true });
        expect(record.response.body).toBeNull();
        expect(record.response.chunks).toBeGreaterThan(0);
        expect(record.response.bytes).toBeGreaterThan(0);
        expect(record.response.ttftMs).not.toBeNull();
        expect(JSON.stringify(record)).not.toMatch(/secret-|你好/);
    } finally {
        await fs.rm(storeRoot, { recursive: true, force: true });
    }
});

test('preserves partial stream evidence when standard diagnostics are aborted', async () => {
    const storeRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'transport-wire-abort-'));
    const recorder = createWireLogRecorder({ storeRoot, captureBody: true });
    const controller = new AbortController();
    let respond;
    const stalled = http.createServer(async (request, response) => {
        for await (const _chunk of request) { /* consume request */ }
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        response.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
        respond = () => response.end();
    });
    await new Promise(resolve => stalled.listen(0, '127.0.0.1', resolve));
    try {
        const pending = streamServerModel({ baseUrl: `http://127.0.0.1:${stalled.address().port}/v1`, model: 'local',
            messages: [{ role: 'user', content: 'secret-input' }], maxTokens: 12, signal: controller.signal, emit() {},
            diagnostics: { recorder, mode: 'standard', context: { type: 'normal', source: 'openai' } } });
        await new Promise(resolve => setTimeout(resolve, 20));
        controller.abort();
        await expect(pending).rejects.toThrow();
        respond();
        await recorder.flush();
        const files = (await fs.readdir(storeRoot, { recursive: true })).filter(file => file.endsWith('.json'));
        const [record] = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(storeRoot, file), 'utf8'))));
        expect(record.status).toBe('error');
        expect(record.error?.code).toBe('MODEL_REQUEST_FAILED');
        expect(record.response).toMatchObject({ status: 200, streamed: true });
        expect(record.response.body.assembled.content).toContain('partial');
        expect(record.response.chunks).toBeGreaterThan(0);
        expect(record.response.bytes).toBeGreaterThan(0);
    } finally {
        if (respond) respond();
        await new Promise(resolve => stalled.close(resolve));
        await fs.rm(storeRoot, { recursive: true, force: true });
    }
});

test('streams a configured no-key local model and forwards server-assembled messages', async () => {
    const chunks = [];
    const text = await streamServerModel({
        baseUrl, model: 'local', messages: [{ role: 'user', content: 'hello' }],
        maxTokens: 12, signal: new AbortController().signal, emit: chunk => chunks.push(chunk),
        diagnostics: { recorder: createWireLogRecorder({ enabled: false }), mode: 'standard', context: {} } });
    expect(text).toBe('hello');
    expect(chunks).toEqual(['hello']);
    expect(received.at(-1)).toMatchObject({ url: '/v1/chat/completions', authorization: undefined,
        body: { model: 'local', stream: true, messages: [{ role: 'user', content: 'hello' }], max_tokens: 12 } });
});

test('builds the wire request from the model of each attempt, including a fallback o3', async () => {
    const tools = [{ type: 'function', function: { name: 'submit_story' } }];
    const toolChoice = 'required';
    const input = { baseUrl, messages: [{ role: 'system', content: 'prompt' }], maxTokens: 112, temperature: 0.7,
        topP: 0.8, frequencyPenalty: 0.2, presencePenalty: 0.3, tools, toolChoice,
        signal: new AbortController().signal, emit() {} };
    await streamServerModel({ ...input, model: 'local' });
    expect(received.at(-1).body).toEqual({ model: 'local', messages: input.messages, stream: true, max_tokens: 112,
        temperature: 0.7, top_p: 0.8, frequency_penalty: 0.2, presence_penalty: 0.3, tools, tool_choice: toolChoice });
    await expect(streamServerModel({ ...input, model: 'o3', reasoningEffort: 'low' })).resolves.toBe('hello');
    expect(received.at(-1).body).toEqual({ model: 'o3', messages: input.messages, stream: true, max_completion_tokens: 112,
        tools, tool_choice: toolChoice, reasoning_effort: 'low' });
});

test.each([
    ['o4-mini', undefined, {}],
    ['gpt-5', undefined, {}],
    ['gpt-5.4', undefined, { temperature: 0.7, top_p: 0.8 }],
    ['gpt-5.4', 'medium', { reasoning_effort: 'medium' }],
    ['gpt-5-chat-latest', undefined, { temperature: 0.7, top_p: 0.8, frequency_penalty: 0.2, presence_penalty: 0.3 }],
])('matches legacy token and sampling rules for %s (effort %s)', async (model, reasoningEffort, expected) => {
    await streamServerModel({ baseUrl, model, reasoningEffort, messages: [], maxTokens: 42, temperature: 0.7,
        topP: 0.8, frequencyPenalty: 0.2, presencePenalty: 0.3, signal: new AbortController().signal, emit() {} });
    expect(received.at(-1).body).toEqual({ model, messages: [], stream: true, max_completion_tokens: 42, ...expected });
});

test.each(['o1', 'o1-2024-12-17'])('requests a single JSON completion for %s without changing the input transcript', async model => {
    const chunks = [];
    const messages = [{ role: 'system', content: 'prompt' }];
    const text = await streamServerModel({ baseUrl, model, messages, maxTokens: 12, temperature: 0.7,
        tools: [{ type: 'function', function: { name: 'submit_story' } }], toolChoice: 'none',
        signal: new AbortController().signal, emit: chunk => chunks.push(chunk) });
    expect(text).toBe('你好');
    expect(chunks).toEqual(['你好']);
    expect(received.at(-1).body).toEqual({ model, stream: false, messages: [{ role: 'user', content: 'prompt' }], max_completion_tokens: 12 });
    expect(messages).toEqual([{ role: 'system', content: 'prompt' }]);
});

test('accepts a JSON tool-only completion even when streaming was requested', async () => {
    const calls = [];
    const chunks = [];
    const input = { baseUrl, model: 'json-tool', messages: [], maxTokens: 12,
        signal: new AbortController().signal, emit: chunk => chunks.push(chunk) };
    await expect(streamServerModel({ ...input, onTools: value => calls.push(value) })).resolves.toBe('');
    expect(received.at(-1).body.stream).toBe(true);
    expect(calls).toEqual([[{ ...toolCall, extra_content: { google: { thought_signature: 'sig' } } }]]);
    expect(chunks).toEqual([]);
    await expect(streamServerModel(input)).rejects.toThrow('Unexpected model tool calls');
});

test.each(['sse-tool', 'json-tool'])('replays %s call and message metadata on the wire', async model => {
    let assistant;
    const input = { baseUrl, model, messages: [{ role: 'user', content: 'input' }], maxTokens: 12,
        signal: new AbortController().signal, emit() {} };
    await streamServerModel({ ...input, onTools: (_calls, message) => { assistant = message; } });
    await streamServerModel({ ...input, model: 'local', messages: [...input.messages, assistant,
        { role: 'tool', content: 'OK', tool_call_id: toolCall.id }] });
    expect(received.at(-1).body.messages[1]).toEqual({ role: 'assistant', content: null, reasoning_content: 'reason', reasoning_details: [{ text: 'rea' }, { text: 'son' }],
        tool_calls: [{ ...toolCall, extra_content: { google: { thought_signature: 'sig' } } }] });
});

test('does not treat a JSON payload without a completion as an empty successful reply', async () => {
    await expect(streamServerModel({ baseUrl, model: 'json-error', messages: [], maxTokens: 12,
        signal: new AbortController().signal, emit() {} })).rejects.toThrow('Invalid model completion');
});

test('never forwards the configured key to a redirected origin', async () => {
    const redirect = http.createServer((_request, response) => {
        response.writeHead(307, { location: `${baseUrl}/chat/completions` });

        response.end();
    });
    await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve));
    try {
        const url = `http://127.0.0.1:${redirect.address().port}/v1`;
        await streamServerModel({ baseUrl: url, model: 'local', messages: [], maxTokens: 12,
            signal: new AbortController().signal, emit() {}, apiKey: 'private-key' });
        expect(received.at(-1).authorization).toBeUndefined();
    } finally {
        await new Promise(resolve => redirect.close(resolve));
    }
});

test('rejects an upstream stream that ends before its completion marker', async () => {
    const broken = http.createServer((_request, response) => {
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        response.end('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
    });
    await new Promise(resolve => broken.listen(0, '127.0.0.1', resolve));
    try {
        await expect(streamServerModel({ baseUrl: `http://127.0.0.1:${broken.address().port}/v1`, model: 'local',
            messages: [], maxTokens: 12, signal: new AbortController().signal, emit() {} })).rejects.toThrow('incomplete');
    } finally {
        await new Promise(resolve => broken.close(resolve));
    }
});

test.each([false, true])('uses the configured address policy on every model hop (proxy bypass: %s)', async bypass => {
    const blocked = http.createServer((_request, response) => response.writeHead(403).end());
    await new Promise(resolve => blocked.listen(0, '127.0.0.2', resolve));
    const blockedUrl = `http://127.0.0.2:${blocked.address().port}`;
    const redirect = http.createServer((_request, response) => response.writeHead(307, {
        location: _request.url.startsWith('/allowed/') ? `${baseUrl}/chat/completions` : `${blockedUrl}/chat/completions`,
    }).end());
    await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve));
    const redirectUrl = `http://127.0.0.1:${redirect.address().port}`;
    const original = http.globalAgent;
    const filtering = new PrivateRequestAgent({ privateAddressWhitelist: ['127.0.0.1/32'], logBlocked: false });
    const proxy = bypass ? new ProxyAgent({ httpAgent: filtering, getProxyForUrl: () => '' }) : null;
    http.globalAgent = proxy ?? filtering;
    const input = { model: 'local', messages: [], maxTokens: 12, signal: new AbortController().signal, emit() {} };
    try {
        await expect(streamServerModel({ ...input, baseUrl })).resolves.toBe('hello');
        await expect(streamServerModel({ ...input, baseUrl: `${redirectUrl}/allowed` })).resolves.toBe('hello');
        expect(received.at(-1).authorization).toBeUndefined();
        await expect(streamServerModel({ ...input, baseUrl: blockedUrl })).rejects.toThrow('Blocked request to private IP address');
        await expect(streamServerModel({ ...input, baseUrl: `${redirectUrl}/blocked` })).rejects.toThrow('Blocked request to private IP address');
    } finally {
        http.globalAgent = original;
        proxy?.destroy();
        filtering.destroy();
        await Promise.all([blocked, redirect].map(server => new Promise(resolve => server.close(resolve))));
    }
});
