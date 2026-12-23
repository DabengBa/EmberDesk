export function showMainChatFailure(host: Element | null | undefined, message: string): void {
    const parent = host?.parentElement;
    if (!parent || !host) return;
    const previous = getMainChatFailure(host);
    const alert = host.ownerDocument.createElement('div');
    alert.dataset.reactMainChatBuildError = 'true';
    alert.setAttribute('role', 'alert');
    alert.textContent = message;
    if (previous) previous.replaceWith(alert);
    else host.before(alert);
}

export function getMainChatFailure(host: Element | null | undefined): Element | null {
    return host?.parentElement?.querySelector('[data-react-main-chat-build-error]') ?? null;
}

export function clearMainChatFailure(host: Element | null | undefined, expected: Element | null = getMainChatFailure(host)): void {
    if (expected && getMainChatFailure(host) === expected) expected.remove();
}
