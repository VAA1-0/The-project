# Datascene Forensic Evidence Board and source-coordinate contract

## Delivered boundary

The Evidence Board is a persistent, project- and workspace-bound ledger of references, claims, analyst decisions and review events. It consumes canonical Datascene artifacts without replacing the Master Schema, decision ledger, maturation system or ontology registry.

Visual evidence is inadmissible unless it has:

- `source_id` and content-derived `source_version_id`;
- source time or frame index;
- an explicit coordinate system;
- x, y, width and height within the source frame;
- source dimensions for pixel coordinates;
- coordinate method, source artifact and authority.

Board-layout position is presentation state and cannot serve as a source coordinate.

## Missing-coordinate recovery

A mature Master Schema label may still have `geometry: null`. The Evidence Board therefore reports coordinate completeness separately from semantic maturity.

The analyst selects **Add coordinates now** for a visual candidate. Datascene opens Video at the candidate source time and arms its existing Forensic ROI tool. Releasing the pointer saves the normalized region with `video_panel` provenance and admits the evidence immediately. The drawing gesture is the analyst's explicit spatial indication; no second repair screen or admission action is required.

The original Master Schema row is preserved. The recovered region is linked to that row by its canonical reference and receives separate provenance.

## Datascene design-principle application

- **Human authority remains intact.** Analyst-confirmed Master Schema labels project as `confirmed`, never as unreviewed detector guesses. Adding one to the Board creates a governed reference; it does not request or manufacture a second semantic confirmation.
- **Semantic maturity and coordinate completeness are independent.** A confirmed object may still require a source region. Adding that region completes spatial traceback without demoting or reconfirming the object label.
- **The schema does not equal the consumer.** The Board displays mature semantic labels such as `Car` or `James Bond`; UUIDs, detector labels and row keys remain traceability metadata rather than analyst-facing categories.
- **Saloon doors swing both ways.** A Board row seeks the shared Global Clock and source region. Source-clock movement keeps the Board context available, while coordinate recovery returns a durable Board reference after the Video gesture.
- **Actions are local and operational.** Missing coordinates provide an immediate `Add now` action, durable persistence, refreshed Board state and visible feedback. The action does not lead to a detached repair workflow.
- **Raw evidence is preserved.** Board references, recovered geometry and claim decisions append governed records. They do not overwrite the source observation or its earlier provenance.
- **Boundaries fail closed.** Project, workspace, analysis and source-version references are checked for every Board read and mutation.
- **Calm progressive disclosure.** Semantic label, modality, source time, maturity and actionable missingness lead the row. Internal record keys remain available through canonical traceback rather than occupying the primary label.

## Professional acceptance conditions

1. Visual evidence without a valid source region cannot enter the board.
2. Visual evidence without a frame or source-time anchor cannot enter the board.
3. A confirmed claim must reference admitted evidence.
4. Claim decisions require a signed-in analyst and a written reason.
5. Perspective assignments remain orthogonal and evidence-bound.
6. Intrinsic and implicit assignments require a rationale.
7. Project and workspace boundaries are checked on every operation.
8. Selecting evidence seeks the same source time in Video—the saloon-doors path.

## Source-linked evidence sheet

Selecting a candidate opens a calm evidence sheet inside the Board. The sheet
surfaces semantic label, modality, source time, maturity, authority, label
state, normalized source region and coordinate provenance. Canonical artifact,
collection and record keys remain progressively disclosed under traceback.

For visual evidence, **Show source and BBox** publishes the shared source time
and the governed BBox focus envelope. Video therefore selects the already saved
overlay using canonical record reference, label and spatial overlap. This is a
source-verification action; it does not create or modify evidence.

## Governed Claim–Evidence workflow

**Add to board** creates one governed evidence reference, reports the resulting
Board revision, selects that reference in the claim workspace and preserves the
current source context. It does not duplicate or reconfirm the underlying
Master Schema observation.

After a claim is saved, the Board reports its revision and evidence count. Each
claim renders its governed evidence references as source-navigation actions,
shows only assigned perspective dimensions, exposes decision traceback when
present, and suppresses a decision action that already represents the claim's
current state. The original evidence remains available independently of the
claim and every claim remains bounded to Board evidence in the same project,
workspace and analysis.

## Governed Media-lens projection

The first operational lens projects source-linked media attributes from
existing Master Schema detections. The lens is upstream of the shared Evidence
Board: it groups detections into usable attribute families, exposes every
source occurrence, and lets the analyst send a selected occurrence to the
Board. The Board is not a prerequisite for lens hydration.

Board evidence, claims, decisions and revision are overlays on the lens. They
show which lens occurrences have entered shared claim governance; they do not
define which attributes the lens is allowed to expose. An empty Board therefore
still presents the complete available attribute catalogue.

The lens does not rerun a classifier, copy a detection, create a parallel
claim, or promote evidence maturity. Attribute grouping preserves occurrence
IDs, maturity, authority, source time, coordinates and canonical references.
**Add to board** creates the governed cross-lens evidence reference only when
the analyst requests it. Project, workspace and analysis boundaries are
checked when the projection is built and again when evidence is admitted.

## Panel navigation and occurrence timeline

The Board follows the standard analysis-panel grammar through one closed
dropdown per feature: Claims and decisions, Create evidence-linked claim,
Evidence Board overview, Evidence candidates, Media lens, Source timeline and,
when explicitly selected, Selected source evidence. The resting panel exposes
only these compact feature rows. It does not surface timelines, tables, metric
cards, filters, forms, lens output or notices until the analyst requests the
corresponding feature.

Evidence-scope, maturity and search controls remain inside the feature whose
projection they govern. Opening or closing a feature does not change canonical
evidence, source time, project scope or another feature's state. An explicit
evidence selection may open its evidence sheet because that disclosure is the
direct result requested by the analyst.

The source timeline records every governed character occurrence and every
available track keyframe as a distinct Forensic candidate. A recurring
character is therefore not reduced to its first appearance or to a single
family exemplar. Each marker retains its parent annotation, occurrence index,
source time, BBox, authority and source-version reference. Selecting a marker
seeks the Global Clock and displays the corresponding BBox; Board admission and
claim creation remain panel-local governed actions.

Legacy normalized regions that sit exactly on a source-frame edge are bounded
into the frame during projection, with the normalization method recorded in
coordinate provenance. The saved source annotation is not overwritten.

## Remaining hardening

- Directly reconcile coordinate-less Master Schema records with canonical manual visual annotations by shared annotation ID before declaring coordinates missing. This path is delivered; the No Time To Die fixture resolves all 41 visual candidates to their existing BBoxes. A later fallback may add governed time/label/overlap matching for genuinely legacy rows that lack a shared canonical reference.
- Add moving-region/keyframe support for tracks; the current recovery stores a static normalized region at a source time.
- Persist recovered coordinates into a dedicated canonical correction artifact before broad proliferation back into other consumers.
- Add image-based end-to-end tests proving that the drawn region overlays the same source pixels after save and reopen.
