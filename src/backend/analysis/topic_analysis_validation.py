"""Non-writing validation boundary for Communications Topic Analysis payloads.

JSON Schema owns record shape.  These checks cover local identity, reference,
range, segmentation, and entity-topic invariants that JSON Schema cannot fully
express.  Validation never persists, promotes, or publishes analytical data.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Mapping


SCHEMA_VERSION = "0.1.1"
SCHEMA_PATH = (
    Path(__file__).resolve().parents[3]
    / "docs"
    / "schemas"
    / "Datascene_Topic_Analysis_Lens_0.1.1.schema.json"
)

_ID_COLLECTIONS = (
    "pointers",
    "segmentations",
    "units",
    "runs",
    "unit_links",
    "boundary_candidates",
    "coverage",
    "excerpts",
    "lexical_observations",
    "topic_candidates",
    "topics",
    "occurrences",
    "aggregates",
    "transitions",
    "findings",
    "decision_receipts",
    "citation_reviews",
)


@dataclass(frozen=True)
class ValidationIssue:
    code: str
    path: str
    message: str


def load_schema() -> dict[str, Any]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def _issue(code: str, path: str, message: str) -> ValidationIssue:
    return ValidationIssue(code=code, path=path, message=message)


def _records(payload: Mapping[str, Any], collection: str) -> list[Mapping[str, Any]]:
    value = payload.get(collection, [])
    return [record for record in value if isinstance(record, Mapping)] if isinstance(value, list) else []


def _indexes(payload: Mapping[str, Any]) -> dict[str, dict[str, Mapping[str, Any]]]:
    return {
        collection: {
            str(record["id"]): record
            for record in _records(payload, collection)
            if isinstance(record.get("id"), str)
        }
        for collection in _ID_COLLECTIONS
    }


def _check_identity(payload: Mapping[str, Any]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    globally_seen: dict[str, str] = {}
    for collection in _ID_COLLECTIONS:
        for offset, record in enumerate(_records(payload, collection)):
            record_id = record.get("id")
            if not isinstance(record_id, str):
                continue
            path = f"/{collection}/{offset}/id"
            prior = globally_seen.get(record_id)
            if prior:
                issues.append(_issue(
                    "duplicate_identifier",
                    path,
                    f"{record_id!r} is already used at {prior}; local IDs must be globally unique.",
                ))
            else:
                globally_seen[record_id] = path

    source_pairs: set[tuple[str, str]] = set()
    for offset, source in enumerate(_records(payload, "source_refs")):
        pair = (str(source.get("source_id", "")), str(source.get("asset_version_id", "")))
        if pair in source_pairs:
            issues.append(_issue(
                "duplicate_source_version",
                f"/source_refs/{offset}",
                f"Source/version pair {pair!r} is duplicated.",
            ))
        source_pairs.add(pair)
    return issues


def _check_references(payload: Mapping[str, Any], indexes: Mapping[str, Mapping[str, Any]]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    source_ids = {
        source.get("source_id")
        for source in _records(payload, "source_refs")
        if isinstance(source.get("source_id"), str)
    }

    def one(collection: str, offset: int, record: Mapping[str, Any], field: str, target: str) -> None:
        value = record.get(field)
        if isinstance(value, str) and value not in indexes.get(target, {}):
            issues.append(_issue(
                "unresolved_reference",
                f"/{collection}/{offset}/{field}",
                f"{value!r} does not resolve to {target}.",
            ))

    def many(collection: str, offset: int, record: Mapping[str, Any], field: str, target: str) -> None:
        values = record.get(field)
        if not isinstance(values, list):
            return
        for item_offset, value in enumerate(values):
            if isinstance(value, str) and value not in indexes.get(target, {}):
                issues.append(_issue(
                    "unresolved_reference",
                    f"/{collection}/{offset}/{field}/{item_offset}",
                    f"{value!r} does not resolve to {target}.",
                ))

    active = payload.get("active_segmentation_id")
    if isinstance(active, str) and active not in indexes.get("segmentations", {}):
        issues.append(_issue(
            "unresolved_reference", "/active_segmentation_id", f"{active!r} does not resolve to segmentations."
        ))

    for offset, pointer in enumerate(_records(payload, "pointers")):
        source_id = pointer.get("source_id")
        if isinstance(source_id, str) and source_id not in source_ids:
            issues.append(_issue(
                "unresolved_reference", f"/pointers/{offset}/source_id", f"{source_id!r} does not resolve to source_refs."
            ))

    rules = {
        "segmentations": (("run_id", "runs"), ("supersedes_id", "segmentations"), ("decision_receipt_id", "decision_receipts")),
        "units": (("segmentation_id", "segmentations"),),
        "unit_links": (("from_unit_id", "units"), ("to_unit_id", "units"), ("decision_receipt_id", "decision_receipts")),
        "boundary_candidates": (("run_id", "runs"), ("segmentation_id", "segmentations")),
        "runs": (("segmentation_id", "segmentations"),),
        "lexical_observations": (("run_id", "runs"), ("unit_id", "units"), ("excerpt_id", "excerpts")),
        "topic_candidates": (("run_id", "runs"),),
        "occurrences": (("run_id", "runs"), ("candidate_id", "topic_candidates"), ("topic_id", "topics"), ("decision_receipt_id", "decision_receipts"), ("supersedes_id", "occurrences")),
        "coverage": (("run_id", "runs"),),
        "aggregates": (("run_id", "runs"), ("time_bin_pointer_id", "pointers")),
        "transitions": (("run_id", "runs"), ("from_occurrence_id", "occurrences"), ("to_occurrence_id", "occurrences"), ("decision_receipt_id", "decision_receipts")),
        "citation_reviews": (("original_pointer_id", "pointers"), ("replacement_pointer_id", "pointers"), ("decision_receipt_id", "decision_receipts")),
    }
    list_rules = {
        "units": (("pointer_ids", "pointers"),),
        "unit_links": (("pointer_ids", "pointers"),),
        "boundary_candidates": (("left_pointer_ids", "pointers"), ("right_pointer_ids", "pointers")),
        "runs": (("input_pointer_ids", "pointers"), ("upstream_run_ids", "runs")),
        "excerpts": (("pointer_ids", "pointers"), ("left_context_pointer_ids", "pointers"), ("right_context_pointer_ids", "pointers")),
        "lexical_observations": (("pointer_ids", "pointers"),),
        "topic_candidates": (("pointer_ids", "pointers"), ("lexical_observation_ids", "lexical_observations")),
        "topics": (("candidate_ids", "topic_candidates"), ("supersedes_topic_ids", "topics")),
        "occurrences": (("unit_ids", "units"), ("pointer_ids", "pointers"), ("excerpt_ids", "excerpts"), ("lexical_observation_ids", "lexical_observations")),
        "coverage": (("unit_ids", "units"), ("pointer_ids", "pointers")),
        "aggregates": (("coverage_ids", "coverage"), ("included_unit_ids", "units"), ("lexical_observation_ids", "lexical_observations"), ("occurrence_ids", "occurrences"), ("topic_ids", "topics"), ("candidate_ids", "topic_candidates")),
        "transitions": (("pointer_ids", "pointers"), ("intervening_unit_ids", "units")),
        "findings": (("scope_unit_ids", "units"), ("excerpt_ids", "excerpts"), ("aggregate_ids", "aggregates")),
        "citation_reviews": (),
    }
    for collection, fields in rules.items():
        for offset, record in enumerate(_records(payload, collection)):
            for field, target in fields:
                one(collection, offset, record, field, target)
    for collection, fields in list_rules.items():
        for offset, record in enumerate(_records(payload, collection)):
            for field, target in fields:
                many(collection, offset, record, field, target)
    return issues


def _check_ranges(payload: Mapping[str, Any]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    for offset, pointer in enumerate(_records(payload, "pointers")):
        text_range = pointer.get("text_range")
        if isinstance(text_range, Mapping):
            start, end = text_range.get("start_char"), text_range.get("end_char")
            if isinstance(start, int) and isinstance(end, int) and end <= start:
                issues.append(_issue(
                    "invalid_half_open_range",
                    f"/pointers/{offset}/text_range",
                    "end_char must be greater than start_char for a nonempty half-open range.",
                ))
        span = pointer.get("span")
        if isinstance(span, Mapping):
            start, end = span.get("start_ms"), span.get("end_ms")
            if isinstance(start, int) and isinstance(end, int) and end < start:
                issues.append(_issue(
                    "reversed_time_range", f"/pointers/{offset}/span", "end_ms must not precede start_ms."
                ))
    return issues


def _check_entity_aggregates(payload: Mapping[str, Any]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    occurrences = {
        occurrence.get("id"): occurrence
        for occurrence in _records(payload, "occurrences")
        if isinstance(occurrence.get("id"), str)
    }
    dimensions = {
        "speaker_topic": ("speaker_id", "speaker_ids"),
        "narrative_agent_topic": ("narrative_agent_id", "narrative_agent_ids"),
        "scene_topic": ("scene_id", "scene_ids"),
    }
    for offset, aggregate in enumerate(_records(payload, "aggregates")):
        mapping = dimensions.get(aggregate.get("metric"))
        if not mapping:
            continue
        singular, plural = mapping
        subject_id = aggregate.get(singular)
        for occurrence_id in aggregate.get("occurrence_ids", []):
            occurrence = occurrences.get(occurrence_id)
            if occurrence is not None and subject_id not in occurrence.get(plural, []):
                issues.append(_issue(
                    "aggregate_membership_mismatch",
                    f"/aggregates/{offset}/occurrence_ids",
                    f"Occurrence {occurrence_id!r} does not carry {singular} {subject_id!r}.",
                ))
    return issues


def validate_semantics(payload: Mapping[str, Any]) -> list[ValidationIssue]:
    indexes = _indexes(payload)
    return sorted(
        _check_identity(payload)
        + _check_references(payload, indexes)
        + _check_ranges(payload)
        + _check_entity_aggregates(payload),
        key=lambda issue: (issue.path, issue.code, issue.message),
    )


def validate_topic_analysis(payload: Any, *, expected_analysis_id: str | None = None) -> dict[str, Any]:
    structural: list[ValidationIssue] = []
    if not isinstance(payload, Mapping):
        structural.append(_issue("schema_validation", "/", "Payload must be a JSON object."))
    else:
        try:
            from jsonschema import Draft202012Validator, FormatChecker
        except ImportError as exc:  # fail closed rather than silently weakening validation
            raise RuntimeError("Topic Analysis validation requires jsonschema[format]==4.23.0") from exc
        validator = Draft202012Validator(load_schema(), format_checker=FormatChecker())
        for error in sorted(validator.iter_errors(payload), key=lambda item: list(item.absolute_path)):
            path = "/" + "/".join(str(part) for part in error.absolute_path)
            structural.append(_issue("schema_validation", path, error.message))

    semantic = validate_semantics(payload) if isinstance(payload, Mapping) and not structural else []
    if isinstance(payload, Mapping) and expected_analysis_id is not None and payload.get("analysis_id") != expected_analysis_id:
        semantic.append(_issue(
            "analysis_boundary_mismatch",
            "/analysis_id",
            f"Payload analysis_id must equal route analysis_id {expected_analysis_id!r}.",
        ))
    issues = structural + sorted(semantic, key=lambda issue: (issue.path, issue.code, issue.message))
    return {
        "schema": "datascene.communication.topic_analysis.validation.v1",
        "schema_version": SCHEMA_VERSION,
        "valid": not issues,
        "structural_valid": not structural,
        "semantic_valid": not semantic,
        "non_writing": True,
        "issues": [asdict(issue) for issue in issues],
    }
