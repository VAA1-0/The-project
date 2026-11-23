# Datascene WhisperX transcript A/B experiment contract

Date: 2026-11-19

## Decision

Datascene may evaluate WhisperX `large-v3` with faster-whisper as an additive candidate provider. It does not replace Datascene's present transcript architecture, source-clock authority, correction ledger, or manual-review authority.

The first deliverable is a controlled A/B experiment on the same 16 kHz mono PCM extraction. Neither system grades itself. Both outputs are measured against the same human-reviewed reference and the experiment records the source-audio fingerprint.

## Governed transcript layers

| Layer | Contract |
| --- | --- |
| Raw transcript | Immutable provider output, stored with its own fingerprint. |
| Aligned transcript | Immutable language-specific alignment and speaker association, stored separately from raw ASR. |
| Normalized transcript | NFC, whitespace and punctuation-safe projection; no filler removal or grammatical rewriting. |
| Reviewed transcript | Human-authoritative correction layer. It overrides downstream text derivatives without altering raw evidence. |
| Derived transcript | Words, sentences, turns, topic passages, POS, NER and Narrative Agent speech evidence regenerated from the reviewed layer when present. |

The verbatim evidence transcript remains separate from a reading transcript. A reading transcript may later offer optional filler suppression or editorial smoothing, but it must be labelled as a projection and can never replace evidence.

## Candidate pipeline

1. Extract mono, signed 16-bit PCM audio at 16 kHz and fingerprint that artifact.
2. Run WhisperX `large-v3` through faster-whisper.
3. Record whether language was detected automatically or fixed in Analysis Setup, plus detected language confidence when the provider exposes it.
4. Run the language-specific alignment model and preserve model identifier and revision.
5. Run the qualified diarization provider and preserve its model identifier, revision, confidence and limitations.
6. Assign aligned words to diarized speakers while retaining both word timing and diarization evidence.
7. Construct utterance samples.
8. Derive words, sentences, speaker turns, topic passages and Narrative Agent speech evidence from the highest-authority transcript layer.
9. Persist raw and aligned results as different artifacts.
10. Invalidate and regenerate all text derivatives after manual correction.

## Measurements

- Word-error rate uses lexical insertions, deletions and substitutions against the reviewed reference.
- Timestamp error is the mean absolute start/end boundary error for exactly matched words. Interpolated timing must be marked and must not be represented as measured alignment.
- Speaker-attribution error compares speaker labels only where both the reviewed reference and hypothesis identify a speaker.
- Correction workload reports observed lexical edits and speaker reassignments. Analyst minutes remain unavailable until interaction receipts measure them; the system must not invent elapsed effort.

The report stores fingerprints for baseline, candidate, reviewed reference and source audio. The candidate has no automatic promotion path.

## Runtime and licensing gate

The evaluation and governance contract is operational independently of the candidate runtime. Running WhisperX still requires a separately qualified environment containing WhisperX, faster-whisper, ffmpeg, an alignment model for the selected language, and a diarization provider. Model weights and diarization/alignment dependencies must be checked individually for redistribution, access-token, consent and Datascene licence-policy compatibility. Runtime readiness must say `not_installed` rather than implying an experiment ran.

## Acceptance evidence

- Unit tests cover WER, timing error, speaker-attribution error, workload counts, immutable layers, manual authority, non-promotion and conservative normalization.
- The API rejects experiments without a human-reviewed reference or source-audio fingerprint.
- The API persists the report and governed layers separately and records a non-promoting experiment receipt.
- A scientific result is complete only after the same-audio candidate has actually run and its report has been reviewed; passing contract tests alone is not evidence that WhisperX improved the transcript.
