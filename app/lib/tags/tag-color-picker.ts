// Loaded once when the tag manager opens. The row owns the saved color;
// the inputs keep only the current edit (including an incomplete hex value).
if (typeof customElements !== 'undefined' && !customElements.get('tag-color-picker')) {
customElements.define('tag-color-picker', class extends HTMLElement {
    static observedAttributes = ['color'];
    swatch: HTMLButtonElement;

    constructor() {
        super();
        const root = this.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = `
            :host { display: flex; }
            button { width: 2rem; height: 2rem; border-radius: .45rem; cursor: pointer;
                border: 1px solid color-mix(in srgb, currentColor 35%, transparent); color: inherit; }
            [popover] { position: fixed; inset: auto; margin: 0; padding: .75rem; border-radius: .65rem;
                background: var(--SmartThemeBlurTintColor, Canvas); backdrop-filter: blur(16px); color: var(--SmartThemeBodyColor, CanvasText);
                border: 1px solid var(--SmartThemeBorderColor); box-shadow: 0 4px 16px #0005; }
            :popover-open { display: grid; grid-template-columns: 3rem 7rem; gap: .6rem; }
            input { font: inherit; color: inherit; min-width: 0; width: 100%; height: 2rem; box-sizing: border-box; }
            input[type=text] { padding-inline: .5rem; background: transparent; border: 1px solid; border-radius: .3rem; }
            input[type=range] { grid-column: 1 / -1; margin: 0; }
        `;
        this.swatch = document.createElement('button');
        this.swatch.type = 'button';
        this.swatch.ariaLabel = 'Select Color';
        const panel = document.createElement('div');
        panel.popover = 'auto';
        this.swatch.popoverTargetElement = panel;
        const color = document.createElement('input');
        color.type = 'color';
        color.ariaLabel = 'Color';
        const hex = document.createElement('input');
        hex.type = 'text';
        hex.dataset.type = 'hex';
        hex.ariaLabel = 'Hex';
        hex.maxLength = 7;
        const alpha = document.createElement('input');
        alpha.type = 'range';
        alpha.ariaLabel = 'Opacity';
        alpha.step = '0.1';
        panel.append(color, hex, alpha);
        root.append(style, this.swatch, panel);

        const close = () => panel.hidePopover();
        panel.addEventListener('beforetoggle', (event: Event) => {
            const toggleEvent = event as ToggleEvent;
            const list = this.closest('.popup-content');
            if (toggleEvent.newState !== 'open') {
                list?.removeEventListener('scroll', close);
                return;
            }
            list?.addEventListener('scroll', close, { once: true });
            const rect = this.swatch.getBoundingClientRect();
            panel.style.left = `clamp(4px, ${rect.left}px, 100vw - 13rem)`;
            const below = rect.bottom < window.innerHeight / 2;
            panel.style.top = below ? `${rect.bottom + 4}px` : 'auto';
            panel.style.bottom = below ? 'auto' : `${window.innerHeight - rect.top + 4}px`;
            const [r = 0, g = 0, b = 0, opacity = 1] = (getComputedStyle(this.swatch).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
            hex.value = [r, g, b].map(byte => byte.toString(16).padStart(2, '0')).join('');
            color.value = `#${hex.value}`;
            alpha.value = String(opacity * 100);
        });
        panel.addEventListener('input', event => {
            if (event.target === hex) {
                if (!/^#?[\da-f]{6}$/i.test(hex.value)) return;
                color.value = `#${hex.value.slice(-6)}`;
            } else if (event.target === color) {
                hex.value = color.value.slice(1);
            }
            const rgb = (color.value.slice(1).match(/../g) ?? ['00', '00', '00']).map(pair => parseInt(pair, 16));
            const rgba = `rgba(${rgb.join(', ')}, ${alpha.valueAsNumber / 100})`;
            this.dispatchEvent(new CustomEvent('change', { detail: { rgba }, bubbles: true }));
        });
    }

    attributeChangedCallback(_name: string, _previous: string | null, value: string | null): void {
        this.swatch.style.backgroundColor = value ?? '';
    }
});
}

export {};
