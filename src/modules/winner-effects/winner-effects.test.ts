import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cancelWinnerEffects,
  triggerWinnerEffect,
  type WinnerEffectType,
} from "./index";

describe("winner-effects interface", () => {
  afterEach(() => {
    cancelWinnerEffects();
    vi.useRealTimers();
  });

  it("does not fire particles when enabled=false, animate=false, or effectType='none'", () => {
    const calls: unknown[] = [];
    const fakeLauncher = (opts: unknown) => calls.push(opts);

    expect(
      triggerWinnerEffect(
        { enabled: false, animate: true, effectType: "confetti" },
        fakeLauncher,
      ),
    ).toBe(false);
    expect(
      triggerWinnerEffect(
        { enabled: true, animate: false, effectType: "cannon" },
        fakeLauncher,
      ),
    ).toBe(false);
    expect(
      triggerWinnerEffect(
        { enabled: true, animate: true, effectType: "none" },
        fakeLauncher,
      ),
    ).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("fires scheduled multi-burst effects and cancels pending timers cleanly", () => {
    vi.useFakeTimers();
    const calls: unknown[] = [];
    const fakeLauncher = (opts: unknown) => calls.push(opts);

    const effects: WinnerEffectType[] = [
      "confetti",
      "fireworks",
      "stars",
      "cannon",
    ];
    for (const effectType of effects) {
      calls.length = 0;
      expect(
        triggerWinnerEffect(
          { enabled: true, animate: true, effectType },
          fakeLauncher,
        ),
      ).toBe(true);
      expect(calls.length).toBeGreaterThan(0);
    }

    // Verify fireworks schedules future bursts that are cancelled on cancelWinnerEffects()
    calls.length = 0;
    triggerWinnerEffect(
      { enabled: true, animate: true, effectType: "fireworks" },
      fakeLauncher,
    );
    expect(calls).toHaveLength(1);
    cancelWinnerEffects();
    vi.advanceTimersByTime(2000);
    expect(calls).toHaveLength(1);
  });
});
