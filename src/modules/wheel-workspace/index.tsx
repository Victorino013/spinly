"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  CopyPlus,
  Disc3,
  FilePlus2,
  FolderHeart,
  Pencil,
  Save,
  X,
} from "lucide-react";
import { stopSound, unlockAudio } from "@/modules/audio-engine";
import { computeWheelSlices } from "@/modules/wheel-engine";
import { UNTITLED_WHEEL_NAME, useWheelStore } from "@/modules/wheel-store";
import { cancelWinnerEffects } from "@/modules/winner-effects";
import { EntriesPanel } from "./entries-panel";
import { ImportEntriesDialog } from "./import-entries-dialog";
import { MyWheelsDrawer } from "./my-wheels-drawer";
import { WheelSettingsDialog } from "./wheel-settings-dialog";
import { WheelStage } from "./wheel-stage";
import { WinnerDialog } from "./winner-dialog";

type TitlePromptMode = "save-initial" | "save-as-new" | null;

export function WheelWorkspace() {
  const entries = useWheelStore((s) => s.entries);
  const wheelTitle = useWheelStore((s) => s.wheelTitle);
  const activeWheelId = useWheelStore((s) => s.activeWheelId);
  const savedWheelsCount = useWheelStore((s) => s.savedWheels.length);
  const isSpinning = useWheelStore((s) => s.isSpinning);
  const winner = useWheelStore((s) => s.winner);
  const isSettingsOpen = useWheelStore((s) => s.isSettingsOpen);
  const isImportOpen = useWheelStore((s) => s.isImportOpen);
  const isLibraryOpen = useWheelStore((s) => s.isLibraryOpen);
  const importNotification = useWheelStore((s) => s.importNotification);
  const saveFeedback = useWheelStore((s) => s.saveFeedback);
  const winnerEffects = useWheelStore((s) => s.winnerEffects);

  const setWheelTitle = useWheelStore((s) => s.setWheelTitle);
  const saveCurrentWheel = useWheelStore((s) => s.saveCurrentWheel);
  const saveAsNewWheel = useWheelStore((s) => s.saveAsNewWheel);
  const createNewWheel = useWheelStore((s) => s.createNewWheel);
  const openLibrary = useWheelStore((s) => s.openLibrary);
  const clearImportNotification = useWheelStore(
    (s) => s.clearImportNotification,
  );
  const clearSaveFeedback = useWheelStore((s) => s.clearSaveFeedback);
  const startSpin = useWheelStore((s) => s.startSpin);
  const hideEntryById = useWheelStore((s) => s.hideEntryById);

  const [promptMode, setPromptMode] = useState<TitlePromptMode>(null);
  const [promptTitleDraft, setPromptTitleDraft] = useState("");

  // Hydrate persisted localStorage entries, savedWheels, and settings after mount
  useEffect(() => {
    void useWheelStore.persist.rehydrate();
  }, []);

  // Safe 2-second auto-removal timer with cleanup on unmount, dismissal, or new spin
  useEffect(() => {
    if (
      !winner ||
      isSpinning ||
      !winnerEffects.enabled ||
      !winnerEffects.autoRemoveAfter2s
    ) {
      return;
    }

    const targetId = winner.id;
    const timerId = window.setTimeout(() => {
      hideEntryById(targetId);
    }, 2000);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    winner,
    isSpinning,
    winnerEffects.enabled,
    winnerEffects.autoRemoveAfter2s,
    hideEntryById,
  ]);

  // Auto-clear import notification
  useEffect(() => {
    if (!importNotification) return;
    const timerId = window.setTimeout(() => {
      clearImportNotification();
    }, 3200);
    return () => window.clearTimeout(timerId);
  }, [importNotification, clearImportNotification]);

  // Auto-clear save status indicator
  useEffect(() => {
    if (!saveFeedback) return;
    const timerId = window.setTimeout(() => {
      clearSaveFeedback();
    }, 2600);
    return () => window.clearTimeout(timerId);
  }, [saveFeedback, clearSaveFeedback]);

  // Keyboard shortcut Ctrl+Enter / Cmd+Enter to spin
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        if (
          !isSpinning &&
          !winner &&
          !isSettingsOpen &&
          !isImportOpen &&
          !isLibraryOpen &&
          !promptMode
        ) {
          event.preventDefault();
          void unlockAudio();
          stopSound();
          cancelWinnerEffects();
          startSpin();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isSpinning,
    winner,
    isSettingsOpen,
    isImportOpen,
    isLibraryOpen,
    promptMode,
    startSpin,
  ]);

  const handleSaveButtonClick = () => {
    if (isSpinning) return;
    const trimmed = wheelTitle.trim();
    if (
      activeWheelId === null &&
      (!trimmed || trimmed === UNTITLED_WHEEL_NAME)
    ) {
      setPromptTitleDraft("");
      setPromptMode("save-initial");
      return;
    }
    saveCurrentWheel();
  };

  const handleSaveAsNewClick = () => {
    if (isSpinning) return;
    const base = wheelTitle.trim() || UNTITLED_WHEEL_NAME;
    setPromptTitleDraft(activeWheelId ? `${base} (copia)` : base);
    setPromptMode("save-as-new");
  };

  const handleConfirmPromptSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = promptTitleDraft.trim() || UNTITLED_WHEEL_NAME;
    if (promptMode === "save-as-new") {
      saveAsNewWheel(finalName);
    } else {
      saveCurrentWheel(finalName);
    }
    setPromptMode(null);
  };

  const activeCount = computeWheelSlices(entries).length;

  return (
    <div className="flex min-h-dvh flex-col bg-[#09090B] text-[#F4F4F6]">
      {/* Studio Top Bar: Brand + Editable Wheel Title + Library Controls */}
      <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#1E212B] bg-[#0B0D11] px-4 py-2 sm:px-6">
        {/* Brand & Editable Wheel Title */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#282C3A] bg-[#151821] text-[#F4F4F6]">
              <Disc3 className="h-4 w-4" />
            </span>
            <span className="font-display hidden text-lg font-bold tracking-tight text-[#F4F4F6] sm:inline">
              Spinly
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden h-5 w-px bg-[#222633] sm:inline-block"
          />

          <div className="group relative flex min-w-0 max-w-xs flex-1 items-center">
            <input
              type="text"
              data-testid="wheel-title-input"
              aria-label="Título de la ruleta actual"
              disabled={isSpinning}
              value={wheelTitle}
              onChange={(e) => setWheelTitle(e.target.value)}
              onBlur={() => {
                if (!wheelTitle.trim()) {
                  setWheelTitle(UNTITLED_WHEEL_NAME);
                }
              }}
              placeholder={UNTITLED_WHEEL_NAME}
              className="font-display w-full truncate rounded-lg border border-transparent bg-transparent px-2.5 py-1 pr-7 text-sm font-semibold text-[#F4F4F6] transition-colors placeholder:text-[#6E7385] hover:border-[#252936] hover:bg-[#13161E] focus:border-[#454C63] focus:bg-[#13161E] focus:outline-none disabled:opacity-60"
            />
            <Pencil className="pointer-events-none absolute right-2 h-3 w-3 text-[#6E7385] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-0" />
          </div>

          {saveFeedback && (
            <span
              role="status"
              data-testid="save-feedback-badge"
              className="hidden shrink-0 items-center gap-1 rounded-full border border-[#1E4D3B] bg-[#112920] px-2.5 py-0.5 text-xs font-medium text-[#34D399] md:inline-flex"
            >
              <Check className="h-3 w-3" />
              <span>{saveFeedback}</span>
            </span>
          )}
        </div>

        {/* Save, New & Mis Ruletas Controls */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="save-wheel-button"
            disabled={isSpinning}
            onClick={handleSaveButtonClick}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2B3040] bg-[#171A24] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#3B4258] hover:bg-[#1F2432] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5 text-[#B4B8C5]" />
            <span>Guardar</span>
          </button>

          <button
            type="button"
            data-testid="save-as-new-button"
            disabled={isSpinning}
            title="Guardar como nueva ruleta"
            onClick={handleSaveAsNewClick}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#252936] bg-[#13161E] px-2.5 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#34394B] hover:bg-[#1B1F2B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <CopyPlus className="h-3.5 w-3.5 text-[#9498A6]" />
            <span className="hidden md:inline">Guardar como nueva</span>
          </button>

          <button
            type="button"
            data-testid="new-wheel-button"
            disabled={isSpinning}
            title="Crear nueva ruleta en blanco"
            onClick={() => {
              stopSound();
              cancelWinnerEffects();
              createNewWheel();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#252936] bg-[#13161E] px-2.5 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#34394B] hover:bg-[#1B1F2B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-[#9498A6]" />
            <span className="hidden lg:inline">Nueva ruleta</span>
          </button>

          <button
            type="button"
            data-testid="open-my-wheels-button"
            disabled={isSpinning}
            onClick={openLibrary}
            className="inline-flex items-center gap-2 rounded-lg bg-[#F4F4F6] px-3 py-1.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FolderHeart className="h-3.5 w-3.5" />
            <span>Mis Ruletas</span>
            <span
              data-testid="my-wheels-count"
              className="rounded-full bg-[#09090B]/15 px-1.5 py-0.2 text-[11px] font-bold text-[#09090B] tabular-nums"
            >
              {savedWheelsCount}
            </span>
          </button>

          <span className="hidden rounded-full border border-[#232631] bg-[#13151C] px-2.5 py-1 text-xs font-medium text-[#D5D8E2] tabular-nums xl:inline-block">
            {activeCount} {activeCount === 1 ? "activa" : "activas"}
          </span>
        </div>
      </header>

      {/* Left Wheel Stage + Right Entries Workbench */}
      <main className="flex flex-1 flex-col lg:flex-row">
        <WheelStage />
        <EntriesPanel />
      </main>

      <ImportEntriesDialog />
      <MyWheelsDrawer />
      <WheelSettingsDialog />
      <WinnerDialog />

      {/* Diálogo compacto para nombrar ruleta nueva o Guardar como nueva */}
      {promptMode !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPromptMode(null);
          }}
        >
          <form
            onSubmit={handleConfirmPromptSave}
            role="dialog"
            aria-modal="true"
            data-testid="save-name-dialog"
            className="w-full max-w-sm rounded-2xl border border-[#292D3B] bg-[#12151C] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#F4F4F6]">
                {promptMode === "save-as-new"
                  ? "Guardar como nueva ruleta"
                  : "Guardar ruleta"}
              </h3>
              <button
                type="button"
                onClick={() => setPromptMode(null)}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-[#8E93A4] hover:bg-[#1E222E] hover:text-[#F4F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label
              htmlFor="save-wheel-name-input"
              className="mt-3 block text-xs text-[#9498A6]"
            >
              Asigna un nombre para identificarla en Mis Ruletas:
            </label>
            <input
              id="save-wheel-name-input"
              type="text"
              data-testid="save-name-input"
              autoFocus
              value={promptTitleDraft}
              onChange={(e) => setPromptTitleDraft(e.target.value)}
              placeholder="Ej. Sorteo de viernes, Equipos..."
              className="mt-2 w-full rounded-xl border border-[#2A2F3F] bg-[#0E1117] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder-[#6E7385] focus:border-[#4A5068] focus:outline-none"
            />

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPromptMode(null)}
                className="rounded-xl border border-[#292E3D] bg-[#171A24] px-3.5 py-2 text-xs font-medium text-[#D5D8E2] hover:bg-[#212533]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="confirm-save-name-button"
                className="rounded-xl bg-[#F4F4F6] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-white"
              >
                Guardar ruleta
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmación visual discreta al importar */}
      {importNotification && (
        <div
          role="status"
          aria-live="polite"
          data-testid="import-toast"
          className="fixed bottom-5 left-5 z-40 inline-flex items-center gap-2.5 rounded-xl border border-[#2B3040] bg-[#141821] px-4 py-2.5 text-xs font-medium text-[#F4F4F6] shadow-xl"
        >
          <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
          <span>{importNotification}</span>
        </div>
      )}
    </div>
  );
}
