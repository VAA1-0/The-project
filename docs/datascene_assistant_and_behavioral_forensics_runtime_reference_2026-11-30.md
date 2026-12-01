# Datascene assistant and Behavioral Forensics runtime reference

## Scope and authority boundaries

The assistant is a governed interface over existing analysis records. Provider output is normalized into answers or candidates; it is not evidence authority and cannot silently update the Master Schema. Evidence resolution is bounded by analysis, revision, source range, record reference, and disclosure authorization.

The Behavioral Forensic Profile is a source-timed measurement projection. Mature confirmations and measured candidates coexist, but their maturity and authority remain explicit. The separately supplied Behavioral Narratives concept/schema is not part of this operational package.

## Provider configuration

The local provider requires no network credential. External adapters read secrets only from process environment variables:

| Variable | Purpose |
| --- | --- |
| `DATASCENE_EXTERNAL_API_BASE_URL` | OpenAI-compatible API base URL; non-local destinations require HTTPS. |
| `DATASCENE_EXTERNAL_API_KEY` | Bearer credential. |
| `DATASCENE_EXTERNAL_API_MODEL` | Selected model identifier. |
| `DATASCENE_MCP_HTTP_URL` | HTTP MCP endpoint. |
| `DATASCENE_MCP_AUTH_TOKEN` | Optional MCP bearer token. |
| `DATASCENE_MCP_TOOL_NAME` | Governed MCP tool to call. |
| `DATASCENE_ASSISTANT_TIMEOUT_SECONDS` | Timeout, clamped to 1–60 seconds; default 30. |
| `DATASCENE_EXTERNAL_INPUT_EUR_PER_MILLION` | Input-token cost estimate. |
| `DATASCENE_EXTERNAL_OUTPUT_EUR_PER_MILLION` | Output-token cost estimate. |

External API capability discovery calls `/models`; MCP discovery calls `tools/list`. Execution uses bounded evidence (at most 20 items, 4,000 characters each). Invalid endpoints, missing configuration, timeouts, non-JSON responses, unsupported response shapes, and empty responses fail closed.

## Governed API surface

### Assistant, settings, and records

- `GET /api/ai-tools/providers`
- `GET /api/ai-tools/providers/{provider_id}/capabilities`
- `GET /api/ai-tools/settings-manifest`
- `GET|PUT /api/ai-tools/settings/{analysis_id}`
- `POST /api/ai-tools/chat/respond`
- `GET /api/ai-tools/chat/record/{analysis_id}`
- `GET /api/ai-tools/traffic/record/{analysis_id}`

### Proposal and execution lifecycle

- `POST /api/ai-tools/assistant-suggestion`
- `POST /api/ai-tools/assistance-plan`
- `POST /api/ai-tools/assistance-grant`
- `POST /api/ai-tools/assistance-run/prepare`
- `POST /api/ai-tools/assistance-run/execute`
- `GET /api/ai-tools/assistance-run/results/{analysis_id}`
- `POST /api/ai-tools/workflow-results/{analysis_id}/{result_id}/decision`

### Cohorts, projections, and consent

- `GET /api/ai-tools/review-cohorts/{analysis_id}`
- `POST /api/ai-tools/review-cohorts/{analysis_id}/cluster`
- `POST /api/ai-tools/review-cohorts/{analysis_id}/{cohort_id}/decision`
- `GET /api/ai-tools/learning-projections/{analysis_id}`
- `GET /api/ai-tools/projections/{analysis_id}`
- `POST /api/ai-tools/projections/{analysis_id}/prepare`
- `POST /api/ai-tools/projections/{analysis_id}/{projection_id}/decision`
- `GET|PUT /api/ai-tools/communication-consent/{analysis_id}`
- `DELETE /api/ai-tools/user-communications/{analysis_id}`

### Forensic lenses

- `GET /api/forensic-board/{analysis_id}`
- `GET /api/forensic-board/{analysis_id}/master-schema-candidates`
- `GET /api/forensic-board/{analysis_id}/lenses/behavioral`
- `GET /api/forensic-board/{analysis_id}/lenses/communication`
- `GET /api/forensic-board/{analysis_id}/lenses/media`
- `POST /api/forensic-board/{analysis_id}/evidence`
- `POST /api/forensic-board/{analysis_id}/claims`
- `POST /api/forensic-board/{analysis_id}/claims/{claim_id}/decisions`

Runtime readiness is available at `GET /api/release/runtime-dependencies`.

## Behavioral profile contract

The persisted profile uses schema `datascene.behavioral_forensic_profile.v1`. Each timeline record includes an ID, family, label, source interval, authority, maturity, and traceback references. Depending on the detector it may also include subject, bounding box, pose keypoints, direction, sight origin/cone/target, confidence, qualification, and `spatially_renderable`.

`spatially_renderable: false` prevents a misleading video overlay while retaining the temporal record. Timeline ordering places `mature_confirmed` before `confirmed`, then `candidate_only`, with source time used inside each tier.

The profile deliberately permits partial availability. `unsupported_or_not_measured` must not be converted into a negative observation.

## Persistence and migration

Assistant settings, chat records, traffic receipts, consent, candidates, cohort decisions, projections, and forensic profiles are analysis-linked where retention permits. Reload migrations are additive: missing fields receive safe defaults, while consent, confirmation, authority, and evidence are never fabricated.

Traffic records contain metadata and digests, not reusable raw model traffic. Provider credentials are never persisted. Deletion retains only content-free audit tombstones where configured governance requires them.

## Runtime and verification

Use [the macOS startup runbook](./vaa1_macos_startup_runbook_2026-05-03.md). Supported runtimes are real named environments (`vaa1_core`, `vaa1_face`, and `vaa1_whisperx` where applicable); a project `.venv` is unsupported.

Minimum deployment verification:

1. Confirm frontend/backend health and `GET /api/release/runtime-dependencies`.
2. Load an existing analysis and verify mature records before new candidates.
3. Open a mature Narrative Agent record, source time, and traceback.
4. Toggle Pose, Movement, Sight, and Lips; confirm only spatially supported overlays render.
5. Run a local assistant turn with a bounded attachment and inspect its chat record.
6. For a network provider, confirm disclosure authorization and a matching traffic correlation ID.
7. Execute a bounded proposal and verify no Master Schema write occurs before confirmation.
8. Reload and verify records, decisions, and clock coordinates survive.

After implementation changes, run the backend assistant/provider/evidence/workflow/forensic tests, frontend governance/runtime tests, and TypeScript checks in the complete packaged runtime. A reduced environment is not evidence that cross-workstation reload or face-analysis execution works.

Use the [manual acceptance checklist](./datascene_assistant_and_behavioral_forensics_manual_acceptance_2026-11-30.md) to record the UI, governance, reload, and cross-workstation checks that automated tests cannot establish.
