import { Button, Stack, Text } from '@astryxdesign/core';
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
        <Stack xstyle={styles.toolbar}>
            <strong>{record.id}</strong>
            <Text xstyle={styles.toolbarSpacer}>{''}</Text>
            <Button label={translate('Copy JSON')} size="sm" data-wire-log-copy="record" xstyle={styles.button} onClick={() => onCopy('record')} />
            <Button label={translate('Download JSON')} size="sm" data-wire-log-download="record" xstyle={styles.button} onClick={() => downloadJson(record, record.id)} />
            <Button label={translate('Copy messages')} size="sm" data-wire-log-copy="messages" xstyle={styles.button} onClick={() => onCopy('messages')} />
            {replyText !== null ? <Button label={translate('Copy response text')} size="sm" data-wire-log-copy="reply" xstyle={styles.button} onClick={() => onCopy('reply')} /> : null}
            {onDelete ? <Button label={isDeleting ? translate('Deleting…') : translate('Delete')} size="sm" data-wire-log-delete={record.id} xstyle={styles.button} isDisabled={isDeleting} onClick={() => onDelete(record.id)} /> : null}
        </Stack>
    );
}
