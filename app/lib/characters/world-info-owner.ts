// Single owner for World Info legacy-vs-React visibility. It never removes or
// rewrites native children; it only hides them while React owns the host.
export interface WorldInfoOwnerOptions {
    document: Document;
    HTMLElement?: typeof HTMLElement;
    hostId: string;
}

export function createWorldInfoOwner({ document, HTMLElement, hostId }: WorldInfoOwnerOptions) {
    const isElement = typeof HTMLElement === 'function'
        ? (value: unknown): value is HTMLElement => value instanceof HTMLElement
        : (value: unknown): value is HTMLElement => Boolean(value);
    function hideLegacyWorkbench(hidden: boolean) {
        const workbench = document.getElementById('wi-holder');
        const host = document.getElementById(hostId);
        if (!isElement(workbench)) return;

        Array.from(workbench.children).forEach(child => {
            if (!isElement(child) || child === host || child.id === 'world_import_file') return;
            child.hidden = hidden;
            child.setAttribute('aria-hidden', hidden ? 'true' : 'false');
            if (hidden) child.setAttribute('inert', '');
            else child.removeAttribute('inert');
            child.dataset.legacyWorldInfoHiddenByReact = hidden ? 'true' : 'false';
        });
        workbench.classList.toggle('wi-workbench-react-owned', hidden);
        workbench.dataset.worldInfoVisibleOwner = hidden ? 'react' : 'legacy';
    }

    return { hideLegacyWorkbench };
}
