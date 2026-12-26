# How the video was made

Everything is generated from this folder; nothing was edited by hand.

| Step | File | What it does |
|---|---|---|
| Narration | `scenes.json`, `tts.py` | One WAV per scene, read by [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2.0, runs locally through `kokoro-onnx`), voice `am_michael`, speed 1.06 |
| Picture | `record.mjs`, `intro.html`, `outro.html` | Headless Chrome records the live site at 1920×1080 through the DevTools screencast, one clip per scene, timed to its narration. Waits on the relayer are dropped from the clip and marked on screen with their length |
| Music | `music.py` | A soft pad and sparse arpeggio synthesised from sine waves (no samples, no licence needed) |
| Assembly | `assemble.py` | Joins the clips, places each narration, burns in captions, ducks the music under the voice, normalises to −16 LUFS, writes `nettle-demo.mp4` |

To rebuild (Windows paths as used on 2026-12-23):

```bash
python -m venv kenv && kenv/Scripts/python -m pip install kokoro-onnx soundfile
pip install imageio-ffmpeg            # ffmpeg for record.mjs and assemble.py
# models/: kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx releases (model-files-v1.0)
kenv/Scripts/python tts.py am_michael 1.06
node record.mjs                       # needs Chrome; reads chain 97 and the Zama relayer, sends no transactions
kenv/Scripts/python music.py 200 && ffmpeg -i music_raw.wav -af "aecho=0.8:0.6:120|260:0.25|0.15,lowpass=f=5200,volume=0.9" music.wav
python assemble.py
```

The recording uses the public demo desk keys only; it connects no wallet and sends no transaction. Generated files (`models/`, `kenv/`, `vo/`, `clips/`, `build/`, `*.wav`, `*.mp4`) are not committed.
