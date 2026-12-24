import * as stylex from '@stylexjs/stylex';
import { translate } from '../../lib/i18n/index.ts';
import { downloadJson } from './wire-log-helpers';
import { wireLogStyles as styles } from './wire-log.styles';
import type { WireLogRecord } from './types';

export interface WireLogDetailToolbarProps {
    record: WireLogRecord;
    replyText: string | null;
    isDeleting: boolean;
    onDelete?: (id: string) => void;
    onCopy: (kind: 'record' | 'messages' | 'reply') => void;
}

/** Toolbar with record-level copy, download and delete actions. */
export function WireLogDetailToolbar({ record, replyText, isDeleting, onDelete, onCopy }: WireLogDetailToolbarProps) {
    return (
        <div {...stylex.props(styles.toolbar)}>
            <strong>{record.id}</strong>
            <span {...stylex.props(styles.toolbarSpacer)} />
            <button type="button" className="menu_button" data-wire-log-copy="record" {...stylex.props(styles.button)} onClick={() => onCopy('record')}>{translate('Copy JSON')}</button>
            <button type="button" className="menu_button" data-wire-log-download="record" {...stylex.props(styles.button)} onClick={() => downloadJson(record, record.id)}>{translate('Download JSON')}</button>
            <button type="button" className="menu_button" data-wire-log-copy="messages" {...stylex.props(styles.button)} onClick={() => onCopy('messages')}>{translate('Copy messages')}</button>
            {replyText !== null ? <button type="button" className="menu_button" data-wire-log-copy="reply" {...stylex.props(styles.button)} onClick={() => onCopy('reply')}>{translate('Copy response text')}</button> : null}
            {onDelete ? <button type="button" className="menu_button" data-wire-log-delete={record.id} {...stylex.props(styles.button)} disabled={isDeleting} onClick={() => onDelete(record.id)}>{isDeleting ? translate('Deleting…') : translate('Delete')}</button> : null}
        </div>
    );
}
