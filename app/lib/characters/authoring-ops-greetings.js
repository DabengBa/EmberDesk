export function createAlternateGreetingsEditor({
    toastr, t, document: doc = document, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup,
    unshallowCharacter, createOrEditCharacter, getCharactersList, getCreateSave, getMenuType,
}) {
    function updateAlternateGreetingsHintVisibility(root) {
        const numberOfGreetings = root.querySelectorAll('.alternate_greetings_list .alternate_greeting').length;
        const hint = root.querySelector('.alternate_grettings_hint');
        if (hint) hint.style.display = numberOfGreetings === 0 ? '' : 'none';
    }

    async function openAlternateGreetings() {
        const storedChid = doc.querySelector('.open_alternate_greetings')?.dataset.chid;
        const chid = storedChid === '-1' ? -1 : storedChid;
        const characters = getCharactersList();
        const create_save = getCreateSave();
        const menu_type = getMenuType();

        if (menu_type != 'create' && chid === undefined) {
            toastr.error('Does not have an Id for this character in editor menu.');
            return;
        } else if (menu_type !== 'create') {
            await unshallowCharacter(String(chid));
        } else {
            // If the character does not have alternate greetings, create an empty array
            if (characters[chid] && !Array.isArray(characters[chid].data.alternate_greetings)) {
                characters[chid].data.alternate_greetings = [];
            }
        }

        const template = doc.querySelector('#alternate_greetings_template .alternate_grettings')?.cloneNode(true);
        if (!template) return;
        const sourceArray = menu_type == 'create' ? create_save.alternate_greetings : characters[chid].data.alternate_greetings;
        const draftArray = Array.isArray(sourceArray) ? [...sourceArray] : [];
        const getArray = () => draftArray;
        const popup = new Popup(template, POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: t`Save`,
            cancelButton: t`Cancel`,
            onClose: async (popup) => {
                // Only an affirmative result writes the draft back — Cancel and
                // Escape leave the stored greetings untouched.
                if (popup.result !== POPUP_RESULT.AFFIRMATIVE) {
                    return;
                }

                if (Array.isArray(sourceArray)) {
                    sourceArray.splice(0, sourceArray.length, ...draftArray);
                } else if (menu_type === 'create') {
                    create_save.alternate_greetings = [...draftArray];
                } else {
                    characters[chid].data.alternate_greetings = [...draftArray];
                }

                if (menu_type !== 'create') {
                    await createOrEditCharacter();
                }
            },
        });

        for (let index = 0; index < getArray().length; index++) {
            addAlternateGreeting(template, getArray()[index], index, getArray, popup);
        }

        template.querySelector('.add_alternate_greeting')?.addEventListener('click', function () {
            const array = getArray();
            const index = array.length;
            array.push('');
            addAlternateGreeting(template, '', index, getArray, popup);
            updateAlternateGreetingsHintVisibility(template);
            const list = template.querySelector('.alternate_greetings_list');
            if (list) list.scrollTop = list.scrollHeight;
        });

        popup.show();
        updateAlternateGreetingsHintVisibility(template);
    }

    /**
     * Adds an alternate greeting to the template.
     * @param {HTMLElement} template
     * @param {string} greeting
     * @param {number} index
     * @param {() => any[]} getArray
     * @param {Popup} popup
     */
    function addAlternateGreeting(template, greeting, index, getArray, popup) {
        const greetingBlock = doc.querySelector('#alternate_greeting_form_template .alternate_greeting')?.cloneNode(true);
        if (!greetingBlock) return;
        greetingBlock.setAttribute('data-index', String(index));
        const greetingText = greetingBlock.querySelector('.alternate_greeting_text');
        if (greetingText) {
            greetingText.setAttribute('id', `alternate_greeting_${index}`);
            greetingText.addEventListener('input', function () { getArray()[index] = greetingText.value; });
            greetingText.value = greeting ?? '';
        }
        greetingBlock.querySelector('.editor_maximize')?.setAttribute('data-for', `alternate_greeting_${index}`);
        const greetingIndex = greetingBlock.querySelector('.greeting_index');
        if (greetingIndex) greetingIndex.textContent = String(index + 1);
        const title = greetingBlock.querySelector('#alternate_greeting_title');
        if (title) {
            title.id = `alternate_greeting_title_${index}`;
            greetingBlock.querySelector('summary')?.setAttribute('aria-labelledby', title.id);
        }
        greetingBlock.querySelector('.delete_alternate_greeting')?.addEventListener('click', async function (event) {
            event.preventDefault();
            event.stopPropagation();

            const confirm = await callGenericPopup(t`Are you sure you want to delete this alternate greeting?`, POPUP_TYPE.CONFIRM);
            if (!confirm) {
                return;
            }

            const array = getArray();
            array.splice(index, 1);

            // We need to reopen the popup to update the index numbers
            await popup.complete(POPUP_RESULT.AFFIRMATIVE);
            openAlternateGreetings();
        });
        greetingBlock.querySelector('.move_up_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, -1);
        });
        greetingBlock.querySelector('.move_down_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, 1);
        });

        /**
         * Handles moving an alternate greeting up or down in the list.
         * @param {MouseEvent} event - The click event
         * @param {number} direction - Direction to move: -1 for up, 1 for down
         */
        function handleMoveAlternateGreeting(event, direction) {
            event.preventDefault();
            event.stopPropagation();

            const array = getArray();
            const index = Number(greetingBlock.dataset.index);
            const newIndex = index + direction;

            if (direction === -1 && index <= 0) {
                return;
            }
            if (direction === 1 && index >= array.length - 1) {
                return;
            }

            // Swap the greetings
            [array[index], array[newIndex]] = [array[newIndex], array[index]];

            const currentText = greetingBlock.querySelector('.alternate_greeting_text');
            if (currentText) currentText.value = array[index] ?? '';

            const adjacentText = template.querySelector(`.alternate_greeting[data-index="${newIndex}"]`)?.querySelector('.alternate_greeting_text');
            if (adjacentText) adjacentText.value = array[newIndex] ?? '';
        }

        template.querySelector('.alternate_greetings_list')?.append(greetingBlock);
    }

    return openAlternateGreetings;
}
