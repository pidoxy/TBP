"""Nigeria IDSR disease sheets (case definitions, notification, public-health actions) → Chunks. Surveillance content: clinical mode only."""
from __future__ import annotations

import json
from pathlib import Path

from .chunks import Chunk, chunk_id


def load_idsr_dir(directory: Path, source_id: str = "KB-IDSR-NG", source_name: str = "Nigeria IDSR Guidelines") -> list[Chunk]:
    out: list[Chunk] = []
    for f in sorted(Path(directory).glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(d, dict) or "disease" not in d:
            continue
        cd = d.get("case_definition", {}) or {}; sv = d.get("surveillance", {}) or {}
        text = "\n".join(p for p in [
            f"Disease: {d['disease']} ({d.get('category', '')})",
            "Suspected case: " + cd["suspected"] if cd.get("suspected") else "", "Probable case: " + cd["probable"] if cd.get("probable") else "",
            "Confirmed case: " + cd["confirmed"] if cd.get("confirmed") else "",
            f"Notifiable: {'yes' if d.get('notifiable') else 'no'}; reporting: {sv.get('reporting_frequency', 'n/a')}"
            + ("; IMMEDIATE notification required" if sv.get("immediate_notification_required") else ""),
            "Public-health actions: " + "; ".join(d.get("public_health_actions", [])) if d.get("public_health_actions") else "",
            "Laboratory confirmation: " + d["lab_confirmation"] if d.get("lab_confirmation") else "",
        ] if p)
        ref = (d.get("source") or {}).get("page_reference", "")
        out.append(Chunk(id=chunk_id(source_id, d["disease"]), source_id=source_id, source_name=source_name, source_type="IDSR", kind="summary", family="idsr", code=ref.replace("Section ", "") or None,
                         title=d["disease"].upper(), page=None, text=text, heading_terms=f"{d['disease']} {d.get('category', '')}", weight=1.0, fields={"notifiable": bool(d.get("notifiable"))}))
    return out
