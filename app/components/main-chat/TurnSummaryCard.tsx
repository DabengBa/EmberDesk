import type { CSSProperties, KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import type { MainChatTurnSummaryRecord } from '../../stores/chat-store';
import { translate, useTranslated } from '../../lib/i18n/index.ts';
import { turnSummaryCardStyles as styles } from './turn-summary-card.styles';

function mergeSx(
    legacyClass: string,
    ...styleList: ReadonlyArray<StyleXStyles | false | null | undefined>
): { className: string; style?: CSSProperties } {
    const sx = stylex.props(...styleList);
    return {
        className: sx.className ? `${legacyClass} ${sx.className}` : legacyClass,
        style: sx.style as CSSProperties | undefined,
    };
}

// Native buttons dispatch their own click for Enter/Space; keep those keydowns
// from reaching the document-level interactable shim (public/scripts/keyboard.js).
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
    return (
        <div
            {...mergeSx(`turn-summary-row${expanded ? ' turn-summary-row-expanded' : ''}`, styles.row)}
            data-turn-summary={summary.turnKey}
            data-collapsed-message-id={collapsedMessageId}
            data-turn-card={turnCard?.turnId}
            data-turn-card-position={turnCard?.position}
            data-main-chat-message-row-owner="react"
        >
            <button
                type="button"
                {...mergeSx('turn-summary-pill', styles.pill, expanded && styles.pillExpanded)}
                onClick={toggle}
                onKeyDown={stopActivationKeyPropagation}
                aria-expanded={expanded}
                title={expanded
                    ? translate('Click to collapse the original text of this turn')
                    : `${summary.text}\n\n${translate('(click to expand ${0} original messages)').replace('${0}', String(summary.coveredMessageIds.length))}`}
            >
                <span {...mergeSx('turn-summary-tag', styles.tag)}>{translate('Turn ${0}').replace('${0}', String(summary.turnIndex + 1))}</span>
                {summary.manual ? <span {...mergeSx('turn-summary-badge', styles.badge)}>{translate('Handwritten')}</span> : null}
                {summary.stale ? <span {...mergeSx('turn-summary-badge turn-summary-badge-stale', styles.badge, styles.badgeStale)}>{translate('Changed')}</span> : null}
                <span {...mergeSx('turn-summary-text', styles.text, expanded && styles.textExpanded)}>{summary.text || translate('Summarizing…')}</span>
                <span {...mergeSx('turn-summary-action', styles.action)}>
                    {expanded ? translate('Collapse') : translate('${0} msgs').replace('${0}', String(summary.coveredMessageIds.length))}
                    <i className={`fa-solid ${expanded ? 'fa-chevron-up' : 'fa-chevron-down'}`} aria-hidden="true" />
                </span>
            </button>
        </div>
    );
}
