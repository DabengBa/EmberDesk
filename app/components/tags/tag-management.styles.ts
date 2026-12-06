import * as stylex from '@stylexjs/stylex';

export const styles = stylex.create({
    header: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' },
    actions: { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '5px' },
    sortRow: { display: 'flex', alignItems: 'baseline', gap: '5px' },
    sortSelect: { flex: 1, minWidth: 0 },
});
