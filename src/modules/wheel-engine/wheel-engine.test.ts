import { describe, expect, it } from "vitest";
import {
  TWO_PI,
  computeWheelSlices,
  createSpinPlan,
  easeOutQuint,
  hasCrossedSliceBoundary,
  resolveSliceAtPointer,
  sampleSpinAngle,
  stepFlapperPhysics,
  type WheelEntry,
} from "./index";

const sampleEntries: WheelEntry[] = [
  { id: "a", text: "Opción A", color: "#E11D48", weight: 1, hidden: false },
  { id: "b", text: "Opción B", color: "#2563EB", weight: 2, hidden: false },
  { id: "c", text: "Opción C", color: "#059669", weight: 1, hidden: true },
  { id: "d", text: "Opción D", color: "#D97706", weight: 1, hidden: false },
];

describe("wheel-engine interface", () => {
  it("computes strictly equal slices excluding hidden entries and spanning [0, 2π]", () => {
    const slices = computeWheelSlices(sampleEntries);
    expect(slices).toHaveLength(3);
    expect(slices.map((s) => s.entry.id)).toEqual(["a", "b", "d"]);

    expect(slices[0]!.startAngle).toBe(0);
    expect(slices[0]!.sweepAngle).toBeCloseTo(TWO_PI / 3, 10);
    expect(slices[1]!.sweepAngle).toBeCloseTo(TWO_PI / 3, 10);
    expect(slices[2]!.sweepAngle).toBeCloseTo(TWO_PI / 3, 10);
    expect(slices[2]!.endAngle).toBe(TWO_PI);
  });

  it("resolves exact slice at fixed right-hand pointer (0 rad) under clockwise rotation", () => {
    const slices = computeWheelSlices(sampleEntries);
    // Equal 3 slices:
    // a: [0, 2π/3)
    // b: [2π/3, 4π/3)
    // d: [4π/3, 2π)

    // At wheelAngle = 0, local 0 rad is at pointer -> 'a'
    expect(resolveSliceAtPointer(slices, 0)?.entry.id).toBe("a");

    // Rotate clockwise by 0.25π -> slice 'd' [4π/3, 2π) covers 0 rad
    expect(resolveSliceAtPointer(slices, Math.PI * 0.25)?.entry.id).toBe("d");

    // Rotate clockwise by π -> local angle π is inside 'b' [2π/3, 4π/3)
    expect(resolveSliceAtPointer(slices, Math.PI)?.entry.id).toBe("b");

    // Multi-turn invariance
    expect(
      resolveSliceAtPointer(slices, Math.PI + 12 * TWO_PI)?.entry.id,
    ).toBe("b");
  });

  it("plans spins whose settled sample matches expectedWinner identically", () => {
    const slices = computeWheelSlices(sampleEntries);

    for (let i = 0; i < 50; i += 1) {
      const plan = createSpinPlan(slices, i * 0.37, {
        minRevolutions: 6,
        maxRevolutions: 9,
        durationMs: 4000,
      });
      expect(plan).not.toBeNull();
      const finalSample = sampleSpinAngle(plan!, 4000);
      expect(finalSample.done).toBe(true);
      expect(finalSample.angle).toBe(plan!.targetAngle);

      const resolved = resolveSliceAtPointer(slices, finalSample.angle);
      expect(resolved?.entry.id).toBe(plan!.expectedWinner.entry.id);
    }
  });

  it("applies long-tail easeOutQuint suspense deceleration", () => {
    expect(easeOutQuint(0)).toBe(0);
    expect(easeOutQuint(1)).toBe(1);
    // First half of time covers 96.875% of travel, leaving slow dramatic suspense in final seconds
    expect(easeOutQuint(0.5)).toBeCloseTo(0.96875, 10);
  });

  it("deflects flapper on boundary crossing and decays back to zero via spring physics", () => {
    const slices = computeWheelSlices(sampleEntries);
    let state = stepFlapperPhysics(
      { angle: 0, velocity: 0 },
      {
        slices,
        wheelAngle: 0.2,
        angularVelocity: 3.0,
        crossedBoundary: true,
        dtSeconds: 0.016,
      },
    );
    expect(state.angle).toBeGreaterThan(0.15);

    // Let spring decay at rest over ~0.6s
    for (let i = 0; i < 40; i += 1) {
      state = stepFlapperPhysics(state, {
        slices,
        wheelAngle: 0.2,
        angularVelocity: 0,
        crossedBoundary: false,
        dtSeconds: 0.016,
      });
    }
    expect(state.angle).toBe(0);
    expect(state.velocity).toBe(0);
  });

  it("detects weighted slice boundary crossings accurately", () => {
    const slices = computeWheelSlices(sampleEntries);
    // At angle 0 -> 'a'. At angle 0.1 -> pointerLocal = 2π - 0.1 -> 'd'! Crossed seam at 0 rad!
    expect(hasCrossedSliceBoundary(slices, 0, 0.1)).toBe(true);
    // Within 'd' ([1.5π, 2π)): angle 0.1 (local 1.968π) to 0.2 (local 1.936π) stays inside 'd'
    expect(hasCrossedSliceBoundary(slices, 0.1, 0.2)).toBe(false);
  });

  it("handles 1,000 visible slices accurately with O(log N) resolution and spin planning", () => {
    const largeEntries: WheelEntry[] = Array.from({ length: 1000 }, (_, i) => ({
      id: `item-${i}`,
      text: `Registro ${i + 1}`,
      color: i % 2 === 0 ? "#E11D48" : "#2563EB",
      weight: 1,
      hidden: false,
    }));

    const slices = computeWheelSlices(largeEntries);
    expect(slices).toHaveLength(1000);
    expect(slices[0]!.startAngle).toBe(0);
    expect(slices[999]!.endAngle).toBe(TWO_PI);

    for (const idx of [0, 1, 347, 601, 999]) {
      const targetSlice = slices[idx]!;
      expect(resolveSliceAtPointer(slices, -targetSlice.midAngle)?.entry.id).toBe(
        targetSlice.entry.id,
      );
      expect(resolveSliceAtPointer(slices, -targetSlice.startAngle)?.entry.id).toBe(
        targetSlice.entry.id,
      );
    }

    for (let i = 0; i < 20; i += 1) {
      const plan = createSpinPlan(slices, i * 0.41);
      expect(plan).not.toBeNull();
      const settled = sampleSpinAngle(plan!, plan!.durationMs);
      expect(settled.done).toBe(true);
      expect(resolveSliceAtPointer(slices, settled.angle)?.entry.id).toBe(
        plan!.expectedWinner.entry.id,
      );
    }
  });

  it("scales default revolutions proportionally for extended spin durations (30s, 60s, 120s) while honoring explicit overrides", () => {
    const slices = computeWheelSlices(sampleEntries);

    const plan8s = createSpinPlan(slices, 0, {
      durationMs: 8000,
      random: () => 0.5,
    })!;
    const plan60s = createSpinPlan(slices, 0, {
      durationMs: 60000,
      random: () => 0.5,
    })!;
    const plan120s = createSpinPlan(slices, 0, {
      durationMs: 120000,
      random: () => 0.5,
    })!;

    expect(plan60s.durationMs).toBe(60000);
    expect(plan120s.durationMs).toBe(120000);
    expect(plan60s.targetAngle - plan60s.initialAngle).toBeGreaterThan(
      (plan8s.targetAngle - plan8s.initialAngle) * 5,
    );
    expect(plan120s.targetAngle - plan120s.initialAngle).toBeGreaterThan(
      (plan60s.targetAngle - plan60s.initialAngle) * 1.8,
    );

    const settled120s = sampleSpinAngle(plan120s, 120000);
    expect(settled120s.done).toBe(true);
    expect(resolveSliceAtPointer(slices, settled120s.angle)?.entry.id).toBe(
      plan120s.expectedWinner.entry.id,
    );

    // Explicit min/max revolutions overrides still apply verbatim
    const explicitPlan = createSpinPlan(slices, 0, {
      durationMs: 60000,
      minRevolutions: 4,
      maxRevolutions: 4,
      random: () => 0.25,
    })!;
    expect(explicitPlan.targetAngle).toBeGreaterThanOrEqual(4 * TWO_PI);
    expect(explicitPlan.targetAngle).toBeLessThan(5 * TWO_PI);
  });
});
