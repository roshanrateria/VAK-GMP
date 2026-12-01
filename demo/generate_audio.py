import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts

BASE_DIR = Path(__file__).resolve().parent
RAW_DIR = BASE_DIR / "audio" / "raw"
AUDIO_DIR = BASE_DIR / "audio"
RAW_DIR.mkdir(parents=True, exist_ok=True)
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_VOICE_PREFIXES = ("en-IN-", "hi-IN-")

CUES = [
    {
        "id": "cue_01",
        "role": "NARRATOR",
        "voice": "en-IN-PrabhatNeural",
        "rate": "+3%",
        "chapter": "01 / THE CLEANROOM PROBLEM",
        "subtitle": "Over 8,500 Indian MSME pharma units face Revised Schedule M audits on paper.",
        "text": (
            "Over 8,500 Indian MSME pharma units now face mandatory Revised Schedule M audits. "
            "Inside sterile cleanrooms, double-gloved operators cannot type in English, "
            "forcing error-prone paper back-filling."
        ),
        "padAfterSec": 0.45,
        "hepaAmbience": False,
    },
    {
        "id": "cue_02",
        "role": "NARRATOR",
        "voice": "en-IN-PrabhatNeural",
        "rate": "+3%",
        "chapter": "02 / LIVE VOICE + 1FPS VISION",
        "subtitle": "VAK-GMP filters 78 dB HEPA blower noise and verifies cleanroom materials hands-free.",
        "text": (
            "Meet Vaak G-M-P, powered by Gemini 3.8 Live and Google A-D-K. "
            "Proactive Audio filters 78-decibel HEPA noise hands-free."
        ),
        "padAfterSec": 0.4,
        "hepaAmbience": False,
    },
    {
        "id": "cue_03",
        "role": "OPERATOR",
        "voice": "hi-IN-MadhurNeural",
        "rate": "+4%",
        "chapter": "02 / LIVE VOICE + 1FPS VISION",
        "subtitle": "Operator [HI-EN]: \"Batch B-409 ka dispensing start — Paracetamol Lot P-882 check kar lo, 12.40 kg.\"",
        "text": (
            "Batch B-409 का dispensing start कर रहा हूँ। "
            "Paracetamol drum lot P-882 check कर लो, scale पे 12.40 kg डाल दिया है।"
        ),
        "padAfterSec": 0.4,
        "hepaAmbience": True,
    },
    {
        "id": "cue_04",
        "role": "AGENT",
        "voice": "hi-IN-SwaraNeural",
        "rate": "+5%",
        "chapter": "02 / LIVE VOICE + 1FPS VISION",
        "subtitle": "VAK-GMP: Lot P-882 released & scale 12.40 kg verified — Step 02 ALCOA+ SHA-256 sealed.",
        "text": (
            "Lot P-882 released है और scale 12.40 kg verified है। "
            "Step 02, ALCOA-plus SHA-256 hash के साथ seal हो गया।"
        ),
        "padAfterSec": 0.5,
        "hepaAmbience": False,
    },
    {
        "id": "cue_05",
        "role": "OPERATOR",
        "voice": "hi-IN-MadhurNeural",
        "rate": "+4%",
        "chapter": "03 / BARGE-IN & POLICY BLOCK",
        "subtitle": "Barge-In [HI-EN]: \"Ruko ruko, Lot M-104 daal raha hoon, pressure gauge 12 Pascal dikha raha hai!\"",
        "text": (
            "रुको रुको, Magnesium Stearate lot M-104 डाल रहा हूँ, "
            "और pressure gauge 12 Pascal दिखा रहा है।"
        ),
        "padAfterSec": 0.4,
        "hepaAmbience": True,
    },
    {
        "id": "cue_06",
        "role": "AGENT",
        "voice": "hi-IN-SwaraNeural",
        "rate": "+5%",
        "chapter": "03 / BARGE-IN & POLICY BLOCK",
        "subtitle": "Hard Stop! Lot M-104 quarantined & Suite 04 pressure < 15 Pa SOP limit -> Batch QA_HOLD.",
        "text": (
            "Hard stop! Lot M-104 quarantine में है और Suite 04 का pressure "
            "15 Pascal minimum S-O-P से कम है। Batch QA hold पर lock कर दिया गया है।"
        ),
        "padAfterSec": 0.45,
        "hepaAmbience": False,
    },
    {
        "id": "cue_07",
        "role": "NARRATOR",
        "voice": "en-IN-PrabhatNeural",
        "rate": "+3%",
        "chapter": "03 / BARGE-IN & POLICY BLOCK",
        "subtitle": "Policy Gateway blocks DB writes outside the LLM, rejects SOP Rev.3, and drafts DEV-2026-0891.",
        "text": (
            "Notice our deterministic Policy Gateway blocks the database write outside the L-L-M, "
            "rejects obsolete S-O-P Rev 3 in favor of Rev 4, and auto-drafts Deviation 0891."
        ),
        "padAfterSec": 0.4,
        "hepaAmbience": False,
    },
    {
        "id": "cue_08",
        "role": "NARRATOR",
        "voice": "en-IN-PrabhatNeural",
        "rate": "+3%",
        "chapter": "04 / DUAL-WITNESS QA GATE",
        "subtitle": "Dr. S. Kulkarni (#QA-402) clears QA Hold with Dual-Witness E-Sign for Lot M-112.",
        "text": (
            "Dr. Kulkarni inspects the captured cleanroom frame, clears the hold with a "
            "Dual-Witness electronic signature, and authorizes replacement Lot M-112."
        ),
        "padAfterSec": 0.45,
        "hepaAmbience": False,
    },
    {
        "id": "cue_09",
        "role": "AGENT",
        "voice": "hi-IN-SwaraNeural",
        "rate": "+5%",
        "chapter": "05 / ALCOA+ HASH SEAL & ROI",
        "subtitle": "Spoken Read-Back Lock: \"Confirm kijiye: Lot M-112, net 0.45 kg, Batch B-409. Kya seal karun?\"",
        "text": (
            "QA approval मिल गया। Confirm कीजिए: replacement lot M-112, "
            "net weight 0.45 kg, Batch B-409। क्या seal करूँ?"
        ),
        "padAfterSec": 0.35,
        "hepaAmbience": False,
    },
    {
        "id": "cue_10",
        "role": "OPERATOR",
        "voice": "hi-IN-MadhurNeural",
        "rate": "+4%",
        "chapter": "05 / ALCOA+ HASH SEAL & ROI",
        "subtitle": "Operator: \"Haan, confirm hai, seal kar do.\" -> SHA-256 Sealed & CAPA Brief Showcase.",
        "text": "हाँ, confirm है, seal कर दो।",
        "padAfterSec": 3.5,
        "hepaAmbience": True,
    },
    {
        "id": "cue_11",
        "role": "NARRATOR",
        "voice": "en-IN-PrabhatNeural",
        "rate": "+3%",
        "chapter": "05 / ALCOA+ HASH SEAL & ROI",
        "subtitle": "~₹34 per batch for zero-touch Revised Schedule M & 21 CFR Part 11 compliance.",
        "text": (
            "At 34 rupees per batch, Vaak G-M-P delivers zero-touch Schedule M "
            "and 21 C-F-R Part 11 compliance. Thank you."
        ),
        "padAfterSec": 1.6,
        "hepaAmbience": False,
    },
]


def assert_indian_voice(voice_name: str) -> None:
    if not voice_name.startswith(ALLOWED_VOICE_PREFIXES):
        raise ValueError(
            f"Forbidden non-Indian voice '{voice_name}'. Only en-IN-* and hi-IN-* neural voices are permitted."
        )


def get_duration(path: Path) -> float:
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(res.stdout.strip())


async def synthesize_cue(cue: dict) -> Path:
    assert_indian_voice(cue["voice"])
    raw_mp3 = RAW_DIR / f"{cue['id']}.mp3"
    comm = edge_tts.Communicate(
        cue["text"],
        voice=cue["voice"],
        rate=cue["rate"],
    )
    await comm.save(str(raw_mp3))
    if not raw_mp3.exists() or raw_mp3.stat().st_size < 1024:
        raise RuntimeError(f"Failed to synthesize valid MP3 for {cue['id']}")
    return raw_mp3


def export_cue_audio(raw_mp3: Path, cue_id: str, hepa_ambience: bool) -> tuple[Path, Path, float]:
    wav_path = AUDIO_DIR / f"{cue_id}.wav"
    mp3_path = AUDIO_DIR / f"{cue_id}.mp3"
    raw_dur = get_duration(raw_mp3)

    if not hepa_ambience:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(raw_mp3),
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                str(wav_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    else:
        filter_complex = (
            "[1:a]highpass=f=120,lowpass=f=950,volume=-24dB,atrim=0:"
            f"{raw_dur:.3f}[hepa];"
            "[0:a]aresample=48000,aformat=channel_layouts=stereo[voice];"
            "[voice][hepa]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[out]"
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(raw_mp3),
                "-f",
                "lavfi",
                "-i",
                "anoisesrc=color=pink:sample_rate=48000",
                "-filter_complex",
                filter_complex,
                "-map",
                "[out]",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-c:a",
                "pcm_s16le",
                str(wav_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(wav_path),
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(mp3_path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    dur = get_duration(wav_path)
    return wav_path, mp3_path, dur


async def main() -> None:
    timeline = []
    total_spoken = 0.0
    total_with_pad = 0.0

    for cue in CUES:
        raw_mp3 = await synthesize_cue(cue)
        wav_path, mp3_path, dur = export_cue_audio(
            raw_mp3, cue["id"], cue["hepaAmbience"]
        )
        total_spoken += dur
        total_with_pad += dur + cue["padAfterSec"]

        timeline.append(
            {
                "id": cue["id"],
                "role": cue["role"],
                "voice": cue["voice"],
                "rate": cue["rate"],
                "chapter": cue["chapter"],
                "subtitle": cue["subtitle"],
                "text": cue["text"],
                "mp3Path": str(mp3_path),
                "wavPath": str(wav_path),
                "durationSec": round(dur, 3),
                "padAfterSec": cue["padAfterSec"],
            }
        )
        print(
            f"[OK] {cue['id']} | {cue['role']:8s} | {cue['voice']:21s} | {dur:5.2f}s (+{cue['padAfterSec']}s)"
        )

    out_json = BASE_DIR / "timeline.json"
    out_json.write_text(
        json.dumps(
            {
                "engine": "edge-tts-indian-neural",
                "totalSpokenSec": round(total_spoken, 3),
                "totalEstimatedSec": round(total_with_pad, 3),
                "cues": timeline,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(
        f"\n[DONE] Total spoken: {total_spoken:.2f}s | With padding: {total_with_pad:.2f}s"
    )
    print(f"       Timeline written to {out_json}")


if __name__ == "__main__":
    asyncio.run(main())
