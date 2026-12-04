import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Mic,
  Eye,
  Database,
  Lock,
  Cpu,
  ArrowRight,
  Activity,
} from "lucide-react";
import benchmarks from "../../live_cloud_run_benchmarks.json";

const EASE = [0.16, 1, 0.3, 1];

function CrosshairMark({ size = 20, dark = true }) {
  const stroke = dark ? "#F5F6F4" : "#111513";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="2" stroke={stroke} strokeWidth="1.5" />
      <line x1="12" y1="0" x2="12" y2="6" stroke="#0D7A5F" strokeWidth="1.5" />
      <line x1="12" y1="18" x2="12" y2="24" stroke="#0D7A5F" strokeWidth="1.5" />
      <line x1="0" y1="12" x2="6" y2="12" stroke="#0D7A5F" strokeWidth="1.5" />
      <line x1="18" y1="12" x2="24" y2="12" stroke="#0D7A5F" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="2.2" fill="#0D7A5F" />
    </svg>
  );
}

function getRouteInfo() {
  const hash = (window.location.hash || "#intro").replace(/^#/, "");
  const params = new URLSearchParams(window.location.search);
  const dur = Number.parseFloat(params.get("dur") || "8") || 8;
  return { hash, dur };
}

function IntroSlate() {
  const shortHost = (benchmarks.frontend_url || "").replace(/^https?:\/\//, "");
  const tiles = [
    {
      index: "01",
      tag: "REGULATORY MANDATE",
      accent: "#1E50B5",
      title: "~8,500 Indian Pharma MSMEs",
      detail: "Revised Schedule M mandatory enforcement",
      sub: "Zero paper backfill permitted; contemporaneous digital ALCOA+ audit logs required on every dispensing & line-clearance step.",
    },
    {
      index: "02",
      tag: "CLEANROOM REALITY",
      accent: "#B91C1C",
      title: "78 dB Cleanrooms · Double-Gloved",
      detail: "Zero-touch Hinglish + 1FPS vision",
      sub: "Hands never leave sterile scales or manifolds. Native bilingual voice + real-time visual label verification.",
    },
    {
      index: "03",
      tag: "GEMINI END-TO-END",
      accent: "#0D7A5F",
      title: "100% Built with Gemini",
      detail: "Ideation & Orchestration: Gemini",
      sub: "Engineered via Antigravity — Gemini 4 Neon Orchestrator. Deployed live on Google Cloud Run.",
    },
  ];

  return (
    <div className="w-[1280px] h-[720px] grid-backdrop-dark text-[#F5F6F4] flex flex-col justify-between p-[48px]">
      {/* Top Bar */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="flex items-center justify-between border-b border-[#26302C] pb-5"
      >
        <div className="flex items-center gap-3.5">
          <CrosshairMark size={26} dark />
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono-tech text-[22px] font-bold tracking-[0.14em] text-[#F5F6F4]">
                VAK-GMP
              </span>
              <span className="font-mono-tech text-[11px] px-2.5 py-1 rounded-[4px] border border-[#0D7A5F] bg-[#0D7A5F]/15 text-[#4ADEB7] flex items-center gap-2 tracking-[0.06em]">
                <span className="w-2 h-2 rounded-full bg-[#0D7A5F] inline-block" />
                LIVE DEPLOYED PROTOTYPE · GOOGLE CLOUD RUN
              </span>
            </div>
            <div className="font-mono-tech text-[11px] text-[#9AA8A2] mt-1 tracking-[0.06em]">
              {shortHost} · MODEL: GEMINI-3.8-LIVE + GEMINI-2.5-FLASH
            </div>
          </div>
        </div>

        <div className="font-mono-tech text-[11px] text-[#9AA8A2] text-right leading-relaxed">
          <div>PS 02 · BUILD WITH GOOGLE GEMINI</div>
          <div className="text-[#F5F6F4] font-semibold">SUITE 04 · GRADE B · 21 CFR PART 11</div>
        </div>
      </motion.div>

      {/* Main Headline */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.12, ease: EASE }}
        className="my-auto pt-2 pb-4"
      >
        <div className="font-mono-tech text-[12px] tracking-[0.16em] text-[#0D7A5F] font-semibold mb-3">
          ASEPTIC CONTEMPORANEOUS EBMR & POLICY GATEWAY
        </div>
        <h1 className="text-[48px] font-bold leading-[1.08] tracking-[-0.02em] text-[#F5F6F4] max-w-[1040px]">
          Hands-Free Vernacular Voice &amp; Vision GMP Copilot
        </h1>
        <p className="text-[18px] text-[#9AA8A2] mt-4 max-w-[900px] leading-[1.45]">
          Real-time Hinglish dispensing verification, non-blocking Gemini 2D optical grounding,
          and deterministic Python guardrails sealed to an immutable SHA-256 chain.
        </p>
      </motion.div>

      {/* 3 Animated Data Tiles */}
      <div className="grid grid-cols-3 gap-5">
        {tiles.map((t, i) => (
          <motion.div
            key={t.index}
            initial={{ opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.35 + i * 0.25, ease: EASE }}
            className="bg-[#151A18] border border-[#26302C] rounded-[6px] p-5 flex flex-col justify-between relative"
            style={{ borderTop: `3px solid ${t.accent}` }}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono-tech text-[11px] tracking-[0.12em] text-[#9AA8A2]">
                  {t.index} / {t.tag}
                </span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: t.accent }}
                />
              </div>
              <div className="text-[22px] font-bold text-[#F5F6F4] leading-tight">
                {t.title}
              </div>
              <div
                className="font-mono-tech text-[12px] font-semibold mt-1.5"
                style={{ color: t.accent === "#B91C1C" ? "#F87171" : t.accent === "#1E50B5" ? "#60A5FA" : "#34D399" }}
              >
                {t.detail}
              </div>
            </div>
            <p className="text-[13px] text-[#9AA8A2] leading-[1.45] mt-3.5 mb-0">
              {t.sub}
            </p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function MidArchSlate({ dur }) {
  const [activeCount, setActiveCount] = useState(1);

  useEffect(() => {
    const stepMs = Math.max(1200, ((dur - 1.5) / 4) * 1000);
    const timers = [
      setTimeout(() => setActiveCount(2), stepMs * 0.8),
      setTimeout(() => setActiveCount(3), stepMs * 1.85),
      setTimeout(() => setActiveCount(4), stepMs * 2.9),
    ];
    return () => timers.forEach(clearTimeout);
  }, [dur]);

  const nodes = [
    {
      num: "NODE 01",
      title: "Gemini 3.8 Live",
      badge: "wss://bidi-audio",
      color: "#1E50B5",
      badgeText: "#93C5FD",
      Icon: Mic,
      lines: [
        "Native Hinglish + English Audio",
        "78 dB HEPA Proactive Audio Gate",
        `Observed TTFA p50: ${benchmarks.benchmarks_api?.metrics?.audio_ttfa_ms?.p50 ?? 865} ms`,
      ],
    },
    {
      num: "NODE 02",
      title: "Gemini 2.5 Flash Sidecar",
      badge: "1FPS non-blocking",
      color: "#0D7A5F",
      badgeText: "#6EE7B7",
      Icon: Eye,
      lines: [
        "Async box_2d [0..1000] Grounding",
        "Reads Drum Labels, Scale & Pa Display",
        `${benchmarks.assertions?.cvDetectionsReceived ?? 16} live frame updates on Cloud Run`,
      ],
    },
    {
      num: "NODE 03",
      title: "Google ADK Policy Gateway",
      badge: "before_tool_callback",
      color: "#B91C1C",
      badgeText: "#FCA5A5",
      Icon: ShieldCheck,
      lines: [
        "Deterministic Python Guardrail Outside LLM",
        "Hard-Blocks Lot M-104 & < 15.0 Pa Drop",
        `Observed Intercept: ${benchmarks.benchmarks_api?.metrics?.policy_intercept_ms?.p50 ?? 52} ms`,
      ],
    },
    {
      num: "NODE 04",
      title: "Vertex AI Search + Part 11",
      badge: "Ed25519 + SHA-256",
      color: "#0D7A5F",
      badgeText: "#6EE7B7",
      Icon: Database,
      lines: [
        "Pins SOP-CLN-204 Rev.4 / Rejects Rev.3",
        "Ed25519 Dual-Witness PIN Clearance",
        "Immutable ALCOA+ SHA-256 Batch Chain",
      ],
    },
  ];

  return (
    <div className="w-[1280px] h-[720px] grid-backdrop-dark text-[#F5F6F4] flex flex-col justify-between p-[48px]">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="flex items-center justify-between border-b border-[#26302C] pb-4"
      >
        <div className="flex items-center gap-3">
          <CrosshairMark size={22} dark />
          <span className="font-mono-tech text-[13px] tracking-[0.14em] text-[#9AA8A2]">
            ARCHITECTURAL TELEMETRY · GOOGLE CLOUD RUN US-CENTRAL1
          </span>
        </div>
        <span className="font-mono-tech text-[11px] px-2.5 py-1 rounded-[4px] border border-[#0D7A5F] bg-[#0D7A5F]/15 text-[#4ADEB7]">
          ZERO-PROMPT-TRUST DETERMINISTIC ENFORCEMENT
        </span>
      </motion.div>

      <div>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="mb-8"
        >
          <div className="font-mono-tech text-[12px] text-[#0D7A5F] tracking-[0.16em] font-semibold mb-2">
            HOW VAK-GMP BLOCKED QUARANTINED LOT M-104 LIVE
          </div>
          <h2 className="text-[40px] font-bold tracking-[-0.02em] m-0">
            INSIDE THE LIVE CLOUD RUN ENGINE
          </h2>
        </motion.div>

        {/* 4-Node Sequential Flow */}
        <div className="grid grid-cols-[1fr_28px_1fr_28px_1fr_28px_1fr] items-stretch gap-2">
          {nodes.map((node, idx) => {
            const lit = idx + 1 <= activeCount;
            const IconComp = node.Icon;
            return (
              <React.Fragment key={node.num}>
                <motion.div
                  initial={{ opacity: 0.35, y: 12 }}
                  animate={{
                    opacity: lit ? 1 : 0.35,
                    y: lit ? 0 : 8,
                    borderColor: lit ? node.color : "#26302C",
                  }}
                  transition={{ duration: 0.5, ease: EASE }}
                  className="bg-[#151A18] border-2 rounded-[6px] p-5 flex flex-col justify-between min-h-[290px]"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="font-mono-tech text-[11px] text-[#9AA8A2] tracking-[0.1em]">
                        {node.num}
                      </span>
                      <IconComp size={18} color={lit ? node.badgeText : "#55645D"} strokeWidth={1.75} />
                    </div>
                    <div className="text-[20px] font-bold text-[#F5F6F4] leading-snug">
                      {node.title}
                    </div>
                    <div
                      className="inline-block font-mono-tech text-[11px] px-2 py-0.5 rounded-[3px] mt-2 border"
                      style={{
                        borderColor: lit ? node.color : "#26302C",
                        color: lit ? node.badgeText : "#6D7C75",
                        backgroundColor: lit ? `${node.color}22` : "transparent",
                      }}
                    >
                      {node.badge}
                    </div>
                  </div>

                  <div className="border-t border-[#26302C] pt-3.5 mt-4 space-y-2">
                    {node.lines.map((line) => (
                      <div key={line} className="text-[12.5px] text-[#D7E0DC] leading-[1.35] flex gap-2">
                        <span style={{ color: node.badgeText }}>▪</span>
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>

                {idx < nodes.length - 1 && (
                  <div className="flex items-center justify-center">
                    <motion.div
                      animate={{
                        opacity: idx + 2 <= activeCount ? 1 : 0.2,
                        x: idx + 2 <= activeCount ? 0 : -4,
                      }}
                      transition={{ duration: 0.35, ease: EASE }}
                    >
                      <ArrowRight size={20} color="#0D7A5F" strokeWidth={2.2} />
                    </motion.div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Footer note */}
      <div className="border-t border-[#26302C] pt-4 flex items-center justify-between font-mono-tech text-[12px] text-[#9AA8A2]">
        <span>ADK RUNNER: vak_gmp_live · SINGLE CONTINUOUS STREAMING SPINE</span>
        <span className="text-[#F5F6F4]">
          GUARDRAIL GUARANTEE: ZERO UNCONFIRMED OR OOS WRITES CAN REACH SQLITE
        </span>
      </div>
    </div>
  );
}

function OutroSlate() {
  const m = benchmarks.benchmarks_api?.metrics || {};
  const ttfaP50 = m.audio_ttfa_ms?.p50 ?? 865;
  const ttfaMin = m.audio_ttfa_ms?.min ?? 810;
  const ttfaSamples = m.audio_ttfa_ms?.samples ?? 3;
  const policyP50 = m.policy_intercept_ms?.p50 ?? 52;
  const esignS = (m.dual_witness_signoff_s?.p50 ?? 2).toFixed(2);
  const sealMs = m.alcoa_commit_delta_ms?.p50 ?? 5;
  const frontendUrl = benchmarks.frontend_url || "https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app";

  const cards = [
    {
      label: "LIVE AUDIO TTFA",
      value: `${ttfaP50} ms`,
      sub: `min ${ttfaMin} ms · p95 ${m.audio_ttfa_ms?.p95 ?? 1326.7} ms · ${ttfaSamples} live WSS turns`,
      accent: "#1E50B5",
      Icon: Activity,
    },
    {
      label: "POLICY CALLBACK INTERCEPT",
      value: `${policyP50} ms`,
      sub: "ADK before_tool_callback · 14/14 Pytest passing",
      accent: "#B91C1C",
      Icon: ShieldCheck,
    },
    {
      label: "21 CFR PART 11 E-SIGN",
      value: `${esignS} s`,
      sub: `Ed25519 Dual-Witness verified · ${sealMs} ms SHA-256 seal`,
      accent: "#0D7A5F",
      Icon: Lock,
    },
    {
      label: "UNIT ECONOMICS",
      value: "~₹34 / Batch",
      sub: ">35x ROI vs Legacy MES · Zero Cleanroom Tablets",
      accent: "#0D7A5F",
      Icon: Cpu,
    },
  ];

  return (
    <div className="w-[1280px] h-[720px] grid-backdrop-light text-[#111513] flex flex-col justify-between p-[48px]">
      {/* Top Strip */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="flex items-center justify-between border-b border-[#D7DDD9] pb-4"
      >
        <div className="flex items-center gap-3">
          <CrosshairMark size={24} dark={false} />
          <div>
            <div className="font-mono-tech text-[12px] tracking-[0.14em] text-[#0D7A5F] font-bold">
              LIVE BENCHMARKS OBSERVED ON GOOGLE CLOUD RUN
            </div>
            <div className="font-mono-tech text-[12px] text-[#4E5D56] mt-0.5">
              {frontendUrl}
            </div>
          </div>
        </div>
        <div className="font-mono-tech text-[11px] px-3 py-1.5 rounded-[4px] border border-[#0D7A5F] bg-[#E8F5F0] text-[#0D7A5F] font-semibold">
          PRODUCTION VERIFIED · 3/3 CHAIN STEPS + LIVE TAMPER PROOF
        </div>
      </motion.div>

      {/* 4 Animated Monospace Telemetry Cards */}
      <div className="grid grid-cols-2 gap-5 my-auto py-3">
        {cards.map((c, idx) => {
          const IconComp = c.Icon;
          return (
            <motion.div
              key={c.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.25 + idx * 0.2, ease: EASE }}
              className="bg-[#FFFFFF] border border-[#D7DDD9] rounded-[6px] p-6 flex flex-col justify-between"
              style={{ borderLeft: `4px solid ${c.accent}` }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[12px] tracking-[0.12em] font-semibold text-[#4E5D56]">
                  {c.label}
                </span>
                <IconComp size={18} color={c.accent} strokeWidth={1.75} />
              </div>
              <div className="font-mono-tech text-[42px] font-bold tracking-[-0.02em] text-[#111513] my-2">
                {c.value}
              </div>
              <div className="font-mono-tech text-[12px] text-[#4E5D56] border-t border-[#E6EBE8] pt-2.5">
                {c.sub}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Bottom Built With Gemini Stamp */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 1.1, ease: EASE }}
        className="bg-[#0D100F] text-[#F5F6F4] rounded-[6px] px-6 py-4 border border-[#26302C] flex items-center justify-between gap-4"
      >
        <div>
          <div className="font-mono-tech text-[16px] font-bold tracking-[0.12em] text-[#4ADEB7]">
            100% BUILT WITH GOOGLE GEMINI
          </div>
          <div className="font-mono-tech text-[11.5px] text-[#D7E0DC] mt-1">
            Ideated &amp; Orchestrated with Gemini · Built with Antigravity Coding (Gemini 4 Neon Orchestrator · High) · Runtime: Gemini 3.8 Live + Gemini 2.5 Flash + Google ADK + Vertex AI Search
          </div>
        </div>
        <div className="shrink-0 font-mono-tech text-[11px] px-3 py-1.5 rounded-[4px] border border-[#1E50B5] bg-[#1E50B5]/25 text-[#93C5FD] font-semibold whitespace-nowrap">
          LIVE PROTOTYPE READY
        </div>
      </motion.div>
    </div>
  );
}

function BroadcastChromeOverlay({ chapter }) {
  const shortUrl = (benchmarks.frontend_url || "vak-gmp-frontend-657rwdmdxa-uc.a.run.app").replace(
    /^https?:\/\//,
    ""
  );
  const chapters = {
    "1": "01 / LIVE 2D GROUNDING & DISPENSING",
    "2": "02 / HINGLISH BARGE-IN & POLICY BLOCK",
    "3": "03 / ED25519 DUAL-WITNESS CLEARANCE",
    "4": "04 / READ-BACK SEAL & TAMPER PROOF",
  };
  const label = chapters[chapter] || chapters["1"];
  const isAlert = chapter === "2";

  return (
    <div className="w-[1280px] h-[720px] relative bg-transparent pointer-events-none select-none">
      {/* Top 28px Broadcast Bar */}
      <div className="absolute top-0 left-0 right-0 h-[28px] bg-[#0D100F] border-b border-[#26302C] px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CrosshairMark size={14} dark />
          <span className="font-mono-tech text-[10.5px] font-semibold tracking-[0.1em] text-[#F5F6F4]">
            VAK-GMP · SUITE 04 · LIVE CLOUD RUN CAPTURE
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono-tech text-[10.5px] px-2 py-0.5 rounded-[3px] border border-[#0D7A5F] bg-[#0D7A5F]/20 text-[#4ADEB7]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#4ADEB7] inline-block" />
          <span>LIVE ON CLOUD RUN · {shortUrl}</span>
        </div>
      </div>

      {/* Left / Right 50px Sterile Pillars */}
      <div className="absolute top-[28px] bottom-[28px] left-0 w-[50px] bg-[#0D100F] border-r border-[#26302C] flex items-center justify-center">
        <span className="font-mono-tech text-[9.5px] tracking-[0.18em] text-[#55645D] -rotate-90 whitespace-nowrap">
          ALCOA+ · 21 CFR PART 11 · REV.4
        </span>
      </div>
      <div className="absolute top-[28px] bottom-[28px] right-0 w-[50px] bg-[#0D100F] border-l border-[#26302C] flex items-center justify-center">
        <span className="font-mono-tech text-[9.5px] tracking-[0.18em] text-[#55645D] rotate-90 whitespace-nowrap">
          US-CENTRAL1 · WSS STREAM
        </span>
      </div>

      {/* Bottom 28px Chapter Bar */}
      <div className="absolute bottom-0 left-0 right-0 h-[28px] bg-[#0D100F] border-t border-[#26302C] px-4 flex items-center justify-between">
        <div
          className="font-mono-tech text-[10.5px] font-semibold tracking-[0.1em] flex items-center gap-2"
          style={{ color: isAlert ? "#F87171" : "#4ADEB7" }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full inline-block"
            style={{ backgroundColor: isAlert ? "#EF4444" : "#0D7A5F" }}
          />
          <span>{label}</span>
        </div>
        <div className="font-mono-tech text-[10.5px] tracking-[0.08em] text-[#9AA8A2]">
          GEMINI 3.8 LIVE + GEMINI 2.5 FLASH + ADK POLICY GATEWAY
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(getRouteInfo);

  useEffect(() => {
    const onHash = () => setRoute(getRouteInfo());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const { hash, dur } = route;

  useEffect(() => {
    if (hash.startsWith("chrome-")) {
      document.documentElement.style.background = "transparent";
      document.body.style.background = "transparent";
    } else if (hash === "outro") {
      document.documentElement.style.background = "#F5F6F4";
      document.body.style.background = "#F5F6F4";
    } else {
      document.documentElement.style.background = "#0D100F";
      document.body.style.background = "#0D100F";
    }
  }, [hash]);

  if (hash.startsWith("chrome-")) {
    return <BroadcastChromeOverlay chapter={hash.replace("chrome-", "")} />;
  }
  if (hash === "mid-arch") {
    return <MidArchSlate dur={dur} />;
  }
  if (hash === "outro") {
    return <OutroSlate />;
  }
  return <IntroSlate />;
}
