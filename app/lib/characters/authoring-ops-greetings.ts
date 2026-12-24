type AnyRecord = Record<string, any>;
type PopupInstance = {
    result: unknown;
    show: () => unknown;
    complete: (result: unknown) => Promise<unknown>;
};
type PopupConstructor = new (content: unknown, type: unknown, inputValue?: string, options?: AnyRecord) => PopupInstance;

interface AlternateGreetingsEditorDeps {
    toastr: { error: (message: string) => unknown };
    t: (strings: TemplateStringsArray, ...values: unknown[]) => string;
    document?: Pick<Document, 'querySelector'>;
    Popup: PopupConstructor;
    POPUP_TYPE: AnyRecord;
    POPUP_RESULT: AnyRecord;
    callGenericPopup: (text: string, type: unknown) => Promise<unknown>;
    unshallowCharacter: (id: string) => Promise<unknown>;
    createOrEditCharacter: () => Promise<unknown>;
    getCharactersList: () => AnyRecord[];
    getCreateSave: () => AnyRecord;
    getMenuType: () => string;
}

export function createAlternateGreetingsEditor({
    toastr, t, document: doc = document, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup,
    unshallowCharacter, createOrEditCharacter, getCharactersList, getCreateSave, getMenuType,
}: AlternateGreetingsEditorDeps) {
    function updateAlternateGreetingsHintVisibility(root: ParentNode) {
        const numberOfGreetings = root.querySelectorAll('.alternate_greetings_list .alternate_greeting').length;
        const hint = root.querySelector<HTMLElement>('.alternate_grettings_hint');
        if (hint) hint.style.display = numberOfGreetings === 0 ? '' : 'none';
    }

    async function openAlternateGreetings() {
        const storedChid = doc.querySelector<HTMLElement>('.open_alternate_greetings')?.dataset.chid;
        const chid: number | string | undefined = storedChid === '-1' ? -1 : storedChid;
        const chidIndex = chid !== undefined && chid !== '' ? Number(chid) : NaN;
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
            const target = characters[chidIndex];
            if (target?.data && !Array.isArray(target.data.alternate_greetings)) {
                target.data.alternate_greetings = [];
            }
        }

        const templateNode = doc.querySelector('#alternate_greetings_template .alternate_grettings')?.cloneNode(true);
        const isTemplateElement = typeof HTMLElement === 'function' ? templateNode instanceof HTMLElement : Boolean(templateNode);
        if (!isTemplateElement) return;
        const template = templateNode as HTMLElement;
        const currentCharacter = characters[chidIndex];
        const sourceArray: string[] | undefined = menu_type == 'create'
            ? create_save.alternate_greetings
            : currentCharacter?.data?.alternate_greetings;
        const draftArray: string[] = Array.isArray(sourceArray) ? [...sourceArray] : [];
        const getArray = (): string[] => draftArray;
        const popup = new Popup(template, POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            allowVerticalScrolling: true,
            okButton: t`Save`,
            cancelButton: t`Cancel`,
            onClose: async (closedPopup: PopupInstance) => {
                // Only an affirmative result writes the draft back — Cancel and
                // Escape leave the stored greetings untouched.
                if (closedPopup.result !== POPUP_RESULT.AFFIRMATIVE) {
                    return;
                }

                if (Array.isArray(sourceArray)) {
                    sourceArray.splice(0, sourceArray.length, ...draftArray);
                } else if (menu_type === 'create') {
                    create_save.alternate_greetings = [...draftArray];
                } else if (currentCharacter?.data) {
                    currentCharacter.data.alternate_greetings = [...draftArray];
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
            const list = template.querySelector<HTMLElement>('.alternate_greetings_list');
            if (list) list.scrollTop = list.scrollHeight;
        });

        popup.show();
        updateAlternateGreetingsHintVisibility(template);
    }

    /**
     * Adds an alternate greeting to the template.
     */
    function addAlternateGreeting(
        template: HTMLElement,
        greeting: string,
        index: number,
        getArray: () => string[],
        popup: PopupInstance,
    ) {
        const blockNode = doc.querySelector('#alternate_greeting_form_template .alternate_greeting')?.cloneNode(true);
        const isBlockElement = typeof HTMLElement === 'function' ? blockNode instanceof HTMLElement : Boolean(blockNode);
        if (!isBlockElement) return;
        const greetingBlock = blockNode as HTMLElement;
        greetingBlock.setAttribute('data-index', String(index));
        const greetingText = greetingBlock.querySelector<HTMLTextAreaElement | HTMLInputElement>('.alternate_greeting_text');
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
            void openAlternateGreetings();
        });
        greetingBlock.querySelector('.move_up_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, -1);
        });
        greetingBlock.querySelector('.move_down_alternate_greeting')?.addEventListener('click', function (event) {
            handleMoveAlternateGreeting(event, 1);
        });

        /**
         * Handles moving an alternate greeting up or down in the list.
         */
        function handleMoveAlternateGreeting(event: Event, direction: number) {
            event.preventDefault();
            event.stopPropagation();

            const array = getArray();
            const currentIndex = Number(greetingBlock.dataset.index);
            const newIndex = currentIndex + direction;

            if (direction === -1 && currentIndex <= 0) {
                return;
            }
            if (direction === 1 && currentIndex >= array.length - 1) {
                return;
            }

            // Swap the greetings
            [array[currentIndex], array[newIndex]] = [array[newIndex], array[currentIndex]];

            const currentText = greetingBlock.querySelector<HTMLTextAreaElement | HTMLInputElement>('.alternate_greeting_text');
            if (currentText) currentText.value = array[currentIndex] ?? '';

            const adjacentText = template
                .querySelector(`.alternate_greeting[data-index="${newIndex}"]`)
                ?.querySelector<HTMLTextAreaElement | HTMLInputElement>('.alternate_greeting_text');
            if (adjacentText) adjacentText.value = array[newIndex] ?? '';
        }

        template.querySelector('.alternate_greetings_list')?.append(greetingBlock);
    }

    return openAlternateGreetings;
}
