/** Réglage de navigation commun à l'Atelier et à la Planche (visa du 25.12.2026) : un essai par cas. */
import { beforeEach, describe, expect, it } from "vitest";
import { CLE_NAVIGATION_COMMUNE, CLE_PREFS_ATELIER, CLE_PREFS_PLANCHE, ecrireNavigationCommune, lireNavigationAppareil, navigationInitiale, type ReglagesNavigation } from "./navigation";


const DEFAUT: ReglagesNavigation = { peripherique: "souris", deuxDoigts: "pan", inverserZoom: false, inverserPan: false, inverserOrbite: false, sensibiliteZoom: 1, sensibilitePan: 1, sensibiliteOrbite: 1 };
const TRACKPAD = { ...DEFAUT, peripherique: "trackpad" as const };
const INVERSE = { ...DEFAUT, inverserZoom: true };

const memoire = new Map<string, string>();
beforeEach(() => {
  memoire.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => void memoire.set(k, v), removeItem: (k: string) => void memoire.delete(k) };
});

describe("réglage de navigation commun", () => {
  it("aucun réglage personnalisé : le défaut", () => {
    expect(navigationInitiale(undefined, undefined, undefined, DEFAUT)).toEqual(DEFAUT);
    expect(navigationInitiale(undefined, DEFAUT, DEFAUT, DEFAUT)).toEqual(DEFAUT);
  });
  it("un seul personnalisé : il est repris, qu'il soit de l'écran ouvert ou de l'autre", () => {
    expect(navigationInitiale(undefined, TRACKPAD, DEFAUT, DEFAUT)).toEqual(TRACKPAD);
    expect(navigationInitiale(undefined, undefined, TRACKPAD, DEFAUT)).toEqual(TRACKPAD);
  });
  it("les deux personnalisés : celui de l'écran ouvert", () => {
    expect(navigationInitiale(undefined, INVERSE, TRACKPAD, DEFAUT)).toEqual(INVERSE);
  });
  it("clé commune présente : elle prime", () => {
    expect(navigationInitiale(TRACKPAD, INVERSE, INVERSE, DEFAUT)).toEqual(TRACKPAD);
  });
  it("au stockage : la Planche reprend le réglage de l'Atelier, la clé commune est écrite, les anciennes clés restent", () => {
    memoire.set(CLE_PREFS_ATELIER, JSON.stringify({ navigation: TRACKPAD, affichage: "complet" }));
    memoire.set(CLE_PREFS_PLANCHE, JSON.stringify({ affichage: "essentiel" }));
    expect(lireNavigationAppareil(CLE_PREFS_PLANCHE, CLE_PREFS_ATELIER, DEFAUT)).toEqual(TRACKPAD);
    expect(JSON.parse(memoire.get(CLE_NAVIGATION_COMMUNE)!)).toEqual(TRACKPAD);
    expect(JSON.parse(memoire.get(CLE_PREFS_ATELIER)!).navigation).toEqual(TRACKPAD);
    // Un changement dans la Planche est relu par l'Atelier au prochain démarrage.
    ecrireNavigationCommune(INVERSE);
    expect(lireNavigationAppareil(CLE_PREFS_ATELIER, CLE_PREFS_PLANCHE, DEFAUT)).toEqual(INVERSE);
    expect(JSON.parse(memoire.get(CLE_PREFS_ATELIER)!).navigation).toEqual(TRACKPAD);
  });
});
