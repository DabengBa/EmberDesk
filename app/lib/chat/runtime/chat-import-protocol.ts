export type ChatImportResult =
    | { ok: true; fileNames: string[] }
    | { ok: false; error: string; completed: string[]; status: number };

export interface ChatImportOperationOptions {
    send: (body: FormData) => Promise<Response>;
    operationId?: string;
}

/** Create one retryable upload. The file and all request fields stay fixed for its lifetime. */
export function createChatImportOperation(
    formData: FormData,
    { send, operationId = crypto.randomUUID() }: ChatImportOperationOptions,
): { run: () => Promise<ChatImportResult> } {
    const entries = Array.from(formData.entries()).filter(([key]) => key !== 'operationId');
    let inFlight: Promise<ChatImportResult> | null = null;

    async function attempt(): Promise<ChatImportResult> {
        const body = new FormData();
        for (const [key, value] of entries) body.append(key, value);
        body.set('operationId', operationId);
        const response = await send(body);
        let data: any;
        try {
            data = await response.json();
        } catch {
            data = {};
        }
        if (response.ok && data.res === true && Array.isArray(data.fileNames)) {
            return { ok: true, fileNames: data.fileNames };
        }
        const error = data.error === 'canonical_chat_write_rejected' && data.reason === 'unregistered_attachment' ? data.reason
            : typeof data.error === 'string' ? data.error
                : typeof data.report?.reason === 'string' ? data.report.reason : 'import_failed';
        return { ok: false, error, completed: Array.isArray(data.completed) ? data.completed : [], status: response.status };
    }

    return {
        run(): Promise<ChatImportResult> {
            if (inFlight) return inFlight;
            inFlight = (async (): Promise<ChatImportResult> => {
                for (let i = 0; i < 2; i++) {
                    try {
                        const result = await attempt();
                        if (result.ok || result.status < 500 || i === 1) return result;
                    } catch {
                        if (i === 1) return { ok: false, error: 'network_error', completed: [], status: 0 };
                    }
                }
                return { ok: false, error: 'import_failed', completed: [], status: 0 };
            })().finally(() => { inFlight = null; });
            return inFlight;
        },
    };
}
