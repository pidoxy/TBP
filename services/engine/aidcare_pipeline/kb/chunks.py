from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, field
from pathlib import Path


@dataclass
class Chunk:
    id: str
    source_id: str          # register id, e.g. KB-NSO-CHEW-FULL
    source_name: str        # citation label, e.g. "CHEW National Standing Orders (2024)"
    source_type: str        # Guideline | Textbook | IDSR
    kind: str               # summary | fulltext
    family: str             # chew | cho | jchew | idsr | ... (for age/sex scheme)
    code: str | None        # section code, e.g. "2.3"
    title: str              # heading text, e.g. "FEVER"
    page: int | None
    text: str               # what the LLM sees
    heading_terms: str = "" # extra text indexed with high weight (case/title)
    weight: float = 1.0     # source quality prior (raw OCR text < structured summaries)
    fields: dict = field(default_factory=dict)   # structured extras (clinical_judgement, action, notes)

    @property
    def citation(self) -> str:
        s = self.source_name
        if self.code: s += f" §{self.code}"
        if self.title: s += f" {self.title}"
        if self.page: s += f" (p.{self.page})"
        return s

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, separators=(",", ":"))


def chunk_id(*parts: object) -> str:
    return hashlib.sha1("|".join(str(p) for p in parts).encode()).hexdigest()[:12]


def read_chunks(path: Path) -> list[Chunk]:
    return [Chunk(**json.loads(ln)) for ln in Path(path).read_text(encoding="utf-8").splitlines() if ln.strip()]


def write_chunks(path: Path, chunks: list[Chunk]) -> None:
    Path(path).write_text("\n".join(c.to_json() for c in chunks) + "\n", encoding="utf-8")
