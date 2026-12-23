const clipboardScript = `<script>(function () {
    const clipboard = navigator.clipboard;
    if (!clipboard) return;
    const nativeWrite = clipboard.writeText.bind(clipboard);
    clipboard.writeText = async function (value) {
        const text = String(value);
        // Chromium denies async clipboard writes from opaque origins. A click
        // can still copy within the frame, without a host message or permission.
        if (navigator.userActivation?.isActive) {
            const copy = event => {
                event.clipboardData.setData('text/plain', text);
                event.preventDefault();
            };
            document.addEventListener('copy', copy, { capture: true });
            try {
                if (document.execCommand('copy')) return;
            } finally {
                document.removeEventListener('copy', copy, { capture: true });
            }
        }
        return nativeWrite(text);
    };
})();</script>`;

export const CARD_HEIGHT_MESSAGE = 'ed:frontend-frame-height';

const sizingScript = `<script>(function () {
    document.addEventListener('DOMContentLoaded', () => {
        const root = document.documentElement;
        let pendingResize = false;
        let resizeEpoch = 0;
        let lastHeight;
        let viewportWidth = window.innerWidth;
        let viewportHeight = window.innerHeight;
        let heightOnlyResize = false;
        let heightOnlyResetToken = 0;

        function scheduleHeightOnlyReset() {
            const token = ++heightOnlyResetToken;
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    if (token === heightOnlyResetToken) heightOnlyResize = false;
                });
            });
        }

        function postMeasurement() {
            // scrollHeight cannot shrink below the existing iframe viewport.
            const height = Math.ceil(root.getBoundingClientRect().height);
            // Lazy frames can report zero before their first layout. Collapsing
            // the host then can starve the frame of its next animation callback.
            if (lastHeight === undefined && height === 0) return;
            if (height === lastHeight) return;
            lastHeight = height;
            window.parent.postMessage({ type: '${CARD_HEIGHT_MESSAGE}', height }, '*');
        }

        function scheduleMeasurement(source) {
            if (source === 'observer') {
                // A host-driven height change is not new card content. Ignore
                // observer requests while it is in effect, and invalidate
                // requests queued before it started.
                if (heightOnlyResize || pendingResize) return;
                pendingResize = true;
                const epoch = resizeEpoch;
                requestAnimationFrame(() => {
                    pendingResize = false;
                    if (epoch !== resizeEpoch) return;
                    postMeasurement();
                });
                return;
            }
            // Mutation/load/initial requests are genuine content changes even
            // when they coincide with a host-driven height-only resize.
            requestAnimationFrame(() => {
                postMeasurement();
            });
        }

        window.addEventListener('resize', () => {
            // Don't feed a height-only viewport change back to the host: a
            // 100vh block plus margins could otherwise grow forever.
            heightOnlyResize = window.innerHeight !== viewportHeight && window.innerWidth === viewportWidth;
            viewportWidth = window.innerWidth;
            viewportHeight = window.innerHeight;
            // Wait two frames so layout and ResizeObserver finish before re-enabling measurements.
            if (heightOnlyResize) {
                resizeEpoch += 2;
                scheduleHeightOnlyReset();
            }
        });
        new ResizeObserver(() => {
            scheduleMeasurement('observer');
        }).observe(root, { box: 'border-box' });
        new MutationObserver(scheduleMeasurement).observe(document, {
            subtree: true, childList: true, attributes: true, characterData: true,
        });
        document.addEventListener('load', scheduleMeasurement, true);
        scheduleMeasurement();
    }, { once: true });
})();</script>`;

export function withCardHelpers(source: string): string {
    const preamble = /^(?:(?:\s+|<!--[\s\S]*?-->|<!doctype\s[^>]*>)|<(?:html|head)(?=[\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)*/i;
    const offset = source.match(preamble)?.[0].length ?? 0;
    return source.slice(0, offset) + clipboardScript + sizingScript + source.slice(offset);
}
