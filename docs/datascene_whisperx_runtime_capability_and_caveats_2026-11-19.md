# Datascene WhisperX runtime capability and caveats

Date: 2026-11-19

## Runtime profiles

| Target | Profile | WhisperX | Status |
| --- | --- | --- | --- |
| Apple Silicon macOS | `environment-MacOS-whisperx.yml` | 3.8.6 | Capability defined; requires clean-machine verification. |
| Intel macOS | `environment-MacOS-whisperx-intel.yml` | 3.3.1 | Diagnostic compatibility runtime. Imports and direct faster-whisper inference passed; full WhisperX VAD/alignment did not complete locally and is not production-qualified. |
| Windows | `environment-Windows-whisperx.yml` | 3.8.6 | Capability defined; requires Windows verification. |
| Linux/HPC | `environment-HPC-whisperx.yml` | 3.8.6 | Capability defined; accelerator and scheduler qualification remains site-specific. |

WhisperX runs as an isolated capability environment. It must not replace the packages in `vaa1_core`: current WhisperX requires a substantially newer PyTorch and NumPy stack than the established Datascene visual runtime.

## Intel macOS workaround

PyPI does not publish PyTorch 2.5 or 2.8 wheels for the Intel macOS/Python combination used by this machine. WhisperX 3.8.6 and the later 3.4 series therefore cannot resolve here. WhisperX 3.3.1 is the newest release found with a compatible published contract (`torch>=2`, faster-whisper 1.1.0, CTranslate2 below 4.5 and pyannote-audio 3.3.2).

The compatibility profile also pins SentencePiece 0.2.0. Newer resolution selected a source-only artifact for Intel macOS and failed because it required an unmanaged native CMake build. The wheel pin keeps setup reproducible and avoids silently adding a compiler toolchain.

The pyannote 3.x family and NumPy 1.26 are pinned as a coherent legacy set. Leaving pyannote subpackages unconstrained selects 2026 releases requiring NumPy 2, which is ABI-incompatible with the available Intel PyTorch 2.2 wheel. Mixing these generations fails the import smoke test and must not be described as runtime availability.

The capability process sets `USE_TF=0`. WhisperX alignment uses PyTorch; importing the unrelated TensorFlow stack adds startup delay and, in cloned development environments, can introduce unrelated ABI failures.

Consequences:

- CPU `int8` inference is the expected execution mode; this Mac has no supported CUDA path.
- Intel macOS is a bounded compatibility and troubleshooting path only. It must not be selected for feature-length `large-v3` analysis.
- Production `large-v3`, alignment and diarization runs are reserved for a qualified HPC/GPU or equivalent power-computing target.
- The experiment uses WhisperX 3.3.1 on Intel but 3.8.6 elsewhere, so reports must record provider and dependency versions.
- Results across runtime profiles are comparable experiments, not byte-identical reproductions.
- A small same-audio fixture must pass transcription and alignment before feature-length analysis is enabled.
- No runtime is called available until `import whisperx`, `import faster_whisper`, and a bounded transcription/alignment smoke test pass.

## Intel macOS test receipt (2026-11-20)

The test fixture is a 12-second, 16 kHz mono PCM excerpt of the active No Time To Die analysis (`SHA-256 915e477420b6cc1e9bb522a6864a4704d01da7ef680016eb5121b203a59bb9c5`).

- WhisperX 3.3.1, faster-whisper 1.1.0, PyTorch 2.2.2, pyannote-audio 3.3.2 and NumPy 1.26.4 import successfully; `pip check` reports no broken requirements.
- The clean `faster-whisper-tiny.en` CTranslate2 model loads successfully.
- Direct faster-whisper CPU/int8 inference completed and produced three source-timed segments and 17 word timestamps: “Why would I betray you?”, “We all have our secrets.” and “We just didn't get to yours yet.”
- The Intel process contains duplicate OpenMP runtimes. Direct inference only completed with `KMP_DUPLICATE_LIB_OK=TRUE`; this is a diagnostic workaround, not a production setting, because the runtime itself warns that it can cause crashes or incorrect results.
- The full WhisperX CLI did not complete VAD/alignment for the 12-second fixture within the local smoke-test window, even with the OpenMP workaround. The process was stopped without modifying transcript artifacts.
- The isolated environment specification includes `ffmpeg`, but this local environment did not contain its binary. The smoke test temporarily used the `vaa1_core` binary. A rebuilt environment must prove its own `ffmpeg` before qualification.
- Hugging Face Xet model delivery stalled at zero bytes on this host. A clean HTTP/1.1 model transfer succeeded; malformed partial cache blobs were rejected by the CTranslate2 loader rather than used for inference.

Therefore the local result proves the ASR backend can execute against Datascene media, but it does **not** qualify local WhisperX alignment, diarization, `large-v3`, or end-to-end transcript hydration. Those acceptance tests move to HPC/power computing.

## Model and data caveats

- `large-v3` weights and language-specific alignment models are downloaded separately and must use Datascene's governed Hugging Face cache.
- Diarization requires an accepted model agreement and a user-supplied Hugging Face token. Tokens must never be written to analysis artifacts or Git.
- WhisperX diarization is evidence, not identity truth. Datascene's constellational speaker inference and analyst correction remain authoritative.
- Overlapping speech, out-of-vocabulary symbols, numbers and currencies can remain unaligned or incorrectly attributed.
- Automatic language detection must store confidence and provenance. A language fixed in Analysis Setup overrides automatic selection but does not erase the detector output.
- Raw ASR, aligned output, normalized text, reviewed text and derived structures remain distinct artifacts.
- Model weights, alignment models and diarization models require their own licence and redistribution review; the BSD-2-Clause licence of WhisperX code does not license every downloaded model.

## HPC caveats

- The profile declares the capability, not a universal CUDA build. Each site must bind a PyTorch 2.8 build compatible with its driver, CUDA/ROCm stack and compute partition.
- Model caches must live on approved persistent storage; compute-node home directories and temporary scratch must not become the only copy.
- Batch jobs must record node type, accelerator, driver, PyTorch, CTranslate2, WhisperX, model revisions and scheduler job ID.
- A failed or pre-empted job must leave raw input and existing Datascene transcript layers untouched.
- The HPC acceptance fixture must run `large-v3` (not the local control model), language-specific alignment and diarization, then preserve raw and aligned results separately and reopen them through Datascene.
- Acceptance evidence must include wall time, peak accelerator memory, word-error rate, timestamp error, speaker-attribution error and analyst correction workload against the same baseline audio.

## Release gate

Platform support is earned independently. This commit defines Windows, HPC, Apple Silicon and Intel macOS profiles, but only a platform-specific install receipt plus import, bounded inference, alignment and reopen tests can change a profile from `defined` to `verified`.
