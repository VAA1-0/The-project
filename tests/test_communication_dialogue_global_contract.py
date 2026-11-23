import pytest

from src.backend.analysis.forensic_lens_projection import project_forensic_lens


def _board(analysis_id="analysis-a"):
    return {
        "schema": "datascene.forensic_evidence_board.v1",
        "project_id": "project-a",
        "workspace_id": "default",
        "analysis_id": analysis_id,
        "evidence": [],
        "claims": [],
        "decisions": [],
    }


def _unit(key, speaker, text, start, end):
    return {
        "utterance_id": key,
        "speaker_id": speaker,
        "text": text,
        "time_interval": {"start_ms": start, "end_ms": end},
    }


@pytest.mark.parametrize(
    ("media_form", "first", "second"),
    [
        ("fiction trailer", "James Bond", "Felix Leiter"),
        ("feature trailer", "James Bond", "Lyutsifer Safin"),
        ("documentary interview", "Interviewer", "Interviewee"),
        ("audio programme", "Host", "Guest"),
    ],
)
def test_dialogue_projection_is_media_form_agnostic(media_form, first, second):
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [
            _unit("turn:1", first, "Can you explain that?", 1000, 1800),
            _unit("turn:2", second, "Yes, this is my answer.", 2200, 3200),
        ]},
        "source_media_metadata": {"declared_media_form": media_form},
    }
    profile = project_forensic_lens(
        _board(), lens="communication", project_id="project-a",
        workspace_id="default", analysis_id="analysis-a", artifacts=artifacts,
    )["profile"]["communication"]
    dialogue = next(row for row in profile["records_by_family"]["discourse_relations"] if row["class"] == "dialogue exchange candidate")
    assert dialogue["dialogue_participants"] == [first, second]
    assert dialogue["constellational_support"]["support_band"] in {"candidate", "strong_candidate"}
    assert dialogue["constellational_support"]["epistemic_ceiling"] == "candidate"
    assert dialogue["candidate_persistence"] == "communicational_profile.json"


def test_dialogue_projection_orders_unsorted_turns_and_tolerates_bad_optional_time():
    artifacts = {"dependency_sfl_stage1": {"utterances": [
        _unit("turn:2", "Speaker B", "Answer.", 2200, 3000),
        _unit("turn:bad", "Speaker C", "Unanchored note.", "not-a-time", "not-a-time"),
        _unit("turn:1", "Speaker A", "Question?", 1000, 1800),
    ]}}
    profile = project_forensic_lens(
        _board(), lens="communication", project_id="project-a",
        workspace_id="default", analysis_id="analysis-a", artifacts=artifacts,
    )["profile"]["communication"]
    assert [row["utterance_id"] for row in profile["utterances"]] == ["turn:1", "turn:2", "turn:bad"]
    assert any(row["dialogue_participants"] == ["Speaker A", "Speaker B"] for row in profile["records_by_family"]["discourse_relations"])


def test_dialogue_projection_abstains_from_self_dialogue_and_long_gap_bridge():
    artifacts = {"dependency_sfl_stage1": {"utterances": [
        _unit("turn:1", "Speaker A", "First.", 1000, 1800),
        _unit("turn:2", "Speaker A", "Second.", 2200, 3000),
        _unit("turn:3", "Speaker B", "Much later.", 30000, 31000),
    ]}}
    profile = project_forensic_lens(
        _board(), lens="communication", project_id="project-a",
        workspace_id="default", analysis_id="analysis-a", artifacts=artifacts,
    )["profile"]["communication"]
    dialogue_rows = [row for row in profile["records_by_family"]["discourse_relations"] if row["class"] == "dialogue exchange candidate"]
    assert dialogue_rows == []


def test_source_context_presenter_metadata_is_scoped_to_interviewer_like_turns():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [
            _unit("question", None, "What are you doing in this universe?", 1000, 2000),
            _unit("answer", None, "I'm trying to exist without hurting anybody.", 2400, 3600),
            _unit("echo", None, "Me?", 4000, 4300),
            _unit("song", None, "The universe itself keeps on expanding.", 5000, 6200),
        ]},
        "source_media_metadata": {"user_annotations": {
            "editor_notes": "Planet Helsinki: PhD Researcher Petteri Laine searching for wisdom.",
            "provenance_notes": "Interviews filmed during a multimodal research workshop.",
        }},
    }
    profile = project_forensic_lens(
        _board(), lens="communication", project_id="project-a",
        workspace_id="default", analysis_id="analysis-a", artifacts=artifacts,
    )["profile"]["communication"]
    by_id = {row["utterance_id"]: row["presenter"] for row in profile["utterances"]}
    assert by_id["question"]["label"] == "Petteri Laine"
    assert by_id["question"]["status"] == "source_context_presenter_candidate"
    assert by_id["answer"]["status"] == "unresolved"
    assert by_id["echo"]["status"] == "unresolved"
    assert by_id["song"]["status"] == "unresolved"


def test_user_confirmed_source_presenter_proliferates_as_mature_data():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [
            _unit("question", None, "What are you doing in this universe?", 1000, 2000),
        ]},
        "source_media_metadata": {"user_annotations": {
            "source_context": "Research video by Petteri Laine.",
        }},
        "master_schema": {"source_context_snapshot": {"confirmation": {
            "authority": "user_confirmed", "source": "source_media_annotations",
        }}},
    }
    profile = project_forensic_lens(
        _board(), lens="communication", project_id="project-a",
        workspace_id="default", analysis_id="analysis-a", artifacts=artifacts,
    )["profile"]["communication"]
    presenter = profile["utterances"][0]["presenter"]
    assert presenter["label"] == "Petteri Laine"
    assert presenter["status"] == "analyst_confirmed"
    assert presenter["authority"] == "explicit_user_confirmation"
    assert presenter["maturity"] == "mature_source_media_presenter"
