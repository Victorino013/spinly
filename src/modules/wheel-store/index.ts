import { create } from "zustand";
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import {
  DEFAULT_SOUND_SETTINGS,
  type SoundSettings,
} from "@/modules/audio-engine";
import type { ImportedDraftEntry } from "@/modules/file-importer";
import {
  DEFAULT_SPIN_DURATION_SECONDS,
  MAX_SPIN_DURATION_SECONDS,
  MIN_SPIN_DURATION_SECONDS,
  computeWheelSlices,
  createSpinPlan,
  resolveSliceAtPointer,
  shuffleEntries,
  type SpinPlan,
  type WheelEntry,
} from "@/modules/wheel-engine";
import {
  DEFAULT_WINNER_EFFECTS,
  type WinnerEffectsConfig,
} from "@/modules/winner-effects";
import { pickSegmentColor } from "./palette";

export const WHEEL_STORAGE_KEY = "spinly:wheel-state:v1";
export const UNTITLED_WHEEL_NAME = "Ruleta sin título";
const INITIAL_RESTING_ANGLE = -Math.PI / 6;

export interface SavedWheel {
  readonly id: string;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly segments: WheelEntry[];
  readonly soundSettings: SoundSettings;
  readonly winnerEffects: WinnerEffectsConfig;
  readonly spinDuration: number;
}

export const DEFAULT_ENTRIES: WheelEntry[] = [
  {
    id: "entry-1",
    text: "Tacos al pastor",
    color: pickSegmentColor(0),
    weight: 1,
    hidden: false,
  },
  {
    id: "entry-2",
    text: "Ramen tonkotsu",
    color: pickSegmentColor(1),
    weight: 1,
    hidden: false,
  },
  {
    id: "entry-3",
    text: "Pizza napolitana",
    color: pickSegmentColor(2),
    weight: 1,
    hidden: false,
  },
  {
    id: "entry-4",
    text: "Sushi omakase",
    color: pickSegmentColor(3),
    weight: 1,
    hidden: false,
  },
  {
    id: "entry-5",
    text: "Hamburguesa smash",
    color: pickSegmentColor(4),
    weight: 1,
    hidden: false,
  },
  {
    id: "entry-6",
    text: "Ceviche clásico",
    color: pickSegmentColor(5),
    weight: 1,
    hidden: false,
  },
];

function generateUniqueId(prefix = "id"): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const buf = new Uint32Array(2);
  globalThis.crypto.getRandomValues(buf);
  return `${prefix}-${buf[0]?.toString(16)}-${buf[1]?.toString(16)}`;
}

function clampSpinDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_SPIN_DURATION_SECONDS;
  return Math.min(
    MAX_SPIN_DURATION_SECONDS,
    Math.max(MIN_SPIN_DURATION_SECONDS, Math.round(seconds)),
  );
}

function cloneEntries(entries: readonly WheelEntry[]): WheelEntry[] {
  return entries.map((e) => ({ ...e, weight: 1 }));
}

export interface WheelStoreState {
  entries: WheelEntry[];
  wheelTitle: string;
  activeWheelId: string | null;
  savedWheels: SavedWheel[];
  spinDuration: number;

  wheelAngle: number;
  isSpinning: boolean;
  activePlan: SpinPlan | null;
  winner: WheelEntry | null;
  sortDirection: "asc" | "desc";
  spinCount: number;

  soundSettings: SoundSettings;
  winnerEffects: WinnerEffectsConfig;
  isSettingsOpen: boolean;
  isImportOpen: boolean;
  isLibraryOpen: boolean;
  importNotification: string | null;
  saveFeedback: string | null;

  setWheelTitle: (title: string) => void;
  setSpinDuration: (seconds: number) => void;

  addEntry: (text?: string, weight?: number) => void;
  updateEntry: (
    id: string,
    patch: Partial<Pick<WheelEntry, "text" | "color" | "weight" | "hidden">>,
  ) => void;
  removeEntry: (id: string) => void;
  syncFromMultilineText: (rawText: string) => void;
  shuffle: () => void;
  sortEntries: () => void;
  resetDefaults: () => void;

  setWheelAngle: (angle: number) => void;
  startSpin: (durationOverrideMs?: number) => SpinPlan | null;
  completeSpin: (finalAngle: number) => WheelEntry | null;
  dismissWinner: () => void;
  hideWinner: () => void;
  hideEntryById: (id: string) => void;

  openSettings: () => void;
  closeSettings: () => void;
  applyWheelSettings: (payload: {
    soundSettings: SoundSettings;
    winnerEffects: WinnerEffectsConfig;
    spinDuration?: number;
  }) => void;

  openImport: () => void;
  closeImport: () => void;
  clearImportNotification: () => void;
  importEntries: (
    drafts: readonly ImportedDraftEntry[],
    mode: "replace" | "append",
  ) => number;

  openLibrary: () => void;
  closeLibrary: () => void;
  clearSaveFeedback: () => void;
  saveCurrentWheel: (overrideTitle?: string) => SavedWheel;
  saveAsNewWheel: (customTitle?: string) => SavedWheel;
  createNewWheel: () => void;
  loadSavedWheel: (id: string) => boolean;
  renameSavedWheel: (id: string, newTitle: string) => void;
  duplicateSavedWheel: (id: string) => SavedWheel | null;
  deleteSavedWheel: (id: string) => void;
}

type PersistedWheelSlice = Pick<
  WheelStoreState,
  | "entries"
  | "wheelTitle"
  | "activeWheelId"
  | "savedWheels"
  | "spinDuration"
  | "sortDirection"
  | "wheelAngle"
  | "soundSettings"
  | "winnerEffects"
>;

const noopStorage: StateStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

function createSafeStorage(target: StateStorage): StateStorage {
  return {
    getItem: (name) => {
      try {
        return target.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        target.setItem(name, value);
      } catch {
        // Ignore QuotaExceededError or restricted storage failures so large lists stay functional in memory
      }
    },
    removeItem: (name) => {
      try {
        target.removeItem(name);
      } catch {
        // Ignore storage removal errors
      }
    },
  };
}

const spanishCollator = new Intl.Collator("es", {
  sensitivity: "base",
  numeric: true,
});

export function createWheelStore(customStorage?: StateStorage) {
  return create<WheelStoreState>()(
    persist(
      (set, get) => ({
        entries: cloneEntries(DEFAULT_ENTRIES),
        wheelTitle: UNTITLED_WHEEL_NAME,
        activeWheelId: null,
        savedWheels: [],
        spinDuration: DEFAULT_SPIN_DURATION_SECONDS,

        wheelAngle: INITIAL_RESTING_ANGLE,
        isSpinning: false,
        activePlan: null,
        winner: null,
        sortDirection: "asc",
        spinCount: 0,

        soundSettings: DEFAULT_SOUND_SETTINGS,
        winnerEffects: DEFAULT_WINNER_EFFECTS,
        isSettingsOpen: false,
        isImportOpen: false,
        isLibraryOpen: false,
        importNotification: null,
        saveFeedback: null,

        setWheelTitle: (title) => {
          set({ wheelTitle: title });
        },

        setSpinDuration: (seconds) => {
          set({ spinDuration: clampSpinDuration(seconds) });
        },

        addEntry: (text = "") => {
          set((state) => {
            const nextColor = pickSegmentColor(state.entries.length);
            const label =
              text.trim().length > 0
                ? text.trim()
                : `Opción ${state.entries.length + 1}`;

            return {
              entries: [
                ...state.entries,
                {
                  id: generateUniqueId("entry"),
                  text: label,
                  color: nextColor,
                  weight: 1,
                  hidden: false,
                },
              ],
            };
          });
        },

        updateEntry: (id, patch) => {
          set((state) => ({
            entries: state.entries.map((entry) => {
              if (entry.id !== id) return entry;
              return {
                ...entry,
                ...patch,
                weight: 1,
              };
            }),
          }));
        },

        removeEntry: (id) => {
          set((state) => ({
            entries: state.entries.filter((entry) => entry.id !== id),
          }));
        },

        syncFromMultilineText: (rawText) => {
          const lines = rawText.split(/\r?\n/);
          set((state) => {
            const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
            if (nonEmptyLines.length === 0 && rawText.trim().length === 0) {
              return { entries: [] };
            }

            const updated: WheelEntry[] = nonEmptyLines.map((line, idx) => {
              const existing = state.entries[idx];
              if (existing) {
                return {
                  ...existing,
                  text: line,
                };
              }
              return {
                id: generateUniqueId("entry"),
                text: line,
                color: pickSegmentColor(idx),
                weight: 1,
                hidden: false,
              };
            });

            return { entries: updated };
          });
        },

        shuffle: () => {
          if (get().isSpinning) return;
          set((state) => ({
            entries: shuffleEntries(state.entries),
          }));
        },

        sortEntries: () => {
          if (get().isSpinning) return;
          set((state) => {
            const direction = state.sortDirection;
            const multiplier = direction === "asc" ? 1 : -1;
            const sorted = [...state.entries].sort(
              (a, b) => multiplier * spanishCollator.compare(a.text, b.text),
            );
            return {
              entries: sorted,
              sortDirection: direction === "asc" ? "desc" : "asc",
            };
          });
        },

        resetDefaults: () => {
          if (get().isSpinning) return;
          set({
            entries: cloneEntries(DEFAULT_ENTRIES),
            wheelAngle: INITIAL_RESTING_ANGLE,
            winner: null,
            sortDirection: "asc",
          });
        },

        setWheelAngle: (angle) => {
          set({ wheelAngle: angle });
        },

        startSpin: (durationOverrideMs) => {
          const state = get();
          if (state.isSpinning) return null;

          const slices = computeWheelSlices(state.entries);
          const durationMs =
            durationOverrideMs ?? clampSpinDuration(state.spinDuration) * 1000;
          const plan = createSpinPlan(slices, state.wheelAngle, {
            durationMs,
          });

          if (!plan) return null;

          set({
            isSpinning: true,
            activePlan: plan,
            winner: null,
            wheelAngle: plan.initialAngle,
          });

          return plan;
        },

        completeSpin: (finalAngle) => {
          const state = get();
          const slices = computeWheelSlices(state.entries);
          const winningSlice = resolveSliceAtPointer(slices, finalAngle);
          const resolvedEntry = winningSlice ? winningSlice.entry : null;

          set({
            wheelAngle: finalAngle,
            isSpinning: false,
            activePlan: null,
            winner: resolvedEntry,
            spinCount: state.spinCount + 1,
          });

          return resolvedEntry;
        },

        dismissWinner: () => {
          set({ winner: null });
        },

        hideWinner: () => {
          const currentWinner = get().winner;
          if (!currentWinner) return;
          set((state) => ({
            winner: null,
            entries: state.entries.map((entry) =>
              entry.id === currentWinner.id ? { ...entry, hidden: true } : entry,
            ),
          }));
        },

        hideEntryById: (id) => {
          set((state) => ({
            winner: state.winner?.id === id ? null : state.winner,
            entries: state.entries.map((entry) =>
              entry.id === id ? { ...entry, hidden: true } : entry,
            ),
          }));
        },

        openSettings: () => {
          set({ isSettingsOpen: true });
        },

        closeSettings: () => {
          set({ isSettingsOpen: false });
        },

        applyWheelSettings: ({ soundSettings, winnerEffects, spinDuration }) => {
          set((state) => ({
            soundSettings: {
              ...soundSettings,
              spinVolume: Math.min(
                100,
                Math.max(0, Math.round(soundSettings.spinVolume)),
              ),
              postSpinVolume: Math.min(
                100,
                Math.max(0, Math.round(soundSettings.postSpinVolume)),
              ),
            },
            winnerEffects: {
              ...winnerEffects,
              popupTitle: winnerEffects.popupTitle,
            },
            spinDuration:
              spinDuration !== undefined
                ? clampSpinDuration(spinDuration)
                : state.spinDuration,
            isSettingsOpen: false,
          }));
        },

        openImport: () => {
          set({ isImportOpen: true });
        },

        closeImport: () => {
          set({ isImportOpen: false });
        },

        clearImportNotification: () => {
          set({ importNotification: null });
        },

        importEntries: (drafts, mode) => {
          const valid = drafts.filter((item) => item.text.trim().length > 0);
          if (valid.length === 0) return 0;

          set((state) => {
            const colorOffset = mode === "append" ? state.entries.length : 0;
            const created: WheelEntry[] = valid.map((item, idx) => ({
              id: generateUniqueId("entry"),
              text: item.text.trim(),
              color: pickSegmentColor(colorOffset + idx),
              weight: 1,
              hidden: false,
            }));

            const nextEntries =
              mode === "append" ? [...state.entries, ...created] : created;

            const message =
              created.length === 1
                ? "Se importó 1 opción en la ruleta"
                : `Se importaron ${created.length} opciones en la ruleta`;

            return {
              entries: nextEntries,
              wheelAngle:
                mode === "replace" ? INITIAL_RESTING_ANGLE : state.wheelAngle,
              winner: mode === "replace" ? null : state.winner,
              isImportOpen: false,
              importNotification: message,
            };
          });

          return valid.length;
        },

        openLibrary: () => {
          set({ isLibraryOpen: true });
        },

        closeLibrary: () => {
          set({ isLibraryOpen: false });
        },

        clearSaveFeedback: () => {
          set({ saveFeedback: null });
        },

        saveCurrentWheel: (overrideTitle) => {
          const state = get();
          const now = Date.now();
          const cleanTitle =
            (overrideTitle ?? state.wheelTitle).trim() || UNTITLED_WHEEL_NAME;

          const existingIdx = state.activeWheelId
            ? state.savedWheels.findIndex((w) => w.id === state.activeWheelId)
            : -1;

          if (existingIdx >= 0) {
            const existing = state.savedWheels[existingIdx]!;
            const updatedWheel: SavedWheel = {
              ...existing,
              title: cleanTitle,
              updatedAt: now,
              segments: cloneEntries(state.entries),
              soundSettings: { ...state.soundSettings },
              winnerEffects: { ...state.winnerEffects },
              spinDuration: clampSpinDuration(state.spinDuration),
            };

            const nextSaved = [
              updatedWheel,
              ...state.savedWheels.filter((w) => w.id !== existing.id),
            ];

            set({
              wheelTitle: cleanTitle,
              savedWheels: nextSaved,
              saveFeedback: "Guardado",
            });
            return updatedWheel;
          }

          const createdWheel: SavedWheel = {
            id: generateUniqueId("wheel"),
            title: cleanTitle,
            createdAt: now,
            updatedAt: now,
            segments: cloneEntries(state.entries),
            soundSettings: { ...state.soundSettings },
            winnerEffects: { ...state.winnerEffects },
            spinDuration: clampSpinDuration(state.spinDuration),
          };

          set({
            wheelTitle: cleanTitle,
            activeWheelId: createdWheel.id,
            savedWheels: [createdWheel, ...state.savedWheels],
            saveFeedback: "Guardado",
          });
          return createdWheel;
        },

        saveAsNewWheel: (customTitle) => {
          const state = get();
          const now = Date.now();
          const baseTitle = state.wheelTitle.trim() || UNTITLED_WHEEL_NAME;
          const cleanTitle =
            customTitle?.trim() ||
            (state.activeWheelId ? `${baseTitle} (copia)` : baseTitle);

          const createdWheel: SavedWheel = {
            id: generateUniqueId("wheel"),
            title: cleanTitle,
            createdAt: now,
            updatedAt: now,
            segments: cloneEntries(state.entries),
            soundSettings: { ...state.soundSettings },
            winnerEffects: { ...state.winnerEffects },
            spinDuration: clampSpinDuration(state.spinDuration),
          };

          set({
            wheelTitle: cleanTitle,
            activeWheelId: createdWheel.id,
            savedWheels: [createdWheel, ...state.savedWheels],
            saveFeedback: "Guardada como nueva",
          });
          return createdWheel;
        },

        createNewWheel: () => {
          if (get().isSpinning) return;
          set({
            activeWheelId: null,
            wheelTitle: UNTITLED_WHEEL_NAME,
            entries: DEFAULT_ENTRIES.map((e, idx) => ({
              ...e,
              id: generateUniqueId(`entry-${idx}`),
            })),
            wheelAngle: INITIAL_RESTING_ANGLE,
            winner: null,
            sortDirection: "asc",
            isLibraryOpen: false,
            saveFeedback: null,
          });
        },

        loadSavedWheel: (id) => {
          const state = get();
          if (state.isSpinning) return false;
          const target = state.savedWheels.find((w) => w.id === id);
          if (!target) return false;

          set({
            activeWheelId: target.id,
            wheelTitle: target.title,
            entries: cloneEntries(target.segments),
            soundSettings: {
              ...DEFAULT_SOUND_SETTINGS,
              ...target.soundSettings,
            },
            winnerEffects: {
              ...DEFAULT_WINNER_EFFECTS,
              ...target.winnerEffects,
            },
            spinDuration: clampSpinDuration(target.spinDuration),
            wheelAngle: INITIAL_RESTING_ANGLE,
            winner: null,
            isLibraryOpen: false,
            saveFeedback: "Ruleta cargada",
          });
          return true;
        },

        renameSavedWheel: (id, newTitle) => {
          const clean = newTitle.trim();
          if (!clean) return;
          const now = Date.now();
          set((state) => ({
            wheelTitle: state.activeWheelId === id ? clean : state.wheelTitle,
            savedWheels: state.savedWheels.map((w) =>
              w.id === id ? { ...w, title: clean, updatedAt: now } : w,
            ),
          }));
        },

        duplicateSavedWheel: (id) => {
          const state = get();
          const source = state.savedWheels.find((w) => w.id === id);
          if (!source) return null;

          const now = Date.now();
          const copy: SavedWheel = {
            id: generateUniqueId("wheel"),
            title: `${source.title} (copia)`,
            createdAt: now,
            updatedAt: now,
            segments: source.segments.map((s, idx) => ({
              ...s,
              id: generateUniqueId(`entry-${idx}`),
            })),
            soundSettings: { ...source.soundSettings },
            winnerEffects: { ...source.winnerEffects },
            spinDuration: clampSpinDuration(source.spinDuration),
          };

          set({
            savedWheels: [copy, ...state.savedWheels],
            saveFeedback: "Ruleta duplicada",
          });
          return copy;
        },

        deleteSavedWheel: (id) => {
          set((state) => ({
            activeWheelId:
              state.activeWheelId === id ? null : state.activeWheelId,
            savedWheels: state.savedWheels.filter((w) => w.id !== id),
          }));
        },
      }),
      {
        name: WHEEL_STORAGE_KEY,
        skipHydration: true,
        storage: createJSONStorage<PersistedWheelSlice>(() => {
          if (customStorage) return createSafeStorage(customStorage);
          if (typeof window !== "undefined" && window.localStorage) {
            return createSafeStorage(window.localStorage);
          }
          return noopStorage;
        }),
        partialize: (state) => ({
          entries: state.entries,
          wheelTitle: state.wheelTitle,
          activeWheelId: state.activeWheelId,
          savedWheels: state.savedWheels,
          spinDuration: state.spinDuration,
          sortDirection: state.sortDirection,
          wheelAngle: state.wheelAngle,
          soundSettings: state.soundSettings,
          winnerEffects: state.winnerEffects,
        }),
        merge: (persistedState, currentState) => {
          const persisted = (persistedState ??
            {}) as Partial<PersistedWheelSlice>;
          return {
            ...currentState,
            ...persisted,
            wheelTitle: persisted.wheelTitle ?? UNTITLED_WHEEL_NAME,
            activeWheelId: persisted.activeWheelId ?? null,
            savedWheels: Array.isArray(persisted.savedWheels)
              ? persisted.savedWheels
              : [],
            spinDuration: clampSpinDuration(
              persisted.spinDuration ?? DEFAULT_SPIN_DURATION_SECONDS,
            ),
            soundSettings: {
              ...DEFAULT_SOUND_SETTINGS,
              ...(persisted.soundSettings ?? {}),
            },
            winnerEffects: {
              ...DEFAULT_WINNER_EFFECTS,
              ...(persisted.winnerEffects ?? {}),
              popupTitle:
                persisted.winnerEffects?.popupTitle === "Result:"
                  ? "Resultado:"
                  : (persisted.winnerEffects?.popupTitle ??
                    DEFAULT_WINNER_EFFECTS.popupTitle),
            },
          };
        },
      },
    ),
  );
}

export const useWheelStore = createWheelStore();
export { SEGMENT_PALETTE, pickSegmentColor } from "./palette";
