"use client";

import { useEffect } from "react";
import { EyeOff, Sparkles, X } from "lucide-react";
import { stopSound } from "@/modules/audio-engine";
import { computeWheelSlices } from "@/modules/wheel-engine";
import { useWheelStore } from "@/modules/wheel-store";
import { cancelWinnerEffects } from "@/modules/winner-effects";

export function WinnerDialog() {
  const winner = useWheelStore((s) => s.winner);
  const entries = useWheelStore((s) => s.entries);
  const winnerEffects = useWheelStore((s) => s.winnerEffects);
  const dismissWinner = useWheelStore((s) => s.dismissWinner);
  const hideWinner = useWheelStore((s) => s.hideWinner);

  const shouldRender =
    winner !== null && winnerEffects.enabled && winnerEffects.showPopup;

  useEffect(() => {
    if (!shouldRender) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        stopSound();
        cancelWinnerEffects();
        dismissWinner();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shouldRender, dismissWinner]);

  if (!shouldRender || !winner) return null;

  const slices = computeWheelSlices(entries);
  const winningSlice = slices.find((s) => s.entry.id === winner.id);
  const sharePercent = winningSlice
    ? Math.round(winningSlice.share * 1000) / 10
    : null;

  const resolvedTitle =
    winnerEffects.popupTitle.trim().length > 0
      ? winnerEffects.popupTitle === "Result:"
        ? "Resultado:"
        : winnerEffects.popupTitle
      : "Resultado:";

  const handleDismiss = () => {
    stopSound();
    cancelWinnerEffects();
    dismissWinner();
  };

  const handleRemoveWinner = () => {
    stopSound();
    cancelWinnerEffects();
    hideWinner();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="winner-dialog-title"
        data-testid="winner-modal"
        data-winner-id={winner.id}
        data-animated={winnerEffects.animate ? "true" : "false"}
        className={`relative w-full max-w-md overflow-hidden rounded-2xl border border-[#2B2F3C] bg-[#14171F] shadow-2xl ${
          winnerEffects.animate ? "animate-winner-pop" : ""
        }`}
      >
        {/* Top pigment bar matching winning slice */}
        <div
          className="h-2 w-full"
          style={{ backgroundColor: winner.color }}
        />

        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="inline-flex items-center gap-2 text-sm font-medium text-[#B4B8C5]">
              <Sparkles className="h-4 w-4 text-[#D5D8E2]" />
              <span data-testid="winner-popup-title">{resolvedTitle}</span>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Cerrar ventana de resultado"
              className="rounded-lg p-1 text-[#8E93A4] transition-colors hover:bg-[#222633] hover:text-[#F4F4F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 flex items-center gap-3.5">
            <span
              className="h-4 w-4 shrink-0 rounded-full ring-2 ring-white/20"
              style={{ backgroundColor: winner.color }}
            />
            <h2
              id="winner-dialog-title"
              data-testid="winner-text"
              className="font-display text-2xl font-bold tracking-tight text-[#F4F4F6] sm:text-3xl"
            >
              {winner.text}
            </h2>
          </div>

          {sharePercent !== null && (
            <p className="mt-2.5 text-xs text-[#8E93A4] tabular-nums">
              Peso {winner.weight} ({sharePercent}% de la ruleta activa)
            </p>
          )}

          {winnerEffects.autoRemoveAfter2s && (
            <div
              data-testid="auto-remove-indicator"
              className="mt-4 space-y-1.5 rounded-lg border border-[#252936] bg-[#101219] px-3 py-2"
            >
              <p className="text-xs text-[#B4B8C5]">
                Ocultando opción seleccionada automáticamente en 2 s…
              </p>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#222633]">
                <div
                  className="animate-countdown-2s h-full w-full rounded-full"
                  style={{ backgroundColor: winner.color }}
                />
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            {winnerEffects.showRemoveButton && (
              <button
                type="button"
                data-testid="remove-winner-button"
                onClick={handleRemoveWinner}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2A2E3B] bg-[#1B1F2A] px-4 py-2.5 text-sm font-medium text-[#D5D8E2] transition-colors hover:bg-[#242938] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6]"
              >
                <EyeOff className="h-4 w-4 text-[#9498A6]" />
                <span>Ocultar ganadora</span>
              </button>
            )}
            <button
              type="button"
              data-testid="close-winner-button"
              autoFocus
              onClick={handleDismiss}
              className="inline-flex items-center justify-center rounded-xl bg-[#F4F4F6] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6]"
            >
              Continuar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
