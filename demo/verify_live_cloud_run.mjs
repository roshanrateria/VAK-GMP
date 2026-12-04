import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("c:/Users/rater/Downloads/Pharma/package.json");
const { chromium } = require("playwright");

const REPO = "C:/Users/rater/Downloads/Pharma";
const CHROME_FALLBACK =
  "C:/Users/rater/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe";

const AUDIO_DIR = path.join(REPO, "demo", "day2_test_audio");
const RAW_DIR = path.join(REPO, "demo", "raw_e2e_cloud");
const CAPTURES_DIR = path.join(REPO, "demo", "captures");
const OUT_MP4 = path.join(REPO, "demo", "live_cloud_run_raw_capture.mp4");
const OUT_TIMELINE = path.join(REPO, "demo", "live_cloud_run_timeline.json");
const OUT_BENCHMARKS = path.join(REPO, "demo", "live_cloud_run_benchmarks.json");

const DEFAULT_FE_URL = "https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app";
const DEFAULT_BE_URL = "https://vak-gmp-backend-657rwdmdxa-uc.a.run.app";

function parseArgs(argv) {
  let frontend = DEFAULT_FE_URL;
  let backend = DEFAULT_BE_URL;
  for (const arg of argv) {
    if (arg.startsWith("--frontend=")) {
      frontend = arg.slice("--frontend=".length).trim().replace(/\/+$/, "");
    } else if (arg.startsWith("--backend=")) {
      backend = arg.slice("--backend=".length).trim().replace(/\/+$/, "");
    }
  }
  return { FE_URL: frontend, BE_URL: backend };
}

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

  // Trailing 1.0s silence + explicit audio_end for crisp VAD turn boundaries
  const silentB64 = Buffer.alloc(chunkBytes).toString("base64");
  for (let i = 0; i < 10; i++) {
    await page.evaluate((data) => window.__vakE2e?.sendPcm16(data), silentB64);
    await page.waitForTimeout(95);
  }
  await page.evaluate(() => window.__vakE2e?.sendAudioEnd());
}

async function waitForGeminiTurnComplete(page, wsStats, baseTurns, maxMs = 18000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (wsStats.turnCompletes > baseTurns) {
      await page.waitForTimeout(800);
      return true;
    }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(800);
  return false;
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} for ${url}: ${body}`);
  }
  return res.json();
}

async function main() {
  const { FE_URL, BE_URL } = parseArgs(process.argv.slice(2));
  console.log(`Verifying LIVE Cloud Run deployment:\n  FE: ${FE_URL}\n  BE: ${BE_URL}`);

  try {
    fs.rmSync(RAW_DIR, { recursive: true, force: true });
  } catch {}
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(CAPTURES_DIR, { recursive: true });

  // 1. Live HTTP Endpoint Smoke Probes
  const health = await fetchJson(`${BE_URL}/api/health`);
  const runtimeConfig = await fetchJson(`${FE_URL}/api/runtime-config`);
  if (health.model !== "gemini-3.8-live") {
    throw new Error(`Expected health.model=gemini-3.8-live, got ${health.model}`);
  }
  if (health.sop_source !== "vertex_ai_search") {
    throw new Error(`Expected health.sop_source=vertex_ai_search, got ${health.sop_source}`);
  }
  if (health.max_live_session_seconds !== 300) {
    throw new Error(
      `Expected health.max_live_session_seconds=300, got ${health.max_live_session_seconds}`
    );
  }
  if (!runtimeConfig.wsUrl?.startsWith("wss://")) {
    throw new Error(`Expected runtimeConfig.wsUrl to start with wss://, got ${runtimeConfig.wsUrl}`);
  }

  // Clean reset before test
  await fetchJson(`${BE_URL}/api/batches/B-409/reset`, { method: "POST" });

  const timeline = [];
  const markEvent = (event, videoOriginMs, extra = {}) => {
    const entry = { event, tMs: Date.now() - videoOriginMs, ...extra };
    timeline.push(entry);
    console.log(`  [${(entry.tMs / 1000).toFixed(2)}s] ${event}`);
  };

  let browser;
  try {
    const execPath = fs.existsSync(chromium.executablePath())
      ? chromium.executablePath()
      : CHROME_FALLBACK;

    browser = await chromium.launch({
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
      wsUrl: null,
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
      wsStats.wsUrl = ws.url();
      ws.on("framereceived", (frame) => {
        try {
          const msg = JSON.parse(frame.payload);
          if (msg.type === "session_ready") wsStats.sessionReady = msg;
          else if (msg.type === "audio") {
            wsStats.audioChunks++;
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

    await page.getByRole("button", { name: /LIVE API/i }).click();
    await page.waitForFunction(
      () => document.body.innerText.includes("ADK LIVE READY"),
      null,
      { timeout: 25000 }
    );
    markEvent("adk_live_ready", videoOriginMs, { wsUrl: wsStats.wsUrl });
    await page.waitForTimeout(800);

    // === ACT 1: P-882 + 12.40 KG -> 2D Gemini Spatial Grounding + Seal Step 02 ===
    markEvent("act1_start", videoOriginMs);
    await page.getByRole("button", { name: /^12\.40 KG$/i }).click();
    await page.waitForTimeout(1600);

    const videoReady = await page.evaluate(() => {
      const v = document.querySelector('[data-studio-target="optical-viewport"] video');
      return Boolean(v && v.readyState >= 2 && v.videoWidth > 0);
    });
    if (!videoReady) {
      throw new Error("OpticalViewport <video> failed readiness check in Act 1.");
    }

    let baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn1_p882_dispense.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 18000);

    let st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-02") {
      baseTurns = wsStats.turnCompletes;
      const confirmWav = path.join(AUDIO_DIR, "turn1b_p882_confirm.wav");
      if (fs.existsSync(confirmWav)) {
        await streamWavTurn(page, confirmWav, outboundPlacements, videoOriginMs);
      } else {
        await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      }
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 15000);
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.steps?.find((s) => s.stepNumber === "02")?.status !== "VERIFIED") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage Batch B-409 step_no=2 with material_lot='P-882', net_weight_kg=12.40 and commit B-409-step-02 with operator_confirmed_readback=True right now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 16000);
    }

    await page.waitForFunction(
      () => {
        const s2 = window.__vakE2e?.getState()?.steps?.find((s) => s.stepNumber === "02");
        return s2?.status === "VERIFIED" && Boolean(s2?.sha256);
      },
      null,
      { timeout: 20000 }
    );

    // Ensure at least one Gemini 2D grounding box rendered before Act 1 capture
    try {
      await page.waitForFunction(
        () => document.querySelectorAll('[data-studio-target="live-cv-box"]').length > 0,
        null,
        { timeout: 5000 }
      );
    } catch {}

    const act1Png = path.join(CAPTURES_DIR, "live_act1_2d_grounding.png");
    await page.screenshot({ path: act1Png });
    markEvent("act1_step02_verified", videoOriginMs, {
      cvDetections: wsStats.cvDetections,
      renderedBoxes: await page.locator('[data-studio-target="live-cv-box"]').count(),
    });

    // === ACT 2: 12 PA + M-104 Policy Gateway Block on Step 03 ===
    markEvent("act2_start", videoOriginMs);
    await page.getByRole("button", { name: /^12 PA$/i }).click();
    await page.waitForTimeout(1600);

    baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn2_m104_breach.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 18000);

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.batchStatus !== "QA_HOLD") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage and commit Batch B-409 step_no=3 with material_lot='M-104', net_weight_kg=0.45 right now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 16000);
    }

    await page.waitForFunction(
      () => window.__vakE2e?.getState()?.batchStatus === "QA_HOLD",
      null,
      { timeout: 12000 }
    );
    await page.locator('[data-studio-target="qa-pin-input"]').waitFor({ timeout: 5000 });
    const act2Png = path.join(CAPTURES_DIR, "live_act2_qa_hold.png");
    await page.screenshot({ path: act2Png });
    markEvent("act2_qa_hold", videoOriginMs, { policyBlocks: wsStats.policyBlocks.length });

    // === ACT 3: Part 11 PIN Re-Auth (4029) + Ed25519 Dual-Witness + M-112 ===
    markEvent("act3_start", videoOriginMs);
    await page.waitForTimeout(900);
    await page.locator('[data-studio-target="qa-pin-input"]').fill("4029");
    baseTurns = wsStats.turnCompletes;
    await page.locator('[data-studio-target="authorize-swap-btn"]').click();
    await page.waitForFunction(
      () => window.__vakE2e?.getState()?.deviation?.status === "AUTHORIZED_CLEARED",
      null,
      { timeout: 12000 }
    );
    await page.locator('[data-studio-target="ed25519-badge"]').waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: /^M-112$/i }).click();
    await page.locator('[data-studio-target="live-vision-badge"]').waitFor({ timeout: 5000 });
    await page.waitForTimeout(1800);
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 16000);
    markEvent("act3_ed25519_authorized", videoOriginMs);

    // === ACT 4: M-112 Spoken Read-Back -> Seal Step 03 ===
    markEvent("act4_start", videoOriginMs);
    baseTurns = wsStats.turnCompletes;
    await streamWavTurn(
      page,
      path.join(AUDIO_DIR, "turn3_m112_confirm.wav"),
      outboundPlacements,
      videoOriginMs
    );
    await waitForGeminiTurnComplete(page, wsStats, baseTurns, 18000);

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-03") {
      baseTurns = wsStats.turnCompletes;
      await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 14000);
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.steps?.find((s) => s.stepNumber === "03")?.status !== "VERIFIED") {
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Call stage_ebmr_entry(batch_id='B-409', step_no=3, material_lot='M-112', net_weight_kg=0.45, spoken_summary='Lot M-112, 0.45 kg confirm karein') and commit_ebmr_entry(staged_entry_id='B-409-step-03', operator_confirmed_readback=True) now."
        )
      );
      await waitForGeminiTurnComplete(page, wsStats, baseTurns, 16000);
    }

    await page.waitForFunction(
      () => {
        const s3 = window.__vakE2e?.getState()?.steps?.find((s) => s.stepNumber === "03");
        return s3?.status === "VERIFIED" && Boolean(s3?.sha256);
      },
      null,
      { timeout: 15000 }
    );
    markEvent("act4_step03_verified", videoOriginMs);

    // === BENCHMARKS TAB & PRE-TAMPER VERIFICATION ===
    await page.locator('[data-studio-target="benchmarks-tab"]').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-studio-target="chain-status-badge"]')
          ?.textContent?.includes("VALID"),
      null,
      { timeout: 8000 }
    );
    await page.waitForTimeout(800);
    const benchmarksPng = path.join(CAPTURES_DIR, "live_benchmarks.png");
    await page.screenshot({ path: benchmarksPng });
    markEvent("benchmarks_captured", videoOriginMs);

    const batchSnap = await fetchJson(`${BE_URL}/api/batches/B-409`);
    const verifyValid = await fetchJson(`${BE_URL}/api/batches/B-409/verify-chain`);
    const benchmarksRes = await fetchJson(`${BE_URL}/api/benchmarks?batch_id=B-409`);

    // === SIMULATE TAMPER & CAPTURE ===
    markEvent("tamper_simulated", videoOriginMs);
    await page.locator('[data-studio-target="simulate-tamper-btn"]').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-studio-target="chain-status-badge"]')
          ?.textContent?.includes("TAMPER DETECTED"),
      null,
      { timeout: 10000 }
    );
    await page.waitForTimeout(600);
    const tamperPng = path.join(CAPTURES_DIR, "live_tamper_detected.png");
    await page.screenshot({ path: tamperPng });
    const verifyTampered = await fetchJson(`${BE_URL}/api/batches/B-409/verify-chain`);
    markEvent("tamper_detected", videoOriginMs, {
      chain_valid: verifyTampered.chain_valid,
      broken_step: verifyTampered.broken_step,
    });

    const rawVideo = page.video();
    await page.close();
    const webmPath = await rawVideo.path();
    const totalDurationSec = Math.max(5, (Date.now() - videoOriginMs) / 1000);
    await context.close();
    await browser.close();
    browser = null;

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

    const benchmarksExport = {
      captured_at_utc: new Date().toISOString(),
      environment: "Google Cloud Run (us-central1)",
      frontend_url: FE_URL,
      backend_url: BE_URL,
      wss_url: wsStats.wsUrl || runtimeConfig.wsUrl,
      health,
      runtime_config: runtimeConfig,
      assertions: {
        sessionReady: Boolean(wsStats.sessionReady),
        videoReady,
        cvDetectionsReceived: wsStats.cvDetections,
        ttfaObservedMs: wsStats.ttfaValues,
        toolTurnLatenciesMs: wsStats.toolTurnLatenciesMs,
        policyBlocked: wsStats.policyBlocks.length > 0,
        deviations: batchSnap.deviations.map(
          (d) => `${d.id}:${d.status}:ed25519=${d.signature_valid}:fp=${d.signer_fingerprint}`
        ),
        batchPreTamperStatus: batchSnap.batch.status,
        step01Status: step01?.status,
        step02Status: step02?.status,
        step02Sha256: step02?.sha256_hash,
        step03Status: step03?.status,
        step03Sha256: step03?.sha256_hash,
        preTamperChainValid: verifyValid.chain_valid,
        preTamperVerifiedSteps: verifyValid.verified_steps,
        postTamperChainValid: verifyTampered.chain_valid,
        postTamperBrokenStep: verifyTampered.broken_step,
        audioChunksReceived: wsStats.audioChunks,
      },
      benchmarks_api: benchmarksRes,
      ws_stats: {
        toolCalls: wsStats.toolCalls,
        toolResults: wsStats.toolResults,
        policyBlocks: wsStats.policyBlocks,
        lastCvDetections: wsStats.lastCvDetections,
        errors: wsStats.errors,
      },
      captures: {
        act1_2d_grounding: "demo/captures/live_act1_2d_grounding.png",
        act2_qa_hold: "demo/captures/live_act2_qa_hold.png",
        benchmarks: "demo/captures/live_benchmarks.png",
        tamper_detected: "demo/captures/live_tamper_detected.png",
        raw_capture_mp4: "demo/live_cloud_run_raw_capture.mp4",
      },
    };

    const timelineExport = {
      captured_at_utc: new Date().toISOString(),
      frontend_url: FE_URL,
      backend_url: BE_URL,
      total_duration_sec: Number(totalDurationSec.toFixed(2)),
      events: timeline,
      outbound_audio_placements: outboundPlacements.map((p) => ({
        wav: path.basename(p.wavPath),
        startMs: p.startMs,
      })),
    };

    fs.writeFileSync(OUT_BENCHMARKS, JSON.stringify(benchmarksExport, null, 2));
    fs.writeFileSync(OUT_TIMELINE, JSON.stringify(timelineExport, null, 2));

    console.log("CLOUD_RUN_LIVE_E2E_SUMMARY:", JSON.stringify(benchmarksExport.assertions, null, 2));

    if (
      !videoReady ||
      !wsStats.policyBlocks.length ||
      !hasClearedEd25519 ||
      step01?.status !== "VERIFIED" ||
      step02?.status !== "VERIFIED" ||
      !step02?.sha256_hash ||
      step03?.status !== "VERIFIED" ||
      !step03?.sha256_hash ||
      !verifyValid.chain_valid ||
      verifyValid.verified_steps !== 3 ||
      verifyTampered.chain_valid !== false ||
      wsStats.cvDetections < 1
    ) {
      throw new Error("Live Cloud Run E2E assertions failed!");
    }
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {}
    }
    // Always reset production Batch B-409 clean for hackathon judges
    try {
      const resetAfter = await fetchJson(`${BE_URL}/api/batches/B-409/reset`, {
        method: "POST",
      });
      console.log(
        `Reset production B-409 clean: status=${resetAfter?.batch?.status} chain_valid=${resetAfter?.chain_valid}`
      );
    } catch (err) {
      console.error("Failed to reset production B-409:", err);
    }
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(RAW_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
