# Bug report — Communications ignored a user-confirmed Source Media presenter

Date: 2026-11-23
Status: Mitigated in Communications projection; corpus recheck required after runtime refresh

## Incident

The Galaxy Song / Planet Helsinki research video contains user-authored Source
Media annotations naming **PhD Researcher Petteri Laine** and describing the
material as workshop interviews. The Master Schema preserves that source-context
snapshot with `confirmation.authority: user_confirmed` and
`manual_wins: true`.

Communications Forensics nevertheless reported the presenter behind the recurring
questions as unresolved. The source evidence was available and mature; the
consumer simply did not consult it.

## Expected behavior

User-confirmed Source Media data is canonical mature data. It must proliferate
through the saloon doors to the Master Schema and every eligible consumer with
its authority, scope and traceback intact. An automatic consumer may not demote
it to a generic candidate or ignore it in favor of an unresolved automatic
speaker layer.

For this source, the confirmed research-presenter attribution may populate
interviewer-compatible question, greeting and closing turns as **Petteri
Laine**. It must not label interview respondents, background song lyrics, or
every utterance in the file.

## Root cause

The Communications artifact assembly omitted `source_media_metadata`, and the
presenter resolver's maturity ladder ended at transcript, visual and audiovisual
speaker layers. It had no Source Media presenter-role consumer. The earlier
corpus audit therefore counted usable, confirmed metadata as unresolved speaker
coverage.

This was a producer–consumer and maturity-precedence defect, not missing user
data.

## Mitigation

1. Communications now consumes the analysis-bound `source_media_metadata`.
2. A scoped source-context presenter resolver recognizes explicit presenter,
   interviewer, host and researcher attributions.
3. The resolver applies the role only to interviewer-compatible turns.
4. When the Master Schema source snapshot is `user_confirmed`, the presenter is
   projected with:
   - `status: analyst_confirmed`;
   - `authority: explicit_user_confirmation`; and
   - `maturity: mature_source_media_presenter`.
5. The selected source layer and rejected unresolved transcript layer remain in
   traceback.
6. Source Media metadata is included in the Communicational Profile source hash,
   so edits invalidate and regenerate the persisted profile.

## Governance boundary

The mature claim is the confirmed presenter role and its scoped proliferation to
compatible interviewer turns. Dialogue partner, directed addressee, intent and
the respondent's name remain separate claims. They require their own governed
evidence or analyst confirmation.

## Regression coverage

- A source-context researcher is selected for a compatible question.
- The same metadata does not label an answer or background-song statement.
- A Master Schema `user_confirmed` snapshot produces mature presenter authority.
- Lower unresolved automatic layers cannot override the confirmed source role.
- The cross-media dialogue, persistence, correction and abstention suites remain
  green.

## Acceptance check

After runtime refresh, reopen the Galaxy Song Communications Lens and verify:

1. recurring interviewer questions show `Petteri Laine`;
2. traceback selects Source Media user confirmation;
3. answers and song lyrics are not relabelled as Petteri Laine;
4. the Communicational Profile is saved with a new source-version hash; and
5. the mature presenter attribution is visible in associated Master Schema and
   Narrative Agent consumers without another confirmation prompt.
