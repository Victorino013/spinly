import confetti, { type Options as ConfettiOptions } from "canvas-confetti";

export type WinnerEffectType =
  | "confetti"
  | "fireworks"
  | "stars"
  | "cannon"
  | "none";

export interface WinnerEffectsConfig {
  readonly enabled: boolean;
  readonly showPopup: boolean;
  readonly animate: boolean;
  readonly effectType: WinnerEffectType;
  readonly popupTitle: string;
  readonly autoRemoveAfter2s: boolean;
  readonly showRemoveButton: boolean;
}

export type ConfettiLauncher = (options: ConfettiOptions) => unknown;

export interface TriggeredEffectRecord {
  readonly effectType: WinnerEffectType;
  readonly burstCount: number;
  readonly timestamp: number;
}

export const DEFAULT_WINNER_EFFECTS: WinnerEffectsConfig = {
  enabled: true,
  showPopup: true,
  animate: true,
  effectType: "confetti",
  popupTitle: "Resultado:",
  autoRemoveAfter2s: false,
  showRemoveButton: true,
};

export const WINNER_EFFECT_OPTIONS: readonly {
  readonly value: WinnerEffectType;
  readonly label: string;
}[] = [
  { value: "confetti", label: "Confeti" },
  { value: "fireworks", label: "Fuegos artificiales" },
  { value: "stars", label: "Estrellas" },
  { value: "cannon", label: "Cañón central" },
  { value: "none", label: "Ninguno" },
];

const FESTIVE_COLORS = [
  "#E11D48",
  "#2563EB",
  "#059669",
  "#F59E0B",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
];

const STAR_COLORS = ["#FDE047", "#F59E0B", "#FEF08A", "#FBBF24", "#FFFBEB"];

const scheduledTimers = new Set<ReturnType<typeof setTimeout>>();
let lastTriggeredRecord: TriggeredEffectRecord | null = null;

function scheduleBurst(fn: () => void, delayMs: number): void {
  const timer = setTimeout(() => {
    scheduledTimers.delete(timer);
    fn();
  }, delayMs);
  scheduledTimers.add(timer);
}

/**
 * Cancels any pending multi-stage particle bursts and clears active canvas particles.
 */
export function cancelWinnerEffects(): void {
  for (const timer of scheduledTimers) {
    clearTimeout(timer);
  }
  scheduledTimers.clear();

  if (typeof window !== "undefined" && typeof confetti.reset === "function") {
    confetti.reset();
  }
}

export function getLastTriggeredEffect(): TriggeredEffectRecord | null {
  return lastTriggeredRecord;
}

/**
 * Fires the configured celebration effect while strictly honoring `enabled` and `animate`.
 * Accepts an optional `launcher` seam for deterministic unit testing.
 */
export function triggerWinnerEffect(
  config: Pick<WinnerEffectsConfig, "enabled" | "animate" | "effectType">,
  launcher: ConfettiLauncher = confetti,
): boolean {
  cancelWinnerEffects();

  if (!config.enabled || !config.animate || config.effectType === "none") {
    return false;
  }

  let burstCount = 0;
  const fire = (opts: ConfettiOptions) => {
    burstCount += 1;
    lastTriggeredRecord = {
      effectType: config.effectType,
      burstCount,
      timestamp: Date.now(),
    };
    launcher({
      zIndex: 120,
      disableForReducedMotion: false,
      ...opts,
    });
  };

  switch (config.effectType) {
    case "confetti": {
      const fireDualSides = (particleCount: number, velocity: number) => {
        fire({
          particleCount,
          angle: 60,
          spread: 58,
          startVelocity: velocity,
          origin: { x: 0.04, y: 0.65 },
          colors: FESTIVE_COLORS,
        });
        fire({
          particleCount,
          angle: 120,
          spread: 58,
          startVelocity: velocity,
          origin: { x: 0.96, y: 0.65 },
          colors: FESTIVE_COLORS,
        });
      };

      fireDualSides(55, 48);
      scheduleBurst(() => fireDualSides(40, 38), 200);
      return true;
    }

    case "fireworks": {
      const launchShell = (x: number, y: number) => {
        fire({
          particleCount: 52,
          startVelocity: 30,
          spread: 360,
          ticks: 70,
          gravity: 0.85,
          origin: { x, y },
          colors: FESTIVE_COLORS,
        });
      };

      launchShell(0.28, 0.32);
      scheduleBurst(() => launchShell(0.72, 0.28), 260);
      scheduleBurst(() => launchShell(0.48, 0.22), 540);
      scheduleBurst(() => launchShell(0.35, 0.4), 840);
      scheduleBurst(() => launchShell(0.66, 0.36), 1120);
      return true;
    }

    case "stars": {
      const showerStars = (x: number, scalar: number) => {
        fire({
          particleCount: 38,
          spread: 360,
          ticks: 65,
          gravity: 0.35,
          decay: 0.93,
          startVelocity: 22,
          shapes: ["star"],
          scalar,
          origin: { x, y: 0.32 },
          colors: STAR_COLORS,
        });
      };

      showerStars(0.5, 1.2);
      scheduleBurst(() => showerStars(0.3, 1.0), 180);
      scheduleBurst(() => showerStars(0.7, 1.05), 360);
      return true;
    }

    case "cannon": {
      fire({
        particleCount: 130,
        angle: 90,
        spread: 64,
        startVelocity: 60,
        gravity: 1.05,
        ticks: 220,
        origin: { x: 0.5, y: 0.92 },
        colors: FESTIVE_COLORS,
      });
      return true;
    }

    default:
      return false;
  }
}
