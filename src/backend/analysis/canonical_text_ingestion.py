"""Format-neutral canonical textual ingestion for plain text and PDF sources.

This module normalizes bytes or direct Unicode text into one representation
whose offsets are stable Python/Unicode code-point offsets. It does not write,
publish, or claim analytical maturity.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any


SCHEMA = "datascene.canonical_text_representation.v1"
MAX_TEXT_BYTES = 5 * 1024 * 1024
MAX_PDF_BYTES = 25 * 1024 * 1024
MAX_SOURCE_BYTES = max(MAX_TEXT_BYTES, MAX_PDF_BYTES)
MAX_CODEPOINTS = 5_000_000
MAX_PDF_PAGES = 100
MAX_PDF_RENDER_PIXELS = 20_000_000
PDF_OCR_SCALE = 2.0
MIN_EMBEDDED_TEXT_CHARACTERS = 12


@dataclass(frozen=True)
class TextAdapter:
    adapter_id: str
    extensions: tuple[str, ...]
    mime_types: tuple[str, ...]
    state: str
    locator_contract: str
    note: str


ADAPTERS = (
    TextAdapter("inline_unicode", (), ("text/x-datascene-inline",), "operational", "unicode_codepoint_range", "Direct textual input."),
    TextAdapter("plain_text", (".txt",), ("text/plain",), "operational", "unicode_codepoint_range", "UTF-8 or BOM-declared UTF-16 plain text."),
    TextAdapter("markdown", (".md", ".markdown"), ("text/markdown",), "planned", "unicode_codepoint_range_plus_block", "Requires governed markup preservation."),
    TextAdapter("rich_text", (".rtf",), ("application/rtf", "text/rtf"), "planned", "unicode_codepoint_range_plus_style", "Requires a sandboxed RTF parser."),
    TextAdapter("pdf", (".pdf",), ("application/pdf",), "operational", "pdf_page_plus_unicode_codepoint_range", "Embedded text is preferred; image-only pages use local English OCR."),
    TextAdapter("wordprocessing", (".docx", ".odt", ".doc"), ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.oasis.opendocument.text", "application/msword"), "planned", "document_part_plus_unicode_codepoint_range", "DOCX/ODT need package parsing; legacy DOC needs a sandboxed converter."),
    TextAdapter("xml", (".xml",), ("application/xml", "text/xml"), "planned", "xml_path_plus_unicode_codepoint_range", "Requires XXE-disabled parsing and an analyst-selected text projection."),
    TextAdapter("html", (".html", ".htm"), ("text/html",), "planned", "dom_path_plus_unicode_codepoint_range", "Requires a captured, non-networked DOM representation."),
    TextAdapter("delimited_table", (".csv", ".tsv"), ("text/csv", "text/tab-separated-values"), "planned", "row_column_plus_unicode_codepoint_range", "Requires table-aware cells rather than flattened text."),
    TextAdapter("spreadsheet", (".xlsx", ".xls"), ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel"), "planned", "sheet_row_column_plus_unicode_codepoint_range", "Requires formula-safe, non-executing workbook parsing."),
    TextAdapter("structured_records", (".json", ".jsonl"), ("application/json", "application/x-ndjson"), "planned", "json_pointer_plus_unicode_codepoint_range", "Requires an analyst-selected textual field projection."),
)


class TextIngestionError(ValueError):
    """A deterministic, user-correctable textual-ingestion failure."""


_OCR_READER: Any | None = None
_OCR_LOCK = Lock()


def adapter_capabilities() -> dict[str, Any]:
    return {
        "schema": "datascene.textual_input_adapters.v1",
        "canonical_representation": SCHEMA,
        "adapters": [adapter.__dict__ for adapter in ADAPTERS],
        "operational_adapter_ids": [adapter.adapter_id for adapter in ADAPTERS if adapter.state == "operational"],
        "unknown_input_policy": "reject_without_guessing",
    }


def select_adapter(filename: str, mime_type: str | None = None) -> TextAdapter | None:
    suffix = Path(filename or "").suffix.lower()
    mime = (mime_type or "").split(";", 1)[0].strip().lower()
    extension_matches = [adapter for adapter in ADAPTERS if suffix and suffix in adapter.extensions]
    if extension_matches:
        return extension_matches[0]
    mime_matches = [adapter for adapter in ADAPTERS if mime and mime in adapter.mime_types]
    return mime_matches[0] if mime_matches else None


def _decode_plain_text(data: bytes) -> tuple[str, str]:
    if len(data) > MAX_TEXT_BYTES:
        raise TextIngestionError(f"Plain text exceeds the {MAX_TEXT_BYTES}-byte ingestion limit.")
    if b"\x00" in data[:4096] and not (data.startswith(b"\xff\xfe") or data.startswith(b"\xfe\xff")):
        raise TextIngestionError("NUL bytes are not permitted in plain text without a UTF-16 byte-order mark.")
    candidates = (
        (("utf-8-sig", "utf-8"),) if data.startswith(b"\xef\xbb\xbf") else
        (("utf-16", "utf-16"),) if data.startswith((b"\xff\xfe", b"\xfe\xff")) else
        (("utf-8", "utf-8"),)
    )
    codec, label = candidates[0]
    try:
        return data.decode(codec), label
    except UnicodeDecodeError as exc:
        raise TextIngestionError("Plain text must be UTF-8 or BOM-declared UTF-16; implicit legacy encodings are rejected.") from exc


def _meaningful_character_count(text: str) -> int:
    return sum(character.isalnum() for character in text)


def _easyocr_reader() -> Any:
    """Load installed OCR weights without permitting a network download."""
    global _OCR_READER
    with _OCR_LOCK:
        if _OCR_READER is None:
            try:
                import easyocr
                _OCR_READER = easyocr.Reader(["en"], gpu=False, download_enabled=False, verbose=False)
            except Exception as exc:
                raise TextIngestionError(
                    "This PDF contains image-only pages, but the local English OCR runtime or model weights are unavailable."
                ) from exc
    return _OCR_READER


def _ocr_pdf_page(page: Any) -> tuple[str, float | None]:
    width, height = page.get_size()
    pixels = width * PDF_OCR_SCALE * height * PDF_OCR_SCALE
    if pixels > MAX_PDF_RENDER_PIXELS:
        raise TextIngestionError("A PDF page exceeds the governed OCR render-pixel limit.")
    try:
        import numpy as np
        image = page.render(scale=PDF_OCR_SCALE).to_pil().convert("RGB")
        rows = _easyocr_reader().readtext(np.asarray(image), detail=1, paragraph=False)
    except TextIngestionError:
        raise
    except Exception as exc:
        raise TextIngestionError("Local OCR could not process an image-only PDF page.") from exc
    ordered = sorted(
        rows,
        key=lambda row: (
            min(float(point[1]) for point in row[0]),
            min(float(point[0]) for point in row[0]),
        ),
    )
    text = "\n".join(str(row[1]).strip() for row in ordered if str(row[1]).strip())
    confidences = [float(row[2]) for row in ordered if len(row) > 2]
    return text, (sum(confidences) / len(confidences) if confidences else None)


def _extract_pdf(data: bytes) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
    if len(data) > MAX_PDF_BYTES:
        raise TextIngestionError(f"PDF exceeds the {MAX_PDF_BYTES}-byte ingestion limit.")
    if not data.lstrip().startswith(b"%PDF-"):
        raise TextIngestionError("The uploaded bytes do not have a PDF file signature.")
    try:
        import importlib.metadata
        import pypdfium2 as pdfium
        document = pdfium.PdfDocument(data)
    except Exception as exc:
        raise TextIngestionError("The PDF is malformed, encrypted, or cannot be opened by the local PDF engine.") from exc
    try:
        page_count = len(document)
        if page_count < 1:
            raise TextIngestionError("The PDF contains no pages.")
        if page_count > MAX_PDF_PAGES:
            raise TextIngestionError(f"PDF exceeds the {MAX_PDF_PAGES}-page ingestion limit.")
        page_texts: list[str] = []
        page_details: list[dict[str, Any]] = []
        for page_index in range(page_count):
            page = document[page_index]
            try:
                embedded = page.get_textpage().get_text_range().replace("\r\n", "\n").replace("\r", "\n").strip()
                if _meaningful_character_count(embedded) >= MIN_EMBEDDED_TEXT_CHARACTERS:
                    text, method, confidence = embedded, "embedded_text", None
                else:
                    text, confidence = _ocr_pdf_page(page)
                    text, method = text.strip(), "local_easyocr"
                page_texts.append(text)
                width, height = page.get_size()
                page_details.append({
                    "page_number": page_index + 1,
                    "extraction_method": method,
                    "ocr_mean_confidence": confidence,
                    "width_points": float(width),
                    "height_points": float(height),
                })
            finally:
                page.close()
    finally:
        document.close()
    if not any(_meaningful_character_count(text) for text in page_texts):
        raise TextIngestionError("No readable text was found in the PDF after embedded-text extraction and local OCR.")
    spans: list[dict[str, Any]] = []
    cursor = 0
    for index, (text, detail) in enumerate(zip(page_texts, page_details)):
        if index:
            cursor += 2
        start = cursor
        cursor += len(text)
        spans.append({**detail, "start_char": start, "end_char": cursor})
    methods = {detail["extraction_method"] for detail in page_details}
    mode = "pdf_mixed_embedded_and_ocr" if len(methods) > 1 else ("pdf_ocr" if "local_easyocr" in methods else "pdf_embedded_text")
    provenance = {
        "engine": "pypdfium2",
        "engine_version": importlib.metadata.version("pypdfium2"),
        "page_count": page_count,
        "embedded_text_pages": sum(row["extraction_method"] == "embedded_text" for row in page_details),
        "ocr_pages": sum(row["extraction_method"] == "local_easyocr" for row in page_details),
        "ocr_engine": "easyocr" if "local_easyocr" in methods else None,
        "ocr_languages": ["en"] if "local_easyocr" in methods else [],
        "javascript_executed": False,
        "external_network_access": False,
    }
    return "\n\n".join(page_texts), spans, {"encoding": mode, "provenance": provenance}


def _canonicalize(text: str) -> str:
    if not isinstance(text, str):
        raise TextIngestionError("Textual input must be a Unicode string.")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = unicodedata.normalize("NFC", text)
    if "\x00" in text:
        raise TextIngestionError("NUL characters are not permitted in canonical text.")
    if len(text) > MAX_CODEPOINTS:
        raise TextIngestionError(f"Canonical text exceeds the {MAX_CODEPOINTS}-code-point ingestion limit.")
    return text


def _pointer(pointer_id: str, source_id: str, source_version_id: str, representation_id: str, start: int, end: int, content: str) -> dict[str, Any]:
    return {
        "id": pointer_id,
        "source_id": source_id,
        "source_version_id": source_version_id,
        "modality": "text",
        "text_range": {
            "text_representation_id": representation_id,
            "text_version_id": source_version_id,
            "start_char": start,
            "end_char": end,
        },
        "content_hash": "sha256:" + hashlib.sha256(content.encode("utf-8")).hexdigest(),
    }


def _segments(text: str, source_id: str, version_id: str, representation_id: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    paragraphs: list[dict[str, Any]] = []
    sentences: list[dict[str, Any]] = []
    paragraph_pattern = re.compile(r"(?s)(?:^|\n[ \t]*\n)(.*?)(?=\n[ \t]*\n|\Z)")
    sentence_pattern = re.compile(r"[^.!?\n]+(?:[.!?]+(?=\s|$)|$)")
    for paragraph_index, match in enumerate(paragraph_pattern.finditer(text)):
        raw_start, raw_end = match.span(1)
        start = raw_start + len(match.group(1)) - len(match.group(1).lstrip())
        end = raw_end - (len(match.group(1)) - len(match.group(1).rstrip()))
        if end <= start:
            continue
        pointer_id = f"pointer:paragraph:{paragraph_index}"
        paragraphs.append({
            "id": f"unit:paragraph:{paragraph_index}",
            "kind": "paragraph",
            "sequence_id": "sequence:document",
            "sequence_index": len(paragraphs),
            "pointer": _pointer(pointer_id, source_id, version_id, representation_id, start, end, text[start:end]),
        })
        for sentence_match in sentence_pattern.finditer(text, start, end):
            sentence_start, sentence_end = sentence_match.span()
            sentence_start += len(sentence_match.group()) - len(sentence_match.group().lstrip())
            sentence_end -= len(sentence_match.group()) - len(sentence_match.group().rstrip())
            if sentence_end <= sentence_start:
                continue
            sentence_index = len(sentences)
            sentences.append({
                "id": f"unit:sentence:{sentence_index}",
                "kind": "sentence",
                "sequence_id": "sequence:document",
                "sequence_index": sentence_index,
                "parent_unit_id": paragraphs[-1]["id"],
                "pointer": _pointer(
                    f"pointer:sentence:{sentence_index}", source_id, version_id, representation_id, sentence_start, sentence_end, text[sentence_start:sentence_end]
                ),
            })
    return paragraphs, sentences


def canonicalize_text(
    text: str,
    *,
    source_id: str,
    title: str,
    original_bytes: bytes | None = None,
    encoding: str = "unicode",
    adapter_id: str = "inline_unicode",
    mime_type: str = "text/x-datascene-inline",
) -> dict[str, Any]:
    canonical = _canonicalize(text)
    source_bytes = original_bytes if original_bytes is not None else text.encode("utf-8")
    source_hash = hashlib.sha256(source_bytes).hexdigest()
    canonical_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    version_id = f"sha256:{source_hash}"
    representation_id = f"canonical-text:{canonical_hash}"
    paragraphs, sentences = _segments(canonical, source_id, version_id, representation_id)
    return {
        "schema": SCHEMA,
        "source": {
            "source_id": source_id,
            "source_version_id": version_id,
            "title": title,
            "adapter_id": adapter_id,
            "mime_type": mime_type,
            "encoding": encoding,
            "original_bytes": len(source_bytes),
            "original_sha256": source_hash,
        },
        "representation": {
            "text_representation_id": representation_id,
            "normalization": ["newline_lf", "unicode_nfc"],
            "offset_unit": "unicode_codepoint",
            "codepoint_length": len(canonical),
            "canonical_sha256": canonical_hash,
            "text": canonical,
            "line_start_offsets": [0] + [index + 1 for index, character in enumerate(canonical) if character == "\n"],
        },
        "units": {"paragraphs": paragraphs, "sentences": sentences},
        "non_writing": True,
    }


def ingest_text_bytes(data: bytes, *, filename: str, mime_type: str | None, source_id: str) -> dict[str, Any]:
    suffix = Path(filename or "").suffix.lower()
    mime = (mime_type or "").split(";", 1)[0].strip().lower()
    extension_adapter = next((adapter for adapter in ADAPTERS if suffix and suffix in adapter.extensions), None)
    mime_adapter = next((adapter for adapter in ADAPTERS if mime and mime in adapter.mime_types), None)
    if extension_adapter and mime_adapter and extension_adapter.adapter_id != mime_adapter.adapter_id:
        raise TextIngestionError(
            f"Extension {suffix!r} and media type {mime!r} select different textual-input adapters."
        )
    adapter = select_adapter(filename, mime_type)
    if adapter is None:
        raise TextIngestionError("No textual-input adapter recognizes this extension or media type.")
    if adapter.state != "operational":
        raise TextIngestionError(f"Adapter {adapter.adapter_id!r} is registered but not operational yet.")
    page_spans: list[dict[str, Any]] = []
    pdf_metadata: dict[str, Any] | None = None
    if adapter.adapter_id == "plain_text":
        text, encoding = _decode_plain_text(data)
    elif adapter.adapter_id == "pdf":
        text, page_spans, extraction = _extract_pdf(data)
        encoding = extraction["encoding"]
        pdf_metadata = extraction["provenance"]
    else:
        raise TextIngestionError(f"Adapter {adapter.adapter_id!r} does not accept uploaded bytes through this route.")
    canonical = canonicalize_text(
        text,
        source_id=source_id,
        title=filename,
        original_bytes=data,
        encoding=encoding,
        adapter_id=adapter.adapter_id,
        mime_type=(mime_type or adapter.mime_types[0]).split(";", 1)[0].strip().lower(),
    )
    if page_spans:
        canonical["representation"]["page_spans"] = page_spans
        canonical["source"]["pdf_extraction"] = pdf_metadata
        for collection in canonical["units"].values():
            for unit in collection:
                text_range = unit["pointer"]["text_range"]
                start = text_range["start_char"]
                span = next((row for row in page_spans if row["start_char"] <= start <= row["end_char"]), None)
                if span:
                    unit["pointer"]["pdf_page"] = {
                        "page_number": span["page_number"],
                        "extraction_method": span["extraction_method"],
                        "page_text_start_char": max(0, start - span["start_char"]),
                        "page_text_end_char": max(0, min(text_range["end_char"], span["end_char"]) - span["start_char"]),
                    }
    return canonical


def _atomic_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with temporary.open("wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def _atomic_json(path: Path, payload: dict[str, Any]) -> None:
    _atomic_bytes(path, json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8"))


def load_text_source_manifest(
    analysis_dir: Path,
    *,
    analysis_id: str,
    project_id: str,
    workspace_id: str,
) -> dict[str, Any]:
    path = analysis_dir / "communication_text_sources_manifest.json"
    if not path.exists():
        return {
            "schema": "datascene.communication.text_sources_manifest.v1",
            "analysis_id": analysis_id,
            "project_id": project_id,
            "workspace_id": workspace_id,
            "sources": [],
        }
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise TextIngestionError("The textual-source manifest is unreadable or corrupt.") from exc
    expected = (analysis_id, project_id, workspace_id)
    actual = (
        str(manifest.get("analysis_id") or ""),
        str(manifest.get("project_id") or ""),
        str(manifest.get("workspace_id") or "default"),
    )
    if actual != expected:
        raise TextIngestionError("The textual-source manifest belongs to a different project boundary.")
    if not isinstance(manifest.get("sources"), list):
        raise TextIngestionError("The textual-source manifest has an invalid sources collection.")
    return manifest


def admit_canonical_text(
    canonical: dict[str, Any],
    *,
    original_bytes: bytes,
    original_filename: str,
    analysis_dir: Path,
    analysis_id: str,
    project_id: str,
    workspace_id: str,
    admitted_by: str,
) -> dict[str, Any]:
    """Persist immutable source bytes, canonical representation, and a scoped manifest entry."""
    source = canonical.get("source") if isinstance(canonical.get("source"), dict) else {}
    source_version_id = str(source.get("source_version_id") or "")
    original_sha256 = str(source.get("original_sha256") or "")
    if not source_version_id.startswith("sha256:") or source_version_id.removeprefix("sha256:") != original_sha256:
        raise TextIngestionError("Canonical source identity does not match its original-byte hash.")
    if hashlib.sha256(original_bytes).hexdigest() != original_sha256:
        raise TextIngestionError("Original bytes do not match the canonical source identity.")

    source_key = original_sha256
    root = analysis_dir / "communication_text_sources" / source_key
    suffix = Path(original_filename).suffix.lower()
    original_name = "original" + (suffix if suffix in {".txt", ".pdf"} else ".bin")
    original_path = root / original_name
    canonical_path = root / "canonical_text.json"
    receipt_path = root / "admission_receipt.json"
    manifest_path = analysis_dir / "communication_text_sources_manifest.json"
    manifest = load_text_source_manifest(
        analysis_dir,
        analysis_id=analysis_id,
        project_id=project_id,
        workspace_id=workspace_id,
    )
    existing = next((row for row in manifest["sources"] if row.get("source_key") == source_key), None)
    if existing:
        if not original_path.exists() or not canonical_path.exists() or not receipt_path.exists():
            raise TextIngestionError("An admitted textual source has missing immutable artifacts.")
        return {"status": "already_admitted", "entry": existing, "manifest": manifest}

    admitted_at = datetime.now(timezone.utc).isoformat()
    admitted_canonical = deepcopy(canonical)
    admitted_canonical["non_writing"] = False
    admitted_canonical["admission_state"] = "admitted"
    admitted_canonical["governed_boundary"] = {
        "analysis_id": analysis_id,
        "project_id": project_id,
        "workspace_id": workspace_id,
    }
    receipt = {
        "schema": "datascene.communication.text_source_admission.v1",
        "analysis_id": analysis_id,
        "project_id": project_id,
        "workspace_id": workspace_id,
        "source_key": source_key,
        "source_id": source.get("source_id"),
        "source_version_id": source_version_id,
        "canonical_text_id": (canonical.get("representation") or {}).get("text_representation_id"),
        "admitted_by": admitted_by,
        "admitted_at": admitted_at,
        "non_writing_preview_superseded": True,
    }
    _atomic_bytes(original_path, original_bytes)
    _atomic_json(canonical_path, admitted_canonical)
    _atomic_json(receipt_path, receipt)
    entry = {
        **receipt,
        "title": source.get("title"),
        "adapter_id": source.get("adapter_id"),
        "mime_type": source.get("mime_type"),
        "encoding": source.get("encoding"),
        "original_filename": original_filename,
        "original_bytes": source.get("original_bytes"),
        "canonical_codepoints": (canonical.get("representation") or {}).get("codepoint_length"),
        "paragraph_count": len(((canonical.get("units") or {}).get("paragraphs") or [])),
        "sentence_count": len(((canonical.get("units") or {}).get("sentences") or [])),
        "paths": {
            "original": str(original_path.relative_to(analysis_dir)),
            "canonical": str(canonical_path.relative_to(analysis_dir)),
            "receipt": str(receipt_path.relative_to(analysis_dir)),
        },
    }
    manifest["sources"].append(entry)
    manifest["updated_at"] = admitted_at
    _atomic_json(manifest_path, manifest)
    return {"status": "admitted", "entry": entry, "manifest": manifest}


def load_admitted_canonical_texts(
    analysis_dir: Path,
    *,
    analysis_id: str,
    project_id: str,
    workspace_id: str,
) -> list[dict[str, Any]]:
    manifest = load_text_source_manifest(
        analysis_dir,
        analysis_id=analysis_id,
        project_id=project_id,
        workspace_id=workspace_id,
    )
    payloads: list[dict[str, Any]] = []
    for entry in manifest["sources"]:
        relative = str((entry.get("paths") or {}).get("canonical") or "")
        path = (analysis_dir / relative).resolve()
        root = (analysis_dir / "communication_text_sources").resolve()
        if not relative or root not in path.parents:
            raise TextIngestionError("A textual-source manifest path escapes its governed storage root.")
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise TextIngestionError(f"Canonical textual source {entry.get('source_key')!r} is unreadable.") from exc
        payloads.append(payload)
    return payloads
