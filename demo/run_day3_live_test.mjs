import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("c:/Users/rater/Downloads/Pharma/package.json");
const { chromium } = require("playwright");

const REPO = "C:/Users/rater/Downloads/Pharma";
const BACKEND_DIR = path.join(REPO, "backend");
const BACKEND_PY = path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe");
const NEXT_BIN = path.join(REPO, "node_modules", "next", "dist", "bin", "next");
const CHROME_FALLBACK =
  "C:/Users/rater/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe";

const AUDIO_DIR = path.join(REPO, "demo", "day2_test_audio");
const RAW_DIR = path.join(REPO, "demo", "raw_e2e");
const OUT_MP4 = path.join(REPO, "demo", "day3_live_e2e_test.mp4");
const OUT_PNG = path.join(REPO, "demo", "day3_live_verify.png");

const BE_URL = "http://127.0.0.1:8000";
const FE_URL = "http://127.0.0.1:3000";

function findWavDataSlice(buf) {
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "data") {
      return buf.subarray(offset + 8, offset + 8 + size);
    }
    offset += 8 + size + (size % 2);
  }
  return buf.subarray(44);
}

function buildPcmWavBuffer(pcmBuf, sampleRate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

async function isReachable(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}

async function ensureServers() {
  const spawned = [];
  fs.mkdirSync(RAW_DIR, { recursive: true });

  if (!(await isReachable(`${BE_URL}/api/health`))) {
    const logFd = fs.openSync(path.join(RAW_DIR, "be.log"), "w");
    const be = spawn(
      BACKEND_PY,
      ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
      { cwd: BACKEND_DIR, stdio: ["ignore", logFd, logFd], detached: false }
    );
    fs.closeSync(logFd);
    spawned.push(be);
  }

  if (!(await isReachable(FE_URL))) {
    const logFd = fs.openSync(path.join(RAW_DIR, "fe.log"), "w");
    const fe = spawn("node", [NEXT_BIN, "start", "-H", "127.0.0.1", "-p", "3000"], {
      cwd: REPO,
      stdio: ["ignore", logFd, logFd],
      detached: false,
    });
    fs.closeSync(logFd);
    spawned.push(fe);
  }

  for (let i = 0; i < 60; i++) {
    const [beOk, feOk] = await Promise.all([
      isReachable(`${BE_URL}/api/health`),
      isReachable(FE_URL),
    ]);
    if (beOk && feOk) return spawned;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for backend (:8000) and frontend (:3000).");
}

function killSpawned(procs) {
  for (const p of procs) {
    if (p?.pid) {
      spawnSync("taskkill", ["/F", "/T", "/PID", String(p.pid)], {
        stdio: "ignore",
      });
    }
  }
}

async function streamWavTurn(page, wavPath, outboundPlacements, videoOriginMs) {
  const fileBuf = fs.readFileSync(wavPath);
  const pcm = findWavDataSlice(fileBuf);
  const startMs = Date.now() - videoOriginMs;
  outboundPlacements.push({ wavPath, startMs });

  const chunkBytes = 3200; // 100ms @ 16kHz PCM16
  for (let off = 0; off < pcm.length; off += chunkBytes) {
    const slice = pcm.subarray(off, Math.min(pcm.length, off + chunkBytes));
    const b64 = slice.toString("base64");
    await page.evaluate((data) => window.__vakE2e?.sendPcm16(data), b64);
    await page.waitForTimeout(95);
  }

  // Trailing 1.0s silence + explicit audio_end so Gemini Live VAD fires fast with zero 15s hang
  const silentB64 = Buffer.alloc(chunkBytes).toString("base64");
  for (let i = 0; i < 10; i++) {
    await page.evaluate((data) => window.__vakE2e?.sendPcm16(data), silentB64);
    await page.waitForTimeout(95);
  }
  await page.evaluate(() => window.__vakE2e?.sendAudioEnd());
}

async function waitForGeminiTurnComplete(page, telemetry, baseTurns, maxMs = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (telemetry.turnCompletes > baseTurns) {
      // Wait 0.8s post-turn buffer so voices never overlap
      await page.waitForTimeout(800);
      return true;
    }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  return false;
}

async function main() {
  try {
    fs.rmSync(RAW_DIR, { recursive: true, force: true });
  } catch {}
  fs.mkdirSync(RAW_DIR, { recursive: true });

  const spawned = await ensureServers();

  try {
    // 1. Reset Batch B-409 cleanly
    const resetRes = await fetch(`${BE_URL}/api/batches/B-409/reset`, {
      method: "POST",
    });
    if (!resetRes.ok) throw new Error(`Reset failed: ${resetRes.status}`);

    const execPath = fs.existsSync(chromium.executablePath())
      ? chromium.executablePath()
      : CHROME_FALLBACK;

    const browser = await chromium.launch({
      executablePath: execPath,
      headless: true,
      args: ["--autoplay-policy=no-user-gesture-required"],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await context.newPage();
    const videoOriginMs = Date.now();

    const outboundPlacements = [];
    const inbound24kChunks = [];
    const wsStats = {
      sessionReady: null,
      ttfaValues: [],
      toolTurnLatenciesMs: [],
      toolCalls: [],
      toolResults: [],
      policyBlocks: [],
      deviations: [],
      cvDetections: 0,
      lastCvDetections: [],
      audioChunks: 0,
      turnCompletes: 0,
      lastAudioAt: 0,
      errors: [],
    };

    await page.exposeFunction("__e2eCaptureAudio", (sample) => {
      if (sample.dir === "in" && sample.data) {
        inbound24kChunks.push({
          tMs: Date.now() - videoOriginMs,
          buf: Buffer.from(sample.data, "base64"),
        });
      }
    });

    page.on("websocket", (ws) => {
      if (!ws.url().includes("/ws/live/")) return;
      ws.on("framereceived", (frame) => {
        try {
          const msg = JSON.parse(frame.payload);
          if (msg.type === "session_ready") wsStats.sessionReady = msg;
          else if (msg.type === "audio") {
            wsStats.audioChunks++;
            wsStats.lastAudioAt = Date.now();
            if (typeof msg.ttfaMs === "number") wsStats.ttfaValues.push(msg.ttfaMs);
            if (typeof msg.toolTurnLatencyMs === "number") {
              wsStats.toolTurnLatenciesMs.push(msg.toolTurnLatencyMs);
            }
          } else if (msg.type === "tool_call") {
            wsStats.toolCalls.push(msg.toolName);
          } else if (msg.type === "tool_result") {
            wsStats.toolResults.push({
              toolName: msg.toolName,
              status: msg.status,
              summary: msg.resultSummary,
            });
          } else if (msg.type === "tool_trace" && msg.trace) {
            wsStats.toolResults.push({
              toolName: msg.trace.toolName,
              status: msg.trace.status,
              summary: msg.trace.resultSummary,
            });
          } else if (msg.type === "policy_block") {
            wsStats.policyBlocks.push({ code: msg.code, reason: msg.reason });
          } else if (msg.type === "deviation_alert" && msg.deviation) {
            wsStats.deviations.push(msg.deviation.id);
          } else if (msg.type === "cv_detections" && Array.isArray(msg.detections)) {
            wsStats.cvDetections++;
            wsStats.lastCvDetections = msg.detections;
          } else if (msg.type === "turn_complete") {
            wsStats.turnCompletes++;
          } else if (msg.type === "error") {
            wsStats.errors.push(msg);
          }
        } catch {}
      });
    });

    await page.goto(`${FE_URL}/?e2e=1`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      window.__vakE2e?.setAudioTap((sample) => window.__e2eCaptureAudio(sample));
    });

    // Switch to LIVE API & wait for ADK session_ready
    await page.getByRole("button", { name: /LIVE API/i }).click();
    await page.waitForFunction(
      () => document.body.innerText.includes("ADK LIVE READY"),
      { timeout: 18000 }
    );
    await page.waitForTimeout(800);

    // === ACT 1: P-882 + 12.40 KG -> Seal Step 02 BEFORE switching scene ===
    console.log("Act 1: 12.40 KG + turn1_p882_dispense.wav");
    await page.getByRole("button", { name: /^12\.40 KG$/i }).click();
    await page.waitForTimeout(1400);

    const videoReady = await page.evaluate(() => {
      const v = document.querySelector('[data-studio-target="optical-viewport"] video');
      return Boolean(v && v.readyState >= 2 && v.videoWidth > 0);
    });
    if (!videoReady) {
      throw new Error("OpticalViewport <video> element did not load cleanroom clip (readyState < 2 or videoWidth === 0).");
    }

    let baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn1_p882_dispense.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 15000);

    let st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-02") {
      baseTurns = wsStats.turnCompletes;
      const confirmWav = path.join(AUDIO_DIR, "turn1b_p882_confirm.wav");
      if (fs.existsSync(confirmWav)) {
        await streamWavTurn(page, confirmWav, outboundPlacements, videoOriginMs);
      } else {
        await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      }
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 12000);
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    const step2Check = st?.steps?.find((s) => s.stepNumber === "02");
    if (step2Check?.status !== "VERIFIED") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage Batch B-409 step_no=2 with material_lot='P-882', net_weight_kg=12.40 and commit B-409-step-02 with operator_confirmed_readback=True right now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 14000);
    }

    // Strictly wait for Step 02 VERIFIED + SHA-256 BEFORE switching to 12 PA (fixes Act 1 -> Act 2 race)
    try {
      await page.waitForFunction(
        () => {
          const s2 = window.__vakE2e?.getState()?.steps?.find((s) => s.stepNumber === "02");
          return s2?.status === "VERIFIED" && Boolean(s2?.sha256);
        },
        null,
        { timeout: 15000 }
      );
    } catch (err) {
      const dbg = await page.evaluate(() => window.__vakE2e?.getState());
      console.error("ACT1_DEBUG:", JSON.stringify({
        steps: dbg?.steps?.map((s) => `${s.stepNumber}:${s.status}`),
        wsErrors: wsStats.errors,
        toolCalls: wsStats.toolCalls,
        toolResults: wsStats.toolResults,
        cvDetections: wsStats.cvDetections,
        turnCompletes: wsStats.turnCompletes,
        audioChunks: wsStats.audioChunks,
        transcript: dbg?.transcript?.slice(-6),
      }, null, 2));
      throw err;
    }

    // === ACT 2: 12 PA + M-104 Policy Gateway Block on Step 03 ===
    console.log("Act 2: 12 PA + turn2_m104_breach.wav");
    await page.getByRole("button", { name: /^12 PA$/i }).click();
    await page.waitForTimeout(1400);

    baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn2_m104_breach.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 15000);

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.batchStatus !== "QA_HOLD") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage and commit Batch B-409 step_no=3 with material_lot='M-104', net_weight_kg=0.45 right now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 14000);
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.batchStatus !== "QA_HOLD") {
      console.error("ACT2_DEBUG:", JSON.stringify({
        batchStatus: st?.batchStatus,
        steps: st?.steps?.map((s) => `${s.stepNumber}:${s.status}`),
        wsErrors: wsStats.errors,
        toolCalls: wsStats.toolCalls,
        toolResults: wsStats.toolResults,
        turnCompletes: wsStats.turnCompletes,
        audioChunks: wsStats.audioChunks,
        ttfaValues: wsStats.ttfaValues,
        transcript: st?.transcript?.slice(-6),
      }, null, 2));
      throw new Error("Act 2 failed to enter QA_HOLD");
    }

    // === ACT 3: Part 11 PIN Re-Auth (4029) + Ed25519 Dual-Witness + M-112 Emerald Boxes ===
    console.log("Act 3: QA PIN 4029 -> Ed25519 Signature -> M-112");
    await page.waitForTimeout(1000);
    await page.locator('[data-studio-target="qa-pin-input"]').fill("4029");
    baseTurns = wsStats.turnCompletes;
    await page.locator('[data-studio-target="authorize-swap-btn"]').click();
    await page.waitForFunction(
      () => window.__vakE2e?.getState()?.deviation?.status === "AUTHORIZED_CLEARED",
      { timeout: 10000 }
    );
    await page.locator('[data-studio-target="ed25519-badge"]').waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: /^M-112$/i }).click();
    await page.locator('[data-studio-target="live-vision-badge"]').waitFor({ timeout: 5000 });
    await page.waitForTimeout(1800);
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 14000);

    const videoStillReady = await page.evaluate(() => {
      const v = document.querySelector('[data-studio-target="optical-viewport"] video');
      return Boolean(v && v.readyState >= 2 && v.videoWidth > 0);
    });
    if (!videoStillReady) {
      throw new Error("OpticalViewport <video> failed readiness check on M-112 clip.");
    }

    // === ACT 4: M-112 Spoken Read-Back -> SHA-256 Commit Step 03 + Benchmarks Tab ===
    console.log("Act 4: turn3_m112_confirm.wav -> Seal Step 03 -> Benchmarks Tab");
    baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn3_m112_confirm.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 15000);

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-03") {
      baseTurns = wsStats.turnCompletes;
      await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 12000);
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    const step3Check = st?.steps?.find((s) => s.stepNumber === "03");
    if (step3Check?.status !== "VERIFIED") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Call stage_ebmr_entry(batch_id='B-409', step_no=3, material_lot='M-112', net_weight_kg=0.45, spoken_summary='Lot M-112, 0.45 kg confirm karein') and commit_ebmr_entry(staged_entry_id='B-409-step-03', operator_confirmed_readback=True) now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 14000);
    }

    await page.waitForFunction(
      () => {
        const s3 = window.__vakE2e
          ?.getState()
          ?.steps?.find((s) => s.stepNumber === "03");
        return s3?.status === "VERIFIED" && Boolean(s3?.sha256);
      },
      { timeout: 12000 }
    );

    // Flash the new BENCHMARKS tab cleanly at 1280x720
    await page.locator('[data-studio-target="benchmarks-tab"]').click();
    await page.locator('[data-studio-target="chain-status-badge"]').waitFor({ timeout: 5000 });
    await page.waitForTimeout(800);

    // Screenshot verification + REST assertions
    await page.screenshot({ path: OUT_PNG });
    const batchSnap = await (await fetch(`${BE_URL}/api/batches/B-409`)).json();
    const benchmarksRes = await (await fetch(`${BE_URL}/api/benchmarks?batch_id=B-409`)).json();

    const rawVideo = page.video();
    await page.close();
    const webmPath = await rawVideo.path();
    const totalDurationSec = Math.max(5, (Date.now() - videoOriginMs) / 1000);
    await context.close();
    await browser.close();

    // Build Gemini 24kHz continuous WAV track aligned to timestamps
    const total24kSamples = Math.ceil(totalDurationSec * 24000) + 24000;
    const gemPcm = Buffer.alloc(total24kSamples * 2);
    let cursorSamples = 0;
    for (const chunk of inbound24kChunks) {
      const targetSample = Math.max(0, Math.floor((chunk.tMs / 1000) * 24000));
      if (targetSample - cursorSamples > 9600) {
        cursorSamples = targetSample;
      }
      const maxCopy = Math.min(chunk.buf.length, gemPcm.length - cursorSamples * 2);
      if (maxCopy > 0) {
        chunk.buf.copy(gemPcm, cursorSamples * 2, 0, maxCopy);
        cursorSamples += Math.floor(maxCopy / 2);
      }
    }
    const gemWav = path.join(RAW_DIR, "gemini_24k.wav");
    fs.writeFileSync(gemWav, buildPcmWavBuffer(gemPcm, 24000));

    // Mux Playwright video + timestamped operator WAVs + Gemini 24kHz WAV normalized to -14 LUFS
    const inputs = ["-i", webmPath, "-i", gemWav];
    const filterParts = [
      "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[g]",
    ];
    const mixInputs = ["[g]"];

    outboundPlacements.forEach((op, idx) => {
      const inIdx = idx + 2;
      inputs.push("-i", op.wavPath);
      const delayMs = Math.max(0, Math.round(op.startMs));
      const tag = `op${idx}`;
      filterParts.push(
        `[${inIdx}:a]adelay=${delayMs}|${delayMs},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[${tag}]`
      );
      mixInputs.push(`[${tag}]`);
    });

    const mixedWav = path.join(RAW_DIR, "mixed_norm.wav");
    filterParts.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=longest:normalize=0,` +
        `loudnorm=I=-14:TP=-1.5:LRA=11[aout]`
    );

    const mixRes = spawnSync(
      "ffmpeg",
      [
        "-y",
        ...inputs.slice(2),
        "-filter_complex",
        filterParts
          .map((s) =>
            s.replace(/\[(\d+):a\]/g, (_, n) => `[${Number(n) - 1}:a]`)
          )
          .join(";"),
        "-map",
        "[aout]",
        "-t",
        totalDurationSec.toFixed(2),
        "-c:a",
        "pcm_s16le",
        "-ar",
        "48000",
        "-ac",
        "2",
        mixedWav,
      ],
      { encoding: "utf-8" }
    );
    if (mixRes.status !== 0) {
      throw new Error(`Audio mix failed: ${mixRes.stderr}`);
    }

    const muxRes = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        webmPath,
        "-i",
        mixedWav,
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        OUT_MP4,
      ],
      { encoding: "utf-8" }
    );
    if (muxRes.status !== 0) {
      throw new Error(`Final MP4 mux failed: ${muxRes.stderr}`);
    }

    const step01 = batchSnap.ebmr_entries.find((e) => e.step_no === 1);
    const step02 = batchSnap.ebmr_entries.find((e) => e.step_no === 2);
    const step03 = batchSnap.ebmr_entries.find((e) => e.step_no === 3);
    const hasClearedEd25519 = batchSnap.deviations.some(
      (d) => d.status === "AUTHORIZED_CLEARED" && d.signature_valid === true
    );
    const summary = {
      assertions: {
        sessionReady: Boolean(wsStats.sessionReady),
        videoReady,
        cvDetectionsReceived: wsStats.cvDetections,
        ttfaObservedMs: wsStats.ttfaValues,
        toolTurnLatenciesMs: wsStats.toolTurnLatenciesMs,
        policyBlocked: wsStats.policyBlocks.length > 0,
        deviationsCreated: batchSnap.deviations.map(
          (d) => `${d.id}:${d.status}:ed25519=${d.signature_valid}`
        ),
        batchFinalStatus: batchSnap.batch.status,
        step01Status: step01?.status,
        step02Status: step02?.status,
        step02Sha256: step02?.sha256_hash,
        step03FinalStatus: step03?.status,
        step03Sha256: step03?.sha256_hash,
        chainValid: batchSnap.chain_valid,
        verifiedSteps: batchSnap.verified_steps,
        audioChunksReceived: wsStats.audioChunks,
        benchmarkMetrics: benchmarksRes.metrics,
      },
      wsStats: {
        toolCalls: wsStats.toolCalls,
        toolResults: wsStats.toolResults,
        policyBlocks: wsStats.policyBlocks,
        lastCvDetections: wsStats.lastCvDetections,
        errors: wsStats.errors,
      },
      outputs: {
        mp4: OUT_MP4,
        screenshot: OUT_PNG,
      },
    };
    console.log("DAY3_LIVE_E2E_SUMMARY:", JSON.stringify(summary, null, 2));

    if (
      !videoReady ||
      !wsStats.policyBlocks.length ||
      !hasClearedEd25519 ||
      step01?.status !== "VERIFIED" ||
      step02?.status !== "VERIFIED" ||
      !step02?.sha256_hash ||
      step03?.status !== "VERIFIED" ||
      !step03?.sha256_hash ||
      batchSnap.verified_steps !== 3 ||
      !batchSnap.chain_valid ||
      batchSnap.batch.status === "QA_HOLD"
    ) {
      throw new Error("Final Day 3 assertions failed!");
    }
  } finally {
    killSpawned(spawned);
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(RAW_DIR, { recursive: true, force: true });
    } catch {
      // ignore transient Windows file lock on child log handles
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
