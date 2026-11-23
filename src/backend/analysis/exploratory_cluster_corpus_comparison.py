"""Immutable corpus editions and corpus-to-corpus governed cluster comparison."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Iterable, Mapping

from .exploratory_cluster_comparison import build_video_cluster_account

EDITION_SCHEMA = "vaa1.exploratory_cluster_corpus_edition.v1"
COMPARISON_SCHEMA = "vaa1.exploratory_cluster_corpus_comparison.v1"
PORTABLE_SCHEMA = "vaa1.exploratory_cluster_corpus_comparison_portable.v1"
DIAGNOSTIC_SCHEMA = "vaa1.exploratory_cluster_comparison_diagnostic.v1"


def _identity(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()[:20]


def _measurement_envelope(contributors: list[dict[str, Any]], video_denominator: int, *, stale: bool) -> dict[str, Any]:
    clusters = sum(int(value.get("cluster_count") or 0) for value in contributors)
    mature = sum(int(value.get("mature_members") or 0) for value in contributors)
    candidate = sum(int(value.get("candidate_members") or 0) for value in contributors)
    excluded = sum(int(value.get("excluded_members") or 0) for value in contributors)
    member_denominator = mature + candidate + excluded
    intervals = [interval for value in contributors for interval in value.get("source_intervals", []) if isinstance(interval, dict) and interval.get("start") is not None]
    eligible_status = "recompute_required" if stale else "computed"
    return {
        "schema": "vaa1.exploratory_cluster_comparison_measurements.v1",
        "method": "descriptive_governed_cluster_account_v1", "version": "1.0.0",
        "unit_of_analysis": "governed_cluster_member_within_video",
        "nesting": "members within family within video within corpus edition",
        "accepted_evidence": {
            "video_coverage": {"status": eligible_status, "numerator": len(contributors), "denominator": video_denominator, "value": len(contributors) / video_denominator if video_denominator else None},
            "mature_member_share": {"status": eligible_status, "numerator": mature, "denominator": member_denominator, "value": mature / member_denominator if member_denominator else None},
            "recurrence": {"status": eligible_status, "cluster_count": clusters, "contributing_video_denominator": len(contributors), "clusters_per_contributing_video": clusters / len(contributors) if contributors else None},
        },
        "exploratory_candidates": {
            "candidate_share": {"status": eligible_status, "numerator": candidate, "denominator": member_denominator, "value": candidate / member_denominator if member_denominator else None},
        },
        "temporal_distribution": ({"status": eligible_status, "interval_count": len(intervals), "first_start": min(float(value["start"]) for value in intervals), "last_end": max(float(value.get("end", value["start"])) for value in intervals)} if intervals else {"status": "unsupported", "reason": "source_interval_producer_absent"}),
        "unsupported": {
            key: {"status": "unsupported", "reason": "family_contract_or_measurement_producer_absent"}
            for key in ("cohesion", "separation", "spatial_distribution", "exclusivity", "conflict_rate")
        },
        "providers": sorted({provider for value in contributors for provider in value.get("providers", [])}),
    }


def _missing_measurement_envelope(video_denominator: int) -> dict[str, Any]:
    missing = {"status": "missing", "value": None, "denominator": video_denominator}
    return {
        "schema": "vaa1.exploratory_cluster_comparison_measurements.v1",
        "method": "descriptive_governed_cluster_account_v1", "version": "1.0.0",
        "unit_of_analysis": "governed_cluster_member_within_video", "nesting": "members within family within video within corpus edition",
        "accepted_evidence": {"video_coverage": dict(missing), "mature_member_share": dict(missing), "recurrence": dict(missing)},
        "exploratory_candidates": {"candidate_share": dict(missing)},
        "temporal_distribution": {"status": "missing", "reason": "family_population_missing"},
        "unsupported": {key: {"status": "unsupported", "reason": "family_contract_or_measurement_producer_absent"} for key in ("cohesion", "separation", "spatial_distribution", "exclusivity", "conflict_rate")},
        "providers": [],
    }


def _family_diagnostic(family: str, matrix: list[dict[str, Any]]) -> dict[str, Any]:
    """Build an evidence-honest descriptive finding without implying inference or equivalence."""
    cells: list[dict[str, Any]] = []
    for row in matrix:
        cell = next((value for value in row.get("cells", []) if value.get("family") == family), None)
        if cell is None:
            continue
        measures = cell.get("measurements") if isinstance(cell.get("measurements"), dict) else {}
        accepted = measures.get("accepted_evidence") if isinstance(measures.get("accepted_evidence"), dict) else {}
        candidates = measures.get("exploratory_candidates") if isinstance(measures.get("exploratory_candidates"), dict) else {}
        cells.append({
            "edition_id": row.get("edition_id"),
            "title": row.get("title"),
            "family": family,
            "state": cell.get("state"),
            "freshness": cell.get("freshness"),
            "cluster_count": cell.get("cluster_count"),
            "mature_members": cell.get("mature_members"),
            "candidate_members": cell.get("candidate_members"),
            "excluded_members": cell.get("excluded_members"),
            "video_coverage": accepted.get("video_coverage"),
            "mature_member_share": accepted.get("mature_member_share"),
            "candidate_share": candidates.get("candidate_share"),
        })
    usable = [value for value in cells if value.get("state") == "available" and value.get("freshness") != "stale"]
    stale = [str(value.get("edition_id")) for value in cells if value.get("freshness") == "stale"]
    missing = [str(value.get("edition_id")) for value in cells if value.get("state") == "missing"]
    cluster_counts = [int(value.get("cluster_count") or 0) for value in usable]
    finding_status = "descriptive_candidate" if len(usable) >= 2 else "insufficient_comparable_editions"
    if len(usable) >= 2:
        finding_text = (
            f"The governed {family.replace('_', ' ')} accounts range from {min(cluster_counts)} to "
            f"{max(cluster_counts)} clusters across {len(usable)} current corpus editions."
        )
    else:
        finding_text = f"The governed {family.replace('_', ' ')} accounts do not have two current comparable corpus editions."
    return {
        "schema": DIAGNOSTIC_SCHEMA,
        "diagnostic_id": f"cluster-family-diagnostic:{_identity({'family': family, 'cells': cells})}",
        "family": family,
        "status": finding_status,
        "finding": {
            "kind": "descriptive_cross_edition_observation",
            "text": finding_text,
            "unit_of_analysis": "governed_cluster_member_within_video",
            "nesting": "members within family within video within corpus edition",
            "scope": {"edition_ids": [value.get("edition_id") for value in cells], "cell_refs": [f"{value.get('edition_id')}:{family}" for value in cells]},
        },
        "quality": {
            "comparable_edition_count": len(usable),
            "total_edition_count": len(cells),
            "stale_edition_ids": stale,
            "missing_edition_ids": missing,
            "candidate_uncertainty_retained": True,
            "cells": cells,
        },
        "significance": {
            "status": "unsupported",
            "reason": "inferential_population_sampling_model_and_test_not_declared",
            "statement": "No inferential significance claim is made from descriptive cluster accounts.",
        },
        "relevance": {
            "status": "candidate" if len(usable) >= 2 else "insufficient_evidence",
            "basis": "descriptive recurrence, coverage, maturity and candidate uncertainty only",
            "analyst_review_required": True,
        },
        "proposition": {
            "status": "candidate" if len(usable) >= 2 else "withheld",
            "text": f"The selected corpus editions may differ descriptively in governed {family.replace('_', ' ')} cluster recurrence.",
            "semantic_equivalence_granted": False,
            "automatic_maturation": False,
        },
    }


def build_cluster_corpus_edition(records: Iterable[Mapping[str, Any]], *, project_id: str, analysis_ids: Iterable[str], title: str = "") -> dict[str, Any]:
    selected = list(dict.fromkeys(str(value) for value in analysis_ids if str(value)))
    if not selected:
        raise ValueError("At least one explicitly selected analysis is required")
    by_id = {str(record.get("analysis_id") or record.get("id") or ""): record for record in records}
    missing = [value for value in selected if value not in by_id]
    if missing:
        raise ValueError(f"Selected analyses are unavailable: {', '.join(missing)}")
    foreign = [value for value in selected if str(by_id[value].get("project_id") or "") != project_id]
    if foreign:
        raise ValueError(f"Project boundary violation for analyses: {', '.join(foreign)}")
    accounts = [build_video_cluster_account(by_id[value]) for value in selected]
    definition = {"project_id": project_id, "analysis_ids": selected, "input_editions": [
        {key: account.get(key) for key in ("analysis_id", "source_fingerprint", "annotation_revision", "correction_generation")}
        for account in accounts
    ]}
    edition_id = _identity(definition)
    return {
        "schema": EDITION_SCHEMA, "edition_id": edition_id, "project_id": project_id,
        "title": title.strip() or f"Cluster corpus {edition_id[:8]}", "analysis_ids": selected,
        "unit_of_analysis": "governed_cluster_member_within_video",
        "nesting": "members within governed family within video within immutable corpus edition",
        "aggregation_rule": "sum counts only within domain family; retain every contributing video account",
        "weighting": "unweighted governed members; per-video accounts remain available",
        "semantic_equivalence_rule": "Domain-family colocation is not semantic, taxonomic, or ontological equivalence.",
        "video_accounts": accounts, "definition": definition,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


def assess_cluster_corpus_edition_freshness(edition: Mapping[str, Any], records: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """Compare frozen family accounts with current accounts and invalidate only changed cells."""
    by_id = {str(record.get("analysis_id") or record.get("id") or ""): record for record in records}
    affected: list[dict[str, Any]] = []
    newer_inputs: list[str] = []
    missing_inputs: list[str] = []
    family_keys = ("cluster_count", "mature_members", "candidate_members", "excluded_members", "labels", "providers", "decision_refs", "member_refs", "source_intervals")
    for frozen in edition.get("video_accounts", []):
        analysis_id = str(frozen.get("analysis_id") or "")
        record = by_id.get(analysis_id)
        if record is None:
            missing_inputs.append(analysis_id)
            for family in frozen.get("families", []):
                affected.append({"analysis_id": analysis_id, "family": family.get("family"), "reason": "input_missing"})
            continue
        current = build_video_cluster_account(record)
        if current.get("correction_generation") != frozen.get("correction_generation") or current.get("annotation_revision") != frozen.get("annotation_revision"):
            newer_inputs.append(analysis_id)
        frozen_families = {str(value.get("family")): value for value in frozen.get("families", [])}
        current_families = {str(value.get("family")): value for value in current.get("families", [])}
        for family in sorted(set(frozen_families) | set(current_families)):
            left, right = frozen_families.get(family), current_families.get(family)
            # A field introduced by a newer account schema is new disclosure,
            # not evidence that an older immutable edition changed. Compare
            # only fields the frozen account actually declared.
            declared_keys = [key for key in family_keys if left is not None and key in left]
            if left is None or right is None or any(left.get(key) != right.get(key) for key in declared_keys):
                affected.append({"analysis_id": analysis_id, "family": family, "reason": "family_account_changed" if left is not None and right is not None else "family_added_or_removed"})
    status = "input_missing" if missing_inputs else "stale" if affected else "superseded_inputs_equivalent" if newer_inputs else "current"
    return {
        "schema": "vaa1.exploratory_cluster_corpus_freshness.v1", "status": status,
        "affected_cells": affected, "affected_families": sorted({str(value.get("family")) for value in affected}),
        "newer_input_analysis_ids": sorted(set(newer_inputs)), "missing_input_analysis_ids": sorted(set(missing_inputs)),
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "policy": "frozen edition is never mutated; only affected family cells require a new edition",
    }


def build_corpus_cluster_comparison(editions: Iterable[Mapping[str, Any]], *, project_id: str, edition_ids: Iterable[str]) -> dict[str, Any]:
    selected = list(dict.fromkeys(str(value) for value in edition_ids if str(value)))
    if len(selected) < 2:
        raise ValueError("At least two explicitly selected corpus editions are required")
    by_id = {str(value.get("edition_id") or ""): value for value in editions}
    missing = [value for value in selected if value not in by_id]
    if missing:
        raise ValueError(f"Corpus editions are unavailable: {', '.join(missing)}")
    foreign = [value for value in selected if str(by_id[value].get("project_id") or "") != project_id]
    if foreign:
        raise ValueError(f"Project boundary violation for corpus editions: {', '.join(foreign)}")
    chosen = [by_id[value] for value in selected]
    families = sorted({str(family.get("family")) for edition in chosen for account in edition.get("video_accounts", []) for family in account.get("families", [])})
    matrix = []
    for edition in chosen:
        cells = []
        for family in families:
            contributors = []
            for account in edition.get("video_accounts", []):
                row = next((value for value in account.get("families", []) if value.get("family") == family), None)
                if row:
                    contributors.append({"analysis_id": account.get("analysis_id"), "source_name": account.get("source_name"), "source_clock": account.get("source_clock"), **row})
            if not contributors:
                cells.append({"family": family, "state": "missing", "cluster_count": None, "mature_members": None, "candidate_members": None, "excluded_members": None, "video_denominator": len(edition.get("video_accounts", [])), "contributors": [], "freshness": "stale" if family in (edition.get("freshness") or {}).get("affected_families", []) else "current", "freshness_reasons": [value for value in (edition.get("freshness") or {}).get("affected_cells", []) if value.get("family") == family], "measurements": _missing_measurement_envelope(len(edition.get("video_accounts", [])))})
                continue
            cells.append({
                "family": family, "state": "available",
                "cluster_count": sum(int(value.get("cluster_count") or 0) for value in contributors),
                "mature_members": sum(int(value.get("mature_members") or 0) for value in contributors),
                "candidate_members": sum(int(value.get("candidate_members") or 0) for value in contributors),
                "excluded_members": sum(int(value.get("excluded_members") or 0) for value in contributors),
                "video_denominator": len(edition.get("video_accounts", [])), "contributing_videos": len(contributors),
                "providers": sorted({provider for value in contributors for provider in value.get("providers", [])}),
                "contributors": contributors,
                "freshness": "stale" if family in (edition.get("freshness") or {}).get("affected_families", []) else "current",
                "freshness_reasons": [value for value in (edition.get("freshness") or {}).get("affected_cells", []) if value.get("family") == family],
                "unsupported_measures": ["cohesion", "separation", "spatial_distribution", "exclusivity", "conflict_rate"],
            })
            cells[-1]["measurements"] = _measurement_envelope(contributors, len(edition.get("video_accounts", [])), stale=cells[-1]["freshness"] == "stale")
        matrix.append({"edition_id": edition["edition_id"], "title": edition.get("title"), "analysis_ids": edition.get("analysis_ids", []), "freshness": edition.get("freshness"), "cells": cells})
    definition = {"project_id": project_id, "edition_ids": selected, "edition_definitions": [edition.get("definition") for edition in chosen]}
    diagnostics = [_family_diagnostic(family, matrix) for family in families]
    return {
        "schema": COMPARISON_SCHEMA, "comparison_id": _identity(definition), "project_id": project_id,
        "edition_ids": selected, "families": families, "matrix": matrix, "definition": definition,
        "unit_of_analysis": "governed_cluster_member_within_video",
        "nesting": "members within family within video within corpus edition",
        "aggregation_rule": "unweighted sums with video denominators and full contributor retention",
        "semantic_equivalence_rule": "No cross-corpus semantic or ontological equivalence is inferred.",
        "diagnostics": diagnostics,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


def build_portable_corpus_comparison_bundle(comparison: Mapping[str, Any], editions: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    project_id = str(comparison.get("project_id") or "")
    selected_ids = [str(value) for value in comparison.get("edition_ids", [])]
    by_id = {str(value.get("edition_id") or ""): dict(value) for value in editions}
    selected = [by_id[value] for value in selected_ids if value in by_id]
    if not project_id or len(selected) != len(selected_ids):
        raise ValueError("Portable comparison requires every exact input edition")
    if any(str(value.get("project_id") or "") != project_id for value in selected):
        raise ValueError("Portable comparison cannot cross project boundaries")
    clean_comparison = {key: value for key, value in dict(comparison).items() if key not in {"saved_definition_path"}}
    clean_editions = [{key: value for key, value in edition.items() if key not in {"saved_edition_path", "freshness"}} for edition in selected]
    content = {"project_id": project_id, "comparison": clean_comparison, "editions": clean_editions}
    identity = hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()
    return {"schema": PORTABLE_SCHEMA, "export_id": f"cluster-corpus-export:{identity[:20]}", "content_identity": f"sha256:{identity}", **content}


def validate_portable_corpus_comparison_bundle(bundle: Mapping[str, Any], *, expected_project_id: str) -> dict[str, Any]:
    if bundle.get("schema") != PORTABLE_SCHEMA:
        raise ValueError("Unsupported portable comparison schema")
    content = {key: bundle.get(key) for key in ("project_id", "comparison", "editions")}
    identity = hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()
    if bundle.get("content_identity") != f"sha256:{identity}":
        raise ValueError("Portable comparison integrity check failed")
    if str(content.get("project_id") or "") != expected_project_id:
        raise ValueError("Portable comparison project boundary violation")
    comparison = content.get("comparison") if isinstance(content.get("comparison"), dict) else {}
    editions = content.get("editions") if isinstance(content.get("editions"), list) else []
    edition_ids = [str(value.get("edition_id") or "") for value in editions if isinstance(value, dict)]
    if comparison.get("project_id") != expected_project_id or list(comparison.get("edition_ids") or []) != edition_ids:
        raise ValueError("Portable comparison edition references disagree")
    if any(value.get("schema") != EDITION_SCHEMA or value.get("project_id") != expected_project_id for value in editions):
        raise ValueError("Portable comparison contains an invalid corpus edition")
    rebuilt = build_corpus_cluster_comparison(editions, project_id=expected_project_id, edition_ids=edition_ids)
    if rebuilt.get("comparison_id") != comparison.get("comparison_id") or rebuilt.get("definition") != comparison.get("definition"):
        raise ValueError("Portable comparison cannot reproduce its saved definition")
    return {"schema": "vaa1.exploratory_cluster_corpus_import_receipt.v1", "project_id": expected_project_id, "comparison_id": rebuilt["comparison_id"], "edition_ids": edition_ids, "content_identity": bundle["content_identity"], "bundle": dict(bundle)}
