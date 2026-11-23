# Datascene forensic perspective and analyst provenance contract

Date: 2026-11-20

## Evidence Table model

Perspective is a scoped analytical assignment, not a property silently baked into evidence. The Evidence Table exposes four orthogonal dimensions:

| Dimension | Values |
| --- | --- |
| Enunciative person | first person, second person, third person |
| Analytical scale | micro, meso, macro |
| Relational orientation | intrinsic, social |
| Expression status | implicit, explicit |

The table must support filtering, grouping and comparison across each dimension independently. A record may have only the dimensions justified by its evidence; absence of an assignment remains visible and must not be filled by a UI default.

Each assignment preserves its ontology URI, authority, analyst ID when analyst-authored, evidence references and rationale. `intrinsic` and `implicit` require an explicit rationale. Intrinsic perspective does not claim access to private mental state, while implicit perspective must not render as explicit source fact.

## Analyst provenance

`analyst_id` is a stable governed identifier, not a display name. It is required for analyst-created perspective assignments and is included in the forensic investigation projection boundary. Canonical analyst decisions and corrections must ultimately carry the same typed analyst reference; legacy records without it require an explicit migration state rather than the fabricated value `analyst`.

Display names, organizational roles and credentials belong to a separately governed analyst registry. Exports may pseudonymize the display layer while preserving a stable audit reference according to access policy.

## Visual coordinates

Visual evidence requires a source-bound spatial anchor. Normalized coordinates must remain inside `[0,1]`; pixel coordinates require source-frame width and height. Frame index, source version and temporal scope remain part of traceback. Board-layout coordinates are separate UI state and never substitute for source visual coordinates.
