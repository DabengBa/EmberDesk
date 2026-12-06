// Character shell controls use the existing character operations as their writers.
export function createCharacterCompatibilityBindings(ports) {
    const { document, DragAndDropHandler } = ports;

    function bindCharacterCardDrop() {
        return new DragAndDropHandler('body', async (files, event) => {
            if (!files.length) await ports.importFromURL(event.originalEvent.dataTransfer.items, files);
            await ports.processDroppedFiles(files);
        }, { noAnimation: true });
    }

    function bindCharacterControls() {
        document.getElementById('delete_button')?.addEventListener('click', () => void ports.confirmCharacterDeletion());
        document.getElementById('dupe_button')?.addEventListener('click', () => void ports.duplicateCharacter());
        document.getElementById('char-management-dropdown')?.addEventListener('change', async (e) => {
            const targetElement = e.target;
            const target = targetElement.selectedOptions[0]?.id;
            switch (target) {
                case 'set_character_world': await ports.openCharacterWorldPopup(); break;
                case 'character_action_chat_lorebook': document.querySelector('.chat_lorebook_button')?.click(); break;
                case 'set_chat_character_settings': await ports.setCharacterSettingsOverrides(); break;
                case 'renameCharButton': await ports.renameCharacter(); break;
                case 'import_character_info': await ports.importEmbeddedWorldInfo(); ports.saveCharacterDebounced(); break;
                case 'replace_update': await ports.chooseCharacterReplacement(ports.getCharacterCardTarget(), ports.getCharacterSource()); break;
                case 'import_tags': await ports.importTags(ports.getSelectedCharacter(), { importSetting: ports.tagImportAsk }); break;
                case 'character_action_export': ports.toggleCharacterExportPopup(ports.getVisibleCharacterExportTrigger()); break;
                case 'character_action_duplicate': await ports.duplicateCharacter(); break;
                case 'delete_from_dropdown': await ports.confirmCharacterDeletion(); break;
                default: await ports.emitManagementDropdown(target);
            }
            targetElement.selectedIndex = 0;
        });
    }

    return { bindCharacterCardDrop, bindCharacterControls };
}
