# Bug report — Forensic Board bypassed mature labels and existing BBoxes

Date: 20 November 2026

Status: resolved in code; focused contract and live-artifact projection verified

Severity: high — the panel contradicted governed evidence already visible elsewhere
Representative artifact: *No Time to Die* trailer, analysis `81920e95-a0b2-4173-bc23-86db7909a0a9`

## Summary

The Forensic Evidence Board initially displayed internal annotation keys instead
of analyst-confirmed semantic labels. After the labels were corrected, it still
reported all 41 visual candidates as lacking coordinates and asked the analyst
to draw new regions, although the canonical correction artifact already held a
saved BBox for every one of those records.

This was not absent or immature data. It was a development and projection error:
the new consumer read a narrower subset of the Master Schema than the existing
Video and Objects workflows, then treated fields absent from that narrow view as
evidence that the underlying information did not exist.

## User-visible symptoms

- Confirmed objects such as `Car`, `Motorcycle`, `Weapon`, `Sailing boat`,
  `Nomi`, and `James Bond` appeared as UUID-like annotation keys.
- The Board reported `41` visual candidates and `41` missing coordinates.
- Every visual row offered `Add now`, requesting redundant analyst work.
- The Video panel simultaneously rendered existing source BBoxes for the same
  occurrences.
- The Board therefore contradicted both the source view and the analyst's prior
  confirmations.

## Root causes

### 1. Incorrect semantic-label precedence

The candidate projection read only a small set of top-level label fields. The
live Master Schema stores these confirmed object names in
`label_mapping.mapped_label` and `label_mapping.raw_label`. When the expected
top-level field was absent, the projection fell through to `annotation_id` and
used a storage key as analyst-facing copy.

### 2. Incorrect inference from `geometry: null`

The projection treated a null geometry field on the Master Schema row as proof
that no source coordinates existed. It did not query the canonical
`annotation_corrections.manual_visual_annotations` layer used by Video. That
artifact contained the same annotation ID and normalized coordinates for all
41 records.

The correct relationship was a direct canonical-reference join, not a new
detection, heuristic recovery, or manual repair request.

### 3. Consumer implemented as an isolated read model

The Board was built against an abstract schema shape instead of the complete
Datascene projection chain already used by mature consumers. It therefore
reimplemented label and coordinate selection incompletely instead of consuming
the governed union of Master Schema semantics and canonical corrections.

### 4. Runtime replacement was not initially verified

An earlier backend restart command ran inside a restricted process context and
reported that it was stopping the listener, but the original process remained
on port `8000`. The development response relied on launcher text rather than
verifying that the listener PID changed and that the endpoint returned the new
projection. This allowed an older response—with UUID labels—to remain visible
after the code-level fix.

The stale process was subsequently replaced in the appropriate runtime context.

## Datascene design-principle violations

### Human authority and mature data

Confirmed semantic labels were demoted to generic candidates and obscured by
storage keys. Existing analyst work was effectively treated as unfinished.

### Mature Data Proliferation — saloon doors swing both ways

Video rendered the mature labels and BBoxes, while the Forensic Board did not.
The same governed occurrence produced contradictory consumer states.

### The schema does not equal a consumer

The consumer exposed implementation keys and interpreted one absent field as
the complete state of the evidence. It failed to project domain-appropriate
semantic labels and the canonical correction layer.

### No false operability

`Add now` promised a necessary repair when no repair was needed. Acting on it
would have created redundant coordinate work and potentially competing spatial
records.

### Calm analytical surfaces

UUIDs and false missingness displaced the facts needed for analysis: semantic
label, source time, maturity, authority, and saved source region.

### Model changes append evidence; they do not erase it

Introducing a new Board consumer must not make existing mature evidence appear
absent merely because the consumer reads a newer or narrower projection shape.

### Project and source boundaries

The correction had to be resolved only from the same project, workspace,
analysis, source version, and canonical annotation reference. Cross-project or
time-only borrowing would not have been acceptable.

## Delivered correction

1. Semantic-label projection now uses mature display, event, direct, mapped,
   raw, genre, role, name, and class labels in governed precedence.
2. Internal row keys remain only in `canonical_ref.record_id` for traceback.
3. A row without a semantic label receives a readable placeholder rather than
   an exposed storage key.
4. Explicitly confirmed source rows project with `maturity_state: confirmed`.
5. Before declaring visual coordinates missing, the Board joins the canonical
   manual visual annotation by the shared annotation ID.
6. Existing `{x, y, w, h}` coordinates are normalized into the Board's
   `{x, y, width, height}` contract without changing the source artifact.
7. Coordinate provenance records the correction artifact, analyst authority,
   and `canonical_annotation_id` match method.
8. `Add now` remains available only when the governed union genuinely lacks a
   source region.
9. The UI operation is named `Add to board`, clarifying that it creates a
   governed reference rather than reconfirming an already mature semantic fact.
10. Global Clock subscription highlights Board rows at the current Video beat,
    preserving reciprocal source navigation.

## Verified result

The live-artifact projection reports:

- visual candidates: `41`;
- candidates resolved to existing coordinates: `41`;
- candidates genuinely missing coordinates: `0`.

Representative resolved rows include:

- `Car` at `5.750`, normalized x coordinate `0.38897645356837085`;
- `Motorcycle` at `5.750`, normalized x coordinate `0.22735392650746086`;
- `Weapon` at `12.333`;
- `Sailing boat` at `27.917`;
- `Nomi` at `38.000`.

The focused Forensic test suite passes `18` tests, frontend lint passes, and
`git diff --check` passes.

## Required prevention gates

Every new Datascene evidence consumer must pass the following before it may be
described as operational:

1. **Governed-union inventory:** name every canonical semantic, correction,
   coordinate, decision, and raw-evidence layer used by existing consumers.
2. **Mature-data fixture:** prove that an analyst-confirmed record surfaces with
   its semantic label, authority, maturity, source time, and existing geometry.
3. **No redundant-work fixture:** prove that an existing correction suppresses
   the corresponding repair prompt.
4. **Missingness test:** distinguish missing from unavailable, stale, excluded,
   contested, and present in another canonical layer.
5. **Reciprocal navigation test:** Board-to-source and source-to-Board must use
   the same analysis, Global Clock beat, and geometry.
6. **Boundary test:** a similarly named or timed record from another project,
   workspace, analysis, or source version must not be joined.
7. **Save/reopen test:** semantic labels, coordinates, provenance, decisions,
   and Board references must survive restart without duplication or demotion.
8. **Rendered acceptance:** inspect the real panel with representative mature,
   candidate, genuinely missing, and contested rows. Unit tests alone are not
   acceptance.
9. **Runtime verification:** after replacement, verify the listener PID or start
   time and inspect the actual endpoint payload. Launcher text is not evidence
   that the running build changed.
10. **Contradiction gate:** if Video, Objects, Master Schema, and a new consumer
    disagree about one canonical occurrence, the feature remains unaccepted.

## Governing invariant

`one governed occurrence → one canonical semantic authority → resolvable source coordinates → consistent projection in every associated consumer`

A consumer may organize, filter, or progressively disclose evidence. It may not
rename mature evidence with a storage key, infer absence from one incomplete
field, request work already completed, or claim delivery before the running
endpoint and rendered UI demonstrate the same governed state.
