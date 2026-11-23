# Datascene Communicational Forensics — profile and Argument Graph contract

Date: 2026-11-21
Dialogue-detection contract updated: 2026-11-23

## Delivery boundary

Communicational Forensics consumes corrected transcript, source-timed utterances,
dependency/SFL output, prosody, OCR, multimodal meaning and Narrative Agent
artifacts. It does not create a parallel transcript or treat an uttered proposition
as a verified fact.

The operational profile exposes nine dropdown families: argument detection, speech
acts, communicative action, rhetorical construction, discourse relations, SFL,
narrative construction, comparative narratives and multimodal communication.
Unavailable producers remain explicit capability gaps.

## Ontology reconciliation

The proposed Forensic Ontology 1.1 communication classes are crosswalked to the
governed `datascene.forensic.communication` pack. The provisional example.org URI
is not used in production records.

| Proposed class or scheme | Operational concept / record |
| --- | --- |
| `Utterance` | `datascene.forensic.communication:utterance` |
| `SpeechAct` | `speech_act_candidate` |
| `ArgumentUnit`, `Premise`, `Conclusion` | `argument_unit` plus governed role |
| `ClaimRelation` | `argument_relation` with explicit relation value |
| `DiscourseRelation` | `discourse_relation` |
| Dialogue exchange | `dialogue_exchange` candidate over source-timed turns; it is not a directed addressee assertion |
| `SFLAnnotation` | `sfl_annotation` |
| `NarrativeAccount` | `narrative_account` |
| `EvidencePointer`, `TemporalAnchor` | existing canonical reference and source-time scope |
| `AnalystDecision`, `MaturityAssertion` | existing Evidence Board decision and maturity contracts |

Ontology terms constrain record meaning and epistemic ceilings. They do not
manufacture classifications.

## Argument Graph 1.0

Each node preserves the utterance text, speaker-attribution state, source time,
speech-act candidate, argument role, inference method, review state and the
separate fields `epistemic_status: reported` and `truth_status: undetermined`.

The initial low-cost route recognizes explicit questions and lexical markers for
requests, commands, apologies, refusals, warnings and future commitments. Argument
roles and edges are restricted to explicit connective evidence. Every edge records
shared-source dependency; it cannot be counted as independent corroboration.

Selecting a node or utterance seeks the Global Clock. The graph is a governed
projection over canonical source artifacts and does not duplicate transcript
authority.

## Dialogue detection 1.0

Dialogue detection is an episode-level discourse producer. It must not be
implemented as a side effect of argument-connective detection, and it must not
reduce an exchange to only the two utterances surrounding `so`, `but`,
`because`, or another lexical marker.

The producer operates in two related passes:

1. **Bounded exchange reconstruction.** For an explicit discourse relation, it
   looks back through the continuous source-time turn window. Consecutive turns
   by one presenter do not erase the nearest distinct preceding presenter. For
   example, Swann → Bond → Bond remains a Swann–Bond exchange when the final
   Bond turn contains the relation marker.
2. **Marker-independent dialogue candidates.** A change between attributed
   presenters inside a short, continuous source-time window produces a
   `dialogue_exchange` candidate even when neither line contains a discourse
   connective. This is the path used for exchanges such as Bond–Blofeld,
   Bond–Safin and Bond–Felix Leiter.

Each dialogue record contains:

- the bounded start and end source time;
- prior and related contributions, without replacing reviewed transcript text;
- resolved presenters and the ordered distinct participant set;
- all turns used to reconstruct the bounded context;
- the presenter-layer traceback and maturity state;
- overlapping governed scene-card support when available;
- producer method, qualification, review state and persistence target.

Named visual continuity, scene continuity and cinematic evidence may support
the candidate and help rank alternatives. Co-presence, a shared car or room,
shot/reverse-shot construction, or temporal adjacency does not independently
establish that one person addressed another. The producer therefore emits a
reviewable, probability-bearing candidate rather than `speaks_to`, addressee,
topic, intent, agreement, or truth.

### Economical constellational operation

`datascene.dialogue.constellation.v1` combines already-produced evidence during
profile projection; it does not launch another model. Its routine support vector
contains:

- distinct attributed presenters;
- source-time turn gap and bounded temporal continuity;
- the number of confirmed presenter assignments;
- named visual-continuity support already selected by presenter resolution;
- shared governed scene-card support; and
- a low-cost pragmatic response cue, such as question–answer form or bounded
  first/second-person address.

The vector, numerical support score, support band, selected inputs and
qualification are stored with the candidate. No single signal decides the
result. Presenter change and temporal continuity establish the minimum candidate
route; the remaining signals strengthen ranking and review priority. The
epistemic ceiling remains `candidate` regardless of score.

This is the Datascene constellational principle in economical action: reuse
governed transcript, presenter, scene and visual products before requesting new
computation. More expensive face-direction, gaze, lip-motion, shot/reverse-shot,
spatial-audio and semantic addressee models are optional enrichments and must
report their own coverage, method and failure states.

### Maturity and persistence

Generated dialogue records are saved automatically with the
Communicational Profile in `communicational_profile.json`; human confirmation
is not required for candidate persistence. Their default state is
`review_state: candidate`, `epistemic_status: inferred`, and
`independence: shared_source`.

Confirmed speaker assignments and reviewed transcript wording outrank aligned
or audiovisual candidates before dialogue reconstruction. An analyst correction
may mature the bounded relation and proliferate through the Master Schema and
associated consumers. Automatic regeneration may update a candidate when its
inputs change, but must not overwrite a mature user correction.

### Failure and abstention rules

- Do not emit a participant name when its selected presenter layer is unresolved.
- Do not represent repeated turns by the same presenter as self-dialogue.
- Do not bridge a long source-time gap merely because the same people recur.
- Do not turn visual presence into speaker attribution or a directed addressee.
- Do not use a generic label such as `Character present` as a named participant.
- Preserve alternative and rejected presenter layers in traceback.

Minimum regression coverage includes repeated-speaker turns retaining the prior
interlocutor, marker-independent exchanges, reviewed wording precedence,
confirmed presenter precedence, unresolved-speaker abstention, scene-support
traceback, automatic save/reopen, correction proliferation, unsorted/malformed
turn tolerance, long-gap abstention, self-dialogue prevention, and operation
across fiction, documentary, audio-programme and other supported media forms.

## Datascene panel practice

Communications lens is a closed top-level dropdown. Every analytical family,
Argument Graph, graph relations and utterance timeline is further contained in its
own dropdown. No graph or table occupies the resting panel unless requested.

## Next backed-up capabilities

- calibrated argument-role and argument-scheme classification;
- governed warrant and backing resolution;
- communicative-action classification with context evidence;
- rhetorical-device producers;
- calibrated discourse-relation classes beyond the delivered bounded dialogue
  and explicit-connective producers;
- SFL appraisal;
- account-level comparative narrative alignment;
- speech-image, gesture-speech, music-speech and edit-speech relations;
- analyst correction and Evidence Board admission directly from graph nodes.
