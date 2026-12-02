"""Governed forensic-lens projections over the shared Evidence Board."""

from __future__ import annotations

import hashlib
import re
import statistics
from collections import Counter
from typing import Any, Dict, Iterable, Mapping

from src.backend.analysis.behavioral_forensics import build_behavioral_forensic_profile


SCHEMA = "datascene.forensic_lens_projection.v1"
SUPPORTED_LENSES = {"media", "communication", "behavioral"}
MEDIA_MODALITIES = {"video", "image", "object", "pose", "gesture", "face", "scene", "graphics", "narrative_agent", "audio", "metadata"}
MEDIA_ATTRIBUTE_FAMILIES = {
    "narrative_agent": "character presence",
    "object": "objects and props",
    "pose": "pose",
    "gesture": "gesture and movement",
    "face": "face and expression",
    "scene": "scene and setting",
    "graphics": "written and graphic material",
    "audio": "sound and speech",
    "video": "moving image",
    "image": "still image",
    "metadata": "source metadata",
}

COMMUNICATION_PRODUCERS = {
    "argument_detection": "argument_structure_rules.v2",
    "speech_acts": "speech_act_rules.v2",
    "communicative_action": "communicative_action_rules.v1",
    "rhetorical_construction": "rhetorical_construction_rules.v1",
    "discourse_relations": "discourse_relation_rules.v3",
    "sfl": "dependency_sfl_projection.v2",
    "narrative_construction": "narrative_construction_projection.v1",
    "comparative_narratives": "comparative_narrative_projection.v1",
    "multimodal_communication": "multimodal_communication_projection.v1",
}

DIALOGUE_MAX_TURN_GAP_SECONDS = 10.0
DIALOGUE_CONTEXT_LOOKBACK_SECONDS = 12.0


class ForensicLensError(ValueError):
    pass


def _check_boundary(board: Mapping[str, Any], *, project_id: str, workspace_id: str, analysis_id: str) -> None:
    for field, expected in (("project_id", project_id), ("workspace_id", workspace_id), ("analysis_id", analysis_id)):
        if str(board.get(field) or "") != str(expected or ""):
            raise ForensicLensError(f"Forensic lens crosses {field} boundary")


def _attribute_catalogue(rows: Iterable[Mapping[str, Any]]) -> list[Dict[str, Any]]:
    """Group source occurrences into usable attributes without changing maturity."""
    grouped: Dict[tuple[str, str], list[Dict[str, Any]]] = {}
    for source in rows:
        modality = str(source.get("modality") or "").strip().lower()
        if modality not in MEDIA_MODALITIES:
            continue
        label = str(source.get("label") or source.get("semantic_category") or "").strip()
        if not label:
            continue
        family = MEDIA_ATTRIBUTE_FAMILIES.get(modality, modality.replace("_", " "))
        grouped.setdefault((family, label.casefold()), []).append(dict(source))

    attributes: list[Dict[str, Any]] = []
    for (family, _), occurrences in grouped.items():
        occurrences.sort(key=lambda row: float((row.get("temporal_scope") or {}).get("start_seconds", (row.get("temporal_scope") or {}).get("start", 0)) or 0))
        label = str(occurrences[0].get("label") or occurrences[0].get("semantic_category"))
        stable_key = f"{family}:{label.casefold()}"
        maturity = Counter(str(row.get("maturity_state") or "candidate") for row in occurrences)
        authority = Counter(str(row.get("authority") or "unspecified") for row in occurrences)
        anchors = []
        for row in occurrences:
            scope = row.get("temporal_scope") if isinstance(row.get("temporal_scope"), Mapping) else {}
            anchors.append({
                "evidence_id": str(row.get("id") or ""),
                "start": scope.get("start_seconds", scope.get("start")),
                "end": scope.get("end_seconds", scope.get("end")),
                "visual_coordinates": row.get("visual_coordinates"),
                "maturity_state": str(row.get("maturity_state") or "candidate"),
                "authority": str(row.get("authority") or "unspecified"),
                "eligibility": str(row.get("eligibility") or ""),
                "canonical_ref": row.get("canonical_ref"),
            })
        attributes.append({
            "attribute_id": "media-attribute:" + hashlib.sha256(stable_key.encode("utf-8")).hexdigest()[:20],
            "family": family,
            "label": label,
            "slug": re.sub(r"[^a-z0-9]+", "_", label.casefold()).strip("_"),
            "modality": str(occurrences[0].get("modality") or ""),
            "occurrence_count": len(occurrences),
            "source_time_anchored": sum(isinstance(row.get("temporal_scope"), Mapping) for row in occurrences),
            "coordinate_anchored": sum(isinstance(row.get("visual_coordinates"), Mapping) for row in occurrences),
            "maturity_counts": dict(sorted(maturity.items())),
            "authority_counts": dict(sorted(authority.items())),
            "board_evidence_ids": sorted(str(row.get("id")) for row in occurrences if row.get("eligibility") == "admitted" and row.get("id")),
            "source_anchors": anchors,
        })
    return sorted(attributes, key=lambda row: (str(row["family"]), str(row["label"]).casefold()))


def _observation(label: str, value: Any, *, status: str = "measured", unit: str | None = None, method: str = "source artifact", source_artifact: str, start: float | None = None, end: float | None = None, qualification: str = "", maturity: str | None = None, authority: str | None = None) -> Dict[str, Any]:
    row: Dict[str, Any] = {"label": label, "value": value, "status": status, "method": method, "source_artifact": source_artifact, "qualification": qualification}
    if unit:
        row["unit"] = unit
    if start is not None:
        row["temporal_scope"] = {"start": start, "end": end if end is not None else start}
    if maturity:
        row["maturity"] = maturity
    if authority:
        row["authority"] = authority
    return row


def _governed_annotation(metadata: Mapping[str, Any], field: str) -> Dict[str, Any]:
    annotations = metadata.get("user_annotations") if isinstance(metadata.get("user_annotations"), Mapping) else {}
    maturity_map = metadata.get("annotation_maturity") if isinstance(metadata.get("annotation_maturity"), Mapping) else {}
    governance = maturity_map.get(field) if isinstance(maturity_map.get(field), Mapping) else {}
    traceback = governance.get("traceback") if isinstance(governance.get("traceback"), Mapping) else {}
    return _observation(
        field.replace("_", " ").title(),
        annotations.get(field),
        status="confirmed" if annotations.get(field) is not None else "not_assessed",
        method=str(traceback.get("route") or "source_media_annotations"),
        source_artifact="source_media_metadata.json",
        qualification="Governed Source Media annotation; raw source metadata remains preserved separately.",
        maturity=str(governance.get("maturity") or "") or None,
        authority=str(governance.get("authority") or "") or None,
    )


def _web_metadata_value(metadata: Mapping[str, Any], field: str) -> Dict[str, Any]:
    """Project retrieved web fields without promoting them to analyst confirmation."""
    annotations = metadata.get("user_annotations") if isinstance(metadata.get("user_annotations"), Mapping) else {}
    sources = annotations.get("web_metadata_sources") if isinstance(annotations.get("web_metadata_sources"), list) else []
    values: list[Any] = []
    traces: list[Dict[str, Any]] = []
    for source in sources:
        if not isinstance(source, Mapping) or str(source.get("status") or "") not in {"retrieved", "available"}:
            continue
        fields = source.get("fields") if isinstance(source.get("fields"), Mapping) else {}
        value = fields.get(field)
        if value in (None, "", []):
            continue
        incoming = value if isinstance(value, list) else [value]
        for item in incoming:
            if item not in values:
                values.append(item)
        traces.append({
            "source_url": source.get("url") or fields.get("source_url"),
            "retrieved_at": source.get("retrieved_at"),
            "content_sha256": source.get("content_sha256"),
            "preference": source.get("preference"),
        })
    value: Any = values if len(values) > 1 else values[0] if values else None
    return {"value": value, "traces": traces}


def _governed_or_web_annotation(
    metadata: Mapping[str, Any],
    field: str,
    web_field: str,
    *,
    label: str | None = None,
) -> Dict[str, Any]:
    governed = _governed_annotation(metadata, field)
    if governed.get("value") is not None:
        return governed
    external = _web_metadata_value(metadata, web_field)
    return _observation(
        label or field.replace("_", " ").title(),
        external.get("value"),
        status="retrieved_candidate" if external.get("value") is not None else "not_assessed",
        method="retrieved web-source metadata",
        source_artifact="source_media_web_metadata_sources.json",
        qualification="Retrieved supporting-source metadata; analyst review can confirm or override it.",
        maturity="derived_external_metadata" if external.get("value") is not None else None,
        authority="retrieved_supporting_source" if external.get("value") is not None else None,
    ) | ({"traceback": external["traces"]} if external.get("traces") else {})


def _production_form_assessments(metadata: Mapping[str, Any], artifacts: Mapping[str, Any]) -> Dict[str, Dict[str, Any]]:
    """Build qualified constellational assessments from existing source evidence."""
    annotations = metadata.get("user_annotations") if isinstance(metadata.get("user_annotations"), Mapping) else {}
    sources = annotations.get("web_metadata_sources") if isinstance(annotations.get("web_metadata_sources"), list) else []
    web_fields = [row.get("fields") for row in sources if isinstance(row, Mapping) and isinstance(row.get("fields"), Mapping)]
    roles = sum(len(row.get("character_roles") or []) for row in web_fields)
    crew = sum(len(row.get("production_crew") or []) for row in web_fields)
    companies = sum(len(row.get("production_companies") or []) for row in web_fields)
    objects = artifacts.get("visual_objects") if isinstance(artifacts.get("visual_objects"), list) else []
    person_detections = sum(
        str(row.get("class_name") or row.get("raw_class_name") or row.get("label") or "").casefold() in {"person", "human"}
        for row in objects if isinstance(row, Mapping)
    )
    expression_rows = artifacts.get("expression_results") if isinstance(artifacts.get("expression_results"), list) else []
    ocr_rows = artifacts.get("ocr_results") if isinstance(artifacts.get("ocr_results"), list) else []
    declared_form = str(annotations.get("genre") or "").casefold()
    live_support = []
    if roles:
        live_support.append(f"{roles} retrieved actor–character role records")
    if crew:
        live_support.append(f"{crew} retrieved production-crew records")
    if companies:
        live_support.append(f"{companies} retrieved production-company records")
    if person_detections:
        live_support.append(f"{person_detections} source-timed person detections")
    if expression_rows:
        live_support.append(f"{len(expression_rows)} source-timed face/expression detections")
    live_candidate = len(live_support) >= 2
    graphic_support = []
    if declared_form == "trailer":
        graphic_support.append("analyst-confirmed trailer form")
    if ocr_rows:
        graphic_support.append(f"{len(ocr_rows)} source-timed OCR/graphic-text detections")
    if live_candidate:
        graphic_support.append("live-action candidate evidence")
    mixed_candidate = len(graphic_support) >= 3

    def candidate(classification: str, support: list[str], confidence: str) -> Dict[str, Any]:
        return {"assessment": "candidate", "classification": classification, "confidence": confidence, "supporting_evidence": support, "requires_analyst_review": True}

    def inconclusive(reason: str) -> Dict[str, Any]:
        return {"assessment": "inconclusive", "classification": None, "reason": reason, "requires_analyst_review": True}

    return {
        "animation": inconclusive("No animation-specific producer or declared animation metadata is available."),
        "live_action": candidate("live action", live_support, "high" if len(live_support) >= 4 else "moderate") if live_candidate else inconclusive("Current evidence does not meet the constellational live-action candidate threshold."),
        "screen_recording": inconclusive("OCR alone cannot distinguish screen recording from titles, captions or filmed displays."),
        "archival_footage": inconclusive("Texture and aspect evidence can describe an archival aesthetic but cannot establish archival origin."),
        "cgi_candidate": inconclusive("No governed CGI-specific visual producer is available."),
        "mixed_media": candidate("live action with graphic/title-card construction", graphic_support, "moderate") if mixed_candidate else inconclusive("Current evidence does not establish more than one production medium."),
    }


def _scene_media_comparisons(
    scene_cards: Mapping[str, Any], tone: Mapping[str, Any], adaptive: Mapping[str, Any], shot_size: Mapping[str, Any], audio_events: Mapping[str, Any]
) -> list[Dict[str, Any]]:
    """Aggregate measured producer rows by governed scene boundaries."""
    cards = scene_cards.get("scene_cards") if isinstance(scene_cards.get("scene_cards"), list) else []
    tone_rows = tone.get("samples") if isinstance(tone.get("samples"), list) else []
    adaptive_rows = adaptive.get("samples") if isinstance(adaptive.get("samples"), list) else []
    shot_rows = shot_size.get("samples") if isinstance(shot_size.get("samples"), list) else []
    audio_rows = audio_events.get("intervals") if isinstance(audio_events.get("intervals"), list) else []
    scenes: list[Dict[str, Any]] = []
    previous_metrics: Dict[str, float] | None = None
    for card in cards:
        scope = card.get("time_interval") if isinstance(card.get("time_interval"), Mapping) else {}
        start = float(scope.get("start_ms") or 0) / 1000.0
        end = float(scope.get("end_ms") or scope.get("start_ms") or 0) / 1000.0
        if end <= start:
            continue
        scene_tone = [row for row in tone_rows if start <= float(row.get("timestamp") or 0) < end]
        scene_adaptive = [row for row in adaptive_rows if start <= float(row.get("timestamp") or 0) < end]
        scene_shots = [row for row in shot_rows if start <= float(row.get("timestamp") or 0) < end]
        scene_audio = [row for row in audio_rows if float(row.get("end") or 0) > start and float(row.get("start") or 0) < end]
        metrics: Dict[str, float] = {}
        for metric in ("brightness", "contrast", "saturation", "luminance_entropy"):
            values = []
            for row in scene_tone:
                zones = row.get("zones") if isinstance(row.get("zones"), Mapping) else {}
                whole = zones.get("whole_frame") if isinstance(zones.get("whole_frame"), Mapping) else {}
                if isinstance(whole.get(metric), (int, float)):
                    values.append(float(whole[metric]))
            if values:
                metrics[metric] = round(statistics.fmean(values), 4)
        transition_count = sum(bool((row.get("transition") or {}).get("candidate")) for row in scene_adaptive if isinstance(row.get("transition"), Mapping))
        shot_distribution = dict(Counter(str(row.get("label")) for row in scene_shots if row.get("label")))
        audio_distribution: Dict[str, float] = {}
        for row in scene_audio:
            label = str(row.get("event_type") or "unclassified")
            overlap = max(0.0, min(end, float(row.get("end") or 0)) - max(start, float(row.get("start") or 0)))
            audio_distribution[label] = round(audio_distribution.get(label, 0.0) + overlap, 3)
        changes = {key: round(value - previous_metrics[key], 4) for key, value in metrics.items() if previous_metrics and key in previous_metrics}
        flags = []
        if abs(changes.get("brightness", 0)) >= 20:
            flags.append("brightness discontinuity candidate")
        if abs(changes.get("contrast", 0)) >= 15:
            flags.append("contrast discontinuity candidate")
        if abs(changes.get("saturation", 0)) >= 20:
            flags.append("saturation discontinuity candidate")
        scenes.append({
            "scene_id": str(card.get("scene_id") or f"scene:{len(scenes) + 1}"),
            "label": str(card.get("display_title") or card.get("title") or card.get("scene_id") or "Scene"),
            "start": start,
            "end": end,
            "metrics": metrics,
            "change_from_previous": changes,
            "shot_size_distribution": shot_distribution,
            "audio_event_seconds": audio_distribution,
            "transition_candidates": transition_count,
            "discontinuity_candidates": flags,
            "status": "candidate" if flags else "measured",
            "qualification": "Differences are measured against the preceding governed scene; candidates require analyst review and do not independently establish manipulation.",
        })
        previous_metrics = metrics or previous_metrics
    return scenes


def _shot_size_from_objects(rows: Any, width: Any, height: Any) -> Dict[str, Any]:
    """Project the established shot-size measurement from canonical person BBoxes."""
    if not isinstance(rows, list) or not width or not height:
        return {}
    per_time: Dict[float, list[Mapping[str, Any]]] = {}
    for row in rows:
        if not isinstance(row, Mapping) or str(row.get("class_name") or row.get("raw_class_name") or "").casefold() != "person":
            continue
        per_time.setdefault(round(float(row.get("timestamp") or 0), 3), []).append(row)
    samples = []
    for timestamp, detections in sorted(per_time.items()):
        def box(item: Mapping[str, Any]) -> tuple[float, float, float, float]:
            nested = item.get("bbox") if isinstance(item.get("bbox"), Mapping) else {}
            return tuple(float(nested.get(key, item.get(f"bbox_{key}", 0)) or 0) for key in ("x1", "y1", "x2", "y2"))  # type: ignore[return-value]
        dominant = max(detections, key=lambda item: max(0.0, box(item)[2] - box(item)[0]) * max(0.0, box(item)[3] - box(item)[1]))
        x1, y1, x2, y2 = box(dominant)
        height_ratio = max(0.0, y2 - y1) / float(height)
        width_ratio = max(0.0, x2 - x1) / float(width)
        label = "extreme close-up" if height_ratio >= 0.9 or width_ratio >= 0.8 else "close-up" if height_ratio >= 0.7 or width_ratio >= 0.6 else "medium close-up" if height_ratio >= 0.5 or width_ratio >= 0.4 else "medium shot" if height_ratio >= 0.3 or width_ratio >= 0.25 else "wide shot"
        samples.append({"timestamp": timestamp, "label": label, "person_count": len(detections), "dominant_height_ratio": round(height_ratio, 4), "dominant_width_ratio": round(width_ratio, 4), "confidence": dominant.get("confidence")})
    distribution = dict(Counter(row["label"] for row in samples))
    dominant_label = max(distribution.items(), key=lambda item: (item[1], item[0]))[0] if distribution else None
    return {"method": "largest visible person bounding box per sampled source frame", "samples": samples, "summary": {"dominant_label": dominant_label, "sample_count": len(samples), "distribution": distribution}}


def build_media_profile(artifacts: Mapping[str, Any]) -> Dict[str, Any]:
    """Build the seven-family scientific Media Profile from existing measurements."""
    metadata = artifacts.get("source_media_metadata") if isinstance(artifacts.get("source_media_metadata"), Mapping) else {}
    tone = artifacts.get("spatial_tone_scan") if isinstance(artifacts.get("spatial_tone_scan"), Mapping) else {}
    adaptive = artifacts.get("adaptive_visual_scan") if isinstance(artifacts.get("adaptive_visual_scan"), Mapping) else {}
    shots = artifacts.get("shot_boundaries") if isinstance(artifacts.get("shot_boundaries"), Mapping) else {}
    audio = artifacts.get("audio_analysis_parity") if isinstance(artifacts.get("audio_analysis_parity"), Mapping) else {}
    audio_events = artifacts.get("audio_event_intervals") if isinstance(artifacts.get("audio_event_intervals"), Mapping) else {}
    audio_rows = audio_events.get("intervals") if isinstance(audio_events.get("intervals"), list) else []
    audio_distribution: Dict[str, float] = {}
    for row in audio_rows:
        label = str(row.get("event_type") or "unclassified")
        audio_distribution[label] = round(audio_distribution.get(label, 0.0) + float(row.get("duration") or 0), 3)
    cinematic = artifacts.get("cinematic_clues") if isinstance(artifacts.get("cinematic_clues"), Mapping) else {}
    shot_size = cinematic.get("shot_size") if isinstance(cinematic.get("shot_size"), Mapping) else {}
    if not (shot_size.get("samples") if isinstance(shot_size, Mapping) else None):
        shot_size = _shot_size_from_objects(artifacts.get("visual_objects"), metadata.get("width"), metadata.get("height"))
    shot_size_summary = shot_size.get("summary") if isinstance(shot_size.get("summary"), Mapping) else {}
    scene_cards = artifacts.get("mise_en_scene_scene_cards") if isinstance(artifacts.get("mise_en_scene_scene_cards"), Mapping) else {}
    tone_summary = tone.get("summary") if isinstance(tone.get("summary"), Mapping) else {}
    adaptive_summary = adaptive.get("summary") if isinstance(adaptive.get("summary"), Mapping) else {}
    shot_summary = shots.get("summary") if isinstance(shots.get("summary"), Mapping) else {}
    audio_quality = artifacts.get("media_audio_quality") if isinstance(artifacts.get("media_audio_quality"), Mapping) else {}
    audio_quality_summary = audio_quality.get("summary") if isinstance(audio_quality.get("summary"), Mapping) else {}
    synchrony = artifacts.get("active_speaker_synchrony") if isinstance(artifacts.get("active_speaker_synchrony"), Mapping) else {}
    synchrony_rows = synchrony.get("measurements") if isinstance(synchrony.get("measurements"), list) else []
    measured_synchrony = [row for row in synchrony_rows if isinstance(row, Mapping) and row.get("state") == "measured"]
    synchrony_summary = {
        "measured_intervals": len(measured_synchrony),
        "mean_mouth_audio_correlation": round(statistics.fmean(float(row["mouth_audio_correlation"]) for row in measured_synchrony if isinstance(row.get("mouth_audio_correlation"), (int, float))), 4) if any(isinstance(row.get("mouth_audio_correlation"), (int, float)) for row in measured_synchrony) else None,
        "mean_best_lag_seconds": round(statistics.fmean(float(row["best_lag_seconds"]) for row in measured_synchrony if isinstance(row.get("best_lag_seconds"), (int, float))), 4) if any(isinstance(row.get("best_lag_seconds"), (int, float)) for row in measured_synchrony) else None,
    }
    production_form = _production_form_assessments(metadata, artifacts)

    aspect_ratio = None
    if metadata.get("width") and metadata.get("height"):
        aspect_ratio = round(float(metadata["width"]) / float(metadata["height"]), 4)
    families: list[Dict[str, Any]] = [
        {"family_id": "media_identity", "label": "Media identity", "observations": [
            _governed_annotation(metadata, "title"),
            _governed_annotation(metadata, "genre"),
            _governed_annotation(metadata, "genre_subtype"),
            _governed_annotation(metadata, "scope"),
            _governed_or_web_annotation(metadata, "production_company", "production_companies"),
            _governed_or_web_annotation(metadata, "production_studio", "production_companies"),
            _governed_or_web_annotation(metadata, "production_country", "production_countries"),
            _governed_or_web_annotation(metadata, "production_year", "production_years"),
            _governed_or_web_annotation(metadata, "production_date", "release_dates"),
            _governed_or_web_annotation(metadata, "production_period", "production_years"),
            _governed_or_web_annotation(metadata, "runtime", "runtime", label="Declared feature runtime"),
            _governed_or_web_annotation(metadata, "language", "languages", label="Production language"),
            _governed_or_web_annotation(metadata, "distributor", "distributors", label="Distribution"),
            _observation("File type", metadata.get("mime_type") or metadata.get("container_extension"), source_artifact="source_media_metadata.json"),
            _observation("Container", metadata.get("format_name"), source_artifact="source_media_metadata.json"),
            _observation("Video codec", metadata.get("video_codec"), source_artifact="source_media_metadata.json"),
            _observation("Audio codec", metadata.get("audio_codec"), source_artifact="source_media_metadata.json"),
            _observation("Resolution", f'{metadata.get("width")}×{metadata.get("height")}' if metadata.get("width") and metadata.get("height") else None, source_artifact="source_media_metadata.json"),
            _observation("Frame rate", metadata.get("fps"), unit="fps", source_artifact="source_media_metadata.json"),
            _observation("Duration", metadata.get("duration_seconds"), unit="seconds", source_artifact="source_media_metadata.json"),
            _observation("Aspect ratio", aspect_ratio, source_artifact="source_media_metadata.json"),
        ]},
        {"family_id": "technical_quality", "label": "Technical quality", "observations": [
            _observation("Video bitrate", metadata.get("video_bitrate"), unit="bit/s", source_artifact="source_media_metadata.json"),
            _observation("Audio bitrate", metadata.get("audio_bitrate"), unit="bit/s", source_artifact="source_media_metadata.json"),
            _observation("Sharpness", tone_summary.get("mean_laplacian_variance"), status="measured" if tone_summary.get("mean_laplacian_variance") is not None else "not_measured", unit="Laplacian variance", source_artifact="spatial_tone_scan.json", method="OpenCV Laplacian variance over source-timed frames", qualification="A descriptive edge-energy measurement; it is content-dependent and is not an automatic focus-quality verdict."),
            _observation("Noise residual", tone_summary.get("mean_residual_noise_mad"), status="measured" if tone_summary.get("mean_residual_noise_mad") is not None else "not_measured", unit="mean absolute residual", source_artifact="spatial_tone_scan.json", method="absolute residual from Gaussian-smoothed luminance", qualification="A high-frequency texture proxy that may contain grain, detail, compression or noise; it does not isolate their cause."),
            _observation("Shadow clipping", tone_summary.get("mean_shadow_clipping_fraction"), status="measured" if tone_summary.get("mean_shadow_clipping_fraction") is not None else "not_measured", unit="frame fraction", source_artifact="spatial_tone_scan.json", method="fraction of luminance samples at or below 5/255", qualification="Measured signal occupancy, not an exposure-failure verdict."),
            _observation("Highlight clipping", tone_summary.get("mean_highlight_clipping_fraction"), status="measured" if tone_summary.get("mean_highlight_clipping_fraction") is not None else "not_measured", unit="frame fraction", source_artifact="spatial_tone_scan.json", method="fraction of luminance samples at or above 250/255", qualification="Measured signal occupancy, not an exposure-failure verdict."),
            _observation("Block-boundary compression proxy", tone_summary.get("mean_block_boundary_ratio"), status="measured" if tone_summary.get("mean_block_boundary_ratio") is not None else "not_measured", unit="ratio", source_artifact="spatial_tone_scan.json", method="8-pixel boundary energy relative to interior energy", qualification="A blocking proxy only; it does not independently establish recompression."),
            _observation("Audio sample clipping", audio_quality_summary.get("maximum_clipping_fraction"), status="measured" if audio_quality_summary.get("maximum_clipping_fraction") is not None else "not_measured", unit="maximum window fraction", source_artifact="media_audio_quality.json", method=str(audio_quality.get("method") or "PCM amplitude measurement"), qualification="Sample clipping is one distortion indicator; its absence does not establish pristine audio."),
            _observation("Audiovisual synchrony", synchrony_summary if measured_synchrony else None, status="measured" if measured_synchrony else "not_measured", source_artifact="active_speaker_synchrony.json", method=str(synchrony.get("provider") or "lower-face motion and PCM-energy correlation"), qualification="Measured only for qualifying confirmed visual regions and speech intervals; it does not establish speaker identity by itself."),
        ]},
        {"family_id": "media_texture", "label": "Media texture", "observations": [
            _observation("Mean brightness", tone_summary.get("mean_brightness"), source_artifact="spatial_tone_scan.json", method=str(tone.get("method") or "OpenCV source-frame measurement")),
            _observation("Mean contrast", tone_summary.get("mean_contrast"), source_artifact="spatial_tone_scan.json", method=str(tone.get("method") or "OpenCV source-frame measurement")),
            _observation("Mean saturation", tone_summary.get("mean_saturation"), source_artifact="spatial_tone_scan.json", method=str(tone.get("method") or "OpenCV source-frame measurement")),
            _observation("Luminance entropy", tone_summary.get("mean_luminance_entropy"), source_artifact="spatial_tone_scan.json", method=str(tone.get("method") or "OpenCV source-frame measurement")),
            _observation("Dominant tone distribution", tone_summary.get("dominant_tone_distribution"), source_artifact="spatial_tone_scan.json", method=str(tone.get("method") or "OpenCV source-frame measurement"), qualification="Describes measured colour distribution; it does not establish production history or archival status."),
            _observation("High-frequency texture and image softness", {"residual_noise_mad": tone_summary.get("mean_residual_noise_mad"), "laplacian_variance": tone_summary.get("mean_laplacian_variance") } if tone_summary.get("mean_residual_noise_mad") is not None else None, status="measured" if tone_summary.get("mean_residual_noise_mad") is not None else "not_measured", source_artifact="spatial_tone_scan.json", qualification="Descriptive texture and edge-energy measures. They do not separately identify grain, noise, focus error or aesthetic softness."),
            _observation("Acoustic texture", {"event_seconds": audio_distribution or None, "mean_rms": audio_quality_summary.get("mean_rms"), "mean_crest_factor": audio_quality_summary.get("mean_crest_factor")} if audio_distribution or audio_quality_summary.get("mean_rms") is not None else None, status="partial" if audio_distribution or audio_quality_summary.get("mean_rms") is not None else "not_measured", source_artifact="audio_event_intervals + media_audio_quality.json", method="source-timed event durations and PCM level statistics", qualification="A descriptive acoustic profile; it does not yet measure foreground/background placement, spatial mix or production intent."),
        ]},
        {"family_id": "production_form", "label": "Production form", "observations": [
            _observation("Declared media form", (metadata.get("user_annotations") or {}).get("genre") if isinstance(metadata.get("user_annotations"), Mapping) else None, status="confirmed" if (metadata.get("user_annotations") or {}).get("genre") else "not_assessed", source_artifact="source_media_metadata.json", method="source_media.manual_metadata_governance", qualification="A governed source-form annotation; it does not independently establish production technique."),
            _observation("Animation", production_form["animation"], status="assessed_inconclusive", source_artifact="constellational production-form assessment", method="datascene.production_form.constellation.v1", qualification="An inconclusive assessment is not a negative classification."),
            _observation("Live action", production_form["live_action"], status="candidate" if production_form["live_action"]["assessment"] == "candidate" else "assessed_inconclusive", source_artifact="web metadata + visual detections", method="datascene.production_form.constellation.v1", qualification="A multi-signal candidate requiring analyst review; no single actor, person or metadata record decides the classification."),
            _observation("Screen recording", production_form["screen_recording"], status="assessed_inconclusive", source_artifact="constellational production-form assessment", method="datascene.production_form.constellation.v1", qualification="An inconclusive assessment is not a negative classification."),
            _observation("Archival footage", production_form["archival_footage"], status="assessed_inconclusive", source_artifact="constellational production-form assessment", method="datascene.production_form.constellation.v1", qualification="An archival aesthetic is descriptive evidence, not proof of historical footage."),
            _observation("CGI candidate", production_form["cgi_candidate"], status="assessed_inconclusive", source_artifact="constellational production-form assessment", method="datascene.production_form.constellation.v1", qualification="An inconclusive assessment is not a negative classification."),
            _observation("Mixed-media construction", production_form["mixed_media"], status="candidate" if production_form["mixed_media"]["assessment"] == "candidate" else "assessed_inconclusive", source_artifact="web metadata + OCR/graphic detections", method="datascene.production_form.constellation.v1", qualification="Describes the construction of this source item; it does not claim that every image is independently produced in more than one medium."),
        ]},
        {"family_id": "cinematic_construction", "label": "Cinematic construction", "observations": [
            _observation("Shot count", shot_summary.get("shot_count"), source_artifact="shot_boundaries.json", method=str(shots.get("method") or "shot boundary measurement")),
            _observation("Cut / boundary count", shot_summary.get("boundary_count"), source_artifact="shot_boundaries.json", method=str(shots.get("method") or "shot boundary measurement")),
            _observation("Mean shot duration", shot_summary.get("mean_shot_duration"), unit="seconds", source_artifact="shot_boundaries.json", method=str(shots.get("method") or "shot boundary measurement")),
            _observation("Motion samples", adaptive_summary.get("motion_sample_count"), source_artifact="adaptive_visual_scan.json", method=str(adaptive.get("method") or "adaptive temporal measurement")),
            _observation("Transition candidates", adaptive_summary.get("transition_candidate_count"), status="candidate", source_artifact="adaptive_visual_scan.json", method=str(adaptive.get("method") or "adaptive temporal measurement"), qualification="Candidate transitions require review and are not equivalent to confirmed edits."),
            _observation("Dominant shot size", shot_size_summary.get("dominant_label"), source_artifact="cinematic_clues.shot_size", method=str(shot_size.get("method") or "visual shot-size measurement"), qualification="Computed from the largest visible person detection in each sampled frame."),
            _observation("Shot-size distribution", shot_size_summary.get("distribution"), source_artifact="cinematic_clues.shot_size", method=str(shot_size.get("method") or "visual shot-size measurement")),
            _observation("Shot-size samples", shot_size_summary.get("sample_count"), unit="samples", source_artifact="cinematic_clues.shot_size", method=str(shot_size.get("method") or "visual shot-size measurement")),
            _observation("Camera movement", None, status="partial", source_artifact="adaptive_visual_scan.json", qualification="Frame-difference motion is measured but does not isolate camera motion from subject motion."),
        ]},
        {"family_id": "audio_construction", "label": "Audio construction", "observations": [
            _observation("Speech and speaker turns", (audio.get("audio_diarization") or {}).get("row_count") if isinstance(audio.get("audio_diarization"), Mapping) else None, unit="turns", source_artifact="audio_analysis_parity.json"),
            _observation("Audio event intervals", (audio.get("audio_event_intervals") or {}).get("row_count") if isinstance(audio.get("audio_event_intervals"), Mapping) else None, unit="intervals", source_artifact="audio_analysis_parity.json"),
            _observation("Prosody cues", (audio.get("audio_prosody") or {}).get("row_count") if isinstance(audio.get("audio_prosody"), Mapping) else None, unit="cues", source_artifact="audio_analysis_parity.json"),
            _observation("Music, ambience and silence", audio_distribution or None, status="measured" if audio_distribution else "partial", unit="seconds", source_artifact="audio_event_intervals", method=str(audio_events.get("method") or "waveform event interval classifier"), qualification="Measured event-duration profile. Noise-class intervals are an ambience proxy and remain classifier candidates."),
            _observation("Foreground/background sound and mixing", None, status="not_measured", source_artifact="media_profile"),
            _observation("Speech-image synchrony", synchrony_summary if measured_synchrony else None, status="measured" if measured_synchrony else "not_measured", source_artifact="active_speaker_synchrony.json", method=str(synchrony.get("provider") or "lower-face motion and PCM-energy correlation"), qualification="A measured sound-image relation for qualifying speech intervals; it does not establish speaker identity by itself."),
            _observation("Other sound-image relations", None, status="not_measured", source_artifact="media_profile", qualification="No governed producer currently relates non-speech sound events to visible actions or scene sources."),
        ]},
        {"family_id": "integrity_provenance", "label": "Integrity and provenance", "observations": [
            _observation("Source version", tone.get("source_video_sha256") or adaptive.get("source_video_sha256"), source_artifact="measured source artifacts"),
            _observation("Recording software", metadata.get("recording_software"), source_artifact="source_media_metadata.json"),
            _observation("Metadata inconsistencies", None, status="not_assessed", source_artifact="media_profile"),
            _observation("Edit discontinuities", adaptive_summary.get("transition_candidate_count"), status="candidate", unit="candidates", source_artifact="adaptive_visual_scan.json", qualification="Transition candidates describe discontinuity evidence; they do not independently establish manipulation."),
            _observation("Recompression / blocking proxy", tone_summary.get("mean_block_boundary_ratio"), status="candidate" if tone_summary.get("mean_block_boundary_ratio") is not None else "not_assessed", unit="8-pixel boundary ratio", source_artifact="spatial_tone_scan.json", method="8-pixel boundary energy relative to interior energy", qualification="A blocking-pattern proxy only. It may reflect encoding, image content or processing and does not independently establish recompression."),
            _observation("Synthetic-media indicators", None, status="not_assessed", source_artifact="media_profile", qualification="Absence of a measurement is not evidence of authenticity."),
        ]},
    ]

    timed_observations = []
    for sample in tone.get("samples", []) if isinstance(tone.get("samples"), list) else []:
        whole = (sample.get("zones") or {}).get("whole_frame") if isinstance(sample.get("zones"), Mapping) else {}
        timed_observations.append({"family_id": "media_texture", "start": sample.get("timestamp"), "end": (sample.get("interval") or {}).get("end_seconds"), "label": "Frame texture", "values": {key: whole.get(key) for key in ("dominant_tone", "brightness", "contrast", "saturation", "luminance_entropy")}, "source_artifact": "spatial_tone_scan.json", "status": "measured"})
        timed_observations.append({"family_id": "technical_quality", "start": sample.get("timestamp"), "end": (sample.get("interval") or {}).get("end_seconds"), "label": "Visual signal quality", "values": {key: whole.get(key) for key in ("laplacian_variance", "residual_noise_mad", "shadow_clipping_fraction", "highlight_clipping_fraction", "block_boundary_ratio")}, "source_artifact": "spatial_tone_scan.json", "status": "measured"})
    for interval in shots.get("intervals", []) if isinstance(shots.get("intervals"), list) else []:
        timed_observations.append({"family_id": "cinematic_construction", "start": interval.get("start"), "end": interval.get("end"), "label": "Shot interval", "values": {"shot_id": interval.get("shot_id"), "duration": interval.get("duration")}, "source_artifact": "shot_boundaries.json", "status": "measured"})
    for sample in shot_size.get("samples", []) if isinstance(shot_size.get("samples"), list) else []:
        timed_observations.append({"family_id": "cinematic_construction", "start": sample.get("timestamp"), "end": sample.get("timestamp"), "label": "Shot size", "values": {key: sample.get(key) for key in ("label", "person_count", "dominant_area_share", "dominant_height_ratio", "dominant_width_ratio", "confidence")}, "source_artifact": "cinematic_clues.shot_size", "status": "measured"})
    for row in audio_rows:
        timed_observations.append({"family_id": "audio_construction", "start": row.get("start"), "end": row.get("end"), "label": "Audio event", "values": {"event_type": row.get("event_type"), "confidence": row.get("confidence"), "classifier_labels": row.get("classifier_labels"), "measurements": row.get("measurements")}, "source_artifact": "audio_event_intervals", "status": "candidate"})
    for row in audio_quality.get("samples", []) if isinstance(audio_quality.get("samples"), list) else []:
        timed_observations.append({"family_id": "technical_quality", "start": row.get("start"), "end": row.get("end"), "label": "Audio signal quality", "values": {key: row.get(key) for key in ("rms", "peak", "clipping_fraction", "dc_offset", "crest_factor")}, "source_artifact": "media_audio_quality.json", "status": "measured"})
    for row in measured_synchrony:
        scope = row.get("source_interval") if isinstance(row.get("source_interval"), Mapping) else {}
        timed_observations.append({"family_id": "technical_quality", "start": scope.get("start"), "end": scope.get("end"), "label": "Audiovisual synchrony", "values": {key: row.get(key) for key in ("mouth_audio_correlation", "best_lag_seconds", "face_coverage", "probability", "quality")}, "source_artifact": "active_speaker_synchrony.json", "status": "candidate"})

    scene_comparisons = _scene_media_comparisons(scene_cards, tone, adaptive, shot_size, audio_events)
    available = sum(obs.get("value") is not None for family in families for obs in family["observations"])
    return {"schema": "datascene.media_profile.v1", "families": families, "timestamped_observations": timed_observations, "scene_comparisons": scene_comparisons, "summary": {"families": len(families), "fields": sum(len(family["observations"]) for family in families), "available_fields": available, "timestamped_observations": len(timed_observations), "scene_comparisons": len(scene_comparisons), "discontinuity_candidates": sum(len(row["discontinuity_candidates"]) for row in scene_comparisons)}, "qualification": "Measured visual and acoustic qualities describe the media object; scene differences and discontinuity candidates do not independently prove production history, authenticity, manipulation or communicative meaning."}


def _normalise_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "").strip()).casefold()


def _float_or(value: Any, fallback: float = 0.0) -> float:
    try:
        result = float(value)
        return result if result == result and abs(result) != float("inf") else fallback
    except (TypeError, ValueError, OverflowError):
        return fallback


def _valid_finite_number(value: Any) -> bool:
    try:
        result = float(value)
        return result == result and abs(result) != float("inf")
    except (TypeError, ValueError, OverflowError):
        return False


def _communication_unit_sort_key(row: Mapping[str, Any]) -> tuple[int, float]:
    interval = row.get("time_interval") if isinstance(row.get("time_interval"), Mapping) else {}
    value = interval.get("start_ms")
    return (0, _float_or(value)) if _valid_finite_number(value) else (1, 0.0)


def _interval_overlap(start: float, end: float, other_start: float, other_end: float) -> float:
    if end <= start or other_end <= other_start:
        return 1.0 if abs(start - other_start) <= 0.08 else 0.0
    return max(0.0, min(end, other_end) - max(start, other_start))


def _named_visual_continuity_presenter(artifacts: Mapping[str, Any], start: float, end: float) -> Dict[str, Any] | None:
    corrections = artifacts.get("annotation_corrections") if isinstance(artifacts.get("annotation_corrections"), Mapping) else {}
    rows = corrections.get("manual_visual_annotations") if isinstance(corrections.get("manual_visual_annotations"), list) else []
    generic = {"character present", "person", "person present", "unknown", "unidentified", "speaker"}
    named = []
    for row in rows:
        if not isinstance(row, Mapping):
            continue
        category = f"{row.get('category') or ''} {row.get('subcategory') or ''}".casefold()
        if "character" not in category and "identification" not in category:
            continue
        label = str(row.get("identity_affirmation") or row.get("custom_label") or row.get("label") or "").strip()
        if not label or label.casefold() in generic or " and " in label.casefold():
            continue
        row_start = float(row.get("start_seconds", row.get("timestamp_seconds", 0)) or 0)
        row_end = float(row.get("end_seconds", row_start) or row_start)
        # A track's distant keyframes can cross cuts and must not be treated as
        # continuous on-screen presence. Only its governed occurrence interval
        # participates in local presenter resolution.
        named.append({"label": label, "start": row_start, "end": row_end, "id": row.get("id")})
    candidates = []
    for label_key in {_normalise_text(row["label"]) for row in named}:
        same = [row for row in named if _normalise_text(row["label"]) == label_key]
        overlap = [row for row in same if _interval_overlap(start, end, row["start"], row["end"]) > 0]
        before = [row for row in same if row["end"] <= start and start - row["end"] <= 5.0]
        after = [row for row in same if row["start"] >= end and row["start"] - end <= 5.0]
        if overlap or (before and after):
            distance = 0.0 if overlap else min(start - row["end"] for row in before) + min(row["start"] - end for row in after)
            support = overlap or [max(before, key=lambda row: row["end"]), min(after, key=lambda row: row["start"])]
            candidates.append((len(overlap), -distance, support[0]["label"], support))
    if len(candidates) != 1 and candidates:
        best = max(candidates, key=lambda item: (item[0], item[1]))
        tied = [row for row in candidates if (row[0], row[1]) == (best[0], best[1])]
        if len(tied) != 1:
            return None
        candidates = tied
    if not candidates:
        return None
    _, _, label, support = candidates[0]
    return {
        "label": label,
        "status": "named_visual_continuity_candidate",
        "authority": "explicit_user_confirmation_of_character_presence",
        "maturity": "candidate_speaker_attribution",
        "source_artifact": "annotation_corrections.json",
        "supporting_visual_refs": [row.get("id") for row in support if row.get("id")],
        "selection_reason": "The same manually named on-screen character overlaps or brackets the utterance; this named visual continuity outranked a generic audiovisual activity label.",
        "qualification": "Named on-screen continuity supports a speaker candidate but is not a confirmed speaker assignment.",
        "rejected_layers": ["generic_active_speaker_synchrony"],
    }


def _source_context_presenter_candidate(artifacts: Mapping[str, Any], unit: Mapping[str, Any]) -> Dict[str, Any] | None:
    """Use governed source-role metadata only for utterances compatible with that role."""
    metadata = artifacts.get("source_media_metadata") if isinstance(artifacts.get("source_media_metadata"), Mapping) else {}
    annotations = metadata.get("user_annotations") if isinstance(metadata.get("user_annotations"), Mapping) else {}
    explicit = str(
        annotations.get("presenter") or annotations.get("interviewer") or
        metadata.get("presenter") or metadata.get("interviewer") or ""
    ).strip()
    context = " ".join(str(annotations.get(key) or "") for key in ("editor_notes", "source_context", "provenance_notes"))
    match = re.search(
        r"(?i:research video by|(?:phd\s+)?researcher|interviewer|presenter|host)\s+([A-ZÀ-ÖØ-Ý][\wÀ-ÖØ-öø-ÿ'’-]+(?:\s+[A-ZÀ-ÖØ-Ý][\wÀ-ÖØ-öø-ÿ'’-]+){1,3})",
        context,
    )
    label = explicit or (match.group(1).strip() if match else "")
    if not label:
        return None
    text = str(unit.get("text") or "").strip()
    interviewer_like = bool(re.match(
        r"^(?:(?:so|and|but)\s+)?(?:what|why|how|where|who|when|which|can|could|would|do|does|did|are|is|have|has)\b.*\?|^(?:hi\b|thank you\b|thanks\b|what about\b|how about\b)",
        text,
        re.I,
    ))
    if not interviewer_like:
        return None
    master = artifacts.get("master_schema") if isinstance(artifacts.get("master_schema"), Mapping) else {}
    snapshot = master.get("source_context_snapshot") if isinstance(master.get("source_context_snapshot"), Mapping) else {}
    confirmation = snapshot.get("confirmation") if isinstance(snapshot.get("confirmation"), Mapping) else {}
    user_confirmed = str(confirmation.get("authority") or "").casefold() in {"user_confirmed", "explicit_user_confirmation"}
    return {
        "label": label,
        "status": "analyst_confirmed" if user_confirmed else "source_context_presenter_candidate",
        "authority": "explicit_user_confirmation" if user_confirmed else "governed_source_media_annotation",
        "maturity": "mature_source_media_presenter" if user_confirmed else "candidate_speaker_attribution",
        "source_artifact": "source_media_metadata.json",
        "selection_reason": "User-confirmed Source Media context names the research presenter and outranks unresolved automatic speaker layers." if user_confirmed else "Governed source context names the research presenter, and the utterance has an interviewer-compatible question, greeting or closing form.",
        "qualification": "The confirmed presenter role proliferates as mature data only to interviewer-compatible turns; it does not label respondents, background media or every utterance in the file." if user_confirmed else "Source-level presenter metadata supports this bounded interviewer-turn candidate; it does not label respondents, background media or every utterance in the file.",
        "rejected_layers": ["unresolved_transcript_speaker"],
    }


def _resolve_reviewed_text(artifacts: Mapping[str, Any], unit: Mapping[str, Any]) -> Dict[str, Any]:
    raw_text = str(unit.get("text") or "").strip()
    interval = unit.get("time_interval") if isinstance(unit.get("time_interval"), Mapping) else {}
    start = _float_or(interval.get("start_ms")) / 1000.0
    end = _float_or(interval.get("end_ms"), _float_or(interval.get("start_ms"))) / 1000.0
    corrections = artifacts.get("annotation_corrections") if isinstance(artifacts.get("annotation_corrections"), Mapping) else {}
    candidates = []
    for collection in ("manual_transcript_entries", "text_substitutions"):
        for row in corrections.get(collection, []) if isinstance(corrections.get(collection), list) else []:
            if not isinstance(row, Mapping):
                continue
            corrected = row.get("corrected_value") or row.get("text") or row.get("value")
            if not str(corrected or "").strip():
                continue
            row_start = row.get("corrected_start_timestamp", row.get("target_start_timestamp", row.get("start")))
            row_end = row.get("corrected_end_timestamp", row.get("target_end_timestamp", row.get("end", row_start)))
            timed_match = row_start is not None and _interval_overlap(start, end, _float_or(row_start), _float_or(row_end, _float_or(row_start))) > 0
            text_match = _normalise_text(row.get("raw_value")) == _normalise_text(raw_text)
            if timed_match or text_match:
                candidates.append((2 if timed_match and text_match else 1, collection, row, str(corrected).strip()))
    if candidates:
        _, collection, row, corrected = max(candidates, key=lambda item: item[0])
        return {
            "text": corrected,
            "selected_layer": "reviewed_transcript_correction",
            "authority": "explicit_user_correction",
            "maturity": "manual_correction",
            "source_artifact": "annotation_corrections.json",
            "selection_reason": "Reviewed correction outranked aligned transcript and dependency-derived text.",
            "rejected_layers": ["aligned_transcript", "dependency_sfl_stage1"],
            "correction_ref": row.get("id"),
            "speaker_confirmation": row.get("speaker_confirmation"),
            "text_changed": corrected != raw_text,
            "original_text": raw_text,
            "collection": collection,
        }
    return {
        "text": raw_text,
        "selected_layer": "dependency_sfl_stage1" if unit.get("sfl_lite") else "aligned_transcript",
        "authority": "automatic_analysis",
        "maturity": "candidate",
        "source_artifact": "dependency_sfl_stage1.json" if unit.get("sfl_lite") else "transcript.json",
        "selection_reason": "No reviewed correction matched this source interval or wording.",
        "rejected_layers": [],
        "text_changed": False,
        "original_text": raw_text,
    }


def _communication_units(artifacts: Mapping[str, Any]) -> list[Dict[str, Any]]:
    sfl = artifacts.get("dependency_sfl_stage1") if isinstance(artifacts.get("dependency_sfl_stage1"), Mapping) else {}
    rows = sfl.get("utterances") if isinstance(sfl.get("utterances"), list) else []
    if rows:
        units = [dict(row) for row in rows if isinstance(row, Mapping) and str(row.get("text") or "").strip()]
        for unit in units:
            unit["text_resolution"] = _resolve_reviewed_text(artifacts, unit)
            unit["text"] = unit["text_resolution"]["text"]
    else:
        transcript = artifacts.get("transcript") if isinstance(artifacts.get("transcript"), Mapping) else {}
        segments = transcript.get("segments") if isinstance(transcript.get("segments"), list) else []
        units = [{
            "utterance_id": f"transcript:utterance:{index}",
            "speaker_id": row.get("speaker") or "UNKNOWN",
            "narrative_agent_ids": [str(value) for value in row.get("narrative_agent_ids", []) if str(value).strip()] if isinstance(row.get("narrative_agent_ids"), list) else [],
            "text": row.get("text"),
            "time_interval": {"start_ms": int(float(row.get("start") or 0) * 1000), "end_ms": int(float(row.get("end") or row.get("start") or 0) * 1000)},
            "interpretation_support": {"epistemic_status": "reported", "review_state": "candidate", "may_auto_confirm": False},
        } for index, row in enumerate(segments) if isinstance(row, Mapping) and str(row.get("text") or "").strip()]
        for unit in units:
            unit["text_resolution"] = _resolve_reviewed_text(artifacts, unit)
            unit["text"] = unit["text_resolution"]["text"]

    canonical_sources = artifacts.get("canonical_text_sources") if isinstance(artifacts.get("canonical_text_sources"), list) else []
    for source_index, payload in enumerate(canonical_sources):
        if not isinstance(payload, Mapping):
            continue
        source = payload.get("source") if isinstance(payload.get("source"), Mapping) else {}
        representation = payload.get("representation") if isinstance(payload.get("representation"), Mapping) else {}
        canonical_text = str(representation.get("text") or "")
        source_units = payload.get("units") if isinstance(payload.get("units"), Mapping) else {}
        sentence_rows = source_units.get("sentences") if isinstance(source_units.get("sentences"), list) else []
        for sentence_index, sentence in enumerate(sentence_rows):
            if not isinstance(sentence, Mapping):
                continue
            pointer = sentence.get("pointer") if isinstance(sentence.get("pointer"), Mapping) else {}
            text_range = pointer.get("text_range") if isinstance(pointer.get("text_range"), Mapping) else {}
            start_char, end_char = text_range.get("start_char"), text_range.get("end_char")
            if not isinstance(start_char, int) or not isinstance(end_char, int):
                continue
            text = canonical_text[start_char:end_char].strip()
            if not text:
                continue
            source_id = str(source.get("source_id") or f"canonical-text:{source_index}")
            units.append({
                "utterance_id": f"{source_id}:sentence:{sentence_index}",
                "speaker_id": "DOCUMENT_SOURCE",
                "text": text,
                "time_interval": {},
                "non_temporal": True,
                "source_artifact": "canonical_text.json",
                "source_pointer": pointer,
                "text_resolution": {
                    "text": text,
                    "authority": "admitted_canonical_text",
                    "maturity": "source_record",
                    "source_artifact": "canonical_text.json",
                    "source_id": source_id,
                    "source_version_id": source.get("source_version_id"),
                    "pointer": pointer,
                    "selection_reason": "The admitted canonical text and its Unicode-codepoint pointer are the governed source record.",
                },
                "interpretation_support": {"epistemic_status": "reported", "review_state": "candidate", "may_auto_confirm": False},
            })
    units.sort(key=_communication_unit_sort_key)
    return units


def _speech_act_for_unit(unit: Mapping[str, Any]) -> tuple[str, str]:
    text = str(unit.get("text") or "").strip()
    lower = text.casefold()
    sfl = unit.get("sfl_lite") if isinstance(unit.get("sfl_lite"), Mapping) else {}
    interpersonal = sfl.get("interpersonal") if isinstance(sfl.get("interpersonal"), Mapping) else {}
    speech_function = str(interpersonal.get("speech_function") or "").casefold()
    if speech_function == "question" or text.endswith("?"):
        return "question", "dependency/SFL speech function or question punctuation"
    if re.search(r"\b(sorry|apologi[sz]e|apologies)\b", lower):
        return "apology", "explicit apology marker"
    if re.search(r"\b(i refuse|we refuse|will not|won't|not going to)\b", lower):
        return "refusal", "explicit refusal or rejection marker"
    if re.search(r"\b(i need|we need|could you|would you|please)\b", lower):
        return "request", "explicit request marker"
    if re.search(r"^(stay|stop|look|listen|tell|give|leave|remember|control)\b", lower):
        return "command", "utterance-initial directive marker"
    if re.search(r"\b(warn|or else|there will be|you'll die|death of you)\b", lower):
        return "warning", "explicit warning or consequence marker"
    if re.search(r"\b(i promise|we promise|i will|we will)\b", lower):
        return "promise_candidate", "first-person future commitment marker"
    return "assertion", "declarative fallback; function remains a candidate"


_TOPIC_STOPWORDS = {
    "about", "after", "again", "also", "because", "before", "being", "between", "could", "does", "from",
    "have", "into", "just", "more", "only", "other", "should", "that", "their", "them", "then", "there",
    "these", "they", "this", "those", "through", "very", "what", "when", "where", "which", "while", "with",
    "would", "your", "you", "and", "are", "but", "for", "not", "the", "was", "were",
}
_TOPIC_LOW_INFORMATION = {
    "along", "everything", "get", "getting", "got", "look", "make", "one", "put", "thing", "things",
    "thought", "way", "work", "works",
}


def _probable_proper_name_reference(term: str, rows: list[Dict[str, Any]]) -> bool:
    """Flag a term in a multiword title-case reference without claiming identity."""
    if " " in term or len(rows) < 2:
        return False
    title_sequence = re.compile(r"\b[A-Z][^\W\d_'-]{1,}(?:\s+[A-Z][^\W\d_'-]{1,})+\b", flags=re.UNICODE)
    for row in rows:
        for match in title_sequence.finditer(str(row.get("text") or "")):
            if term in {part.casefold() for part in match.group(0).split()}:
                return True
    return False


def _topic_model_projection(nodes: list[Dict[str, Any]], artifacts: Mapping[str, Any]) -> Dict[str, Any]:
    """Project an existing quantitative product; retain a declared compatibility fallback."""
    term_occurrences: Dict[str, list[Dict[str, Any]]] = {}
    token_total = 0
    for node in nodes:
        text = str(node.get("text") or "")
        terms = [term.casefold() for term in re.findall(r"[^\W\d_][^\W_'-]{2,}", text, flags=re.UNICODE)]
        terms = [term for term in terms if term not in _TOPIC_STOPWORDS]
        token_total += len(terms)
        for term in sorted(set(terms)):
            temporal_scope = node.get("temporal_scope") if isinstance(node.get("temporal_scope"), Mapping) else {}
            scene_ids = []
            if node.get("temporal_anchor_valid") is not False:
                scene_ids = sorted({
                    str(scene.get("scene_id"))
                    for scene in _scene_support_for_interval(
                        artifacts,
                        float(temporal_scope.get("start") or 0),
                        float(temporal_scope.get("end") or temporal_scope.get("start") or 0),
                    )
                    if str(scene.get("scene_id") or "").strip()
                })
            term_occurrences.setdefault(term, []).append({
                "record_id": node.get("node_id"),
                "text": text,
                "speaker_id": node.get("speaker_id"),
                "presenter": node.get("presenter"),
                "narrative_agent_ids": node.get("narrative_agent_ids") if isinstance(node.get("narrative_agent_ids"), list) else [],
                "temporal_scope": temporal_scope,
                "scene_ids": scene_ids,
                "temporal_anchor_valid": node.get("temporal_anchor_valid"),
                "source_pointer": node.get("source_pointer"),
                "source_artifact": node.get("source_artifact"),
            })
    quantitative = artifacts.get("quan_analysis") if isinstance(artifacts.get("quan_analysis"), Mapping) else {}
    evidence_map = quantitative.get("evidence_map") if isinstance(quantitative.get("evidence_map"), Mapping) else {}
    phrase_rows = evidence_map.get("bigrams") if isinstance(evidence_map.get("bigrams"), list) else []
    term_family = "tfidf_terms" if isinstance(evidence_map.get("tfidf_terms"), list) and evidence_map.get("tfidf_terms") else "frequent_terms"
    term_rows = evidence_map.get(term_family) if isinstance(evidence_map.get(term_family), list) else []
    quantitative_family = f"bigrams + {term_family}" if phrase_rows else term_family
    quantitative_rows = [*phrase_rows, *term_rows]
    quantitative_seeds: list[str] = []
    for row in quantitative_rows:
        if not isinstance(row, Mapping):
            continue
        seed = str(row.get("term") or row.get("phrase") or "").strip().casefold()
        if seed and seed not in quantitative_seeds:
            quantitative_seeds.append(seed)
    corrections = artifacts.get("annotation_corrections") if isinstance(artifacts.get("annotation_corrections"), Mapping) else {}
    topic_corrections = {
        str(row.get("candidate_id")): row
        for row in corrections.get("topic_candidate_corrections", []) if isinstance(corrections.get("topic_candidate_corrections"), list)
        if isinstance(row, Mapping) and str(row.get("candidate_id") or "").strip()
    }
    excluded_candidates = []
    if quantitative_seeds:
        ranked = []
        for seed in quantitative_seeds:
            seed_terms = [part for part in seed.split() if part]
            rows = term_occurrences.get(seed, []) if len(seed_terms) == 1 else []
            if not rows:
                phrase_pattern = re.compile(rf"(?<!\w){re.escape(seed)}(?!\w)", flags=re.IGNORECASE)
                rows = [
                    occurrence
                    for node in nodes
                    if phrase_pattern.search(str(node.get("text") or ""))
                    for occurrence in [{
                        "record_id": node.get("node_id"),
                        "text": str(node.get("text") or ""),
                        "speaker_id": node.get("speaker_id"),
                        "presenter": node.get("presenter"),
                        "narrative_agent_ids": node.get("narrative_agent_ids") if isinstance(node.get("narrative_agent_ids"), list) else [],
                        "temporal_scope": node.get("temporal_scope") if isinstance(node.get("temporal_scope"), Mapping) else {},
                        "scene_ids": sorted({str(scene.get("scene_id")) for scene in _scene_support_for_interval(artifacts, float((node.get("temporal_scope") or {}).get("start") or 0), float((node.get("temporal_scope") or {}).get("end") or 0)) if str(scene.get("scene_id") or "").strip()}) if node.get("temporal_anchor_valid") is not False else [],
                        "temporal_anchor_valid": node.get("temporal_anchor_valid"),
                        "source_pointer": node.get("source_pointer"),
                        "source_artifact": node.get("source_artifact"),
                    }]
                ]
            if rows:
                candidate_id = f"topic-candidate:{hashlib.sha256(seed.encode('utf-8')).hexdigest()[:16]}"
                correction = topic_corrections.get(candidate_id) or {}
                analyst_reviewed = str(correction.get("decision") or "") in {"revise", "confirm", "reject"}
                exclusion_reason = (
                    "low_information_lexeme" if len(seed_terms) == 1 and seed in _TOPIC_LOW_INFORMATION else
                    "probable_named_reference" if len(seed_terms) == 1 and _probable_proper_name_reference(seed, rows) else
                    None
                )
                if exclusion_reason and not analyst_reviewed:
                    excluded_candidates.append({
                        "candidate_id": candidate_id,
                        "label": seed,
                        "reason": exclusion_reason,
                        "document_frequency": len(rows),
                        "source_record_ids": [str(row.get("record_id")) for row in rows],
                    })
                    continue
                ranked.append((seed, rows))
                if len(ranked) >= 12:
                    break
        method = f"existing quantitative analysis · {quantitative_family.replace('_', ' ')}"
        method_state = "operational_existing_producer"
        producer = {
            "producer_id": "quantitative_analysis",
            "source_artifact": str((artifacts.get("quan_analysis_provenance") or {}).get("source_artifact") or "quan_analysis.json"),
            "artifact_sha256": (artifacts.get("quan_analysis_provenance") or {}).get("artifact_sha256"),
            "fallback_used": False,
        }
    else:
        ranked = sorted(
            ((term, rows) for term, rows in term_occurrences.items() if len(rows) >= 2 and term not in _TOPIC_LOW_INFORMATION and not _probable_proper_name_reference(term, rows)),
            key=lambda item: (-len(item[1]), item[0]),
        )[:12]
        method = "compatibility fallback · repeated-term document frequency"
        method_state = "compatibility_fallback"
        producer = {
            "producer_id": "communications_topic_projection",
            "source_artifact": None,
            "artifact_sha256": None,
            "fallback_used": True,
            "reason": "The existing quantitative-analysis artifact was unavailable or contained no term evidence.",
        }
    candidates = []
    for term, rows in ranked:
        speakers = sorted({str(row.get("speaker_id")) for row in rows if str(row.get("speaker_id") or "").upper() not in {"", "UNKNOWN", "DOCUMENT_SOURCE"}})
        narrative_agents = sorted({str(agent_id) for row in rows for agent_id in row.get("narrative_agent_ids", []) if str(agent_id).strip()})
        candidate_id = f"topic-candidate:{hashlib.sha256(term.encode('utf-8')).hexdigest()[:16]}"
        correction = topic_corrections.get(candidate_id) or {}
        decision = str(correction.get("decision") or "candidate")
        candidates.append({
            "candidate_id": candidate_id,
            "label": str(correction.get("label") or term),
            "generated_label": term,
            "status": "analyst_confirmed" if decision == "confirm" else "analyst_rejected" if decision == "reject" else "edited_candidate" if decision == "revise" else "candidate",
            "review_state": decision,
            "review_correction_id": correction.get("id"),
            "thread_description": str(correction.get("description") or ""),
            "review_note": str(correction.get("review_note") or ""),
            "document_frequency": len(rows),
            "coverage_ratio": round(len(rows) / max(1, len(nodes)), 6),
            "speaker_ids": speakers,
            "narrative_agent_ids": narrative_agents,
            "occurrences": rows,
            "qualification": "Repeated lexical evidence is a review candidate, not an analyst-confirmed topic or factual finding.",
        })
    confirmed_topics = []
    for candidate in candidates:
        if candidate["status"] != "analyst_confirmed" or not candidate.get("review_correction_id"):
            continue
        generated_label = str(candidate.get("generated_label") or candidate["label"])
        confirmed_topics.append({
            "topic_id": f"topic:{hashlib.sha256(candidate['candidate_id'].encode('utf-8')).hexdigest()[:16]}",
            "label": candidate["label"],
            "definition": candidate.get("thread_description") or f"Source contributions containing the reviewed lexical evidence ‘{generated_label}’.",
            "inclusion_criteria": [f"Contains the producer-selected term or phrase ‘{generated_label}’ within a governed source unit."],
            "exclusion_criteria": ["No claim is made about synonymy, irony, negation, intent, or factual truth without separate analyst review."],
            "candidate_ids": [candidate["candidate_id"]],
            "decision_receipt_id": candidate["review_correction_id"],
            "source_record_ids": [str(row.get("record_id")) for row in candidate["occurrences"]],
            "occurrence_count": len(candidate["occurrences"]),
            "review_state": "analyst_confirmed",
            "qualification": "A governed codebook projection of an explicit analyst correction; occurrence membership remains lexical and source-linked.",
        })
    aggregate_records = []
    for candidate in candidates:
        if candidate["status"] == "analyst_rejected":
            continue
        topic_ref = candidate["candidate_id"]
        for metric, subject_key, subject_ids in (
            ("speaker_topic", "speaker_id", candidate["speaker_ids"]),
            ("narrative_agent_topic", "narrative_agent_id", candidate["narrative_agent_ids"]),
            ("scene_topic", "scene_id", sorted({scene_id for row in candidate["occurrences"] for scene_id in row.get("scene_ids", [])})),
        ):
            for subject_id in subject_ids:
                matched = [
                    row for row in candidate["occurrences"]
                    if subject_id in (
                        [str(row.get("speaker_id"))] if metric == "speaker_topic" else
                        row.get("narrative_agent_ids", []) if metric == "narrative_agent_topic" else
                        row.get("scene_ids", [])
                    )
                ]
                aggregate_records.append({
                    "aggregate_id": f"{metric}:{hashlib.sha256(f'{subject_id}:{topic_ref}'.encode('utf-8')).hexdigest()[:16]}",
                    "metric": metric,
                    subject_key: subject_id,
                    "subject_id": subject_id,
                    "topic_candidate_id": topic_ref,
                    "topic_label": candidate["label"],
                    "occurrence_count": len(matched),
                    "source_record_ids": [str(row.get("record_id")) for row in matched],
                    "review_state": candidate["status"],
                    "qualification": "A source-linked distribution candidate; confirmation records an analyst review, not a factual finding.",
                })
    aggregate_states = {
        metric: "candidate" if any(row["metric"] == metric for row in aggregate_records) else unavailable
        for metric, unavailable in (
            ("speaker_topic", "not_available_without_speaker_attribution"),
            ("narrative_agent_topic", "not_available_without_explicit_narrative_agent_reference"),
            ("scene_topic", "not_available_without_governed_scene_membership"),
        )
    }
    return {
        "schema": "datascene.topic_model_projection.v2",
        "companion_schema_version": "0.1.1",
        "status": "candidate" if candidates else "not_available",
        "method": method,
        "method_state": method_state,
        "producer": producer,
        "candidate_policy": {
            "schema": "datascene.topic_candidate_policy.v1",
            "phrase_precedence": "producer_supplied_bigrams_before_terms",
            "proper_name_policy": "exclude_probable_named_references_unless_analyst_confirmed",
            "low_information_policy": "exclude_governed_low_information_lexemes_unless_analyst_confirmed",
            "excluded_count": len(excluded_candidates),
        },
        "excluded_candidates": excluded_candidates,
        "corpus": {"unit_count": len(nodes), "token_count": token_total, "source_linked": True},
        "topic_candidates": candidates,
        "confirmed_topics": confirmed_topics,
        "aggregates": aggregate_states,
        "aggregate_records": aggregate_records,
        "limitations": [
            "Candidates reuse quantitative term or phrase evidence and do not resolve synonymy, polysemy, irony, negation, or topic importance.",
            "Probable proper-name references and governed low-information lexemes are excluded from topic candidates, but remain traceable in the filtering report.",
            "Analyst confirmation is required before a candidate becomes a governed topic.",
        ],
    }


def _presenter_for_interval(artifacts: Mapping[str, Any], unit: Mapping[str, Any], start: float, end: float) -> Dict[str, Any]:
    alternatives = []
    ledger = artifacts.get("canonical_decision_ledger") if isinstance(artifacts.get("canonical_decision_ledger"), Mapping) else {}
    decisions = []
    for row in ledger.get("decisions", []) if isinstance(ledger.get("decisions"), list) else []:
        if not isinstance(row, Mapping) or row.get("property") != "speaker.assignment" or row.get("validity", "current") != "current":
            continue
        scope = row.get("scope") if isinstance(row.get("scope"), Mapping) else {}
        overlap = _interval_overlap(start, end, float(scope.get("start_seconds") or 0), float(scope.get("end_seconds") or scope.get("start_seconds") or 0))
        if overlap > 0 and str(row.get("value") or "").strip():
            decisions.append((overlap, row))
    if decisions:
        row = max(decisions, key=lambda item: item[0])[1]
        return {"label": row.get("value"), "status": "analyst_confirmed", "authority": row.get("authority"), "maturity": row.get("maturity"), "source_artifact": "decision_ledger.json", "selection_reason": "Current canonical speaker decision outranked schema assignments, transcript labels and audiovisual candidates.", "rejected_layers": ["master_schema_speaker_assignment", "transcript_speaker", "active_speaker_synchrony"]}

    master = artifacts.get("master_schema") if isinstance(artifacts.get("master_schema"), Mapping) else {}
    assignments = []
    for row in master.get("speaker_assignment_annotations", []) if isinstance(master.get("speaker_assignment_annotations"), list) else []:
        if not isinstance(row, Mapping):
            continue
        scope = row.get("interval") if isinstance(row.get("interval"), Mapping) else {}
        overlap = _interval_overlap(start, end, float(scope.get("start_seconds") or 0), float(scope.get("end_seconds") or scope.get("start_seconds") or 0))
        if overlap > 0 and str(row.get("speaker_label") or "").strip():
            assignments.append((overlap * float(row.get("confirmation_probability") or 1), row))
    if assignments:
        row = max(assignments, key=lambda item: item[0])[1]
        return {"label": row.get("speaker_label"), "status": "analyst_confirmed", "authority": row.get("authority"), "maturity": row.get("maturity"), "confidence": row.get("confirmation_probability"), "source_artifact": "vaa1_annotation_master_schema.json", "selection_reason": "Confirmed source-timed speaker assignment outranked transcript labels and audiovisual candidates.", "rejected_layers": ["transcript_speaker", "active_speaker_synchrony"]}

    resolution = unit.get("text_resolution") if isinstance(unit.get("text_resolution"), Mapping) else {}
    if str(resolution.get("speaker_confirmation") or "").strip():
        return {"label": resolution.get("speaker_confirmation"), "status": "analyst_confirmed", "authority": "explicit_user_confirmation", "maturity": "analyst_confirmed", "source_artifact": "annotation_corrections.json", "selection_reason": "Speaker confirmation attached to the reviewed transcript correction outranked transcript and audiovisual candidates.", "rejected_layers": ["transcript_speaker", "active_speaker_synchrony"]}
    speaker = str(unit.get("speaker_id") or "UNKNOWN")
    if speaker.upper() != "UNKNOWN":
        return {"label": speaker, "status": "speaker_attributed", "authority": "aligned_transcript", "maturity": "candidate", "source_artifact": "dependency_sfl_stage1.json", "selection_reason": "No confirmed assignment overlapped; the aligned transcript label outranked audiovisual candidates.", "rejected_layers": ["active_speaker_synchrony"]}
    visual_continuity = _named_visual_continuity_presenter(artifacts, start, end)
    if visual_continuity:
        return visual_continuity
    source_context_presenter = _source_context_presenter_candidate(artifacts, unit)
    if source_context_presenter:
        return source_context_presenter
    synchrony = artifacts.get("active_speaker_synchrony") if isinstance(artifacts.get("active_speaker_synchrony"), Mapping) else {}
    candidates = []
    for row in synchrony.get("measurements", []) if isinstance(synchrony.get("measurements"), list) else []:
        if not isinstance(row, Mapping):
            continue
        scope = row.get("source_interval") if isinstance(row.get("source_interval"), Mapping) else {}
        row_start, row_end = float(scope.get("start") or 0), float(scope.get("end") or scope.get("start") or 0)
        overlap = max(0.0, min(end, row_end) - max(start, row_start))
        label = str(row.get("identity_label") or "").strip()
        if label.casefold() in {"character present", "person", "person present", "unknown", "unidentified", "speaker"}:
            continue
        if overlap > 0 and label:
            candidates.append((overlap * float(row.get("probability") or 0), row))
    if candidates:
        row = max(candidates, key=lambda item: item[0])[1]
        return {
            "label": row.get("identity_label"), "status": "active_speaker_candidate",
            "confidence": row.get("probability"), "source_artifact": "active_speaker_synchrony.json",
            "qualification": "Candidate audiovisual attribution; analyst confirmation remains required.",
            "selection_reason": "No governed speaker assignment or transcript label was available.", "rejected_layers": [],
        }
    return {"label": "Unattributed speaker", "status": "unresolved", "source_artifact": "dependency_sfl_stage1.json", "selection_reason": "No matching speaker layer was available.", "rejected_layers": []}


def _usable_presenter_label(presenter: Mapping[str, Any] | None) -> str:
    label = str((presenter or {}).get("label") or "").strip()
    if _normalise_text(label) in {"", "unknown", "unattributed speaker", "speaker", "character present", "person present"}:
        return ""
    return label


def _dialogue_context(nodes: list[Dict[str, Any]], target_index: int, *, lookback_seconds: float = DIALOGUE_CONTEXT_LOOKBACK_SECONDS) -> Dict[str, Any]:
    """Recover the bounded exchange, rather than treating a relation as a two-line edge."""
    target = nodes[target_index]
    target_start = float((target.get("temporal_scope") or {}).get("start") or 0)
    context = [target]
    for prior in reversed(nodes[:target_index]):
        if not prior.get("temporal_anchor_valid", True):
            continue
        prior_end = float((prior.get("temporal_scope") or {}).get("end") or 0)
        if target_start - prior_end > lookback_seconds:
            break
        context.append(prior)
    context.reverse()
    participants: list[str] = []
    turns = []
    for row in context:
        label = _usable_presenter_label(row.get("presenter") if isinstance(row.get("presenter"), Mapping) else {})
        if label and _normalise_text(label) not in {_normalise_text(item) for item in participants}:
            participants.append(label)
        turns.append({
            "node_id": row.get("node_id"),
            "start": (row.get("temporal_scope") or {}).get("start"),
            "end": (row.get("temporal_scope") or {}).get("end"),
            "presenter": label or "unresolved",
            "text": row.get("text"),
        })
    return {
        "start": (context[0].get("temporal_scope") or {}).get("start") if context else target_start,
        "end": (target.get("temporal_scope") or {}).get("end"),
        "participants": participants,
        "turns": turns,
        "method": "bounded source-time turn continuity",
        "review_state": "candidate",
        "qualification": "The exchange is saved automatically as a reviewable candidate; temporal adjacency does not by itself prove addressee intent.",
    }


def _scene_support_for_interval(artifacts: Mapping[str, Any], start: float, end: float) -> list[Dict[str, Any]]:
    bundle = artifacts.get("mise_en_scene_scene_cards") if isinstance(artifacts.get("mise_en_scene_scene_cards"), Mapping) else {}
    cards = bundle.get("scene_cards") if isinstance(bundle.get("scene_cards"), list) else []
    support = []
    for card in cards:
        if not isinstance(card, Mapping):
            continue
        scope = card.get("time_interval") if isinstance(card.get("time_interval"), Mapping) else {}
        card_start = float(scope.get("start_ms") or 0) / 1000.0
        card_end = float(scope.get("end_ms") or scope.get("start_ms") or 0) / 1000.0
        if _interval_overlap(start, end, card_start, card_end) <= 0:
            continue
        support.append({"scene_id": card.get("scene_id"), "label": card.get("display_title") or card.get("title"), "start": card_start, "end": card_end})
    return support


def _dialogue_constellation(
    prior: Mapping[str, Any],
    current: Mapping[str, Any],
    *,
    scene_support: list[Dict[str, Any]],
) -> Dict[str, Any]:
    """Score cheap, already-produced signals without converting them to mature truth."""
    prior_presenter = prior.get("presenter") if isinstance(prior.get("presenter"), Mapping) else {}
    current_presenter = current.get("presenter") if isinstance(current.get("presenter"), Mapping) else {}
    prior_label = _usable_presenter_label(prior_presenter)
    current_label = _usable_presenter_label(current_presenter)
    prior_end = _float_or((prior.get("temporal_scope") or {}).get("end"))
    current_start = _float_or((current.get("temporal_scope") or {}).get("start"))
    gap = max(0.0, current_start - prior_end)
    prior_text = str(prior.get("text") or "").strip()
    current_text = str(current.get("text") or "").strip()
    pragmatic_response = prior_text.endswith("?") or bool(re.search(r"\b(you|your|we|us)\b", f"{prior_text} {current_text}", re.I))
    confirmed_states = {"analyst_confirmed", "manual_correction", "mature_user_correction"}
    confirmed_presenters = sum(
        str(row.get("status") or row.get("maturity") or "").casefold() in confirmed_states
        for row in (prior_presenter, current_presenter)
    )
    named_visual = sum("visual_continuity" in str(row.get("status") or "") for row in (prior_presenter, current_presenter))
    signals = {
        "distinct_attributed_presenters": bool(prior_label and current_label and _normalise_text(prior_label) != _normalise_text(current_label)),
        "turn_gap_seconds": round(gap, 3),
        "temporal_continuity": gap <= DIALOGUE_MAX_TURN_GAP_SECONDS,
        "confirmed_presenter_count": confirmed_presenters,
        "named_visual_continuity_count": named_visual,
        "shared_scene_support_count": len(scene_support),
        "pragmatic_response_cue": pragmatic_response,
    }
    score = 0.45
    score += 0.2 if gap <= 2.0 else 0.1 if gap <= DIALOGUE_MAX_TURN_GAP_SECONDS else 0.0
    score += min(0.16, confirmed_presenters * 0.08)
    score += min(0.08, named_visual * 0.04)
    score += 0.06 if scene_support else 0.0
    score += 0.05 if pragmatic_response else 0.0
    score = round(min(score, 1.0), 3)
    return {
        "method": "datascene.dialogue.constellation.v1",
        "signals": signals,
        "support_score": score,
        "support_band": "strong_candidate" if score >= 0.75 else "candidate" if score >= 0.55 else "weak_candidate",
        "computational_profile": "reuses selected presenter, transcript timing/text and scene-card projections; no new model inference",
        "epistemic_ceiling": "candidate",
        "qualification": "Constellational support ranks a possible exchange; it does not establish a directed addressee, intent, truth or mature dialogue relation.",
    }


def _communicative_action(act: str, text: str) -> tuple[str, str]:
    lower = text.casefold()
    if act == "question" and re.search(r"\b(why|how|really|who)\b", lower):
        return "challenging", "question form with an explicit challenge marker"
    if act in {"request", "command"}:
        return "coordinating", "request or directive form"
    if act == "warning":
        return "challenging", "explicit warning or consequence marker"
    if re.search(r"\b(we must|join|together|everyone|all of us)\b", lower):
        return "mobilizing", "collective-action marker"
    if re.search(r"\b(trust|believe|because|therefore|proof|evidence)\b", lower):
        return "persuading", "reason, credibility or persuasion marker"
    return "informing", "declarative communicative-function candidate"


def _argument_nature(role: str, act: str, text: str) -> str:
    lower = text.casefold()
    if act == "question":
        return "question_or_challenge"
    if re.search(r"\b(because|therefore|thus|consequently|caused?|leads? to)\b", lower):
        return "causal_reasoning_candidate"
    if re.search(r"\b(must|should|ought|need to|have to)\b", lower):
        return "normative_or_action_claim"
    if re.search(r"\b(best|worst|good|bad|right|wrong|valuable|dangerous|important)\b", lower):
        return "evaluative_claim"
    if role in {"premise", "conclusion", "rebuttal", "qualifier"}:
        return f"{role}_function"
    return "descriptive_or_factual_claim_candidate"


def _rhetorical_devices(text: str) -> list[Dict[str, str]]:
    lower = text.casefold()
    devices = []
    rules = [
        ("contrast", r"\b(but|however|although|yet|instead)\b", "explicit contrast marker"),
        ("appeal_to_authority", r"\b(according to|orders?|law|authority|expert)\b", "explicit authority marker"),
        ("pathos_candidate", r"\b(fear|die|death|love|hate|betray|brother|family)\b", "affect-laden lexical marker"),
        ("ethos_candidate", r"\b(trust me|i know|i swear|my word)\b", "speaker-credibility marker"),
        ("logos_candidate", r"\b(because|therefore|thus|if|then|evidence|proof)\b", "reasoning marker"),
    ]
    for label, pattern, rationale in rules:
        if re.search(pattern, lower):
            devices.append({"class": label, "rationale": rationale})
    words = re.findall(r"[a-z']+", lower)
    repeated = sorted({word for word in words if len(word) > 3 and words.count(word) > 1})
    if repeated:
        devices.append({"class": "repetition_candidate", "rationale": f"repeated lexical item(s): {', '.join(repeated)}"})
    return devices


def _apply_communication_attribute_corrections(
    records_by_family: Dict[str, list[Dict[str, Any]]], artifacts: Mapping[str, Any]
) -> None:
    corrections = artifacts.get("annotation_corrections") if isinstance(artifacts.get("annotation_corrections"), Mapping) else {}
    rows = corrections.get("communication_attribute_corrections") if isinstance(corrections.get("communication_attribute_corrections"), list) else []
    by_key = {
        (str(row.get("family_id") or ""), str(row.get("record_id") or "")): row
        for row in rows if isinstance(row, Mapping)
    }
    field_map = {"class": "class", "evidence": "text", "basis": "rationale"}
    for family_id, records in records_by_family.items():
        for record in records:
            correction = by_key.get((family_id, str(record.get("record_id") or "")))
            if not correction:
                continue
            values = correction.get("values") if isinstance(correction.get("values"), Mapping) else {}
            applied = {}
            for public_name, record_name in field_map.items():
                value = values.get(public_name)
                if value is not None and str(value).strip():
                    record[record_name] = str(value).strip()
                    applied[public_name] = str(value).strip()
            if applied:
                record["review_state"] = "analyst_confirmed"
                record["maturity"] = "mature_user_correction"
                record["attribute_corrections"] = applied
                record.setdefault("input_traceback", {})["attribute_correction"] = {
                    "selected_layer": "reviewed_communication_attribute",
                    "source_artifact": "annotation_corrections.json",
                    "correction_ref": correction.get("id"),
                    "selection_reason": "The explicit analyst correction outranked the generated analytical projection.",
                }


def build_communication_profile(artifacts: Mapping[str, Any]) -> Dict[str, Any]:
    """Project source-bound communication candidates without validating their truth."""
    units = _communication_units(artifacts)
    nodes: list[Dict[str, Any]] = []
    edges: list[Dict[str, Any]] = []
    timed: list[Dict[str, Any]] = []
    speech_acts: Counter[str] = Counter()
    argument_roles: Counter[str] = Counter()
    discourse_relations: Counter[str] = Counter()
    process_types: Counter[str] = Counter()
    moods: Counter[str] = Counter()
    modality_count = 0
    theme_count = 0
    records_by_family: Dict[str, list[Dict[str, Any]]] = {key: [] for key in (
        "argument_detection", "speech_acts", "communicative_action", "rhetorical_construction",
        "discourse_relations", "sfl", "narrative_construction", "comparative_narratives", "multimodal_communication",
    )}

    for index, unit in enumerate(units):
        text = str(unit.get("text") or "").strip()
        text_resolution = unit.get("text_resolution") if isinstance(unit.get("text_resolution"), Mapping) else {}
        lower = text.casefold()
        interval = unit.get("time_interval") if isinstance(unit.get("time_interval"), Mapping) else {}
        start = _float_or(interval.get("start_ms")) / 1000.0
        end = _float_or(interval.get("end_ms"), _float_or(interval.get("start_ms"))) / 1000.0
        act, act_method = _speech_act_for_unit(unit)
        presenter = (
            {"label": "Document source", "status": "not_applicable", "source_artifact": "canonical_text.json", "selection_reason": "A document sentence has no audiovisual presenter assignment."}
            if unit.get("non_temporal")
            else _presenter_for_interval(artifacts, unit, start, end)
        )
        speech_acts[act] += 1
        role = "claim" if act in {"assertion", "warning", "promise_candidate"} else "communicative_unit"
        relation = None
        if re.search(r"\b(because|since)\b", lower):
            role, relation = "premise", "supports"
        elif re.search(r"\b(therefore|thus|consequently|so)\b", lower):
            role, relation = "conclusion", "supports"
        elif re.search(r"\b(but|however|although|yet)\b", lower):
            role, relation = "rebuttal", "qualifies"
        elif re.search(r"\b(maybe|perhaps|probably|possibly|likely)\b", lower):
            role = "qualifier"
        argument_roles[role] += 1
        argument_nature = _argument_nature(role, act, text)
        node_id = str(unit.get("utterance_id") or f"communication:utterance:{index}")
        node = {
            "node_id": node_id,
            "ontology_class": "datascene.forensic.communication:utterance",
            "text": text,
            "speaker_id": unit.get("speaker_id") or "UNKNOWN",
            "presenter": presenter,
            "narrative_agent_ids": [str(value) for value in unit.get("narrative_agent_ids", []) if str(value).strip()] if isinstance(unit.get("narrative_agent_ids"), list) else [],
            "temporal_scope": {"start": start, "end": end},
            "speech_act": act,
            "argument_role": role,
            "argument_class": argument_nature,
            "epistemic_status": "reported",
            "truth_status": "undetermined",
            "review_state": "candidate",
            "method": act_method,
            "source_artifact": unit.get("source_artifact") or ("dependency_sfl_stage1.json" if unit.get("sfl_lite") else "transcript.json"),
            "source_pointer": unit.get("source_pointer"),
            "input_traceback": {"text": text_resolution, "presenter": presenter, "source_pointer": unit.get("source_pointer")},
            "temporal_anchor_valid": _valid_finite_number(interval.get("start_ms")) and _valid_finite_number(interval.get("end_ms", interval.get("start_ms"))),
        }
        nodes.append(node)
        base_record = {"record_id": node_id, "start": start, "end": end, "text": text, "presenter": presenter, "source_artifact": text_resolution.get("source_artifact") or node["source_artifact"], "source_pointer": node.get("source_pointer"), "temporal_anchor_valid": node["temporal_anchor_valid"], "review_state": "candidate", "input_traceback": {"text": text_resolution, "presenter": presenter, "source_pointer": node.get("source_pointer")}}
        records_by_family["argument_detection"].append({**base_record, "producer": COMMUNICATION_PRODUCERS["argument_detection"], "class": f"{role} · {argument_nature}", "argument_role": role, "argument_class": argument_nature, "rationale": "explicit connective and utterance-form rule", "truth_status": "undetermined"})
        records_by_family["speech_acts"].append({**base_record, "producer": COMMUNICATION_PRODUCERS["speech_acts"], "class": act, "rationale": act_method})
        action, action_rationale = _communicative_action(act, text)
        records_by_family["communicative_action"].append({**base_record, "producer": COMMUNICATION_PRODUCERS["communicative_action"], "class": action, "rationale": action_rationale})
        for device in _rhetorical_devices(text):
            records_by_family["rhetorical_construction"].append({**base_record, "producer": COMMUNICATION_PRODUCERS["rhetorical_construction"], **device})
        if relation and index and node.get("temporal_anchor_valid") and nodes[index - 1].get("temporal_anchor_valid"):
            previous_node = nodes[index - 1]
            previous_presenter = previous_node.get("presenter") if isinstance(previous_node.get("presenter"), Mapping) else {}
            dialogue_context = _dialogue_context(nodes, index)
            dialogue_participants = dialogue_context["participants"]
            dialogue_context["scene_support"] = _scene_support_for_interval(
                artifacts, float(dialogue_context["start"] or 0), float(dialogue_context["end"] or 0)
            )
            dialogue_context["constellation"] = _dialogue_constellation(
                previous_node, node, scene_support=dialogue_context["scene_support"]
            )
            discourse_relations[relation] += 1
            edges.append({
                "edge_id": f"communication:edge:{index - 1}:{index}:{relation}",
                "source_node_id": nodes[index - 1]["node_id"],
                "target_node_id": node_id,
                "relation": relation,
                "epistemic_status": "inferred",
                "independence": "shared_source",
                "review_state": "candidate",
                "method": "explicit discourse connective rule",
            })
            records_by_family["discourse_relations"].append({
                **base_record, "producer": COMMUNICATION_PRODUCERS["discourse_relations"], "class": relation,
                "text": {"prior_contribution": previous_node["text"], "related_contribution": text, "dialogue_participants": dialogue_participants},
                "rationale": f"Explicit discourse connective rule; dialogue context: {' ↔ '.join(dialogue_participants) if dialogue_participants else 'participants unresolved'}.",
                "source_node_id": previous_node["node_id"], "source_text": previous_node["text"],
                "source_presenter": previous_presenter, "target_node_id": node_id, "target_text": text,
                "target_presenter": presenter, "dialogue_participants": dialogue_participants,
                "dialogue_context": dialogue_context,
                "constellational_support": dialogue_context["constellation"],
                "candidate_persistence": "communicational_profile.json",
            })
        sfl_lite = unit.get("sfl_lite") if isinstance(unit.get("sfl_lite"), Mapping) else {}
        ideational = sfl_lite.get("ideational") if isinstance(sfl_lite.get("ideational"), Mapping) else {}
        interpersonal = sfl_lite.get("interpersonal") if isinstance(sfl_lite.get("interpersonal"), Mapping) else {}
        textual = sfl_lite.get("textual") if isinstance(sfl_lite.get("textual"), Mapping) else {}
        if ideational.get("process_type"):
            process_types[str(ideational["process_type"])] += 1
        if textual.get("sentence_type"):
            moods[str(textual["sentence_type"])] += 1
        modality_count += len(interpersonal.get("modality") or [])
        theme_count += int(bool(textual.get("theme_candidate")))
        dependency_state = "stale_after_reviewed_correction" if text_resolution.get("text_changed") else "current_for_selected_text"
        process_type = ideational.get("process_type") or "undetermined"
        participants = ideational.get("participants") if isinstance(ideational.get("participants"), Mapping) else {}
        circumstances = ideational.get("circumstances") if isinstance(ideational.get("circumstances"), list) else []
        mood = textual.get("sentence_type") or "undetermined"
        speech_function = interpersonal.get("speech_function") or "undetermined"
        modalities = interpersonal.get("modality") if isinstance(interpersonal.get("modality"), list) else []
        theme = textual.get("theme_candidate")
        stance = interpersonal.get("stance") if isinstance(interpersonal.get("stance"), list) else []
        affect = interpersonal.get("affect") if isinstance(interpersonal.get("affect"), list) else []
        sfl_records = [
            {
                "suffix": "transitivity", "class": f"transitivity · {process_type}",
                "text": {"wording": text, "participants": participants, "circumstances": circumstances},
                "rationale": "Clause process and participant roles projected from the selected dependency layer.",
                "process_type": process_type, "participants": participants,
            },
            {
                "suffix": "mood", "class": f"mood · {mood}",
                "text": {"wording": text, "sentence_type": mood, "speech_function": speech_function},
                "rationale": "Interpersonal mood combines sentence form with the projected speech function.",
                "mood": mood,
            },
            {
                "suffix": "theme", "class": "theme / rheme",
                "text": {"theme": theme or "not resolved", "rheme": text[len(str(theme or '')):].strip() if theme else text},
                "rationale": "The initial textual theme is separated from the remaining clause contribution.",
                "theme": theme,
            },
        ]
        if modalities:
            sfl_records.append({
                "suffix": "modality", "class": "modality",
                "text": {"wording": text, "annotations": modalities},
                "rationale": "Modal auxiliaries are reported with their projected type and strength.",
                "modality": modalities,
            })
        if stance or affect or interpersonal.get("intensity") not in (None, "", "normal"):
            sfl_records.append({
                "suffix": "appraisal", "class": "appraisal",
                "text": {"wording": text, "stance": stance, "affect": affect, "intensity": interpersonal.get("intensity") or "normal"},
                "rationale": "Stance, affect and marked intensity are retained as bounded appraisal cues.",
            })
        for sfl_record in sfl_records:
            records_by_family["sfl"].append({
                **base_record, **sfl_record,
                "record_id": f"{node_id}:sfl:{sfl_record['suffix']}",
                "producer": COMMUNICATION_PRODUCERS["sfl"], "dependency_state": dependency_state,
            })
        timed.append({
            "utterance_id": node_id,
            "start": start,
            "end": end,
            "text": text,
            "speaker_id": node["speaker_id"],
            "presenter": presenter,
            "speech_act": act,
            "argument_role": role,
            "epistemic_status": "reported",
            "truth_status": "undetermined",
            "source_artifact": node["source_artifact"],
            "input_traceback": node["input_traceback"],
            "temporal_anchor_valid": node["temporal_anchor_valid"],
            "source_pointer": node.get("source_pointer"),
        })

    # Dialogue participation is a discourse record in its own right. It must not
    # depend on an explicit connective ("so", "but", "because"), because that
    # discarded most exchanges and reduced others to the last two utterances.
    seen_dialogue_turns = set()
    for index in range(1, len(nodes)):
        prior, current = nodes[index - 1], nodes[index]
        if not prior.get("temporal_anchor_valid") or not current.get("temporal_anchor_valid"):
            continue
        prior_label = _usable_presenter_label(prior.get("presenter") if isinstance(prior.get("presenter"), Mapping) else {})
        current_label = _usable_presenter_label(current.get("presenter") if isinstance(current.get("presenter"), Mapping) else {})
        prior_end = float((prior.get("temporal_scope") or {}).get("end") or 0)
        current_start = float((current.get("temporal_scope") or {}).get("start") or 0)
        if not prior_label or not current_label or _normalise_text(prior_label) == _normalise_text(current_label):
            continue
        if current_start - prior_end > DIALOGUE_MAX_TURN_GAP_SECONDS:
            continue
        key = (str(prior.get("node_id")), str(current.get("node_id")))
        if key in seen_dialogue_turns:
            continue
        seen_dialogue_turns.add(key)
        context = _dialogue_context(nodes, index)
        context["scene_support"] = _scene_support_for_interval(
            artifacts, float(context["start"] or 0), float(context["end"] or 0)
        )
        context["constellation"] = _dialogue_constellation(
            prior, current, scene_support=context["scene_support"]
        )
        participants = context["participants"]
        discourse_relations["dialogue_exchange"] += 1
        edges.append({
            "edge_id": f"communication:dialogue:{index - 1}:{index}",
            "source_node_id": prior["node_id"], "target_node_id": current["node_id"],
            "relation": "dialogue_exchange", "epistemic_status": "inferred",
            "independence": "shared_source", "review_state": "candidate",
            "method": "speaker change within bounded source-time continuity",
        })
        records_by_family["discourse_relations"].append({
            "record_id": f"communication:dialogue:{index - 1}:{index}",
            "producer": COMMUNICATION_PRODUCERS["discourse_relations"],
            "class": "dialogue exchange candidate",
            "start": (prior.get("temporal_scope") or {}).get("start"),
            "end": (current.get("temporal_scope") or {}).get("end"),
            "text": {
                "prior_contribution": prior.get("text"),
                "related_contribution": current.get("text"),
                "dialogue_participants": participants,
            },
            "presenter": current.get("presenter"),
            "source_presenter": prior.get("presenter"),
            "target_presenter": current.get("presenter"),
            "source_node_id": prior.get("node_id"), "target_node_id": current.get("node_id"),
            "dialogue_participants": participants,
            "dialogue_context": context,
            "constellational_support": context["constellation"],
            "rationale": "A change between attributed speakers inside a bounded source-time exchange supports a dialogue candidate; scene continuity is supporting context, not proof of addressee intent.",
            "source_artifact": "communicational_profile.json",
            "review_state": "candidate",
            "candidate_persistence": "communicational_profile.json",
            "input_traceback": {
                "source_presenter": prior.get("presenter"),
                "target_presenter": current.get("presenter"),
                "scene_support": context["scene_support"],
            },
        })

    narrative = artifacts.get("narrative_lens_reading") if isinstance(artifacts.get("narrative_lens_reading"), Mapping) else {}
    meaning = artifacts.get("multimodal_meaning_stage1") if isinstance(artifacts.get("multimodal_meaning_stage1"), Mapping) else {}
    prosody = artifacts.get("audio_prosody") if isinstance(artifacts.get("audio_prosody"), Mapping) else {}
    ocr = artifacts.get("ocr_results") if isinstance(artifacts.get("ocr_results"), list) else []
    narrative_classes = {
        "direct_second_person": ("direct address", "Second-person wording marks an addressed participant."),
        "abrupt_shift": ("chronology or topic shift candidate", "A bounded shift cue marks a possible transition in the represented sequence."),
        "reversal_revelation": ("reversal or revelation candidate", "The source feature marks a possible reversal or disclosure; analyst review is required."),
        "montage_trailer_escalation": ("escalation pattern candidate", "The bounded montage feature supports an escalation reading."),
        "power_balance_candidate": ("agency or power relation candidate", "The source feature marks a possible distribution of agency or power."),
        "stakes_escalation": ("stakes escalation candidate", "The source feature explicitly marks rising represented stakes."),
        "goal_mission": ("goal or mission articulation", "The represented wording or feature expresses a goal or mission."),
        "setup_exposition": ("setup or exposition", "The bounded contribution supplies setup or expository information."),
        "episode_transition": ("episode transition candidate", "The source feature marks a possible boundary between represented episodes."),
        "contradiction_structure": ("competing account or contradiction", "The source feature marks incompatible or contrasting represented propositions."),
        "epistemic_modality": ("focalization or epistemic stance", "Modal wording qualifies access, certainty or viewpoint."),
        "greeting": ("interaction opening", "The contribution opens or reopens an interaction."),
        "hesitation_marker": ("uncertainty or hesitation cue", "The represented wording contains a bounded hesitation cue."),
    }
    node_by_id = {str(node.get("node_id")): node for node in nodes}
    projected_narrative_keys = set()
    for row in narrative.get("readings", []) if isinstance(narrative.get("readings"), list) else []:
        if not isinstance(row, Mapping):
            continue
        claim_label = str(row.get("claim_label") or "").strip()
        if claim_label not in narrative_classes:
            continue
        target = row.get("target") if isinstance(row.get("target"), Mapping) else {}
        span = target.get("time_span") if isinstance(target.get("time_span"), Mapping) else {}
        start = float(span.get("start_ms") or 0) / 1000
        end = float(span.get("end_ms") or span.get("start_ms") or 0) / 1000
        narrative_class, narrative_reason = narrative_classes[claim_label]
        evidence_refs = row.get("evidence_refs") if isinstance(row.get("evidence_refs"), list) else []
        utterance_ref = next((str(ref.get("evidence_id")) for ref in evidence_refs if isinstance(ref, Mapping) and str(ref.get("evidence_id") or "") in node_by_id), None)
        source_node = node_by_id.get(utterance_ref or "")
        dedupe_key = (round(start, 3), round(end, 3), narrative_class, utterance_ref)
        if dedupe_key in projected_narrative_keys:
            continue
        projected_narrative_keys.add(dedupe_key)
        presenter = source_node.get("presenter") if isinstance(source_node, Mapping) else _presenter_for_interval(artifacts, {"speaker_id": "UNKNOWN"}, start, end)
        evidence_text = source_node.get("text") if isinstance(source_node, Mapping) else claim_label.replace("_", " ")
        evidence_kinds = sorted({str(ref.get("evidence_kind")) for ref in evidence_refs if isinstance(ref, Mapping) and ref.get("evidence_kind")})
        records_by_family["narrative_construction"].append({
            "record_id": row.get("reading_id"), "start": start, "end": end,
            "text": evidence_text, "class": narrative_class, "presenter": presenter,
            "rationale": narrative_reason, "support_score": row.get("support_score"),
            "source_artifact": "narrative_lens_reading.json", "review_state": row.get("maturity_state") or "candidate",
            "producer": COMMUNICATION_PRODUCERS["narrative_construction"],
            "interpretive_framework": row.get("lens_label") or row.get("lens_id"),
            "source_feature": claim_label,
            "evidence_refs": evidence_refs,
            "input_traceback": {
                "presenter": presenter,
                "narrative": {
                    "selected_source_feature": claim_label,
                    "evidence_kinds": evidence_kinds,
                    "source_utterance_ref": utterance_ref,
                    "selection_reason": "A concrete narrative-function feature was retained; generic framework matches and duplicated target-family projections were excluded.",
                    "framework_role": "Interpretive framework retained as provenance, not used as the contribution class.",
                },
            },
        })
    narrative_groups: Dict[tuple[Any, Any], list[Mapping[str, Any]]] = {}
    for row in records_by_family["narrative_construction"]:
        narrative_groups.setdefault((row.get("start"), row.get("end")), []).append(row)
    for (start, end), rows in narrative_groups.items():
        claims = {str(row.get("text") or "") for row in rows if row.get("text")}
        if len(rows) > 1 and len(claims) > 1:
            records_by_family["comparative_narratives"].append({
                "record_id": f"narrative-comparison:{start}:{end}", "start": start, "end": end,
                "class": "alternative lens readings", "text": " | ".join(sorted(claims)),
                "accounts": [{"lens": row.get("class"), "claim": row.get("text"), "support_score": row.get("support_score")} for row in rows],
                "rationale": "Multiple governed lenses produced distinct readings of the same bounded source interval.",
                "source_artifact": "narrative_lens_reading.json", "review_state": "candidate",
                "producer": COMMUNICATION_PRODUCERS["comparative_narratives"],
            })
    for event in meaning.get("feature_events", []) if isinstance(meaning.get("feature_events"), list) else []:
        if not isinstance(event, Mapping):
            continue
        span = event.get("time_span") if isinstance(event.get("time_span"), Mapping) else {}
        records_by_family["multimodal_communication"].append({
            "record_id": event.get("event_id"), "start": float(span.get("start_ms") or 0) / 1000,
            "end": float(span.get("end_ms") or span.get("start_ms") or 0) / 1000,
            "class": event.get("feature_type"), "text": event.get("feature_payload"),
            "presenter": {"label": ", ".join(event.get("participants_involved") or []) or "Unattributed", "status": "participant_reference"},
            "rationale": ((event.get("confidence") or {}).get("notes") if isinstance(event.get("confidence"), Mapping) else None),
            "source_artifact": "multimodal_meaning_stage1.json", "review_state": ((event.get("review_status") or {}).get("status") if isinstance(event.get("review_status"), Mapping) else "candidate"),
            "producer": COMMUNICATION_PRODUCERS["multimodal_communication"],
        })
    _apply_communication_attribute_corrections(records_by_family, artifacts)
    families = [
        {"family_id": "argument_detection", "label": "Argument detection", "observations": [
            _observation("Argument units", dict(argument_roles), status="candidate", source_artifact="transcript + dependency_sfl_stage1.json", method="explicit connective and utterance-form rules", qualification="A represented claim is evidence that a claim was expressed, not that its content is true."),
            _observation("Argument relations", dict(discourse_relations), status="candidate", source_artifact="dependency_sfl_stage1.json", method="explicit discourse connective rules", qualification="Relations are local candidates and do not independently establish logical validity or evidential independence."),
            _observation("Warrants and backing", None, status="not_measured", source_artifact="communication_profile", qualification="No governed producer currently resolves implicit warrants or backing."),
        ]},
        {"family_id": "speech_acts", "label": "Speech acts", "observations": [
            _observation("Speech-act candidates", dict(speech_acts), status="candidate" if units else "not_available", source_artifact="dependency_sfl_stage1.json + transcript.json", method="SFL speech function plus explicit lexical rules", qualification="Pragmatic force remains reviewable; form alone does not prove speaker intention."),
        ]},
        {"family_id": "communicative_action", "label": "Communicative action", "observations": [
            _observation("Communicative-action candidates", dict(Counter(row["class"] for row in records_by_family["communicative_action"])), status="candidate" if records_by_family["communicative_action"] else "not_assessed", source_artifact="dependency_sfl_stage1.json", qualification="Rule-based candidates are source-linked below and require analyst review."),
        ]},
        {"family_id": "rhetorical_construction", "label": "Rhetorical construction", "observations": [
            _observation("Rhetorical-device candidates", dict(Counter(row["class"] for row in records_by_family["rhetorical_construction"])), status="candidate" if records_by_family["rhetorical_construction"] else "not_detected", source_artifact="dependency_sfl_stage1.json", qualification="Only explicit governed lexical and structural candidates are reported; absence is not evidence that a device is absent."),
        ]},
        {"family_id": "discourse_relations", "label": "Discourse relations", "observations": [
            _observation("Discourse and dialogue candidates", dict(discourse_relations), status="candidate" if discourse_relations else "not_detected", source_artifact="communicational_profile.json", method="explicit connective rules + datascene.dialogue.constellation.v1", qualification="Bounded dialogue candidates reuse presenter, turn timing, wording and available scene support. They do not establish a directed addressee or mature relation."),
        ]},
        {"family_id": "sfl", "label": "SFL", "observations": [
            _observation("Transitivity / process types", dict(process_types), status="candidate" if process_types else "not_available", source_artifact="dependency_sfl_stage1.json", method="dependency SFL stage 1"),
            _observation("Mood / sentence type", dict(moods), status="candidate" if moods else "not_available", source_artifact="dependency_sfl_stage1.json", method="dependency SFL stage 1"),
            _observation("Modality annotations", modality_count, status="candidate" if units else "not_available", unit="annotations", source_artifact="dependency_sfl_stage1.json", method="dependency SFL stage 1"),
            _observation("Theme candidates", theme_count, status="candidate" if units else "not_available", unit="utterances", source_artifact="dependency_sfl_stage1.json", method="dependency SFL stage 1"),
            _observation("Appraisal", None, status="not_measured", source_artifact="communication_profile"),
        ]},
        {"family_id": "narrative_construction", "label": "Narrative construction", "observations": [
            _observation("Source-linked narrative contributions", len(records_by_family["narrative_construction"]), status="candidate" if records_by_family["narrative_construction"] else "not_available", source_artifact="narrative_lens_reading.json", qualification="Only concrete narrative-function features are projected; framework names are provenance rather than contribution classes."),
            _observation("Screened upstream framework readings", len(narrative.get("readings") or []), status="screened" if narrative else "not_assessed", source_artifact="narrative_lens_reading.json", qualification="Generic framework matches and duplicated target-family copies are excluded from the contribution table."),
        ]},
        {"family_id": "comparative_narratives", "label": "Comparative narratives", "observations": [
            _observation("Bounded alternative narrative readings", len(records_by_family["comparative_narratives"]), status="candidate" if records_by_family["comparative_narratives"] else "not_available", source_artifact="narrative_lens_reading.json", qualification="Compares distinct lens readings of the same source interval; it does not claim that represented events differ."),
        ]},
        {"family_id": "multimodal_communication", "label": "Multimodal communication", "observations": [
            _observation("Meaning feature events", len(meaning.get("feature_events") or []), status="candidate" if meaning else "not_available", source_artifact="multimodal_meaning_stage1.json"),
            _observation("Prosody cues", len(prosody.get("cues") or []), status="measured" if prosody else "not_available", source_artifact="audio_prosody.json"),
            _observation("Written / graphic observations", len(ocr), status="measured" if ocr else "not_available", source_artifact="OCR detections"),
            _observation("Speech-image agreement or contradiction", None, status="not_measured", source_artifact="communication_profile", qualification="Co-occurrence is not agreement; a governed cross-modal relation producer is required."),
        ]},
    ]
    fields = sum(len(family["observations"]) for family in families)
    available = sum(row.get("value") not in (None, "", [], {}) for family in families for row in family["observations"])
    return {
        "schema": "datascene.communicational_profile.v1",
        "ontology": {"pack_id": "datascene.forensic.communication", "version": "1.0.0", "source_crosswalk": "Datascene Forensic Ontology 1.1 communication module"},
        "families": families,
        "records_by_family": records_by_family,
        "utterances": timed,
        "argument_graph": {"schema": "datascene.argument_graph.v1", "nodes": nodes, "edges": edges, "qualification": "Nodes record represented utterances and candidate argument roles. A spoken claim is not a verified fact; graph edges do not establish truth, validity or independent corroboration."},
        "topic_model": _topic_model_projection(nodes, artifacts),
        "summary": {"families": len(families), "fields": fields, "available_fields": available, "utterances": len(timed), "argument_nodes": len(nodes), "argument_edges": len(edges)},
        "qualification": "Communicational findings are source-bound descriptions or review candidates. Expression status remains distinct from truth status and speaker intention.",
        "maturity_precedence": {
            "text": ["reviewed_transcript_correction", "reviewed_transcript", "aligned_transcript", "dependency_sfl_stage1", "raw_transcript"],
            "presenter": ["canonical_speaker_decision", "master_schema_speaker_assignment", "transcript_speaker", "named_visual_continuity_candidate", "source_context_presenter_candidate", "active_speaker_synchrony"],
            "rule": "The highest available governed layer is selected; lower layers remain traceable alternatives and never overwrite it.",
        },
    }


def project_forensic_lens(
    board: Mapping[str, Any],
    *,
    lens: str,
    project_id: str,
    workspace_id: str,
    analysis_id: str,
    candidates: Iterable[Mapping[str, Any]] = (),
    artifacts: Mapping[str, Any] | None = None,
) -> Dict[str, Any]:
    """Return a source-linked lens view without creating a parallel evidence store."""
    if lens not in SUPPORTED_LENSES:
        raise ForensicLensError(f"unsupported operational lens: {lens}")
    _check_boundary(board, project_id=project_id, workspace_id=workspace_id, analysis_id=analysis_id)

    evidence = [dict(row) for row in board.get("evidence", []) if isinstance(row, Mapping) and row.get("modality") in MEDIA_MODALITIES]
    evidence_ids = {str(row.get("id")) for row in evidence if row.get("id")}
    claims = [dict(row) for row in board.get("claims", []) if isinstance(row, Mapping) and evidence_ids.intersection(str(ref) for ref in row.get("evidence_refs", []))]
    decisions = [dict(row) for row in board.get("decisions", []) if isinstance(row, Mapping) and any(row.get("claim_id") == claim.get("id") for claim in claims)]
    visual = [row for row in evidence if row.get("modality") in {"video", "image", "object", "pose", "gesture", "face", "scene", "graphics", "narrative_agent"}]
    anchored = [row for row in evidence if isinstance(row.get("temporal_scope"), Mapping)]
    coordinate_anchored = [row for row in visual if isinstance(row.get("visual_coordinates"), Mapping)]
    candidate_rows = [dict(row) for row in candidates if isinstance(row, Mapping) and row.get("modality") in MEDIA_MODALITIES]
    projection_rows = candidate_rows
    if lens == "media":
        profile = build_media_profile(artifacts or {})
    elif lens == "communication":
        profile = build_communication_profile(artifacts or {})
    else:
        profile = build_behavioral_forensic_profile(artifacts or {}, analysis_id=analysis_id)
    candidate_visual = [row for row in candidate_rows if row.get("modality") in {"video", "image", "object", "pose", "gesture", "face", "scene", "graphics", "narrative_agent"}]
    candidate_anchored = [row for row in candidate_rows if isinstance(row.get("temporal_scope"), Mapping)]
    candidate_coordinate_anchored = [row for row in candidate_visual if isinstance(row.get("visual_coordinates"), Mapping)]
    limitations = []
    if not profile["summary"]["available_fields"]:
        limitations.append(f"No measured {lens} profile fields are available from the current source artifacts.")
    if candidate_visual and len(candidate_coordinate_anchored) != len(candidate_visual):
        limitations.append("Some visual attribute occurrences lack a governed source region and are excluded from spatial comparison.")
    if candidate_rows and len(candidate_anchored) != len(candidate_rows):
        limitations.append("Some attribute occurrences lack a source-time anchor.")

    return {
        "schema": SCHEMA,
        "lens": lens,
        "status": "completed" if profile["summary"]["available_fields"] and not limitations else "partial" if profile["summary"]["available_fields"] else "not_available",
        "project_id": project_id,
        "workspace_id": workspace_id,
        "analysis_id": analysis_id,
        "board_revision": int(board.get("revision") or 0),
        "projection_only": True,
        "reuse_existing_detections": True,
        "requested_capability_ids": ["media.attribute_catalogue", "media.source_traceback", "media.temporal_comparison", "media.spatial_comparison"],
        "used_evidence_ids": sorted(evidence_ids),
        "produced_claim_ids": [str(row.get("id")) for row in claims if row.get("id")],
        "decision_receipt_ids": [str(row.get("decision_id")) for row in decisions if row.get("decision_id")],
        "limitations": limitations,
        "summary": {
            "evidence": len(evidence),
            "claims": len(claims),
            "confirmed_evidence": sum(row.get("maturity_state") == "confirmed" for row in evidence),
            "source_time_anchored": len(anchored),
            "visual": len(visual),
            "coordinate_anchored": len(coordinate_anchored),
            "candidate_visual": len(candidate_visual),
            "candidate_coordinate_anchored": len(candidate_coordinate_anchored),
        },
        "profile": {lens: profile},
        "evidence": evidence,
        "claims": claims,
    }
