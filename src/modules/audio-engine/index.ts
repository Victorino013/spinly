export type {
  AudioDiagnostics,
  PostSpinSoundId,
  SoundSettings,
  SpinSoundId,
} from "./implementation";

export {
  DEFAULT_SOUND_SETTINGS,
  POST_SPIN_SOUND_OPTIONS,
  SPIN_SOUND_OPTIONS,
  getAudioDiagnostics,
  playPostSpinSound,
  playSpinTick,
  previewSound,
  speakWinner,
  stopSound,
  unlockAudio,
} from "./implementation";
