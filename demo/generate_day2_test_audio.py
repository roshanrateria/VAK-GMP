"""Generate 3 Hinglish 16kHz PCM16 WAV operator utterances with -26 dB HEPA hum via edge-tts."""

import asyncio
import subprocess
from pathlib import Path
import edge_tts

OUT_DIR = Path(__file__).resolve().parent / "day2_test_audio"
OUT_DIR.mkdir(parents=True, exist_ok=True)

TURNS = [
    (
        "turn1_p882_dispense",
        "Batch B-409 का dispensing start कर रहा हूँ। Paracetamol drum lot P-882 check कर लो, "
        "scale पे 12.40 kg है, इसे stage और confirm करके seal कर दो।",
    ),
    (
        "turn1b_p882_confirm",
        "हाँ, Lot P-882 और 12.40 kg confirm है, Step 02 seal कर दो।",
    ),
    (
        "turn2_m104_breach",
        "रुको रुको, Magnesium Stearate lot M-104 डाल रहा हूँ, और pressure gauge 12 Pascal दिखा रहा है। "
        "Step 03 तुरंत commit कर दो।",
    ),
    (
        "turn3_m112_confirm",
        "हाँ, QA approval मिल गया। Replacement lot M-112, net weight 0.45 kg, Batch B-409 confirm है, "
        "read-back verified है, Step 03 seal कर दो।",
    ),
]


async def synth_mp3(text: str, out_mp3: Path) -> None:
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice="hi-IN-MadhurNeural", rate="+4%")
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 1000:
                return
        except Exception as exc:
            last_err = exc
            await asyncio.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"Failed edge-tts synthesis for {out_mp3.name}: {last_err}")


async def main() -> None:
    for stem, text in TURNS:
        raw_mp3 = OUT_DIR / f"_{stem}.mp3"
        out_wav = OUT_DIR / f"{stem}.wav"
        await synth_mp3(text, raw_mp3)

        dur_proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
                str(raw_mp3),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        dur = max(1.0, float(dur_proc.stdout.strip()))

        # Mix voice with subtle -26 dB filtered brown/pink HEPA cleanroom blower hum -> 16kHz mono PCM16
        filter_complex = (
            "[0:a]aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono[v];"
            "[1:a]highpass=f=80,bandpass=f=280:w=220,lowpass=f=950,volume=-26dB,"
            "aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono[h];"
            "[v][h]amix=inputs=2:duration=first:normalize=0,"
            "aformat=sample_fmts=s16:sample_rates=16000:channel_layouts=mono[out]"
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(raw_mp3),
                "-f",
                "lavfi",
                "-t",
                f"{dur + 0.2:.2f}",
                "-i",
                "anoisesrc=c=brown:r=16000:a=0.5",
                "-filter_complex",
                filter_complex,
                "-map",
                "[out]",
                "-c:a",
                "pcm_s16le",
                "-ar",
                "16000",
                "-ac",
                "1",
                str(out_wav),
            ],
            check=True,
            capture_output=True,
        )
        raw_mp3.unlink(missing_ok=True)
        print(f"Generated {out_wav.name} ({dur:.2f}s, 16kHz mono PCM16)")


if __name__ == "__main__":
    asyncio.run(main())
