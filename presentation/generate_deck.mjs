import fs from "node:fs";
import path from "node:path";
import PptxGenJS from "pptxgenjs";

const ROOT = path.resolve(process.cwd());
const PRES_DIR = path.join(ROOT, "presentation");
const TPL_DIR = path.join(PRES_DIR, "assets", "template");
const ASSETS_DIR = path.join(PRES_DIR, "assets");
const ICONS_DIR = path.join(ASSETS_DIR, "icons");
const BENCHMARKS_PATH = path.join(ROOT, "demo", "live_cloud_run_benchmarks.json");
const OUT_PPTX = path.join(PRES_DIR, "VAK-GMP_Prototype_Submission.pptx");

const metrics = JSON.parse(
  fs.readFileSync(path.join(TPL_DIR, "metrics.json"), "utf-8")
);
const liveBench = JSON.parse(fs.readFileSync(BENCHMARKS_PATH, "utf-8"));
const liveMetrics = liveBench.benchmarks_api?.metrics || {};

const CONFIG = {
  teamName: "VAK-GMP",
  teamLeader: "Roshan Rateria",
  problemStatement: "PS 02: Voice-Driven Agentic Workflow Automation",
  demoVideoUrl: "https://youtu.be/6Z90igdmHUk",
  githubUrl: "https://github.com/roshanrateria/VAK-GMP",
  frontendUrl: liveBench.frontend_url || "https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app",
  backendUrl: liveBench.backend_url || "https://vak-gmp-backend-657rwdmdxa-uc.a.run.app",
};

const shortHost = CONFIG.frontendUrl.replace(/^https?:\/\//, "");
const ttfaP50 = liveMetrics.audio_ttfa_ms?.p50 ?? 849;
const ttfaP95 = Math.round(liveMetrics.audio_ttfa_ms?.p95 ?? 1068);
const ttfaMin = liveMetrics.audio_ttfa_ms?.min ?? 833;
const policyP50 = liveMetrics.policy_intercept_ms?.p50 ?? 40;
const esignP50 = (liveMetrics.dual_witness_signoff_s?.p50 ?? 27).toFixed(2);
const sealP50 = liveMetrics.alcoa_commit_delta_ms?.p50 ?? 10.5;
const erpP50 = liveMetrics.erp_scada_tool_ms?.p50 ?? 10.5;
const cvCount = liveBench.assertions?.cvDetectionsReceived ?? 30;

const PALETTE = {
  bg: "FFFFFF",
  card: "F8FAFC",
  border: "E2E8F0",
  ink: "0F172A",
  body: "1E293B",
  muted: "475569",
  cite: "64748B",
  cobalt: "1E50B5",
  cobaltSoft: "EFF6FF",
  emerald: "0D7A5F",
  emeraldSoft: "ECFDF5",
  vermilion: "B91C1C",
  vermilionSoft: "FEF2F2",
  amber: "B45309",
  amberSoft: "FFFBEB",
  dark: "0D100F",
};

const FONT = "Calibri";
const MONO = "Consolas";

const iconPath = (name) => path.join(ICONS_DIR, `${name}.png`);
const assetPath = (name) => path.join(ASSETS_DIR, name);
const tplPath = (name) => path.join(TPL_DIR, name);

function addCard(slide, pptx, x, y, w, h, opts = {}) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: opts.radius ?? 0.08,
    fill: { color: opts.fill ?? PALETTE.card },
    line: { color: opts.border ?? PALETTE.border, pt: opts.borderPt ?? 0.75 },
  });
}

function addTopAccentCard(slide, pptx, x, y, w, h, accentColor, fill = PALETTE.card) {
  addCard(slide, pptx, x, y, w, h, { fill, border: PALETTE.border });
  slide.addShape(pptx.ShapeType.rect, {
    x: x + 0.06,
    y: y + 0.01,
    w: w - 0.12,
    h: 0.055,
    fill: { color: accentColor },
    line: { color: accentColor, pt: 0 },
  });
}

function addPill(slide, pptx, x, y, w, h, text, opts = {}) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.15,
    fill: { color: opts.fill ?? PALETTE.emeraldSoft },
    line: { color: opts.border ?? opts.color ?? PALETTE.emerald, pt: 0.75 },
  });
  slide.addText(text, {
    x,
    y,
    w,
    h,
    align: "center",
    valign: "middle",
    fontFace: opts.fontFace ?? FONT,
    fontSize: opts.fontSize ?? 9.5,
    bold: true,
    color: opts.color ?? PALETTE.emerald,
    margin: 0,
  });
}

function addChrome(slide, title, subtitle, footnote, slideNum, titleW = 11.4) {
  slide.background = { color: PALETTE.bg };
  slide.addImage({
    path: tplPath("header_bar.png"),
    x: 0,
    y: 0,
    w: 13.333,
    h: metrics.headerHIn,
  });

  slide.addText(title, {
    x: 0.5,
    y: 0.9,
    w: titleW,
    h: 0.4,
    fontFace: FONT,
    fontSize: titleW < 8 ? 20 : 22,
    bold: true,
    color: PALETTE.ink,
    margin: 0,
  });

  slide.addText(subtitle, {
    x: 0.5,
    y: 1.3,
    w: 12.3,
    h: 0.28,
    fontFace: FONT,
    fontSize: 11.5,
    color: PALETTE.muted,
    margin: 0,
  });

  if (footnote) {
    slide.addText(footnote, {
      x: 0.5,
      y: 6.95,
      w: 11.7,
      h: 0.24,
      fontFace: FONT,
      fontSize: 8,
      color: PALETTE.cite,
      margin: 0,
    });
  }

  slide.addText(`${slideNum} / 12`, {
    x: 12.2,
    y: 6.95,
    w: 0.65,
    h: 0.24,
    align: "right",
    fontFace: FONT,
    fontSize: 8.5,
    bold: true,
    color: PALETTE.cite,
    margin: 0,
  });

  slide.addImage({
    path: tplPath("footer_bar.png"),
    x: 0,
    y: metrics.footerYIn,
    w: 13.333,
    h: metrics.footerHIn,
  });
}

function addBullets(slide, x, y, w, h, items, fontSize = 10.5, paraSpaceAfter = 5) {
  const runs = [];
  items.forEach((item, idx) => {
    runs.push({
      text: "• ",
      options: { bold: true, color: PALETTE.cobalt, fontSize },
    });
    runs.push({
      text: `${item.lead}: `,
      options: { bold: true, color: PALETTE.ink, fontSize },
    });
    runs.push({
      text: item.text,
      options: {
        bold: false,
        color: PALETTE.body,
        fontSize,
        breakLine: idx < items.length - 1,
      },
    });
  });

  slide.addText(runs, {
    x,
    y,
    w,
    h,
    fontFace: FONT,
    valign: "top",
    paraSpaceAfter,
    lineSpacingMultiple: 1.12,
    margin: 0,
  });
}

async function buildDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = CONFIG.teamLeader;
  pptx.company = CONFIG.teamName;
  pptx.title = `${CONFIG.teamName} - Round 2 Final Prototype Submission`;

  // =========================================================================
  // SLIDE 1: OFFICIAL COVER
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: PALETTE.bg };
    s.addImage({
      path: tplPath("slide1_hero.png"),
      x: 0,
      y: 0,
      w: 13.333,
      h: metrics.slide1HeroHIn,
    });

    addPill(
      s,
      pptx,
      3.55,
      4.06,
      6.23,
      0.34,
      "DEPLOYED LIVE PROTOTYPE · GOOGLE CLOUD RUN",
      {
        fill: PALETTE.emeraldSoft,
        border: PALETTE.emerald,
        color: PALETTE.emerald,
        fontSize: 10.5,
      }
    );

    addCard(s, pptx, 1.5, 4.48, 10.333, 1.96, {
      fill: PALETTE.card,
      border: PALETTE.border,
      borderPt: 1,
    });

    const rows = [
      { label: "Team Name", value: CONFIG.teamName, bold: true, color: PALETTE.cobalt },
      { label: "Problem Statement", value: CONFIG.problemStatement, bold: true, color: PALETTE.ink },
      { label: "Team Leader Name", value: CONFIG.teamLeader, bold: true, color: PALETTE.ink },
    ];

    rows.forEach((r, idx) => {
      const ry = 4.62 + idx * 0.58;
      if (idx > 0) {
        s.addShape(pptx.ShapeType.line, {
          x: 1.85,
          y: ry - 0.08,
          w: 9.63,
          h: 0,
          line: { color: PALETTE.border, pt: 0.75 },
        });
      }
      s.addText(r.label.toUpperCase(), {
        x: 1.85,
        y: ry,
        w: 2.8,
        h: 0.4,
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: PALETTE.muted,
        valign: "middle",
        margin: 0,
      });
      s.addText(r.value, {
        x: 4.8,
        y: ry,
        w: 6.7,
        h: 0.4,
        fontFace: FONT,
        fontSize: 14.5,
        bold: r.bold,
        color: r.color,
        valign: "middle",
        margin: 0,
      });
    });

    addCard(s, pptx, 0.85, 6.54, 11.633, 0.36, {
      fill: PALETTE.dark,
      border: "252C29",
      radius: 0.08,
    });
    s.addText(
      [
        { text: "Live App: ", options: { color: "94A3B8" } },
        {
          text: shortHost,
          options: {
            hyperlink: { url: CONFIG.frontendUrl, tooltip: "Open VAK-GMP Live on Cloud Run" },
            color: "6EE7B7",
            bold: true,
            underline: { style: "sng" },
          },
        },
        { text: "   ·   GitHub: ", options: { color: "94A3B8" } },
        {
          text: "github.com/roshanrateria/VAK-GMP",
          options: {
            hyperlink: { url: CONFIG.githubUrl, tooltip: "Open VAK-GMP GitHub Repository" },
            color: "93C5FD",
            bold: true,
            underline: { style: "sng" },
          },
        },
        { text: "   ·   100% Built with Gemini", options: { color: "F1F4F2", bold: true } },
      ],
      {
        x: 0.95,
        y: 6.54,
        w: 11.433,
        h: 0.36,
        align: "center",
        valign: "middle",
        fontFace: MONO,
        fontSize: 9.5,
        margin: 0,
      }
    );

    s.addImage({
      path: tplPath("footer_bar.png"),
      x: 0,
      y: metrics.footerYIn,
      w: 13.333,
      h: metrics.footerHIn,
    });
  }

  // =========================================================================
  // SLIDE 2: THE CLEANROOM DOCUMENTATION CRISIS IN INDIAN PHARMA
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "The Cleanroom Documentation Crisis in Indian Pharma",
      "Revised Schedule M enforcement collides with gloved, noisy cleanroom reality across 8,500+ MSME drug plants.",
      "Sources: MoHFW G.S.R. 922(E) & 127(E); CDSCO (2026); Lok Sabha NSQ Data (FY25); USFDA/Leucine Data Integrity Tracker (2022–2026).",
      2
    );

    const kpis = [
      {
        num: "~8,500 MSMEs",
        sub: "of ~10,500 Indian drug plants bound by Revised Schedule M (deadline closed Dec 31, 2025)",
        color: PALETTE.cobalt,
        fill: PALETTE.cobaltSoft,
        icon: "layers-amber",
      },
      {
        num: "Only ~26%",
        sub: "tracked MSMEs filed upgrade plans; ~2,000 hold WHO-GMP; 3,104 NSQ samples (FY25)",
        color: PALETTE.amber,
        fill: PALETTE.amberSoft,
        icon: "file-vermilion",
      },
      {
        num: "25% Escalation",
        sub: "35 of 140 USFDA Data Integrity Form 483s escalated into Warning Letters",
        color: PALETTE.vermilion,
        fill: PALETTE.vermilionSoft,
        icon: "lock-vermilion",
      },
    ];

    kpis.forEach((k, idx) => {
      const kx = 0.5 + idx * 4.18;
      addCard(s, pptx, kx, 1.72, 3.98, 1.78, {
        fill: k.fill,
        border: k.color,
        borderPt: 0.75,
      });
      s.addImage({ path: iconPath(k.icon), x: kx + 3.36, y: 1.88, w: 0.4, h: 0.4 });
      s.addText(k.num, {
        x: kx + 0.2,
        y: 1.88,
        w: 3.1,
        h: 0.52,
        fontFace: FONT,
        fontSize: 28,
        bold: true,
        color: k.color,
        margin: 0,
      });
      s.addText(k.sub, {
        x: kx + 0.2,
        y: 2.48,
        w: 3.58,
        h: 0.85,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        lineSpacingMultiple: 1.15,
        margin: 0,
      });
    });

    addTopAccentCard(s, pptx, 0.5, 3.72, 6.02, 2.98, PALETTE.vermilion);
    s.addText("Cleanroom Operational Friction", {
      x: 0.74,
      y: 3.92,
      w: 5.5,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: PALETTE.vermilion,
      margin: 0,
    });
    addBullets(
      s,
      0.74,
      4.34,
      5.54,
      2.2,
      [
        {
          lead: "Gloved Paralysis",
          text: "Double-gloved operators in 78 dB HEPA noise cannot type on tablets.",
        },
        {
          lead: "Language Mismatch",
          text: "English SOPs clash with Hinglish and regional shop-floor workers.",
        },
        {
          lead: "ALCOA+ Violations",
          text: "Back-filling paper BMRs from memory destroys contemporaneous audit integrity.",
        },
      ],
      11
    );

    addTopAccentCard(s, pptx, 6.81, 3.72, 6.02, 2.98, PALETTE.emerald);
    s.addText("Deployed Solution: VAK-GMP", {
      x: 7.05,
      y: 3.92,
      w: 5.5,
      h: 0.34,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: PALETTE.emerald,
      margin: 0,
    });
    addBullets(
      s,
      7.05,
      4.3,
      5.54,
      2.28,
      [
        {
          lead: "Multimodal Copilot",
          text: "Gemini 3.8 Live audio + live Gemini 2.5 Flash 2D optical verification.",
        },
        {
          lead: "Vernacular Capture",
          text: "Logs Hinglish and Indic speech contemporaneously with zero screen contact.",
        },
        {
          lead: "Deterministic Gate",
          text: "Verifies ERP lots and SCADA pressure before blocking OOS commits.",
        },
        {
          lead: "21 CFR Part 11 Ledger",
          text: "Ed25519 Dual-Witness e-signatures + tamper-evident SHA-256 chain.",
        },
      ],
      10.5,
      4
    );
  }

  // =========================================================================
  // SLIDE 3: OPPORTUNITY, DIFFERENTIATION & USP
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Why Existing Systems Fail Cleanrooms & Our Core USP",
      "Paper BMRs and ₹1 Cr+ tablet MES suites were never engineered for gloved, noisy, vernacular cleanrooms.",
      "Sources: DoP RPTUAS Revised Guidelines (Mar 2026); IBEF Indian Pharma Analysis (Aug 2026).",
      3
    );

    const tblRows = [
      [
        { text: "Capability", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Paper BMR", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "center" } },
        { text: "Legacy MES / QMS", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "center" } },
        { text: "VAK-GMP (Live)", options: { bold: true, fill: PALETTE.emerald, color: "FFFFFF", align: "center" } },
      ],
      [
        { text: "Touchless Sterile Operation", options: { bold: true } },
        { text: "No (Pen / Paper)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "No (Gloved Touch)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Yes (Voice + 2D Vision)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
      [
        { text: "Vernacular Code-Switching", options: { bold: true } },
        { text: "No (English Forms)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "No (English UI)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Yes (Hinglish / Indic)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
      [
        { text: "Real-Time Pre-Write Blocking", options: { bold: true } },
        { text: "No (Post-Audit)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Partial (Manual)", options: { color: PALETTE.amber, align: "center" } },
        { text: "Yes (40 ms Gateway)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
      [
        { text: "Obsolete SOP Prevention", options: { bold: true } },
        { text: "No (Binder Drift)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Static PDF Links", options: { color: PALETTE.amber, align: "center" } },
        { text: "Vertex Rev.4 Pinning", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
      [
        { text: "MSME Cost Feasibility", options: { bold: true } },
        { text: "High Recall Risk", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "₹50L–₹2.5 Cr CapEx", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "₹12K/mo (RPTUAS)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
    ];

    s.addTable(tblRows, {
      x: 0.5,
      y: 1.78,
      w: 7.25,
      colW: [2.25, 1.55, 1.65, 1.8],
      rowH: [0.44, 0.86, 0.86, 0.86, 0.86, 0.86],
      fontFace: FONT,
      fontSize: 10.5,
      color: PALETTE.body,
      valign: "middle",
      border: { type: "solid", pt: 0.75, color: PALETTE.border },
      fill: "FFFFFF",
    });

    const usps = [
      {
        title: "1. Zero-Touch Multimodal Capture",
        desc: "Gemini 3.8 Live audio + non-blocking 2.5 Flash 2D optical grounding eliminate gloved touch.",
        icon: "mic-cobalt",
        color: PALETTE.cobalt,
      },
      {
        title: "2. Deterministic Policy Gateway",
        desc: "ADK before_tool_callback & Ed25519 Dual-Witness execute in Python outside LLM prompts.",
        icon: "shield-emerald",
        color: PALETTE.emerald,
      },
      {
        title: "3. 100x Lower Barrier for MSMEs",
        desc: "₹12K/mo per suite vs ₹50L–₹2.5 Cr MES CapEx; eligible for DoP RPTUAS co-funding.",
        icon: "trending-emerald",
        color: PALETTE.amber,
      },
    ];

    usps.forEach((u, idx) => {
      const uy = 1.78 + idx * 1.66;
      addTopAccentCard(s, pptx, 7.98, uy, 4.85, 1.48, u.color);
      s.addImage({ path: iconPath(u.icon), x: 8.18, y: uy + 0.24, w: 0.42, h: 0.42 });
      s.addText(u.title, {
        x: 8.72,
        y: uy + 0.22,
        w: 3.95,
        h: 0.34,
        fontFace: FONT,
        fontSize: 13,
        bold: true,
        color: PALETTE.ink,
        margin: 0,
      });
      s.addText(u.desc, {
        x: 8.72,
        y: uy + 0.6,
        w: 3.92,
        h: 0.72,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        lineSpacingMultiple: 1.15,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 4: CORE AGENTIC CAPABILITIES
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Core Agentic Capabilities Built for Aseptic Shop Floors",
      "Six deployed capabilities verified live on Cloud Run for noisy, double-gloved pharmaceutical suites.",
      "Aligned with Revised Schedule M (MoHFW), USFDA 21 CFR Part 11 ALCOA+ principles, and PS 02 automation criteria.",
      4
    );

    const features = [
      {
        title: "Sub-Second Native Audio & Barge-In",
        icon: "mic-cobalt",
        badge: PALETTE.cobaltSoft,
        accent: PALETTE.cobalt,
        bullets: [
          { lead: `${ttfaP50} ms p50 TTFA`, text: "Direct Cloud Run WSS audio stream removes STT-TTS lag." },
          { lead: "Indic Barge-In", text: "Handles mid-sentence Hinglish, Gujarati & Hindi stops." },
        ],
      },
      {
        title: "78 dB HEPA Proactive Noise Gate",
        icon: "radio-emerald",
        badge: PALETTE.emeraldSoft,
        accent: PALETTE.emerald,
        bullets: [
          { lead: "Blower Rejection", text: "Proactive Audio filters continuous 78 dB HVAC fan hum." },
          { lead: "Clean Transcripts", text: "Filters internal model thoughts, keeping output pure." },
        ],
      },
      {
        title: "Live Gemini 2.5 Flash 2D Grounding",
        icon: "eye-cobalt",
        badge: PALETTE.cobaltSoft,
        accent: PALETTE.cobalt,
        bullets: [
          { lead: "Dynamic box_2d", text: "Live coordinates returned on preloaded clips & webcam." },
          { lead: "Gauge & Lot Sight", text: "Flags QUARANTINED lots, balances & < 15.0 Pa drops." },
        ],
      },
      {
        title: "Active SOP Version Grounding",
        icon: "layers-amber",
        badge: PALETTE.amberSoft,
        accent: PALETTE.amber,
        bullets: [
          { lead: "Vertex AI Search", text: "Retrieves English SOP PDFs and answers in Hinglish." },
          { lead: "Version Pinning", text: "Pins active Rev.4 rules and rejects obsolete Rev.3." },
        ],
      },
      {
        title: "Ed25519 Dual-Witness & Tamper Proof",
        icon: "shield-emerald",
        badge: PALETTE.emeraldSoft,
        accent: PALETTE.emerald,
        bullets: [
          { lead: "PIN #4029 E-Sign", text: "Ed25519 QA clearance unlocks lot swaps under Part 11." },
          { lead: "1-Click Tamper Test", text: `${sealP50} ms SHA-256 seal catches mutated rows live.` },
        ],
      },
      {
        title: "Auto OOS Tickets & Daily CAPA Brief",
        icon: "file-vermilion",
        badge: PALETTE.vermilionSoft,
        accent: PALETTE.vermilion,
        bullets: [
          { lead: "Instant Translation", text: "Turns Hinglish blocks into English Schedule M OOS JSON." },
          { lead: "Shift CAPA Brief", text: "Aggregates DEV-2026-0891 deviations into audit trails." },
        ],
      },
    ];

    features.forEach((f, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const fx = 0.5 + col * 4.18;
      const fy = 1.76 + row * 2.52;

      addTopAccentCard(s, pptx, fx, fy, 3.98, 2.32, f.accent);
      s.addShape(pptx.ShapeType.roundRect, {
        x: fx + 0.2,
        y: fy + 0.22,
        w: 0.48,
        h: 0.48,
        rectRadius: 0.12,
        fill: { color: f.badge },
        line: { color: f.accent, pt: 0.6 },
      });
      s.addImage({
        path: iconPath(f.icon),
        x: fx + 0.28,
        y: fy + 0.3,
        w: 0.32,
        h: 0.32,
      });

      s.addText(f.title, {
        x: fx + 0.78,
        y: fy + 0.2,
        w: 3.04,
        h: 0.52,
        fontFace: FONT,
        fontSize: 12.2,
        bold: true,
        color: PALETTE.ink,
        valign: "middle",
        margin: 0,
      });

      addBullets(s, fx + 0.2, fy + 0.86, 3.58, 1.32, f.bullets, 10.2, 5);
    });
  }

  // =========================================================================
  // SLIDE 5: PROCESS FLOW / USE-CASE DIAGRAM
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "End-to-End Agentic Workflow: Happy Path & Exception Gate",
      "Batch B-409 execution across parallel ADK tool verification, deterministic Policy Gateway, and Ed25519 Dual-Witness sign-off.",
      "Enforces Revised Schedule M Clause 11.4 and 21 CFR Part 11 (_EBMR_WRITE_LOCK + SHA-256) prior to every SQLite commit.",
      5
    );

    s.addImage({
      path: assetPath("process_flow.png"),
      x: 0.5,
      y: 1.78,
      w: 12.333,
      h: 4.24,
    });

    const pills = [
      {
        text: `0 Unverified Writes — Policy Gateway rejects M-104 & < 15 Pa in ${policyP50} ms`,
        fill: PALETTE.vermilionSoft,
        border: PALETTE.vermilion,
        color: PALETTE.vermilion,
      },
      {
        text: `Contemporaneous ${sealP50} ms Seal — _EBMR_WRITE_LOCK serialized SHA-256`,
        fill: PALETTE.emeraldSoft,
        border: PALETTE.emerald,
        color: PALETTE.emerald,
      },
      {
        text: "Human Always in Control — Ed25519 QA PIN #4029 Dual-Witness clears holds",
        fill: PALETTE.cobaltSoft,
        border: PALETTE.cobalt,
        color: PALETTE.cobalt,
      },
    ];

    pills.forEach((p, idx) => {
      addPill(s, pptx, 0.5 + idx * 4.18, 6.24, 3.98, 0.44, p.text, {
        fill: p.fill,
        border: p.border,
        color: p.color,
        fontSize: 9.2,
      });
    });
  }

  // =========================================================================
  // SLIDE 6: DEPLOYED LIVE PROTOTYPE INTERFACE
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Deployed Live Interface: Cloud Run Multimodal Cockpit",
      "Dual-pane split cockpit pairing the zero-black-screen floor feed (left) with the ALCOA+ QA Control Tower (right).",
      `Live screenshots captured from ${CONFIG.frontendUrl} (Batch B-409 · gemini-3.8-live + gemini-2.5-flash).`,
      6,
      6.9
    );

    // Top-right clickable pills: Live App + Final Demo
    const addLinkPill = (px, pw, text, url, fill, color) => {
      s.addShape(pptx.ShapeType.roundRect, {
        x: px,
        y: 0.92,
        w: pw,
        h: 0.3,
        rectRadius: 0.14,
        fill: { color: fill },
        line: { color: color, pt: 0.85 },
      });
      s.addText(
        [
          {
            text,
            options: {
              hyperlink: { url, tooltip: url },
              color,
              bold: true,
            },
          },
        ],
        {
          x: px,
          y: 0.92,
          w: pw,
          h: 0.3,
          align: "center",
          valign: "middle",
          fontFace: FONT,
          fontSize: 8.6,
          margin: 0,
        }
      );
    };

    addLinkPill(
      7.48,
      2.88,
      "LIVE APP · cloud-run/vak-gmp",
      CONFIG.frontendUrl,
      PALETTE.emeraldSoft,
      PALETTE.emerald
    );
    addLinkPill(
      10.45,
      2.38,
      "FINAL DEMO · youtu.be/6Z90igdmHUk",
      CONFIG.demoVideoUrl,
      PALETTE.cobaltSoft,
      PALETTE.cobalt
    );

    // Left capture frame
    addCard(s, pptx, 0.5, 1.72, 6.02, 3.82, { fill: "0D100F", border: "252C29", borderPt: 1 });
    s.addImage({
      path: assetPath("opt_live_act1.jpg"),
      x: 0.58,
      y: 1.8,
      w: 5.86,
      h: 3.29,
    });
    addPill(
      s,
      pptx,
      0.58,
      5.16,
      5.86,
      0.3,
      "Live Gemini 2.5 Flash 2D Bounding Boxes + Step 02 SHA-256 Seal",
      { fill: PALETTE.emeraldSoft, border: PALETTE.emerald, color: PALETTE.emerald, fontSize: 9.2 }
    );

    // Right capture frame
    addCard(s, pptx, 6.81, 1.72, 6.02, 3.82, { fill: "0D100F", border: PALETTE.vermilion, borderPt: 1 });
    s.addImage({
      path: assetPath("opt_live_act2.jpg"),
      x: 6.89,
      y: 1.8,
      w: 5.86,
      h: 3.29,
    });
    addPill(
      s,
      pptx,
      6.89,
      5.16,
      5.86,
      0.3,
      "Live ADK Policy Block + 12.0 Pa Breach + Ed25519 QA PIN Gate",
      { fill: PALETTE.vermilionSoft, border: PALETTE.vermilion, color: PALETTE.vermilion, fontSize: 9.2 }
    );

    // 4 updated live telemetry callouts
    const callouts = [
      {
        num: "01",
        title: "Live Gemini 2D Grounding",
        desc: `${cvCount} real box_2d frame updates via 2.5 Flash sidecar.`,
      },
      {
        num: "02",
        title: "78 dB HEPA Barge-In",
        desc: `${ttfaP50} ms p50 TTFA & thought-filtered Hinglish logs.`,
      },
      {
        num: "03",
        title: "Vertex AI Search Rev.4 Pin",
        desc: "Grounds active Rev.4 SOP PDFs; rejects obsolete Rev.3.",
      },
      {
        num: "04",
        title: "Ed25519 + Tamper Check",
        desc: "PIN #4029 dual-witness sign-off & instant chain check.",
      },
    ];

    callouts.forEach((c, idx) => {
      const cx = 0.5 + idx * 3.12;
      addCard(s, pptx, cx, 5.7, 2.96, 1.04, { fill: PALETTE.card, border: PALETTE.border });
      s.addText(`${c.num} · ${c.title}`, {
        x: cx + 0.14,
        y: 5.8,
        w: 2.68,
        h: 0.28,
        fontFace: FONT,
        fontSize: 10.2,
        bold: true,
        color: PALETTE.cobalt,
        margin: 0,
      });
      s.addText(c.desc, {
        x: cx + 0.14,
        y: 6.1,
        w: 2.68,
        h: 0.54,
        fontFace: FONT,
        fontSize: 9.6,
        color: PALETTE.body,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 7: DEPLOYED PRODUCTION ARCHITECTURE ON GOOGLE CLOUD RUN
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Deployed Production Architecture on Google Cloud Run",
      "Four-zone streaming deployment separating Gemini Live media streams from deterministic Python enforcement.",
      "Live services: vak-gmp-frontend + vak-gmp-backend (us-central1, --session-affinity, --no-use-http2, 300s cap).",
      7
    );

    s.addImage({
      path: assetPath("architecture.png"),
      x: 0.5,
      y: 1.76,
      w: 12.333,
      h: 4.85,
    });
  }

  // =========================================================================
  // SLIDE 8: TECHNOLOGY STACK & "100% BUILT WITH GEMINI"
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Technology Stack & Gemini Engineering Layer",
      "Deployed Google Cloud AI stack paired with deterministic Python guardrails and sterile browser instrumentation.",
      "GAMP 5 validation boundary: probabilistic dual-model media perception vs deterministic Python & Ed25519 commits.",
      8
    );

    const pillars = [
      {
        title: "Gemini Enterprise & AI",
        accent: PALETTE.cobalt,
        icon: "cpu-cobalt",
        items: [
          { lead: "gemini-3.8-live", text: "Bidirectional 16k/24k audio + Hinglish RAG." },
          { lead: "gemini-2.5-flash", text: "Non-blocking 2D box_2d spatial grounding." },
          { lead: "google-adk", text: "Runner, LiveRequestQueue & tool callbacks." },
          { lead: "Vertex AI Search", text: "Version-pinned Rev.4 SOP PDF retrieval." },
        ],
      },
      {
        title: "Cloud Run & Streaming",
        accent: PALETTE.emerald,
        icon: "cloud-cobalt",
        items: [
          { lead: "Cloud Run Host", text: "Standalone Next.js + FastAPI (--no-use-http2)." },
          { lead: "Dynamic Runtime", text: "/api/runtime-config & auto wss:// upgrade." },
          { lead: "Session Affinity", text: "300s credit cap + IAM Vertex bindings." },
          { lead: "SQLite Async DB", text: "aiosqlite WAL ledger + _EBMR_WRITE_LOCK." },
        ],
      },
      {
        title: "Cleanroom Terminal UI",
        accent: PALETTE.amber,
        icon: "terminal-slate",
        items: [
          { lead: "Next.js 15 + TS", text: "Dual-pane cockpit inside 1280x720 budget." },
          { lead: "Web Audio API", text: "AudioWorklet capture + 78 dB oscilloscope." },
          { lead: "Zero-Black Feed", text: "All-4 preloaded MP4s + live webcam fallback." },
          { lead: "Framer Motion", text: "Sterile UI state cues & tamper alarm." },
        ],
      },
      {
        title: "21 CFR Part 11 Security",
        accent: PALETTE.vermilion,
        icon: "lock-vermilion",
        items: [
          { lead: "Policy Gateway", text: "before_tool_callback blocks M-104 & <15 Pa." },
          { lead: "Ed25519 E-Sign", text: "cryptography Dual-Witness PIN #4029 gate." },
          { lead: "SHA-256 Chain", text: "Tamper-evident ledger + 1-click audit test." },
          { lead: "14/14 Pytest", text: "Automated gateway, crypto & filter tests." },
        ],
      },
    ];

    pillars.forEach((p, idx) => {
      const px = 0.5 + idx * 3.12;
      addTopAccentCard(s, pptx, px, 1.72, 2.96, 4.38, p.accent);
      s.addImage({ path: iconPath(p.icon), x: px + 0.18, y: 1.88, w: 0.34, h: 0.34 });
      s.addText(p.title, {
        x: px + 0.58,
        y: 1.86,
        w: 2.24,
        h: 0.4,
        fontFace: FONT,
        fontSize: 12,
        bold: true,
        color: PALETTE.ink,
        valign: "middle",
        margin: 0,
      });

      p.items.forEach((it, iIdx) => {
        const iy = 2.4 + iIdx * 0.9;
        addCard(s, pptx, px + 0.14, iy, 2.68, 0.8, {
          fill: "FFFFFF",
          border: PALETTE.border,
          radius: 0.06,
        });
        s.addText(it.lead, {
          x: px + 0.24,
          y: iy + 0.08,
          w: 2.48,
          h: 0.22,
          fontFace: FONT,
          fontSize: 10.5,
          bold: true,
          color: p.accent,
          margin: 0,
        });
        s.addText(it.text, {
          x: px + 0.24,
          y: iy + 0.32,
          w: 2.48,
          h: 0.42,
          fontFace: FONT,
          fontSize: 9.6,
          color: PALETTE.body,
          margin: 0,
        });
      });
    });

    // Prominent 100% Built with Google Gemini banner
    addCard(s, pptx, 0.5, 6.22, 12.333, 0.58, {
      fill: PALETTE.dark,
      border: PALETTE.emerald,
      borderPt: 1,
      radius: 0.08,
    });
    s.addText(
      [
        {
          text: "100% BUILT WITH GOOGLE GEMINI:  ",
          options: { color: "6EE7B7", bold: true, fontFace: MONO, fontSize: 10 },
        },
        {
          text:
            "Ideated, Researched & Orchestrated with Gemini  |  Engineered End-to-End with Antigravity Coding (Gemini 4 Neon Orchestrator · High)  |  Runtime: Gemini 3.8 Live + Gemini 2.5 Flash + ADK + Vertex AI Search",
          options: { color: "F1F4F2", bold: false, fontFace: FONT, fontSize: 9.8 },
        },
      ],
      {
        x: 0.65,
        y: 6.22,
        w: 12.033,
        h: 0.58,
        align: "center",
        valign: "middle",
        margin: 0,
      }
    );
  }

  // =========================================================================
  // SLIDE 9: GEMINI ENTERPRISE CAPABILITIES & DETERMINISTIC AGENT DESIGN
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Gemini Enterprise Capabilities & Deterministic Agent Design",
      "Dual-model Gemini streaming keeps audio fluent at 849 ms p50 while hard compliance executes in Python.",
      "Deployed ADK pattern combining Gemini 3.8 Live audio, non-blocking Gemini 2.5 Flash 2D grounding, and Vertex Search.",
      9
    );

    s.addImage({
      path: assetPath("agent_loop.png"),
      x: 0.5,
      y: 1.76,
      w: 5.65,
      h: 4.84,
    });

    const cards = [
      {
        title: "1. Dual-Model Gemini Orchestration",
        desc: "Gemini 3.8 Live handles native Hinglish audio while a parallel non-blocking Gemini 2.5 Flash sidecar streams 2D box_2d boxes.",
        accent: PALETTE.cobalt,
      },
      {
        title: "2. Proactive Audio & Thought-Filtered Stream",
        desc: "Filters 78 dB HEPA noise, adapts during OOS deviations, and enforces output_transcription-only bubbles with zero thought leaks.",
        accent: PALETTE.emerald,
      },
      {
        title: "3. before_tool_callback + _EBMR_WRITE_LOCK",
        desc: "Blocks M-104 & < 15.0 Pa drops deterministically in 40 ms and serializes async SQLite SHA-256 commits race-free.",
        accent: PALETTE.vermilion,
      },
      {
        title: "4. Live Vertex AI Search Version Pinning",
        desc: "Queries gs://vak-gmp-sops-demo/*.pdf live from Cloud Run via IAM, pinning active Rev.4 and rejecting obsolete Rev.3.",
        accent: PALETTE.amber,
      },
    ];

    cards.forEach((c, idx) => {
      const cy = 1.76 + idx * 1.24;
      addCard(s, pptx, 6.4, cy, 6.43, 1.12, { fill: PALETTE.card, border: PALETTE.border });
      s.addShape(pptx.ShapeType.rect, {
        x: 6.4,
        y: cy + 0.06,
        w: 0.07,
        h: 1.0,
        fill: { color: c.accent },
        line: { color: c.accent, pt: 0 },
      });
      s.addText(c.title, {
        x: 6.62,
        y: cy + 0.14,
        w: 6.05,
        h: 0.3,
        fontFace: FONT,
        fontSize: 12.2,
        bold: true,
        color: PALETTE.ink,
        margin: 0,
      });
      s.addText(c.desc, {
        x: 6.62,
        y: cy + 0.46,
        w: 6.05,
        h: 0.56,
        fontFace: FONT,
        fontSize: 10.2,
        color: PALETTE.body,
        lineSpacingMultiple: 1.13,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 10: UNIT ECONOMICS & LIVE CLOUD RUN OBSERVED BENCHMARKS
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Unit Economics & Live Cloud Run Observed Benchmarks",
      "At ~₹34/batch and >35x ROI vs legacy MES, verified live on Google Cloud Run with 14/14 automated compliance tests.",
      `Telemetry exported from live Cloud Run session (${shortHost} · GET /api/benchmarks?batch_id=B-409).`,
      10
    );

    const costRows = [
      [
        { text: "Cost Component (Per 45-Min Batch)", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Cost (INR)", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "right" } },
      ],
      [
        { text: "Active Audio In/Out (Proactive Audio Gate)" },
        { text: "~₹20", options: { bold: true, align: "right" } },
      ],
      [
        { text: "1FPS Gemini 2.5 Flash 2D Optical Grounding" },
        { text: "~₹6", options: { bold: true, align: "right" } },
      ],
      [
        { text: "Tool Calls, Vertex AI Search & Cloud Run Host" },
        { text: "~₹8", options: { bold: true, align: "right" } },
      ],
      [
        { text: "Total Variable Cost / Batch", options: { bold: true, fill: PALETTE.emeraldSoft, color: PALETTE.emerald } },
        { text: "~₹34 ($0.40)", options: { bold: true, fill: PALETTE.emeraldSoft, color: PALETTE.emerald, align: "right" } },
      ],
      [
        { text: "SaaS Price / Suite (80 batches/mo · ~78% GM)", options: { bold: true, fill: PALETTE.cobaltSoft, color: PALETTE.cobalt } },
        { text: "₹12,000 / mo", options: { bold: true, fill: PALETTE.cobaltSoft, color: PALETTE.cobalt, align: "right" } },
      ],
      [
        { text: "One-Time Retrofit (Cam + Bone-Conduction)" },
        { text: "₹22,000 / suite", options: { bold: true, align: "right" } },
      ],
    ];

    s.addTable(costRows, {
      x: 0.5,
      y: 1.76,
      w: 6.25,
      colW: [4.65, 1.6],
      rowH: [0.4, 0.54, 0.54, 0.54, 0.54, 0.54, 0.54],
      fontFace: FONT,
      fontSize: 10,
      color: PALETTE.body,
      valign: "middle",
      border: { type: "solid", pt: 0.75, color: PALETTE.border },
      fill: "FFFFFF",
    });

    // Left bottom ROI callout bar
    addCard(s, pptx, 0.5, 5.56, 6.25, 1.14, {
      fill: PALETTE.emeraldSoft,
      border: PALETTE.emerald,
      borderPt: 1,
    });
    s.addImage({ path: iconPath("zap-amber"), x: 0.7, y: 5.88, w: 0.42, h: 0.42 });
    s.addText(">35x Compliance ROI vs Legacy MES", {
      x: 1.24,
      y: 5.68,
      w: 5.3,
      h: 0.34,
      fontFace: FONT,
      fontSize: 16,
      bold: true,
      color: PALETTE.emerald,
      margin: 0,
    });
    s.addText(
      "₹1.44L/yr per suite vs ₹50L–₹2.5 Cr MES CapEx or ₹75L single Form 483 remediation — pays back on the very first blocked OOS deviation.",
      {
        x: 1.24,
        y: 6.04,
        w: 5.32,
        h: 0.58,
        fontFace: FONT,
        fontSize: 9.8,
        color: PALETTE.body,
        margin: 0,
      }
    );

    // Right Top: Live Cloud Run Observed Benchmarks Panel
    addTopAccentCard(s, pptx, 6.95, 1.76, 5.88, 2.48, PALETTE.cobalt);
    s.addText("Live Cloud Run Observed Benchmarks", {
      x: 7.15,
      y: 1.92,
      w: 5.45,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: PALETTE.ink,
      margin: 0,
    });

    const benchTiles = [
      {
        label: "AUDIO TTFA (p50 / p95)",
        val: `${ttfaP50} ms / ${ttfaP95} ms`,
        sub: `min ${ttfaMin} ms over wss://`,
        color: PALETTE.cobalt,
      },
      {
        label: "POLICY INTERCEPT",
        val: `${policyP50} ms`,
        sub: `M-104 hard block · ERP ${erpP50} ms`,
        color: PALETTE.vermilion,
      },
      {
        label: "PART 11 ED25519 + SEAL",
        val: `${esignP50} s · ${sealP50} ms`,
        sub: "PIN #4029 Dual-Witness E2E",
        color: PALETTE.emerald,
      },
      {
        label: "AUTOMATED PYTEST SUITE",
        val: "14 / 14 Passing",
        sub: "Lock, Vertex, Ed25519 & Thought Filter",
        color: PALETTE.emerald,
      },
    ];

    benchTiles.forEach((b, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 7.15 + col * 2.78;
      const by = 2.3 + row * 0.92;
      addCard(s, pptx, bx, by, 2.66, 0.84, {
        fill: "FFFFFF",
        border: PALETTE.border,
        radius: 0.06,
      });
      s.addText(b.label, {
        x: bx + 0.12,
        y: by + 0.07,
        w: 2.42,
        h: 0.18,
        fontFace: MONO,
        fontSize: 8.2,
        bold: true,
        color: PALETTE.muted,
        margin: 0,
      });
      s.addText(b.val, {
        x: bx + 0.12,
        y: by + 0.27,
        w: 2.42,
        h: 0.3,
        fontFace: MONO,
        fontSize: 13.5,
        bold: true,
        color: b.color,
        margin: 0,
      });
      s.addText(b.sub, {
        x: bx + 0.12,
        y: by + 0.58,
        w: 2.42,
        h: 0.2,
        fontFace: FONT,
        fontSize: 8.5,
        color: PALETTE.body,
        margin: 0,
      });
    });

    // Right Bottom: Live Benchmarks + Tamper Detection Proof Card
    addCard(s, pptx, 6.95, 4.36, 5.88, 2.34, {
      fill: PALETTE.dark,
      border: PALETTE.vermilion,
      borderPt: 1,
    });
    s.addImage({
      path: assetPath("opt_live_tamper.jpg"),
      x: 7.07,
      y: 4.52,
      w: 3.58,
      h: 2.01,
    });
    s.addText("LIVE TAMPER PROOF", {
      x: 10.76,
      y: 4.5,
      w: 1.96,
      h: 0.26,
      fontFace: MONO,
      fontSize: 9.5,
      bold: true,
      color: "FCA5A5",
      margin: 0,
    });
    s.addText(
      [
        { text: "✓ 3/3 Steps Sealed SHA-256\n", options: { color: "6EE7B7", breakLine: false } },
        { text: "✓ /simulate-tamper caught Step 02 (12.40→12.45)\n", options: { color: "F1F4F2" } },
        { text: "✓ Zero race under async lock\n", options: { color: "F1F4F2" } },
        { text: "✓ Production B-409 reset clean", options: { color: "93C5FD" } },
      ],
      {
        x: 10.76,
        y: 4.82,
        w: 1.96,
        h: 1.72,
        fontFace: FONT,
        fontSize: 9.2,
        lineSpacingMultiple: 1.18,
        margin: 0,
      }
    );
  }

  // =========================================================================
  // SLIDE 11: MARKET SIZING & ROUND 1 REVIEWER FEEDBACK VALIDATION
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Market Sizing (TAM / SAM / SOM) & Reviewer Validation",
      "Bottom-up India pharma sizing with DoP RPTUAS co-funding — plus Round 1 reviewer asks verified live.",
      "Sources: IBEF (Aug 2026); Pharmexcil (Nov 2026); CDSCO Dashboard (2026); DoP RPTUAS (Mar 2026).",
      11
    );

    s.addImage({
      path: assetPath("tam_sam_som.png"),
      x: 0.5,
      y: 1.78,
      w: 6.1,
      h: 3.68,
    });

    addCard(s, pptx, 0.5, 5.6, 6.1, 1.12, { fill: PALETTE.card, border: PALETTE.border });
    s.addText("Bottom-Up Go-To-Market Wedge", {
      x: 0.7,
      y: 5.7,
      w: 5.7,
      h: 0.28,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: PALETTE.cobalt,
      margin: 0,
    });
    s.addText(
      "Target 100 MSME sterile plants across Baddi, Ahmedabad & Hyderabad hubs using DoP RPTUAS capital subsidy co-funding.",
      {
        x: 0.7,
        y: 6.02,
        w: 5.7,
        h: 0.58,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        margin: 0,
      }
    );

    // Right Top: 3-Phase Rollout Card
    addTopAccentCard(s, pptx, 6.84, 1.78, 5.99, 2.74, PALETTE.cobalt);
    s.addText("3-Phase Commercial Rollout", {
      x: 7.06,
      y: 1.96,
      w: 5.5,
      h: 0.3,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: PALETTE.ink,
      margin: 0,
    });

    const phases = [
      {
        tag: "Q1 · PILOT",
        desc: "Deploy on 3 sterile lines in Gujarat & Himachal with RPTUAS partner.",
        color: PALETTE.cobalt,
      },
      {
        tag: "Q2 · CERTIFY",
        desc: "Complete GAMP 5 validation & 21 CFR Part 11 audit pack.",
        color: PALETTE.amber,
      },
      {
        tag: "Q3–Q4 · SCALE",
        desc: "Expand to 100+ plants via Indian pharma ERP/QMS channel partners.",
        color: PALETTE.emerald,
      },
    ];

    phases.forEach((ph, idx) => {
      const py = 2.36 + idx * 0.68;
      addPill(s, pptx, 7.06, py, 1.45, 0.48, ph.tag, {
        fill: "FFFFFF",
        border: ph.color,
        color: ph.color,
        fontSize: 9.8,
      });
      s.addText(ph.desc, {
        x: 8.64,
        y: py,
        w: 3.98,
        h: 0.48,
        fontFace: FONT,
        fontSize: 10.2,
        color: PALETTE.body,
        valign: "middle",
        margin: 0,
      });
    });

    // Right Bottom: Round 1 Reviewer Feedback Validated in Prototype
    addTopAccentCard(s, pptx, 6.84, 4.68, 5.99, 2.04, PALETTE.emerald, PALETTE.emeraldSoft);
    s.addText("Round 1 Reviewer Feedback — Validated in Prototype", {
      x: 7.06,
      y: 4.86,
      w: 5.55,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: PALETTE.emerald,
      margin: 0,
    });

    const feedbackItems = [
      {
        title: "✓ Decoupled ERP (SAP/LIMS) & OPC-UA SCADA Adapters",
        sub: `Implemented live adapter layer (erp_adapter + scada_adapter, ns=2;s=Suite04.DiffPressurePa live fault injection, ${erpP50} ms p50).`,
      },
      {
        title: "✓ End-to-End 21 CFR Part 11 Dual-Witness Benchmarked",
        sub: "Enforced QA PIN #4029 re-auth, Ed25519 signature verification, live Cloud Run telemetry, and 1-click SHA-256 tamper proof.",
      },
    ];

    feedbackItems.forEach((fb, idx) => {
      const fy = 5.22 + idx * 0.72;
      addCard(s, pptx, 7.06, fy, 5.55, 0.64, {
        fill: "FFFFFF",
        border: PALETTE.emerald,
        borderPt: 0.6,
        radius: 0.06,
      });
      s.addText(fb.title, {
        x: 7.18,
        y: fy + 0.06,
        w: 5.3,
        h: 0.22,
        fontFace: FONT,
        fontSize: 10.2,
        bold: true,
        color: PALETTE.emerald,
        margin: 0,
      });
      s.addText(fb.sub, {
        x: 7.18,
        y: fy + 0.28,
        w: 5.3,
        h: 0.32,
        fontFace: FONT,
        fontSize: 9.2,
        color: PALETTE.body,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 12: OFFICIAL THANK YOU
  // =========================================================================
  {
    const s = pptx.addSlide();
    s.background = { color: PALETTE.bg };
    s.addImage({
      path: tplPath("slide12_thankyou.png"),
      x: 0,
      y: 0,
      w: 13.333,
      h: 7.5,
    });

    addCard(s, pptx, 0.8, 6.34, 11.733, 0.98, {
      fill: PALETTE.dark,
      border: PALETTE.emerald,
      borderPt: 0.75,
      radius: 0.08,
    });

    s.addText(
      [
        { text: "Live Prototype: ", options: { color: "94A3B8" } },
        {
          text: CONFIG.frontendUrl,
          options: {
            hyperlink: { url: CONFIG.frontendUrl, tooltip: "Open VAK-GMP on Cloud Run" },
            color: "6EE7B7",
            bold: true,
            underline: { style: "sng" },
          },
        },
      ],
      {
        x: 1.0,
        y: 6.4,
        w: 11.333,
        h: 0.26,
        align: "center",
        fontFace: MONO,
        fontSize: 10,
        margin: 0,
      }
    );

    s.addText(
      [
        { text: "GitHub Repo: ", options: { color: "94A3B8" } },
        {
          text: CONFIG.githubUrl,
          options: {
            hyperlink: { url: CONFIG.githubUrl, tooltip: "Open VAK-GMP GitHub Repository" },
            color: "93C5FD",
            bold: true,
            underline: { style: "sng" },
          },
        },
        { text: "    |    Final Demo Video: ", options: { color: "94A3B8" } },
        {
          text: CONFIG.demoVideoUrl,
          options: {
            hyperlink: { url: CONFIG.demoVideoUrl, tooltip: "Watch Final Demo Video on YouTube" },
            color: "6EE7B7",
            bold: true,
            underline: { style: "sng" },
          },
        },
      ],
      {
        x: 1.0,
        y: 6.68,
        w: 11.333,
        h: 0.26,
        align: "center",
        fontFace: MONO,
        fontSize: 9.8,
        margin: 0,
      }
    );

    s.addText(
      "100% Built with Google Gemini  ·  Ideated & Orchestrated with Gemini  ·  Built with Antigravity (Gemini 4 Neon Orchestrator)",
      {
        x: 1.0,
        y: 6.96,
        w: 11.333,
        h: 0.28,
        align: "center",
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: "E2E8F0",
        margin: 0,
      }
    );
  }

  await pptx.writeFile({ fileName: OUT_PPTX });
  console.log(`[OK] Generated 12-slide presentation: ${OUT_PPTX}`);
}

buildDeck().catch((err) => {
  console.error(err);
  process.exit(1);
});
