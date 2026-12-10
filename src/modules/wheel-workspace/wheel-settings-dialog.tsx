"use client";

import { useEffect, useState } from "react";
import {
  Info,
  Play,
  SlidersHorizontal,
  Square,
  Timer,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  POST_SPIN_SOUND_OPTIONS,
  SPIN_SOUND_OPTIONS,
  previewSound,
  stopSound,
  type PostSpinSoundId,
  type SoundSettings,
  type SpinSoundId,
} from "@/modules/audio-engine";
import {
  DEFAULT_SPIN_DURATION_SECONDS,
  MAX_SPIN_DURATION_SECONDS,
  MIN_SPIN_DURATION_SECONDS,
} from "@/modules/wheel-engine";
import { useWheelStore } from "@/modules/wheel-store";
import {
  WINNER_EFFECT_OPTIONS,
  type WinnerEffectType,
  type WinnerEffectsConfig,
} from "@/modules/winner-effects";

type SettingsTab = "spinning" | "post-spin" | "design";

const SPIN_DURATION_PRESETS = [5, 8, 15, 30, 60, 120] as const;

function clampDraftDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_SPIN_DURATION_SECONDS;
  return Math.min(
    MAX_SPIN_DURATION_SECONDS,
    Math.max(MIN_SPIN_DURATION_SECONDS, Math.round(seconds)),
  );
}

function VolumeIcon({ volume }: { volume: number }) {
  if (volume <= 0) {
    return <VolumeX className="h-4 w-4 shrink-0 text-[#7E8394]" />;
  }
  if (volume < 50) {
    return <Volume1 className="h-4 w-4 shrink-0 text-[#B4B8C5]" />;
  }
  return <Volume2 className="h-4 w-4 shrink-0 text-[#F4F4F6]" />;
}

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
}

function StudioSwitch({
  checked,
  onChange,
  disabled = false,
  testId,
  ariaLabel,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45 ${
        checked
          ? "border-[#F4F4F6] bg-[#F4F4F6]"
          : "border-[#2E3342] bg-[#1B1F2A]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full transition-transform ${
          checked
            ? "translate-x-5 bg-[#09090B]"
            : "translate-x-1 bg-[#8E93A4]"
        }`}
      />
    </button>
  );
}

export function WheelSettingsDialog() {
  const isOpen = useWheelStore((s) => s.isSettingsOpen);
  if (!isOpen) return null;
  return <WheelSettingsModalBody />;
}

function WheelSettingsModalBody() {
  const storedSound = useWheelStore((s) => s.soundSettings);
  const storedEffects = useWheelStore((s) => s.winnerEffects);
  const storedDuration = useWheelStore((s) => s.spinDuration);
  const closeSettings = useWheelStore((s) => s.closeSettings);
  const applyWheelSettings = useWheelStore((s) => s.applyWheelSettings);

  const [activeTab, setActiveTab] = useState<SettingsTab>("spinning");
  const [draftSound, setDraftSound] = useState<SoundSettings>(storedSound);
  const [draftEffects, setDraftEffects] =
    useState<WinnerEffectsConfig>(storedEffects);
  const [draftDuration, setDraftDuration] = useState<number>(
    clampDraftDuration(storedDuration),
  );
  const [durationInputText, setDurationInputText] = useState<string>(
    String(clampDraftDuration(storedDuration)),
  );
  const [showSpeechTooltip, setShowSpeechTooltip] = useState(false);

  const selectDuration = (seconds: number) => {
    const clamped = clampDraftDuration(seconds);
    setDraftDuration(clamped);
    setDurationInputText(String(clamped));
  };

  const handleCancel = () => {
    stopSound();
    closeSettings();
  };

  const handleApply = () => {
    stopSound();
    applyWheelSettings({
      soundSettings: draftSound,
      winnerEffects: draftEffects,
      spinDuration: clampDraftDuration(draftDuration),
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        stopSound();
        closeSettings();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [closeSettings]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wheel-settings-title"
        data-testid="wheel-settings-modal"
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#292D3B] bg-[#12151C] text-[#F4F4F6] shadow-2xl"
      >
        {/* Encabezado del modal */}
        <div className="flex items-center justify-between border-b border-[#202430] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[#B4B8C5]" />
            <h2
              id="wheel-settings-title"
              className="font-display text-lg font-semibold tracking-tight text-[#F4F4F6]"
            >
              Ajustes de la ruleta
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cerrar ajustes de la ruleta"
            className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#1E222E] hover:text-[#F4F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pestañas de navegación */}
        <div
          role="tablist"
          aria-label="Secciones de ajustes de la ruleta"
          className="flex border-b border-[#202430] bg-[#0E1016] px-6"
        >
          <button
            type="button"
            role="tab"
            data-testid="tab-while-spinning"
            aria-selected={activeTab === "spinning"}
            onClick={() => {
              stopSound();
              setActiveTab("spinning");
            }}
            className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "spinning"
                ? "border-[#F4F4F6] text-[#F4F4F6]"
                : "border-transparent text-[#8E93A4] hover:text-[#D5D8E2]"
            }`}
          >
            Durante el giro
          </button>

          <button
            type="button"
            role="tab"
            data-testid="tab-post-spin"
            aria-selected={activeTab === "post-spin"}
            onClick={() => {
              stopSound();
              setActiveTab("post-spin");
            }}
            className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "post-spin"
                ? "border-[#F4F4F6] text-[#F4F4F6]"
                : "border-transparent text-[#8E93A4] hover:text-[#D5D8E2]"
            }`}
          >
            Después del giro
          </button>

          <button
            type="button"
            role="tab"
            data-testid="tab-wheel-design"
            aria-selected={activeTab === "design"}
            onClick={() => {
              stopSound();
              setActiveTab("design");
            }}
            className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "design"
                ? "border-[#F4F4F6] text-[#F4F4F6]"
                : "border-transparent text-[#8E93A4] hover:text-[#D5D8E2]"
            }`}
          >
            Diseño de la ruleta
          </button>
        </div>

        {/* Contenido de la pestaña activa */}
        <div className="studio-scroll flex-1 overflow-y-auto px-6 py-5">
          {activeTab === "spinning" && (
            <div className="space-y-6">
              <div>
                <label
                  htmlFor="spin-sound-select"
                  className="block text-sm font-medium text-[#E2E5EE]"
                >
                  Sonido al girar
                </label>
                <p className="mt-0.5 text-xs text-[#8E93A4]">
                  Se reproduce automáticamente cada vez que un segmento cruza el puntero.
                </p>

                <div className="mt-3 flex items-center gap-2">
                  <select
                    id="spin-sound-select"
                    data-testid="spin-sound-select"
                    value={draftSound.spinSound}
                    onChange={(e) => {
                      stopSound();
                      setDraftSound((prev) => ({
                        ...prev,
                        spinSound: e.target.value as SpinSoundId,
                      }));
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-[#282C3A] bg-[#181C26] px-3.5 py-2.5 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                  >
                    {SPIN_SOUND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-testid="spin-sound-play"
                    aria-label="Reproducir vista previa del sonido de giro"
                    title="Reproducir vista previa"
                    disabled={
                      draftSound.spinSound === "none" ||
                      draftSound.spinVolume <= 0
                    }
                    onClick={() =>
                      previewSound(
                        "spin",
                        draftSound.spinSound,
                        draftSound.spinVolume,
                      )
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2A2F3D] bg-[#1A1E29] text-[#F4F4F6] transition-colors hover:bg-[#242938] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    data-testid="spin-sound-stop"
                    aria-label="Detener sonido de prueba"
                    title="Detener sonido"
                    onClick={() => stopSound()}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2A2F3D] bg-[#1A1E29] text-[#D5D8E2] transition-colors hover:bg-[#242938]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="spin-volume-slider"
                    className="text-sm font-medium text-[#E2E5EE]"
                  >
                    Volumen
                  </label>
                  <span
                    data-testid="spin-volume-value"
                    className="text-xs font-semibold text-[#D5D8E2] tabular-nums"
                  >
                    {draftSound.spinVolume}%
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-[#232734] bg-[#161922] px-3.5 py-3">
                  <VolumeIcon volume={draftSound.spinVolume} />
                  <input
                    id="spin-volume-slider"
                    data-testid="spin-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={draftSound.spinVolume}
                    onChange={(e) =>
                      setDraftSound((prev) => ({
                        ...prev,
                        spinVolume: Number.parseInt(e.target.value, 10) || 0,
                      }))
                    }
                    className="studio-range flex-1"
                  />
                  <span className="w-8 text-right text-xs font-medium text-[#B4B8C5] tabular-nums">
                    {draftSound.spinVolume}
                  </span>
                </div>
              </div>

              <div className="border-t border-[#202430] pt-5">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <label
                      htmlFor="spin-duration-slider"
                      className="text-sm font-medium text-[#E2E5EE]"
                    >
                      Duración del giro
                    </label>
                    <p className="mt-0.5 text-xs text-[#8E93A4]">
                      Controla el tiempo total de desaceleración y suspenso final ({MIN_SPIN_DURATION_SECONDS} s a {MAX_SPIN_DURATION_SECONDS} s).
                    </p>
                  </div>
                  <span
                    data-testid="spin-duration-value"
                    className="text-xs font-semibold text-[#F4F4F6] tabular-nums"
                  >
                    {draftDuration} s
                  </span>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-[#232734] bg-[#161922] px-3.5 py-3">
                  <Timer className="h-4 w-4 shrink-0 text-[#B4B8C5]" />
                  <input
                    id="spin-duration-slider"
                    data-testid="spin-duration-slider"
                    type="range"
                    min={MIN_SPIN_DURATION_SECONDS}
                    max={MAX_SPIN_DURATION_SECONDS}
                    step={1}
                    value={draftDuration}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      selectDuration(
                        Number.isFinite(parsed)
                          ? parsed
                          : DEFAULT_SPIN_DURATION_SECONDS,
                      );
                    }}
                    className="studio-range flex-1"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      data-testid="spin-duration-input"
                      aria-label="Duración del giro en segundos"
                      min={MIN_SPIN_DURATION_SECONDS}
                      max={MAX_SPIN_DURATION_SECONDS}
                      step={1}
                      value={durationInputText}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setDurationInputText(raw);
                        const parsed = Number.parseInt(raw, 10);
                        if (Number.isFinite(parsed)) {
                          setDraftDuration(clampDraftDuration(parsed));
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number.parseInt(durationInputText, 10);
                        selectDuration(
                          Number.isFinite(parsed) ? parsed : draftDuration,
                        );
                      }}
                      className="w-16 rounded-lg border border-[#282C3A] bg-[#10131A] px-2 py-1 text-right text-xs font-medium text-[#F4F4F6] tabular-nums focus:border-[#4A5068] focus:outline-none"
                    />
                    <span className="text-xs font-medium text-[#8E93A4]">
                      s
                    </span>
                  </div>
                </div>

                <div
                  className="mt-2.5 flex flex-wrap items-center gap-1.5"
                  aria-label="Duraciones rápidas"
                >
                  {SPIN_DURATION_PRESETS.map((preset) => {
                    const isActive = draftDuration === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`spin-duration-preset-${preset}`}
                        onClick={() => selectDuration(preset)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                          isActive
                            ? "border-[#F4F4F6] bg-[#242938] text-[#F4F4F6]"
                            : "border-[#232734] bg-[#141720] text-[#9498A6] hover:border-[#32374A] hover:text-[#E2E5EE]"
                        }`}
                      >
                        {preset}s
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === "post-spin" && (
            <div className="space-y-6">
              {/* Sección 1: Sonido al detenerse */}
              <section className="space-y-4 rounded-xl border border-[#222633] bg-[#151821] p-4">
                <h3 className="font-display text-sm font-semibold text-[#F4F4F6]">
                  Sonido al detenerse
                </h3>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Sonido al detenerse"
                    data-testid="post-spin-sound-select"
                    value={draftSound.postSpinSound}
                    onChange={(e) => {
                      stopSound();
                      setDraftSound((prev) => ({
                        ...prev,
                        postSpinSound: e.target.value as PostSpinSoundId,
                      }));
                    }}
                    className="min-w-0 flex-1 rounded-xl border border-[#282C3A] bg-[#10131A] px-3.5 py-2.5 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none"
                  >
                    {POST_SPIN_SOUND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-testid="post-spin-sound-play"
                    aria-label="Reproducir vista previa del sonido final"
                    title="Reproducir vista previa"
                    disabled={
                      draftSound.postSpinSound === "none" ||
                      draftSound.postSpinVolume <= 0
                    }
                    onClick={() =>
                      previewSound(
                        "postSpin",
                        draftSound.postSpinSound,
                        draftSound.postSpinVolume,
                      )
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2A2F3D] bg-[#1A1E29] text-[#F4F4F6] transition-colors hover:bg-[#242938] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    data-testid="post-spin-sound-stop"
                    aria-label="Detener sonido final"
                    title="Detener sonido"
                    onClick={() => stopSound()}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#2A2F3D] bg-[#1A1E29] text-[#D5D8E2] transition-colors hover:bg-[#242938]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                </div>

                {/* Volumen post-giro */}
                <div className="flex items-center gap-3 rounded-xl border border-[#222633] bg-[#10131A] px-3.5 py-2.5">
                  <VolumeIcon volume={draftSound.postSpinVolume} />
                  <input
                    aria-label="Volumen al detenerse"
                    data-testid="post-spin-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={draftSound.postSpinVolume}
                    onChange={(e) =>
                      setDraftSound((prev) => ({
                        ...prev,
                        postSpinVolume: Number.parseInt(e.target.value, 10) || 0,
                      }))
                    }
                    className="studio-range flex-1"
                  />
                  <span
                    data-testid="post-spin-volume-value"
                    className="w-8 text-right text-xs font-medium text-[#B4B8C5] tabular-nums"
                  >
                    {draftSound.postSpinVolume}
                  </span>
                </div>

                {/* Leer en voz alta la opción ganadora + tooltip */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="relative flex items-center gap-2">
                    <span className="text-sm text-[#E2E5EE]">
                      Leer en voz alta la opción ganadora
                    </span>
                    <button
                      type="button"
                      aria-label="Información sobre lectura en voz alta"
                      onMouseEnter={() => setShowSpeechTooltip(true)}
                      onMouseLeave={() => setShowSpeechTooltip(false)}
                      onFocus={() => setShowSpeechTooltip(true)}
                      onBlur={() => setShowSpeechTooltip(false)}
                      onClick={() => setShowSpeechTooltip((v) => !v)}
                      className="rounded-full p-0.5 text-[#8E93A4] hover:text-[#F4F4F6] focus:outline-none"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </button>

                    {showSpeechTooltip && (
                      <div
                        role="tooltip"
                        className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-lg border border-[#2E3344] bg-[#0B0D12] p-2.5 text-xs leading-relaxed text-[#D5D8E2] shadow-xl"
                      >
                        Anuncia la opción ganadora mediante el sintetizador de voz del navegador respetando el volumen configurado arriba.
                      </div>
                    )}
                  </div>

                  <StudioSwitch
                    checked={draftSound.speakWinner}
                    testId="speak-winner-toggle"
                    ariaLabel="Leer en voz alta la opción ganadora"
                    onChange={(next) =>
                      setDraftSound((prev) => ({ ...prev, speakWinner: next }))
                    }
                  />
                </div>
              </section>

              {/* Sección 2: Efectos del ganador */}
              <section className="rounded-xl border border-[#222633] bg-[#151821] p-4">
                <div className="flex items-center justify-between border-b border-[#222633] pb-3.5">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#F4F4F6]">
                      Efectos del ganador
                    </h3>
                    <p className="text-xs text-[#8E93A4]">
                      Ventana de resultado, celebraciones y ocultamiento automático.
                    </p>
                  </div>

                  <StudioSwitch
                    checked={draftEffects.enabled}
                    testId="winner-effects-master-toggle"
                    ariaLabel="Activar efectos del ganador"
                    onChange={(next) =>
                      setDraftEffects((prev) => ({ ...prev, enabled: next }))
                    }
                  />
                </div>

                <div
                  className={`mt-4 space-y-4 transition-opacity ${
                    draftEffects.enabled ? "opacity-100" : "opacity-40"
                  }`}
                >
                  {/* Toggle: Mostrar ventana del ganador */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-[#E2E5EE]">
                      Mostrar ventana del ganador
                    </span>
                    <StudioSwitch
                      checked={draftEffects.showPopup}
                      disabled={!draftEffects.enabled}
                      testId="show-popup-toggle"
                      ariaLabel="Mostrar ventana del ganador"
                      onChange={(next) =>
                        setDraftEffects((prev) => ({
                          ...prev,
                          showPopup: next,
                        }))
                      }
                    />
                  </div>

                  {/* Checkbox: Animar + selector de efecto */}
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#E2E5EE]">
                      <input
                        type="checkbox"
                        data-testid="animate-checkbox"
                        disabled={!draftEffects.enabled}
                        checked={draftEffects.animate}
                        onChange={(e) =>
                          setDraftEffects((prev) => ({
                            ...prev,
                            animate: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-[#343949] bg-[#10131A] accent-[#F4F4F6] disabled:cursor-not-allowed"
                      />
                      <span>Animar celebración</span>
                    </label>

                    <div className="flex items-center gap-2 sm:w-64">
                      <label
                        htmlFor="effect-type-select"
                        className="shrink-0 text-xs text-[#8E93A4]"
                      >
                        Efecto
                      </label>
                      <select
                        id="effect-type-select"
                        data-testid="effect-type-select"
                        disabled={
                          !draftEffects.enabled || !draftEffects.animate
                        }
                        value={draftEffects.effectType}
                        onChange={(e) =>
                          setDraftEffects((prev) => ({
                            ...prev,
                            effectType: e.target.value as WinnerEffectType,
                          }))
                        }
                        className="min-w-0 flex-1 rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-1.5 text-sm text-[#F4F4F6] focus:border-[#4A5068] focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {WINNER_EFFECT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Título de la ventana de resultado */}
                  <div>
                    <label
                      htmlFor="popup-title-input"
                      className="mb-1.5 block text-xs font-medium text-[#B4B8C5]"
                    >
                      Título de la ventana de resultado
                    </label>
                    <input
                      id="popup-title-input"
                      type="text"
                      data-testid="popup-title-input"
                      disabled={!draftEffects.enabled}
                      value={draftEffects.popupTitle}
                      onChange={(e) =>
                        setDraftEffects((prev) => ({
                          ...prev,
                          popupTitle: e.target.value,
                        }))
                      }
                      placeholder="Resultado:"
                      className="w-full rounded-lg border border-[#282C3A] bg-[#10131A] px-3 py-2 text-sm text-[#F4F4F6] placeholder-[#6E7385] focus:border-[#4A5068] focus:outline-none disabled:cursor-not-allowed"
                    />
                  </div>

                  {/* Checkboxes de ocultamiento del elemento ganador */}
                  <div className="space-y-2.5 pt-1">
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#E2E5EE]">
                      <input
                        type="checkbox"
                        data-testid="auto-remove-checkbox"
                        disabled={!draftEffects.enabled}
                        checked={draftEffects.autoRemoveAfter2s}
                        onChange={(e) =>
                          setDraftEffects((prev) => ({
                            ...prev,
                            autoRemoveAfter2s: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-[#343949] bg-[#10131A] accent-[#F4F4F6] disabled:cursor-not-allowed"
                      />
                      <span>Ocultar la opción seleccionada después de 2 segundos</span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#E2E5EE]">
                      <input
                        type="checkbox"
                        data-testid="show-remove-button-checkbox"
                        disabled={!draftEffects.enabled}
                        checked={draftEffects.showRemoveButton}
                        onChange={(e) =>
                          setDraftEffects((prev) => ({
                            ...prev,
                            showRemoveButton: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-[#343949] bg-[#10131A] accent-[#F4F4F6] disabled:cursor-not-allowed"
                      />
                      <span>Mostrar opción para ocultar el elemento ganador</span>
                    </label>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === "design" && (
            <div className="rounded-xl border border-[#222633] bg-[#151821] p-5">
              <h3 className="font-display text-sm font-semibold text-[#F4F4F6]">
                Acabado de estudio de alta precisión
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#9498A6]">
                La ruleta se dibuja actualmente con escalado nítido para pantallas de alta densidad, tipografía con contraste óptico automático y clavijas perimetrales en cada unión. Próximamente podrás personalizar emblemas centrales y temas del bisel desde esta sección.
              </p>
            </div>
          )}
        </div>

        {/* Pie del modal: Cancelar y Aplicar ajustes */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#202430] bg-[#0E1016] px-6 py-4">
          <button
            type="button"
            data-testid="cancel-settings-button"
            onClick={handleCancel}
            className="rounded-xl border border-[#292E3D] bg-[#171A24] px-4 py-2.5 text-sm font-medium text-[#D5D8E2] transition-colors hover:bg-[#212533] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6]"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="apply-settings-button"
            onClick={handleApply}
            className="rounded-xl bg-[#F4F4F6] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6]"
          >
            Aplicar ajustes
          </button>
        </div>
      </div>
    </div>
  );
}
