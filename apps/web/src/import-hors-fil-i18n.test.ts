import { afterEach, expect, it, vi } from "vitest";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";
import type { TravailleurImport } from "./modules/sandbox/planche/import-hors-fil";
import type { MessageImport } from "./modules/sandbox/planche/import-planche.worker";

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
  const cas: [string, string, ((w: TravailleurImport) => void) | null][] = [
    ["Réponse inattendue du travailleur", "Unexpected worker response", w => w.onmessage?.({ data: { genre: "fini", contenus: [], ignores: 0, jonctions: 0, echelle: 1, ms: 1 } })],
    ["Message du travailleur illisible", "Unreadable worker message", w => w.onmessageerror?.({})],
    ["Message du travailleur incomplet", "Incomplete worker message", w => w.onmessage?.({ data: {} as MessageImport })],
    ["Débit d’étalonnage invalide", "Invalid calibration rate", w => w.onmessage?.({ data: { genre: "etalon", trianglesParSeconde: 0 } })],
    ["travailleur en panne", "Worker failed", w => w.onerror?.({})],
    ["travailleur indisponible", "Worker unavailable", null],
  ];
  for (const [fr, anglais, repondre] of cas) {
    expect.soft(traducteur.traduire(fr)).toBe(anglais);
    for (const entree of [demande, scene]) {
      const w: TravailleurImport = { onmessage: null, onerror: null, postMessage: () => {}, terminate: () => {} };
      const travail = lancer(entree, () => {}, { creer: () => {
        if (!repondre) throw new Error();
        return w;
      } });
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
