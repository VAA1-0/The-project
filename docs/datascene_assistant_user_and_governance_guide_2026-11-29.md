# Datascene assistant: user and governance guide

This guide describes features that are operational in Datascene. It separates measured evidence, AI proposals, analyst-confirmed decisions, and canonical Master Schema writes.

## Assistant at a glance

The assistant is available beside the Global/Source Clock in every major workspace. There is no separate AI workspace to enter: choose an available model, add the exact context needed, type a question, and send it.

The assistant does not browse an analysis freely. It resolves only explicitly attached and authorized records. If support is missing, it abstains or identifies the missing material instead of silently widening scope.

### Context and the “saloon doors”

Panels may pass structured selections into and out of the assistant without losing their identity. An attachment can retain analysis and source identifiers, source revision and time range, panel/selection/node/edge/evidence references, evidence authority and maturity, and claim and traceback references.

Open source returns to the corresponding time or record. Open traceback exposes the provenance path. These two-way transitions are the “saloon doors”: the assistant remains globally available while the analytical coordinates remain intact.

For network providers, attached contents are disclosed only under the configured disclosure policy. A reference in the interface is not permission to disclose unrelated neighboring material.

## Settings

| Setting | Effect |
| --- | --- |
| Model and provider | Selects an operational local, external API, or MCP provider. Unconfigured choices fail closed. |
| Disclosure | Controls whether each network turn requires authorization and which attached records may leave the workstation. |
| Retention | Chooses session-only or analysis-linked chat retention. |
| Learning consent | Defaults to **Confirmed decisions only**. Raw prompts, traffic, and model responses are excluded. |
| Cost limits | Applies per-turn and monthly limits to metered network providers. |
| Audit | Retains disclosure/traffic receipts, prompts where permitted, and governed audit exports. |

Provider secrets are read from the runtime environment. They are never shown in the interface or written into the analysis record.

## Answers, actions, and review

An AI-created action remains a proposal. Navigation, search, collection, annotation, correction, export, cluster/relation proposals, and report drafts use the same governed lifecycle:

1. The assistant proposes a bounded action and evidence scope.
2. Datascene prepares a plan and grant.
3. A worker executes only the granted operation.
4. The result becomes a reviewable candidate.
5. The analyst confirms, rejects, or edits it.

Execution does not automatically change the Master Schema. A confirmed candidate may become a canonical Master Schema write only through the explicit governed decision operation.

Review cards provide **Confirm**, **Reject**, **Edit**, **Open source**, and **Open traceback**. Related candidates can be clustered into cohorts for bulk review. Cluster membership is a review aid, not truth. The candidate or “second-best” layer remains visible and can be promoted or demoted without pretending that every AI artifact has been individually confirmed.

## Confirmed learning

Only confirmed canonical decisions may feed an enabled projection for detector improvement, multimodal node/edge learning, governed reporting, workflow optimization, minimum-material selection, artefact collection, or consented user-needs understanding.

Hallucinations, rejected candidates, unsupported deductions, raw provider traffic, and raw model responses are excluded. User-needs learning additionally requires a valid communication-consent reference.

## Records, consent, withdrawal, and deletion

With **With analysis** retention, chats remain inspectable as part of that analysis record. Session retention does not persist chat text into the analysis.

Traffic provenance stores digests, correlation identifiers, provider, destination, timing, outcome/failure state, disclosed-record references, usage, and estimated cost. Raw transport payloads are not learning material.

Communication consent records purpose and retention scope. Withdrawal stops future user-needs projection. Governed deletion removes retained communication text and redacts prompts while retaining content-free digest tombstones where audit integrity requires them.

## Behavioral Forensics

Behavioral Forensics is a measured-evidence layer, separate from the future **Behavioral Narratives** package. Its current record families are mature Narrative Agent presence, body movement, human pose, line of sight, gesture/action, interaction, and lip activity.

The Behavioral lens lists mature analyst-confirmed records first, then measured candidates. The Source column uses the same clock regime as the Global Clock. **Show in Video** is offered only when a record has renderable geometry; otherwise **Go to source** opens temporal evidence without fabricating an overlay.

Video controls expose Pose, Movement, Sight, and Lips when corresponding records exist. A box locates a tracked subject; keypoints and connecting segments represent measured body geometry. Direction vectors or sight cones appear only when supported. These visualizations are measurements, not conclusions about intention, emotion, attention, deception, or narrative meaning.

Interpretation rules:

- `unsupported_or_not_measured` is abstention, not proof that behavior is absent;
- lip/audio synchrony without mouth geometry is temporally inspectable but not spatially rendered;
- posture and action labels remain candidates unless confirmed;
- mature Narrative Agent confirmations have priority over new detector candidates;
- motion can include people, vehicles, boats, and other tracked objects when source-linked detections support them.

Behavioral, Communications, and Media lenses hydrate in a controlled order because each may add receipts to the same analysis record. Temporary unavailability of one lens does not erase mature data from the others.

## Failure behavior and recovery

Unconfigured providers, invalid destinations, transport failures, timeouts, invalid JSON, missing evidence, scope mismatches, cost-limit breaches, and cancellation fail closed. Credentials and unsafe provider error details are not exposed.

If a lens remains **loading**, **unavailable**, or **load failed**:

1. Verify the canonical frontend and backend launchers.
2. Check `/api/release/runtime-dependencies`.
3. Reload the analysis; migration is additive and must not invent consent, evidence, or authority.
4. Inspect the panel notice and service log rather than rerunning destructive analysis.
5. Confirm that mature artifacts still exist before requesting new detections.

Pydantic 2.x is a core validation dependency. DeepFace is isolated in `vaa1_face` and accessed through a bounded JSON subprocess. Do not create or use a project `.venv`. Follow [the canonical macOS startup runbook](./vaa1_macos_startup_runbook_2026-05-03.md).

## Related references

- [Manual acceptance checklist](./datascene_assistant_and_behavioral_forensics_manual_acceptance_2026-11-30.md)
- [Assistant and Behavioral Forensics runtime reference](./datascene_assistant_and_behavioral_forensics_runtime_reference_2026-11-30.md)
- [Forensic Evidence Board and coordinates](./datascene_forensic_evidence_board_and_coordinates_2026-11-20.md)
- [Communicational Forensics profile](./datascene_communicational_forensics_profile_and_argument_graph_2026-11-21.md)
- [Behavioral Forensic Profile JSON Schema](./schemas/vaa1.behavioral_forensic_profile.v1.schema.json)
