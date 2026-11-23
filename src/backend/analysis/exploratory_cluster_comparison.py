"""Project-bound comparison of governed exploratory cluster accounts."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Iterable, Mapping


SCHEMA = "vaa1.exploratory_cluster_video_comparison.v1"


def _family(schema: str) -> str:
    value = schema.lower()
    if "object" in value:
        return "object"
    if "audio" in value or "speaker" in value or "foley" in value:
        return "audio"
    if "visual" in value or "face" in value or "identity" in value:
        return "visual_identity"
    if "text" in value or "transcript" in value or "lexical" in value:
        return "textual"
    return "other"


def _count_members(decision: Mapping[str, Any]) -> int:
    governance = decision.get("governance_status") if isinstance(decision.get("governance_status"), dict) else {}
    for key in ("member_track_ids", "member_ids", "evidence_ids", "source_refs"):
        values = governance.get(key)
        if isinstance(values, list) and values:
            return len({str(value) for value in values})
    return 1


def _member_refs(decision: Mapping[str, Any]) -> list[str]:
    governance = decision.get("governance_status") if isinstance(decision.get("governance_status"), dict) else {}
    refs: list[str] = []
    for key in ("member_track_ids", "member_ids", "evidence_ids", "source_refs"):
        values = governance.get(key)
        if isinstance(values, list):
            refs.extend(str(value) for value in values if str(value))
    return sorted(set(refs))


def _state(decision: Mapping[str, Any]) -> str:
    value = str(decision.get("decision") or "candidate").lower()
    if value in {"confirmed", "accepted", "mature"}:
        return "mature"
    if value in {"canceled", "cancelled", "rejected", "dropped", "excluded"}:
        return "excluded"
    return "candidate"


def _source_interval(decision: Mapping[str, Any]) -> dict[str, float] | None:
    """Return an explicit governed source interval; never manufacture time zero."""
    governance = decision.get("governance_status") if isinstance(decision.get("governance_status"), dict) else {}
    candidates = [decision, governance]
    for container in candidates:
        interval = container.get("source_interval") if isinstance(container.get("source_interval"), dict) else {}
        start = interval.get("start", interval.get("start_seconds"))
        end = interval.get("end", interval.get("end_seconds"))
        if start is None:
            start = container.get("start_seconds", container.get("timestamp_seconds"))
        if end is None:
            end = container.get("end_seconds", start)
        try:
            if start is not None:
                return {"start": float(start), "end": float(end if end is not None else start)}
        except (TypeError, ValueError):
            continue
    return None


def build_video_cluster_account(record: Mapping[str, Any]) -> dict[str, Any]:
    corrections = record.get("annotation_corrections") if isinstance(record.get("annotation_corrections"), dict) else {}
    decisions = corrections.get("proliferation_decisions") if isinstance(corrections.get("proliferation_decisions"), list) else []
    families: dict[str, dict[str, Any]] = {}
    for decision in decisions:
        if not isinstance(decision, dict):
            continue
        governance = decision.get("governance_status") if isinstance(decision.get("governance_status"), dict) else {}
        schema = str(governance.get("schema") or "")
        if "cluster" not in schema.lower():
            continue
        family = _family(schema)
        row = families.setdefault(family, {
            "family": family,
            "cluster_count": 0,
            "mature_members": 0,
            "candidate_members": 0,
            "excluded_members": 0,
            "labels": [],
            "providers": [],
            "decision_refs": [],
            "source_intervals": [],
            "member_refs": [],
        })
        member_count = _count_members(decision)
        state = _state(decision)
        row["cluster_count"] += 1
        row[f"{state}_members"] += member_count
        label = str(decision.get("applied_label") or decision.get("candidate_label") or decision.get("cluster_key") or "unnamed cluster")
        row["labels"].append(label)
        provider = str(governance.get("provider") or governance.get("method") or schema)
        row["providers"].append(provider)
        row["decision_refs"].append(str(decision.get("decision_id") or decision.get("candidate_id") or label))
        row["member_refs"].extend(_member_refs(decision))
        interval = _source_interval(decision)
        if interval is not None:
            row["source_intervals"].append(interval)
    for row in families.values():
        row["labels"] = sorted(set(row["labels"]))
        row["providers"] = sorted(set(row["providers"]))
        row["decision_refs"] = sorted(set(row["decision_refs"]))
        row["member_refs"] = sorted(set(row["member_refs"]))
        row["source_intervals"] = sorted(
            row["source_intervals"], key=lambda interval: (interval["start"], interval["end"]),
        )
        row["representative_source_interval"] = row["source_intervals"][0] if row["source_intervals"] else None
        row["denominator"] = row["mature_members"] + row["candidate_members"] + row["excluded_members"]
    return {
        "analysis_id": str(record.get("analysis_id") or record.get("id") or ""),
        "project_id": str(record.get("project_id") or ""),
        "source_name": str(record.get("original_filename") or record.get("filename") or "unnamed source"),
        "source_clock": "source_media.clock",
        "source_fingerprint": record.get("source_media_fingerprint") or record.get("source_fingerprint"),
        "annotation_revision": record.get("annotations_revision") or record.get("annotation_corrections_revision") or 0,
        "correction_generation": corrections.get("correction_generation"),
        "families": [families[key] for key in sorted(families)],
    }


def build_video_cluster_comparison(
    records: Iterable[Mapping[str, Any]],
    *,
    project_id: str,
    analysis_ids: Iterable[str],
) -> dict[str, Any]:
    selected = list(dict.fromkeys(str(value) for value in analysis_ids if str(value)))
    if len(selected) < 2:
        raise ValueError("At least two explicitly selected analyses are required")
    by_id = {str(record.get("analysis_id") or record.get("id") or ""): record for record in records}
    missing = [analysis_id for analysis_id in selected if analysis_id not in by_id]
    if missing:
        raise ValueError(f"Selected analyses are unavailable: {', '.join(missing)}")
    foreign = [analysis_id for analysis_id in selected if str(by_id[analysis_id].get("project_id") or "") != project_id]
    if foreign:
        raise ValueError(f"Project boundary violation for analyses: {', '.join(foreign)}")
    accounts = [build_video_cluster_account(by_id[analysis_id]) for analysis_id in selected]
    families = sorted({row["family"] for account in accounts for row in account["families"]})
    matrix = []
    for account in accounts:
        indexed = {row["family"]: row for row in account["families"]}
        matrix.append({
            "analysis_id": account["analysis_id"],
            "source_name": account["source_name"],
            "cells": [indexed.get(family) or {
                "family": family,
                "state": "missing",
                "cluster_count": None,
                "mature_members": None,
                "candidate_members": None,
                "excluded_members": None,
                "denominator": None,
                "labels": [],
                "providers": [],
                "decision_refs": [],
                "source_intervals": [],
                "representative_source_interval": None,
                "member_refs": [],
            } for family in families],
        })
    definition = {"project_id": project_id, "analysis_ids": selected, "input_editions": [
        {key: account.get(key) for key in ("analysis_id", "source_fingerprint", "annotation_revision", "correction_generation")}
        for account in accounts
    ]}
    comparison_id = hashlib.sha256(repr(definition).encode("utf-8")).hexdigest()[:20]
    return {
        "schema": SCHEMA,
        "comparison_id": comparison_id,
        "project_id": project_id,
        "analysis_ids": selected,
        "unit_of_analysis": "governed_cluster_member_within_video",
        "nesting": "cluster members nested in governed cluster family, analysis, and project",
        "semantic_equivalence_rule": "No cross-video semantic or ontological equivalence is inferred.",
        "populations": ["mature", "candidate", "excluded", "missing"],
        "families": families,
        "accounts": accounts,
        "matrix": matrix,
        "definition": definition,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
