export type SpinSoundId =
  | "none"
  | "classic-tick"
  | "soft-wood"
  | "modern-pop"
  | "digital-click";

export type PostSpinSoundId =
  | "none"
  | "success"
  | "chime"
  | "arcade-victory"
  | "synth-celebration"
  | "minimal-ding";

export interface SoundSettings {
  readonly spinSound: SpinSoundId;
  readonly spinVolume: number;
  readonly postSpinSound: PostSpinSoundId;
  readonly postSpinVolume: number;
  readonly speakWinner: boolean;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  spinSound: "classic-tick",
  spinVolume: 50,
  postSpinSound: "success",
  postSpinVolume: 50,
  speakWinner: false,
};

export const SPIN_SOUND_OPTIONS: readonly {
  readonly value: SpinSoundId;
  readonly label: string;
}[] = [
  { value: "none", label: "Ninguno" },
  { value: "classic-tick", label: "Tic clásico (clavija mecánica)" },
  { value: "soft-wood", label: "Madera suave" },
  { value: "modern-pop", label: "Pop moderno" },
  { value: "digital-click", label: "Click digital" },
];

export const POST_SPIN_SOUND_OPTIONS: readonly {
  readonly value: PostSpinSoundId;
  readonly label: string;
}[] = [
  { value: "none", label: "Ninguno" },
  { value: "success", label: "Fanfarria clásica" },
  { value: "chime", label: "Campana limpia" },
  { value: "arcade-victory", label: "Victoria arcade" },
  { value: "synth-celebration", label: "Celebración sintetizada" },
  { value: "minimal-ding", label: "Timbre minimalista" },
];

export interface AudioDiagnostics {
  readonly contextState: AudioContextState | "unavailable";
  readonly isPreviewOrPostPlaying: boolean;
  readonly lastPlayedId: string | null;
  readonly lastVolume: number;
  readonly lastSpokenText: string | null;
  readonly tickCount: number;
}

let sharedContext: AudioContext | null = null;
let noiseBufferCache: AudioBuffer | null = null;
let activeSessionGain: GainNode | null = null;
const activeNodes = new Set<AudioScheduledSourceNode>();
const activeTimers = new Set<ReturnType<typeof setTimeout>>();

let lastTickTimestampMs = 0;
let tickCounter = 0;
let lastPlayedSoundId: string | null = null;
let lastPlayedVolume = 0;
let lastSpokenWinnerText: string | null = null;

function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0;
  return Math.min(100, Math.max(0, volume)) / 100;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedContext) return sharedContext;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) return null;
  sharedContext = new AudioCtx();
  return sharedContext;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.04));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    channel[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.3));
  }
  noiseBufferCache = buffer;
  return buffer;
}

/**
 * Ensures the Web Audio context is unlocked and resumed on user gesture.
 */
export async function unlockAudio(): Promise<void> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      // Ignore autoplay errors when called outside gesture
    }
  }
}

function registerSource(node: AudioScheduledSourceNode): void {
  activeNodes.add(node);
  node.onended = () => {
    activeNodes.delete(node);
  };
}

function createSessionGain(ctx: AudioContext, normalizedVolume: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(normalizedVolume, ctx.currentTime);
  gain.connect(ctx.destination);
  activeSessionGain = gain;
  return gain;
}

/**
 * Stops any active sound preview, post-spin fanfare, or speech synthesis immediately.
 */
export function stopSound(): void {
  for (const timer of activeTimers) {
    clearTimeout(timer);
  }
  activeTimers.clear();

  const ctx = sharedContext;
  if (ctx && activeSessionGain) {
    try {
      const now = ctx.currentTime;
      activeSessionGain.gain.cancelScheduledValues(now);
      activeSessionGain.gain.setValueAtTime(
        Math.max(0.0001, activeSessionGain.gain.value),
        now,
      );
      activeSessionGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
    } catch {
      // Ignore gain ramp edge cases
    }
    const staleGain = activeSessionGain;
    activeSessionGain = null;
    setTimeout(() => {
      try {
        staleGain.disconnect();
      } catch {
        // Already disconnected
      }
    }, 25);
  }

  for (const node of activeNodes) {
    try {
      node.stop();
    } catch {
      // Already stopped
    }
  }
  activeNodes.clear();

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech cancel failure
    }
  }
}

function synthesizeTickOntoDestination(
  ctx: AudioContext,
  destination: AudioNode,
  sound: SpinSoundId,
): void {
  const now = ctx.currentTime;

  switch (sound) {
    case "classic-tick": {
      // Crisp mechanical peg click: filtered noise burst + short triangle pitch drop
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(2500, now);
      filter.Q.setValueAtTime(2.2, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.55, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(destination);
      registerSource(noise);
      noise.start(now);
      noise.stop(now + 0.02);

      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.02);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.65, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

      osc.connect(oscGain);
      oscGain.connect(destination);
      registerSource(osc);
      osc.start(now);
      osc.stop(now + 0.024);
      break;
    }

    case "soft-wood": {
      // Warm marimba/woodblock dual-partial resonance
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1450, now);
      filter.connect(destination);

      const freqs = [460, 920];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.86, now + 0.036);

        const env = ctx.createGain();
        env.gain.setValueAtTime(idx === 0 ? 0.75 : 0.25, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

        osc.connect(env);
        env.connect(filter);
        registerSource(osc);
        osc.start(now);
        osc.stop(now + 0.042);
      });
      break;
    }

    case "modern-pop": {
      // Rounded upward-then-downward bubble pop
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.014);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.042);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.01, now);
      env.gain.linearRampToValueAtTime(0.75, now + 0.005);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(env);
      env.connect(destination);
      registerSource(osc);
      osc.start(now);
      osc.stop(now + 0.048);
      break;
    }

    case "digital-click": {
      // Precision studio impulse
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(1750, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.012);

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(3200, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.38, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.013);

      osc.connect(filter);
      filter.connect(env);
      env.connect(destination);
      registerSource(osc);
      osc.start(now);
      osc.stop(now + 0.015);
      break;
    }

    case "none":
      break;
  }
}

/**
 * Triggers a boundary-crossing spin sound during rAF animation with anti-clipping
 * rate protection (~24ms minimum spacing).
 */
export function playSpinTick(sound: SpinSoundId, volume: number): void {
  const gainValue = clampVolume(volume);
  if (sound === "none" || gainValue <= 0) return;

  const nowMs =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  if (nowMs - lastTickTimestampMs < 24) return;
  lastTickTimestampMs = nowMs;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(gainValue, ctx.currentTime);
  masterGain.connect(ctx.destination);

  tickCounter += 1;
  lastPlayedSoundId = sound;
  lastPlayedVolume = volume;

  synthesizeTickOntoDestination(ctx, masterGain, sound);

  setTimeout(() => {
    try {
      masterGain.disconnect();
    } catch {
      // Ignore
    }
  }, 90);
}

function scheduleTone(
  ctx: AudioContext,
  destination: AudioNode,
  params: {
    freq: number;
    startOffset: number;
    duration: number;
    type: OscillatorType;
    peakGain: number;
    detune?: number;
  },
): void {
  const start = ctx.currentTime + params.startOffset;
  const end = start + params.duration;

  const osc = ctx.createOscillator();
  osc.type = params.type;
  osc.frequency.setValueAtTime(params.freq, start);
  if (params.detune) {
    osc.detune.setValueAtTime(params.detune, start);
  }

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.linearRampToValueAtTime(params.peakGain, start + 0.014);
  env.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(env);
  env.connect(destination);
  registerSource(osc);
  osc.start(start);
  osc.stop(end + 0.01);
}

/**
 * Synthesizes and plays the post-spin sound at the configured volume (0..100).
 */
export function playPostSpinSound(
  sound: PostSpinSoundId,
  volume: number,
): void {
  const gainValue = clampVolume(volume);
  if (sound === "none" || gainValue <= 0) return;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }

  stopSound();
  const sessionGain = createSessionGain(ctx, gainValue);
  lastPlayedSoundId = sound;
  lastPlayedVolume = volume;

  let totalDurationMs = 900;

  switch (sound) {
    case "success": {
      // Classic uplifting fanfare (C5 - E5 - G5 - C6)
      const notes = [
        { freq: 523.25, offset: 0, dur: 0.16, peak: 0.42 },
        { freq: 659.25, offset: 0.11, dur: 0.16, peak: 0.44 },
        { freq: 783.99, offset: 0.22, dur: 0.18, peak: 0.46 },
        { freq: 1046.5, offset: 0.34, dur: 0.65, peak: 0.52 },
      ];
      for (const n of notes) {
        scheduleTone(ctx, sessionGain, {
          freq: n.freq,
          startOffset: n.offset,
          duration: n.dur,
          type: "triangle",
          peakGain: n.peak,
        });
        scheduleTone(ctx, sessionGain, {
          freq: n.freq,
          startOffset: n.offset,
          duration: n.dur,
          type: "sine",
          peakGain: n.peak * 0.5,
          detune: 4,
        });
      }
      totalDurationMs = 1050;
      break;
    }

    case "chime": {
      // Clean harmonic studio chime (E5 + B5 + E6 + G#6)
      const partials = [
        { freq: 659.25, offset: 0, dur: 1.15, peak: 0.38 },
        { freq: 987.77, offset: 0.04, dur: 1.1, peak: 0.3 },
        { freq: 1318.51, offset: 0.08, dur: 1.25, peak: 0.35 },
        { freq: 1661.22, offset: 0.12, dur: 0.95, peak: 0.2 },
      ];
      for (const p of partials) {
        scheduleTone(ctx, sessionGain, {
          freq: p.freq,
          startOffset: p.offset,
          duration: p.dur,
          type: "sine",
          peakGain: p.peak,
        });
      }
      totalDurationMs = 1400;
      break;
    }

    case "arcade-victory": {
      // Crisp chiptune victory sequence
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2800, ctx.currentTime);
      filter.connect(sessionGain);

      const seq = [
        { freq: 392.0, offset: 0, dur: 0.09 },
        { freq: 523.25, offset: 0.09, dur: 0.09 },
        { freq: 659.25, offset: 0.18, dur: 0.09 },
        { freq: 783.99, offset: 0.27, dur: 0.16 },
        { freq: 659.25, offset: 0.44, dur: 0.11 },
        { freq: 1046.5, offset: 0.56, dur: 0.45 },
      ];
      for (const step of seq) {
        scheduleTone(ctx, filter, {
          freq: step.freq,
          startOffset: step.offset,
          duration: step.dur,
          type: "square",
          peakGain: 0.24,
        });
      }
      totalDurationMs = 1100;
      break;
    }

    case "synth-celebration": {
      // Warm lush detuned major-9 chord swell
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(900, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(
        3400,
        ctx.currentTime + 0.35,
      );
      filter.connect(sessionGain);

      const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
      chord.forEach((freq, i) => {
        scheduleTone(ctx, filter, {
          freq,
          startOffset: i * 0.035,
          duration: 1.15,
          type: "sawtooth",
          peakGain: 0.14,
          detune: -6,
        });
        scheduleTone(ctx, filter, {
          freq,
          startOffset: i * 0.035,
          duration: 1.15,
          type: "sawtooth",
          peakGain: 0.14,
          detune: 6,
        });
      });
      totalDurationMs = 1350;
      break;
    }

    case "minimal-ding": {
      // Single crystal studio bell
      scheduleTone(ctx, sessionGain, {
        freq: 1046.5,
        startOffset: 0,
        duration: 0.85,
        type: "sine",
        peakGain: 0.52,
      });
      scheduleTone(ctx, sessionGain, {
        freq: 2093.0,
        startOffset: 0,
        duration: 0.42,
        type: "sine",
        peakGain: 0.18,
      });
      totalDurationMs = 900;
      break;
    }
  }

  const cleanupTimer = setTimeout(() => {
    activeTimers.delete(cleanupTimer);
    if (activeSessionGain === sessionGain) {
      activeSessionGain = null;
    }
    try {
      sessionGain.disconnect();
    } catch {
      // Ignore
    }
  }, totalDurationMs + 80);
  activeTimers.add(cleanupTimer);
}

/**
 * Previews either a spin tick cadence (6 decelerating ticks) or a post-spin sound,
 * allowing immediate cancellation via `stopSound()`.
 */
export function previewSound(
  category: "spin" | "postSpin",
  soundId: SpinSoundId | PostSpinSoundId,
  volume: number,
): void {
  stopSound();
  const gainValue = clampVolume(volume);
  if (soundId === "none" || gainValue <= 0) return;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }

  if (category === "postSpin") {
    playPostSpinSound(soundId as PostSpinSoundId, volume);
    return;
  }

  const spinSound = soundId as SpinSoundId;
  const sessionGain = createSessionGain(ctx, gainValue);
  lastPlayedSoundId = spinSound;
  lastPlayedVolume = volume;

  const offsetsMs = [0, 85, 185, 305, 450, 625];
  offsetsMs.forEach((delay) => {
    const timer = setTimeout(() => {
      activeTimers.delete(timer);
      if (activeSessionGain !== sessionGain) return;
      synthesizeTickOntoDestination(ctx, sessionGain, spinSound);
    }, delay);
    activeTimers.add(timer);
  });

  const endTimer = setTimeout(() => {
    activeTimers.delete(endTimer);
    if (activeSessionGain === sessionGain) {
      activeSessionGain = null;
    }
    try {
      sessionGain.disconnect();
    } catch {
      // Ignore
    }
  }, 780);
  activeTimers.add(endTimer);
}

/**
 * Speaks the winning option aloud via Web Speech API, cancelling prior utterances
 * and respecting the configured post-spin volume (0..100).
 */
export function speakWinner(text: string, volume: number): boolean {
  const cleanText = text.trim();
  const normalizedVol = clampVolume(volume);
  if (!cleanText || normalizedVol <= 0) return false;

  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window) ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.volume = normalizedVol;
    utterance.rate = 1;
    utterance.pitch = 1;

    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const preferredVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith("es")) ?? voices[0];
    if (preferredVoice) {
      utterance.lang = preferredVoice.lang;
      utterance.voice = preferredVoice;
    }

    lastSpokenWinnerText = cleanText;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function getAudioDiagnostics(): AudioDiagnostics {
  return {
    contextState: sharedContext ? sharedContext.state : "unavailable",
    isPreviewOrPostPlaying: activeSessionGain !== null,
    lastPlayedId: lastPlayedSoundId,
    lastVolume: lastPlayedVolume,
    lastSpokenText: lastSpokenWinnerText,
    tickCount: tickCounter,
  };
}
