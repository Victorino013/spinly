import { describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { createWheelStore, WHEEL_STORAGE_KEY } from "./index";

function createMemoryStorage(): StateStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (name) => map.get(name) ?? null,
    setItem: (name, value) => {
      map.set(name, value);
    },
    removeItem: (name) => {
      map.delete(name);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("wheel-store interface & persistence seam", () => {
  it("persists entries mutations and resolves identical winner upon spin completion", () => {
    const storage = createMemoryStorage();
    const store = createWheelStore(storage);

    store.getState().addEntry("Arepas", 3);
    const entriesAfterAdd = store.getState().entries;
    expect(entriesAfterAdd).toHaveLength(7);
    expect(entriesAfterAdd[6]?.text).toBe("Arepas");
    expect(entriesAfterAdd[6]?.weight).toBe(3);

    // Verify JSON was persisted to storage adapter
    const rawSaved = storage.getItem(WHEEL_STORAGE_KEY);
    expect(rawSaved).toBeTruthy();
    expect(rawSaved).toContain("Arepas");

    // Start spin and complete at targetAngle
    const plan = store.getState().startSpin(2000);
    expect(plan).not.toBeNull();
    expect(store.getState().isSpinning).toBe(true);

    store.getState().completeSpin(plan!.targetAngle);
    expect(store.getState().isSpinning).toBe(false);
    expect(store.getState().winner?.id).toBe(plan!.expectedWinner.entry.id);
  });

  it("sorts entries alternating ascending and descending", () => {
    const storage = createMemoryStorage();
    const store = createWheelStore(storage);

    store.getState().syncFromMultilineText("Zeta\nAlfa\nMango");
    store.getState().sortEntries();
    expect(store.getState().entries.map((e) => e.text)).toEqual([
      "Alfa",
      "Mango",
      "Zeta",
    ]);

    store.getState().sortEntries();
    expect(store.getState().entries.map((e) => e.text)).toEqual([
      "Zeta",
      "Mango",
      "Alfa",
    ]);
  });

  it("persists soundSettings and winnerEffects via applyWheelSettings", () => {
    const storage = createMemoryStorage();
    const store = createWheelStore(storage);

    expect(store.getState().soundSettings.spinSound).toBe("classic-tick");
    expect(store.getState().winnerEffects.popupTitle).toBe("Resultado:");

    store.getState().applyWheelSettings({
      soundSettings: {
        spinSound: "soft-wood",
        spinVolume: 80,
        postSpinSound: "arcade-victory",
        postSpinVolume: 65,
        speakWinner: true,
      },
      winnerEffects: {
        enabled: true,
        showPopup: true,
        animate: true,
        effectType: "fireworks",
        popupTitle: "Ganador:",
        autoRemoveAfter2s: true,
        showRemoveButton: false,
      },
    });

    const rawSaved = storage.getItem(WHEEL_STORAGE_KEY);
    expect(rawSaved).toContain("arcade-victory");
    expect(rawSaved).toContain("Ganador:");
    expect(store.getState().winnerEffects.showRemoveButton).toBe(false);
  });

  it("imports entries in replace and append modes cycling palette colors", () => {
    const storage = createMemoryStorage();
    const store = createWheelStore(storage);

    const count = store.getState().importEntries(
      [
        { text: "Uno", weight: 2 },
        { text: "Dos", weight: 1 },
      ],
      "replace",
    );
    expect(count).toBe(2);
    expect(store.getState().entries).toHaveLength(2);
    expect(store.getState().entries[0]?.color).not.toBe(
      store.getState().entries[1]?.color,
    );

    store.getState().importEntries([{ text: "Tres", weight: 4 }], "append");
    expect(store.getState().entries).toHaveLength(3);
    expect(store.getState().entries[2]?.color).not.toBe(
      store.getState().entries[1]?.color,
    );
    expect(store.getState().entries[2]?.weight).toBe(4);
  });

  it("saves, switches, renames, duplicates, deletes, and reloads saved wheels with full settings", () => {
    const storage = createMemoryStorage();
    const store = createWheelStore(storage);

    store.getState().syncFromMultilineText("Equipo Rojo\nEquipo Azul");
    store.getState().applyWheelSettings({
      soundSettings: {
        spinSound: "soft-wood",
        spinVolume: 70,
        postSpinSound: "chime",
        postSpinVolume: 85,
        speakWinner: true,
      },
      winnerEffects: {
        enabled: true,
        showPopup: true,
        animate: true,
        effectType: "stars",
        popupTitle: "Equipo ganador:",
        autoRemoveAfter2s: false,
        showRemoveButton: true,
      },
      spinDuration: 11,
    });

    const wheelA = store.getState().saveCurrentWheel("Torneo Viernes");
    expect(store.getState().activeWheelId).toBe(wheelA.id);
    expect(store.getState().savedWheels).toHaveLength(1);

    // Create a second distinct wheel
    store.getState().createNewWheel();
    expect(store.getState().activeWheelId).toBeNull();
    store.getState().syncFromMultilineText("Sushi\nTacos\nPizza");
    store.getState().setSpinDuration(5);
    const wheelB = store.getState().saveCurrentWheel("Almuerzo Equipo");
    expect(store.getState().savedWheels).toHaveLength(2);

    // Load first wheel back and verify segments + settings + spinDuration restored
    store.getState().loadSavedWheel(wheelA.id);
    expect(store.getState().wheelTitle).toBe("Torneo Viernes");
    expect(store.getState().entries.map((e) => e.text)).toEqual([
      "Equipo Rojo",
      "Equipo Azul",
    ]);
    expect(store.getState().spinDuration).toBe(11);
    expect(store.getState().winnerEffects.effectType).toBe("stars");

    // Rename, duplicate, and delete
    store.getState().renameSavedWheel(wheelA.id, "Torneo Final");
    expect(store.getState().wheelTitle).toBe("Torneo Final");

    const dup = store.getState().duplicateSavedWheel(wheelB.id);
    expect(dup?.title).toBe("Almuerzo Equipo (copia)");
    expect(store.getState().savedWheels).toHaveLength(3);

    store.getState().deleteSavedWheel(dup!.id);
    expect(store.getState().savedWheels).toHaveLength(2);
  });
});
