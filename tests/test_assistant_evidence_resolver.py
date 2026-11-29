from src.backend.analysis.assistant_evidence_resolver import resolve_explicit_evidence


def test_resolver_accepts_only_explicit_in_scope_revision_matched_contents() -> None:
    result = resolve_explicit_evidence(
        analysis_id="a1",
        scope={"level": "selection", "analysis_id": "a1", "start_seconds": 2, "end_seconds": 8},
        source_revision="r3",
        attachment_refs=["node:n1", "edge:e1"],
        attachment_records=[
            {"ref": "node:n1", "kind": "node", "label": "Claim", "content": "Governed node content", "analysisId": "a1", "sourceRevision": "r3", "startSeconds": 3, "endSeconds": 4, "tracebackRecordIds": ["tb1"], "evidenceAuthority": "analyst_confirmed"},
            {"ref": "edge:e1", "kind": "edge", "content": "Wrong revision", "analysisId": "a1", "sourceRevision": "r2", "startSeconds": 3, "endSeconds": 4},
            {"ref": "node:unattached", "content": "Must not leak", "analysisId": "a1"},
        ],
    )
    assert [item["ref"] for item in result["resolved_records"]] == ["node:n1"]
    assert result["resolved_records"][0]["traceback_record_ids"] == ["tb1"]
    assert result["resolved_records"][0]["evidence_authority"] == "analyst_confirmed"
    assert result["resolution_receipt"]["scope_widened"] is False
    assert result["resolution_receipt"]["adjacent_records_loaded"] is False
    assert {item["ref"] for item in result["refused_records"]} == {"edge:e1", "node:unattached"}


def test_resolver_rejects_cross_analysis_and_out_of_range_records() -> None:
    result = resolve_explicit_evidence(
        analysis_id="a1", scope={"level": "selection", "start_seconds": 5, "end_seconds": 10}, source_revision="r1",
        attachment_refs=["evidence:foreign", "evidence:wide"],
        attachment_records=[
            {"ref": "evidence:foreign", "content": "x", "analysisId": "a2"},
            {"ref": "evidence:wide", "content": "y", "analysisId": "a1", "startSeconds": 4, "endSeconds": 9},
        ],
    )
    assert result["resolved_records"] == []
    assert result["resolution_receipt"]["refused_record_count"] == 2
