/** Les deux écrans ouverts l'un après l'autre sans recharger la page (sonde de la relecture du 25.12.2026, rouge avant le magasin commun). */
import { beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  vi.resetModules();
});

it("un réglage changé dans la Planche vaut dans l'Atelier déjà ouvert", async () => {
  const { etatUi: atelier } = await import("./atelier/nouveau/etat-ui");
  const { etatUi: planche } = await import("./sandbox/etat-ui");
  planche.set({ navigation: { ...planche.get().navigation, peripherique: "trackpad" } });
  expect(atelier.get().navigation.peripherique).toBe("trackpad");
});

it("un réglage changé ensuite dans l'Atelier n'efface pas celui de la Planche", async () => {
  const { etatUi: atelier } = await import("./atelier/nouveau/etat-ui");
  const { etatUi: planche } = await import("./sandbox/etat-ui");
  planche.set({ navigation: { ...planche.get().navigation, peripherique: "trackpad" } });
  atelier.set({ navigation: { ...atelier.get().navigation, inverserZoom: true } });
  expect(JSON.parse(localStorage.getItem("fadi.navigation")!)).toMatchObject({ peripherique: "trackpad", inverserZoom: true });
});
