import type { RegexListBridge } from '../../components/regex/regex-list-types';
import type { RegexPresetController, RegexToolbar } from '../../components/regex/regex-types';
import type { ToolBindingsBridge } from '../../components/regex/ToolBindingsPanel';

export type RegexPanelProps = {
    list?: RegexListBridge;
    bridge?: RegexListBridge;
    toolbar?: RegexToolbar;
    presets?: RegexPresetController;
    toolBindings?: ToolBindingsBridge;
};

let publishedProps: RegexPanelProps | null = null;
const listeners = new Set<() => void>();

export function getRegexPanelProps(): RegexPanelProps | null {
    return publishedProps;
}

export function publishRegexPanelProps(props: RegexPanelProps | null): void {
    publishedProps = props;
    for (const listener of listeners) {
        listener();
    }
}

export function subscribeRegexPanelProps(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}
