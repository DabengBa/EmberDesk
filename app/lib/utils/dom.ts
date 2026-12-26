function copyTextFallback(text: string): void {
    const parent = document.querySelector('dialog[open]:last-of-type') ?? document.body;
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.setAttribute('readonly', '');
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    parent.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
        document.execCommand('copy');
    } finally {
        parent.removeChild(textArea);
    }
}

export function copyText(text: string): Promise<void> | void {
    if (navigator.clipboard?.writeText) {
        return navigator.clipboard.writeText(text).catch(() => {
            copyTextFallback(text);
        });
    }

    copyTextFallback(text);
}

export function isElementInViewport(el: Element | null | undefined): boolean {
    if (!el) {
        return false;
    }

    const rect = el.getBoundingClientRect();
    return (
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
        rect.right <= (window.innerWidth || document.documentElement.clientWidth)
    );
}

export function flashHighlight(element: HTMLElement, timespan = 2000): void {
    const flashDuration = 2000;

    element.classList.add('flash', 'animated');
    element.style.setProperty('--animation-duration', `${flashDuration}ms`);

    const intervalId = setInterval(() => {
        element.classList.remove('flash', 'animated');
        element.getBoundingClientRect();
        element.classList.add('flash', 'animated');
    }, flashDuration);

    setTimeout(() => {
        clearInterval(intervalId);
        element.classList.remove('flash', 'animated');
        element.style.setProperty('--animation-duration', '');
    }, timespan);
}

export function shakeElement(
    targetElement: HTMLElement,
    distance = 10,
    duration = 100,
    easing = 'ease-in-out',
): Animation {
    return targetElement.animate([
        { transform: 'translateX(0)' },
        { transform: `translateX(${distance}px)` },
        { transform: 'translateX(0)' },
    ], { duration, easing });
}

function hasAnimation(control: Element): boolean {
    const animationName = getComputedStyle(control, null).getPropertyValue('animation-name');
    return Boolean(animationName) && animationName !== 'none';
}

export function runAfterAnimation(control: Element, callback: (el: Element) => void, timeout = 500): void {
    if (hasAnimation(control)) {
        void Promise.race([
            new Promise((r) => setTimeout(r, timeout)),
            new Promise((r) => control.addEventListener('animationend', r, { once: true })),
        ]).finally(() => callback(control));
    } else {
        callback(control);
    }
}

export function addLongPressEvent(
    selector: string,
    callback: (this: Element, event: TouchEvent) => void,
    delayMs = 500,
): void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let fired = false;
    let target: Element | null = null;

    function cancelTimer(): void {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
    }

    document.addEventListener('touchstart', (event) => {
        if (!(event.target instanceof Element)) return;
        const el = event.target.closest(selector);
        if (!el) return;
        target = el;
        fired = false;
        timer = setTimeout(() => {
            fired = true;
            event.preventDefault();
            callback.call(el, event);
        }, delayMs);
    }, { passive: false });

    document.addEventListener('touchend', cancelTimer);
    document.addEventListener('touchmove', cancelTimer);
    document.addEventListener('touchcancel', cancelTimer);

    document.addEventListener('click', (event) => {
        if (fired && target && event.target instanceof Node && target.contains(event.target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            fired = false;
            target = null;
        }
    }, true);
}

export function loadFileToDocument(url: string, type: 'css' | 'js', before: Node | null = null): Promise<Event> {
    return new Promise((resolve, reject) => {
        let element: HTMLLinkElement | HTMLScriptElement;

        if (type === 'css') {
            element = document.createElement('link');
            element.rel = 'stylesheet';
            element.href = url;
        } else if (type === 'js') {
            element = document.createElement('script');
            element.src = url;
        } else {
            reject('Invalid type specified');
            return;
        }

        element.onload = resolve;
        element.onerror = () => {
            element.remove();
            reject(new Error(`Unable to load ${url}`));
        };

        if (type === 'css') {
            document.head.insertBefore(element, before);
        } else {
            document.body.appendChild(element);
        }
    });
}
