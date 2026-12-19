// Shell & UI ports for legacy-owned public/scripts/ dependencies
// (feature-settings, local-dialogs, popup, power-user, st-context, utils)
// until Phase 4 migrates those modules into app/lib/.

function createUnregisteredConstructor(name) {
    return function UnregisteredGenerationPort() {
        throw new Error(`Generation UI port not registered: ${name}`);
    };
}

export let feature_settings = {};
export let saveMetadataDebounced = () => {};
export let showLocalDialog = async () => {
    throw new Error('Generation UI port not registered: showLocalDialog');
};
export let callGenericPopup = async () => {
    throw new Error('Generation UI port not registered: callGenericPopup');
};
export let Popup = createUnregisteredConstructor('Popup');
export let POPUP_TYPE = { TEXT: 1, CONFIRM: 2, INPUT: 3, DISPLAY: 4 };
export let POPUP_RESULT = { AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null };
export let getCustomStoppingStrings = () => [];
export let forceCharacterEditorTokenize = () => {};
export let getContext = () => ({});
export let getSortableDelay = () => 50;

export function registerGenerationUiPorts(ports) {
    if (!ports || typeof ports !== 'object') return;
    if ('feature_settings' in ports && ports.feature_settings) feature_settings = ports.feature_settings;
    if ('saveMetadataDebounced' in ports && typeof ports.saveMetadataDebounced === 'function') saveMetadataDebounced = ports.saveMetadataDebounced;
    if ('showLocalDialog' in ports && typeof ports.showLocalDialog === 'function') showLocalDialog = ports.showLocalDialog;
    if ('callGenericPopup' in ports && typeof ports.callGenericPopup === 'function') callGenericPopup = ports.callGenericPopup;
    if ('Popup' in ports && ports.Popup) Popup = ports.Popup;
    if ('POPUP_TYPE' in ports && ports.POPUP_TYPE) POPUP_TYPE = ports.POPUP_TYPE;
    if ('POPUP_RESULT' in ports && ports.POPUP_RESULT) POPUP_RESULT = ports.POPUP_RESULT;
    if ('getCustomStoppingStrings' in ports && typeof ports.getCustomStoppingStrings === 'function') getCustomStoppingStrings = ports.getCustomStoppingStrings;
    if ('forceCharacterEditorTokenize' in ports && typeof ports.forceCharacterEditorTokenize === 'function') forceCharacterEditorTokenize = ports.forceCharacterEditorTokenize;
    if ('getContext' in ports && typeof ports.getContext === 'function') getContext = ports.getContext;
    if ('getSortableDelay' in ports && typeof ports.getSortableDelay === 'function') getSortableDelay = ports.getSortableDelay;
}
