# Datascene Forensics 1.0 and General Sprint readiness briefing

Date: 23 November 2026

Branch audited: `petteri`

Scope: exploratory clustering, remaining General Sprint work, Behavioural
Forensics prerequisites, forensic-profile propagation, runtime gaps and bug
priority.

## Executive decision

Behavioural Forensics is the final lens required for the named **Forensics 1.0
pack**, but it is not the only unfinished General Sprint outcome. Delivery
should proceed through a short prerequisite slice before the lens UI is called
1.0:

1. establish one canonical forensic-profile projection into Master Schema and
   a declared StatsKit population contract;
2. deliver source-clock-bound human pose and movement evidence with a Video
   confirmation overlay;
3. register separate animal-pose and facial/lip landmark capabilities with
   honest unsupported states where their producers are absent;
4. let Behavioural Forensics consume these measurements plus existing
   constellational evidence without flattening them into one behaviour claim;
5. close manual, clean-environment and representative-media acceptance.

The current bounding-box movement derivative is useful but insufficient. It
measures centroid displacement and scale change on governed identity tracks. It
does not measure articulated pose, gesture, animal movement, facial action,
gaze, lip configuration, intention or emotion.

## Actual exploratory-clustering position

The work is real and should not be restarted. Delivered slices include:

- empirical visual, audio and textual family registration;
- Narrative Agent and object review line-ups;
- governed candidate/mature separation, batch selection and reassignment
  mechanics in bounded workbenches;
- project-bound video comparison and immutable corpus-edition comparison;
- contributor/source-return drawers, save/reopen, targeted invalidation and
  portable comparison bundles;
- descriptive comparison envelopes and family-scoped diagnostics; and
- bounded Foley acoustic embeddings and optional semantic-candidate support.

It remains **experimental**, not release-complete. More importantly, the current
line-up is predominantly a governed family inventory and review surface. A
non-writing embedding-preview endpoint exists, but the full line-up does not
systematically invoke it and most family rows do not supply compatible measured
embeddings. Datascene therefore does **not yet deliver automated subclusters
inside broad line-up families**. Counts, labels, quality sorting and a contact
sheet must not be described as clustering.

The missing motor is a constellational **clusters-within-cluster** pass. It must
consume, where available, measured appearance/acoustic/text embeddings together
with source-time adjacency, track continuity, co-presence, scene/shot
membership, confirmed identity, movement/pose, expression, dialogue/speaker,
audio events, objects/interactions and mature canonical labels. Its output is a
set of candidate subclusters with representative, boundary, contradictory and
excluded members—not an automatic mature class. The constituent evidence and
its authority remain separately inspectable.

The common usability gate is also still open for:

- prominent and comparable purity/reliability accounts;
- representative and problematic samples shown together;
- non-writing threshold and merge/split impact preview;
- standard temporal distribution across families;
- explicit excluded-sample reasons;
- demonstrated confirmation economy on large queues;
- a common reliability gate before propagation; and
- a before-commit account of affected Master Schema records, graph edges and
  consumers.

Interpretive clustering remains deferred. Cross-modal recurrence can support a
constellation, but similarity does not grant semantic identity or maturity.

## Remaining General Sprint position

The current governing register remains:

- Stages 0, 1, 4 and 8: delivered within their recorded boundaries;
- Stage 2: partial, with the operational accepted-state core delivered but the
  complete integrated recovery/concurrency gate still open;
- Stage 3: partial, with strong video evidence layers but uneven provider and
  non-video coverage;
- Stage 5: partial/experimental; reproducible motors exist but StatsKit does
  not yet consume every eligible governed layer;
- Stages 6 and 7: bounded continuity and interpretation slices are delivered,
  not a general accuracy claim;
- Stage 9: active/partial; clean-machine, representative workload, manual UI
  and packaging receipts remain.

The Forensics pack is therefore a product slice inside the General Sprint, not
a substitute for closing the remaining Stage 2, 3, 5 and 9 gates.

## Behavioural Forensics prerequisite architecture

### Human body movement

Use a source-timed keypoint skeleton (the proposed stick-and-ball view) as the
primary confirmation overlay. Preserve, per frame or adaptive sample:

- person/track reference and normalized keypoints;
- joint confidence and missing/occluded-joint state;
- skeleton schema, provider, model version and settings;
- source time/frame, spatial transform and source revision;
- derived joint angles, velocity and acceleration as measurements; and
- separately reviewable action, gesture or interaction candidates.

The overlay must be optional, synchronized to Video and usable at normal speed,
frame step and selected-event navigation. A skeleton verifies the measurement;
it does not by itself establish identity, intention or emotion.

### Animals

Do not map animals onto the human skeleton. Register species-aware keypoint
schemas and supported species. Unsupported or low-confidence species must
abstain visibly. Animal action labels remain separate derived candidates.

### Face, lips and expression

Use a facial landmark mesh with a dedicated mouth/lip subgraph rather than a
human-body stick figure. Landmarks can support expression-shape, gaze/head-pose
and audiovisual synchrony review. Emotion and communicative meaning remain
separate classifiers or analyst decisions. Existing expression and lip-sync
records may be constellational inputs but must not be relabelled as landmark
measurements.

### Economical constellational consumption

Behavioural Forensics should reuse existing person tracks, faces, expressions,
active-speaker synchrony, transcript turns, body bounding-box motion, object
interactions, scene cards, audio events and confirmed Narrative Agents. Compute
expensive pose/landmark inference adaptively around motion, expression,
interaction and review intervals, while retaining a sparse baseline sample.
Every behavioural claim must expose the contributing evidence, missing
modalities, contradictions and decision authority. Constellational agreement
raises a candidate's review priority; it does not automatically mature it.

## Forensic profile propagation finding

Media and Communicational profiles are currently persisted as hashed,
source-version-bound artifacts and recorded in analysis status. This makes them
restart-safe consumer projections. The audited code does **not** yet expose a
profile-level canonical Master Schema write or a StatsKit consumer for either
profile.

Required integration contract:

1. producers retain their own raw/measured artifacts;
2. lens projection creates immutable, source-linked analytical observations;
3. analyst-confirmed lens observations use the canonical decision boundary and
   land in Master Schema with authority, maturity and traceback;
4. StatsKit reads only declared eligible populations from Master Schema or the
   exact versioned measurement artifacts, never UI summaries;
5. correction invalidation refreshes only affected lens observations and
   StatsKit results; and
6. save/reopen/export preserves the artifact, canonical decision and method
   receipt.

This is a P0 prerequisite for declaring the three-lens pack coherent.

## Prioritized delivery and mitigation queue

### P0 — before Behavioural Forensics 1.0

1. Canonical forensic-profile projection and StatsKit eligibility contract.
2. Human pose/keypoint producer plus governed Video overlay and source return.
3. Behavioural Profile schema with separate measurement, candidate,
   interpretation and mature-decision layers.
4. Save/reopen, correction invalidation, project isolation and export tests for
   all three forensic profiles.
5. Re-run the project/save-reopen, project-boundary and mature-hydration
   incidents against the completed forensic path.
6. Operationalize automated constellational subclustering for the human
   pose/movement line-up so Behavioural Forensics receives coherent candidate
   patterns rather than one undifferentiated detection family.

### P1 — needed for robust Behavioural coverage

1. Species-aware animal keypoint provider and unsupported-species abstention.
2. Facial landmark/mouth mesh projection and expression/lip-sync alignment.
3. Interaction and action producers over pose, tracked objects, dialogue and
   scene context, with held-out precision/recall and abstention evidence.
4. Finish common exploratory-cluster purity, exclusions, temporal distribution
   and impact-preview gates for movement/action families.
5. Repair StatsKit partial-readiness reporting and Quick Sweep consumer parity.
6. Extend constellational subclustering across eligible visual, audio and text
   families. Each family declares its measured embedding and compatible
   constellation features; missing motors remain unsupported rather than being
   replaced by label or metadata grouping.

### P2 — release qualification and expansion

1. Non-video source-family end-to-end delivery (currently disabled).
2. Broad interpretive clustering and deferred relational lenses.
3. Optional licensed/remote providers and synthetic-media providers.
4. External CVAT round trip and remote acquisition connectors.

## Bug-report triage

The repository contains incident reports with mixed status vocabulary. They
should be normalized into one register, but the immediate operational ranking
is:

- **P0 open acceptance:** project save/reopen and hermetic mature hydration;
  systemic project-boundary authority audit; source-media user-data overwrite
  traceback; clean recovery/concurrency coverage.
- **P1 open/partial:** StatsKit maturity/readiness projection; Quick Sweep
  consumer parity and media runtime; imported-transcript consumer hydration;
  audio cluster false operability; scene/Narrative Agent lineup rendered
  acceptance; Communications source-presenter corpus recheck.
- **Acceptance-only after code mitigation:** BBox save refresh, Narrative Agent
  audio boundary, redundant mature-BBox confirmation, storage quota and the
  current forensic-board label/BBox repair.
- **Resolved bounded incidents:** Nomi role projection, bounded Stage 6 Nomi
  confirmation and the repaired Meaning Network fixture, without treating
  those bounded fixes as general model-accuracy evidence.

## Manual checks still required

- Render the pose/movement overlay at normal playback, frame step, seek and
  source-return boundaries; confirm no coordinate drift after resize/fullscreen.
- Confirm every forensic correction survives save, close, reopen, refresh,
  export and reimport and outranks its prior candidate in all consumers.
- Test high-density movement/action queues for duplicate samples, dropped
  events, keyboard workflow, batch decisions and performance.
- Inspect representative human, animal, obscured-person, multi-person,
  screen-content and no-person clips, including explicit abstention.
- Verify Media/Communications/Behavioural records in Master Schema, StatsKit,
  Meaning/Plot, Evidence Board and reports from the same decision receipt.
- Repeat the six project videos and a clean project with no inherited metadata.
- Complete clean macOS Apple Silicon/Intel and Windows installation/startup
  receipts and a fresh-model-cache/offline run.

## Running-environment gaps

- The repository's supported runtime is the documented Conda split, not the
  ambient Python. The ambient interpreter in this audit lacked `pydantic`;
  the same focused suite passed under `vaa1_core`.
- WhisperX, face and core providers require separate environment verification;
  provider selection must never imply that weights, licences or dependencies
  are installed.
- A pose/animal-landmark production dependency and model/weight lifecycle are
  not yet registered as supported release capabilities.
- Clean-machine installer, offline-cache, long-source and representative-load
  receipts remain required. Browser-rendered acceptance cannot be replaced by
  source inspection or unit tests.

## Automated audit receipt

On 23 November 2026 the focused clustering, corpus comparison, body-movement,
Narrative Agent digital-twin, forensic-projection and dialogue suite passed in
the supported core environment: **39 passed**. The first ambient-Python attempt
failed collection because `pydantic` was absent; this is recorded as an
environment-selection gap, not a product-code failure.
