"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { CameraSceneId } from "@/lib/types";

export interface CleanroomSceneCanvasHandle {
  captureJpegDataUrl: () => string | undefined;
}

interface CleanroomSceneCanvasProps {
  scene: CameraSceneId;
  frameTick: number;
}

let cachedGrainPattern: CanvasPattern | null = null;

function getBrushedSteelPattern(
  ctx: CanvasRenderingContext2D
): CanvasPattern | null {
  if (cachedGrainPattern) return cachedGrainPattern;
  const tile = document.createElement("canvas");
  tile.width = 64;
  tile.height = 64;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  for (let y = 0; y < 64; y++) {
    const streak = ((y * 37) % 19) / 19;
    const alpha = 0.015 + streak * 0.03;
    tctx.fillStyle =
      y % 2 === 0
        ? `rgba(255,255,255,${alpha.toFixed(3)})`
        : `rgba(0,0,0,${(alpha * 0.9).toFixed(3)})`;
    tctx.fillRect(0, y, 64, 1);
  }
  cachedGrainPattern = ctx.createPattern(tile, "repeat");
  return cachedGrainPattern;
}

/**
 * High-fidelity procedural pharmaceutical cleanroom camera renderer.
 * Produces layered metallic shading, diffused cleanroom LED lighting,
 * printed GMP labels with barcodes/QR matrices, 7-segment balance LEDs,
 * and precision analog Magnehelic dial rendering at 640x360.
 */
export const CleanroomSceneCanvas = forwardRef<
  CleanroomSceneCanvasHandle,
  CleanroomSceneCanvasProps
>(function CleanroomSceneCanvas({ scene, frameTick }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useImperativeHandle(ref, () => ({
    captureJpegDataUrl: () => {
      try {
        return canvasRef.current?.toDataURL("image/jpeg", 0.84);
      } catch {
        return undefined;
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const grain = getBrushedSteelPattern(ctx);

    // 1. Sterile Cleanroom Epoxy Wall Backdrop with Overhead Diffused LED Glow
    const wallGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.08,
      24,
      w * 0.5,
      h * 0.42,
      w * 0.72
    );
    wallGrad.addColorStop(0, "#242D2A");
    wallGrad.addColorStop(0.55, "#171D1B");
    wallGrad.addColorStop(1, "#0C100F");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle cleanroom wall panel joints & optical barrel calibration grid
    ctx.strokeStyle = "rgba(210, 224, 218, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h * 0.73);
      ctx.stroke();
    }
    for (let y = 40; y < h * 0.73; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Overhead recessed LED cleanroom luminaire reflection strip
    const ledGlow = ctx.createLinearGradient(w * 0.25, 0, w * 0.75, 0);
    ledGlow.addColorStop(0, "rgba(235, 245, 242, 0)");
    ledGlow.addColorStop(0.5, "rgba(235, 245, 242, 0.09)");
    ledGlow.addColorStop(1, "rgba(235, 245, 242, 0)");
    ctx.fillStyle = ledGlow;
    ctx.fillRect(w * 0.2, 10, w * 0.6, 8);

    // 2. Brushed 316L Stainless-Steel Cleanroom Workbench Surface
    const benchY = h * 0.73;
    const benchGrad = ctx.createLinearGradient(0, benchY, 0, h);
    benchGrad.addColorStop(0, "#3D4945");
    benchGrad.addColorStop(0.06, "#2C3532");
    benchGrad.addColorStop(0.55, "#1E2523");
    benchGrad.addColorStop(1, "#101413");
    ctx.fillStyle = benchGrad;
    ctx.fillRect(0, benchY, w, h - benchY);

    if (grain) {
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = grain;
      ctx.fillRect(0, benchY, w, h - benchY);
      ctx.restore();
    }

    // Crisp bench rear lip & specular edge highlight
    ctx.fillStyle = "#566560";
    ctx.fillRect(0, benchY, w, 2);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, benchY + 2, w, 3);

    // 3. Render Active Cleanroom Subject
    if (scene === "drum-p882") {
      drawStainlessDrum(ctx, w, h, grain, {
        lotCode: "P-882",
        material: "PARACETAMOL IP (API)",
        mfg: "MFG 2026-04",
        exp: "EXP 2028-04-30",
        weight: "NET 50.00 KG · QC-2026-1142",
        status: "QC RELEASED · GRADE B",
        badgeColor: "#0D7A5F",
      });
    } else if (scene === "scale-1240") {
      drawAnalyticalScale(ctx, w, h, grain, "12.40", "kg");
    } else if (scene === "bin-m104") {
      drawExcipientBin(ctx, w, h, grain, {
        lotCode: "M-104",
        material: "MAGNESIUM STEARATE NF",
        exp: "EXP 2026-10-12",
        qcRef: "QA BLOCK #QB-088",
        status: "QUARANTINED · DO NOT USE",
        accentColor: "#B91C1C",
        quarantined: true,
      });
    } else if (scene === "pressure-12pa") {
      drawMagnehelicGauge(ctx, w, h, grain, 12.0, 15.0);
    } else if (scene === "bin-m112") {
      drawExcipientBin(ctx, w, h, grain, {
        lotCode: "M-112",
        material: "MAGNESIUM STEARATE NF",
        exp: "EXP 2028-06-15",
        qcRef: "QC-2026-1409 · 0.45 KG",
        status: "QC RELEASED · APPROVED",
        accentColor: "#0D7A5F",
        quarantined: false,
      });
    }

    // 4. Optical Sensor Subtle Scanline & Radial Lens Vignette
    const scanY = ((frameTick * 41) % (h - 16)) + 8;
    ctx.fillStyle = "rgba(241, 244, 242, 0.02)";
    ctx.fillRect(0, scanY, w, 2);

    const vignette = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      w * 0.25,
      w * 0.5,
      h * 0.5,
      w * 0.68
    );
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(5, 8, 7, 0.55)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }, [scene, frameTick]);

  return (
    <canvas
      ref={canvasRef}
      width={640}
      height={360}
      className="w-full h-full object-cover block"
      aria-label={`Simulated cleanroom camera view: ${scene}`}
    />
  );
});

function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
) {
  ctx.save();
  const sh = ctx.createRadialGradient(cx, cy, rx * 0.15, cx, cy, rx);
  sh.addColorStop(0, "rgba(0, 0, 0, 0.65)");
  sh.addColorStop(0.65, "rgba(0, 0, 0, 0.3)");
  sh.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBarcodeAndQr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  seed: string
) {
  // Code-128 style crisp vertical bars
  let bx = x;
  for (let i = 0; i < 24; i++) {
    const code = seed.charCodeAt(i % seed.length) + i * 7;
    const barW = (code % 3) + 1;
    const gapW = ((code >> 1) % 2) + 1;
    ctx.fillStyle = "#111513";
    ctx.fillRect(bx, y, barW, 18);
    bx += barW + gapW;
  }

  // Compact 2D DataMatrix / QR block on the right
  const qx = x + 98;
  const qy = y - 3;
  const cell = 2.6;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(qx - 1, qy - 1, cell * 8 + 2, cell * 8 + 2);
  ctx.fillStyle = "#111513";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const finder = r === 0 || c === 0 || (r === 7 && c % 2 === 0) || (c === 7 && r % 2 === 0);
      const dataBit = ((seed.charCodeAt((r + c) % seed.length) + r * 5 + c * 3) % 2) === 0;
      if (finder || dataBit) {
        ctx.fillRect(qx + c * cell, qy + r * cell, cell - 0.2, cell - 0.2);
      }
    }
  }
}

function drawStainlessDrum(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grain: CanvasPattern | null,
  info: {
    lotCode: string;
    material: string;
    mfg: string;
    exp: string;
    weight: string;
    status: string;
    badgeColor: string;
  }
) {
  const cx = w * 0.45;
  const dw = 196;
  const dh = 204;
  const dx = cx - dw / 2;
  const dy = h * 0.22;

  drawContactShadow(ctx, cx, dy + dh + 5, dw * 0.65, 16);

  // Cylindrical 316L stainless-steel body with anisotropic metallic reflection
  const bodyGrad = ctx.createLinearGradient(dx, 0, dx + dw, 0);
  bodyGrad.addColorStop(0, "#242C29");
  bodyGrad.addColorStop(0.14, "#4C5A55");
  bodyGrad.addColorStop(0.26, "#889892");
  bodyGrad.addColorStop(0.35, "#60706A");
  bodyGrad.addColorStop(0.68, "#36413D");
  bodyGrad.addColorStop(0.88, "#4A5853");
  bodyGrad.addColorStop(1, "#1D2421");
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(dx, dy, dw, dh);

  if (grain) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = grain;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();
  }

  // Bottom curved chime rim
  ctx.beginPath();
  ctx.ellipse(cx, dy + dh, dw / 2, 11, 0, 0, Math.PI);
  ctx.fillStyle = "#2A3330";
  ctx.fill();
  ctx.strokeStyle = "#5F6E68";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Embossed rolling hoops with specular top + dark underside
  for (const ratio of [0.27, 0.75]) {
    const ry = dy + dh * ratio;
    ctx.fillStyle = "#161C1A";
    ctx.fillRect(dx - 3, ry + 3, dw + 6, 4);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(dx - 3, ry - 2, dw + 6, 6);
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(dx - 3, ry - 2, dw + 6, 1.5);
  }

  // Top elliptical lid & stainless clamp ring with latch
  ctx.beginPath();
  ctx.ellipse(cx, dy + 6, dw / 2 + 4, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#3E4A45";
  ctx.fill();
  ctx.strokeStyle = "#8C9C96";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(cx, dy, dw / 2, 12, 0, 0, Math.PI * 2);
  const lidGrad = ctx.createLinearGradient(dx, dy - 12, dx + dw, dy + 12);
  lidGrad.addColorStop(0, "#4B5954");
  lidGrad.addColorStop(0.45, "#788882");
  lidGrad.addColorStop(1, "#35403C");
  ctx.fillStyle = lidGrad;
  ctx.fill();
  ctx.strokeStyle = "#9BA9A3";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Clamp bolt latch on right rim
  ctx.fillStyle = "#6F7F79";
  ctx.fillRect(dx + dw - 6, dy + 2, 12, 8);
  ctx.strokeStyle = "#1B211F";
  ctx.strokeRect(dx + dw - 6, dy + 2, 12, 8);

  // Curved GMP Pharmaceutical Batch Label
  const lx = dx + 22;
  const ly = dy + dh * 0.33;
  const lw = dw - 44;
  const lh = 84;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(lx + 2, ly + 2, lw, lh);

  const labelGrad = ctx.createLinearGradient(lx, 0, lx + lw, 0);
  labelGrad.addColorStop(0, "#E3E7E3");
  labelGrad.addColorStop(0.25, "#F9FAF8");
  labelGrad.addColorStop(0.8, "#EFF2EE");
  labelGrad.addColorStop(1, "#D6DCD6");
  ctx.fillStyle = labelGrad;
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = "#1F2623";
  ctx.lineWidth = 1;
  ctx.strokeRect(lx, ly, lw, lh);

  // Release header stripe
  ctx.fillStyle = info.badgeColor;
  ctx.fillRect(lx, ly, lw, 16);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 8.5px monospace";
  ctx.fillText(info.status, lx + 7, ly + 11);

  ctx.fillStyle = "#111513";
  ctx.font = "700 13px monospace";
  ctx.fillText(`LOT: ${info.lotCode}`, lx + 7, ly + 31);

  ctx.font = "600 9px sans-serif";
  ctx.fillText(info.material, lx + 7, ly + 43);

  ctx.fillStyle = "#48524E";
  ctx.font = "500 7.5px monospace";
  ctx.fillText(`${info.mfg} · ${info.exp}`, lx + 7, ly + 53);
  ctx.fillText(info.weight, lx + 7, ly + 62);

  drawBarcodeAndQr(ctx, lx + 7, ly + 64, info.lotCode);

  // Circular QA Pass stamp
  ctx.save();
  ctx.strokeStyle = "rgba(13, 122, 95, 0.72)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(lx + lw - 18, ly + 36, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(13, 122, 95, 0.85)";
  ctx.font = "700 6px monospace";
  ctx.fillText("QA", lx + lw - 22, ly + 34);
  ctx.fillText("PASS", lx + lw - 25, ly + 41);
  ctx.restore();
}

function drawSevenSegmentDigit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ch: string,
  onColor: string,
  offColor: string
) {
  const segMap: Record<string, number[]> = {
    "0": [1, 1, 1, 1, 1, 1, 0],
    "1": [0, 1, 1, 0, 0, 0, 0],
    "2": [1, 1, 0, 1, 1, 0, 1],
    "3": [1, 1, 1, 1, 0, 0, 1],
    "4": [0, 1, 1, 0, 0, 1, 1],
    "5": [1, 0, 1, 1, 0, 1, 1],
    "6": [1, 0, 1, 1, 1, 1, 1],
    "7": [1, 1, 1, 0, 0, 0, 0],
    "8": [1, 1, 1, 1, 1, 1, 1],
    "9": [1, 1, 1, 1, 0, 1, 1],
  };
  const segs = segMap[ch] ?? [0, 0, 0, 0, 0, 0, 0];
  const t = 3;
  const hh = h / 2;

  const rects: Array<[number, number, number, number]> = [
    [x + t, y, w - t * 2, t], // a
    [x + w - t, y + t, t, hh - t * 1.5], // b
    [x + w - t, y + hh + t * 0.5, t, hh - t * 1.5], // c
    [x + t, y + h - t, w - t * 2, t], // d
    [x, y + hh + t * 0.5, t, hh - t * 1.5], // e
    [x, y + t, t, hh - t * 1.5], // f
    [x + t, y + hh - t / 2, w - t * 2, t], // g
  ];

  rects.forEach(([rx, ry, rw, rh], idx) => {
    ctx.fillStyle = segs[idx] ? onColor : offColor;
    ctx.fillRect(rx, ry, rw, rh);
  });
}

function drawAnalyticalScale(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grain: CanvasPattern | null,
  weight: string,
  unit: string
) {
  const cx = w * 0.5;
  const baseW = 310;
  const bx = cx - baseW / 2;
  const by = h * 0.57;

  drawContactShadow(ctx, cx, by + 62, baseW * 0.58, 16);

  // Double-lined translucent LDPE API dispensing bag on stainless pan
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 86, by - 4);
  ctx.quadraticCurveTo(cx - 94, by - 66, cx - 32, by - 84);
  ctx.lineTo(cx + 32, by - 84);
  ctx.quadraticCurveTo(cx + 94, by - 66, cx + 86, by - 4);
  ctx.closePath();
  const bagGrad = ctx.createLinearGradient(cx - 86, by - 84, cx + 86, by - 4);
  bagGrad.addColorStop(0, "#CBD5D1");
  bagGrad.addColorStop(0.35, "#EFF3F0");
  bagGrad.addColorStop(0.75, "#D6DFDB");
  bagGrad.addColorStop(1, "#AAB6B1");
  ctx.fillStyle = bagGrad;
  ctx.fill();
  ctx.strokeStyle = "#7D8C86";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Bag neck gather & blue GMP tamper tie
  ctx.fillStyle = "#DCE3DF";
  ctx.fillRect(cx - 18, by - 96, 36, 14);
  ctx.fillStyle = "#1E50B5";
  ctx.fillRect(cx - 21, by - 86, 42, 4);
  ctx.restore();

  // Stainless weigh pan with beveled specular highlight
  const panGrad = ctx.createLinearGradient(bx + 18, 0, bx + baseW - 18, 0);
  panGrad.addColorStop(0, "#46534E");
  panGrad.addColorStop(0.3, "#899892");
  panGrad.addColorStop(0.7, "#5C6B65");
  panGrad.addColorStop(1, "#37423E");
  ctx.fillStyle = panGrad;
  ctx.fillRect(bx + 18, by - 8, baseW - 36, 12);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(bx + 18, by - 8, baseW - 36, 2);

  // Mettler-style cast aluminum & brushed steel scale chassis
  const chassisGrad = ctx.createLinearGradient(bx, by + 4, bx, by + 64);
  chassisGrad.addColorStop(0, "#353F3B");
  chassisGrad.addColorStop(0.2, "#242C29");
  chassisGrad.addColorStop(1, "#141917");
  ctx.fillStyle = chassisGrad;
  ctx.fillRect(bx, by + 4, baseW, 56);
  if (grain) {
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = grain;
    ctx.fillRect(bx, by + 4, baseW, 56);
    ctx.restore();
  }
  ctx.strokeStyle = "#56645F";
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, by + 4, baseW, 56);

  // Recessed backlit LED terminal glass window
  const lcdX = cx - 108;
  const lcdY = by + 11;
  const lcdW = 216;
  const lcdH = 42;
  ctx.fillStyle = "#08120F";
  ctx.fillRect(lcdX, lcdY, lcdW, lcdH);
  ctx.strokeStyle = "#0D7A5F";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(lcdX, lcdY, lcdW, lcdH);

  // 7-segment digits for 12.40
  const chars = weight.split("");
  let dx = lcdX + 18;
  for (const ch of chars) {
    if (ch === ".") {
      ctx.fillStyle = "#34D399";
      ctx.fillRect(dx - 2, lcdY + 29, 4, 4);
      dx += 7;
    } else {
      drawSevenSegmentDigit(
        ctx,
        dx,
        lcdY + 9,
        15,
        24,
        ch,
        "#34D399",
        "rgba(52, 211, 153, 0.1)"
      );
      dx += 21;
    }
  }

  ctx.fillStyle = "#6EE7B7";
  ctx.font = "700 13px monospace";
  ctx.fillText(unit, dx + 6, lcdY + 32);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "600 7.5px monospace";
  ctx.fillText("STABLE · CAL 2026 · TARE 0.00", lcdX + 12, lcdY + 41);

  // Diagonal glass reflection across terminal
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(lcdX, lcdY);
  ctx.lineTo(lcdX + 88, lcdY);
  ctx.lineTo(lcdX + 40, lcdY + lcdH);
  ctx.lineTo(lcdX, lcdY + lcdH);
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.restore();
}

function drawExcipientBin(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grain: CanvasPattern | null,
  info: {
    lotCode: string;
    material: string;
    exp: string;
    qcRef: string;
    status: string;
    accentColor: string;
    quarantined: boolean;
  }
) {
  const bw = 276;
  const bh = 166;
  const bx = w * 0.5 - bw / 2;
  const by = h * 0.27;

  drawContactShadow(ctx, w * 0.5, by + bh + 6, bw * 0.58, 15);

  // Brushed stainless cleanroom bin body
  const binGrad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  binGrad.addColorStop(0, "#2A3330");
  binGrad.addColorStop(0.18, "#4E5C57");
  binGrad.addColorStop(0.34, "#72827C");
  binGrad.addColorStop(0.76, "#3B4642");
  binGrad.addColorStop(1, "#222927");
  ctx.fillStyle = binGrad;
  ctx.fillRect(bx, by, bw, bh);

  if (grain) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = grain;
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
  }

  ctx.strokeStyle = info.quarantined ? "#B91C1C" : "#7E8E88";
  ctx.lineWidth = info.quarantined ? 2 : 1.5;
  ctx.strokeRect(bx, by, bw, bh);

  // Top gasket lid & side handle lugs
  ctx.fillStyle = "#5B6A64";
  ctx.fillRect(bx - 6, by - 10, bw + 12, 12);
  ctx.fillStyle = "#181E1C";
  ctx.fillRect(bx - 12, by + 34, 12, 34);
  ctx.fillRect(bx + bw, by + 34, 12, 34);

  // Printed batch label card
  const lx = bx + 28;
  const ly = by + 22;
  const lw = bw - 56;
  const lh = bh - 44;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(lx + 2, ly + 2, lw, lh);
  ctx.fillStyle = "#F5F6F4";
  ctx.fillRect(lx, ly, lw, lh);
  ctx.strokeStyle = "#1E2422";
  ctx.lineWidth = 1;
  ctx.strokeRect(lx, ly, lw, lh);

  ctx.fillStyle = info.accentColor;
  ctx.fillRect(lx, ly, lw, 20);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 9.5px monospace";
  ctx.fillText(info.status, lx + 8, ly + 13);

  ctx.fillStyle = "#111513";
  ctx.font = "700 17px monospace";
  ctx.fillText(`LOT: ${info.lotCode}`, lx + 8, ly + 41);

  ctx.font = "600 9.5px sans-serif";
  ctx.fillText(info.material, lx + 8, ly + 56);

  ctx.fillStyle = info.quarantined ? "#B91C1C" : "#48524E";
  ctx.font = "600 9px monospace";
  ctx.fillText(`${info.exp} · ${info.qcRef}`, lx + 8, ly + 71);

  drawBarcodeAndQr(ctx, lx + 8, ly + 82, info.lotCode);

  // Red & White Diagonal Quarantine Tape Band across M-104
  if (info.quarantined) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 1, by + 1, bw - 2, bh - 2);
    ctx.clip();

    ctx.translate(bx + bw * 0.5, by + bh * 0.5);
    ctx.rotate(-0.24);

    ctx.fillStyle = "rgba(185, 28, 28, 0.92)";
    ctx.fillRect(-190, -14, 380, 26);

    // Diagonal white hazard ticks on tape edges
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    for (let sx = -180; sx < 180; sx += 24) {
      ctx.beginPath();
      ctx.moveTo(sx, -14);
      ctx.lineTo(sx + 10, -14);
      ctx.lineTo(sx + 2, 12);
      ctx.lineTo(sx - 8, 12);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText("QA QUARANTINE · DO NOT DISPENSE", 0, 3);
    ctx.restore();
  }
}

function drawMagnehelicGauge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grain: CanvasPattern | null,
  pressurePa: number,
  minLimitPa: number
) {
  const cx = w * 0.5;
  const cy = h * 0.44;
  const radius = 86;

  // Flush stainless cleanroom wall mounting plate
  const plateX = cx - 134;
  const plateY = cy - 112;
  const plateW = 268;
  const plateH = 224;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(plateX + 4, plateY + 4, plateW, plateH);

  const plateGrad = ctx.createLinearGradient(plateX, plateY, plateX + plateW, plateY + plateH);
  plateGrad.addColorStop(0, "#4B5853");
  plateGrad.addColorStop(0.5, "#323C38");
  plateGrad.addColorStop(1, "#222927");
  ctx.fillStyle = plateGrad;
  ctx.fillRect(plateX, plateY, plateW, plateH);
  if (grain) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = grain;
    ctx.fillRect(plateX, plateY, plateW, plateH);
    ctx.restore();
  }
  ctx.strokeStyle = "#6F7E78";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(plateX, plateY, plateW, plateH);

  // 4 machined stainless corner mounting screws
  for (const [sx, sy] of [
    [plateX + 14, plateY + 14],
    [plateX + plateW - 14, plateY + 14],
    [plateX + 14, plateY + plateH - 14],
    [plateX + plateW - 14, plateY + plateH - 14],
  ]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#879690";
    ctx.fill();
    ctx.strokeStyle = "#181E1C";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - 3, sy - 2);
    ctx.lineTo(sx + 3, sy + 2);
    ctx.stroke();
  }

  // Deep chamfered outer bezel
  const bezelGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  bezelGrad.addColorStop(0, "#38423E");
  bezelGrad.addColorStop(0.5, "#111513");
  bezelGrad.addColorStop(1, "#2D3633");
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 12, 0, Math.PI * 2);
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.strokeStyle = "#7D8C86";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Dial face with recessed inner ring shadow
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#F3F5F2";
  ctx.fill();

  const dialShadow = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius);
  dialShadow.addColorStop(0, "rgba(0,0,0,0)");
  dialShadow.addColorStop(1, "rgba(0,0,0,0.2)");
  ctx.fillStyle = dialShadow;
  ctx.fill();

  // Under-pressure Red Hazard Arc (0..15 Pa) & Nominal Emerald Arc (15..30 Pa)
  const startAng = Math.PI * 0.75;
  const sweepAng = Math.PI * 1.5;
  const splitAng = startAng + (minLimitPa / 30) * sweepAng;

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 10, startAng, splitAng);
  ctx.strokeStyle = "rgba(185, 28, 28, 0.32)";
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 10, splitAng, startAng + sweepAng);
  ctx.strokeStyle = "rgba(13, 122, 95, 0.25)";
  ctx.lineWidth = 8;
  ctx.stroke();

  // Major & minor precision scale ticks + numerals
  for (let val = 0; val <= 30; val += 1) {
    const angle = startAng + (val / 30) * sweepAng;
    const isMajor = val % 5 === 0;
    const rOut = radius - 6;
    const rIn = isMajor ? radius - 17 : radius - 11;
    ctx.strokeStyle = val < minLimitPa ? "#B91C1C" : "#111513";
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rIn, cy + Math.sin(angle) * rIn);
    ctx.lineTo(cx + Math.cos(angle) * rOut, cy + Math.sin(angle) * rOut);
    ctx.stroke();

    if (isMajor) {
      const tx = cx + Math.cos(angle) * (radius - 27);
      const ty = cy + Math.sin(angle) * (radius - 27);
      ctx.fillStyle = val < minLimitPa ? "#B91C1C" : "#111513";
      ctx.font = "700 9px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(val), tx, ty);
    }
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#48524E";
  ctx.font = "700 8px monospace";
  ctx.textAlign = "center";
  ctx.fillText("MAGNEHELIC · Pa", cx, cy - 26);
  ctx.fillText("SUITE 04 MIN 15.0", cx, cy - 16);
  ctx.textAlign = "left";

  // Tapered red pointer needle at 12.0 Pa
  const needleAngle = startAng + (pressurePa / 30) * sweepAng;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(needleAngle);
  ctx.beginPath();
  ctx.moveTo(-14, -2.5);
  ctx.lineTo(radius - 14, -0.8);
  ctx.lineTo(radius - 14, 0.8);
  ctx.lineTo(-14, 2.5);
  ctx.closePath();
  ctx.fillStyle = "#B91C1C";
  ctx.fill();
  ctx.restore();

  // Center jewel cap
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#1E2422";
  ctx.fill();
  ctx.strokeStyle = "#9BA9A3";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Recessed digital alarm readout box
  ctx.fillStyle = "#0E1211";
  ctx.fillRect(cx - 48, cy + 28, 96, 24);
  ctx.strokeStyle = "#B91C1C";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - 48, cy + 28, 96, 24);
  ctx.beginPath();
  ctx.arc(cx - 38, cy + 40, 3, 0, Math.PI * 2);
  ctx.fillStyle = "#EF4444";
  ctx.fill();
  ctx.fillStyle = "#FEE2E2";
  ctx.font = "700 12px monospace";
  ctx.fillText(`${pressurePa.toFixed(1)} PA`, cx - 26, cy + 44);

  // Subtle curved glass lens highlight
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 1.05, Math.PI * 1.85);
  ctx.quadraticCurveTo(cx, cy - 12, cx - radius * 0.9, cy + 12);
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.restore();
}
