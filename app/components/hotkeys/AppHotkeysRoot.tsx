import { HotkeysProvider, useHotkey } from '@tanstack/react-hotkeys';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
    appHotkeys,
    OPEN_HOTKEYS_CHEATSHEET_EVENT,
    readCustomHotkeys,
    writeCustomHotkeys,
    type EmberDeskCustomHotkeys,
} from '../../lib/hotkeys/app-hotkeys';
import { HotkeysCheatSheetDialog } from './HotkeysCheatSheetDialog';

function GlobalHotkeysBridge({
    cheatSheetOpen,
    onToggleCheatSheet,
    onOpenCheatSheet,
    onCloseCheatSheet,
}: {
    cheatSheetOpen: boolean;
    onToggleCheatSheet: () => void;
    onOpenCheatSheet: () => void;
    onCloseCheatSheet: () => void;
}) {
    useHotkey(appHotkeys['workspace.shortcutsHelp'], onToggleCheatSheet);

    useEffect(() => {
        const handleOpenEvent = () => onOpenCheatSheet();
        const handleDocumentClick = (event: MouseEvent) => {
            const target = event.target instanceof Node && event.target.nodeType === 3
                ? event.target.parentElement
                : event.target;
            const trigger = target instanceof Element ? target.closest('[data-open-hotkeys-dialog]') : null;
            if (!trigger) return;
            event.preventDefault();
            onOpenCheatSheet();
        };
        window.addEventListener(OPEN_HOTKEYS_CHEATSHEET_EVENT, handleOpenEvent);
        document.addEventListener('click', handleDocumentClick);
        return () => {
            window.removeEventListener(OPEN_HOTKEYS_CHEATSHEET_EVENT, handleOpenEvent);
            document.removeEventListener('click', handleDocumentClick);
        };
    }, [onOpenCheatSheet]);

    return <HotkeysCheatSheetDialog open={cheatSheetOpen} onClose={onCloseCheatSheet} />;
}

export function AppHotkeysRoot({ children }: { children: ReactNode }) {
    const [customHotkeys, setCustomHotkeys] = useState<EmberDeskCustomHotkeys>(() => readCustomHotkeys());
    const [cheatSheetOpen, setCheatSheetOpen] = useState(false);

    const handleCustomHotkeysChange = useCallback((next: EmberDeskCustomHotkeys) => {
        setCustomHotkeys(next);
        writeCustomHotkeys(next);
    }, []);

    const toggleCheatSheet = useCallback(() => {
        setCheatSheetOpen(open => !open);
    }, []);

    const openCheatSheet = useCallback(() => {
        setCheatSheetOpen(true);
    }, []);

    const closeCheatSheet = useCallback(() => {
        setCheatSheetOpen(false);
    }, []);

    return (
        <HotkeysProvider
            appHotkeys={appHotkeys}
            customHotkeys={customHotkeys}
            onCustomHotkeysChange={handleCustomHotkeysChange}
            defaultOptions={{ hotkey: { ignoreDefaultPrevented: true } }}
        >
            <GlobalHotkeysBridge
                cheatSheetOpen={cheatSheetOpen}
                onToggleCheatSheet={toggleCheatSheet}
                onOpenCheatSheet={openCheatSheet}
                onCloseCheatSheet={closeCheatSheet}
            />
            {children}
        </HotkeysProvider>
    );
}
