import { expect, vi, test } from 'vitest';

vi.doMock('../public/scripts/power-user.js', () => ({ fuzzySearchWorldInfo: vi.fn() }));
vi.doMock('../public/scripts/tags.js', () => ({ tag_map: {} }));
vi.doMock('../public/scripts/utils.js', () => ({ includesIgnoreCaseAndAccents: vi.fn() }));

const filters = await import('../public/scripts/filters.js');

test('the domain owner exposes one live filter with the injected refresh callback', () => {
    const refresh = vi.fn();
    const filter = filters.initializeEntitiesFilter(refresh);
    expect(filters.entitiesFilter).toBe(filter);
    expect(filters.initializeEntitiesFilter(vi.fn())).toBe(filter);
    filter.setFilterData(filters.FILTER_TYPES.SEARCH, 'Alice');
    expect(filter.getFilterData(filters.FILTER_TYPES.SEARCH)).toBe('Alice');
    expect(refresh).toHaveBeenCalled();
});
