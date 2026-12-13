import { useCallback, useEffect, useState } from 'react';
import { equalSettingsValues } from '../../../public/scripts/settings-document-changes.js';
import type { RuntimePort, SettingsConflictChoice, SettingsConflictRow } from '@/compat/runtime-port';

export function useRuntimeSettingsConflict(ports: {
    runtime: RuntimePort | undefined;
    refetchSettings: () => Promise<unknown>;
    settingsForm: { state: { isPristine: boolean } };
}) {
    const { runtime, refetchSettings, settingsForm } = ports;
    const [hasRuntimeConflict, setHasRuntimeConflict] = useState(() => runtime?.hasSettingsConflict?.() ?? false);
    const [conflictRows, setConflictRows] = useState<SettingsConflictRow[]>(() => runtime?.getSettingsConflictRows?.() ?? []);
    const [conflictChoices, setConflictChoices] = useState<SettingsConflictChoice[]>([]);
    const [resolvingConflict, setResolvingConflict] = useState(false);
    const [resolutionStatus, setResolutionStatus] = useState<'error' | 'changed' | null>(null);

    useEffect(() => {
        const update = () => {
            const rows = runtime?.getSettingsConflictRows?.() ?? [];
            setHasRuntimeConflict(runtime?.hasSettingsConflict?.() ?? false);
            if (!runtime?.hasSettingsConflict?.()) setResolutionStatus(null);
            setConflictRows(rows);
            setConflictChoices(current => current.filter(choice => rows.some(row => row.id === choice.id
                && equalSettingsValues(row.mine, choice.mine) && equalSettingsValues(row.saved, choice.saved))));
        };
        window.addEventListener('emberdesk:runtime-settings-conflict', update);
        update();
        return () => window.removeEventListener('emberdesk:runtime-settings-conflict', update);
    }, [runtime]);

    const applyConflictChoices = useCallback(async () => {
        setResolvingConflict(true);
        setResolutionStatus(null);
        try {
            await runtime?.resolveSettingsConflict?.(conflictChoices);
            if (runtime?.hasSettingsConflict?.()) setResolutionStatus('changed');
            else if (settingsForm.state.isPristine) await refetchSettings();
        } catch {
            setResolutionStatus('error');
        } finally {
            setResolvingConflict(false);
        }
    }, [conflictChoices, refetchSettings, runtime, settingsForm]);

    return { hasRuntimeConflict, conflictRows, conflictChoices, setConflictChoices, resolvingConflict, resolutionStatus, applyConflictChoices };
}
