import { Stack } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { controlStyles } from '@/styles/controls.styles';
import { AppIcon } from '@/components/icons/AppIcon';



/**
 * Decorative checked-box indicator for contexts where a native checkbox
 * input cannot sit inside the interactive row (e.g. the row itself is the
 * click target). Purely visual — accessibility is owned by the row.
 */
export function FieldCheck({
    checked,
    sx,
}: {
    checked: boolean;
    sx?: StyleXStyles;
}) {
    return (
        <Stack as="span" direction="horizontal" {...stylex.props(controlStyles.check, checked ? controlStyles.checkOn : null, sx ?? null)} aria-hidden="true">
            <AppIcon name="check" />
        </Stack>
    );
}
