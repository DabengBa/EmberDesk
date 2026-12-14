/* eslint-disable dot-notation */
import express from 'express';
import fetch from 'node-fetch';
import type { RequestInit } from 'node-fetch';
import { STATUS_CODES } from 'node:http';

import {
    forwardFetchResponse,
    flattenSchema,
} from '../../util.ts';
import {
    getPromptNames,
    postProcessPrompt,
} from '../../prompt-converters.ts';

import {
    buildGenerateBodyParams,
    buildGenerateRequestBody,
    buildStatusRequest,
    createGenerateWireLog,
    createGenerateWireLogSession,
    createStreamPipeOptions,
    handleFailedStreamResponse,
    handleFailedNonStreamResponse,
    handleSuccessfulResponse,
    logUpstreamError,
    transportErrorCode,
    type ChatBody,
    type ChatRequest,
} from './chat-completions-generate.ts';
import { completeRequest, createStatusResponse } from './chat-completions-status.ts';

export type { ChatRequest } from './chat-completions-generate.ts';

export const router = express.Router();


router.post<Record<string, string>, unknown, ChatBody>('/status', async function (request, statusResponse) {
    try {
        if (!request.body) return statusResponse.sendStatus(400);

        const setup = buildStatusRequest(request.body, request.user);
        if ('error' in setup) return statusResponse.status(400).send({ error: true });
        await createStatusResponse(setup, statusResponse);
    } catch (e) {
        logUpstreamError(502, transportErrorCode(e));
        if (!statusResponse.headersSent) statusResponse.send({ error: true });
        else statusResponse.end();
    }
});

router.post<Record<string, string>, unknown, ChatBody>('/generate', async function (request: ChatRequest, response) {
    const state: { failureCode?: string } = {};
    try {
        if (!request.body) return response.status(400).send({ error: true });

        const wireLog = createGenerateWireLog(request.body._trace);
        if (Object.prototype.hasOwnProperty.call(request.body, '_trace')) delete request.body._trace;
        if (Array.isArray(request.body.messages)) {
            request.body.messages = postProcessPrompt(request.body.messages, getPromptNames(request));
        }
        if (request.body.json_schema?.value) {
            request.body.json_schema.value = flattenSchema(request.body.json_schema.value, request.body.chat_completion_source);
        }

        const setup = buildGenerateBodyParams(request);
        if ('error' in setup) return response.status(400).send({ error: true });
        const { apiKey, headers, bodyParams, endpointUrl } = setup;

        const controller = new AbortController();
        const abortRequest = () => {
            controller.abort();
        };
        request.socket.once('close', abortRequest);
        response.once('finish', () => request.socket.removeListener('close', abortRequest));

        if (Array.isArray(request.body.tools) && request.body.tools.length > 0) {
            bodyParams['tools'] = request.body.tools;
            bodyParams['tool_choice'] = request.body.tool_choice;
        }
        if (request.body.json_schema && !bodyParams['response_format']) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: request.body.json_schema.name,
                    strict: request.body.json_schema.strict ?? true,
                    schema: request.body.json_schema.value,
                },
            };
        }

        const requestBody = buildGenerateRequestBody(request.body, bodyParams);

        const config: RequestInit = {
            method: 'post',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey,
                ...headers,
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
        };


        await createGenerateWireLogSession(request, wireLog, config, endpointUrl, requestBody);

        const fetchResponse = await fetch(endpointUrl, config);
        const status = fetchResponse.status;
        const statusText = STATUS_CODES[status] ?? '';
        if (!fetchResponse.ok) logUpstreamError(status, 'UPSTREAM_HTTP_ERROR');

        if (request.body.stream) {
            if (wireLog.wireLogSession) wireLog.responseHeaders = fetchResponse.headers.raw();
            const pipeOptions = createStreamPipeOptions(wireLog, status, statusText);
            if (!fetchResponse.ok) {
                return await handleFailedStreamResponse(fetchResponse, response, wireLog, status, statusText, pipeOptions);
            }
            return await forwardFetchResponse(fetchResponse, response, pipeOptions);
        }
        if (fetchResponse.ok) return await handleSuccessfulResponse(fetchResponse, response, wireLog, state, status, statusText);
        await handleFailedNonStreamResponse(fetchResponse, response, wireLog, status, statusText);
    } catch (error) {
        const code = state.failureCode ?? transportErrorCode(error);
        const message = code === 'ECONNREFUSED' ? 'Connection refused' : 'Upstream generation failed';
        logUpstreamError(502, code);
        completeRequest(request, response, message, code);
    }
});

const multimodalModels = express.Router();
router.use('/multimodal-models', multimodalModels);
