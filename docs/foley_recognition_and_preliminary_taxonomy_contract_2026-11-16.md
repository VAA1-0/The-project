# Foley recognition and preliminary taxonomy contract

Date: 16 November 2026

## Readiness decision

Datascene is ready for local acoustic measurement and optional automatic Foley
candidate recognition. It is not ready to treat automatic labels as mature
semantic truth. Automatic output remains reviewable evidence until an analyst
confirms, corrects, splits, merges, reassigns or excludes it.

The native offline motor measures bounded WAV intervals using a versioned
32-dimensional temporal/spectral feature schema. It provides family cohesion,
separation, representative and boundary samples, and nearest-family ambiguity.
These values measure acoustic resemblance, not semantic equivalence.

## Preliminary review categories

- weapon discharge / explosion;
- impact / collision;
- footstep / body contact;
- door / mechanism;
- engine / vehicle;
- human non-speech event;
- object handling;
- liquid / water; and
- other reviewable Foley.

This is a Datascene review schematic. Existing labels may route samples into it,
but keyword routing is not automatic audio recognition. Categories can be
renamed and refined by governed analyst decisions without changing raw model
labels or acoustic measurements.

## Optional semantic provider

The optional provider is `MIT/ast-finetuned-audioset-10-10-0.448` through the
local Hugging Face Transformers/PyTorch runtime.

- AST/Transformers implementation: Apache-2.0.
- Checkpoint declaration: BSD-3-Clause.
- AudioSet dataset: CC-BY-4.0.
- AudioSet ontology/vocabulary: CC-BY-SA-4.0.

Datascene records model id, revision, weight licence and ontology licence in the
measurement receipt. It does not download weights implicitly. Automatic source
scanning is enabled only after locally available weights or explicit user-owned
download activation. Speech, music and silence intervals are excluded from the
Foley scan. Predictions remain candidates and never mature automatically.

## Failure and portability contract

Absent weights surface as `weights_not_installed`; activation errors remain
visible. Native measurement continues offline. Private embedding vectors stay
in the local sidecar and are withheld from ordinary API/export payloads.
Portable results retain public metrics, source coordinates, provider and licence
provenance, review state and canonical analyst decisions.
