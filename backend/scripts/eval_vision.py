"""Run "Where am I?" on the labelled test photos (tests/vision_photos) with the live model.

    python scripts/eval_vision.py
"""
import json
import logging
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.ai import vision  # noqa: E402

PHOTOS = ROOT / "tests" / "vision_photos"


def main() -> int:
    logging.basicConfig(level=logging.WARNING)
    labels = json.loads((PHOTOS / "labels.json").read_text())
    ok = 0
    for item in labels:
        t = time.time()
        texts = vision.read_texts((PHOTOS / item["file"]).read_bytes())
        m = vision.match(texts)
        node = m.sign.node_id if m.sign else None
        good = node in item["expect"]
        ok += good
        print(f"{'OK  ' if good else 'FAIL'} {item['file']:<32} -> {str(node):<18} {m.confidence:<6} "
              f"({time.time() - t:.1f}s) expect {item['expect']}\n      read: {texts}\n      why:  {m.reason}")
    print(f"\n{ok}/{len(labels)} correct")
    return 0 if ok == len(labels) else 1


if __name__ == "__main__":
    sys.exit(main())
