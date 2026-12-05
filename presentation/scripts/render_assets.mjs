import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const PRES_DIR = path.resolve(process.cwd(), "presentation");
const ASSETS_DIR = path.join(PRES_DIR, "assets");
const ICONS_DIR = path.join(ASSETS_DIR, "icons");

fs.mkdirSync(ASSETS_DIR, { recursive: true });
fs.mkdirSync(ICONS_DIR, { recursive: true });

function findCachedChromium() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const msPlaywrightDir = path.join(localAppData, "ms-playwright");
  if (!fs.existsSync(msPlaywrightDir)) return undefined;
  const dirs = fs
    .readdirSync(msPlaywrightDir)
    .filter((d) => d.startsWith("chromium-"))
    .sort()
    .reverse();
  for (const dir of dirs) {
    for (const sub of ["chrome-win64", "chrome-win"]) {
      const p = path.join(msPlaywrightDir, dir, sub, "chrome.exe");
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

const ICONS = {
  "mic-cobalt": {
    color: "#1E50B5",
    paths: `<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>`,
  },
  "radio-emerald": {
    color: "#0D7A5F",
    paths: `<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>`,
  },
  "eye-cobalt": {
    color: "#1E50B5",
    paths: `<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>`,
  },
  "layers-amber": {
    color: "#B45309",
    paths: `<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>`,
  },
  "shield-emerald": {
    color: "#0D7A5F",
    paths: `<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>`,
  },
  "file-vermilion": {
    color: "#B91C1C",
    paths: `<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>`,
  },
  "lock-vermilion": {
    color: "#B91C1C",
    paths: `<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`,
  },
  "cpu-cobalt": {
    color: "#1E50B5",
    paths: `<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>`,
  },
  "cloud-cobalt": {
    color: "#1E50B5",
    paths: `<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>`,
  },
  "terminal-slate": {
    color: "#0F172A",
    paths: `<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>`,
  },
  "trending-emerald": {
    color: "#0D7A5F",
    paths: `<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>`,
  },
  "zap-amber": {
    color: "#B45309",
    paths: `<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>`,
  },
};

const PROCESS_FLOW_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="420" viewBox="0 0 1220 420">
  <defs>
    <marker id="arr-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
    </marker>
    <marker id="arr-em" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0D7A5F"/>
    </marker>
    <marker id="arr-red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B91C1C"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="1220" height="420" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>

  <!-- Stage 1 -->
  <rect x="24" y="138" width="210" height="144" rx="8" fill="#FFFFFF" stroke="#1E50B5" stroke-width="1.6"/>
  <rect x="24" y="138" width="210" height="32" rx="8" fill="#EFF6FF"/>
  <rect x="24" y="162" width="210" height="8" fill="#EFF6FF"/>
  <text x="38" y="159" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#1E50B5">1. VOICE + 1FPS CAPTURE</text>
  <text x="38" y="193" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#0F172A">Cleanroom Floor Edge</text>
  <text x="38" y="216" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#334155">• Hinglish / Indic speech</text>
  <text x="38" y="236" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#334155">• 78 dB HEPA noise gate</text>
  <text x="38" y="256" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#334155">• Gemini 2.5 Flash 2D box_2d</text>

  <line x1="234" y1="210" x2="274" y2="210" stroke="#475569" stroke-width="2" marker-end="url(#arr-slate)"/>

  <!-- Stage 2 -->
  <rect x="280" y="128" width="236" height="164" rx="8" fill="#FFFFFF" stroke="#1E50B5" stroke-width="1.6"/>
  <rect x="280" y="128" width="236" height="32" rx="8" fill="#EFF6FF"/>
  <rect x="280" y="152" width="236" height="8" fill="#EFF6FF"/>
  <text x="294" y="149" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#1E50B5">2. PARALLEL ADK TOOLS</text>
  <rect x="294" y="172" width="208" height="30" rx="5" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="304" y="191" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#0F172A">erp.verify_lot(P-882 / M-104)</text>
  <rect x="294" y="210" width="208" height="30" rx="5" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="304" y="229" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#0F172A">vertex_rag.query_sop(Rev.4)</text>
  <rect x="294" y="248" width="208" height="30" rx="5" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="304" y="267" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#0F172A">scada.read_pressure(Suite 04)</text>

  <line x1="516" y1="210" x2="554" y2="210" stroke="#475569" stroke-width="2" marker-end="url(#arr-slate)"/>

  <!-- Stage 3: Decision Diamond -->
  <polygon points="642,126 728,210 642,294 556,210" fill="#FFFBEB" stroke="#B45309" stroke-width="2"/>
  <text x="642" y="198" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#B45309">3. POLICY</text>
  <text x="642" y="215" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#B45309">GATEWAY</text>
  <text x="642" y="233" text-anchor="middle" font-family="Consolas, monospace" font-size="10" fill="#78350F">Python Callback</text>

  <!-- Green Path (Top) -->
  <path d="M 642 126 L 642 78 L 766 78" fill="none" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#arr-em)"/>
  <rect x="654" y="54" width="102" height="20" rx="4" fill="#ECFDF5"/>
  <text x="705" y="68" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" font-weight="700" fill="#0D7A5F">IN-SPEC (P-882)</text>

  <!-- 4A -->
  <rect x="772" y="24" width="194" height="108" rx="8" fill="#FFFFFF" stroke="#0D7A5F" stroke-width="1.6"/>
  <rect x="772" y="24" width="194" height="28" rx="8" fill="#ECFDF5"/>
  <rect x="772" y="44" width="194" height="8" fill="#ECFDF5"/>
  <text x="784" y="42" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#0D7A5F">4A. READ-BACK LOCK</text>
  <text x="784" y="72" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#0F172A">Lot P-882 · 12.40 kg</text>
  <text x="784" y="92" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Agent reads back values</text>
  <text x="784" y="110" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Operator confirms aloud</text>

  <line x1="966" y1="78" x2="998" y2="78" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#arr-em)"/>

  <!-- 5A -->
  <rect x="1004" y="24" width="192" height="108" rx="8" fill="#ECFDF5" stroke="#0D7A5F" stroke-width="1.8"/>
  <text x="1018" y="48" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#0D7A5F">5A. ALCOA+ SEAL</text>
  <text x="1018" y="72" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">eBMR Step Committed</text>
  <text x="1018" y="94" font-family="Consolas, monospace" font-size="10" fill="#0D7A5F">_EBMR_WRITE_LOCK · SHA-256</text>
  <text x="1018" y="113" font-family="Consolas, monospace" font-size="10.5" fill="#334155">CONTEMPORANEOUS Δ 10.5 ms</text>

  <!-- Red Path (Bottom) -->
  <path d="M 642 294 L 642 336 L 766 336" fill="none" stroke="#B91C1C" stroke-width="2.2" marker-end="url(#arr-red)"/>
  <rect x="649" y="342" width="112" height="20" rx="4" fill="#FEF2F2"/>
  <text x="705" y="356" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10" font-weight="700" fill="#B91C1C">M-104 / 12.0 Pa BREACH</text>

  <!-- 4B -->
  <rect x="772" y="268" width="194" height="128" rx="8" fill="#FFFFFF" stroke="#B91C1C" stroke-width="1.6"/>
  <rect x="772" y="268" width="194" height="28" rx="8" fill="#FEF2F2"/>
  <rect x="772" y="288" width="194" height="8" fill="#FEF2F2"/>
  <text x="784" y="286" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#B91C1C">4B. HARD BLOCK + OOS</text>
  <text x="784" y="316" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#B91C1C">DB Write Denied</text>
  <text x="784" y="336" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Batch locked in QA_HOLD</text>
  <text x="784" y="355" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Auto-drafts DEV-2026-0891</text>
  <text x="784" y="374" font-family="Consolas, monospace" font-size="10" fill="#64748B">Sch M Cl. 11.4 · 21 CFR 211</text>

  <line x1="966" y1="336" x2="998" y2="336" stroke="#B91C1C" stroke-width="2.2" marker-end="url(#arr-red)"/>

  <!-- 5B -->
  <rect x="1004" y="268" width="192" height="128" rx="8" fill="#FFFFFF" stroke="#0D7A5F" stroke-width="1.6"/>
  <rect x="1004" y="268" width="192" height="28" rx="8" fill="#EFF6FF"/>
  <rect x="1004" y="288" width="192" height="8" fill="#EFF6FF"/>
  <text x="1016" y="286" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#1E50B5">5B. QA GATE &amp; SWAP</text>
  <text x="1016" y="316" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="#0F172A">Ed25519 PIN #4029</text>
  <text x="1016" y="336" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Swap Lot M-104 → M-112</text>
  <text x="1016" y="355" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">HVAC restored ≥ 15.0 Pa</text>
  <text x="1016" y="374" font-family="Consolas, monospace" font-size="9.5" font-weight="700" fill="#0D7A5F">_EBMR_WRITE_LOCK · SHA-256</text>
</svg>
`;

const ARCHITECTURE_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="1220" height="480" viewBox="0 0 1220 480">
  <defs>
    <marker id="arw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1E50B5"/>
    </marker>
    <marker id="arw-em" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0D7A5F"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="1220" height="480" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>

  <!-- Zone 1: Cleanroom Edge -->
  <rect x="20" y="24" width="236" height="432" rx="8" fill="#0D100F" stroke="#252C29" stroke-width="1.5"/>
  <text x="36" y="52" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#6EE7B7">1. CLEANROOM EDGE</text>
  <text x="36" y="70" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">Next.js Standalone · Cloud Run</text>

  <rect x="36" y="96" width="204" height="86" rx="6" fill="#161B19" stroke="#2D3733"/>
  <text x="48" y="120" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#F1F4F2">Web Audio AudioWorklet</text>
  <text x="48" y="142" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">Hinglish + 78 dB HEPA gate</text>
  <text x="48" y="162" font-family="Consolas, monospace" font-size="10.5" fill="#93C5FD">16 kHz PCM In / 24 kHz Out</text>

  <rect x="36" y="198" width="204" height="86" rx="6" fill="#161B19" stroke="#2D3733"/>
  <text x="48" y="222" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#F1F4F2">Preloaded Clips + Webcam</text>
  <text x="48" y="244" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">Zero-black-screen viewport</text>
  <text x="48" y="264" font-family="Consolas, monospace" font-size="10.5" fill="#6EE7B7">1.0 FPS Base64 JPEG Stream</text>

  <rect x="36" y="300" width="204" height="132" rx="6" fill="#161B19" stroke="#2D3733"/>
  <text x="48" y="324" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#F1F4F2">/api/runtime-config UI</text>
  <text x="48" y="346" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">• Dynamic WSS discovery</text>
  <text x="48" y="366" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">• Live 2D box_2d reticle HUD</text>
  <text x="48" y="386" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#94A3B8">• Ed25519 QA Hold Drawer</text>
  <text x="48" y="410" font-family="Consolas, monospace" font-size="10.5" fill="#FCD34D">Zero-touch cleanroom UI</text>

  <!-- Connector 1 -> 2 -->
  <line x1="256" y1="220" x2="320" y2="220" stroke="#1E50B5" stroke-width="2.2" marker-end="url(#arw)"/>
  <line x1="320" y1="250" x2="256" y2="250" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#arw-em)"/>
  <rect x="261" y="188" width="56" height="24" rx="4" fill="#EFF6FF" stroke="#BFDBFE"/>
  <text x="289" y="204" text-anchor="middle" font-family="Consolas, monospace" font-size="9.5" font-weight="700" fill="#1E50B5">WSS/TLS</text>
  <rect x="261" y="258" width="56" height="24" rx="4" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="289" y="274" text-anchor="middle" font-family="Consolas, monospace" font-size="9.5" font-weight="700" fill="#0D7A5F">24kHz</text>

  <!-- Zone 2: Cloud Run ADK Streaming Engine -->
  <rect x="326" y="24" width="276" height="432" rx="8" fill="#FFFFFF" stroke="#1E50B5" stroke-width="1.8"/>
  <rect x="326" y="24" width="276" height="44" rx="8" fill="#EFF6FF"/>
  <rect x="326" y="56" width="276" height="12" fill="#EFF6FF"/>
  <text x="340" y="46" font-family="Consolas, monospace" font-size="10.5" font-weight="700" fill="#1E50B5">2. CLOUD RUN · ADK ENGINE</text>
  <text x="340" y="62" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#475569">--session-affinity · --max-instances=1</text>

  <rect x="342" y="84" width="244" height="122" rx="6" fill="#EFF6FF" stroke="#93C5FD" stroke-width="1.4"/>
  <text x="356" y="108" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#1E50B5">Gemini 3.8 Live API</text>
  <text x="356" y="128" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Native Hinglish Audio (849 ms p50)</text>
  <text x="356" y="147" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• 78 dB Proactive Noise Gate</text>
  <text x="356" y="166" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Thought-filtered transcript emit</text>
  <text x="356" y="190" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#1E50B5">bidiGenerateContent + Barge-In</text>

  <rect x="342" y="218" width="244" height="106" rx="6" fill="#ECFDF5" stroke="#0D7A5F" stroke-width="1.4"/>
  <text x="356" y="242" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#0D7A5F">Gemini 2.5 Flash Sidecar</text>
  <text x="356" y="262" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Parallel non-blocking async task</text>
  <text x="356" y="281" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Dynamic 2D box_2d [0..1000]</text>
  <text x="356" y="302" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#0D7A5F">Zero audio stream blocking</text>

  <rect x="342" y="336" width="244" height="102" rx="6" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="356" y="360" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#0F172A">FastAPI + google-adk</text>
  <text x="356" y="381" font-family="Consolas, monospace" font-size="10.5" fill="#334155">runner.run_live(LiveRequestQueue)</text>
  <text x="356" y="401" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Parallel tool execution fan-out</text>
  <text x="356" y="421" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#B45309">MAX_LIVE_SESSION_SECONDS = 300</text>

  <!-- Connector 2 -> 3 -->
  <line x1="602" y1="230" x2="646" y2="230" stroke="#1E50B5" stroke-width="2.2" marker-end="url(#arw)"/>
  <text x="624" y="218" text-anchor="middle" font-family="Consolas, monospace" font-size="9" font-weight="700" fill="#1E50B5">ADK</text>

  <!-- Zone 3: Deterministic Governance & RAG -->
  <rect x="652" y="24" width="256" height="432" rx="8" fill="#FFFFFF" stroke="#B45309" stroke-width="1.8"/>
  <rect x="652" y="24" width="256" height="44" rx="8" fill="#FFFBEB"/>
  <rect x="652" y="56" width="256" height="12" fill="#FFFBEB"/>
  <text x="668" y="46" font-family="Consolas, monospace" font-size="10.5" font-weight="700" fill="#B45309">3. GOVERNANCE &amp; RAG</text>
  <text x="668" y="62" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#78350F">Deterministic Code Outside LLM</text>

  <rect x="668" y="84" width="224" height="140" rx="6" fill="#FEF2F2" stroke="#B91C1C" stroke-width="1.5"/>
  <text x="682" y="108" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#B91C1C">ADK Policy Gateway</text>
  <text x="682" y="127" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#991B1B">before_tool_callback + _WRITE_LOCK</text>
  <text x="682" y="148" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Blocks M-104 (40 ms intercept)</text>
  <text x="682" y="168" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Blocks pressure &lt; 15.0 Pa</text>
  <text x="682" y="188" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Enforces spoken read-back</text>
  <text x="682" y="208" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• Targets Step 03 QA_HOLD</text>

  <rect x="668" y="236" width="224" height="100" rx="6" fill="#ECFDF5" stroke="#0D7A5F" stroke-width="1.4"/>
  <text x="682" y="260" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#0D7A5F">Live Vertex AI Search</text>
  <text x="682" y="280" font-family="Consolas, monospace" font-size="10" fill="#1E293B">gs://vak-gmp-sops-demo/*.pdf</text>
  <text x="682" y="300" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">Cross-lingual Hindi grounding</text>
  <text x="682" y="320" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#0D7A5F">Pins Rev.4 · Rejects Rev.3</text>

  <rect x="668" y="348" width="224" height="90" rx="6" fill="#EFF6FF" stroke="#1E50B5" stroke-width="1.4"/>
  <text x="682" y="372" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#1E50B5">21 CFR Part 11 Crypto</text>
  <text x="682" y="392" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">Ed25519 Dual-Witness (#QA-402)</text>
  <text x="682" y="414" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#1E50B5">PIN 4029 Re-Auth + SHA-256</text>

  <!-- Connector 3 -> 4 -->
  <line x1="908" y1="230" x2="952" y2="230" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#arw-em)"/>
  <text x="930" y="218" text-anchor="middle" font-family="Consolas, monospace" font-size="9" font-weight="700" fill="#0D7A5F">SQL/REST</text>

  <!-- Zone 4: System of Record & Adapters -->
  <rect x="958" y="24" width="242" height="432" rx="8" fill="#FFFFFF" stroke="#0D7A5F" stroke-width="1.8"/>
  <rect x="958" y="24" width="242" height="44" rx="8" fill="#ECFDF5"/>
  <rect x="958" y="56" width="242" height="12" fill="#ECFDF5"/>
  <text x="972" y="46" font-family="Consolas, monospace" font-size="10.5" font-weight="700" fill="#0D7A5F">4. SYSTEM OF RECORD</text>
  <text x="972" y="62" font-family="Segoe UI, Arial, sans-serif" font-size="10" fill="#065F46">21 CFR Part 11 · Schedule M</text>

  <rect x="972" y="84" width="214" height="96" rx="6" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="984" y="108" font-family="Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="#0F172A">SQLite Async Ledger</text>
  <text x="984" y="128" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">aiosqlite SHA-256 hash chain</text>
  <text x="984" y="148" font-family="Consolas, monospace" font-size="10" fill="#0D7A5F">ALCOA+ Commit: 10.5 ms p50</text>
  <text x="984" y="166" font-family="Consolas, monospace" font-size="10" fill="#B91C1C">/simulate-tamper Proof</text>

  <rect x="972" y="192" width="214" height="114" rx="6" fill="#F8FAFC" stroke="#CBD5E1"/>
  <text x="984" y="216" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">SAP/LIMS &amp; OPC-UA</text>
  <text x="984" y="236" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">Decoupled ERP lots (P-882,</text>
  <text x="984" y="254" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">M-104 quarantined, M-112)</text>
  <text x="984" y="274" font-family="Consolas, monospace" font-size="9.5" fill="#1E50B5">ns=2;s=Suite04.DiffPressurePa</text>
  <text x="984" y="292" font-family="Consolas, monospace" font-size="9.5" fill="#0D7A5F">Adapter Query: 10.5 ms p50</text>

  <rect x="972" y="318" width="214" height="120" rx="6" fill="#EFF6FF" stroke="#1E50B5"/>
  <text x="984" y="342" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#1E50B5">Benchmarks &amp; Audit API</text>
  <text x="984" y="362" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• GET /api/benchmarks p50/p95</text>
  <text x="984" y="382" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• POST /authorize Ed25519</text>
  <text x="984" y="402" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#1E293B">• 21 CFR Part 11 JSON Export</text>
  <text x="984" y="422" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#0D7A5F">14/14 Pytest Verified</text>
</svg>
`;

const AGENT_LOOP_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="560" height="480" viewBox="0 0 560 480">
  <defs>
    <marker id="lp-cb" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#1E50B5"/>
    </marker>
    <marker id="lp-am" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#B45309"/>
    </marker>
    <marker id="lp-em" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0D7A5F"/>
    </marker>
  </defs>
  <rect x="0" y="0" width="560" height="480" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>

  <!-- Center Telemetry Hub -->
  <rect x="172" y="196" width="216" height="88" rx="8" fill="#0D100F" stroke="#252C29" stroke-width="1.5"/>
  <text x="280" y="220" text-anchor="middle" font-family="Consolas, monospace" font-size="10.5" font-weight="700" fill="#6EE7B7">CLOUD RUN · DUAL GEMINI</text>
  <text x="280" y="246" text-anchor="middle" font-family="Consolas, monospace" font-size="17" font-weight="700" fill="#FFFFFF">849 ms p50 TTFA</text>
  <text x="280" y="268" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="10.5" fill="#94A3B8">3.8 Live Audio + 2.5 Flash Vision</text>

  <!-- State 1: Top Left -->
  <rect x="24" y="24" width="224" height="126" rx="8" fill="#FFFFFF" stroke="#1E50B5" stroke-width="1.6"/>
  <rect x="24" y="24" width="224" height="28" rx="8" fill="#EFF6FF"/>
  <rect x="24" y="44" width="224" height="8" fill="#EFF6FF"/>
  <text x="38" y="42" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#1E50B5">01 · DUAL-MODEL INPUT</text>
  <text x="38" y="72" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">Voice + 2.5 Flash Vision</text>
  <text x="38" y="94" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• 78 dB HEPA noise gate</text>
  <text x="38" y="114" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Parallel 2D box_2d boxes</text>
  <text x="38" y="134" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Hinglish entity extraction</text>

  <!-- Arrow 1 -> 2 -->
  <line x1="248" y1="87" x2="304" y2="87" stroke="#1E50B5" stroke-width="2.2" marker-end="url(#lp-cb)"/>

  <!-- State 2: Top Right -->
  <rect x="312" y="24" width="224" height="126" rx="8" fill="#FFFFFF" stroke="#1E50B5" stroke-width="1.6"/>
  <rect x="312" y="24" width="224" height="28" rx="8" fill="#EFF6FF"/>
  <rect x="312" y="44" width="224" height="8" fill="#EFF6FF"/>
  <text x="326" y="42" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#1E50B5">02 · PARALLEL TOOLS</text>
  <text x="326" y="72" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">Async ADK Fan-Out</text>
  <text x="326" y="94" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• ERP lot &amp; expiry lookup</text>
  <text x="326" y="114" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Vertex AI SOP Rev.4 RAG</text>
  <text x="326" y="134" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• SCADA cleanroom pressure</text>

  <!-- Arrow 2 -> 3 -->
  <line x1="424" y1="150" x2="424" y2="322" stroke="#B45309" stroke-width="2.2" marker-end="url(#lp-am)"/>

  <!-- State 3: Bottom Right -->
  <rect x="312" y="330" width="224" height="126" rx="8" fill="#FFFFFF" stroke="#B91C1C" stroke-width="1.6"/>
  <rect x="312" y="330" width="224" height="28" rx="8" fill="#FEF2F2"/>
  <rect x="312" y="350" width="224" height="8" fill="#FEF2F2"/>
  <text x="326" y="348" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#B91C1C">03 · POLICY CALLBACK</text>
  <text x="326" y="378" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">before_tool_callback</text>
  <text x="326" y="400" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Rejects quarantined lots</text>
  <text x="326" y="420" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Rejects ΔP &lt; 15.0 Pa</text>
  <text x="326" y="440" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• Triggers QA_HOLD + OOS</text>

  <!-- Arrow 3 -> 4 -->
  <line x1="312" y1="393" x2="256" y2="393" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#lp-em)"/>

  <!-- State 4: Bottom Left -->
  <rect x="24" y="330" width="224" height="126" rx="8" fill="#FFFFFF" stroke="#0D7A5F" stroke-width="1.6"/>
  <rect x="24" y="330" width="224" height="28" rx="8" fill="#ECFDF5"/>
  <rect x="24" y="350" width="224" height="8" fill="#ECFDF5"/>
  <text x="38" y="348" font-family="Consolas, monospace" font-size="11" font-weight="700" fill="#0D7A5F">04 · READ-BACK &amp; SEAL</text>
  <text x="38" y="378" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">ALCOA+ Commit + Ed25519</text>
  <text x="38" y="400" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• _EBMR_WRITE_LOCK mutex</text>
  <text x="38" y="420" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• SHA-256 chain (10.5 ms)</text>
  <text x="38" y="440" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#334155">• PIN #4029 Dual-Witness</text>

  <!-- Arrow 4 -> 1 -->
  <line x1="136" y1="330" x2="136" y2="158" stroke="#0D7A5F" stroke-width="2.2" marker-end="url(#lp-em)"/>
</svg>
`;

const TAM_SAM_SOM_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="580" height="350" viewBox="0 0 580 350">
  <rect x="0" y="0" width="580" height="350" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>

  <!-- Outer TAM Tier -->
  <rect x="24" y="20" width="532" height="310" rx="12" fill="#EFF6FF" stroke="#1E50B5" stroke-width="1.6"/>
  <text x="42" y="48" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#1E50B5">TAM · TOTAL ADDRESSABLE MARKET</text>
  <text x="538" y="48" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#1E50B5">₹1,890 Cr / yr (~$220M)</text>
  <text x="42" y="70" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#1E293B">~10,500 Indian pharma plants × ~10 cleanroom suites avg × ₹1.8L / yr</text>

  <!-- Middle SAM Tier -->
  <rect x="46" y="96" width="488" height="214" rx="10" fill="#FFFBEB" stroke="#B45309" stroke-width="1.6"/>
  <text x="64" y="124" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#B45309">SAM · SERVICEABLE ADDRESSABLE</text>
  <text x="516" y="124" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#B45309">₹765 Cr / yr (~$89M)</text>
  <text x="64" y="146" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#1E293B">~4,800+ Schedule M non-compliant MSMEs &amp; export sterile blocks</text>

  <!-- Inner SOM Tier -->
  <rect x="68" y="174" width="444" height="114" rx="8" fill="#ECFDF5" stroke="#0D7A5F" stroke-width="2"/>
  <text x="86" y="204" font-family="Consolas, monospace" font-size="11.5" font-weight="700" fill="#0D7A5F">SOM · YR 1–2 TARGET</text>
  <text x="494" y="206" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="#0D7A5F">₹18 Cr ARR (~$2.1M)</text>
  <text x="86" y="232" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#0F172A">100 MSME Plants · 1,500 Cleanroom Suites</text>
  <text x="86" y="254" font-family="Segoe UI, Arial, sans-serif" font-size="11.5" fill="#334155">Baddi, Ahmedabad &amp; Hyderabad hubs · Co-funded via DoP RPTUAS</text>
</svg>
`;

async function renderSvgToPng(page, svgMarkup, outPath, width, height) {
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<!DOCTYPE html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;">${svgMarkup}</body></html>`
  );
  await page.screenshot({
    path: outPath,
    omitBackground: true,
    clip: { x: 0, y: 0, width, height },
  });
}

async function main() {
  const executablePath = findCachedChromium();
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    for (const [name, def] of Object.entries(ICONS)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${def.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${def.paths}</svg>`;
      await renderSvgToPng(
        page,
        svg,
        path.join(ICONS_DIR, `${name}.png`),
        48,
        48
      );
    }

    await renderSvgToPng(
      page,
      PROCESS_FLOW_SVG,
      path.join(ASSETS_DIR, "process_flow.png"),
      1220,
      420
    );
    await renderSvgToPng(
      page,
      ARCHITECTURE_SVG,
      path.join(ASSETS_DIR, "architecture.png"),
      1220,
      480
    );
    await renderSvgToPng(
      page,
      AGENT_LOOP_SVG,
      path.join(ASSETS_DIR, "agent_loop.png"),
      560,
      480
    );
    await renderSvgToPng(
      page,
      TAM_SAM_SOM_SVG,
      path.join(ASSETS_DIR, "tam_sam_som.png"),
      580,
      350
    );

    console.log("[OK] Rendered 12 icons and 4 high-DPI (3x) vector diagrams.");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
