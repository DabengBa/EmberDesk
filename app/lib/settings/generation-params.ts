/** Applies preset generation values to the provider state and its legacy inputs. */
export function createGenerationParamsController(ports: {
    document: Document;
    setAmountGen(value: unknown): void;
    setMaxContext(value: unknown): void;
    getAmountGen(): unknown;
    getMaxContext(): unknown;
}) {
    return function setGenerationParamsFromPreset(preset: { genamt?: unknown; max_length?: unknown }): void {
        if (preset.genamt !== undefined) {
            ports.setAmountGen(preset.genamt);
            for (const id of ['amount_gen', 'amount_gen_counter']) {
                const input = ports.document.getElementById(id) as HTMLInputElement | null;
                if (input) input.value = String(ports.getAmountGen());
            }
        }

        if (preset.max_length !== undefined) {
            ports.setMaxContext(preset.max_length);
            for (const id of ['max_context', 'max_context_counter']) {
                const input = ports.document.getElementById(id) as HTMLInputElement | null;
                if (input) input.value = String(ports.getMaxContext());
            }
        }
    };
}
