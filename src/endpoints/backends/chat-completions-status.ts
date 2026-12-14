import type { Response } from 'express';
import fetch from 'node-fetch';

import type { StatusSetup } from './chat-completions-generate.ts';


export async function createStatusResponse(setup: StatusSetup, statusResponse: Response) {
    if ('error' in setup) return;
    const { apiUrl, apiKey, headers, queryParams } = setup;
    // Keep the status URL's legacy normalization for custom bases with query strings or fragments.
    const modelEndpoint = `${apiUrl.replace(/\/+$/, '')}/models`.replace(/\/(\?|&|#[^!])/g, '$1');
    const modelsUrl = new URL(modelEndpoint.replace(/\?([\s\S]*)$/, (_, query) => `?${query.replaceAll('?', '&')}`));
    Object.keys(queryParams).forEach(key => {
        modelsUrl.searchParams.append(key, queryParams[key]);
    });
    const response = await fetch(modelsUrl, {
        method: 'GET',
        headers: {
            'Authorization': 'Bearer ' + apiKey,
            ...headers,
        },
    });

    if (response.ok) {
        const data = await response.json() as { data?: unknown } | null;

        statusResponse.send(data);

        const models = data?.data;

        if (!Array.isArray(models)) {
            console.warn('Chat Completion endpoint did not return a list of models.');
        }
    } else {
        console.error('Chat Completion status check failed. Either Access Token is incorrect or API endpoint is down.');
        statusResponse.send({ error: true, data: { data: [] } });
    }
}

export function completeRequest(request: import('express').Request, response: Response, message: string, code: string) {
    try {
        // Recording schedules its own write; never wait for diagnostic I/O
        // before returning a generation failure to the client.
        (request as import('./chat-completions-generate.ts').ChatRequest).wireLogSession?.fail({ message, code });
    } catch {
        // Logging must never mask the generation failure.
    }
    if (!response.headersSent) {
        response.status(502).send({ error: { message, code } });
    } else {
        response.end();
    }
}
