import { describe, expect, it } from "vitest";
import dico from "./i18n/en.json";
import { Traducteur } from "./i18n/traduire";
import { enMo, estErreurQuota, messagePlacePleine, MESSAGE_PLACE_PLEINE_SANS_MESURE, mesurerPlace, retraitsPermis, type BaseMesurable } from "./place-locale";

function base() {
  const retires: string[] = [];
  const table = <T,>(lignes: T[], nom = "") => ({ each: async (f: (l: T) => void) => { lignes.forEach(f); }, bulkDelete: async (cles: string[]) => { retires.push(...cles.map((c) => `${nom}:${c}`)); } });
  const d: BaseMesurable = {
    lots: table([{ projectId: "p-lot", enveloppe: "x".repeat(100_000) }]),
    studioBrouillons: table([{ cle: "v-brouillon", donnees: "x".repeat(200_000) }]),
    comPhotos: table([{ blob: { size: 700_000 } }]),
    keyValue: table([
      { key: "sandbox-planche-brouillon:a", value: "x".repeat(2_000_000) }, { key: "planche-brouillon:p", value: "x".repeat(500_000) },
      { key: "fadi-queries-1", value: "x".repeat(300_000) }, { key: "autre", value: "x".repeat(60_000) },
    ]),
    quarantaine: table([{ donnees: "x".repeat(40_000) }]),
    modelCache: table([
      { projectId: "p-recent", modele: "x".repeat(10), fetchedAt: "2026-12-25" }, { projectId: "p-lot", modele: "x".repeat(10), fetchedAt: "2026-12-01" },
      { projectId: "p-memoire", modele: "x".repeat(10), fetchedAt: "2026-12-02" }, { projectId: "p-b", modele: "x".repeat(10), fetchedAt: "2026-12-04" },
      { projectId: "p-a", modele: "x".repeat(10), fetchedAt: "2026-12-03" },
    ], "modele"),
    studioContextes: table([
      { cle: "v-brouillon", contexte: "x".repeat(10), luA: "2026-12-01" }, { cle: "v-vieux", contexte: "x".repeat(10), luA: "2026-12-02" }, { cle: "v-ouvert", contexte: "x".repeat(10), luA: "2026-12-25" },
    ], "contexte"),
  };
  return { d, retires };
}

describe("place du navigateur (CPT-136)", () => {
  it("retire seulement ce qui se relit, du plus ancien au plus récent ; ce qui sert un travail en attente reste", async () => {
    const { d, retires } = base();
    for (const retirer of await retraitsPermis(d, new Set(["p-memoire"]))) await retirer();
    expect(retires).toEqual(["contexte:v-vieux", "modele:p-a", "modele:p-b"]);
  });

  it("mesure par nature ; les photos comptent avec le travail pas encore envoyé", async () => {
    expect(await mesurerPlace(base().d, 5_000_000)).toEqual({ dessins: 2_500_000, nonEnvoye: 1_000_000, lus: 300_080, autres: 100_000, application: 1_099_920 });
    expect(await mesurerPlace(base().d, null)).toMatchObject({ application: null });
    expect(await mesurerPlace(base().d, 10)).toMatchObject({ application: 0 });
  });

  it("une petite quantité n'est jamais dite nulle", () => {
    expect([0, 1, 49_999, 50_000, 12_340_000].map(enMo)).toEqual(["0", "< 0,1", "< 0,1", "0,1", "12,3"]);
  });

  it("le message dit ce qui prend la place et se lit en anglais", () => {
    const m = messagePlacePleine({ dessins: 12_340_000, nonEnvoye: 1_000, lus: 0, autres: 0, application: null });
    expect(m).toContain("12,3 Mo de dessins de la Planche, < 0,1 Mo de travail pas encore envoyé, 0 Mo d’écrans déjà lus. Aucun travail pas encore envoyé n’a été effacé.");
    const t = new Traducteur(dico as Record<string, string>);
    expect(t.traduire(m)).toContain("MB of Planche drawings");
    const complet = messagePlacePleine({ dessins: 0, nonEnvoye: 0, lus: 0, autres: 0, application: 60_300_000 });
    expect(complet).toContain("60,3 Mo de fichiers de l’application");
    expect(t.traduire(complet)).toContain("MB of application files");
    expect(t.traduire(MESSAGE_PLACE_PLEINE_SANS_MESURE)).toContain("space this browser allows");
  });

  it("reconnaît le refus de place enveloppé", () => {
    expect(estErreurQuota(new Error("x", { cause: { name: "AbortError", inner: { name: "QuotaExceededError" } } }))).toBe(true);
    expect(estErreurQuota(new Error("quota"))).toBe(false);
  });
});
