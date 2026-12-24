// Cohesive responsibility module split from attempt-executor.ts.

export function createRequestScopeRunner() {
    type Scope = { previous: unknown; parent: Scope | null; ownsRun: () => boolean };
    let top: Scope | null = null;
    return async function runRequestScope<Model, Response, Result>(ports: {
        getModel: () => Model; setModel: (model: Model) => void; ownsRun?: () => boolean;
        execute: () => Promise<Response>; success: (response: Response) => Promise<Result>; failure: (error: unknown) => Result | Promise<Result>;
    }): Promise<Result> {
        const scope: Scope = { previous: ports.getModel(), parent: top, ownsRun: ports.ownsRun ?? (() => true) };
        top = scope;
        try {
            return await ports.success(await ports.execute());
        } catch (error) {
            return ports.failure(error);
        } finally {
            if (top === scope) {
                let previous = scope.previous;
                let parent = scope.parent;
                while (parent && !parent.ownsRun()) {
                    previous = parent.previous;
                    parent = parent.parent;
                }
                top = parent;
                ports.setModel(previous as Model);
            } else {
                let child: Scope | null = top;
                while (child && child.parent !== scope) child = child.parent;
                if (child) {
                    child.previous = scope.previous;
                    child.parent = scope.parent;
                }
            }
        }
    };
}
