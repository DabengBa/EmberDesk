import { Button } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { translate, useTranslated } from '../../lib/i18n/index.ts';

import { workspaceShellStyles } from '@/styles/workspace-panels.styles';

/**
 * Character export format popup (React-owned inside #export_format_popup).
 * The shell remains the Popper target; React buttons invoke the export command
 * directly and retain their stable classes and format attributes.
 */
export function ExportFormatPopup({ onExport }: { onExport?: (format: string) => void } = {}) {
    useTranslated('');
    const itemClassName = `export_format list-group-item ${stylex.props(workspaceShellStyles.listGroupItem).className}`;
    return (
        <>
            <Button type="button" className={itemClassName} data-format="png" label={translate('PNG')} width="100%" onClick={onExport ? event => { event.stopPropagation(); onExport('png'); } : undefined} />
            <Button type="button" className={itemClassName} data-format="json" label={translate('JSON')} width="100%" onClick={onExport ? event => { event.stopPropagation(); onExport('json'); } : undefined} />
        </>
    );
}
