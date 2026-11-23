from pathlib import Path
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "backend" / "analysis"))

from forensic_lens_projection import ForensicLensError, project_forensic_lens  # noqa: E402


def board():
    return {
        "project_id": "project-a", "workspace_id": "default", "analysis_id": "analysis-a", "revision": 4,
        "evidence": [{"id": "e1", "label": "Car", "modality": "object", "maturity_state": "confirmed", "temporal_scope": {"start": 5.75}, "visual_coordinates": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4}}],
        "claims": [{"id": "c1", "statement": "A car is visible.", "evidence_refs": ["e1"], "maturity_state": "candidate"}],
        "decisions": [{"decision_id": "d1", "claim_id": "c1"}],
    }


def media_artifacts():
    return {
        "source_media_metadata": {"mime_type": "video/mp4", "format_name": "mov,mp4", "video_codec": "h264", "audio_codec": "aac", "width": 1280, "height": 720, "fps": 24.0, "duration_seconds": 155.1, "video_bitrate": 1384261, "audio_bitrate": 127976, "user_annotations": {"title": "Example", "genre": "trailer", "genre_subtype": "spy action", "scope": "short clip", "web_metadata_sources": [{"url": "https://example.test/film", "status": "retrieved", "preference": "supporting", "content_sha256": "abc", "fields": {"production_companies": ["Example Studio"], "production_countries": ["Finland"], "production_years": ["2026"], "release_dates": ["1 January 2026"], "runtime": "120 minutes", "languages": ["Finnish"], "distributors": ["Example Distribution"], "character_roles": [{"actor": "Actor", "character": "Agent"}], "production_crew": [{"person": "Director", "department": "directed by"}]}}]}, "annotation_maturity": {"genre": {"maturity": "manual", "authority": "manual_override", "traceback": {"route": "source_media.manual_metadata_governance"}}}},
        "spatial_tone_scan": {"method": "OpenCV source-frame measurement", "summary": {"mean_brightness": 41.7, "mean_contrast": 42.7, "mean_saturation": 73.8, "mean_luminance_entropy": 5.0, "dominant_tone_distribution": {"dark neutral": 99}}, "samples": [{"timestamp": 0.0, "interval": {"end_seconds": 1.0}, "zones": {"whole_frame": {"dominant_tone": "dark neutral", "brightness": 0.0, "contrast": 0.0, "saturation": 0.0, "luminance_entropy": 0.0}}}]},
        "shot_boundaries": {"method": "PySceneDetect ContentDetector", "summary": {"shot_count": 118, "boundary_count": 117, "mean_shot_duration": 1.31}, "intervals": [{"shot_id": "shot:1", "start": 0.0, "end": 1.9, "duration": 1.9}]},
        "adaptive_visual_scan": {"method": "OpenCV adaptive temporal visual measurement", "summary": {"motion_sample_count": 1501, "transition_candidate_count": 467}},
        "audio_analysis_parity": {"audio_diarization": {"row_count": 35}, "audio_event_intervals": {"row_count": 64}, "audio_prosody": {"row_count": 35}},
        "cinematic_clues": {"shot_size": {"method": "largest visible person detection per sampled frame", "samples": [{"timestamp": 0.5, "label": "medium shot", "person_count": 1, "confidence": 0.9}], "summary": {"dominant_label": "medium shot", "sample_count": 1, "distribution": {"medium shot": 1}}}},
        "mise_en_scene_scene_cards": {"scene_cards": [{"scene_id": "scene:1", "display_title": "Scene 1", "time_interval": {"start_ms": 0, "end_ms": 2000}}]},
        "visual_objects": [{"class_name": "person", "timestamp": 0.5, "bbox": {"x1": 0, "y1": 0, "x2": 400, "y2": 600}}],
        "expression_results": [{"timestamp": 0.5, "expression": "neutral"}],
        "ocr_results": [{"timestamp": 1.0, "text": "TITLE"}],
    }


def test_media_lens_reuses_board_records_and_reports_source_coverage():
    candidates = [
        {"id": "e1", "label": "Car", "modality": "object", "maturity_state": "confirmed", "authority": "analyst_confirmation", "eligibility": "admitted", "temporal_scope": {"start": 5.75}, "visual_coordinates": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4}},
        {"id": "e2", "label": "Car", "modality": "object", "maturity_state": "candidate", "authority": "automatic_detection", "eligibility": "eligible_for_review", "temporal_scope": {"start": 8.0}, "visual_coordinates": {"x": 0.2, "y": 0.2, "width": 0.3, "height": 0.4}},
    ]
    result = project_forensic_lens(board(), lens="media", project_id="project-a", workspace_id="default", analysis_id="analysis-a", candidates=candidates, artifacts=media_artifacts())
    assert result["projection_only"] is True
    assert result["reuse_existing_detections"] is True
    assert result["used_evidence_ids"] == ["e1"]
    assert result["produced_claim_ids"] == ["c1"]
    assert result["decision_receipt_ids"] == ["d1"]
    assert result["summary"]["coordinate_anchored"] == 1
    profile = result["profile"]["media"]
    assert [family["label"] for family in profile["families"]] == ["Media identity", "Technical quality", "Media texture", "Production form", "Cinematic construction", "Audio construction", "Integrity and provenance"]
    assert profile["summary"]["timestamped_observations"] == 4
    media_identity = next(row for row in profile["families"] if row["family_id"] == "media_identity")["observations"]
    genre = next(row for row in media_identity if row["label"] == "Genre")
    assert genre["value"] == "trailer"
    assert genre["authority"] == "manual_override"
    production_company = next(row for row in media_identity if row["label"] == "Production Company")
    assert production_company["value"] == "Example Studio"
    assert production_company["status"] == "retrieved_candidate"
    assert production_company["authority"] == "retrieved_supporting_source"
    production_form = next(row for row in profile["families"] if row["family_id"] == "production_form")["observations"]
    assert next(row for row in production_form if row["label"] == "Live action")["status"] == "candidate"
    assert next(row for row in production_form if row["label"] == "Mixed-media construction")["status"] == "candidate"
    cinematic = next(row for row in profile["families"] if row["family_id"] == "cinematic_construction")["observations"]
    assert next(row for row in cinematic if row["label"] == "Dominant shot size")["value"] == "medium shot"
    assert profile["scene_comparisons"][0]["shot_size_distribution"] == {"medium shot": 1}
    assert result["evidence"][0]["label"] == "Car"


def test_media_lens_hydrates_attributes_before_any_evidence_is_on_board():
    empty = {**board(), "revision": 0, "evidence": [], "claims": [], "decisions": []}
    result = project_forensic_lens(
        empty,
        lens="media",
        project_id="project-a",
        workspace_id="default",
        analysis_id="analysis-a",
        candidates=[{"id": "e2", "label": "Motorcycle", "modality": "object", "maturity_state": "confirmed", "temporal_scope": {"start": 5.75}, "visual_coordinates": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4}}],
        artifacts=media_artifacts(),
    )
    assert result["status"] == "completed"
    assert result["summary"]["evidence"] == 0
    assert result["profile"]["media"]["summary"]["available_fields"] > 0


def test_media_lens_fails_closed_at_project_boundary():
    with pytest.raises(ForensicLensError, match="project_id boundary"):
        project_forensic_lens(board(), lens="media", project_id="project-b", workspace_id="default", analysis_id="analysis-a")


def test_communication_lens_keeps_reported_claims_separate_from_truth():
    artifacts = {
        "dependency_sfl_stage1": {
            "utterances": [
                {
                    "utterance_id": "utt:1", "speaker_id": "speaker:1", "text": "Why would I betray you?",
                    "time_interval": {"start_ms": 1000, "end_ms": 2200},
                    "sfl_lite": {"ideational": {"process_type": "material"}, "interpersonal": {"speech_function": "question", "modality": [{"modal": "would"}]}, "textual": {"sentence_type": "interrogative", "theme_candidate": "Why"}},
                },
                {
                    "utterance_id": "utt:2", "speaker_id": "speaker:2", "text": "So you are not dead.",
                    "time_interval": {"start_ms": 2300, "end_ms": 3400},
                    "sfl_lite": {"ideational": {"process_type": "relational"}, "interpersonal": {"speech_function": "statement", "modality": []}, "textual": {"sentence_type": "declarative", "theme_candidate": "So"}},
                },
            ]
        },
        "audio_prosody": {"cues": [{"start": 1.0}]},
        "ocr_results": [{"timestamp": 1.5, "text": "TITLE"}],
        "active_speaker_synchrony": {"measurements": [{"source_interval": {"start": 0.9, "end": 2.3}, "identity_label": "Speaker One", "probability": 0.84}]},
    }
    result = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)
    profile = result["profile"]["communication"]
    assert profile["schema"] == "datascene.communicational_profile.v1"
    assert profile["ontology"]["pack_id"] == "datascene.forensic.communication"
    assert profile["summary"]["utterances"] == 2
    assert profile["argument_graph"]["nodes"][0]["speech_act"] == "question"
    assert all(node["epistemic_status"] == "reported" for node in profile["argument_graph"]["nodes"])
    assert all(node["truth_status"] == "undetermined" for node in profile["argument_graph"]["nodes"])
    assert profile["argument_graph"]["edges"][0]["independence"] == "shared_source"
    assert profile["utterances"][0]["start"] == 1.0
    assert profile["argument_graph"]["nodes"][0]["presenter"]["label"] == "speaker:1"
    assert profile["records_by_family"]["argument_detection"][1]["text"] == "So you are not dead."
    assert profile["records_by_family"]["speech_acts"][0]["class"] == "question"
    assert profile["records_by_family"]["communicative_action"][0]["class"] == "challenging"
    assert profile["records_by_family"]["sfl"][0]["process_type"] == "material"
    assert {row["class"] for row in profile["records_by_family"]["sfl"]} >= {
        "transitivity · material", "mood · interrogative", "theme / rheme", "modality"
    }
    discourse = profile["records_by_family"]["discourse_relations"][0]
    assert discourse["dialogue_participants"] == ["speaker:1", "speaker:2"]
    assert discourse["text"]["prior_contribution"] == "Why would I betray you?"
    assert discourse["text"]["related_contribution"] == "So you are not dead."


def test_communication_lens_prefers_reviewed_text_and_confirmed_presenter_with_traceback():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [{
            "utterance_id": "utt:corrected", "speaker_id": "UNKNOWN", "text": "Bondar.",
            "time_interval": {"start_ms": 55280, "end_ms": 56320},
            "sfl_lite": {"ideational": {"process_type": "verbal"}, "interpersonal": {"speech_function": "statement", "modality": []}, "textual": {"sentence_type": "declarative", "theme_candidate": "Bondar"}},
        }]},
        "annotation_corrections": {"text_substitutions": [{
            "id": "text:bondar:start:55.28:end:56.32", "raw_value": "Bondar.", "corrected_value": "Bond.",
            "target_start_timestamp": 55.28, "target_end_timestamp": 56.32,
        }]},
        "master_schema": {"speaker_assignment_annotations": [{
            "speaker_label": "James Bond", "interval": {"start_seconds": 55.28, "end_seconds": 56.32},
            "authority": "explicit_user_confirmation", "maturity": "analyst_confirmed", "confirmation_probability": 1.0,
        }]},
        "active_speaker_synchrony": {"measurements": [{
            "source_interval": {"start": 55.28, "end": 56.32}, "identity_label": "Wrong Candidate", "probability": 0.99,
        }]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    for family in ("argument_detection", "speech_acts", "communicative_action", "sfl"):
        row = profile["records_by_family"][family][0]
        assert (row["text"].get("wording") if isinstance(row["text"], dict) else row["text"]) == "Bond."
        assert row["presenter"]["label"] == "James Bond"
        assert row["input_traceback"]["text"]["selected_layer"] == "reviewed_transcript_correction"
        assert "dependency_sfl_stage1" in row["input_traceback"]["text"]["rejected_layers"]
        assert "active_speaker_synchrony" in row["input_traceback"]["presenter"]["rejected_layers"]
    assert profile["records_by_family"]["sfl"][0]["dependency_state"] == "stale_after_reviewed_correction"
    assert len({profile["records_by_family"][family][0]["producer"] for family in ("argument_detection", "speech_acts", "communicative_action", "sfl")}) == 4
    assert profile["maturity_precedence"]["text"][0] == "reviewed_transcript_correction"


def test_communication_lens_canonical_speaker_decision_outranks_other_assignments():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [{"utterance_id": "utt:1", "speaker_id": "aligned speaker", "text": "We all have our secrets.", "time_interval": {"start_ms": 7820, "end_ms": 8920}}]},
        "canonical_decision_ledger": {"decisions": [{"property": "speaker.assignment", "scope": {"start_seconds": 7.82, "end_seconds": 8.92}, "value": "James Bond", "authority": "explicit_user_confirmation", "maturity": "analyst_confirmed", "validity": "current"}]},
        "master_schema": {"speaker_assignment_annotations": [{"speaker_label": "Other person", "interval": {"start_seconds": 7.82, "end_seconds": 8.92}, "authority": "explicit_user_confirmation", "maturity": "analyst_confirmed"}]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    presenter = profile["argument_graph"]["nodes"][0]["presenter"]
    assert presenter["label"] == "James Bond"
    assert presenter["source_artifact"] == "decision_ledger.json"
    assert "master_schema_speaker_assignment" in presenter["rejected_layers"]


def test_communication_lens_applies_mature_row_attribute_corrections():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [{
            "utterance_id": "utt:1", "speaker_id": "James Bond", "text": "We all have our secrets.",
            "time_interval": {"start_ms": 7820, "end_ms": 8920},
        }]},
        "annotation_corrections": {"communication_attribute_corrections": [{
            "id": "communication:argument_detection:utt:1",
            "family_id": "argument_detection", "record_id": "utt:1",
            "values": {"class": "qualified claim", "evidence": "Corrected analytical evidence", "basis": "Analyst-reviewed basis"},
        }]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    row = profile["records_by_family"]["argument_detection"][0]
    assert row["class"] == "qualified claim"
    assert row["text"] == "Corrected analytical evidence"
    assert row["rationale"] == "Analyst-reviewed basis"
    assert row["maturity"] == "mature_user_correction"
    assert row["input_traceback"]["attribute_correction"]["selected_layer"] == "reviewed_communication_attribute"


def test_communication_lens_uses_named_visual_continuity_instead_of_generic_activity_label():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [
            {"utterance_id": "utt:prior", "speaker_id": "UNKNOWN", "text": "Two years.", "time_interval": {"start_ms": 39860, "end_ms": 40300}},
            {"utterance_id": "utt:nomi", "speaker_id": "UNKNOWN", "text": "So stay in your lane.", "time_interval": {"start_ms": 41920, "end_ms": 43180}},
        ]},
        "annotation_corrections": {"manual_visual_annotations": [
            {"id": "nomi:before", "category": "Identification", "subcategory": "Character", "label": "Nomi", "identity_affirmation": "Nomi", "start_seconds": 38.0, "end_seconds": 40.7},
            {"id": "nomi:after", "category": "Identification", "subcategory": "Character", "label": "Nomi", "identity_affirmation": "Nomi", "start_seconds": 43.0, "end_seconds": 45.6},
        ]},
        "active_speaker_synchrony": {"measurements": [{
            "source_interval": {"start": 41.92, "end": 43.18}, "identity_label": "Character present", "probability": 0.99,
        }]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    presenter = profile["records_by_family"]["discourse_relations"][0]["presenter"]
    assert presenter["label"] == "Nomi"
    assert presenter["status"] == "named_visual_continuity_candidate"
    assert presenter["qualification"] == "Named on-screen continuity supports a speaker candidate but is not a confirmed speaker assignment."
    assert "generic_active_speaker_synchrony" in presenter["rejected_layers"]


def test_discourse_relation_recovers_interlocutor_before_repeated_speaker_turns():
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [
            {"utterance_id": "utt:swann", "speaker_id": "Dr. Madeleine Swann", "text": "Why would I betray you?", "time_interval": {"start_ms": 6280, "end_ms": 7380}},
            {"utterance_id": "utt:bond:1", "speaker_id": "James Bond", "text": "We all have our secrets.", "time_interval": {"start_ms": 7820, "end_ms": 8920}},
            {"utterance_id": "utt:bond:2", "speaker_id": "James Bond", "text": "We just didn't get to yours yet.", "time_interval": {"start_ms": 10000, "end_ms": 11200}},
        ]},
        "mise_en_scene_scene_cards": {"scene_cards": [{
            "scene_id": "scene:car-chase", "display_title": "Car chase",
            "time_interval": {"start_ms": 0, "end_ms": 24000},
        }]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    explicit = next(row for row in profile["records_by_family"]["discourse_relations"] if row["class"] == "qualifies")
    assert explicit["dialogue_participants"] == ["Dr. Madeleine Swann", "James Bond"]
    assert explicit["dialogue_context"]["scene_support"][0]["scene_id"] == "scene:car-chase"
    assert explicit["candidate_persistence"] == "communicational_profile.json"


def test_dialogue_candidates_do_not_require_an_explicit_connective():
    artifacts = {"dependency_sfl_stage1": {"utterances": [
        {"utterance_id": "utt:bond", "speaker_id": "James Bond", "text": "You know why I'm here.", "time_interval": {"start_ms": 70000, "end_ms": 71000}},
        {"utterance_id": "utt:blofeld", "speaker_id": "Ernst Stavro Blofeld", "text": "Of course.", "time_interval": {"start_ms": 71600, "end_ms": 72400}},
    ]}}
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    dialogue = next(row for row in profile["records_by_family"]["discourse_relations"] if row["class"] == "dialogue exchange candidate")
    assert dialogue["dialogue_participants"] == ["James Bond", "Ernst Stavro Blofeld"]
    assert dialogue["review_state"] == "candidate"


def test_narrative_construction_projects_concrete_functions_not_framework_names():
    utterance_id = "utt:narrative"
    base_reading = {
        "lens_id": "aristotelian", "lens_label": "Aristotelian",
        "lens_question": "What action, recognition, reversal, or causal movement is suggested?",
        "target": {"target_type": "scene", "target_label_family": "Scene", "time_span": {"start_ms": 7820, "end_ms": 8920}},
        "support_score": 0.69, "maturity_state": "cross_modal_supported",
        "evidence_refs": [{"evidence_id": utterance_id, "evidence_kind": "derived_feature", "authority_level": 20}],
    }
    artifacts = {
        "dependency_sfl_stage1": {"utterances": [{"utterance_id": utterance_id, "speaker_id": "UNKNOWN", "text": "We all have our secrets.", "time_interval": {"start_ms": 7820, "end_ms": 8920}}]},
        "master_schema": {"speaker_assignment_annotations": [{"speaker_label": "James Bond", "interval": {"start_seconds": 7.82, "end_seconds": 8.92}, "authority": "explicit_user_confirmation", "maturity": "analyst_confirmed"}]},
        "narrative_lens_reading": {"readings": [
            {**base_reading, "reading_id": "generic", "claim_label": "foregrounded", "claim_prose": "Aristotelian reading is suggested."},
            {**base_reading, "reading_id": "concrete", "claim_label": "reversal_revelation", "claim_prose": "Aristotelian reading is suggested."},
            {**base_reading, "reading_id": "duplicate", "claim_label": "reversal_revelation", "claim_prose": "Aristotelian reading is suggested.", "target": {**base_reading["target"], "target_label_family": "Episode"}},
        ]},
    }
    profile = project_forensic_lens(board(), lens="communication", project_id="project-a", workspace_id="default", analysis_id="analysis-a", artifacts=artifacts)["profile"]["communication"]
    records = profile["records_by_family"]["narrative_construction"]
    assert len(records) == 1
    assert records[0]["class"] == "reversal or revelation candidate"
    assert records[0]["class"] != "Aristotelian"
    assert records[0]["text"] == "We all have our secrets."
    assert records[0]["presenter"]["label"] == "James Bond"
    assert records[0]["interpretive_framework"] == "Aristotelian"
    assert records[0]["input_traceback"]["narrative"]["framework_role"].startswith("Interpretive framework")
