"""Joins clips/*.mp4 + vo/*.wav + music.wav into nettle-demo.mp4 with burned-in captions. Usage: python assemble.py"""
import json, subprocess, pathlib, wave
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
H = pathlib.Path(__file__).parent
LEAD = 0.3  # narration starts this long after its scene's picture
scenes = json.loads((H / "scenes.json").read_text(encoding="utf-8"))
timing = json.loads((H / "clips/timing.json").read_text())
run = lambda *a: subprocess.run([FF, "-y", "-loglevel", "error", *a], check=True)

def wav_len(p):
    with wave.open(str(p)) as w: return w.getnframes() / w.getframerate()

def ts(x):
    h, r = divmod(x, 3600); m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"

starts, t = {}, 0.0
for s in scenes:
    starts[s["id"]] = t
    t += timing[s["id"]]
total = t

# 1. picture: concatenate the clips (same encoder settings, so stream copy works)
(H / "build").mkdir(exist_ok=True)
(H / "build/clips.txt").write_text("".join(f"file '{(H / 'clips' / (s['id'] + '.mp4')).as_posix()}'\n" for s in scenes))
run("-f", "concat", "-safe", "0", "-i", str(H / "build/clips.txt"), "-c", "copy", str(H / "build/picture.mp4"))

# 2. captions (ASS), each scene's chunks spread over its narration by length
ev = []
for s in scenes:
    d = wav_len(H / "vo" / f"{s['id']}.wav")
    chunks = s["cap"].split("|")
    total_chars = sum(len(c) for c in chunks)
    t0 = starts[s["id"]] + LEAD
    for c in chunks:
        dt = d * len(c) / total_chars
        ev.append(f"Dialogue: 0,{ts(t0)},{ts(t0 + dt - 0.05)},Cap,,0,0,0,,{c.strip()}")
        t0 += dt
ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Segoe UI,40,&H00F5EBE6,&H00F5EBE6,&H2E0D0705,&H2E0D0705,0,0,0,0,100,100,0,0,3,14,0,2,260,260,48,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(ev) + "\n"
(H / "build/captions.ass").write_text(ass, encoding="utf-8")

# 3. narration track: each scene's wav delayed to its start
inputs, parts = [], []
for i, s in enumerate(scenes):
    inputs += ["-i", str(H / "vo" / f"{s['id']}.wav")]
    ms = int((starts[s["id"]] + LEAD) * 1000)
    parts.append(f"[{i}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={ms}|{ms}[a{i}]")
mix = ";".join(parts) + ";" + "".join(f"[a{i}]" for i in range(len(scenes))) + f"amix=inputs={len(scenes)}:normalize=0,apad,atrim=0:{total:.3f}[vo]"
run(*inputs, "-filter_complex", mix, "-map", "[vo]", str(H / "build/voice.wav"))

# 4. final: captions on the picture; music ducked under the voice; loudness to -16 LUFS
fc = (f"[0:v]subtitles='build/captions.ass':fontsdir='C\\:/Windows/Fonts',fade=t=in:st=0:d=0.8,fade=t=out:st={total - 1.2:.2f}:d=1.2,scale=out_range=tv:in_range=pc,format=yuv420p[v];"
      f"[2:a]atrim=0:{total:.3f},volume=0.32,afade=t=out:st={total - 3:.2f}:d=3[m];"
      f"[1:a]asplit=2[vo1][vo2];[m][vo2]sidechaincompress=threshold=0.03:ratio=6:attack=60:release=700[md];"
      f"[vo1][md]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]")
subprocess.run([FF, "-y", "-loglevel", "error", "-i", "build/picture.mp4", "-i", "build/voice.wav", "-i", "music.wav",
                "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-color_range", "tv",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart",
                "nettle-demo.mp4"], check=True, cwd=H)
print(f"nettle-demo.mp4  {total:.1f}s ({int(total // 60)}:{total % 60:04.1f})")
