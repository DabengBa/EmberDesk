import { expect, jest, test } from '@jest/globals';
import { createCharacterExportPopupAdapter } from '/react/login/workspace/characters.js';
import { createExportPopupController } from '../app/lib/history-panel-service.ts';

test('compiled character adapter preserves lazy positioning, focus, and export targets', () => {
    class Element {
        constructor() { this.style = {}; this.focus = jest.fn(); }
    }
    const popup = new Element();
    const button = new Element();
    const visible = new Element();
    const first = new Element();
    let mounted = false;
    let avatar = 'first.png';
    const panel = { querySelector: () => visible, querySelectorAll: () => [] };
    const document = {
        getElementById: id => mounted ? (id === 'export_button' ? button : popup) : null,
        querySelector: selector => {
            if (selector.startsWith('[data-react')) return panel;
            if (selector === '#right-nav-panel-tabs button[data-character-export-trigger]') return visible;
            return first;
        },
        contains: element => element === visible || element === button,
    };
    const poppers = [];
    const Popper = { createPopper: jest.fn((...args) => {
        const popper = { update: jest.fn(), destroy: jest.fn() };
        poppers.push(popper);
        return popper;
    }) };
    const adapter = createCharacterExportPopupAdapter({
        document, HTMLElement: Element, Popper, createExportPopupController,
        getCharacters: () => [{ avatar }], getThisChid: () => 0,
    });

    adapter.updateCharacterExportPopupPosition();
    expect(Popper.createPopper).not.toHaveBeenCalled();
    mounted = true;
    expect(adapter.getVisibleCharacterExportTrigger()).toBe(visible);
    adapter.toggleCharacterExportPopup();
    expect(adapter.getExportPopupTarget()).toEqual({ avatar: 'first.png', presaved: false });
    expect(Popper.createPopper).toHaveBeenLastCalledWith(button, popup, { placement: 'left' });
    expect(popup.style.display).toBe('block');
    expect(first.focus).toHaveBeenCalledTimes(1);
    adapter.closeCharacterExportPopup();
    expect(button.focus).toHaveBeenCalledTimes(1);
    expect(popup.style.display).toBe('none');

    avatar = 'second.png';
    const explicitTarget = { avatar: 'chosen.png', presaved: true };
    adapter.toggleCharacterExportPopup(visible, explicitTarget);
    expect(poppers[0].destroy).toHaveBeenCalledTimes(1);
    expect(Popper.createPopper).toHaveBeenLastCalledWith(visible, popup, { placement: 'left' });
    expect(adapter.getExportPopupTarget()).toBe(explicitTarget);
    adapter.closeCharacterExportPopup({ restoreFocus: false });
    expect(visible.focus).not.toHaveBeenCalled();
    adapter.toggleCharacterExportPopup();
    expect(adapter.getExportPopupTarget()).toEqual({ avatar: 'second.png', presaved: false });
});
