import fs from "node:fs";
import path from "node:path";
import PptxGenJS from "pptxgenjs";

const CONFIG = {
  teamName: "VAK-GMP",
  teamLeader: "Roshan Rateria",
  problemStatement: "PS 02: Voice-Driven Agentic Workflow Automation",
  demoVideoUrl: "https://youtu.be/FDCsCudtJrw",
};

const ROOT = path.resolve(process.cwd());
const PRES_DIR = path.join(ROOT, "presentation");
const TPL_DIR = path.join(PRES_DIR, "assets", "template");
const ASSETS_DIR = path.join(PRES_DIR, "assets");
const ICONS_DIR = path.join(ASSETS_DIR, "icons");
const CAPTURES_DIR = path.join(ROOT, "demo", "captures");
const OUT_PPTX = path.join(PRES_DIR, "VAK-GMP_Idea_Submission.pptx");

const metrics = JSON.parse(
  fs.readFileSync(path.join(TPL_DIR, "metrics.json"), "utf-8")
);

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

function addTopAccentCard(slide, pptx, x, y, w, h, accentColor) {
  addCard(slide, pptx, x, y, w, h, { fill: PALETTE.card, border: PALETTE.border });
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
    fontFace: FONT,
    fontSize: opts.fontSize ?? 9.5,
    bold: true,
    color: opts.color ?? PALETTE.emerald,
    margin: 0,
  });
}

function addChrome(slide, title, subtitle, footnote, slideNum) {
  slide.background = { color: PALETTE.bg };
  // Official Hack2Skill / YourStory / Google Cloud header bar
  slide.addImage({
    path: tplPath("header_bar.png"),
    x: 0,
    y: 0,
    w: 13.333,
    h: metrics.headerHIn,
  });

  // Slide Title & Subtitle
  slide.addText(title, {
    x: 0.5,
    y: 0.9,
    w: 11.4,
    h: 0.4,
    fontFace: FONT,
    fontSize: 22,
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

  // Official bottom gradient hairline footer
  slide.addImage({
    path: tplPath("footer_bar.png"),
    x: 0,
    y: metrics.footerYIn,
    w: 13.333,
    h: metrics.footerHIn,
  });
}

function addBullets(slide, x, y, w, h, items, fontSize = 10.5) {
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
    paraSpaceAfter: 6,
    lineSpacingMultiple: 1.15,
    margin: 0,
  });
}

async function buildDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = CONFIG.teamLeader;
  pptx.company = CONFIG.teamName;
  pptx.title = `${CONFIG.teamName} - ${CONFIG.problemStatement}`;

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
      4.08,
      6.23,
      0.34,
      "Aseptic Vernacular Voice-Vision Copilot for Indian Pharma GMP",
      { fill: PALETTE.emeraldSoft, border: PALETTE.emerald, color: PALETTE.emerald, fontSize: 10.5 }
    );

    addCard(s, pptx, 1.5, 4.56, 10.333, 2.25, {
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
      const ry = 4.78 + idx * 0.62;
      if (idx > 0) {
        s.addShape(pptx.ShapeType.line, {
          x: 1.85,
          y: ry - 0.1,
          w: 9.63,
          h: 0,
          line: { color: PALETTE.border, pt: 0.75 },
        });
      }
      s.addText(r.label.toUpperCase(), {
        x: 1.85,
        y: ry,
        w: 2.8,
        h: 0.42,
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
        h: 0.42,
        fontFace: FONT,
        fontSize: 15,
        bold: r.bold,
        color: r.color,
        valign: "middle",
        margin: 0,
      });
    });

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

    // Bottom 2 panels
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
    s.addText("Proposed Solution: VAK-GMP", {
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
      4.34,
      5.54,
      2.2,
      [
        {
          lead: "Multimodal Copilot",
          text: "Gemini 3.8 Live native audio plus 1FPS cleanroom optical verification.",
        },
        {
          lead: "Vernacular Capture",
          text: "Logs Hinglish and Indic speech contemporaneously with zero screen contact.",
        },
        {
          lead: "Deterministic Gate",
          text: "Verifies lots, balances, and pressure gauges before blocking OOS commits.",
        },
      ],
      11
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

    // Left Comparison Table (58%)
    const tblRows = [
      [
        { text: "Capability", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Paper BMR", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "center" } },
        { text: "Legacy MES / QMS", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "center" } },
        { text: "VAK-GMP", options: { bold: true, fill: PALETTE.emerald, color: "FFFFFF", align: "center" } },
      ],
      [
        { text: "Touchless Sterile Operation", options: { bold: true } },
        { text: "No (Pen / Paper)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "No (Gloved Touch)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Yes (Voice + 1FPS)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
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
        { text: "Yes (Policy Gateway)", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
      ],
      [
        { text: "Obsolete SOP Prevention", options: { bold: true } },
        { text: "No (Binder Drift)", options: { color: PALETTE.vermilion, align: "center" } },
        { text: "Static PDF Links", options: { color: PALETTE.amber, align: "center" } },
        { text: "Active Rev.4 Pinning", options: { bold: true, color: PALETTE.emerald, fill: PALETTE.emeraldSoft, align: "center" } },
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

    // Right 3 Stacked USP Cards (39%)
    const usps = [
      {
        title: "1. Zero-Touch Multimodal Capture",
        desc: "Native audio + 1FPS overhead optical verification eliminates gloved screen contact.",
        icon: "mic-cobalt",
        color: PALETTE.cobalt,
      },
      {
        title: "2. Deterministic Policy Gateway",
        desc: "Compliance locks execute in Python ADK callbacks completely outside LLM prompts.",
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
      "Six production capabilities engineered specifically for noisy, double-gloved pharmaceutical suites.",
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
          { lead: "<400ms TTFA", text: "Direct audio-to-audio streaming eliminates STT-TTS delay." },
          { lead: "Indic Barge-In", text: "Handles mid-sentence Hinglish, Gujarati, Telugu corrections." },
        ],
      },
      {
        title: "78 dB HEPA Proactive Noise Gate",
        icon: "radio-emerald",
        badge: PALETTE.emeraldSoft,
        accent: PALETTE.emerald,
        bullets: [
          { lead: "Blower Rejection", text: "Proactive Audio ignores constant 78 dB HVAC fan hum." },
          { lead: "Voice Isolation", text: "Activates only on intentional operator compliance speech." },
        ],
      },
      {
        title: "1FPS Optical Verification",
        icon: "eye-cobalt",
        badge: PALETTE.cobaltSoft,
        accent: PALETTE.cobalt,
        bullets: [
          { lead: "Live OCR Lock", text: "Reads API drum labels, QR codes, and expiry stamps." },
          { lead: "Gauge Sight", text: "Validates balance weights and Magnehelic Pascal dials." },
        ],
      },
      {
        title: "Active SOP Version Grounding",
        icon: "layers-amber",
        badge: PALETTE.amberSoft,
        accent: PALETTE.amber,
        bullets: [
          { lead: "Cross-Lingual RAG", text: "Retrieves English SOPs via Vertex AI Search into Hindi." },
          { lead: "Version Pinning", text: "Enforces active Rev.4 and rejects superseded Rev.3 docs." },
        ],
      },
      {
        title: "Spoken Read-Back & ALCOA+ Chain",
        icon: "shield-emerald",
        badge: PALETTE.emeraldSoft,
        accent: PALETTE.emerald,
        bullets: [
          { lead: "Verbal Double-Check", text: "Locks commits until operator confirms lot and weight aloud." },
          { lead: "SHA-256 Ledger", text: "Seals immutable contemporaneous entries within Δ < 0.5s." },
        ],
      },
      {
        title: "Auto OOS Tickets & Daily CAPA Brief",
        icon: "file-vermilion",
        badge: PALETTE.vermilionSoft,
        accent: PALETTE.vermilion,
        bullets: [
          { lead: "Instant Translation", text: "Converts Hinglish alerts into English Schedule M OOS drafts." },
          { lead: "Shift CAPA Brief", text: "Aggregates spoken anomalies into audit-ready shift logs." },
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
        fontSize: 12.5,
        bold: true,
        color: PALETTE.ink,
        valign: "middle",
        margin: 0,
      });

      addBullets(s, fx + 0.2, fy + 0.86, 3.58, 1.32, f.bullets, 10.5);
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
      "Batch B-409 execution across parallel ADK tool verification, deterministic Policy Gateway, and Dual-Witness QA sign-off.",
      "Workflow enforces Revised Schedule M Clause 11.4 and 21 CFR 211.194 prior to every database persistence call.",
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
        text: "0 Unverified Writes — Policy Gateway rejects quarantined or OOS mutations",
        fill: PALETTE.vermilionSoft,
        border: PALETTE.vermilion,
        color: PALETTE.vermilion,
      },
      {
        text: "Contemporaneous Δ < 0.5s — Spoken read-back sealed with SHA-256 hash",
        fill: PALETTE.emeraldSoft,
        border: PALETTE.emerald,
        color: PALETTE.emerald,
      },
      {
        text: "Human Always in Control — QA Manager dual-witness e-signature clears holds",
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
        fontSize: 9.5,
      });
    });
  }

  // =========================================================================
  // SLIDE 6: WIREFRAMES / INTERACTIVE PROPOSED SOLUTION UI
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Proposed Solution Interface: Sterile Instrumentation Workspace",
      "Dual-pane split cockpit pairing the cleanroom floor terminal (left) with the ALCOA+ QA Control Tower (right).",
      "Live prototype screenshots captured from VAK-GMP Studio Demo (Batch B-409 · Proposed Solution Prototype).",
      6
    );

    s.addShape(pptx.ShapeType.roundRect, {
      x: 9.75,
      y: 0.93,
      w: 3.08,
      h: 0.3,
      rectRadius: 0.15,
      fill: { color: PALETTE.cobaltSoft },
      line: { color: PALETTE.cobalt, pt: 0.85 },
    });
    s.addText(
      [
        {
          text: "WATCH DEMO · youtu.be/FDCsCudtJrw",
          options: {
            hyperlink: {
              url: CONFIG.demoVideoUrl,
              tooltip: "Watch VAK-GMP 109s Studio Demo on YouTube",
            },
            color: PALETTE.cobalt,
            bold: true,
          },
        },
      ],
      {
        x: 9.75,
        y: 0.93,
        w: 3.08,
        h: 0.3,
        align: "center",
        valign: "middle",
        fontFace: FONT,
        fontSize: 9,
        margin: 0,
      }
    );

    // Left capture frame
    addCard(s, pptx, 0.5, 1.72, 6.02, 3.82, { fill: "0D100F", border: "252C29", borderPt: 1 });
    s.addImage({
      path: path.join(CAPTURES_DIR, "act1-verified.png"),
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
      "Act 1: Normal Dispensing, Optical Lock (12.40 kg) & SHA-256 Seal",
      { fill: PALETTE.emeraldSoft, border: PALETTE.emerald, color: PALETTE.emerald, fontSize: 9.5 }
    );

    // Right capture frame
    addCard(s, pptx, 6.81, 1.72, 6.02, 3.82, { fill: "0D100F", border: PALETTE.vermilion, borderPt: 1 });
    s.addImage({
      path: path.join(CAPTURES_DIR, "act2-qa-hold.png"),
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
      "Act 2: Hinglish Barge-In, 12.0 Pa Breach & QA Hold Drawer",
      { fill: PALETTE.vermilionSoft, border: PALETTE.vermilion, color: PALETTE.vermilion, fontSize: 9.5 }
    );

    // 4 micro-callout cards
    const callouts = [
      { num: "01", title: "Zeiss 1FPS Optical Reticle", desc: "Real-time OCR lock on lot tags, scale LCD & dials." },
      { num: "02", title: "78 dB HEPA Oscilloscope", desc: "Visualizes proactive noise floor & 120ms barge-in." },
      { num: "03", title: "Parallel Tool Waterfall", desc: "Displays exact ms latency & SOP Rev.4 pinning." },
      { num: "04", title: "Dual-Witness QA Gate", desc: "21 CFR Part 11 e-signature clears M-104 → M-112." },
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
        fontSize: 10.5,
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
        fontSize: 9.8,
        color: PALETTE.body,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 7: ARCHITECTURE DIAGRAM
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Proposed Production Architecture on Google Cloud & ADK",
      "Four-zone streaming architecture separating Gemini Live media streams from deterministic policy enforcement.",
      "Built on Google Cloud Run (session affinity), Google ADK, Vertex AI Search, Model Armor, Cloud SQL, and GCS WORM.",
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
  // SLIDE 8: TECHNOLOGIES TO BE USED
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Technology Stack & Regulatory Engineering Layer",
      "Enterprise Google Cloud AI infrastructure paired with deterministic compliance controls and cleanroom UX.",
      "Architecture aligns with GAMP 5 validation boundaries: probabilistic media understanding vs deterministic DB commits.",
      8
    );

    const pillars = [
      {
        title: "Gemini Enterprise & AI",
        accent: PALETTE.cobalt,
        icon: "cpu-cobalt",
        items: [
          { lead: "Gemini 3.8 Live", text: "Native 16kHz/24kHz audio + 1FPS vision stream." },
          { lead: "Google ADK", text: "Runner, LiveRequestQueue & async tool fan-out." },
          { lead: "Vertex AI Search", text: "Version-pinned English SOP & MFR grounding." },
          { lead: "Model Armor", text: "Runtime prompt and tool schema guardrails." },
        ],
      },
      {
        title: "Cloud & Streaming Infra",
        accent: PALETTE.emerald,
        icon: "cloud-cobalt",
        items: [
          { lead: "Cloud Run", text: "Autoscaling container host with WebSocket affinity." },
          { lead: "WebRTC / WSS", text: "Low-latency bidirectional PCM + JPEG transport." },
          { lead: "Cloud SQL", text: "PostgreSQL ledger storing SHA-256 chained rows." },
          { lead: "GCS WORM", text: "Object-locked audit video, audio & CAPA archive." },
        ],
      },
      {
        title: "Cleanroom Terminal UI",
        accent: PALETTE.amber,
        icon: "terminal-slate",
        items: [
          { lead: "Next.js + TS", text: "App Router dual-pane floor & QA workspace." },
          { lead: "Web Audio API", text: "AudioWorklet PCM capture & FFT oscilloscope." },
          { lead: "1FPS Canvas HUD", text: "Zeiss optical reticle & rectilinear OCR locks." },
          { lead: "Framer Motion", text: "Deterministic industrial transitions & hash settle." },
        ],
      },
      {
        title: "GMP Security & Audit",
        accent: PALETTE.vermilion,
        icon: "lock-vermilion",
        items: [
          { lead: "Policy Gateway", text: "Code-layer block on quarantined lots & low ΔP." },
          { lead: "SHA-256 Chain", text: "Cryptographic tamper-evidence on every step." },
          { lead: "21 CFR Part 11", text: "Dual-witness QA electronic signature controls." },
          { lead: "Schedule M", text: "Clause-cited English OOS deviation generation." },
        ],
      },
    ];

    pillars.forEach((p, idx) => {
      const px = 0.5 + idx * 3.12;
      addTopAccentCard(s, pptx, px, 1.78, 2.96, 4.92, p.accent);
      s.addImage({ path: iconPath(p.icon), x: px + 0.2, y: 1.98, w: 0.38, h: 0.38 });
      s.addText(p.title, {
        x: px + 0.66,
        y: 1.96,
        w: 2.15,
        h: 0.44,
        fontFace: FONT,
        fontSize: 12.5,
        bold: true,
        color: PALETTE.ink,
        valign: "middle",
        margin: 0,
      });

      p.items.forEach((it, iIdx) => {
        const iy = 2.62 + iIdx * 0.98;
        addCard(s, pptx, px + 0.16, iy, 2.64, 0.86, {
          fill: "FFFFFF",
          border: PALETTE.border,
          radius: 0.06,
        });
        s.addText(it.lead, {
          x: px + 0.28,
          y: iy + 0.1,
          w: 2.4,
          h: 0.24,
          fontFace: FONT,
          fontSize: 11,
          bold: true,
          color: p.accent,
          margin: 0,
        });
        s.addText(it.text, {
          x: px + 0.28,
          y: iy + 0.36,
          w: 2.4,
          h: 0.44,
          fontFace: FONT,
          fontSize: 10,
          color: PALETTE.body,
          margin: 0,
        });
      });
    });
  }

  // =========================================================================
  // SLIDE 9: GEMINI ENTERPRISE USAGE & AGENT DESIGN
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Gemini Enterprise Capabilities & Deterministic Agent Design",
      "Non-blocking ADK streaming loop keeps voice fluid under 400ms while enforcing hard compliance locks in code.",
      "Maps directly to Gemini Live API Bidirectional Streaming, Proactive Audio, Affective Dialog, ADK Callbacks & Vertex RAG.",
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
        title: "1. Native Audio-to-Audio (Gemini 3.8 Live)",
        desc: "Eliminates brittle STT-LLM-TTS cascade latency; supports mid-sentence code-switched Hinglish barge-in.",
        accent: PALETTE.cobalt,
      },
      {
        title: "2. Proactive Audio & Affective Dialog",
        desc: "Filters 78 dB cleanroom HVAC noise automatically and adapts pacing when operators report deviations.",
        accent: PALETTE.emerald,
      },
      {
        title: "3. ADK before_tool_callback Governance",
        desc: "Enforces quarantine, pressure (>= 15 Pa), and spoken read-back locks deterministically in code before DB writes.",
        accent: PALETTE.vermilion,
      },
      {
        title: "4. Cross-Lingual Enterprise RAG",
        desc: "Vertex AI Search synthesizes English SOPs & MFRs into spoken Hindi/Indic instructions with strict version pinning.",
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
        fontSize: 12.5,
        bold: true,
        color: PALETTE.ink,
        margin: 0,
      });
      s.addText(c.desc, {
        x: 6.62,
        y: cy + 0.48,
        w: 6.05,
        h: 0.54,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        lineSpacingMultiple: 1.15,
        margin: 0,
      });
    });
  }

  // =========================================================================
  // SLIDE 10: UNIT ECONOMICS & IMPLEMENTATION COST
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Unit Economics & Implementation Cost Analysis",
      "At ~₹34 per 45-minute batch, VAK-GMP achieves ~78% SaaS gross margin while delivering >35x ROI over legacy MES.",
      "Sources: Google Cloud Gemini 3.8 Live Pricing (Nov 2026); Indian Pharma MSME Schedule M Upgrade Benchmarks (2025–2026).",
      10
    );

    const costRows = [
      [
        { text: "Cost Component (Per 45-Min Batch)", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Cost (INR)", options: { bold: true, fill: "0F172A", color: "FFFFFF", align: "right" } },
      ],
      [
        { text: "Active Audio In/Out (~12m w/ Proactive Audio @ $0.005/$0.018)" },
        { text: "~₹20", options: { bold: true, align: "right" } },
      ],
      [
        { text: "1FPS Optical Verification Frames ($1.00/1M tok, ~$0.002/min)" },
        { text: "~₹6", options: { bold: true, align: "right" } },
      ],
      [
        { text: "Tool Calls, Vertex AI Search, Cloud Run & Cloud SQL Storage" },
        { text: "~₹8", options: { bold: true, align: "right" } },
      ],
      [
        { text: "Total Variable Cloud Cost per Batch", options: { bold: true, fill: PALETTE.emeraldSoft, color: PALETTE.emerald } },
        { text: "~₹34 ($0.40)", options: { bold: true, fill: PALETTE.emeraldSoft, color: PALETTE.emerald, align: "right" } },
      ],
      [
        { text: "Monthly SaaS Pricing / Suite (80 batches/mo · ~78% GM)", options: { bold: true, fill: PALETTE.cobaltSoft, color: PALETTE.cobalt } },
        { text: "₹12,000 / mo", options: { bold: true, fill: PALETTE.cobaltSoft, color: PALETTE.cobalt, align: "right" } },
      ],
      [
        { text: "One-Time Hardware Retrofit (Cam + Bone-Conduction Headset)" },
        { text: "₹22,000 / suite", options: { bold: true, align: "right" } },
      ],
    ];

    s.addTable(costRows, {
      x: 0.5,
      y: 1.78,
      w: 6.65,
      colW: [4.95, 1.7],
      rowH: [0.44, 0.72, 0.72, 0.72, 0.72, 0.72, 0.72],
      fontFace: FONT,
      fontSize: 10.5,
      color: PALETTE.body,
      valign: "middle",
      border: { type: "solid", pt: 0.75, color: PALETTE.border },
      fill: "FFFFFF",
    });

    // Right: Native PptxGenJS Bar Chart + ROI Card
    addCard(s, pptx, 7.38, 1.78, 5.45, 3.32, { fill: PALETTE.card, border: PALETTE.border });
    s.addText("Annual / Remediation Cost Comparison (₹ Lakhs)", {
      x: 7.58,
      y: 1.9,
      w: 5.05,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: PALETTE.ink,
      margin: 0,
    });

    s.addChart(
      pptx.ChartType.bar,
      [
        {
          name: "INR Lakhs",
          labels: [
            "VAK-GMP (1 Suite / Yr)",
            "Single FDA 483 Fix",
            "Legacy MES Upgrade",
          ],
          values: [1.44, 75, 150],
        },
      ],
      {
        x: 7.52,
        y: 2.26,
        w: 5.15,
        h: 2.68,
        barDir: "bar",
        showLegend: false,
        showTitle: false,
        chartColors: [PALETTE.emerald, PALETTE.vermilion, PALETTE.cobalt],
        showValue: true,
        dataLabelFormatCode: "0.00",
        dataLabelPosition: "outEnd",
        dataLabelColor: PALETTE.ink,
        dataLabelFontFace: FONT,
        dataLabelFontSize: 10,
        catAxisLabelFontFace: FONT,
        catAxisLabelFontSize: 10,
        catAxisLabelColor: PALETTE.ink,
        valAxisHidden: false,
        valAxisMaxVal: 180,
        valAxisLabelFontSize: 9,
        valAxisLabelColor: PALETTE.muted,
        valGridLine: { color: PALETTE.border, style: "dash" },
        catGridLine: { style: "none" },
      }
    );

    // ROI Callout Card
    addCard(s, pptx, 7.38, 5.26, 5.45, 1.32, {
      fill: PALETTE.emeraldSoft,
      border: PALETTE.emerald,
      borderPt: 1,
    });
    s.addImage({ path: iconPath("zap-amber"), x: 7.58, y: 5.48, w: 0.44, h: 0.44 });
    s.addText(">35x Compliance ROI", {
      x: 8.12,
      y: 5.42,
      w: 4.5,
      h: 0.4,
      fontFace: FONT,
      fontSize: 20,
      bold: true,
      color: PALETTE.emerald,
      margin: 0,
    });
    s.addText(
      "₹1.44L/yr per suite vs ₹50L–₹2.5 Cr legacy MES CapEx — pays back by preventing a single batch rejection or CDSCO shutdown.",
      {
        x: 8.12,
        y: 5.84,
        w: 4.55,
        h: 0.62,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        margin: 0,
      }
    );
  }

  // =========================================================================
  // SLIDE 11: MARKET SIZING (TAM/SAM/SOM) & ROADMAP
  // =========================================================================
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      "Market Sizing (TAM / SAM / SOM) & Commercial Roadmap",
      "Bottom-up sizing across India's 10,500 pharma facilities with DoP RPTUAS subsidy-assisted GTM.",
      "Sources: IBEF (Aug 2026); Pharmexcil (Nov 2026); PIB India (Mar 2026); CDSCO Dashboard (2026); DoP RPTUAS (Mar 2026).",
      11
    );

    s.addImage({
      path: assetPath("tam_sam_som.png"),
      x: 0.5,
      y: 1.78,
      w: 6.1,
      h: 3.68,
    });

    // Bottom-left summary card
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
    addTopAccentCard(s, pptx, 6.84, 1.78, 5.99, 3.06, PALETTE.cobalt);
    s.addText("3-Phase Execution Roadmap", {
      x: 7.06,
      y: 1.98,
      w: 5.5,
      h: 0.32,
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
      const py = 2.42 + idx * 0.76;
      addPill(s, pptx, 7.06, py, 1.45, 0.54, ph.tag, {
        fill: "FFFFFF",
        border: ph.color,
        color: ph.color,
        fontSize: 10,
      });
      s.addText(ph.desc, {
        x: 8.64,
        y: py,
        w: 3.98,
        h: 0.54,
        fontFace: FONT,
        fontSize: 10.5,
        color: PALETTE.body,
        valign: "middle",
        margin: 0,
      });
    });

    // Right Bottom: Macro Tailwinds Strip
    addTopAccentCard(s, pptx, 6.84, 5.02, 5.99, 1.7, PALETTE.emerald);
    s.addText("Indian Pharma Macro Tailwinds", {
      x: 7.06,
      y: 5.18,
      w: 5.5,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12.5,
      bold: true,
      color: PALETTE.emerald,
      margin: 0,
    });

    const tailwinds = [
      { num: "$60B → $130B", label: "Domestic Market by 2030" },
      { num: "$31.12B", label: "FY26 Exports ($32–33B FY27)" },
      { num: "₹10,000 Cr", label: "Biopharma SHAKTI Outlay" },
    ];
    tailwinds.forEach((tw, idx) => {
      const tx = 7.06 + idx * 1.92;
      s.addText(tw.num, {
        x: tx,
        y: 5.58,
        w: 1.82,
        h: 0.38,
        fontFace: FONT,
        fontSize: 14,
        bold: true,
        color: PALETTE.ink,
        margin: 0,
      });
      s.addText(tw.label, {
        x: tx,
        y: 5.98,
        w: 1.82,
        h: 0.52,
        fontFace: FONT,
        fontSize: 9.8,
        color: PALETTE.muted,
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

    s.addText(
      `${CONFIG.teamName}  ·  ${CONFIG.problemStatement}  ·  Team Leader: ${CONFIG.teamLeader}`,
      {
        x: 0.8,
        y: 6.42,
        w: 11.733,
        h: 0.34,
        align: "center",
        fontFace: FONT,
        fontSize: 12,
        bold: true,
        color: "E2E8F0",
        margin: 0,
      }
    );

    s.addText(
      [
        { text: "Studio Demo Video: ", options: { color: "94A3B8", bold: false } },
        {
          text: CONFIG.demoVideoUrl,
          options: {
            hyperlink: {
              url: CONFIG.demoVideoUrl,
              tooltip: "Watch VAK-GMP Demo Video on YouTube",
            },
            color: "6EE7B7",
            bold: true,
            underline: { style: "sng" },
          },
        },
      ],
      {
        x: 0.8,
        y: 6.8,
        w: 11.733,
        h: 0.34,
        align: "center",
        fontFace: FONT,
        fontSize: 11.5,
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
