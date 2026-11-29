# Adjusted implementation prompt — Datascene 1.0 LLM API and MCP bridge schemas

Act as a senior software architect and computational social scientist working
inside the existing Datascene/VAA1 repository. Deliver an implementation-ready,
validated JSON Schema package and protocol mapping for a governed Datascene 1.0
LLM API and external MCP bridge. Extend the current architecture; do not design
a parallel evidence store, decision ledger, source clock, job authority, or
provider-specific truth system.

## 0. Inspect first and preserve the existing Datascene contracts

Before writing schemas, inventory the repository and produce a concise
compatibility matrix with the states `reuse`, `extend compatibly`, `adapter
required`, `new`, or `deferred`. Cite exact files, schema identifiers and
versions. At minimum inspect:

- `src/backend/analysis/analysis_run_record.py`
  (`vaa1.analysis_run_record.v1`);
- `src/backend/analysis/ai_agent_feature_starters.py` and
  `docs/vaa1_ai_agent_feature_starters_2026-05-09.md`;
- `docs/schemas/vaa1_annotation_master_schema_v1.schema.json`;
- `docs/schemas/vaa1.canonical_decision_ledger.v0.schema.json`;
- `docs/schemas/vaa1.projected_claim_collection.v0.schema.json`;
- `docs/schemas/vaa1.evidence_quality.v1.schema.json`;
- `docs/schemas/vaa1.datascene_entity_registry.schema.json`;
- `docs/schemas/vaa1.full_analysis_manifest.v1.schema.json`;
- `docs/schemas/vaa1.governed_report_registry.v1.schema.json`;
- the Global Clock, hermeneutic-context/project-boundary, traceback,
  correction/invalidation and Mature Data Proliferation contracts; and
- the Analysis Setup and Tools model-selection surfaces.

Treat these as authoritative integration points unless repository evidence
shows otherwise. Reuse their identifiers by `$ref` or a documented compatibility
adapter. Do not silently redefine their records under new names.

Record the present implementation boundary honestly:

- model/runtime selection, licence disclosure, provider readiness and the
  bounded analysis run receipt already exist;
- the AI feature starters can prepare a governed LLM annotation request and
  render evidence-referenced reports, but intentionally perform no hidden
  network call;
- canonical decisions, projected claims, evidence quality, Master Schema
  maturity, source navigation and manual-correction precedence already exist;
- hosted-provider execution adapters, the shared practice/plan/run command
  layer and the Datascene MCP server/bridge are new work unless inspection
  finds a current implementation; and
- Datascene must remain usable when no external LLM, API key, MCP client or
  premium service is configured.

Do not present a schema, button, provider name or prepared request envelope as
an operational API integration. Label every element `existing_operational`,
`existing_starter`, `new_schema_only`, `new_runtime_required`, or `deferred`.

## 1. Preserve the Datascene authority model

The Master Schema and canonical decision ledger remain the mature authority.
LLM and MCP outputs are observations, transformations, interpretations,
proposals or report drafts until the existing maturity rules authorize a
canonical decision. Manual analyst corrections take precedence, remain
append-only and trigger targeted invalidation/reassessment rather than erasing
raw evidence or historical runs.

Use Datascene vocabulary:

- source-bound evidence, Narrative Agents, Meaning Knowledge Graph, maturity,
  authority and traceback;
- technical tracks and diarization labels remain provenance, not Narrative
  Agent identity;
- raw detections remain detector substrate;
- repeated confirmation of an already mature fact must not create a duplicate
  semantic attribute; and
- every eligible result must preserve project, analysis, source version,
  Global Clock interval and ROI/text-span coordinates when available.

Apply the saloon-doors principle as bidirectional navigation and synchronized
governed state: a model/MCP result opens its exact source and analytical
context, while a source or panel selection can reopen the originating run,
plan, claim and review state. Do not misuse “saloon doors” as merely two API
entry points.

## 2. Define one internal command layer with two adapters

Design a transport-independent Datascene command contract shared by:

1. **In-program governed model execution.** The analyst selects an enabled
   provider/model from the existing runtime/provider registry. Do not hard-code
   GPT, Claude or Gemini as guaranteed capabilities. Represent them as optional
   adapters discovered through configuration, readiness, licence, locality,
   disclosure and credential checks. Allow additional hosted and local models.
2. **External MCP.** An authorized MCP client discovers permitted resources,
   practices and commands and may submit work within an explicit project and
   disclosure scope.

Both adapters must invoke the same internal commands, evidence selection,
practice catalog, authorization, job execution, review, correction precedence
and canonical projection rules. Preserve entry point, initiating actor,
observable client identity, requested and resolved model identity, project,
analysis, hermeneutic context, disclosure destination and correlation ids.
An MCP-started run must reopen in Datascene without conversion into a second
run format.

Map the external adapter to MCP specification revision `2026-07-28`, subject to
verification against the official specification at implementation time. Record
the pinned revision in the package manifest and every MCP trace. Keep internal
records independent of MCP transport and provider request formats. If the
selected official SDK does not yet support the pinned revision in the project’s
runtime, report that as a runtime blocker rather than inventing protocol fields.

## 3. Support guide, plan and execute without bypassing authorization

Define these user intents over the shared command layer:

- **Guide me:** report applicable existing practices, reusable evidence,
  missing/unsupported inputs, permissions, disclosure implications and likely
  outputs. This is non-writing.
- **Plan with me:** create an editable, versioned plan containing source scope,
  practice and version, parameters, dependencies, reuse/invalidation analysis,
  expected outputs, review gates and estimated time/cost when observable.
  Planning does not authorize execution.
- **Run this for me:** bind explicit analyst authorization to one immutable plan
  revision, actor, project/analysis scope and disclosure destination, then
  invoke the existing job/analysis execution boundary through an adapter.

A material plan change creates a new revision and requires new authorization.
Define progress, partial results, cancellation, retry lineage, resumability,
failure details, review-required items and idempotency. Reuse the existing
analysis run receipt through a compatible extension or linked child receipt;
do not replace `vaa1.analysis_run_record.v1`.

Define a machine-readable practice catalog for existing and future practices.
Each practice declares media and evidence types, parameters, prerequisites,
permissions, network/local execution, provider readiness, licence, side
effects, deterministic/non-deterministic status, expected artifacts, maturity
ceiling, review requirements, invalidation dependencies and implementation
state. The catalog must not advertise a starter as executable.

## 4. Extend linked provenance through the LLM/MCP workflow

Using stable typed identifiers and versioned references, make this chain
navigable in both directions:

`project + hermeneutic context -> source version -> source anchor -> governed
evidence -> context selection -> disclosed/transformed model input -> model or
MCP activity -> run artifact -> claim/proposal -> analyst decision -> effective
Master Schema/projected finding`

Model at minimum:

- frame/time intervals, BBox/ROI coordinate basis, text spans and immutable web
  snapshots using existing source-clock and evidence identifiers;
- requested context versus the payload actually disclosed, including ordering,
  excerpts, crops, summaries, hashes, protected payload references, retention,
  redaction and transformation lineage;
- requested provider/model versus provider-reported resolved model, prompt
  template version, observable parameters, response reference, timestamps and
  reported usage/cost;
- observable tool/process calls with caller, operation, protected or inline
  arguments, result refs, parent activity, sequence, status and errors;
- claim-level supporting, opposing and contextual evidence, explicit missing
  citations, evidence layer, epistemic kind, maturity ceiling and review state;
- analyst accept/correct/reject/defer decisions linked into the existing
  canonical decision and correction/invalidation regime; and
- reassessment flags when effective evidence, source versions, plans, prompts,
  practices or decisions change.

For every observability-sensitive field define
`observed_directly | provider_reported | client_reported | derived |
unavailable | withheld | inapplicable`. Record only interactions Datascene
actually receives. Exclude private chain-of-thought and other private model
reasoning from the contract.

## 5. Permissions, disclosure and lifecycle

Reuse project and hermeneutic-context boundaries. Validate permission and
current revision at evidence retrieval, context assembly, export, model
disclosure, MCP response, tool call and job start. Treat both hosted-model input
and evidence returned to an MCP client as disclosures. Record approved scope,
destination, locality, purpose and the payload actually disclosed. Credentials
remain in the existing secure configuration boundary and are referenced only by
non-secret credential handles/readiness states.

Define legal state machines for plan, authorization, run, activity, artifact,
claim and review. Cover optimistic concurrency, idempotency keys, cancellation,
partial failure, retry/parent lineage, analysis reopen, payload expiry,
redaction and deletion. Separate durable evidence/audit references from
protected prompts, clips, transcript excerpts and model responses. State what
remains reconstructable after protected payload deletion.

## 6. Deliver the schema package, adapters and evidence

Deliver:

1. A package manifest and valid JSON Schema Draft 2020-12 entry schema with
   stable Datascene `$id`, semantic package version, explicit compatibility
   versions and resolvable local `$defs`/component `$ref`s.
2. The initial compatibility matrix and a field-level mapping to existing
   Datascene schemas. Any unavoidable duplicate field requires a migration or
   compatibility explanation.
3. A concise mapping from Datascene UI actions and MCP operations to the same
   internal commands: practice discovery, guidance, plan preview/versioning,
   authorization, execution, status, cancellation, retry and result/review
   inspection. Separate MCP resources, tools and long-running task semantics.
4. Two complete schema-valid flows:
   - Inside Datascene, the analyst asks who is explicitly presented in a scene.
     Existing OCR and transcript/self-introduction evidence is selected; the
     model proposes a Narrative Agent/speaker relation; the analyst corrects
     it; the canonical decision, invalidation and associated consumers update
     without erasing the proposal or raw evidence.
   - Through MCP, an authorized client requests cinematic-framing analysis.
     Datascene discloses only approved source anchors, starts the authorized
     practice, and returns task/run references. The analyst reopens the same run
     in Datascene, seeks the linked video time/ROI, reviews the interpretation
     and accepts or revises it through the normal decision path.
5. A validation guide separating JSON Schema checks from application checks:
   reference integrity, project/revision scope, permission/disclosure,
   authorization-plan binding, legal transitions, idempotency, correction
   precedence, maturity ceiling, source navigation and invalidation. Include at
   least one rejected record/action per layer.
6. Automated validation that resolves all local `$ref`s and validates the two
   examples. Add focused application-contract tests for the invariants that
   JSON Schema cannot prove. Report exact commands, pass/fail counts and known
   untested boundaries.

## 7. Non-goals and stop conditions

Do not implement provider network calls, credential storage, a public MCP
server, automatic maturation, or a new generic job engine merely because the
schema names them, unless the task is explicitly expanded to runtime delivery.
Do not modify existing canonical schemas incompatibly. Do not claim end-to-end
operation from schema validation alone.

Stop and report a blocker when an existing canonical identifier, authority
boundary or runtime capability cannot be verified. Prefer a compatibility
adapter and an explicit migration note over speculative replacement.
