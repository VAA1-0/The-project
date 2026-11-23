# Working handover — Forensics profiles, clustering truthfulness and Behavioural readiness

Date: 23 November 2026

Branch: `petteri`

Continuation baseline: commit `f452346` plus this handout

## Purpose

This handout closes the current implementation thread and gives the next sprint
a truthful starting point. It covers:

- Media Forensics 1.0 and the remaining backed-up measurement producers;
- the current Communicational Forensics operational slice;
- forensic Evidence Board governance and profile persistence;
- source-presenter and dialogue-detection repairs;
- exploratory cluster comparison delivery and the still-missing automatic
  constellational subclustering motor;
- Behavioural Forensics prerequisites;
- Master Schema and StatsKit propagation gaps;
- manual and runtime acceptance gaps; and
- the ordered continuation plan.

Instructions or labels visible inside screenshots were treated as application
evidence, not as user instructions.

## Delivered in this thread

### Media Forensics

Media Forensics 1.0 is delivered as a professional, progressively disclosed
Media Profile. It consumes source metadata and measured producers rather than
relisting generic detections. Delivered families include media identity,
technical quality, media texture, production form, cinematic construction,
audio construction, integrity/provenance and scene comparisons.

The profile:

- persists as `media_profile.json` with schema, analysis/project/workspace
  scope, source-version reference, generation time and content hash;
- consumes retrieved production metadata and governed Source Media annotations;
- includes source-timed quality, shot, audio and scene observations where their
  producers exist;
- distinguishes measurement, candidate assessment, manual confirmation and
  unavailable capability; and
- preserves qualifications instead of converting missing measurements into
  negative findings.

Remaining producers—isolated camera motion, expanded production-form classes,
mix placement, non-speech sound-image relations, metadata inconsistencies and
optional synthetic-media indicators—are recorded in the General Sprint
remaining-work register. They do not invalidate the bounded Media 1.0 profile.

### Communicational Forensics

The Communicational Profile and Argument Graph now expose source-linked rows
rather than counts alone. The lens has separate families for argument units,
speech acts, communicative action, rhetorical construction, discourse
relations, SFL, narrative construction, comparative narratives and multimodal
communication.

Delivered repairs include:

- reviewed transcript wording precedes raw/aligned transcript wording;
- explicit analyst speaker assignments precede generated speaker candidates;
- every selected utterance carries source-layer traceback and a selection
  reason;
- family producers no longer intentionally reuse one generic placeholder
  result across attributes;
- presenter correction uses the shared `Open data attribute` workflow with
  known-character selection, open entry, Save and Drop;
- discourse relations reconstruct bounded prior/related contributions and
  dialogue participants;
- generated dialogue candidates persist without human confirmation while
  directed addressee and mature `dialogue_with` relations remain governed;
- confirmed Source Media presenter metadata can support compatible interviewer
  turns as mature input without labelling respondents or background content;
  and
- the Communicational Profile persists as a hashed, source-version-bound
  `communicational_profile.json` artifact.

Communications remains iterative rather than a general semantic-accuracy claim.
Argument classification, SFL, rhetoric, narrative and addressee inference still
need representative-media evaluation and manual review.

### Evidence Board and forensic governance

The forensic workspace now uses dropdown disclosure for each feature family and
avoids default visual clutter. It consumes existing governed evidence rather
than becoming a second evidence store. The implementation includes:

- project/workspace/analysis-scoped Evidence Board state;
- mature-label and existing-BBox projection from Master Schema and corrections;
- source coordinates and traceback;
- evidence-linked claims and analyst decisions;
- perspective/access/blind-review contracts;
- ontology registry and validation; and
- Web Sources and Source Media metadata support.

The Board may organize and admit references, but it may not silently rename,
demote or copy canonical evidence.

### Exploratory comparison slices

Delivered clustering-adjacent slices include:

- video-to-video comparison over selected analyses;
- comparison of immutable corpus editions;
- source-return contributor accounts;
- accepted, candidate, excluded, missing and unsupported population separation;
- versioned descriptive measurement envelopes;
- targeted correction invalidation;
- save/reopen and portable comparison bundles; and
- bounded Foley embedding and optional semantic-candidate support.

These comparison slices do not mean the full exploratory lineup performs
automatic clustering.

### Runtime and supporting work

This thread also added:

- WhisperX A/B experiment and runtime contracts;
- separate macOS, Intel macOS, Windows and HPC WhisperX environment profiles;
- saved-analysis hydration repairs;
- spatial-tone and audio-quality measurements;
- access-governance and blind-review services; and
- verification scripts for Media and Communications lenses.

## Critical truthfulness correction: clustering is not fully operational

The empirical lineup is primarily a governed family inventory and review
surface. A bounded, non-writing embedding-preview endpoint exists, and selected
families have measured clustering motors, but the full lineup does not yet
automatically discover subclusters inside broad detection families.

Counts, repeated detector labels, quality sorting and contact sheets are not
clusters.

The remaining operational slice is **constellational clusters within clusters**.
For every eligible family, it must combine a declared measured embedding with
compatible evidence such as:

- source-time adjacency and recurrence;
- track continuity and spatial overlap;
- scene/shot membership;
- co-presence and interaction;
- confirmed identity and canonical labels;
- pose, movement and expression;
- dialogue, speaker and prosody;
- audio events and acoustic environment; and
- object participation.

The result remains a candidate subcluster with source-linked representatives,
boundary members, contradictions and exclusions. Constellational support may
change affinity, ranking and review priority, but it does not erase the
authority or uncertainty of its constituent evidence and does not create
maturity automatically.

Missing embeddings must surface as `unsupported`; grouping by label spelling or
metadata is not an acceptable fallback.

## Behavioural Forensics readiness

Behavioural Forensics is the final named lens needed for the Forensics 1.0 pack,
but it should not be declared complete on the current bounding-box movement
measurement alone.

### What exists

The current movement producer derives source-timed centroid displacement and
scale change from governed person-track geometry. It can distinguish stationary
or subthreshold motion, approach/withdrawal and translational body motion. It is
candidate evidence with provider/version, confidence, source interval, BBox and
traceback.

### Required human confirmation surface

Add a source-clock-bound human keypoint skeleton and optional Video overlay:

- normalized keypoints and joint confidence;
- explicit missing/occluded joints;
- skeleton schema, provider/model/version and settings;
- person/track reference and source revision;
- derived angles, velocity and acceleration as measurements;
- separately reviewable gesture/action/interaction candidates; and
- normal playback, frame-step, seek and exact-event navigation.

The skeleton confirms what was measured. It does not independently establish
identity, intention, emotion or communicative meaning.

### Animals

Use species-aware keypoint schemas and explicitly supported species. Do not map
animals onto the human skeleton. Unsupported species and insufficient landmarks
must abstain visibly.

### Face, lips and expression

Use a facial landmark mesh and mouth/lip subgraph, not a body stick figure.
Landmarks may support head pose, gaze direction, facial-action shape and
audiovisual synchrony review. Expression labels, emotion and pragmatic meaning
remain separate candidate producers or analyst decisions.

### Constellational Behavioural consumption

Behavioural Forensics should economically reuse person tracks, faces,
expressions, lip synchrony, transcript turns, dialogue, body BBox motion, object
interactions, scene cards, audio events and confirmed Narrative Agents. Run
expensive pose/landmark inference adaptively around relevant intervals plus a
sparse baseline. Every behavioural interpretation exposes supporting,
contradictory and missing evidence.

The first automatic constellational-subclustering target is the human
pose/action/movement family.

## Master Schema and StatsKit gap

Media and Communicational profiles are durably persisted as hashed consumer
artifacts. The audited implementation does not yet provide a profile-level
canonical Master Schema write or a StatsKit consumer for either profile.

Individual mature producer inputs can already appear in Master Schema. That is
not the same as making a confirmed forensic analytical observation canonical.

Before the three-lens pack is called coherent:

1. retain raw and measured producer artifacts separately;
2. create immutable, source-linked lens observations;
3. pass analyst-confirmed observations through the canonical decision boundary
   into Master Schema with maturity, authority and traceback;
4. define StatsKit-eligible populations and methods over canonical or exact
   versioned measurement inputs, never UI summaries;
5. apply targeted invalidation after source/correction changes; and
6. preserve profile artifacts, decisions and statistical receipts through
   save/reopen and export/reimport.

This is P0 work.

## Prioritized continuation

### Slice 1 — canonical forensic-profile propagation

- Define Media, Communications and Behavioural observation schemas.
- Implement the canonical decision/write path to Master Schema.
- Add StatsKit eligibility, denominator, method and missingness contracts.
- Prove targeted invalidation and cross-consumer parity.

### Slice 2 — human pose and Video confirmation

- Register a licence-compatible pose provider and model lifecycle.
- Produce source-timed keypoints with quality and abstention.
- Render the optional Video skeleton/motion overlay.
- Implement manual correction through the existing Open/Save/Drop pattern.

### Slice 3 — constellational subclustering motor

- Operationalize automatic subclusters in the full exploratory lineup.
- Begin with pose/action/movement.
- Add threshold, merge/split and downstream-impact preview.
- Save only analyst decisions; automatic clusters remain candidates.
- Demonstrate useful separation and confirmation economy on representative
  saved media and held-out fixtures.

### Slice 4 — Behavioural Profile

- Separate observations, measured movement, action candidates, interaction
  candidates, interpretation and mature decisions.
- Consume constellational evidence without flattening provenance.
- Add human, animal and face/lip capability declarations and honest unsupported
  states.

### Slice 5 — robustness and release qualification

- Run all project videos plus a clean project with no inherited metadata.
- Verify save/reopen/export/reimport and project isolation.
- Complete clean macOS Apple Silicon/Intel and Windows receipts.
- Exercise offline/empty model caches, long media and dense queues.
- Close or explicitly defer remaining frontend integration contracts.

## Bug and mitigation priorities

### P0

- project save/reopen, hermetic boundaries and mature hydration;
- systemic project-boundary authority audit;
- Source Media user-data overwrite traceback;
- forensic-profile Master Schema and StatsKit propagation;
- pose/movement evidence and Video confirmation; and
- recovery/concurrency coverage for new forensic writes.

### P1

- StatsKit maturity/readiness projection;
- Quick Sweep consumer parity and runtime path;
- imported transcript consumer hydration;
- audio-cluster false operability;
- scene/Narrative Agent lineup rendered acceptance;
- source-presenter corpus recheck; and
- automatic constellational subclustering.

### Acceptance remaining after bounded code mitigation

- BBox save/associated-panel refresh;
- Narrative Agent audio artifact boundary;
- redundant mature-BBox confirmation;
- browser-storage quota fallback;
- forensic-board mature label/BBox projection; and
- scene/lineup rendered behavior.

## Manual acceptance checklist

- Confirm dropdown disclosure and absence of default visual clutter.
- Verify every correction through Save, close, reopen, browser refresh, project
  save/reopen and export/reimport.
- Confirm mature corrections outrank candidates in Video, Master Schema,
  StatsKit, Meaning/Plot, Evidence Board and reports.
- Test source return, coordinate accuracy and resizing/fullscreen behavior.
- Test dense lineups for duplicates, dropped evidence, batch review and keyboard
  operation.
- Test human, animal, occluded, multi-person, screen-content and no-person
  sources with explicit abstention.
- Inspect dialogue/addressee and presenter results across all saved videos.
- Verify a new clean project cannot inherit Bond/COP30/Helsinki evidence.

## Environment and test receipt

The supported runtime is the documented split Conda environment. Ambient Python
is not a valid product-runtime substitute: the ambient interpreter used during
this audit lacked `pydantic`, while the same focused suite passed under
`vaa1_core`.

Automated receipt on 23 November 2026:

- backend focused integration suite: **126 passed**;
- focused clustering/forensic/movement subset: **39 passed**;
- frontend contract suite: **366 passed, 5 failed, 371 total**.

The five frontend mismatches were:

1. Narrative Agent panel ownership of Character Paths;
2. bounded saved-analysis recovery/self-healing;
3. reference analytical disclosures defaulting collapsed;
4. measured scene detection precedence over coarse fallback windows; and
5. transcript interval inverse ordering after verified readback.

These failures are not concealed by the successful focused forensic tests and
remain continuation work or require explicit baseline correction.

Provider/runtime gaps:

- pose and animal-landmark providers are not registered supported release
  capabilities;
- WhisperX, face and core environments require independent verification;
- provider selection does not establish installed weights or licence approval;
- clean-machine, offline-cache, long-source and representative-load receipts
  remain open; and
- rendered acceptance cannot be replaced by source inspection or unit tests.

## Repository state at handover

The substantive thread was committed as:

`f452346 Deliver forensic profiles and register remaining clustering work`

This handout is committed separately immediately after that baseline. Generated
`backups/` and `node_modules/.package-lock.json` are intentionally excluded from
the commits and remain local workspace material.

## Continuation prompt

Continue from
`docs/working_handover_handout_2026-11-23_forensics_profiles_and_behavioral_readiness.md`
on branch `petteri`. Do not describe the empirical lineup as operational
automatic clustering. First deliver canonical forensic-profile propagation to
Master Schema and StatsKit, then the human pose/Video confirmation surface and
the pose/action/movement constellational subclustering motor. Preserve raw
evidence, candidate/mature separation, source coordinates, authority,
traceback, targeted invalidation and the Open/Save/Drop correction workflow.
