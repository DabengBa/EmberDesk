/** Regex settings migration: one-time placement updates, isolated from the panel controller. */
import { uuidv4 } from '../utils/string.ts';
import { requestSettingsSave } from '../settings/save-entry.ts';
import { regex_placement } from './engine.ts';

interface MigratableRegexScript {
    id?: string;
    placement: number[];
    markdownOnly?: boolean;
    promptOnly?: boolean;
}

function migrateScriptPlacement(script: MigratableRegexScript): boolean {
    const state = { changed: false };
    if (script.placement.includes(regex_placement.MD_DISPLAY)) {
        script.placement = script.placement.length === 1
            ? Object.values(regex_placement).filter(e => e !== regex_placement.MD_DISPLAY)
            : script.placement.filter(e => e !== regex_placement.MD_DISPLAY);
        script.markdownOnly = true;
        script.promptOnly = true;
        state.changed = true;
    }
    if (script.placement.includes(4)) {
        script.placement = script.placement.length === 1
            ? [regex_placement.SLASH_COMMAND]
            : script.placement.filter(e => e !== 4);
        state.changed = true;
    }
    return state.changed;
}

export function migrateRegexSettings(featureSettings: { regex: MigratableRegexScript[] }): void {
    let performSave = false;
    for (const script of featureSettings.regex) {
        if (!script.id) {
            script.id = uuidv4();
            performSave = true;
        }
        if (!Array.isArray(script.placement)) {
            script.placement = [];
            performSave = true;
        }
        if (migrateScriptPlacement(script)) {
            performSave = true;
        }
    }
    if (performSave) {
        requestSettingsSave();
    }
}
