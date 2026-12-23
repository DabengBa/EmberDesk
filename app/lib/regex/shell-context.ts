// Shell context for legacy-owned dependencies (feature-settings, preset-manager,
// popup, tool-bindings, message-service) until Phases 3C/3D/4 migrate them.
export interface RegexPopupConstructor {
    new (
        content: any,
        type: any,
        inputValue?: any,
        options?: {
            okButton?: string;
            cancelButton?: string;
            defaultResult?: any;
            wide?: boolean;
            large?: boolean;
            allowVerticalScrolling?: boolean;
            onOpen?: (popup: any) => void;
            onClosing?: (popup: any) => boolean | Promise<boolean>;
            [key: string]: any;
        },
    ): any;
    show: {
        confirm: (...args: any[]) => Promise<any>;
        input: (...args: any[]) => Promise<any>;
        [key: string]: any;
    };
}

export interface RegexShellContext {
    feature_settings?: Record<string, any>;
    writeExtensionField?: (...args: any[]) => any;
    getPresetManager?: (apiId?: string) => any;
    saveSettingsStrict?: (...args: any[]) => Promise<any>;
    getToolBindingsBridge?: () => any;
    callGenericPopup?: (...args: any[]) => Promise<any>;
    Popup?: RegexPopupConstructor | null;
    POPUP_TYPE?: Record<string, any>;
    POPUP_RESULT?: Record<string, any>;
    messageFormatting?: (...args: any[]) => string;
    substituteParams?: (...args: any[]) => string;
    substituteParamsExtended?: (...args: any[]) => string;
}

export let feature_settings: Record<string, any> = {};
export let writeExtensionField: (...args: any[]) => any = () => {
    throw new Error('Regex shell context not registered: writeExtensionField');
};
export let getPresetManager: (apiId?: string) => any = () => undefined;
export let saveSettingsStrict: (...args: any[]) => Promise<any> = async () => {
    throw new Error('Regex shell context not registered: saveSettingsStrict');
};
export let getToolBindingsBridge: () => any = () => undefined;
export let callGenericPopup: (...args: any[]) => Promise<any> = async () => {
    throw new Error('Regex shell context not registered: callGenericPopup');
};
export let Popup: RegexPopupConstructor = null as unknown as RegexPopupConstructor;
export let POPUP_TYPE: Record<string, any> = {};
export let POPUP_RESULT: Record<string, any> = {};
export let messageFormatting: (...args: any[]) => string = (value) => value;
export let substituteParams: (...args: any[]) => string = (value) => value;
export let substituteParamsExtended: (...args: any[]) => string = (value) => value;

export function registerRegexShellContext(ctx: RegexShellContext | null | undefined): void {
    if (!ctx || typeof ctx !== 'object') return;
    if ('feature_settings' in ctx && ctx.feature_settings !== undefined) feature_settings = ctx.feature_settings;
    if ('writeExtensionField' in ctx && ctx.writeExtensionField !== undefined) writeExtensionField = ctx.writeExtensionField;
    if ('getPresetManager' in ctx && ctx.getPresetManager !== undefined) getPresetManager = ctx.getPresetManager;
    if ('saveSettingsStrict' in ctx && ctx.saveSettingsStrict !== undefined) saveSettingsStrict = ctx.saveSettingsStrict;
    if ('getToolBindingsBridge' in ctx && ctx.getToolBindingsBridge !== undefined) getToolBindingsBridge = ctx.getToolBindingsBridge;
    if ('callGenericPopup' in ctx && ctx.callGenericPopup !== undefined) callGenericPopup = ctx.callGenericPopup;
    if ('Popup' in ctx && ctx.Popup !== undefined) Popup = ctx.Popup as RegexPopupConstructor;
    if ('POPUP_TYPE' in ctx && ctx.POPUP_TYPE !== undefined) POPUP_TYPE = ctx.POPUP_TYPE;
    if ('POPUP_RESULT' in ctx && ctx.POPUP_RESULT !== undefined) POPUP_RESULT = ctx.POPUP_RESULT;
    if ('messageFormatting' in ctx && ctx.messageFormatting !== undefined) messageFormatting = ctx.messageFormatting;
    if ('substituteParams' in ctx && ctx.substituteParams !== undefined) substituteParams = ctx.substituteParams;
    if ('substituteParamsExtended' in ctx && ctx.substituteParamsExtended !== undefined) substituteParamsExtended = ctx.substituteParamsExtended;
}
