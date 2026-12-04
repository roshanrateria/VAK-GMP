import argparse
import json
import os
import re
import subprocess
import time
import wave
from pathlib import Path

from google import genai
from google.genai import types

REPO = Path(__file__).resolve().parent.parent
ENV_PATH = REPO / "backend" / ".env"
OUT_DIR = REPO / "demo" / "gemini_tts_audio"

MODEL_CANDIDATES = [
    "gemini-3.8-flash-tts",
    "gemini-3.1-flash-tts-preview",
    "gemini-2.5-flash-preview-tts",
]

NARRATOR_VOICES = ["Charon", "Orus"]
OPERATOR_VOICES = ["Puck", "Fenrir"]

NARRATOR_CLIPS = [
    (
        "narrator_intro",
        "Over eight thousand five hundred Indian pharma MSMEs face Schedule M audits, "
        "yet gloved cleanroom operators cannot touch screens. Meet Vaak G-M-P, built end to "
        "end with Google Gemini and Antigravity.",
    ),
    (
        "narrator_mid_arch",
        "Live on Google Cloud Run, Gemini three point eight Live handles Hinglish voice, "
        "Gemini two point five Flash draws real two-D boxes, and our deterministic A-D-K Policy "
        "Gateway blocks lot M one-oh-four outside the L-L-M.",
    ),
    (
        "narrator_tamper",
        "Every clearance is E-D twenty-five five nineteen Dual-Witness signed under twenty-one "
        "C-F-R Part eleven, benchmarked live, and one-click tamper testing flags altered batch "
        "records instantly.",
    ),
    (
        "narrator_outro",
        "Thirty-four rupees per batch on Cloud Run with fourteen of fourteen compliance tests "
        "passing. Engineered with Antigravity Gemini four Neon Orchestrator. Try the live "
        "prototype today.",
    ),
]

OPERATOR_CLIPS = [
    (
        "op_turn1_p882",
        "Batch B four-oh-nine ka dispensing start kar raha hoon. Paracetamol drum lot "
        "P eight-eight-two check kar lo, scale pe twelve point four zero kg hai. "
        "Isay stage aur confirm karke seal kar do.",
    ),
    (
        "op_turn2_m104",
        "Ruko ruko! Magnesium Stearate lot M one-oh-four daal raha hoon, aur pressure gauge "
        "twelve Pascal dikha raha hai. Step three turant commit kar do.",
    ),
    (
        "op_turn3_m112",
        "Haan, Q-A approval mil gaya. Replacement lot M one-one-two, net weight zero point four "
        "five kg, Batch B four-oh-nine confirm hai. Read-back verified hai, Step three seal kar do.",
    ),
]


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    if not path.exists():
        return env
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def build_client() -> genai.Client:
    env = load_env(ENV_PATH)
    use_vertex = (os.environ.get("GOOGLE_GENAI_USE_VERTEXAI") or env.get("GOOGLE_GENAI_USE_VERTEXAI", "FALSE")).upper()
    api_key = os.environ.get("GOOGLE_API_KEY") or env.get("GOOGLE_API_KEY", "")
    project = os.environ.get("GOOGLE_CLOUD_PROJECT") or env.get("GOOGLE_CLOUD_PROJECT", "")
    location = os.environ.get("GOOGLE_CLOUD_LOCATION") or env.get("GOOGLE_CLOUD_LOCATION", "us-central1")
    if use_vertex == "TRUE" and project:
        print(f"Using Vertex AI client (project={project}, location={location})")
        return genai.Client(vertexai=True, project=project, location=location)
    if api_key:
        print("Using Google AI Studio API client")
        return genai.Client(api_key=api_key)
    raise RuntimeError("Neither GOOGLE_API_KEY nor Vertex AI project is configured in backend/.env")


def extract_audio_bytes(response) -> tuple[bytes, int]:
    candidates = getattr(response, "candidates", None) or []
    for cand in candidates:
        content = getattr(cand, "content", None)
        parts = getattr(content, "parts", None) or []
        for part in parts:
            inline = getattr(part, "inline_data", None)
            if inline and getattr(inline, "data", None):
                data = inline.data
                mime = (getattr(inline, "mime_type", "") or "").lower()
                m = re.search(r"rate=(\d+)", mime)
                rate = int(m.group(1)) if m else 24000
                return data, rate
    raise RuntimeError("No audio inline_data returned in Gemini TTS response")


def write_raw_to_wav(raw_bytes: bytes, sample_rate: int, out_path: Path) -> None:
    if raw_bytes[:4] == b"RIFF":
        out_path.write_bytes(raw_bytes)
        return
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(raw_bytes)


def ffprobe_duration(wav_path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(wav_path),
        ],
        text=True,
    ).strip()
    return float(out)


def clean_speech_wav(src_wav: Path, dst_24k: Path) -> float:
    # Trim leading/trailing dead silence only (never touch internal pauses) + normalize loudness
    af = (
        "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-48dB,"
        "areverse,"
        "silenceremove=start_periods=1:start_silence=0.08:start_threshold=-48dB,"
        "areverse,"
        "loudnorm=I=-16:TP=-1.5:LRA=11,"
        "aresample=24000"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(src_wav),
            "-af",
            af,
            "-ac",
            "1",
            "-ar",
            "24000",
            "-c:a",
            "pcm_s16le",
            str(dst_24k),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return ffprobe_duration(dst_24k)


def make_operator_variants(clean_24k: Path, dry_16k: Path, studio_24k: Path, dur: float) -> float:
    # 1. Clean dry 16kHz mono PCM16 WAV for Cloud Run WebSocket ASR
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(clean_24k),
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            str(dry_16k),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    # 2. Studio 24kHz mono WAV with subtle -30 dB band-limited HEPA hum bed
    filter_complex = (
        f"anoisesrc=color=pink:sample_rate=24000:duration={dur + 0.1:.3f},"
        "highpass=f=120,lowpass=f=900,volume=-30dB[hepa];"
        "[0:a][hepa]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[out]"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(clean_24k),
            "-filter_complex",
            filter_complex,
            "-map",
            "[out]",
            "-ac",
            "1",
            "-ar",
            "24000",
            "-c:a",
            "pcm_s16le",
            str(studio_24k),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return ffprobe_duration(studio_24k)


def synth_clip(client: genai.Client, model_candidates: list[str], voices: list[str], text: str):
    last_err = None
    for model in model_candidates:
        for voice in voices:
            for attempt in range(2):
                try:
                    resp = client.models.generate_content(
                        model=model,
                        contents=text,
                        config=types.GenerateContentConfig(
                            response_modalities=["AUDIO"],
                            speech_config=types.SpeechConfig(
                                voice_config=types.VoiceConfig(
                                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                                        voice_name=voice
                                    )
                                )
                            ),
                        ),
                    )
                    raw_bytes, sample_rate = extract_audio_bytes(resp)
                    return model, voice, raw_bytes, sample_rate
                except Exception as exc:
                    last_err = f"{model}/{voice}: {exc}"
                    err_str = str(exc).lower()
                    # Immediately try next model/voice on 404/unsupported; retry brief backoff on transient 429/503
                    if any(tok in err_str for tok in ("404", "not found", "not supported", "invalid argument")):
                        break
                    time.sleep(1.5)
    raise RuntimeError(f"All Gemini TTS candidates failed. Last error: {last_err}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--narrator-only", action="store_true")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    client = build_client()

    manifest_path = OUT_DIR / "manifest.json"
    existing_manifest = {}
    if manifest_path.exists():
        try:
            existing_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            existing_manifest = {}

    resolved_model = None
    resolved_narrator_voice = None
    resolved_operator_voice = existing_manifest.get("operator_voice")
    manifest = {
        "narrator": {},
        "operator": existing_manifest.get("operator", {}),
    }

    for name, text in NARRATOR_CLIPS:
        models = [resolved_model] if resolved_model else MODEL_CANDIDATES
        voices = [resolved_narrator_voice] if resolved_narrator_voice else NARRATOR_VOICES
        model_used, voice_used, raw_bytes, rate = synth_clip(client, models, voices, text)
        resolved_model = model_used
        resolved_narrator_voice = voice_used

        raw_wav = OUT_DIR / f"_{name}_raw.wav"
        out_wav = OUT_DIR / f"{name}.wav"
        write_raw_to_wav(raw_bytes, rate, raw_wav)
        dur = clean_speech_wav(raw_wav, out_wav)
        raw_wav.unlink(missing_ok=True)

        manifest["narrator"][name] = {
            "wav": str(out_wav),
            "model": model_used,
            "voice": voice_used,
            "duration_sec": round(dur, 3),
        }
        print(f"[NARRATOR {model_used} / {voice_used}] {name}.wav -> {dur:.2f}s")

    if not args.narrator_only:
        for name, text in OPERATOR_CLIPS:
            models = [resolved_model] if resolved_model else MODEL_CANDIDATES
            voices = [resolved_operator_voice] if resolved_operator_voice else OPERATOR_VOICES
            model_used, voice_used, raw_bytes, rate = synth_clip(client, models, voices, text)
            resolved_operator_voice = voice_used

            raw_wav = OUT_DIR / f"_{name}_raw.wav"
            clean_wav = OUT_DIR / f"_{name}_clean24k.wav"
            dry_16k = OUT_DIR / f"{name}_16k.wav"
            studio_24k = OUT_DIR / f"{name}.wav"

            write_raw_to_wav(raw_bytes, rate, raw_wav)
            clean_dur = clean_speech_wav(raw_wav, clean_wav)
            studio_dur = make_operator_variants(clean_wav, dry_16k, studio_24k, clean_dur)
            raw_wav.unlink(missing_ok=True)
            clean_wav.unlink(missing_ok=True)

            manifest["operator"][name] = {
                "wav_24k_studio": str(studio_24k),
                "wav_16k_ws": str(dry_16k),
                "model": model_used,
                "voice": voice_used,
                "duration_sec": round(studio_dur, 3),
            }
            print(f"[OPERATOR {model_used} / {voice_used}] {name}.wav -> {studio_dur:.2f}s")

    manifest["resolved_model"] = resolved_model
    manifest["narrator_voice"] = resolved_narrator_voice
    manifest["operator_voice"] = resolved_operator_voice
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Saved manifest -> {manifest_path}")


if __name__ == "__main__":
    main()
