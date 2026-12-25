import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@astryxdesign/core';
import { useTranslated } from '../../lib/i18n/index.ts';
import * as stylex from '@stylexjs/stylex';
import { m3ChatStyles } from '../../styles/m3-chat.styles';
import { AppIcon } from '@/components/icons/AppIcon';

export function MainChatReplyViewport({
    questionId, replyId, questionUid, replyUid, finished,
}: {
    questionId: string;
    replyId: string | null;
    questionUid: string | undefined;
    replyUid: string | undefined;
    finished: boolean;
}) {
    const following = useRef(true);
    const seenReply = useRef(false);
    const jump = useRef<() => void>(undefined);
    const userScrollIntentUntil = useRef(0);
    const activeUserPointer = useRef(false);
    const [showJump, setShowJump] = useState(false);
    const jumpLabel = useTranslated('View new reply');

    useLayoutEffect(() => {
        const chat = document.getElementById('chat');
        const rowFor = (id: string) => chat?.querySelector<HTMLElement>(`:scope > .mes[mesid="${CSS.escape(id)}"]`);
        const question = rowFor(questionId);
        const reply = replyId === null ? null : rowFor(replyId);
        if (!chat || !question) return;
        const setFollowing = (active: boolean) => {
            following.current = active;
            chat.toggleAttribute('data-reply-viewport-following', active);
            chat.style.overflowAnchor = active ? 'none' : '';
        };
        setFollowing(following.current);
        const viewportTop = () => chat.getBoundingClientRect().top + chat.clientTop;
        const questionOffset = () => question.getBoundingClientRect().top - viewportTop() + chat.scrollTop;
        const maxScrollTop = () => Math.max(0, chat.scrollHeight - chat.clientHeight);
        const readPosition = () => ({
            top: chat.scrollTop,
            max: maxScrollTop(),
            scrollHeight: chat.scrollHeight,
            clientHeight: chat.clientHeight,
            question: questionOffset(),
        });
        let expected = readPosition();
        const hasUserScrollIntent = () => activeUserPointer.current || performance.now() <= userScrollIntentUntil.current;
        const hasLayoutShifted = () => Math.abs(chat.scrollHeight - expected.scrollHeight) > 2
            || Math.abs(chat.clientHeight - expected.clientHeight) > 2
            || Math.abs(questionOffset() - expected.question) > 2;

        function stopFollowing() {
            setFollowing(false);
        }

        function updateJump() {
            if (!chat || !reply || !finished || seenReply.current) {
                setShowJump(false);
                return;
            }
            const start = reply.getBoundingClientRect().top - viewportTop();
            if (start >= -2 && start < chat.clientHeight - 24) seenReply.current = true;
            setShowJump(!following.current && !seenReply.current);
        }

        function reveal() {
            if (!chat || !question || !following.current) return;
            const end = (reply ?? question).getBoundingClientRect();
            const start = question.getBoundingClientRect().top;
            const top = viewportTop();
            const bottom = top + chat.clientHeight;
            const paddingBottom = parseFloat(getComputedStyle(chat).paddingBottom) || 0;
            if (end.bottom - start > chat.clientHeight) {
                // The reply can continue below the fold. Put its opening in view.
                chat.scrollTop += end.top - top - 8;
            } else if (end.bottom + paddingBottom > bottom) {
                chat.scrollTop += Math.min(end.bottom + paddingBottom - bottom, start - top);
            } else if (start < top) {
                chat.scrollTop += start - top;
            }
            expected = readPosition();
        }

        function refresh() {
            reveal();
            updateJump();
        }

        function handleLayoutChange() {
            if (!chat) return;
            if (!following.current) {
                updateJump();
                return;
            }
            if (hasUserScrollIntent() && Math.abs(chat.scrollTop - Math.min(expected.top, maxScrollTop())) > 2) {
                stopFollowing();
                updateJump();
                return;
            }
            refresh();
        }

        function onScroll() {
            if (!chat) return;
            // Content above or inside the new turn can shrink and clamp scrollTop
            // before growing back asynchronously. Only yield to real user scroll
            // intent or an explicit non-layout scroll jump.
            const clamped = Math.min(expected.top, maxScrollTop());
            const actualTop = chat.scrollTop;
            if (following.current && Math.abs(actualTop - clamped) > 2) {
                if (!hasUserScrollIntent() && actualTop < clamped && hasLayoutShifted()) {
                    refresh();
                    return;
                }
                stopFollowing();
            }
            updateJump();
        }

        const onWheel = (event: WheelEvent) => {
            if (Math.abs(event.deltaY) > 0) {
                userScrollIntentUntil.current = performance.now() + 450;
            }
        };
        const onTouch = () => {
            activeUserPointer.current = true;
            userScrollIntentUntil.current = performance.now() + 450;
        };
        const onPointerDown = (event: PointerEvent) => {
            if (event.target === chat || event.pointerType === 'touch') {
                activeUserPointer.current = true;
                userScrollIntentUntil.current = performance.now() + 450;
            }
        };
        const onPointerEnd = () => {
            activeUserPointer.current = false;
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (
                !event.defaultPrevented
                && ['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)
                && !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))
            ) {
                userScrollIntentUntil.current = performance.now() + 450;
            }
        };

        jump.current = () => {
            if (!reply) return;
            activeUserPointer.current = false;
            userScrollIntentUntil.current = 0;
            setFollowing(true);
            seenReply.current = true;
            // Explicit jumps go to the reply opening, including for short turns.
            chat.scrollTop += reply.getBoundingClientRect().top - viewportTop() - 8;
            expected = readPosition();
            if (!reply.hasAttribute('tabindex')) reply.tabIndex = -1;
            reply.focus({ preventScroll: true });
            setShowJump(false);
        };
        const resizeObserver = new ResizeObserver(handleLayoutChange);
        resizeObserver.observe(chat);
        // Earlier rows can move this turn without resizing it or the viewport.
        for (let row = question.previousElementSibling; row; row = row.previousElementSibling) {
            resizeObserver.observe(row);
        }
        resizeObserver.observe(question);
        if (reply) resizeObserver.observe(reply);
        const mutationObserver = new MutationObserver(records => {
            for (const record of records) {
                if (record.type === 'childList' && record.target === chat) {
                    for (const node of record.addedNodes) {
                        if (node instanceof HTMLElement) resizeObserver.observe(node);
                    }
                }
            }
            handleLayoutChange();
        });
        mutationObserver.observe(chat, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'open', 'hidden'],
        });
        chat.addEventListener('wheel', onWheel, { passive: true });
        chat.addEventListener('touchstart', onTouch, { passive: true });
        chat.addEventListener('touchmove', onTouch, { passive: true });
        chat.addEventListener('pointerdown', onPointerDown, { passive: true });
        chat.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('pointerup', onPointerEnd, { passive: true });
        window.addEventListener('pointercancel', onPointerEnd, { passive: true });
        window.addEventListener('touchend', onPointerEnd, { passive: true });
        window.addEventListener('touchcancel', onPointerEnd, { passive: true });
        window.addEventListener('keydown', onKeyDown, { passive: true });
        refresh();

        return () => {
            jump.current = undefined;
            resizeObserver.disconnect();
            mutationObserver.disconnect();
            chat.removeEventListener('wheel', onWheel);
            chat.removeEventListener('touchstart', onTouch);
            chat.removeEventListener('touchmove', onTouch);
            chat.removeEventListener('pointerdown', onPointerDown);
            chat.removeEventListener('scroll', onScroll);
            window.removeEventListener('pointerup', onPointerEnd);
            window.removeEventListener('pointercancel', onPointerEnd);
            window.removeEventListener('touchend', onPointerEnd);
            window.removeEventListener('touchcancel', onPointerEnd);
            window.removeEventListener('keydown', onKeyDown);
            chat.removeAttribute('data-reply-viewport-following');
            chat.style.overflowAnchor = '';
        };
    }, [questionId, replyId, questionUid, replyUid, finished]);

    const actions = showJump ? document.getElementById('chat_reply_actions') : null;
    return actions && createPortal(
        <Button
            type="button"
            id="chat_show_new_reply"
            variant="ghost"
            label={jumpLabel}
            icon={<AppIcon name="arrow-down" />}
            className={`menu_button ${stylex.props(m3ChatStyles.showNewReply).className ?? ''}`}
            onClick={() => jump.current?.()}
        />,
        actions,
    );
}
