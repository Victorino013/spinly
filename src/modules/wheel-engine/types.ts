export interface WheelEntry {
  readonly id: string;
  readonly text: string;
  readonly color: string;
  readonly weight: number;
  readonly hidden: boolean;
}

export interface WheelSlice {
  readonly entry: WheelEntry;
  /** Start angle in radians within [0, 2π), clockwise from +X (0 rad). */
  readonly startAngle: number;
  /** End angle in radians within (0, 2π], clockwise from +X (0 rad). */
  readonly endAngle: number;
  /** Angular span in radians: endAngle - startAngle. */
  readonly sweepAngle: number;
  /** Bisector angle in radians: startAngle + sweepAngle / 2. */
  readonly midAngle: number;
  /** Normalized probability share in (0, 1]. */
  readonly share: number;
}

/** Uniform random generator returning values in [0, 1). */
export type RandomSource = () => number;

export interface SpinOptions {
  readonly minRevolutions?: number;
  readonly maxRevolutions?: number;
  readonly durationMs?: number;
  readonly random?: RandomSource;
}

export interface SpinPlan {
  readonly initialAngle: number;
  readonly targetAngle: number;
  readonly durationMs: number;
  readonly expectedWinner: WheelSlice;
}

export interface SpinSample {
  readonly angle: number;
  readonly progress: number;
  /** Instantaneous angular velocity in radians/second. */
  readonly angularVelocity: number;
  readonly done: boolean;
}

export interface FlapperState {
  /** Downward tip deflection angle in radians (0 = horizontal at 0 rad). */
  readonly angle: number;
  /** Angular velocity of the flapper in radians/second. */
  readonly velocity: number;
}
