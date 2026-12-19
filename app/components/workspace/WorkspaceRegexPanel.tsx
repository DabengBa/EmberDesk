import { Suspense, lazy, useSyncExternalStore } from 'react';
import { getRegexPanelProps, subscribeRegexPanelProps, type RegexPanelProps } from '../../lib/regex/panel-store';

const RegexSettingsPanel = lazy(() => import('../regex/RegexSettingsPanel').then(m => ({ default: m.RegexSettingsPanel })));

function getServerProps(): RegexPanelProps | null {
    return null;
}

/** React-owned Regex drawer surface, activated by deferred feature publication. */
export function WorkspaceRegexPanel() {
    const props = useSyncExternalStore(subscribeRegexPanelProps, getRegexPanelProps, getServerProps);
    if (!props) return null;
    return <Suspense fallback={null}><RegexSettingsPanel {...props} /></Suspense>;
}
