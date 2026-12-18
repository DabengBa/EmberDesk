import React from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { RegexSettingsPanel } from '../app/components/regex/RegexSettingsPanel';

function createInitialGroups() {
    return [
        { type: 0, key: 'global', available: true, rules: [{ id: 'same', scriptName: 'Global one', disabled: false }, { id: 'two', scriptName: 'Global two', disabled: false }] },
        { type: 2, key: 'preset:a', available: true, rules: [{ id: 'same', scriptName: 'Preset one', disabled: false }] },
        { type: 1, key: 'character:a', available: true, rules: [] },
    ];
}

describe('RegexSettingsPanel rule list (Vitest Browser Mode)', () => {
    let container;
    let root;
    let fixture;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        let snapshot = { groups: createInitialGroups() };
        const listeners = new Set();
        fixture = {
            actions: [],
            next: 'saved',
            errorProps: undefined,
            resolve: null,
            get groups() {
                return snapshot.groups;
            },
            publish(groups) {
                snapshot = { groups };
                listeners.forEach(fn => fn());
            },
        };
        const bridge = {
            getSnapshot: () => snapshot,
            subscribe: fn => {
                listeners.add(fn);
                return () => listeners.delete(fn);
            },
            execute: action => {
                fixture.actions.push(action);
                if (fixture.next === 'pending') {
                    return new Promise((resolve, reject) => {
                        fixture.resolve = { resolve, reject };
                    });
                }
                if (fixture.next === 'reject') {
                    const error = new Error('fixture failure');
                    if (fixture.errorProps) {
                        Object.assign(error, fixture.errorProps);
                    }
                    return Promise.reject(error);
                }
                return Promise.resolve(fixture.next);
            },
        };
        root = createRoot(container);
        root.render(<RegexSettingsPanel bridge={bridge} />);
    });

    afterEach(() => {
        root?.unmount();
        container?.remove();
    });

    it('the compact toolbar and scope actions are inline and keyboard reachable', async () => {
        const tab = page.getByRole('tab', { name: 'Regex', exact: true });
        const bulk = page.getByRole('button', { name: 'Bulk Edit' });
        await expect.element(bulk).toHaveAttribute('aria-pressed', 'false');
        const tabRect = tab.element().getBoundingClientRect();
        const bulkRect = bulk.element().getBoundingClientRect();
        expect(Math.abs(tabRect.y - bulkRect.y)).toBeLessThan(6);

        for (const [block, editor] of [['global', 'regex'], ['preset', 'preset'], ['scoped', 'scoped']]) {
            const groupEl = container.querySelector(`#${block}_scripts_block`);
            expect(groupEl).not.toBeNull();
            const group = page.elementLocator(groupEl);
            const createEl = groupEl.querySelector(`#open_${editor}_editor`);
            expect(createEl).not.toBeNull();
            const toggle = group.getByRole('switch');
            await expect.element(page.elementLocator(createEl)).toBeVisible();
            await expect.element(toggle).toBeVisible();
            expect(toggle.element().getBoundingClientRect().x).toBeGreaterThan(createEl.getBoundingClientRect().x);
        }

        bulk.element().focus();
        await userEvent.keyboard(' ');
        await expect.element(bulk).toHaveAttribute('aria-pressed', 'true');
        await expect.element(page.getByRole('checkbox', { name: 'Select Global one' })).toBeVisible();
    });

    it('StyleX styles rule rows and their action menu', async () => {
        await expect.poll(() => container.querySelector('.regex-react-row')).not.toBeNull();
        const row = container.querySelector('.regex-react-row');
        expect(getComputedStyle(row).display).toBe('flex');
        expect(getComputedStyle(row.querySelector('.regex-react-actions')).display).toBe('flex');
        await page.getByRole('button', { name: 'More options for Global one' }).click();
        expect(getComputedStyle(row.querySelector('.regex-react-menu-items')).position).toBe('absolute');
    });

    it('scoped selection, pending rejection and reorder use bridge commands', async () => {
        await expect.element(page.getByText('Global one')).toBeVisible();
        await page.elementLocator(container.querySelector('#regex_bulk_edit')).click();
        await page.getByRole('checkbox', { name: 'Select Global one' }).click();
        await page.getByRole('checkbox', { name: 'Select Preset one' }).click();
        await page.getByRole('button', { name: 'Disable', exact: true }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'enable',
            enabled: false,
            refs: [{ groupKey: 'global', id: 'same' }, { groupKey: 'preset:a', id: 'same' }],
        });

        fixture.next = 'pending';
        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'enable',
            enabled: false,
            authorize: true,
            refs: [{ groupKey: 'global', id: 'same' }],
        });
        await expect.element(page.getByRole('button', { name: 'Edit Global one' })).toBeDisabled();
        fixture.resolve.reject(new Error('network'));
        await expect.element(page.getByText(/Not saved/)).toBeVisible();

        fixture.next = 'saved';
        await page.getByRole('button', { name: 'Move Global two up' }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'reorder',
            groupKey: 'global',
            ids: ['two', 'same'],
        });
    });

    it('a save-only success does not clear an unresolved authorization failure', async () => {
        fixture.next = 'reject';
        fixture.errorProps = { stage: 'authorize', groupKey: 'global' };
        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => container.querySelector('.regex-list-status-failure')?.textContent ?? '').toContain('Global Scripts (global)');
        expect(container.querySelector('.regex-list-status-failure')?.textContent).toContain('Authorization not saved');

        fixture.next = 'saved';
        fixture.errorProps = undefined;
        await page.getByRole('button', { name: 'Move Global two up' }).click();
        await expect.poll(() => container.querySelector('.regex-list-status-saved')?.textContent ?? '').toContain('Global Scripts (global)');
        expect(container.querySelector('.regex-list-status-failure')?.textContent).toContain('Authorization not saved');

        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => container.querySelectorAll('.regex-list-status-failure').length).toBe(0);
        expect(container.querySelector('.regex-list-status-saved')?.textContent).toContain('Global Scripts (global)');
    });

    it('row actions, menu focus, target availability and pointer reorder', async () => {
        await expect.poll(() => container.querySelector('#saved_regex_scripts .regex-react-row')).not.toBeNull();
        const rowEl = container.querySelector('#saved_regex_scripts .regex-react-row');
        const row = page.elementLocator(rowEl);
        const more = page.getByRole('button', { name: 'More options for Global one' });
        const regionEl = rowEl.querySelector('.regex-react-menu-items');
        const region = page.elementLocator(regionEl);

        await expect.element(region).toHaveAttribute('hidden', '');
        const regionId = regionEl.getAttribute('id');
        expect(regionId).toBeTruthy();
        await expect.element(more).toHaveAttribute('aria-controls', regionId);
        expect(regionEl.hidden).toBe(true);

        await more.click();
        await expect.element(more).toHaveAttribute('aria-expanded', 'true');
        await expect.poll(() => regionEl.hidden).toBe(false);
        await expect.element(page.getByRole('button', { name: 'Move to preset scripts' })).toBeVisible();
        for (const actionBtn of regionEl.querySelectorAll('button')) {
            expect(getComputedStyle(actionBtn).backgroundColor).toBe('rgba(0, 0, 0, 0)');
        }

        await userEvent.keyboard('{Escape}');
        await expect.element(more).toHaveFocus();
        await expect.element(more).toHaveAttribute('aria-expanded', 'false');
        expect(regionEl.hidden).toBe(true);

        await more.click();
        await page.getByRole('button', { name: 'Move to preset scripts' }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'move',
            refs: [{ groupKey: 'global', id: 'same' }],
            toType: 2,
        });

        await page.getByRole('button', { name: 'Edit Global one' }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'edit',
            refs: [{ groupKey: 'global', id: 'same' }],
        });

        await more.click();
        await page.getByRole('button', { name: 'Export', exact: true }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'export',
            refs: [{ groupKey: 'global', id: 'same' }],
        });

        await page.getByRole('button', { name: 'Delete Global one' }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'delete',
            refs: [{ groupKey: 'global', id: 'same' }],
        });

        fixture.publish(fixture.groups.map(group => (group.type === 1 ? { ...group, available: false } : group)));
        await more.click();
        await expect.element(page.getByRole('button', { name: 'Move to character scripts' })).toBeDisabled();

        await page.elementLocator(container.querySelector('#global_scripts_block strong')).click();
        await expect.element(more).toHaveAttribute('aria-expanded', 'false');

        const dragHandle = page.elementLocator(rowEl.querySelector('.regex-react-drag'));
        const secondRow = page.elementLocator(container.querySelectorAll('#saved_regex_scripts .regex-react-row')[1]);
        await dragHandle.dropTo(secondRow);
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'reorder',
            groupKey: 'global',
            ids: ['two', 'same'],
        });
    });

    it('selection pruning, bulk actions and failures remain target-specific', async () => {
        await expect.element(page.getByText('Global one')).toBeVisible();
        await page.elementLocator(container.querySelector('#regex_bulk_edit')).click();
        await page.getByRole('button', { name: 'Toggle Select All' }).click();
        await page.getByRole('button', { name: 'Export', exact: true }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'export',
            refs: [
                { groupKey: 'global', id: 'same' },
                { groupKey: 'global', id: 'two' },
                { groupKey: 'preset:a', id: 'same' },
            ],
        });

        fixture.publish(fixture.groups.map(group => (group.type === 2 ? { ...group, key: 'preset:b' } : group)));
        await page.getByRole('button', { name: 'Delete', exact: true }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'delete',
            refs: [{ groupKey: 'global', id: 'same' }, { groupKey: 'global', id: 'two' }],
        });

        await page.getByRole('button', { name: 'Move to character scripts', exact: true }).click();
        await expect.poll(() => fixture.actions.at(-1)).toEqual({
            kind: 'move',
            refs: [{ groupKey: 'global', id: 'same' }, { groupKey: 'global', id: 'two' }],
            toType: 1,
        });

        fixture.next = 'reject';
        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => container.querySelector('.regex-list-status')?.textContent ?? '').toContain('Not saved: Global Scripts (global)');

        fixture.next = 'saved';
        await page.getByRole('button', { name: 'Disable Preset one' }).click();
        await expect.poll(() => container.querySelector('.regex-list-status')?.textContent ?? '').toContain('Saved: Preset Scripts (preset:b)');
        expect(container.querySelector('.regex-list-status')?.textContent).toContain('Not saved: Global Scripts (global)');

        fixture.next = 'unchanged';
        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => !(container.querySelector('.regex-list-status')?.textContent ?? '').includes('Saved:')).toBe(true);
        expect(container.querySelector('.regex-list-status')?.textContent).toContain('Not saved: Global Scripts (global)');

        fixture.next = 'saved';
        await page.getByRole('button', { name: 'Disable Global one' }).click();
        await expect.poll(() => container.querySelector('.regex-list-status')?.textContent ?? '').toContain('Saved: Global Scripts (global)');
        expect(container.querySelector('.regex-list-status')?.textContent).not.toContain('Not saved');
    });
});
