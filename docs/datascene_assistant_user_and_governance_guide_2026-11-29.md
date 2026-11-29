# Datascene assistant: user and governance guide

## Everyday use

The assistant is available beside the global clock. Choose an available model,
attach the exact source, selection, node, edge, or panel record needed, and ask
the question. Attachments retain their analysis, source revision, time range,
panel, evidence authority, claim, and traceback coordinates.

The assistant does not browse an analysis freely. It resolves only explicitly
attached, authorized records and reports missing support instead of silently
widening scope. Answers and suggested actions are proposals. They cannot change
the Master Schema until an analyst reviews and confirms the corresponding card.

## Settings

Settings contain provider choice, disclosure policy, retention, learning
consent, cost limits, and audit options. `Confirmed decisions only` is the safe
learning default. External API and MCP providers remain unavailable until an
administrator supplies credentials and approved destinations through the
runtime environment; secrets never appear in the interface or analysis record.

## Review and learning

Review cards support opening source and traceback, editing, rejecting,
confirming, and cohort review. A confirmed proposal may become a canonical
Master Schema decision through that explicit action. Only confirmed canonical
decisions may feed approved detector, multimodal interaction, reporting,
workflow, material-selection, collection, or consented user-needs projections.
Raw prompts, provider traffic, rejected candidates, unsupported deductions,
and model responses are never learning material.

## Records, withdrawal, and deletion

Retained chats remain inspectable with their analysis. Traffic receipts retain
digests, correlation, provider, destination, timing, state, disclosed record
references, usage, and cost—but not raw transport payloads. Session retention
does not write chat text into the analysis record. Withdrawing user-needs
consent or requesting governed deletion removes retained communication text and
redacts prompts while leaving content-free digest tombstones for audit.

## Failure behaviour

Unconfigured providers, invalid destinations, transport failures, timeouts,
invalid JSON, missing evidence, scope mismatches, cost-limit breaches, and
cancellation fail closed. Provider error details and credentials are not
exposed. Reloading an analysis migrates older assistant records additively and
never fabricates consent, authority, evidence, or canonical decisions.

## Administrator checks

Before enabling a network provider, verify its approved HTTPS destination,
model or MCP tool, credential source, timeout, disclosure mode, and cost limits.
Run the assistant bridge, provider, evidence resolver, workflow, projection,
learning, frontend governance, and TypeScript suites after deployment changes.
The complete API lifecycle test must run in the packaged Datascene runtime,
including its configured face-analysis dependencies; a reduced core environment
is not evidence that the packaged API can reload a workstation analysis.

Runtime readiness is inspectable at `/api/release/runtime-dependencies`.
Pydantic 2.x is a core validation dependency and an incompatible version stops
startup with an actionable message. DeepFace runs through the exact
`vaa1_face` Python executable bound by the canonical launcher. Expression
analysis crosses a bounded JSON subprocess boundary; it no longer depends on
an accidental DeepFace installation inside `vaa1_core`.
