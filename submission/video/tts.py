"""Render each scene's narration with Kokoro (local, Apache-2.0). Usage: python tts.py [voice] [speed] [only_id]"""
import json, sys, pathlib
import soundfile as sf
from kokoro_onnx import Kokoro

here = pathlib.Path(__file__).parent
voice = sys.argv[1] if len(sys.argv) > 1 else "am_michael"
speed = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
only = sys.argv[3] if len(sys.argv) > 3 else None
k = Kokoro(str(here / "models/kokoro-v1.0.onnx"), str(here / "models/voices-v1.0.bin"))
out = here / "vo"
out.mkdir(exist_ok=True)
total = 0.0
durs = {}
for s in json.loads((here / "scenes.json").read_text(encoding="utf-8")):
    if only and s["id"] != only:
        continue
    samples, rate = k.create(s["say"], voice=voice, speed=speed, lang="en-us")
    sf.write(out / f"{s['id']}.wav", samples, rate)
    d = len(samples) / rate
    durs[s["id"]] = d
    total += d
    print(f"{s['id']:12s} {d:6.2f}s")
print(f"total speech {total:.1f}s")
(out / "durations.json").write_text(json.dumps(durs, indent=1))
