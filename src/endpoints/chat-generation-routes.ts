import type { ChatRouteContext } from './chat-route-context.ts';
import { service } from './chat-generation-routes-service.ts';
import { registerChatGenerationRouteHandlers } from './chat-generation-routes-handlers.ts';

export function registerChatGenerationRoutes(context: ChatRouteContext) {
    registerChatGenerationRouteHandlers(context, service);
}
