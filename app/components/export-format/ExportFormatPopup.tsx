import * as stylex from '@stylexjs/stylex';
import { ContractButton } from '../contract/ContractButton';

import { workspaceShellStyles } from '@/styles/workspace-panels.styles';

/**
 * Character export format popup (React-owned inside #export_format_popup).
 * The shell remains the Popper target; React buttons invoke the export command
 * directly and retain their stable classes and format attributes.
 */
export function ExportFormatPopup({ onExport }: { onExport?: (format: string) => void } = {}) {
    const itemClassName = `export_format list-group-item ${stylex.props(workspaceShellStyles.listGroupItem).className}`;
    return (
        <>
            <ContractButton className={itemClassName} data-format="png" label="PNG" width="100%" onClick={onExport ? event => { event.stopPropagation(); onExport('png'); } : undefined} />
            <ContractButton className={itemClassName} data-format="json" label="JSON" width="100%" onClick={onExport ? event => { event.stopPropagation(); onExport('json'); } : undefined} />
        </>
    );
}
