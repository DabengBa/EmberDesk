import http from 'node:http';
import https from 'node:https';
import type { Readable } from 'node:stream';
import { Agent } from 'agent-base';
import fetch from 'node-fetch';
import { ProxyAgent } from 'proxy-agent';
import { PrivateRequestAgent } from './private-request-filter.ts';

export type TransportRequest = {
    signal: AbortSignal;
    headers: Record<string, string>;
    body: string;
};

export function responseHeaders(response: { headers: { raw(): Record<string, string[]> } }): Record<string, string> {
    return Object.fromEntries(Object.entries(response.headers.raw()).map(([key, values]) => [key, values.join(', ')]));
}

export function createModelRequestAgent(current: URL, httpAgent: http.Agent, httpsAgent: https.Agent) {
    return new class extends Agent {
        async connect(request: http.ClientRequest): Promise<http.Agent> {
            const secure = current.protocol === 'https:';
            let directAgent = secure ? https.globalAgent : http.globalAgent;
            if (directAgent instanceof ProxyAgent) {
                if (await directAgent.getProxyForUrl(current.href, request)) {
                    throw new Error('Model request through an unverified proxy is not permitted');
                }
                directAgent = secure ? directAgent.httpsAgent : directAgent.httpAgent;
            }
            if (directAgent instanceof PrivateRequestAgent) return directAgent;
            return secure ? httpsAgent : httpAgent;
        }
    }();
}

export async function requestCompletion(current: URL, request: TransportRequest, httpAgent: http.Agent, httpsAgent: https.Agent): Promise<{
    status: number; statusText: string; headers: Record<string, string>; body: Readable | null; json(): Promise<unknown>;
    ok: boolean; contentType?: string; location: string | null;
}> {
    const response = await fetch(current, { method: 'POST', body: request.body, headers: request.headers, signal: request.signal, redirect: 'manual', agent: createModelRequestAgent(current, httpAgent, httpsAgent) });
    return {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders(response),
        body: response.body as Readable | null,
        json: () => response.json(),
        ok: response.ok,
        contentType: response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase(),
        location: response.headers.get('location'),
    };
}
