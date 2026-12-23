import { expect, vi, test } from 'vitest';

vi.doMock('../app/lib/tags/core.ts', () => ({ tag_map: {} }));
vi.doMock('../app/lib/utils/index.ts', () => ({ includesIgnoreCaseAndAccents: vi.fn() }));

const filters = await import('../app/lib/characters/filters.ts');

test('the domain owner exposes one live filter with the injected refresh callback', () => {
    const refresh = vi.fn();
    const filter = filters.initializeEntitiesFilter(refresh);
    expect(filters.entitiesFilter).toBe(filter);
    expect(filters.initializeEntitiesFilter(vi.fn())).toBe(filter);
    filter.setFilterData(filters.FILTER_TYPES.SEARCH, 'Alice');
    expect(filter.getFilterData(filters.FILTER_TYPES.SEARCH)).toBe('Alice');
    expect(refresh).toHaveBeenCalled();
});
