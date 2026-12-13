import { debounce_timeout } from '.././constants.js';
import { lodash } from '../../lib.js';

export function setupScrollToTop({ scrollContainerId, buttonId, drawerId, visibilityThreshold = 300 }) {
    const scrollContainer = document.getElementById(scrollContainerId);
    const btn = document.getElementById(buttonId);
    const drawer = document.getElementById(drawerId);

    if (!btn || !drawer) {
        // Not fatal; the drawer or button may not exist in some builds. Use debug level.
        console.debug('Scroll-to-top: button or drawer not found during setup.');
        return () => { return undefined; };
    }

    if (!scrollContainer) {
        console.debug('Scroll-to-top: scroll container not found during setup.');
        return () => { return undefined; };
    }

    const updateButtonVisibility = () => btn.classList.toggle('visible', scrollContainer.scrollTop > visibilityThreshold);
    const updateButtonVisibilityThrottled = lodash.throttle(updateButtonVisibility, debounce_timeout.standard, { leading: true, trailing: true });
    const onScroll = () => updateButtonVisibilityThrottled();
    scrollContainer.addEventListener('scroll', onScroll, { passive: true });

    // Scroll to top on click (button semantics provide keyboard activation natively)
    const onActivate = (/** @type {MouseEvent} */ e) => {
        e.preventDefault();
        e.stopPropagation();

        const userPrefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        scrollContainer.scrollTo({ top: 0, behavior: userPrefersReduced ? 'auto' : 'smooth' });
    };
    btn.addEventListener('click', onActivate);

    let frameHandle = null;
    const resizeObserver = new ResizeObserver(() => {
        if (frameHandle !== null) {
            cancelAnimationFrame(frameHandle);
        }
        frameHandle = requestAnimationFrame(() => {
            updateButtonVisibilityThrottled();
        });
    });
    resizeObserver.observe(drawer);

    // Initial state check
    updateButtonVisibility();

    // Return cleanup function for caller to hold and invoke when appropriate
    return () => {
        scrollContainer.removeEventListener('scroll', onScroll);
        btn.removeEventListener('click', onActivate);
        resizeObserver.disconnect();
    };
}

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function createTimeout(ms, errorMessage = '') {
    errorMessage ??= `Operation timed out after ${ms}ms.`;
    return new Promise((_, reject) => {
        setTimeout(() => reject(new Error(errorMessage)), ms);
    });
}

export function addLongPressEvent(selector, callback, delay = 500) {
    let timer = null;
    let fired = false;
    let target = null;

    document.addEventListener('touchstart', function (event) {
        if (!(event.target instanceof Element)) return;
        const el = event.target.closest(selector);
        if (!el) return;
        target = el;
        fired = false;
        timer = setTimeout(() => {
            fired = true;
            event.preventDefault();
            callback.call(el, event);
        }, delay);
    }, { passive: false });

    document.addEventListener('touchend', cancelTimer);
    document.addEventListener('touchmove', cancelTimer);
    document.addEventListener('touchcancel', cancelTimer);

    document.addEventListener('click', function (event) {
        if (fired && target && target.contains(event.target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            fired = false;
            target = null;
        }
    }, true);

    function cancelTimer() {
        clearTimeout(timer);
        timer = null;
    }
}
