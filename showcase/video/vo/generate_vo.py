"""Generate the voice-over with Gemini text-to-speech, as ONE take, then cut it into lines.

One request keeps the voice consistent across lines and fits the free tier's small daily
quota. The narrator is asked to pause after every line; the take is then split at the
longest silences and each line is trimmed. Runs inside the app's API container (it has
httpx and reads GEMINI_API_KEY from .env):

    docker compose cp showcase/video/vo/script.json api:/tmp/script.json
    docker compose exec -T api python - < showcase/video/vo/generate_vo.py
    docker compose cp api:/tmp/vo/. showcase/video/public/vo/

Only the script text is sent to Google. Output: /tmp/vo/<line-id>.wav (24 kHz mono),
/tmp/vo/take.wav and /tmp/vo/durations.json.
"""

import base64
import io
import json
import math
import os
import struct
import wave

import httpx

from app.config import get_settings

# container-only scratch paths, copied in and out with `docker compose cp`
SCRIPT = "/tmp/script.json"  # noqa: S108
OUT = "/tmp/vo"  # noqa: S108
URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
WIN_S = 0.02  # analysis window
SILENCE_DB = -42.0  # a window quieter than this counts as silence
MIN_GAP_S = 0.4  # candidate pauses; the best-fitting ones are chosen below
PAD_START_S, PAD_END_S = 0.06, 0.15


def to_pcm(data: bytes) -> tuple[bytes, int]:
    if data[:4] == b"RIFF":
        with wave.open(io.BytesIO(data)) as w:
            return w.readframes(w.getnframes()), w.getframerate()
    return data, 24000


def write(path: str, samples: list[int], rate: int) -> None:
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(struct.pack(f"<{len(samples)}h", *samples))


def main() -> None:
    settings = get_settings()
    with open(SCRIPT, encoding="utf-8") as fh:
        script = json.load(fh)
    lines = script["lines"]
    os.makedirs(OUT, exist_ok=True)
    numbered = "\n\n".join(f"{line['text']}" for line in lines)
    prompt = (
        f"{script['style']}\n\nRead the following {len(lines)} lines in order. "
        "After each line, stay completely silent for two full seconds before the next one.\n\n"
        f"{numbered}"
    )
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": script["voice"]}}
            },
        },
    }
    take_path = f"{OUT}/take.wav"
    if os.environ.get("VO_REUSE") and os.path.exists(take_path):  # re-split, no new request
        with wave.open(take_path) as w:
            pcm, rate = w.readframes(w.getnframes()), w.getframerate()
    else:
        r = httpx.post(
            URL.format(model=script["model"]),
            json=body,
            headers={"x-goog-api-key": settings.gemini_api_key},
            timeout=300,
        )
        if r.status_code != 200:
            raise SystemExit(f"TTS failed: {r.status_code} {r.text[:300]}")
        part = r.json()["candidates"][0]["content"]["parts"][0]["inlineData"]
        pcm, rate = to_pcm(base64.b64decode(part["data"]))
    n = len(pcm) // 2
    samples = list(struct.unpack(f"<{n}h", pcm[: n * 2]))
    write(take_path, samples, rate)

    # window loudness
    win = int(WIN_S * rate)
    loud = []
    for i in range(0, n, win):
        chunk = samples[i : i + win]
        rms = math.sqrt(sum(s * s for s in chunk) / max(1, len(chunk))) or 1.0
        loud.append(20 * math.log10(rms / 32768))
    # silent runs
    runs, start = [], None
    for i, db in enumerate([*loud, 0.0]):
        if db < SILENCE_DB and start is None:
            start = i
        elif db >= SILENCE_DB and start is not None:
            runs.append((start, i))
            start = None
    cands = [(a, b) for a, b in runs if (b - a) * WIN_S >= MIN_GAP_S and a > 0 and b < len(loud)]
    need = len(lines) - 1
    # Pauses between lines are the longest in the take; keep only those plus two spares so
    # the length fit below can't pick a comma pause inside a sentence.
    cands = sorted(sorted(cands, key=lambda g: g[1] - g[0], reverse=True)[: need + 2])
    if len(cands) < need:
        raise SystemExit(f"found {len(cands)} pauses, need {need}; take saved for inspection")
    # Choose the `need` pauses whose segments best match each line's expected length
    # (speech time shared out by character count); longer pauses get a small bonus.
    cut = [((a + b) // 2) * win / rate for a, b in cands]
    gap_len = [(b - a) * WIN_S for a, b in cands]
    chars = [len(line["text"]) for line in lines]
    total = n / rate
    expected = [total * c / sum(chars) for c in chars]
    inf = float("inf")
    # best[k][j]: cost of the first k+1 segments ending at candidate j
    best = [[inf] * len(cut) for _ in range(need)]
    back = [[-1] * len(cut) for _ in range(need)]
    for j in range(len(cut)):
        best[0][j] = ((cut[j] - expected[0]) / expected[0]) ** 2 - 0.2 * gap_len[j]
    for k in range(1, need):
        for j in range(len(cut)):
            for i in range(j):
                if best[k - 1][i] == inf:
                    continue
                fit = ((cut[j] - cut[i] - expected[k]) / expected[k]) ** 2
                cost = best[k - 1][i] + fit - 0.2 * gap_len[j]
                if cost < best[k][j]:
                    best[k][j], back[k][j] = cost, i
    last = min(
        range(len(cut)),
        key=lambda j: best[need - 1][j] + ((total - cut[j] - expected[-1]) / expected[-1]) ** 2,
    )
    chosen = [last]
    for k in range(need - 1, 0, -1):
        chosen.append(back[k][chosen[-1]])
    chosen.reverse()

    bounds = [0] + [int(cut[j] * rate) for j in chosen] + [n]
    durations: dict[str, float] = {}
    for line, lo, hi in zip(lines, bounds[:-1], bounds[1:], strict=True):
        seg = samples[lo:hi]
        idx = [i for i, s in enumerate(seg) if abs(s) > 600]
        if idx:
            seg = seg[max(0, idx[0] - int(PAD_START_S * rate)) : idx[-1] + int(PAD_END_S * rate)]
        write(f"{OUT}/{line['id']}.wav", seg, rate)
        durations[line["id"]] = round(len(seg) / rate, 3)
        print(line["id"], f"{durations[line['id']]:.2f}s", flush=True)
    with open(f"{OUT}/durations.json", "w") as fh:
        json.dump(durations, fh, indent=1)
    print("take", f"{n / rate:.1f}s", "model", script["model"])


main()
