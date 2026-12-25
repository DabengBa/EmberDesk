import { Button, Stack, Text } from '@astryxdesign/core';
import type { KeyboardEvent } from 'react';
import type { MainChatTurnSummaryRecord } from '../../stores/chat-store';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { AppIcon } from '@/components/icons/AppIcon';
import { turnSummaryCardStyles as styles } from './turn-summary-card.styles';

// Native buttons dispatch their own click for Enter/Space; keep those keydowns
// from reaching the document-level interactable shim (app/lib/keyboard.ts).
const stopActivationKeyPropagation = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
        event.stopPropagation();
    }
};

/**
 * Collapsed representation of a summarized conversation turn in the main
 * chat list. The covered original messages are hidden while collapsed and
 * rendered as ordinary rows below the card when expanded — expanding never
 * mutates the canonical chat.
 */
export function TurnSummaryCard({
    collapsedMessageId,
    summary,
    expanded,
    turnCard,
    onToggle,
}: {
    collapsedMessageId?: string;
    summary: MainChatTurnSummaryRecord;
    expanded: boolean;
    turnCard?: { turnId: string; position: 'single' | 'start' | 'middle' | 'end' };
    onToggle: (turnKey: string, expanded: boolean) => void;
}) {
    useTranslated('');
    const toggle = () => onToggle(summary.turnKey, !expanded);
    const turnLabel = translate('Turn ${0}').replace('${0}', String(summary.turnIndex + 1));
    return (
        <Stack
            className={`turn-summary-row${expanded ? ' turn-summary-row-expanded' : ''}`}
            xstyle={styles.row}
            data-turn-summary={summary.turnKey}
            data-collapsed-message-id={collapsedMessageId}
            data-turn-card={turnCard?.turnId}
            data-turn-card-position={turnCard?.position}
            data-main-chat-message-row-owner="react"
        >
            <Button
                type="button"
                variant="ghost"
                size="sm"
                label={turnLabel}
                className="turn-summary-pill"
                xstyle={[styles.pill, expanded && styles.pillExpanded]}
                onClick={toggle}
                onKeyDown={stopActivationKeyPropagation}
                aria-expanded={expanded}
                tooltip={expanded
                    ? translate('Click to collapse the original text of this turn')
                    : `${summary.text}\n\n${translate('(click to expand ${0} original messages)').replace('${0}', String(summary.coveredMessageIds.length))}`}
            >
                <Text as="span" className="turn-summary-tag" xstyle={styles.tag}>{turnLabel}</Text>
                {summary.manual ? <Text as="span" className="turn-summary-badge" xstyle={styles.badge}>{translate('Handwritten')}</Text> : null}
                {summary.stale ? <Text as="span" className="turn-summary-badge turn-summary-badge-stale" xstyle={[styles.badge, styles.badgeStale]}>{translate('Changed')}</Text> : null}
                <Text as="span" className="turn-summary-text" xstyle={[styles.text, expanded && styles.textExpanded]}>{summary.text || translate('Summarizing…')}</Text>
                <Stack as="span" direction="horizontal" className="turn-summary-action" xstyle={styles.action}>
                    {expanded ? translate('Collapse') : translate('${0} msgs').replace('${0}', String(summary.coveredMessageIds.length))}
                    <AppIcon name={expanded ? 'chevron-up' : 'chevron-down'} />
                </Stack>
            </Button>
        </Stack>
    );
}
