"use client";

import { useEffect, useRef, useState } from "react";

const HEX_CHARS = "0123456789abcdef";

/**
 * Resolves a cryptographic hex string left-to-right over ~220ms
 * when an ALCOA+ eBMR record is sealed.
 */
export function useHashScramble(
  finalHash: string | undefined,
  triggerKey?: string
): string {
  const [display, setDisplay] = useState<string>(finalHash ?? "");
  const prevTriggerRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!finalHash) {
      setDisplay("");
      return;
    }

    const shouldAnimate =
      prevTriggerRef.current !== undefined &&
      prevTriggerRef.current !== `${finalHash}:${triggerKey ?? ""}`;

    prevTriggerRef.current = `${finalHash}:${triggerKey ?? ""}`;

    if (!shouldAnimate) {
      setDisplay(finalHash);
      return;
    }

    const totalDurationMs = 220;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / totalDurationMs);
      const lockedCount = Math.floor(progress * finalHash.length);

      let next = "";
      for (let i = 0; i < finalHash.length; i++) {
        const ch = finalHash[i];
        if (i < lockedCount || ch === "." || ch === "-") {
          next += ch;
        } else {
          next += HEX_CHARS[Math.floor(Math.random() * HEX_CHARS.length)];
        }
      }
      setDisplay(next);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(finalHash);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [finalHash, triggerKey]);

  return display;
}
