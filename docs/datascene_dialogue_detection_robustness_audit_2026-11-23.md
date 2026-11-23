# Datascene dialogue detection — program-level robustness audit

Date: 2026-11-23

## Scope

This audit checks the Communications Forensics dialogue producer as a global
program capability rather than a No Time To Die special case. It covers
source-agnostic projection, constellational support, abstention, persistence,
input freshness and operation over the six saved media analyses in the Bond,
COP30 and Helsinki project.

## Implemented mitigations

- Dialogue construction is independent of filenames, titles, genre and known
  Bond-character lists.
- Utterances are ordered by governed source time before relations are built.
- Malformed or non-finite temporal anchors remain visible but are excluded from
  automatic dialogue inference instead of being coerced into time zero.
- Repeated turns by one presenter cannot create self-dialogue.
- Turns separated by more than ten seconds are not bridged automatically.
- Explicit-connective relations reconstruct the bounded preceding exchange;
  marker-independent presenter changes can create their own dialogue candidate.
- Each candidate stores an economical constellational support vector, score,
  band, epistemic ceiling and qualification.
- The saved Communicational Profile version now hashes transcript/SFL,
  presenter corrections, Master Schema, narrative, multimodal, audiovisual and
  scene-card inputs. An input-layer change therefore produces a new durable
  source version and cannot silently reuse a stale profile receipt.
- The discourse producer version is `discourse_relation_rules.v3`.

## Economical constellation

The routine constellation reuses outputs that already exist:

1. distinct selected presenters;
2. source-time turn continuity;
3. confirmed-presenter count;
4. named visual-continuity support;
5. shared scene-card support; and
6. question/response or bounded person-address wording.

These signals rank review candidates without launching another model. Strong
support does not raise the epistemic ceiling above candidate and does not create
a directed addressee, intent, truth or mature `dialogue_with` relation.

## Automated contract results

The targeted global suite passed **33 tests**. Coverage includes:

- fiction-trailer, feature-trailer, documentary-interview and audio-programme
  fixtures;
- repeated-speaker interlocutor recovery;
- dialogue without lexical connectives;
- reviewed transcript and confirmed presenter precedence;
- unsorted and malformed input handling;
- self-dialogue prevention and long-gap abstention;
- scene-support traceback and automatic candidate persistence; and
- correction, API/UI and Narrative Agent continuity contracts.

## Saved-corpus operational audit

The audit was read-only and used each analysis's own registered artifact paths.

| Media file | Utterances | Discourse records | Dialogue candidates | Unresolved presenters | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| No Time To Die trailer | 35 | 18 | 15 | 9 | Operational |
| Diamonds Are Forever trailer | 57 | 6 | 5 | 23 | Operational |
| Brazil complete | 62 | 8 | 1 | 21 | Operational |
| English Brazil short | 2 | 0 | 0 | 2 | Operational abstention |
| Galaxy Song | 38 | 4 | 0 | 26 | Operational abstention |
| VAA1 working checkpoint | 2 | 1 | 1 | 0 | Operational |

Zero candidates are not classified as failure when the selected presenter layer
is unresolved. The producer correctly abstains rather than manufacturing
participants from transcript adjacency.

## Residual risks and mitigation plan

| Risk | Current safeguard | Next mitigation |
| --- | --- | --- |
| Unresolved presenters reduce dialogue coverage | Explicit abstention and visible presenter traceback | Improve governed speaker assignment and manual correction coverage; rerun profiles automatically after correction |
| Rapid trailer montage can place unrelated turns close in time | Candidate ceiling, scene support, ten-second gap limit | Add shot/scene-boundary contradiction penalties where reliable boundary coverage exists |
| Off-screen dialogue may lack visual co-presence | Visual evidence is supporting, never mandatory | Use confirmed audio speaker turns and scene continuity; retain off-screen qualification |
| Shared scene does not prove addressee | No directed relation is emitted | Add an optional governed addressee producer using vocatives, gaze, response structure and audiovisual synchrony |
| Generic aligned speaker labels may be stable but unnamed | They remain candidate presenters | Proliferate later confirmed aliases through the Master Schema without rewriting source evidence |
| Threshold drift across media forms | Media-form-neutral fixtures and fixed constants | Maintain a labelled cross-media evaluation set and report precision, abstention and correction rate before changing thresholds |

## Operational acceptance rule

The capability is globally operational when every supported media analysis can
build and persist a source-versioned Communicational Profile, emit traceable
candidates where eligible, and explicitly abstain where presenter or timing
evidence is insufficient. Candidate count alone is not an acceptance measure.

The initial audit's Galaxy Song unresolved count exposed a consumer defect:
user-confirmed Source Media presenter data naming Petteri Laine was not consulted.
That defect and its mature-data mitigation are recorded in
[the Source Media presenter bug report](bug_report_2026-11-23_communications_ignored_confirmed_source_presenter.md).
