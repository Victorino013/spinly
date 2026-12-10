"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpZA,
  Eye,
  EyeOff,
  Play,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { computeWheelSlices, type WheelEntry } from "@/modules/wheel-engine";
import { stopSound, unlockAudio } from "@/modules/audio-engine";
import { useWheelStore } from "@/modules/wheel-store";
import { cancelWinnerEffects } from "@/modules/winner-effects";

type EditorMode = "list" | "text";

const ROW_HEIGHT = 42;
const ROW_GAP = 6;
const ROW_STRIDE = ROW_HEIGHT + ROW_GAP;
const OVERSCAN = 8;
const VIRTUALIZE_THRESHOLD = 40;
const SEARCH_SHOW_THRESHOLD = 25;
const BULK_DEBOUNCE_CHAR_THRESHOLD = 8000;
const BULK_DEBOUNCE_MS = 150;

interface EntryRowProps {
  readonly entry: WheelEntry;
  readonly isSpinning: boolean;
  readonly onUpdate: (
    id: string,
    patch: Partial<Pick<WheelEntry, "text" | "color" | "weight" | "hidden">>,
  ) => void;
  readonly onRemove: (id: string) => void;
}

const EntryRow = memo(function EntryRow({
  entry,
  isSpinning,
  onUpdate,
  onRemove,
}: EntryRowProps) {
  return (
    <div
      data-testid="entry-row"
      className={`group flex h-[42px] items-center gap-2 rounded-lg border px-2.5 transition-colors ${
        entry.hidden
          ? "border-[#1B1E26] bg-[#111318] opacity-55"
          : "border-[#222530] bg-[#161921] hover:border-[#2E3342]"
      }`}
    >
      {/* Color swatch picker */}
      <input
        type="color"
        aria-label={`Color de ${entry.text}`}
        disabled={isSpinning}
        value={entry.color}
        onChange={(e) => onUpdate(entry.id, { color: e.target.value })}
        className="swatch-input h-5 w-5 shrink-0 cursor-pointer"
      />

      {/* Editable label */}
      <input
        type="text"
        aria-label="Nombre de la opción"
        disabled={isSpinning}
        value={entry.text}
        onChange={(e) => onUpdate(entry.id, { text: e.target.value })}
        className={`min-w-0 flex-1 bg-transparent py-1 text-sm focus:outline-none ${
          entry.hidden ? "text-[#8E93A4] line-through" : "text-[#F4F4F6]"
        }`}
      />

      {/* Visibility toggle */}
      <button
        type="button"
        disabled={isSpinning}
        onClick={() => onUpdate(entry.id, { hidden: !entry.hidden })}
        aria-label={
          entry.hidden ? "Mostrar en la ruleta" : "Ocultar de la ruleta"
        }
        title={entry.hidden ? "Mostrar en la ruleta" : "Ocultar de la ruleta"}
        className="rounded-md p-1.5 text-[#8E93A4] transition-colors hover:bg-[#232734] hover:text-[#F4F4F6] disabled:opacity-40"
      >
        {entry.hidden ? (
          <EyeOff className="h-3.5 w-3.5" />
        ) : (
          <Eye className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Delete entry */}
      <button
        type="button"
        disabled={isSpinning}
        onClick={() => onRemove(entry.id)}
        aria-label={`Eliminar ${entry.text}`}
        title="Eliminar opción"
        className="rounded-md p-1.5 text-[#7E8394] transition-colors hover:bg-[#2A1B20] hover:text-[#F43F5E] disabled:opacity-40"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
});

export function EntriesPanel() {
  const entries = useWheelStore((s) => s.entries);
  const isSpinning = useWheelStore((s) => s.isSpinning);
  const sortDirection = useWheelStore((s) => s.sortDirection);
  const addEntry = useWheelStore((s) => s.addEntry);
  const updateEntry = useWheelStore((s) => s.updateEntry);
  const removeEntry = useWheelStore((s) => s.removeEntry);
  const syncFromMultilineText = useWheelStore((s) => s.syncFromMultilineText);
  const shuffle = useWheelStore((s) => s.shuffle);
  const sortEntries = useWheelStore((s) => s.sortEntries);
  const resetDefaults = useWheelStore((s) => s.resetDefaults);
  const startSpin = useWheelStore((s) => s.startSpin);
  const openImport = useWheelStore((s) => s.openImport);

  const [mode, setMode] = useState<EditorMode>("list");
  const [draftText, setDraftText] = useState("");
  const [bulkDraft, setBulkDraft] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);

  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const pendingBulkRef = useRef<string | null>(null);

  const flushBulkSync = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingBulkRef.current !== null) {
      const pending = pendingBulkRef.current;
      pendingBulkRef.current = null;
      syncFromMultilineText(pending);
    }
  }, [syncFromMultilineText]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (mode !== "list") return;
    const el = listContainerRef.current;
    if (!el) return;

    const updateHeight = () => {
      const measured = el.clientHeight;
      if (measured > 0) {
        setViewportHeight(measured);
      }
    };
    updateHeight();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      updateHeight();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mode]);

  const slices = useMemo(() => computeWheelSlices(entries), [entries]);
  const canSpin = slices.length > 0 && !isSpinning;

  const showSearch = entries.length >= SEARCH_SHOW_THRESHOLD;
  const normalizedQuery = showSearch
    ? searchQuery.trim().toLocaleLowerCase("es")
    : "";

  const filteredEntries = useMemo(() => {
    if (!normalizedQuery) return entries;
    return entries.filter((entry) =>
      entry.text.toLocaleLowerCase("es").includes(normalizedQuery),
    );
  }, [entries, normalizedQuery]);

  const shouldVirtualize = filteredEntries.length > VIRTUALIZE_THRESHOLD;
  const totalVirtualHeight = filteredEntries.length * ROW_STRIDE;

  const { startIndex, endIndex } = useMemo(() => {
    if (!shouldVirtualize) {
      return { startIndex: 0, endIndex: filteredEntries.length };
    }
    const maxScroll = Math.max(0, totalVirtualHeight - viewportHeight);
    const effectiveScroll = Math.min(scrollTop, maxScroll);
    const rawStart = Math.floor(effectiveScroll / ROW_STRIDE) - OVERSCAN;
    const rawEnd =
      Math.ceil((effectiveScroll + viewportHeight) / ROW_STRIDE) + OVERSCAN;
    return {
      startIndex: Math.max(0, rawStart),
      endIndex: Math.min(filteredEntries.length, rawEnd),
    };
  }, [
    shouldVirtualize,
    filteredEntries.length,
    totalVirtualHeight,
    viewportHeight,
    scrollTop,
  ]);

  const visibleEntries = useMemo(
    () =>
      shouldVirtualize
        ? filteredEntries.slice(startIndex, endIndex)
        : filteredEntries,
    [shouldVirtualize, filteredEntries, startIndex, endIndex],
  );

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() || isSpinning) return;
    addEntry(draftText.trim());
    setDraftText("");
    if (searchQuery) {
      setSearchQuery("");
    }
    window.requestAnimationFrame(() => {
      const el = listContainerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        setScrollTop(el.scrollTop);
      }
    });
  };

  const multilineValue =
    bulkDraft !== null ? bulkDraft : entries.map((e) => e.text).join("\n");

  return (
    <aside
      aria-label="Editor de opciones"
      className="flex w-full flex-col border-t border-[#1E212B] bg-[#0F1115] lg:h-[calc(100dvh-3.5rem)] lg:w-[430px] lg:border-t-0 lg:border-l xl:w-[460px]"
    >
      {/* Top workbench bar */}
      <div className="flex flex-col gap-3 border-b border-[#1E212B] px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
              Opciones de la ruleta
            </h2>
            <p className="text-xs text-[#8E93A4] tabular-nums">
              {slices.length} visibles de {entries.length} registradas
            </p>
          </div>

          {/* Segmented mode switch: Lista vs Texto */}
          <div
            role="tablist"
            aria-label="Modo de edición"
            className="inline-flex rounded-lg border border-[#232631] bg-[#161920] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "list"}
              onClick={() => {
                flushBulkSync();
                setBulkDraft(null);
                setMode("list");
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === "list"
                  ? "bg-[#262A36] text-[#F4F4F6]"
                  : "text-[#8E93A4] hover:text-[#D5D8E2]"
              }`}
            >
              Lista
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "text"}
              onClick={() => {
                setBulkDraft(entries.map((e) => e.text).join("\n"));
                setMode("text");
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === "text"
                  ? "bg-[#262A36] text-[#F4F4F6]"
                  : "text-[#8E93A4] hover:text-[#D5D8E2]"
              }`}
            >
              Texto
            </button>
          </div>
        </div>

        {/* Action controls: Shuffle, Sort, Reset */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="shuffle-button"
            disabled={isSpinning || entries.length < 2}
            onClick={() => {
              flushBulkSync();
              shuffle();
              if (mode === "text") {
                setBulkDraft(
                  useWheelStore
                    .getState()
                    .entries.map((e) => e.text)
                    .join("\n"),
                );
              }
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#232631] bg-[#161920] px-3 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#323646] hover:bg-[#1C2029] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Shuffle className="h-3.5 w-3.5 text-[#9498A6]" />
            <span>Mezclar</span>
          </button>

          <button
            type="button"
            data-testid="sort-button"
            disabled={isSpinning || entries.length < 2}
            onClick={() => {
              flushBulkSync();
              sortEntries();
              if (mode === "text") {
                setBulkDraft(
                  useWheelStore
                    .getState()
                    .entries.map((e) => e.text)
                    .join("\n"),
                );
              }
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#232631] bg-[#161920] px-3 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#323646] hover:bg-[#1C2029] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {sortDirection === "asc" ? (
              <ArrowDownAZ className="h-3.5 w-3.5 text-[#9498A6]" />
            ) : (
              <ArrowUpZA className="h-3.5 w-3.5 text-[#9498A6]" />
            )}
            <span>Ordenar</span>
          </button>

          <button
            type="button"
            data-testid="open-import-button"
            disabled={isSpinning}
            onClick={() => {
              flushBulkSync();
              setBulkDraft(null);
              openImport();
            }}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#232631] bg-[#161920] px-3 py-1.5 text-xs font-medium text-[#D5D8E2] transition-colors hover:border-[#323646] hover:bg-[#1C2029] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Upload className="h-3.5 w-3.5 text-[#9498A6]" />
            <span>Importar</span>
          </button>

          <button
            type="button"
            title="Restaurar opciones iniciales"
            aria-label="Restaurar opciones iniciales"
            disabled={isSpinning}
            onClick={() => {
              flushBulkSync();
              setSearchQuery("");
              resetDefaults();
              if (mode === "text") {
                setBulkDraft(
                  useWheelStore
                    .getState()
                    .entries.map((e) => e.text)
                    .join("\n"),
                );
              }
            }}
            className="inline-flex items-center justify-center rounded-lg border border-[#232631] bg-[#161920] p-1.5 text-[#9498A6] transition-colors hover:border-[#323646] hover:bg-[#1C2029] hover:text-[#F4F4F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Editor Body */}
      {mode === "list" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Quick Add Form */}
          <form
            onSubmit={handleQuickAdd}
            className="flex items-center gap-2 border-b border-[#1E212B] px-5 py-3"
          >
            <input
              type="text"
              data-testid="new-entry-input"
              value={draftText}
              disabled={isSpinning}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Escribe una nueva opción..."
              className="min-w-0 flex-1 rounded-lg border border-[#232631] bg-[#14171E] px-3 py-2 text-sm text-[#F4F4F6] placeholder-[#6E7385] transition-colors focus:border-[#4A5068] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              data-testid="add-entry-button"
              disabled={isSpinning || !draftText.trim()}
              aria-label="Agregar opción"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#1C202A] px-3 py-2 text-sm font-medium text-[#F4F4F6] transition-colors hover:bg-[#252A37] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              <span>Agregar</span>
            </button>
          </form>

          {/* Discreet filter bar for large entry lists */}
          {showSearch && (
            <div className="border-b border-[#1E212B] px-5 py-2.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#7E8394]" />
                <input
                  type="text"
                  data-testid="entries-search-input"
                  aria-label="Buscar entre opciones"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setScrollTop(0);
                    if (listContainerRef.current) {
                      listContainerRef.current.scrollTop = 0;
                    }
                  }}
                  placeholder={`Buscar entre ${entries.length} opciones…`}
                  className="w-full rounded-lg border border-[#232631] bg-[#14171E] py-1.5 pr-8 pl-8 text-xs text-[#F4F4F6] placeholder-[#6E7385] transition-colors focus:border-[#4A5068] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setSearchQuery("");
                      setScrollTop(0);
                    }}
                    className="absolute right-2 rounded p-0.5 text-[#7E8394] hover:text-[#F4F4F6]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {normalizedQuery && (
                <p className="mt-1.5 text-[11px] text-[#8E93A4] tabular-nums">
                  {filteredEntries.length}{" "}
                  {filteredEntries.length === 1
                    ? "coincidencia"
                    : "coincidencias"}
                </p>
              )}
            </div>
          )}

          {/* Column guide */}
          {filteredEntries.length > 0 && (
            <div className="flex items-center justify-between px-5 pt-2.5 pb-1 text-[11px] font-medium text-[#7E8394]">
              <span>Opción y color</span>
              <span>Acciones</span>
            </div>
          )}

          {/* Interactive Entries List (virtualized above 40 rows) */}
          <div
            ref={listContainerRef}
            onScroll={(e) => {
              if (shouldVirtualize) {
                setScrollTop(e.currentTarget.scrollTop);
              }
            }}
            className="studio-scroll min-h-[220px] flex-1 overflow-y-auto px-5 py-2"
          >
            {entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#252936] px-4 py-10 text-center">
                <p className="text-sm font-medium text-[#D5D8E2]">
                  La lista está vacía
                </p>
                <p className="mt-1 max-w-[240px] text-xs text-[#7E8394]">
                  Escribe una opción arriba o cambia al modo Texto para pegar varias líneas a la vez.
                </p>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#252936] px-4 py-8 text-center">
                <p className="text-xs text-[#9498A6]">
                  No hay opciones que coincidan con &ldquo;{searchQuery}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mt-2.5 rounded-lg border border-[#282C3A] bg-[#161920] px-3 py-1 text-xs font-medium text-[#D5D8E2] hover:bg-[#1E222D]"
                >
                  Mostrar todas
                </button>
              </div>
            ) : shouldVirtualize ? (
              <div
                className="relative w-full"
                style={{ height: `${totalVirtualHeight}px` }}
              >
                {visibleEntries.map((entry, offset) => {
                  const rowIndex = startIndex + offset;
                  return (
                    <div
                      key={entry.id}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        transform: `translateY(${rowIndex * ROW_STRIDE}px)`,
                      }}
                    >
                      <EntryRow
                        entry={entry}
                        isSpinning={isSpinning}
                        onUpdate={updateEntry}
                        onRemove={removeEntry}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1.5">
                {visibleEntries.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    isSpinning={isSpinning}
                    onUpdate={updateEntry}
                    onRemove={removeEntry}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          <label
            htmlFor="bulk-entries-textarea"
            className="mb-2 text-xs text-[#9498A6]"
          >
            Escribe una opción por línea. La ruleta se actualiza al instante.
          </label>
          <textarea
            id="bulk-entries-textarea"
            data-testid="bulk-textarea"
            disabled={isSpinning}
            value={multilineValue}
            onChange={(e) => {
              const val = e.target.value;
              setBulkDraft(val);
              if (val.length <= BULK_DEBOUNCE_CHAR_THRESHOLD) {
                if (debounceTimerRef.current !== null) {
                  window.clearTimeout(debounceTimerRef.current);
                  debounceTimerRef.current = null;
                }
                pendingBulkRef.current = null;
                syncFromMultilineText(val);
              } else {
                pendingBulkRef.current = val;
                if (debounceTimerRef.current !== null) {
                  window.clearTimeout(debounceTimerRef.current);
                }
                debounceTimerRef.current = window.setTimeout(() => {
                  debounceTimerRef.current = null;
                  if (pendingBulkRef.current !== null) {
                    const pending = pendingBulkRef.current;
                    pendingBulkRef.current = null;
                    syncFromMultilineText(pending);
                  }
                }, BULK_DEBOUNCE_MS);
              }
            }}
            onBlur={flushBulkSync}
            placeholder={"Tacos al pastor\nRamen tonkotsu\nPizza napolitana"}
            className="studio-scroll min-h-[220px] flex-1 resize-none rounded-xl border border-[#232631] bg-[#14171E] p-3.5 text-sm leading-relaxed text-[#F4F4F6] placeholder-[#6E7385] focus:border-[#4A5068] focus:outline-none"
          />
        </div>
      )}

      {/* Prominent Spin CTA Footer */}
      <div className="border-t border-[#1E212B] bg-[#0C0E12] p-5">
        <button
          type="button"
          data-testid="spin-button"
          disabled={!canSpin}
          onClick={() => {
            flushBulkSync();
            void unlockAudio();
            stopSound();
            cancelWinnerEffects();
            startSpin();
          }}
          className="font-display flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#F4F4F6] px-5 py-3.5 text-base font-semibold text-[#09090B] shadow-sm transition-all hover:bg-white active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F6] disabled:cursor-not-allowed disabled:bg-[#232631] disabled:text-[#7E8394]"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>{isSpinning ? "Girando..." : "Girar ruleta"}</span>
        </button>
      </div>
    </aside>
  );
}
