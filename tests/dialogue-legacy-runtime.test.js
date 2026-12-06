import { describe, expect, jest, test } from '@jest/globals';
import { loadTsModule } from './helpers/load-ts-module.mjs';

describe('legacy dialogue runtime', () => {
    async function loadRuntime() {
        const service = await loadTsModule('app/lib/dialogue-service.ts');
        return service.createLegacyDialogueRuntime;
    }

    function createDom() {
        const nodes = Object.fromEntries(
            ['dialogue_popup', 'dialogue_popup_cancel', 'dialogue_popup_ok', 'dialogue_popup_input', 'dialogue_popup_text', 'shadow_popup']
                .map(id => [id, {
                    style: {},
                    dataset: {},
                    classList: { add: jest.fn(), remove: jest.fn(), toggle: jest.fn() },
                    setAttribute: jest.fn(),
                    getAttribute: jest.fn(name => name === 'data-react-dialogue-input' && nodes.dialogue_popup_input.dataset.reactDialogueInput === 'true' ? 'true' : null),
                    focus: jest.fn(),
                    querySelector: jest.fn(() => ({ textContent: '' })),
                    getAttribute: jest.fn(name => name === 'data-react-dialogue-input' && nodes.dialogue_popup_input.dataset.reactDialogueInput === 'true' ? 'true' : null),
                    replaceChildren: jest.fn(),
                    insertAdjacentHTML: jest.fn(),
                    append: jest.fn(),
                }]),
        );
        return { nodes, document: { getElementById: id => nodes[id] } };
    }

    function createPorts(overrides = {}) {
        const { nodes, document } = createDom();
        const controller = {
            getSnapshot: jest.fn(() => ({ open: false, type: '', input: '', rows: 1 })),
            callPopup: jest.fn(() => Promise.resolve('result')),
            setInput: jest.fn(),
            confirmDialoguePopup: jest.fn(),
            cancelDialoguePopup: jest.fn(),
        };
        return {
            controller,
            document,
            nodes,
            ports: {
                controller,
                document,
                presentation: null,
                transitionOpacity: jest.fn(),
                getAnimationDuration: () => 10,
                getAnimationEasing: () => 'linear',
                translate: strings => strings[0],
                isNode: () => false,
                ...overrides,
            },
        };
    }

    test('returns a promise rejecting when the runtime is not initialized', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const { ports } = createPorts();
        expect.assertions(2);
        const uninitialized = createLegacyDialogueRuntime({ ...ports, controller: null });
        await expect(uninitialized.callPopup('hello')).rejects.toThrow('Dialogue controller is not initialized');
        expect(ports.controller.callPopup).not.toHaveBeenCalled();
    });

    test('configures all chrome variants before opening the popup', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const { ports, nodes, controller } = createPorts();
        const runtime = createLegacyDialogueRuntime(ports);

        runtime.callPopup('<b>hello</b>', 'input', 'initial', {
            okButton: 'Custom', rows: 4, wide: true, wider: true, large: true,
            allowHorizontalScrolling: true, allowVerticalScrolling: true,
        });

        expect(controller.callPopup).toHaveBeenCalledWith('input', 'initial', 4);
        expect(nodes.dialogue_popup_ok.querySelector).toHaveBeenCalledWith('.dialogue-popup-btn-label');
        expect(nodes.dialogue_popup.classList.toggle).toHaveBeenCalledWith('wide_dialogue_popup', true);
        expect(nodes.dialogue_popup.classList.toggle).toHaveBeenCalledWith('wider_dialogue_popup', true);
        expect(nodes.dialogue_popup.classList.toggle).toHaveBeenCalledWith('large_dialogue_popup', true);
        expect(nodes.dialogue_popup.classList.toggle).toHaveBeenCalledWith('horizontal_scrolling_dialogue_popup', true);
        expect(nodes.dialogue_popup.classList.toggle).toHaveBeenCalledWith('vertical_scrolling_dialogue_popup', true);
        expect(nodes.dialogue_popup_cancel.style.display).toBe('inline-block');
        expect(nodes.dialogue_popup_input.style.display).toBe('inline-block');
        expect(nodes.dialogue_popup_input.setAttribute).toHaveBeenCalledWith('rows', '4');
        expect(ports.transitionOpacity).toHaveBeenCalledWith(nodes.shadow_popup, expect.objectContaining({
            opacity: 1, duration: 10, easing: 'linear',
        }));
    });

    test('label variants and cancel visibility match legacy behavior', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const cases = [
            ['text', undefined, 'Ok', 'none'],
            ['char_not_selected', undefined, 'Ok', 'none'],
            ['delete_extension', undefined, 'Ok', 'inline-block'],
            ['new_chat', undefined, 'Yes', 'inline-block'],
            ['confirm', undefined, 'Yes', 'inline-block'],
            ['input', undefined, 'Save', 'inline-block'],
            ['delete', undefined, 'Delete', 'inline-block'],
        ];
        for (const [type, okButton, label, cancelDisplay] of cases) {
            const { ports, nodes } = createPorts();
            const labelNode = { textContent: '' };
            nodes.dialogue_popup_ok.querySelector.mockReturnValue(labelNode);
            const runtime = createLegacyDialogueRuntime(ports);
            runtime.callPopup('hello', type, '', { okButton });
            expect(labelNode.textContent).toBe(label);
            expect(nodes.dialogue_popup_cancel.style.display).toBe(cancelDisplay);
        }
    });

    test('confirm synchronizes native input before resolving and runs native fade completion', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const { ports, nodes, controller } = createPorts();
        controller.getSnapshot.mockReturnValue({ open: true, type: 'input', input: '', rows: 1 });
        const runtime = createLegacyDialogueRuntime(ports);
        const transitions = [];
        ports.transitionOpacity.mockImplementation((_element, options) => {
            transitions.push(options);
            options.complete?.();
        });

        runtime.callPopup('hello', 'input');
        nodes.dialogue_popup_input.value = 'edited';
        await runtime.confirmDialoguePopup();

        expect(controller.setInput).toHaveBeenCalledWith('edited');
        expect(controller.confirmDialoguePopup).toHaveBeenCalledTimes(1);
        expect(transitions.at(-1)).toMatchObject({ opacity: 0, duration: 10, easing: 'linear' });
        expect(nodes.shadow_popup.style.display).toBe('none');
        expect(nodes.dialogue_popup.classList.remove).toHaveBeenCalledWith('large_dialogue_popup');
        expect(nodes.dialogue_popup.classList.remove).toHaveBeenCalledWith('wide_dialogue_popup');
    });

    test('cancel leaves the typed value in the DOM and only removes large class', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const { ports, nodes, controller } = createPorts();
        controller.getSnapshot.mockReturnValue({ open: true, type: 'input', input: '', rows: 1 });
        const runtime = createLegacyDialogueRuntime(ports);
        const completions = [];
        ports.transitionOpacity.mockImplementation((_element, options) => {
            if (options.complete) completions.push(options.complete);
        });

        runtime.callPopup('hello', 'input', 'typed');
        runtime.cancelDialoguePopup();
        completions.at(-1)();

        expect(controller.setInput).not.toHaveBeenCalled();
        expect(controller.cancelDialoguePopup).toHaveBeenCalledTimes(1);
        expect(nodes.dialogue_popup_input.value).toBe('typed');
        expect(nodes.dialogue_popup.classList.remove).toHaveBeenCalledWith('large_dialogue_popup');
    });

    test('runDialoguePopupCommand routes confirm and cancel and rejects unknown commands', async () => {
        const createLegacyDialogueRuntime = await loadRuntime();
        const { ports, controller } = createPorts();
        const runtime = createLegacyDialogueRuntime(ports);
        controller.getSnapshot.mockReturnValue({ open: true, type: 'confirm', input: '', rows: 1 });
        runtime.callPopup('hello', 'confirm');

        await runtime.runDialoguePopupCommand('confirmDialoguePopup');
        await runtime.runDialoguePopupCommand('cancelDialoguePopup');
        expect(controller.confirmDialoguePopup).toHaveBeenCalledTimes(1);
        expect(controller.cancelDialoguePopup).toHaveBeenCalledTimes(1);
        expect(() => runtime.runDialoguePopupCommand('unknown')).toThrow('Dialogue command unavailable: unknown');
    });
});
