import type {
  FlapperState,
  RandomSource,
  SpinOptions,
  SpinPlan,
  SpinSample,
  WheelEntry,
  WheelSlice,
} from "./types";

export const TWO_PI = Math.PI * 2;
export const MIN_SPIN_DURATION_SECONDS = 3;
export const MAX_SPIN_DURATION_SECONDS = 120;
export const DEFAULT_SPIN_DURATION_SECONDS = 8;
export const DEFAULT_SPIN_DURATION_MS = DEFAULT_SPIN_DURATION_SECONDS * 1000;

/**
 * Cryptographically strong uniform float in [0, 1) with 53-bit precision
 * backed by Web Crypto `crypto.getRandomValues()`.
 */
export function cryptoRandomUnit(): number {
  const words = new Uint32Array(2);
  globalThis.crypto.getRandomValues(words);
  const high = (words[0] ?? 0) >>> 11;
  const low = words[1] ?? 0;
  return (high * 4294967296 + low) / 9007199254740992;
}

/**
 * Normalizes any rotation angle into [0, 2π).
 */
export function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const mod = angle % TWO_PI;
  const wrapped = mod < 0 ? mod + TWO_PI : mod;
  return wrapped >= TWO_PI || Object.is(wrapped, -0) ? 0 : wrapped;
}

/**
 * Computes the wheel-local angle (in [0, 2π)) aligned with the fixed pointer
 * located on the right side of the wheel (0 radians on screen).
 */
export function getPointerLocalAngle(wheelAngle: number): number {
  return normalizeAngle(-wheelAngle);
}

/**
 * Builds strictly equal angular slices in [0, 2π) for all visible entries
 * so every active option has the exact same probability (1 / N).
 */
export function computeWheelSlices(
  entries: readonly WheelEntry[],
): WheelSlice[] {
  const active = entries.filter((entry) => !entry.hidden);

  if (active.length === 0) {
    return [];
  }

  const count = active.length;
  const share = 1 / count;

  return active.map((entry, index) => {
    const startAngle = (index / count) * TWO_PI;
    const endAngle =
      index === count - 1 ? TWO_PI : ((index + 1) / count) * TWO_PI;
    const sweepAngle = Math.max(0, endAngle - startAngle);
    const midAngle = startAngle + sweepAngle / 2;

    return {
      entry,
      startAngle,
      endAngle,
      sweepAngle,
      midAngle,
      share,
    };
  });
}

/**
 * Resolves the exact slice containing a wheel-local angle in [0, 2π)
 * using O(log N) binary search over contiguous slices.
 */
function findSliceByLocalAngle(
  slices: readonly WheelSlice[],
  localAngle: number,
): WheelSlice | null {
  if (slices.length === 0) {
    return null;
  }
  if (slices.length === 1) {
    return slices[0] ?? null;
  }

  let low = 0;
  let high = slices.length - 1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const slice = slices[mid]!;
    if (localAngle < slice.startAngle) {
      high = mid - 1;
    } else if (localAngle >= slice.endAngle) {
      low = mid + 1;
    } else {
      return slice;
    }
  }

  return slices[slices.length - 1] ?? null;
}

/**
 * Resolves the exact slice located under the fixed pointer at 0 radians
 * for a given wheel rotation angle.
 */
export function resolveSliceAtPointer(
  slices: readonly WheelSlice[],
  wheelAngle: number,
): WheelSlice | null {
  if (slices.length === 0) {
    return null;
  }

  const pointerAngle = getPointerLocalAngle(wheelAngle);
  return findSliceByLocalAngle(slices, pointerAngle);
}

/**
 * Determines whether rotating clockwise from `prevWheelAngle` to `nextWheelAngle`
 * crossed at least one proportional segment seam at the 0-radian pointer.
 */
export function hasCrossedSliceBoundary(
  slices: readonly WheelSlice[],
  prevWheelAngle: number,
  nextWheelAngle: number,
): boolean {
  if (slices.length === 0 || nextWheelAngle === prevWheelAngle) {
    return false;
  }

  const delta = Math.abs(nextWheelAngle - prevWheelAngle);
  if (delta >= TWO_PI) {
    return true;
  }

  if (slices.length === 1) {
    return (
      Math.floor(nextWheelAngle / TWO_PI) !==
      Math.floor(prevWheelAngle / TWO_PI)
    );
  }

  const prevSlice = resolveSliceAtPointer(slices, prevWheelAngle);
  const nextSlice = resolveSliceAtPointer(slices, nextWheelAngle);
  if (!prevSlice || !nextSlice) return false;

  if (prevSlice.entry.id !== nextSlice.entry.id) {
    return true;
  }

  return delta >= TWO_PI - prevSlice.sweepAngle;
}

/**
 * Long-tail suspense deceleration curve: easeOutQuint(t) = 1 - (1 - t)^5.
 * Produces energetic initial momentum followed by 2.5–3s of high-tension slow crawl.
 */
export function easeOutQuint(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  return 1 - Math.pow(1 - clamped, 5);
}

/** Alias preserved for backwards compatibility in tests/callers. */
export const cubicEaseOut = easeOutQuint;

/**
 * Creates a spin trajectory with 6–9 full revolutions + CSPRNG landing offset
 * and default 8000ms suspense duration.
 */
export function createSpinPlan(
  slices: readonly WheelSlice[],
  currentAngle: number,
  options: SpinOptions = {},
): SpinPlan | null {
  if (slices.length === 0) {
    return null;
  }

  const random = options.random ?? cryptoRandomUnit;
  const durationMs = Math.max(
    500,
    options.durationMs ?? DEFAULT_SPIN_DURATION_MS,
  );
  const durationScale = Math.max(1, durationMs / DEFAULT_SPIN_DURATION_MS);
  const defaultMinRevs = Math.round(6 * durationScale);
  const defaultMaxRevs = Math.round(9 * durationScale);
  const minRevolutions = Math.max(
    1,
    Math.floor(options.minRevolutions ?? defaultMinRevs),
  );
  const maxRevolutions = Math.max(
    minRevolutions,
    Math.floor(options.maxRevolutions ?? defaultMaxRevs),
  );

  const initialAngle = normalizeAngle(currentAngle);
  const spanRevolutions = maxRevolutions - minRevolutions + 1;
  const fullRevolutions =
    minRevolutions + Math.floor(random() * spanRevolutions);

  // Step 1: Select winning slice strictly proportional to weight (exact share)
  const selectionPoint = normalizeAngle(random() * TWO_PI);
  const chosenSlice =
    findSliceByLocalAngle(slices, selectionPoint) ?? slices[slices.length - 1]!;

  // Step 2: Sample uniformly within the chosen slice while keeping clearance
  // larger than peg engagement radius so the pointer always settles flat at 0 rad
  const seamClearance =
    slices.length > 1 ? Math.min(chosenSlice.sweepAngle * 0.15, 0.055) : 0;
  const usableSpan = Math.max(0, chosenSlice.sweepAngle - seamClearance * 2);
  const landingLocalAngle =
    chosenSlice.startAngle + seamClearance + random() * usableSpan;

  // Solve for clockwise targetAngle such that (-targetAngle mod 2π) === landingLocalAngle
  const desiredModAngle = normalizeAngle(-landingLocalAngle);
  const forwardDelta = normalizeAngle(desiredModAngle - initialAngle);
  const targetAngle = initialAngle + fullRevolutions * TWO_PI + forwardDelta;

  const expectedWinner =
    resolveSliceAtPointer(slices, targetAngle) ?? chosenSlice;

  return {
    initialAngle,
    targetAngle,
    durationMs,
    expectedWinner,
  };
}

/**
 * Evaluates instantaneous wheel angle and angular velocity at `elapsedMs`
 * using `easeOutQuint`: θ(t) = θ0 + Δθ * (1 - (1 - t)^5),
 * ω(t) = (5 * Δθ / T) * (1 - t)^4.
 */
export function sampleSpinAngle(plan: SpinPlan, elapsedMs: number): SpinSample {
  if (plan.durationMs <= 0 || elapsedMs >= plan.durationMs) {
    return {
      angle: plan.targetAngle,
      progress: 1,
      angularVelocity: 0,
      done: true,
    };
  }

  const clampedElapsed = Math.max(0, elapsedMs);
  const progress = clampedElapsed / plan.durationMs;
  const eased = easeOutQuint(progress);
  const totalDelta = plan.targetAngle - plan.initialAngle;
  const angle = plan.initialAngle + totalDelta * eased;

  const durationSec = plan.durationMs / 1000;
  const remaining = 1 - progress;
  const angularVelocity =
    (5 * totalDelta * Math.pow(remaining, 4)) / Math.max(0.1, durationSec);

  return {
    angle,
    progress,
    angularVelocity,
    done: false,
  };
}

/**
 * Steps the mechanical flapper (pointer) spring-damper physics:
 * - At high speed, boundary crossings create subtle rapid flutter.
 * - At slow speed (last ~3s), each approaching peg visibly pushes the pointer
 *   downward before releasing it with an elastic spring snap right on the "tic".
 */
export function stepFlapperPhysics(
  state: FlapperState,
  params: {
    readonly slices: readonly WheelSlice[];
    readonly wheelAngle: number;
    readonly angularVelocity: number;
    readonly crossedBoundary: boolean;
    readonly dtSeconds: number;
  },
): FlapperState {
  const { slices, wheelAngle, angularVelocity, crossedBoundary } = params;
  const dt = Math.min(0.034, Math.max(0.001, params.dtSeconds));

  let angle = state.angle;
  let velocity = state.velocity;

  // 1. Peg crossing impulse (synchronized with audio tick)
  if (crossedBoundary && slices.length > 0) {
    if (angularVelocity > 6.5) {
      // Fast rotation: crisp compact chatter
      angle = Math.max(angle, 0.17);
      velocity = Math.max(velocity, 2.2);
    } else {
      // Slow suspense crawl: peg just slipped past the tip -> brisk elastic release!
      angle = Math.max(angle, 0.34);
      velocity = Math.min(velocity, -2.6);
    }
  }

  // 2. Sub-stepped underdamped spring integration (stiffness k=380, damping c=21)
  const stiffness = 380;
  const damping = 21;
  const halfDt = dt * 0.5;

  for (let step = 0; step < 2; step += 1) {
    const accel = -stiffness * angle - damping * velocity;
    velocity += accel * halfDt;
    angle += velocity * halfDt;
  }

  // 3. Slow-speed peg cam engagement: approaching seam pin physically pushes pointer tip
  if (slices.length > 1 && angularVelocity > 0.015 && angularVelocity <= 6.5) {
    const activeSlice = resolveSliceAtPointer(slices, wheelAngle);
    if (activeSlice) {
      const pointerLocal = getPointerLocalAngle(wheelAngle);
      const distToNextSeam = Math.max(0, pointerLocal - activeSlice.startAngle);
      const engageZone = Math.min(0.046, activeSlice.sweepAngle * 0.12);

      if (engageZone > 0.004 && distToNextSeam < engageZone) {
        const pushRatio = 1 - distToNextSeam / engageZone;
        const camAngle = pushRatio * 0.36;
        if (camAngle > angle) {
          angle = camAngle;
          velocity = Math.max(0, velocity * 0.25);
        }
      }
    }
  }

  // Mechanical stop limits (-5.5° rebound up to +24° downward bend)
  if (angle > 0.42) {
    angle = 0.42;
    if (velocity > 0) velocity = 0;
  } else if (angle < -0.095) {
    angle = -0.095;
    if (velocity < 0) velocity *= -0.35;
  }

  // Snap cleanly to zero when energy vanishes at rest
  if (
    angularVelocity <= 0.001 &&
    Math.abs(angle) < 0.0015 &&
    Math.abs(velocity) < 0.01
  ) {
    return { angle: 0, velocity: 0 };
  }

  return { angle, velocity };
}

/**
 * Unbiased Fisher-Yates shuffle using CSPRNG by default.
 */
export function shuffleEntries<T>(
  items: readonly T[],
  random: RandomSource = cryptoRandomUnit,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const current = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = current;
  }
  return copy;
}
