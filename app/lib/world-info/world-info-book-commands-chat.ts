export async function assignLorebookToChat({ shiftKey, altKey, chat_metadata, METADATA_KEY, openWorldInfoEditor, renderTemplateFragment, getCurrentChatId, world_names, document, callGenericPopup, POPUP_TYPE, saveMetadata }: Record<string, any>) {
    const selectedName = chat_metadata[METADATA_KEY];

    if (selectedName && !shiftKey && !altKey) {
        openWorldInfoEditor(selectedName);
        return;
    }

    const template = await renderTemplateFragment('chatLorebook');

    const worldSelect = template.querySelector('select');
    const chatName = template.querySelector('.chat_name');
    chatName.textContent = getCurrentChatId();

    for (const worldName of world_names) {
        const option = document.createElement('option');
        option.value = worldName;
        option.innerText = worldName;
        option.selected = selectedName === worldName;
        worldSelect.append(option);
    }

    worldSelect.addEventListener('change', function (this: HTMLSelectElement) {
        const worldName = this.value;

        if (worldName) {
            chat_metadata[METADATA_KEY] = worldName;
        } else {
            delete chat_metadata[METADATA_KEY];
        }

        document.querySelectorAll('.chat_lorebook_button').forEach((button: any) => button.classList.toggle('world_set', Boolean(worldName)));

        saveMetadata();
    });

    await callGenericPopup(template, POPUP_TYPE.TEXT);
}
