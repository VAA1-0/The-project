# Datascene source-format support and delivery roadmap

Status date: 2026-12-02

This document distinguishes formats that Datascene actually admits today from formats that the installed runtime could decode and formats that remain planned. A library being present, or FFmpeg recognizing a container, does not by itself make a source type operational.

## Status vocabulary

- **Operational**: selectable or otherwise admitted through a governed Datascene workflow, persisted inside the active project boundary, and available to downstream features.
- **Decoder-dependent**: accepted by the current upload surface, but successful processing still depends on the codecs present in the deployed FFmpeg build.
- **Output only**: Datascene creates the format, but does not admit it as an independent source.
- **Planned**: no complete governed intake path exists yet.

## Operational now

| Source family | Formats or route | Status and limits |
| --- | --- | --- |
| Video | `.mp4`, `.avi`, `.mov`, `.mkv`, `.wmv`, `.flv`, `.webm` | Operational, decoder-dependent. The container allowlist is enforced; codec and stream compatibility depends on FFmpeg. |
| Text | Direct Unicode text, `.txt` | Operational. UTF-8, BOM-marked UTF-8 and UTF-16 are canonicalized with source bytes and pointers retained. |
| PDF | `.pdf` | Operational for embedded text and image-only/scanned pages. Scanned pages use local English OCR. Page pointers and provenance are retained. |
| Web | Governed `http`/`https` URL metadata harvest | Operational. URL, retrieval time, digest, response metadata, extracted fields and governance preference are persisted. This is not yet a full website archive or WARC capture. |
| Project package | Datascene `.zip` analysis/project bundles | Operational for Datascene import/export only; it is not a general ZIP source-ingestion facility. |
| Derived analysis data | JSON, CSV, WAV and other pipeline artifacts | Output only unless explicitly listed above as an admitted source. |

## Immediate delivery tranche

These additions cover the most common research and media work without introducing a second analysis layer. Each adapter should feed the existing source register, metadata, traceback and analysis producers.

1. **Standalone audio**: WAV, MP3, M4A/AAC, FLAC, OGG/Opus. Reuse the current audio pipeline and preserve sample rate, channels, duration, codec and original digest.
2. **Photos**: JPEG/JPG, PNG, TIFF/TIF and WebP. Preserve EXIF/IPTC/XMP, orientation, color profile, dimensions and original bytes. Add HEIC/HEIF only after the deployment decoder is verified on macOS, Windows, Linux and HPC.
3. **Common structured data**: CSV, TSV, JSON, JSONL and Parquet. Use schema inference as a proposal, retain the original table, and require explicit type corrections rather than silently coercing values.
4. **Common office and textual documents**: DOCX, Markdown, HTML and XML. HTML must be parsed as a local document, not executed; XML must disable external entities and network resolution. Add XLSX through a read-only, formula-safe adapter. Add ODT after the same provenance tests pass.
5. **Timed text**: SRT and WebVTT. Retain the supplied timing authority and source linkage; do not regenerate timestamps when they already exist.
6. **Wearable exports**: Garmin FIT, GPX, TCX and Apple Health export XML/ZIP, followed by generic vendor CSV/JSON. These map into one governed time-series source model rather than separate fitness analyses. Garmin publishes an official FIT SDK and Python decoder; Apple Health exports data in XML.
7. **360-degree video baseline**: admit ordinary MP4/MOV/MKV files that carry equirectangular or stereoscopic projection metadata, while using the existing video analysis. Projection and spatial metadata must be displayed; absence of metadata must not be guessed.

## Subsequent delivery tranche

### Streaming sources

Add HLS (`.m3u8`), MPEG-DASH (`.mpd`) and RTSP as a governed capture workflow, not as an unrecorded live dependency. The installed FFmpeg runtime can demux common streaming transports, but Datascene does not yet provide the required source adapter.

An operational implementation must:

- validate and allowlist URLs and block private-network/server-side request forgery paths;
- support authentication without persisting secrets in project data;
- record the manifest, selected rendition, segment digests, capture window and wall-clock authority;
- snapshot the bytes used for analysis so a later result remains reproducible;
- expose discontinuities, missing segments and live-window loss;
- require rights confirmation for recording third-party streams.

HLS/DASH file playback alone is insufficient: without a governed snapshot, the evidence can change or disappear after analysis.

### DVD and optical-disc sources

Add unencrypted, user-authorized DVD-Video sources through `VIDEO_TS`, VOB/IFO and disc-image (`.iso`) adapters. Preserve title, program-chain, chapter, angle, audio-track, subtitle-track and timecode relationships. The adapter should let the analyst select a title before analysis and should remux losslessly where possible rather than treating every VOB as an unrelated video.

Encrypted or copy-protected discs are out of scope until licensing, circumvention law, rights confirmation and platform-specific decoder deployment have been reviewed. Blu-ray should be a separate later adapter rather than being implied by DVD support.

### Neurophysiology and brain-activity headsets

Start with EDF/EDF+, BrainVision (`.vhdr`, `.vmrk`, `.eeg`) and BIDS EEG sidecars because these provide established channel, event and acquisition semantics. Follow with BDF, GDF, EEGLAB (`.set`/`.fdt`), MNE FIF and XDF. Proprietary headset exports require named vendor adapters and validation recordings.

This must be a governed multichannel time-series source, not a medical-diagnosis layer. Preserve electrode/channel metadata, reference, units, sampling frequency, filters, events, clock alignment and missing samples. The BIDS EEG specification permits EDF/EDF+ and documents the required metadata structure.

### Advanced AR/VR and spatial media

After the 360-video baseline, add cubemap/stereo layouts, spatial audio and OMAF-style projection metadata. GLTF/GLB, USDZ, point clouds and engine telemetry require a separate scene/telemetry adapter because they are not video containers. Do not label an ordinary 360 video as full AR/VR scene support.

### Other later formats

- camera RAW and deployment-dependent HEIC/HEIF;
- legacy binary DOC/XLS and RTF through isolated converters;
- WARC for reproducible full-web capture;
- DICOM and NIfTI for medical imaging;
- proprietary smartwatch, ring and fitness cloud APIs;
- vendor-specific EEG and physiological sensor formats;
- Zarr/HDF5/NetCDF scientific arrays after dimensional and provenance policy is defined.

## Security and governance requirements

Every new adapter must enforce project scope, bounded file size and expansion, content-based type verification, path traversal protection, parser timeouts, resource limits, digesting, immutable originals and source-layer traceback. Archives require entry-count, decompressed-size and nesting limits.

Fitness, wearable, smart-ring and neurophysiology records commonly contain sensitive health and biometric-adjacent data. Customer-supplied data therefore requires least-privilege access, encryption in transit and at rest, tenant/project isolation, audit logs, configurable retention and deletion, export controls, incident handling, processor/subprocessor disclosure, and an appropriate privacy and regulatory assessment. Datascene should default to descriptive analysis and must not imply medical diagnosis or identity inference.

Credentials for streaming services and vendor APIs belong in the existing OS credential/vault regime. They must never be embedded in source manifests, project ZIPs, logs or analysis artifacts.

## Implementation rule

Each source adapter is complete only when it has: admission UI, backend validation, project-bound persistence, sanitized catalogue projection, metadata display, original-byte provenance, traceback pointers, deterministic tests, error states, and cross-platform deployment checks. The Project panel may list a family before an adapter exists, but it must say that no governed sources are registered rather than implying support.

## Primary references

- Garmin FIT file types and SDK: <https://developer.garmin.com/fit/file-types> and <https://developer.garmin.com/fit/get-the-sdk>
- Apple Health data export: <https://support.apple.com/en-ca/guide/iphone/iph5ede58c3d/ios>
- BIDS EEG specification: <https://bids-standard.github.io/bids-specification-ignore/src/04-modality-specific-files/03-electroencephalography.html>
