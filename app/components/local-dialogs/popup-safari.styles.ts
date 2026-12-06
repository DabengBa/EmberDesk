import * as stylex from '@stylexjs/stylex';

export const popupSafariStyles = stylex.create({
    body: {
        ':is(body.safari .popup .popup-body)': {
            height: 'fit-content',
            maxHeight: '90dvh',
            '@supports not (height: 1dvh)': { maxHeight: '90vh' },
        },
        ':is(body.safari .popup .popup-body:has(.maximized_textarea), body.safari .popup.large_dialogue_popup .popup-body)': {
            height: '100%',
        },
    },
    selectChat: {
        ':is(body.safari #select_chat_popup)': { height: 'max-content' },
    },
    selectChatList: {
        ':is(body.safari #select_chat_div)': { height: 'auto' },
    },
});
