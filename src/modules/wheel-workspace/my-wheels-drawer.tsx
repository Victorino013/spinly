"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Disc3,
  FilePlus2,
  FolderHeart,
  Pencil,
  Save,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { stopSound } from "@/modules/audio-engine";
import { useWheelStore, type SavedWheel } from "@/modules/wheel-store";
import { cancelWinnerEffects } from "@/modules/winner-effects";

const dateFormatter = new Intl.DateTimeFormat("es", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function formatUpdatedAt(timestamp: number): string {
  try {
    return dateFormatter.format(new Date(timestamp));
  } catch {
    return "";
  }
}

export function MyWheelsDrawer() {
  const isOpen = useWheelStore((s) => s.isLibraryOpen);
  if (!isOpen) return null;
  return <MyWheelsDrawerBody />;
}

function MyWheelsDrawerBody() {
  const savedWheels = useWheelStore((s) => s.savedWheels);
  const activeWheelId = useWheelStore((s) => s.activeWheelId);
  const isSpinning = useWheelStore((s) => s.isSpinning);
  const closeLibrary = useWheelStore((s) => s.closeLibrary);
  const loadSavedWheel = useWheelStore((s) => s.loadSavedWheel);
  const saveCurrentWheel = useWheelStore((s) => s.saveCurrentWheel);
  const createNewWheel = useWheelStore((s) => s.createNewWheel);
  const renameSavedWheel = useWheelStore((s) => s.renameSavedWheel);
  const duplicateSavedWheel = useWheelStore((s) => s.duplicateSavedWheel);
  const deleteSavedWheel = useWheelStore((s) => s.deleteSavedWheel);

  const [query, setQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeLibrary();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeLibrary]);

  const filteredWheels = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    if (!q) return savedWheels;
    return savedWheels.filter((w) =>
      w.title.toLocaleLowerCase("es").includes(q),
    );
  }, [savedWheels, query]);

  const handleLoadWheel = (wheel: SavedWheel) => {
    if (isSpinning) return;
    stopSound();
    cancelWinnerEffects();
    loadSavedWheel(wheel.id);
  };

  const startRename = (wheel: SavedWheel) => {
    setConfirmDeleteId(null);
    setRenamingId(wheel.id);
    setRenameDraft(wheel.title);
  };

  const commitRename = (id: string) => {
    if (renameDraft.trim()) {
      renameSavedWheel(id, renameDraft.trim());
    }
    setRenamingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeLibrary();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="my-wheels-title"
        data-testid="my-wheels-drawer"
        className="flex h-full w-full max-w-md flex-col border-l border-[#262A38] bg-[#10131A] text-[#F4F4F6] shadow-2xl"
      >
        {/* Encabezado */}
        <div className="flex items-center justify-between border-b border-[#1F2330] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FolderHeart className="h-4 w-4 text-[#B4B8C5]" />
            <h2
              id="my-wheels-title"
              className="font-display text-lg font-semibold tracking-tight text-[#F4F4F6]"
            >
              Mis Ruletas
            </h2>
            <span className="rounded-full border border-[#282C3A] bg-[#181C26] px-2 py-0.5 text-xs font-medium text-[#B4B8C5] tabular-nums">
              {savedWheels.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => {
                stopSound();
                cancelWinnerEffects();
                createNewWheel();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#282C3A] bg-[#171A24] px-2.5 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:bg-[#202432] disabled:opacity-45"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Nueva</span>
            </button>

            <button
              type="button"
              onClick={closeLibrary}
              aria-label="Cerrar Mis Ruletas"
              className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#1E222E] hover:text-[#F4F4F6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Buscador rápido cuando existen ruletas */}
        {savedWheels.length > 0 && (
          <div className="border-b border-[#1F2330] px-6 py-3">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#7E8394]" />
              <input
                type="search"
                data-testid="my-wheels-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar ruleta por nombre…"
                className="w-full rounded-xl border border-[#252936] bg-[#151821] py-2 pr-3 pl-9 text-sm text-[#F4F4F6] placeholder-[#6E7385] focus:border-[#4A5068] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Lista de ruletas guardadas o estado vacío */}
        <div className="studio-scroll flex-1 space-y-3 overflow-y-auto px-6 py-5">
          {savedWheels.length === 0 ? (
            <div
              data-testid="my-wheels-empty"
              className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#262A38] bg-[#13161E] px-6 py-12 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#292E3D] bg-[#191D28] text-[#B4B8C5]">
                <Disc3 className="h-6 w-6" />
              </div>
              <h3 className="font-display mt-4 text-base font-semibold text-[#F4F4F6]">
                Aún no tienes ruletas guardadas
              </h3>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#8E93A4]">
                Guarda tus listas de opciones, colores, sonidos y efectos para alternar entre distintas ruletas al instante.
              </p>
              <button
                type="button"
                onClick={() => saveCurrentWheel()}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#F4F4F6] px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-white"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Guardar ruleta actual</span>
              </button>
            </div>
          ) : filteredWheels.length === 0 ? (
            <div className="rounded-xl border border-[#222633] bg-[#141720] px-4 py-8 text-center text-sm text-[#8E93A4]">
              No se encontraron ruletas que coincidan con &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filteredWheels.map((wheel) => {
              const isActive = wheel.id === activeWheelId;
              const isRenaming = renamingId === wheel.id;
              const isConfirmingDelete = confirmDeleteId === wheel.id;
              const previewColors = wheel.segments
                .filter((s) => !s.hidden)
                .slice(0, 8)
                .map((s) => s.color);

              return (
                <div
                  key={wheel.id}
                  data-testid="saved-wheel-card"
                  data-wheel-id={wheel.id}
                  data-active={isActive ? "true" : "false"}
                  onClick={() => {
                    if (!isRenaming && !isConfirmingDelete) {
                      handleLoadWheel(wheel);
                    }
                  }}
                  className={`group rounded-xl border p-4 transition-colors ${
                    !isRenaming && !isConfirmingDelete ? "cursor-pointer" : ""
                  } ${
                    isActive
                      ? "border-[#454C63] bg-[#181C27]"
                      : "border-[#232734] bg-[#141720] hover:border-[#34394B] hover:bg-[#171B25]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            commitRename(wheel.id);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            data-testid="rename-wheel-input"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-[#4A5068] bg-[#0F1117] px-2.5 py-1 text-sm font-medium text-[#F4F4F6] focus:outline-none"
                          />
                          <button
                            type="submit"
                            data-testid="confirm-rename-button"
                            aria-label="Confirmar nuevo nombre"
                            className="rounded-lg bg-[#F4F4F6] p-1.5 text-[#09090B] hover:bg-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            aria-label="Cancelar cambio de nombre"
                            className="rounded-lg border border-[#2B3040] bg-[#191D28] p-1.5 text-[#9498A6] hover:text-[#F4F4F6]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-2">
                          <h3 className="font-display truncate text-sm font-semibold text-[#F4F4F6]">
                            {wheel.title}
                          </h3>
                          {isActive && (
                            <span
                              data-testid="active-wheel-badge"
                              className="shrink-0 rounded-full border border-[#1E4D3B] bg-[#112920] px-2 py-0.5 text-[10px] font-medium text-[#34D399]"
                            >
                              Activa
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-1 flex items-center gap-2.5 text-xs text-[#8E93A4] tabular-nums">
                        <span>
                          {wheel.segments.length}{" "}
                          {wheel.segments.length === 1 ? "opción" : "opciones"}
                        </span>
                        <span className="text-[#6E7385]">
                          {formatUpdatedAt(wheel.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Vista previa de la paleta de colores */}
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div
                      aria-label="Paleta de colores"
                      className="flex items-center gap-1.5"
                    >
                      {previewColors.map((hex, idx) => (
                        <span
                          key={`${wheel.id}-color-${idx}`}
                          className="h-3 w-3 rounded-full ring-1 ring-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      {wheel.segments.length > previewColors.length && (
                        <span className="text-[11px] text-[#7E8394] tabular-nums">
                          +{wheel.segments.length - previewColors.length}
                        </span>
                      )}
                    </div>

                    {/* Acciones por tarjeta */}
                    {!isConfirmingDelete && !isRenaming && (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-testid="load-wheel-button"
                          onClick={() => handleLoadWheel(wheel)}
                          className="rounded-lg border border-[#2A2F3F] bg-[#1B1F2B] px-2.5 py-1 text-xs font-medium text-[#E2E5EE] transition-colors hover:bg-[#252A3A]"
                        >
                          Cargar
                        </button>
                        <button
                          type="button"
                          data-testid="rename-wheel-button"
                          title="Renombrar ruleta"
                          aria-label={`Renombrar ${wheel.title}`}
                          onClick={() => startRename(wheel)}
                          className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#212634] hover:text-[#F4F4F6]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid="duplicate-wheel-button"
                          title="Duplicar ruleta"
                          aria-label={`Duplicar ${wheel.title}`}
                          onClick={() => duplicateSavedWheel(wheel.id)}
                          className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#212634] hover:text-[#F4F4F6]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid="delete-wheel-button"
                          title="Eliminar ruleta"
                          aria-label={`Eliminar ${wheel.title}`}
                          onClick={() => {
                            setRenamingId(null);
                            setConfirmDeleteId(wheel.id);
                          }}
                          className="rounded-lg p-1.5 text-[#8E93A4] transition-colors hover:bg-[#2A1A20] hover:text-[#FB7185]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Confirmación rápida de eliminación */}
                  {isConfirmingDelete && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#5C2330] bg-[#211217] px-3 py-2 text-xs"
                    >
                      <span className="text-[#FDA4AF]">
                        ¿Eliminar esta ruleta guardada?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-[#3B232B] bg-[#181014] px-2.5 py-1 text-[#D5D8E2] hover:bg-[#24181E]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          data-testid="confirm-delete-wheel-button"
                          onClick={() => {
                            deleteSavedWheel(wheel.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-md bg-[#E11D48] px-2.5 py-1 font-semibold text-white hover:bg-[#F43F5E]"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
