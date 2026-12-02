# Datascene Topic Analysis Lens — implementation assessment

## Recommendation

Implement the schema as a versioned companion payload inside Communications Forensics. It is a strong target contract, but it is not a drop-in feature: Datascene still needs a corpus/version service, canonical document text and table representations, stable evidence pointers, immutable segmentation revisions, topic-specific runs, analyst codebook decisions, occurrence confirmation, coverage-aware aggregates, citation review, and semantic runtime validation.

The recommended first operational slice is:

`TXT → versioned canonical text → paragraph/sentence units → lexical observations → deterministic topic candidates → analyst confirmation → Communications Forensics → Traceback`

## Delivered validation slice

Datascene now exposes a non-writing Topic Analysis validation boundary at:

`POST /api/analysis/{analysis_id}/communication/topic-analysis/validate`

The endpoint validates Draft 2020-12 structure and deterministic local semantics without persisting, promoting, or publishing the submitted payload. It reports structural and semantic validity separately and rejects:

- route/payload analysis-boundary mismatches;
- duplicate local identifiers and duplicate source/version pairs;
- unresolved internal references;
- empty text ranges and reversed time ranges;
- speaker-topic, character-topic, or scene-topic aggregate members that lack the corresponding occurrence attribution.

External canonical authority—for example whether a character ID exists in the active Master Schema—remains a later governed adapter check. This endpoint establishes payload integrity, not evidence maturity or publication eligibility.

## Delivered canonical textual-input slice

Textual ingestion is format-neutral at the analytical boundary. Datascene now produces `datascene.canonical_text_representation.v1`, so downstream Communications Forensics and Topic Analysis do not need format-specific logic.

Operational now:

- direct Unicode textual input;
- `.txt`/`text/plain` bytes encoded as UTF-8, UTF-8 with BOM, or BOM-declared UTF-16;
- LF newline normalization and Unicode NFC normalization;
- immutable original-byte and canonical-text SHA-256 identities;
- Unicode code-point offsets, line starts, paragraphs, sentences, and source-linked content hashes;
- bounded input size, NUL rejection, strict encoding behavior, and extension/media-type conflict rejection.

Registered but deliberately reported as planned:

- Markdown and RTF;
- born-digital and scanned PDF;
- DOC, DOCX, and ODT;
- XML and HTML;
- CSV/TSV and XLS/XLSX;
- JSON and JSONL textual-field projections.

The capability registry is available from `GET /api/communication/text-input/capabilities`. Direct text and uploaded plain text can be normalized through the two `/communication/text-input/normalize` and `/communication/text-sources/normalize` analysis routes. These routes remain non-writing previews.

## Delivered governed admission slice

Direct Unicode input and operational plain-text uploads can now be admitted through the project-scoped `/communication/text-input/admit` and `/communication/text-sources/admit` routes. Admission requires `analysis.run`, verifies the persisted forensic-board boundary, and writes:

- immutable original source bytes;
- the canonical text representation and Unicode-codepoint pointers;
- an admission receipt;
- a per-analysis, project/workspace-bound source manifest.

The manifest and individual canonical sources can be reopened after restart. Re-admitting identical bytes is idempotent, source hashes are verified before writing, and manifest paths are confined to the governed textual-source root.

Admitted sentences are now projected into Communications Forensics with their canonical source pointers. Document sentences are explicitly non-temporal: the profile does not invent video timestamps or audiovisual presenter assignments. A changed textual-source manifest invalidates the previously persisted communication profile so the next hydration includes the new sources.

The Communications Forensics UI now provides governed direct-text and `.txt` admission, lists admitted sources after restart, and refreshes the communication profile after admission. Timed video/audio transcript contributions retain their real source-time links; non-temporal text displays Unicode character ranges and does not seek the media player.

Still not delivered in this slice: reciprocal click navigation from the profile to a document viewer, topic inference or analyst codebook workflows, and parsers beyond direct Unicode and plain text.

PDF and DOCX should follow after stable text pointers work; CSV/TSV and XLSX require table/cell locators; safe XML requires entity and network expansion to be disabled; scanned PDFs require a governed OCR path; legacy DOC should use a sandboxed converter.

## Speaker, Narrative Agent and scene topic aggregates

Keep three separate measures:

- `speaker_topic`: topics in contributions attributed to an observed or resolved speaker.
- `narrative_agent_topic`: topics associated with an explicitly referenced Datascene Narrative Agent.
- `scene_topic`: topics occurring within a governed scene boundary.

They must not be collapsed. A speaker may narrate, quote another character, dub a character, portray multiple characters, or remain unidentified. Conversely, a character may be discussed or depicted without speaking.

Version 0.1.1 therefore adds:

- `occurrence.narrative_agent_ids[]` for source-located topic assignments;
- `aggregate.metric = narrative_agent_topic`;
- `aggregate.narrative_agent_id`;
- metric-specific requirements for `speaker_id`, `narrative_agent_id`, or `scene_id`, plus at least one `topic_id`;
- a runtime rule requiring canonical Master Schema resolution and a governed speaker-to-character, appearance-to-character, or narrative-entity attribution.

A Narrative Agent reference must never be inferred from a speaker label, a matching display name, or voice similarity. Narrative Agent links enter this aggregate only through an explicit governed reference.

## Communications Forensics navigation

`Topic model` is a first-class Communications Forensics subdropdown. To keep the lens inspectable without flattening its distinct regimes, it owns four child dropdowns: `Corpus and method`, `Topic candidates`, `Speaker, Narrative Agent and scene topics`, and `Scientific limitations`. Candidate occurrences retain governed source pointers: timed transcript and media records seek to source time, while non-temporal document records display their text ranges without pretending that they have timestamps.

## Current practical file support

Communication Forensics operates on video-analysis artifacts such as transcript, OCR, audio/prosody, scenes, narrative data, meaning data, and analyst corrections. It now also accepts governed direct Unicode and plain-text sources through the canonical-text admission boundary; this is not yet a generalized document-corpus facility.

- Main upload: video formats only.
- Reference storage: PDF, DOC/DOCX, images, and audio can be attached, but their text is not extracted into Communication Forensics. TXT becomes analytical input only through the new governed admission routes; merely attaching a TXT reference does not admit it.
- XML: not currently accepted as a communication source.
- CSV/TSV/XLS/XLSX: not currently accepted as generalized communication sources.

Document ingestion should use security preflight, immutable hashes and versions, parser provenance, bounded decompression, MIME validation, macro rejection, disabled XML external entities, no spreadsheet formula execution, and quarantining of unsafe inputs before canonicalization.

## Schema hardening still recommended

1. Reconcile `asset_version_id` and `source_version_id` naming.
2. Add table/cell and page-region locators.
3. Define cross-runtime Unicode offset handling; JavaScript UTF-16 indices are not Unicode code-point offsets.
4. Enforce identifier uniqueness and reference integrity in a semantic validator; JSON Schema `uniqueItems` is insufficient for record IDs.
5. Extend topic method vocabulary only when corresponding deterministic or model-backed implementations exist.
6. Require real investigation and corpus services rather than placeholder identifiers.
7. Preserve the distinction between “the source discusses/asserts X” and “X is factually true.”
