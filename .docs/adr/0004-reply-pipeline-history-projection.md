---
description: "Keep static prompt context native and reserve the server reply-pipeline tool chain for the current model turn."
kind: adr
topic: reply-pipeline-history-projection
id: "ADR-0004"
status: active
supersedes: null
created_at: 2026-11-26
affects_symbols:
  - "app/lib/generation/pipeline/reply-pipeline-core.js#MAX_PIPELINE_STEPS"
  - "app/lib/generation/pipeline/reply-pipeline-core.js#normalizeReplyPipeline"
  - "src/server-prompt/history.ts#projectHistory"
  - "src/server-prompt.ts#assembleServerPipelineTail"
  - "src/server-generation-pipeline.ts#runServerPipeline"
---

# Reply Pipeline History Projection

## Context

Synthetic call/receipt pairs preserved authorship and summary provenance in older server prompts, but violated the upstream turn contract. A fake call can lack a user or tool-result predecessor, have an undeclared name, or fall inside Gemini's current-turn signature window without a model-issued signature.

## Decision

Server prompts keep configured roles and depth positions. Budget trimming retains or removes complete older turns or summary blocks. The first request ends with a text user anchor: a numbered input data block and separate app control. If the input has media or must precede another message (e.g. depth-zero lore or an answer being continued), the anchor references its numbered native row instead of moving or duplicating the input.

Only the live turn's accepted assistant responses and matching receipts enter the tool transcript. Follow-up and closing instructions travel in the preceding receipt, separate from result data. Transport metadata stays with the original assistant message or call; it is not synthesized or written back as chat history. A new turn sees only visible dialogue and summaries. An inspector preview cannot invent a receipt; later-round instructions are preview metadata.

## Rejected

- Prepend a user before a synthetic chain. It addresses only the first predecessor and places unsigned calls inside the new turn.
- Replay the real call from the prior turn. Its arguments and receipts are not equivalent to the visible, possibly edited reply.
- Move all injected context to one leading system message. This changes configured roles and World Info depth semantics.

## Constraint

Historical recognition is not step selection: a real prior call name may differ from the only selectable tool for the next step. `required` is equivalent to forcing the named step only with one selectable tool. Some gateways omit extensions or impose additional declaration rules; local OpenAI-compatible replay is not proof of those gateway capabilities. Do not substitute fabricated metadata for missing fields. Persist a request skeleton rather than signing data, reasoning, or prompt bodies for server pipeline diagnostics.
