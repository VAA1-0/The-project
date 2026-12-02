import hashlib
from pathlib import Path

import pytest
import src.backend.analysis.canonical_text_ingestion as text_ingestion

from src.backend.analysis.canonical_text_ingestion import (
    TextIngestionError,
    admit_canonical_text,
    adapter_capabilities,
    canonicalize_text,
    ingest_text_bytes,
    load_admitted_canonical_texts,
    load_text_source_manifest,
    select_adapter,
)
from src.backend.analysis.forensic_lens_projection import build_communication_profile


def _single_page_pdf(text: str = "", *, include_text: bool = True) -> bytes:
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    content = f"BT /F1 18 Tf 72 720 Td ({escaped}) Tj ET".encode() if include_text else b""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    payload = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(payload))
        payload += f"{index} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref_offset = len(payload)
    payload += f"xref\n0 {len(objects) + 1}\n".encode() + b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        payload += f"{offset:010d} 00000 n \n".encode()
    payload += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode()
    return bytes(payload)


def test_capability_registry_distinguishes_operational_and_planned_formats() -> None:
    capabilities = adapter_capabilities()
    states = {adapter["adapter_id"]: adapter["state"] for adapter in capabilities["adapters"]}

    assert capabilities["operational_adapter_ids"] == ["inline_unicode", "plain_text", "pdf"]
    assert states["pdf"] == "operational"
    assert states["wordprocessing"] == "planned"
    assert states["xml"] == "planned"
    assert states["delimited_table"] == "planned"
    assert capabilities["unknown_input_policy"] == "reject_without_guessing"


def test_plain_text_adapter_is_selected_without_claiming_unknown_xyz() -> None:
    assert select_adapter("evidence.txt", "text/plain").adapter_id == "plain_text"
    assert select_adapter("evidence.xyz", "application/octet-stream") is None


def test_utf8_plain_text_gets_stable_unicode_codepoint_pointers() -> None:
    data = "Ångström speaks.\r\n\r\n🙂 replies!".encode("utf-8")
    result = ingest_text_bytes(data, filename="evidence.txt", mime_type="text/plain", source_id="source:1")
    text = result["representation"]["text"]

    assert text == "Ångström speaks.\n\n🙂 replies!"
    assert result["representation"]["offset_unit"] == "unicode_codepoint"
    assert result["representation"]["codepoint_length"] == len(text)
    assert len(result["units"]["paragraphs"]) == 2
    assert len(result["units"]["sentences"]) == 2
    for collection in result["units"].values():
        for unit in collection:
            pointer = unit["pointer"]
            start = pointer["text_range"]["start_char"]
            end = pointer["text_range"]["end_char"]
            excerpt = text[start:end]
            assert excerpt
            assert pointer["content_hash"] == "sha256:" + hashlib.sha256(excerpt.encode("utf-8")).hexdigest()


def test_utf16_requires_and_honors_byte_order_mark() -> None:
    data = "Evidence text.".encode("utf-16")
    result = ingest_text_bytes(data, filename="evidence.txt", mime_type="text/plain", source_id="source:1")

    assert result["source"]["encoding"] == "utf-16"
    assert result["representation"]["text"] == "Evidence text."


def test_born_digital_pdf_extracts_text_with_page_aware_pointers() -> None:
    result = ingest_text_bytes(
        _single_page_pdf("Governed PDF evidence sentence."),
        filename="evidence.pdf",
        mime_type="application/pdf",
        source_id="source:pdf",
    )

    assert result["representation"]["text"] == "Governed PDF evidence sentence."
    assert result["representation"]["page_spans"][0]["extraction_method"] == "embedded_text"
    assert result["source"]["pdf_extraction"]["embedded_text_pages"] == 1
    assert result["source"]["pdf_extraction"]["external_network_access"] is False
    assert result["units"]["sentences"][0]["pointer"]["pdf_page"]["page_number"] == 1


def test_image_only_pdf_uses_qualified_local_ocr(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(text_ingestion, "_ocr_pdf_page", lambda _page: ("OCR derived evidence.", 0.91))
    result = ingest_text_bytes(
        _single_page_pdf(include_text=False),
        filename="scan.pdf",
        mime_type="application/pdf",
        source_id="source:scan",
    )

    assert result["representation"]["text"] == "OCR derived evidence."
    assert result["source"]["encoding"] == "pdf_ocr"
    assert result["source"]["pdf_extraction"]["ocr_engine"] == "easyocr"
    assert result["representation"]["page_spans"][0]["ocr_mean_confidence"] == pytest.approx(0.91)


def test_malformed_pdf_planned_and_unknown_adapters_fail_closed() -> None:
    with pytest.raises(TextIngestionError, match="PDF file signature"):
        ingest_text_bytes(b"not a real PDF", filename="evidence.pdf", mime_type="application/pdf", source_id="source:1")
    with pytest.raises(TextIngestionError, match="not operational"):
        ingest_text_bytes(b"not a document", filename="evidence.docx", mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document", source_id="source:1")
    with pytest.raises(TextIngestionError, match="No textual-input adapter"):
        ingest_text_bytes(b"unknown", filename="evidence.xyz", mime_type="application/octet-stream", source_id="source:1")


def test_extension_and_media_type_conflict_fails_closed() -> None:
    with pytest.raises(TextIngestionError, match="different textual-input adapters"):
        ingest_text_bytes(b"%PDF", filename="evidence.txt", mime_type="application/pdf", source_id="source:1")


def test_legacy_encoding_and_nul_bytes_are_rejected() -> None:
    with pytest.raises(TextIngestionError, match="UTF-8"):
        ingest_text_bytes(b"caf\xe9", filename="evidence.txt", mime_type="text/plain", source_id="source:1")
    with pytest.raises(TextIngestionError, match="NUL bytes"):
        ingest_text_bytes(b"abc\x00def", filename="evidence.txt", mime_type="text/plain", source_id="source:1")


def test_inline_text_is_canonicalized_without_persistence() -> None:
    result = canonicalize_text("Direct input.", source_id="source:inline", title="Inline")

    assert result["source"]["adapter_id"] == "inline_unicode"
    assert result["non_writing"] is True


def test_api_exposes_capabilities_and_two_normalization_routes() -> None:
    source = Path("api_server.py").read_text(encoding="utf-8")

    assert '@app.get("/api/communication/text-input/capabilities"' in source
    assert '@app.post("/api/analysis/{analysis_id}/communication/text-input/normalize"' in source
    assert '@app.post("/api/analysis/{analysis_id}/communication/text-sources/normalize"' in source


def test_admission_persists_governed_artifacts_and_reopens_idempotently(tmp_path: Path) -> None:
    original = "First sentence. Second sentence!".encode("utf-8")
    canonical = ingest_text_bytes(
        original,
        filename="evidence.txt",
        mime_type="text/plain",
        source_id="source:document:1",
    )
    kwargs = {
        "original_bytes": original,
        "original_filename": "evidence.txt",
        "analysis_dir": tmp_path,
        "analysis_id": "analysis-1",
        "project_id": "project-1",
        "workspace_id": "default",
        "admitted_by": "analyst-1",
    }

    first = admit_canonical_text(canonical, **kwargs)
    second = admit_canonical_text(canonical, **kwargs)
    reopened = load_admitted_canonical_texts(
        tmp_path, analysis_id="analysis-1", project_id="project-1", workspace_id="default"
    )

    assert first["status"] == "admitted"
    assert second["status"] == "already_admitted"
    assert len(first["manifest"]["sources"]) == 1
    assert reopened[0]["admission_state"] == "admitted"
    assert reopened[0]["non_writing"] is False
    assert reopened[0]["governed_boundary"]["project_id"] == "project-1"
    for relative_path in first["entry"]["paths"].values():
        assert (tmp_path / relative_path).is_file()


def test_admission_rejects_hash_and_boundary_mismatches(tmp_path: Path) -> None:
    original = b"Governed text."
    canonical = ingest_text_bytes(original, filename="evidence.txt", mime_type="text/plain", source_id="source:1")
    with pytest.raises(TextIngestionError, match="Original bytes"):
        admit_canonical_text(
            canonical,
            original_bytes=b"tampered",
            original_filename="evidence.txt",
            analysis_dir=tmp_path,
            analysis_id="analysis-1",
            project_id="project-1",
            workspace_id="default",
            admitted_by="analyst-1",
        )
    admit_canonical_text(
        canonical,
        original_bytes=original,
        original_filename="evidence.txt",
        analysis_dir=tmp_path,
        analysis_id="analysis-1",
        project_id="project-1",
        workspace_id="default",
        admitted_by="analyst-1",
    )
    with pytest.raises(TextIngestionError, match="different project boundary"):
        load_text_source_manifest(
            tmp_path, analysis_id="analysis-1", project_id="foreign-project", workspace_id="default"
        )


def test_admitted_document_sentences_enter_communication_profile_without_fake_time() -> None:
    canonical = canonicalize_text("Alpha claim. Beta question?", source_id="source:inline", title="Inline")
    canonical["non_writing"] = False
    canonical["admission_state"] = "admitted"

    profile = build_communication_profile({"canonical_text_sources": [canonical]})

    assert profile["summary"]["utterances"] == 2
    assert [row["text"] for row in profile["utterances"]] == ["Alpha claim.", "Beta question?"]
    assert all(row["temporal_anchor_valid"] is False for row in profile["utterances"])
    assert all(row["source_pointer"]["text_range"] for row in profile["utterances"])
    assert all(row["source_artifact"] == "canonical_text.json" for row in profile["utterances"])


def test_api_exposes_governed_admission_and_reopen_routes() -> None:
    source = Path("api_server.py").read_text(encoding="utf-8")

    assert '@app.post("/api/analysis/{analysis_id}/communication/text-input/admit"' in source
    assert '@app.post("/api/analysis/{analysis_id}/communication/text-sources/admit"' in source
    assert '@app.get("/api/analysis/{analysis_id}/communication/text-sources"' in source
    assert 'require_right(member, "analysis.run")' in source
    assert '"canonical_text_sources": artifacts["canonical_text_sources"]' in source


def test_communications_ui_admits_text_and_distinguishes_time_from_text_ranges() -> None:
    source = Path("src/frontend/app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx").read_text(encoding="utf-8")

    assert 'data-communication-text-admission="true"' in source
    assert 'data-communication-subdropdown="textual-sources"' in source
    assert 'className="mb-2 rounded border border-white/10 bg-black/15"' in source
    assert "/communication/text-input/admit" in source
    assert "/communication/text-sources/admit" in source
    assert 'accept=".txt,.pdf,text/plain,application/pdf"' in source
    assert 'row.temporal_anchor_valid === false' in source
    assert 'Text ${row.source_pointer?.text_range?.start_char' in source
    assert 'data-canonical-text-source-viewer="true"' in source
    assert "/communication/text-sources/${sourceKey}?project_id=" in source
    assert 'occurrence.temporal_anchor_valid === false ? void onOpenText(occurrence)' in source


def test_topic_model_projects_repeated_terms_with_source_occurrences() -> None:
    profile = build_communication_profile({
        "transcript": {
            "segments": [
                {"start": 1.0, "end": 2.0, "speaker": "A", "narrative_agent_ids": ["narrative-agent:bond"], "text": "Evidence supports careful review."},
                {"start": 3.0, "end": 4.0, "speaker": "B", "narrative_agent_ids": ["narrative-agent:bond"], "text": "Evidence requires independent review."},
            ]
        },
        "mise_en_scene_scene_cards": {
            "scene_cards": [{"scene_id": "scene:car", "display_title": "Car", "time_interval": {"start_ms": 0, "end_ms": 5000}}]
        },
    })
    model = profile["topic_model"]

    assert model["status"] == "candidate"
    assert model["method_state"] == "compatibility_fallback"
    assert model["producer"]["fallback_used"] is True
    evidence = next(row for row in model["topic_candidates"] if row["label"] == "evidence")
    assert evidence["document_frequency"] == 2
    assert evidence["speaker_ids"] == ["A", "B"]
    assert [row["temporal_scope"]["start"] for row in evidence["occurrences"]] == [1.0, 3.0]
    speaker_aggregates = [row for row in model["aggregate_records"] if row["metric"] == "speaker_topic" and row["topic_label"] == "evidence"]
    assert [(row["subject_id"], row["occurrence_count"]) for row in speaker_aggregates] == [("A", 1), ("B", 1)]
    assert model["aggregates"]["speaker_topic"] == "candidate"
    agent_aggregate = next(row for row in model["aggregate_records"] if row["metric"] == "narrative_agent_topic" and row["topic_label"] == "evidence")
    assert agent_aggregate["subject_id"] == "narrative-agent:bond"
    assert agent_aggregate["occurrence_count"] == 2
    assert model["aggregates"]["narrative_agent_topic"] == "candidate"
    scene_aggregate = next(row for row in model["aggregate_records"] if row["metric"] == "scene_topic" and row["topic_label"] == "evidence")
    assert scene_aggregate["subject_id"] == "scene:car"
    assert scene_aggregate["occurrence_count"] == 2
    assert model["aggregates"]["scene_topic"] == "candidate"


def test_topic_model_reuses_existing_quantitative_term_evidence() -> None:
    profile = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "speaker": "A", "text": "Climate policy changes."},
            {"start": 3.0, "end": 4.0, "speaker": "B", "text": "Climate evidence accumulates."},
        ]},
        "quan_analysis": {"evidence_map": {"tfidf_terms": [{"type": "term", "term": "climate", "count": 2}]}},
        "quan_analysis_provenance": {"source_artifact": "analysis_quan.json", "artifact_sha256": "abc123"},
    })
    model = profile["topic_model"]

    assert model["method_state"] == "operational_existing_producer"
    assert model["method"] == "existing quantitative analysis · tfidf terms"
    assert model["producer"] == {
        "producer_id": "quantitative_analysis",
        "source_artifact": "analysis_quan.json",
        "artifact_sha256": "abc123",
        "fallback_used": False,
    }
    assert [(row["label"], row["document_frequency"]) for row in model["topic_candidates"]] == [("climate", 2)]


def test_topic_candidate_review_reuses_annotation_corrections_without_a_second_analysis_layer() -> None:
    candidate_id = f"topic-candidate:{hashlib.sha256(b'climate').hexdigest()[:16]}"
    profile = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "speaker": "A", "text": "Climate policy changes."},
            {"start": 3.0, "end": 4.0, "speaker": "B", "text": "Climate evidence accumulates."},
        ]},
        "quan_analysis": {"evidence_map": {"tfidf_terms": [{"type": "term", "term": "climate", "count": 2}]}},
        "annotation_corrections": {"topic_candidate_corrections": [{
            "id": f"topic:{candidate_id}",
            "candidate_id": candidate_id,
            "decision": "confirm",
            "label": "Climate discourse",
        }]},
    })
    model = profile["topic_model"]
    candidate = next(row for row in model["topic_candidates"] if row["candidate_id"] == candidate_id)

    assert candidate["generated_label"] == "climate"
    assert candidate["label"] == "Climate discourse"
    assert candidate["status"] == "analyst_confirmed"
    assert candidate["review_correction_id"] == f"topic:{candidate_id}"
    assert model["confirmed_topics"] == [{
        "topic_id": f"topic:{hashlib.sha256(candidate_id.encode('utf-8')).hexdigest()[:16]}",
        "label": "Climate discourse",
        "definition": "Source contributions containing the reviewed lexical evidence ‘climate’.",
        "inclusion_criteria": ["Contains the producer-selected term or phrase ‘climate’ within a governed source unit."],
        "exclusion_criteria": ["No claim is made about synonymy, irony, negation, intent, or factual truth without separate analyst review."],
        "candidate_ids": [candidate_id],
        "decision_receipt_id": f"topic:{candidate_id}",
        "source_record_ids": ["transcript:utterance:0", "transcript:utterance:1"],
        "occurrence_count": 2,
        "review_state": "analyst_confirmed",
        "qualification": "A governed codebook projection of an explicit analyst correction; occurrence membership remains lexical and source-linked.",
    }]
    assert all(row["review_state"] == "analyst_confirmed" for row in model["aggregate_records"])

    rejected = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "speaker": "A", "text": "Climate policy changes."},
            {"start": 3.0, "end": 4.0, "speaker": "B", "text": "Climate evidence accumulates."},
        ]},
        "quan_analysis": {"evidence_map": {"tfidf_terms": [{"type": "term", "term": "climate", "count": 2}]}},
        "annotation_corrections": {"topic_candidate_corrections": [{
            "candidate_id": candidate_id,
            "decision": "reject",
        }]},
    })["topic_model"]
    assert rejected["topic_candidates"][0]["status"] == "analyst_rejected"
    assert rejected["confirmed_topics"] == []
    assert rejected["aggregate_records"] == []

    revised = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "speaker": "A", "text": "Climate policy changes."},
            {"start": 3.0, "end": 4.0, "speaker": "B", "text": "Climate evidence accumulates."},
        ]},
        "quan_analysis": {"evidence_map": {"tfidf_terms": [{"term": "climate", "count": 2}]}},
        "annotation_corrections": {"topic_candidate_corrections": [{
            "id": f"topic:{candidate_id}",
            "candidate_id": candidate_id,
            "decision": "revise",
            "label": "Climate policy thread",
            "description": "Exploratory discussion of climate-policy change.",
            "review_note": "Keep separate from climate evidence methodology.",
        }]},
    })["topic_model"]
    revised_candidate = revised["topic_candidates"][0]
    assert revised_candidate["status"] == "edited_candidate"
    assert revised_candidate["label"] == "Climate policy thread"
    assert revised_candidate["thread_description"] == "Exploratory discussion of climate-policy change."
    assert revised_candidate["review_note"] == "Keep separate from climate evidence methodology."
    assert revised["confirmed_topics"] == []
    assert revised["aggregate_records"]


def test_topic_candidate_policy_filters_low_information_and_probable_name_references() -> None:
    profile = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "text": "James Bond discusses world control."},
            {"start": 3.0, "end": 4.0, "text": "James Bond questions world control."},
            {"start": 5.0, "end": 6.0, "text": "We get one result."},
            {"start": 7.0, "end": 8.0, "text": "They get one answer."},
        ]},
        "quan_analysis": {"evidence_map": {"tfidf_terms": [
            {"term": "james", "count": 2},
            {"term": "get", "count": 2},
            {"term": "one", "count": 2},
            {"term": "world", "count": 2},
            {"term": "control", "count": 2},
        ]}},
    })
    model = profile["topic_model"]

    assert [row["label"] for row in model["topic_candidates"]] == ["world", "control"]
    assert {(row["label"], row["reason"]) for row in model["excluded_candidates"]} == {
        ("james", "probable_named_reference"),
        ("get", "low_information_lexeme"),
        ("one", "low_information_lexeme"),
    }
    assert model["candidate_policy"]["excluded_count"] == 3


def test_topic_candidate_policy_prefers_producer_supplied_phrases() -> None:
    profile = build_communication_profile({
        "transcript": {"segments": [
            {"start": 1.0, "end": 2.0, "text": "History of violence shapes the account."},
            {"start": 3.0, "end": 4.0, "text": "A history of violence returns."},
        ]},
        "quan_analysis": {"evidence_map": {
            "bigrams": [{"phrase": "history of violence", "count": 2}],
            "tfidf_terms": [{"term": "history", "count": 2}],
        }},
    })
    model = profile["topic_model"]

    assert [row["label"] for row in model["topic_candidates"]][:2] == ["history of violence", "history"]
    assert model["method"] == "existing quantitative analysis · bigrams + tfidf terms"
    assert model["topic_candidates"][0]["document_frequency"] == 2


def test_topic_model_subdropdown_is_aligned_and_never_silently_absent() -> None:
    frontend = Path("src/frontend/app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx").read_text(encoding="utf-8")
    backend = Path("api_server.py").read_text(encoding="utf-8")

    assert 'data-communication-topic-model="true"' in frontend
    assert "<span>Topic model</span>" in frontend
    assert 'data-topic-model-child="corpus-method"' in frontend
    assert 'data-topic-model-child="candidates"' in frontend
    assert 'data-topic-model-child="aggregates"' in frontend
    assert 'data-topic-model-child="limitations"' in frontend
    assert "Speaker, Narrative Agent and scene topics" in frontend
    assert 'data-topic-aggregate={metric}' in frontend
    assert "Scientific limitations" in frontend
    assert "No topic candidates are available from the active producer" in frontend
    assert "/topic-candidate-corrections" in frontend
    assert "onReviewTopic={saveTopicCandidateReview}" in frontend
    assert 'function hasOperationalTopicModel' in frontend
    assert 'data-topic-candidate-filtering="true"' in frontend
    assert 'if (!hasOperationalTopicModel(persistedLenses.communication))' in frontend
    assert 'profile["topic_model"].get("schema") != "datascene.topic_model_projection.v2"' in backend
    assert '@app.post("/api/projects/{project_id}/topic-candidate-corrections"' in backend
    assert '"annotation_correction_generation": corrections.get("correction_generation")' in backend
    assert "candidates: list[dict] = []" in backend
