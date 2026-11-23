import sys
from pathlib import Path

import pytest

SECURITY_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "security"
sys.path.insert(0, str(SECURITY_DIR))

from blind_review import BlindReviewError, blinded_evidence_view, create_blind_review, unblind_review  # noqa: E402


def _admin():
    return {"analyst_id": "analyst:admin", "effective_rights": ["blind_review.manage"]}


def test_blinded_projection_hides_authorship_but_preserves_source_record():
    source = {"evidence_id": "e:1", "analyst_id": "analyst:a", "analyst_name": "A", "claim": "x"}
    review = create_blind_review(project_id="p1", workspace_id="w1", review_id="r1", actor=_admin(), participant_analyst_ids=["analyst:a"], secret="s" * 32)
    projected = blinded_evidence_view(source, review)
    assert projected["reviewer_alias"].startswith("Reviewer-")
    assert "analyst_id" not in projected and "analyst_name" not in projected
    assert source["analyst_id"] == "analyst:a"
    evidence = {"evidence_id": "e:2", "added_by_analyst_id": "analyst:a"}
    assert "added_by_analyst_id" not in blinded_evidence_view(evidence, review)


def test_unblinding_is_authorized_and_reasoned():
    review = create_blind_review(project_id="p1", workspace_id="w1", review_id="r1", actor=_admin(), participant_analyst_ids=[], secret="s" * 32)
    with pytest.raises(BlindReviewError, match="right"):
        unblind_review(review, actor={"analyst_id": "a", "effective_rights": []}, reason="resolve dispute", recorded_at=10)
    updated = unblind_review(review, actor=_admin(), reason="resolve adjudication dispute", recorded_at=10)
    assert updated["status"] == "unblinded"
    assert updated["unblinding_events"][0]["reason"] == "resolve adjudication dispute"
