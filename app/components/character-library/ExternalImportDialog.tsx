import { Button, Heading, Stack, Text } from '@astryxdesign/core';
import * as stylex from '@stylexjs/stylex';
import { HotkeysProvider, useHotkeys } from '@tanstack/react-hotkeys';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { appHotkeys } from '../../lib/hotkeys/app-hotkeys';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { externalImportDialogStyles as styles } from './external-import-dialog.styles';

const resultLabels = {
    character: 'Character imported', lorebook: 'World book imported', skipped: 'Skipped', failed: 'Import failed',
} as const;

type ImportResult = keyof typeof resultLabels;
type ResultRow = { input: string; result: ImportResult };

type ExternalImportDialogProps = {
    importLink: (input: string) => Promise<ImportResult>;
    close: () => void;
    openFilePicker: () => void;
};

export function ExternalImportDialog(props: ExternalImportDialogProps) {
    return (
        <HotkeysProvider scope="external-import" exclusive>
            <ExternalImportDialogBody {...props} />
        </HotkeysProvider>
    );
}

function ExternalImportDialogBody({ importLink, close, openFilePicker }: ExternalImportDialogProps) {
    useTranslated('');
    const dialog = useRef<HTMLDialogElement>(null);
    const textarea = useRef<HTMLTextAreaElement>(null);
    const status = useRef<HTMLOutputElement>(null);
    const busy = useRef(false);
    const titleId = useId();
    const [phase, setPhase] = useState<'edit' | 'importing' | 'results'>('edit');
    const [input, setInput] = useState('');
    const [rows, setRows] = useState<ResultRow[]>([]);
    const retrying = rows.length > 0;
    const failures = rows.filter(row => row.result === 'failed');

    useLayoutEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => { element?.close(); };
    }, []);
    useLayoutEffect(() => {
        if (phase === 'edit') textarea.current?.focus();
        else status.current?.focus();
    }, [phase]);

    async function submit() {
        const links = input.split('\n').map(value => value.trim()).filter(Boolean);
        if (phase !== 'edit' || busy.current || !links.length) return;
        busy.current = true;
        setRows(current => current.filter(row => row.result !== 'failed'));
        setPhase('importing');
        try {
            for (const link of links) {
                let result: ImportResult = 'failed';
                try { result = await importLink(link); }
                catch (error) { console.error('External import failed:', error); }
                setRows(current => [...current, { input: link, result }]);
            }
        } finally {
            busy.current = false;
            setPhase('results');
        }
    }

    function dismiss() {
        if (busy.current) return;
        if (phase === 'edit' && retrying) setPhase('results');
        else close();
    }

    useHotkeys([
        {
            hotkey: appHotkeys['import.submit'],
            callback: () => { void submit(); },
            options: { target: dialog, enabled: phase === 'edit', ignoreInputs: false, conflictBehavior: 'allow' },
        },
        {
            hotkey: 'Meta+Enter',
            callback: () => { void submit(); },
            options: { target: dialog, enabled: phase === 'edit', ignoreInputs: false, conflictBehavior: 'allow' },
        },
    ]);

    const dialogClass = stylex.props(styles.dialog).className;
    const textareaClass = stylex.props(styles.textarea).className;

    return <dialog ref={dialog} className={dialogClass ? `external-import-dialog ${dialogClass}` : 'external-import-dialog'} aria-labelledby={titleId}
        onCancel={event => { event.preventDefault(); dismiss(); }}
        onClose={event => {
            if (busy.current) {
                if (!event.currentTarget.open) event.currentTarget.showModal();
            } else close();
        }}>
        <form onSubmit={event => { event.preventDefault(); void submit(); }}>
            <Heading level={2} id={titleId} {...stylex.props(styles.title)}>{translate('Import by link')}</Heading>
            {phase === 'edit' ? <textarea ref={textarea} className={textareaClass ? `text_pole ${textareaClass}` : 'text_pole'} rows={4}
                aria-label={translate('Link or ID')} placeholder={translate('Link or ID, one per line')}
                spellCheck={false} value={input} onChange={event => setInput(event.target.value)} /> : <>
                <output ref={status} tabIndex={-1} className={phase === 'importing' ? undefined : 'sr-only'}>
                    {phase === 'importing' ? translate('Importing…') : translate('Import complete')}
                </output>
                {rows.length > 0 && <Stack as="ul" className="external-import-results" xstyle={styles.results}>
                    {rows.map((row, index) => <Stack as="li" key={index} xstyle={styles.resultRow}>
                        <Text as="span">{row.input}</Text>
                        <strong>{translate(resultLabels[row.result])}</strong>
                    </Stack>)}
                </Stack>}
            </>}
            {phase === 'edit' ? <Stack as="footer" direction="horizontal" xstyle={styles.footer}>
                <Button label={translate('Cancel')} onClick={dismiss} />
                <Button label={translate(retrying ? 'Retry' : 'Import')} variant="primary" type="submit" isDisabled={!input.trim()} />
            </Stack> : phase === 'results' && <Stack as="footer" direction="horizontal" xstyle={styles.footer}>
                {failures.length > 0 && <>
                    <Button label={translate('Import from file')} onClick={() => { close(); openFilePicker(); }} />
                    <Button label={translate('Edit and retry')} onClick={() => {
                        setInput(failures.map(row => row.input).join('\n'));
                        setPhase('edit');
                    }} />
                </>}
                <Button label={translate('Done')} variant="primary" onClick={close} />
            </Stack>}
        </form>
    </dialog>;
}
