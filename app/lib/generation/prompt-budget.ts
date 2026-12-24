/** Create token-budget utilities over live provider state. */
export function createPromptTokenUtilities(getState: any) {
    function getMaxContextTokens() { return getState().context; }
    function getMaxResponseTokens() { return getState().response; }
    function getMaxPromptTokens(overrideResponseLength = null) {
        if (typeof overrideResponseLength !== 'number' || overrideResponseLength <= 0 || isNaN(overrideResponseLength)) {
            overrideResponseLength = null;
        }
        return getMaxContextTokens() - (overrideResponseLength || getMaxResponseTokens());
    }
    return { getMaxContextTokens, getMaxResponseTokens, getMaxPromptTokens };
}
