import { afterEach, expect, it, vi } from "vitest";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";

/** Faux Worker de l'hôte commun (B8.3) : écouteurs et dernière demande reçue. */
class Faux {
  ecouteurs: Record<string, ((e: unknown) => void)[]> = {};
  id = 0;
  addEventListener(type: string, f: (e: unknown) => void): void { (this.ecouteurs[type] ??= []).push(f); }
  removeEventListener(): void {}
  postMessage(m: { id: number }): void { this.id = m.id; }
  terminate(): void {}
  emettre(type: string, e: unknown): void { for (const f of this.ecouteurs[type] ?? []) f(e); }
  valeur(v: unknown): void { this.emettre("message", { data: { id: this.id, valeur: v } }); }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(["fr", "en"] as const)("traduit les motifs partagés avant interpolation en %s", async langue => {
  // La langue est lue une fois au chargement, comme lors d’un changement de langue dans l’application.
  vi.stubGlobal("localStorage", { getItem: (cle: string) => cle === "fadi.langue" ? langue : null });
  vi.resetModules();
  const { t } = await import("./modules/sandbox/messages");
  const { lancerImport: lancer } = await import("./modules/sandbox/planche/import-hors-fil");
  const traducteur = new Traducteur(en);
  const demande = { format: "obj", donnees: "v 0 0 0", echelle: 1, nom: "x" } as const;
  const scene = { genre: "scene", format: "glb", donnees: new Uint8Array(), echelle: 1, axe: "z" } as const;
  // Sans débit gardé, la première demande est l'étalonnage : chaque cas y répond.
  const cas: [string, string, ((w: Faux) => void) | null][] = [
    ["Réponse inattendue du travailleur", "Unexpected worker response", w => w.valeur({ genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 1 })],
    ["Message du travailleur illisible", "Unreadable worker message", w => w.emettre("messageerror", {})],
    ["Message du travailleur incomplet", "Incomplete worker message", w => w.valeur({})],
    ["Débit d’étalonnage invalide", "Invalid calibration rate", w => w.valeur({ genre: "etalon", trianglesParSeconde: 0 })],
    ["travailleur en panne", "Worker failed", w => w.emettre("error", {})],
    ["travailleur indisponible", "Worker unavailable", null],
  ];
  for (const [fr, anglais, repondre] of cas) {
    expect.soft(traducteur.traduire(fr)).toBe(anglais);
    for (const entree of [demande, scene]) {
      const w = new Faux();
      const travail = lancer(entree, () => {}, { workerDisponible: () => true, creer: () => {
        if (!repondre) throw new Error();
        return w as unknown as Worker;
      } });
      await new Promise((r) => setTimeout(r, 0));
      repondre?.(w);
      const issue = await travail.issue;
      if (issue.genre !== "erreur") throw Error(issue.genre);
      const fabricant = "genre" in entree;
      const texte = t(fabricant ? "planche.fabricant.erreur" : "planche.sb.import.erreur", { motif: issue.message });
      const attendu = langue === "fr"
        ? (fabricant ? "Lecture impossible : " : "Import impossible : ") + fr
        : (fabricant ? "Cannot read: " : "Import failed: ") + anglais;
      expect.soft(texte).toBe(attendu);
      if (langue === "en") expect.soft(traducteur.traduire(texte)).toBe(attendu);
    }
  }
}, 30_000); // Rechargement du lanceur et de son modèle pour chaque langue.
