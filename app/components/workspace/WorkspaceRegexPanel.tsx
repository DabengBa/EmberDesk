import { Suspense, lazy, useSyncExternalStore } from 'react';
import type { RegexListBridge } from '../regex/regex-list-types';
import type { RegexPresetController, RegexToolbar } from '../regex/regex-types';
import type { ToolBindingsBridge } from '../regex/ToolBindingsPanel';

type RegexPanelProps = {
    list?: RegexListBridge;
    bridge?: RegexListBridge;
    toolbar?: RegexToolbar;
    presets?: RegexPresetController;
    toolBindings?: ToolBindingsBridge;
};

const REGEX_PANEL_PROPS_EVENT = 'emberdesk:regex-panel-props';
const RegexSettingsPanel = lazy(() => import('../regex/RegexSettingsPanel').then(m => ({ default: m.RegexSettingsPanel })));

type RegexPropsScope = typeof globalThis & { __emberDeskRegexPanelProps?: RegexPanelProps };

function regexScope(): RegexPropsScope {
    return globalThis as RegexPropsScope;
}

function getServerProps(): RegexPanelProps | null {
    return null;
}

function getPublishedProps(): RegexPanelProps | null {
    return regexScope().__emberDeskRegexPanelProps ?? null;
}

function subscribePublishedProps(listener: () => void): () => void {
    document.addEventListener(REGEX_PANEL_PROPS_EVENT, listener);
    return () => document.removeEventListener(REGEX_PANEL_PROPS_EVENT, listener);
}

/** React-owned Regex drawer surface, activated by deferred feature publication. */
export function WorkspaceRegexPanel() {
    const props = useSyncExternalStore(subscribePublishedProps, getPublishedProps, getServerProps);
    if (!props) return null;
    return <Suspense fallback={null}><RegexSettingsPanel {...props} /></Suspense>;
}
