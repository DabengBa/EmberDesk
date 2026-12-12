import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('native World Info toolbar and menu keep their presentation through the deferred panel hook', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await testSetup.awaitST({ page });
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '世界书' });
    await expect(panelButton).toHaveCount(1, { timeout: 15_000 });
    const openedInitially = await panelButton.getAttribute('aria-pressed');
    if (openedInitially !== 'true') await panelButton.click({ timeout: 10_000 });
    await expect(page.locator('#WorldInfo.openDrawer')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-world-info-react-workflow="workbench"]')).toBeVisible({ timeout: 15_000 });
    // React activation hides the legacy shell; reveal it only to exercise the
    // native menu behavior, without changing its DOM or presentation classes.
    await page.evaluate(() => {
        const holder = document.querySelector('#wi-holder');
        const nativeEditor = holder.querySelector('#wiEditorPanel');
        holder.classList.remove('wi-workbench-react-owned');
        delete holder.dataset.worldInfoVisibleOwner;
        delete nativeEditor.dataset.legacyWorldInfoHiddenByReact;
        nativeEditor.hidden = false;
        nativeEditor.removeAttribute('aria-hidden');
        nativeEditor.removeAttribute('inert');
    });

    const visual = await page.evaluate(() => {
        const panel = document.querySelector('[data-deferred-panel="world-info-body"]');
        const toolbar = panel?.querySelector('#world_toolbar') ?? document.querySelector('#world_toolbar');
        const dropdown = toolbar?.querySelector('#world_more_menu_dropdown');
        const item = dropdown?.querySelector('.options-menu');
        const icon = item?.querySelector('i');
        const divider = dropdown?.querySelector('.options-content-hr');
        const group = toolbar?.querySelector('.wi-toolbar-world-group');
        const filterGroup = toolbar?.querySelector('.wi-toolbar-filter-group');
        const required = {
            panel, toolbar, dropdown, item, divider, group, filterGroup,
        };
        const missing = Object.entries(required)
            .filter(([, node]) => !node)
            .map(([name]) => name);
        if (missing.length) return { missing };
        const hasAll = selector => Boolean(panel.querySelector(selector));
        const classes = node => Array.from(node.classList);
        const style = node => ({
            display: getComputedStyle(node).display,
            flexDirection: getComputedStyle(node).flexDirection,
            gap: getComputedStyle(node).gap,
        });
        return {
            template: {
                toolbar: hasAll('#world_toolbar'),
                create: hasAll('#world_create_button'),
                search: hasAll('#world_info_search'),
                sort: hasAll('#world_info_sort_order'),
                moreMenu: hasAll('#world_more_menu'),
                dropdown: hasAll('#world_more_menu_dropdown'),
                list: hasAll('#world_popup_entries_list'),
            },
            classes: {
                toolbar: classes(toolbar),
                panel: classes(panel),
                group: classes(group),
                filterGroup: classes(filterGroup),
                dropdown: classes(dropdown),
                item: classes(item),
                divider: classes(divider),
            },
            toolbar: style(toolbar),
            group: style(group),
            filterGroup: style(filterGroup),
            dropdown: {
                position: getComputedStyle(dropdown).position,
                zIndex: getComputedStyle(dropdown).zIndex,
                overflowY: getComputedStyle(dropdown).overflowY,
                borderRadius: getComputedStyle(dropdown).borderRadius,
                paddingTop: getComputedStyle(dropdown).paddingTop,
                inlineDisplay: dropdown.style.display,
            },
            item: {
                display: getComputedStyle(item).display,
                minHeight: getComputedStyle(item).minHeight,
                cursor: getComputedStyle(item).cursor,
                lineHeight: getComputedStyle(item).lineHeight,
            },
            iconColor: icon ? getComputedStyle(icon).color : null,
            dividerBorderTop: getComputedStyle(divider).borderTopStyle,
            panelSelector: panel.getAttribute('data-deferred-panel'),
        };
    });

    expect(visual.missing).toBeUndefined();
    expect(visual.panelSelector).toBe('world-info-body');
    expect(visual.template).toEqual({
        toolbar: true, create: true, search: true, sort: true,
        moreMenu: true, dropdown: true, list: true,
    });
    expect(visual.toolbar.display).toBe('flex');
    expect(visual.toolbar.flexDirection).toBe('row');
    expect(visual.group.display).toBe('flex');
    expect(visual.filterGroup.display).toBe('flex');
    expect(visual.classes.toolbar.some(name => name.startsWith('x') || name.startsWith('_'))).toBe(true);
    expect(visual.classes.panel.some(name => name.startsWith('x') || name.startsWith('_'))).toBe(true);
    expect(visual.classes.dropdown.some(name => name.startsWith('x') || name.startsWith('_'))).toBe(true);
    expect(visual.classes.item.some(name => name.startsWith('x') || name.startsWith('_'))).toBe(true);

    expect(visual.dropdown.position).toBe('absolute');
    expect(visual.dropdown.zIndex).toBe('3201');
    expect(visual.dropdown.overflowY).toBe('auto');
    expect(visual.dropdown.inlineDisplay).toBe('none');
    expect(visual.item.display).toBe('flex');
    expect(visual.item.minHeight).toBe('30px');
    expect(visual.item.cursor).toBe('pointer');
    expect(visual.dividerBorderTop).toBe('solid');

    const moreMenu = page.locator('#world_more_menu').first();
    await expect(moreMenu).toBeAttached();
    // The deferred panel is hidden/inert while React owns the visible
    // workbench, but its native controls remain the real template owner.
    await moreMenu.evaluate(element => element.click());
    const dropdown = page.locator('#world_more_menu_dropdown').first();
    await expect(dropdown).toHaveJSProperty('style.display', '');
    // React owns the visible workbench; assert the native toggle contract
    // through inline display and aria state rather than visual surface.
    await expect(dropdown).toHaveJSProperty('style.display', '');
    await expect(moreMenu).toHaveAttribute('aria-expanded', 'true');
    await moreMenu.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await expect(dropdown).toBeHidden();
    await expect(moreMenu).toHaveAttribute('aria-expanded', 'false');
});
