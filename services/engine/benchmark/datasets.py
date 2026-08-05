# benchmark/datasets.py
# Two ways to feed the benchmark, so it runs regardless of HF access timing:
#
#   1. LOCAL  — a folder with a manifest.csv + audio files. Works offline, and is
#              also the format for our own consented, de-identified samples
#              (challenge deliverable #6).
#   2. HF     — Intron's code-switching datasets (AfriSwitchCare medical / AfriSwitch)
#              via the `datasets` library, once access clears.
#
# Both yield the same BenchSample so run_benchmark.py is source-agnostic.

from __future__ import annotations

import csv
import os
from dataclasses import dataclass, field
from typing import Dict, Iterator, Optional

# manifest.csv required columns: audio_path, reference. Optional metadata columns
# match the challenge's required fields.
_META_COLS = ("language_pair", "domain", "accent_country", "device_type",
              "noise_condition", "snr_db", "consent", "speaker_id")


@dataclass
class BenchSample:
    audio_path: str          # absolute path to a local audio file to transcribe
    reference: str           # gold transcript
    language: Optional[str]  # our code: 'ha'|'yo'|'ig'|'pcm'|'en' (hint for providers)
    sample_id: str
    metadata: Dict[str, str] = field(default_factory=dict)


# Map a dataset language-pair string (e.g. "ha-en", "hausa-english") to our hint code.
_PAIR_TO_CODE = {
    "ha": "ha", "hau": "ha", "hausa": "ha", "ha-en": "ha", "hausa-english": "ha",
    "yo": "yo", "yor": "yo", "yoruba": "yo", "yo-en": "yo", "yoruba-english": "yo",
    "ig": "ig", "ibo": "ig", "igbo": "ig", "ig-en": "ig", "igbo-english": "ig",
    "pcm": "pcm", "pidgin": "pcm", "naija": "pcm",
    "en": "en", "eng": "en", "english": "en",
}


def _to_code(pair: Optional[str]) -> Optional[str]:
    if not pair:
        return None
    return _PAIR_TO_CODE.get(pair.strip().lower())


def load_local(manifest_path: str) -> Iterator[BenchSample]:
    """Load samples from a manifest.csv. audio_path may be relative to the manifest."""
    base = os.path.dirname(os.path.abspath(manifest_path))
    with open(manifest_path, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for i, row in enumerate(reader):
            audio = row.get("audio_path", "").strip()
            if not audio:
                continue
            if not os.path.isabs(audio):
                audio = os.path.join(base, audio)
            meta = {c: row[c].strip() for c in _META_COLS if row.get(c)}
            yield BenchSample(
                audio_path=audio,
                reference=row.get("reference", "").strip(),
                language=_to_code(row.get("language_pair")),
                sample_id=row.get("sample_id") or f"local-{i:04d}",
                metadata=meta,
            )


def load_huggingface(
    dataset_id: str,
    split: str = "test",
    limit: Optional[int] = None,
    languages: Optional[list[str]] = None,
    cache_dir: str = "benchmark/_hf_audio",
) -> Iterator[BenchSample]:
    """Stream a code-switch dataset from HF and materialize each clip to a local
    file (providers take file paths). Dependency-light: disables audio decoding
    (no torchcodec/soundfile needed) and handles BOTH inline-bytes and hf://-path
    audio. Column names vary across datasets, so we probe common ones."""
    from datasets import load_dataset, Audio  # lazy: only needed for the HF path

    os.makedirs(cache_dir, exist_ok=True)
    ds = load_dataset(dataset_id, split=split, streaming=True)
    # Get raw audio (bytes/path), NOT a decoded array — OpenAI reads the file
    # directly and MMS decodes it via torchaudio, so we never need torchcodec.
    try:
        ds = ds.cast_column("audio", Audio(decode=False))
    except Exception:
        pass

    text_cols = ("transcript", "text", "sentence", "transcription", "reference")
    pair_cols = ("language_pair", "language", "lang", "languages")

    count = 0
    for i, row in enumerate(ds):
        ref = next((row[c] for c in text_cols if row.get(c)), "")
        pair = next((row[c] for c in pair_cols if row.get(c)), None)
        code = _to_code(pair if isinstance(pair, str) else None)
        if languages and code not in languages:
            continue

        audio = row.get("audio")
        if not isinstance(audio, dict):
            continue
        out_path = _materialize_audio(audio, cache_dir, dataset_id, i)
        if not out_path:
            continue

        meta = {"language_pair": str(pair) if pair else "",
                "domain": str(row.get("domain", "")),
                "accent_country": str(row.get("accent") or row.get("country") or ""),
                "source_dataset": dataset_id}
        yield BenchSample(audio_path=out_path, reference=str(ref).strip(),
                          language=code, sample_id=f"{dataset_id}-{i:05d}",
                          metadata={k: v for k, v in meta.items() if v})
        count += 1
        if limit and count >= limit:
            break


def _materialize_audio(audio: dict, cache_dir: str, dataset_id: str, idx: int):
    """Turn a HF audio cell {bytes|path} into a local file path — no decoding.
    Handles inline bytes, remote hf:// paths (downloaded), and local paths."""
    data = audio.get("bytes")
    path = audio.get("path") or ""
    ext = os.path.splitext(path)[1] or ".wav"
    if data:
        out = os.path.join(cache_dir, f"{dataset_id.replace('/', '_')}_{idx:05d}{ext}")
        with open(out, "wb") as fh:
            fh.write(data)
        return out
    if path.startswith("hf://datasets/"):
        rest = path[len("hf://datasets/"):]
        parts = rest.split("/")
        repo_id, filename = "/".join(parts[:2]), "/".join(parts[2:])
        revision = None
        if "@" in repo_id:                    # hf://datasets/org/name@<revision>/file
            repo_id, revision = repo_id.split("@", 1)
        from huggingface_hub import hf_hub_download
        return hf_hub_download(repo_id=repo_id, filename=filename,
                               repo_type="dataset", revision=revision)
    if path and os.path.exists(path):
        return path
    return None
