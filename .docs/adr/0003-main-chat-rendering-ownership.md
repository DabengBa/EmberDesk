---
description: "Main-chat rows keep DOM identity via WeakMap UIDs (preserved across reloads) and self-managed innerHTML, supporting windowed/virtualized long-chat rendering with pre-mount FrameHeightCache and context-aware streaming isolation while preserving regex-to-HTML cards and context processing."
kind: adr
topic: main-chat-rendering-ownership
id: "ADR-0003"
status: active
supersedes: null
created_at: 2026-11-26
affects_symbols:
  - "app/client.tsx#createRoot"
  - "app/components/main-chat/MainChatMessageListWorkspacePanel.tsx#MainChatMessageListWorkspacePanel"
---

# Main Chat Rendering Ownership

## Context

Deleting a reply card once made the whole chat disappear for seconds. Instrumentation and React DOM source inspection confirmed the mechanism: React 19 diffs `dangerouslySetInnerHTML` object literals by reference, so an equivalent `{ __html }` object reassigns `innerHTML` and destroys every child node, including surviving iframes. Row identity was the array index, so deletion shifted keys and remounted later rows; full snapshot rebuilds on every UI-state change re-ran formatting, and iframe height collapse truncated scroll position while scripts reloaded.

## Decision

Render identity is split from storage addressing: a `WeakMap` maps message objects to UIDs used for React keys, frame ownership, and expanded-block state, and reloads of the same chat preserve UIDs for unchanged historical messages so mounted rows and iframes never remount needlessly; commands, `mesid`, and indices keep their existing semantics. Row HTML is owned by React with a `<StaticHtml>` ref plus `useLayoutEffect` managing `innerHTML` directly, and `React.memo` blocks unrelated rerenders.

Context-keyed projection reuse compares message reference, chat id, chat length, depth/macro/context epoch, `formatEpoch`, UI state, and external-media policy, while isolating the active streaming row into a fine-grained subscription so token deltas do not re-serialize or re-format unchanged historical rows. Full conversation context processing (macros, depth-scoped regex) and regex-to-HTML rendering remain supported.

Long-chat rendering permits virtualization or windowing (`@tanstack/react-virtual` or a windowed container) paired with a pre-mount `FrameHeightCache` (keyed by message UID and frame index), a `ResizeObserver` on `iframe.contentDocument`, and an active-tail overscan window so distant historical rows can be virtualized without scroll collapse while regex-transformed HTML cards display reliably; selectors relax `#chat > .mes[mesid]` direct-child coupling to `#chat .mes[mesid]`. `frameIdSeed` derives frame identity from the UID while `EmberDeskFrame`'s exposed `messageId` keeps index semantics for user scripts.

## Rejected

- Pure content-only hashing that ignores conversation context: the formatter is not context-free (DOMPurify needs DOM; regex/macros depend on conversation depth and state), so equal message text does not imply equal output.
- Web Worker message formatting: DOMPurify requires DOM and contextual macros/regex depend on live conversation state.
- Typed structured message blocks: user regex drives arbitrary HTML cards; strong structural typing would break editable regex-to-HTML output.
- Live iframe node pools: reinserting an iframe into the DOM necessarily reloads it by HTML specification, so pooling live nodes is not attempted.
- Adding `sandbox` as security hardening while still claiming a same-origin trust model; that would be pseudo-hardening.

## Constraint

Unchanged mounted rows MUST NOT have their DOM subtree or `innerHTML`/`srcdoc` rewritten on unrelated UI changes, chat reloads, or streaming updates. Conversation context processing (macros, depth-scoped regex) and regex-to-HTML card display MUST remain supported. Main-chat virtualization MUST preserve regex-to-HTML card display and MUST apply cached frame heights before mount to prevent scroll collapse; if any virtualization path breaks regex HTML card display, virtualization MUST be constrained or disabled for affected rows rather than dropping regex HTML support. Inline HTML remains inside the same-origin trust model with existing `EmberDeskFrame` API semantics.
