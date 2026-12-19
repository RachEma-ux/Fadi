import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type ReponseRegroupements, type SelectionSourceRecue } from "../../client";
import { assemblerInstantaneSource, enrichissementsFiche, type LectureAxesSource } from "./instantane-source";

const generation = { revision: "r", registreRevision: "rr", chargeLe: "2026-12-07" };
const axes: LectureAxesSource = {
  natures: { regroupements: generation, natures: [{ code: "N07", libelle: "Données de terrain", qualification: null, rang: 7, references: 3, principales: 1 }] },
  metier: { regroupements: generation, statut: null, domaines: [], motif: "matrice_metier_non_disponible" },
  referentiels: { regroupements: generation, referentiels: [] },
};
const selection: ReponseRegroupements<SelectionSourceRecue> = {
  regroupements: generation,
  references: [], compteurs: { references: 0, fournisseurs: null, libellesProducteursDeclares: 0, sousFamilles: 0, produits: null },
  motifs: [], metier: { statut: null, motif: "matrice_metier_non_disponible" }, pairesRecouvrement: 0, territoireFiltre: null,
};

afterEach(() => vi.unstubAllGlobals());

describe("Contrat PR-S1 de Source", () => {
  it("appelle les quatre GET GeoData et garde la virgule d'un fournisseur", async () => {
    const appel = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ regroupements: null, motif: "regroupements_non_charges" }), { status: 200 }));
    vi.stubGlobal("fetch", appel);
    const a = new AbortController();
    await Promise.all([api.naturesSource(a.signal), api.metierSource(a.signal), api.referentielsSource(a.signal),
      api.selectionSource({ familles: ["A01", "B"], natures: ["N07", "inconnue"], fournisseurs: ["Agence, direction", "Institut A"] }, a.signal)]);
    expect(appel.mock.calls).toHaveLength(4);
    const appels = appel.mock.calls;
    expect(appels.map(([url]) => url.split("?")[0])).toEqual([
      "/geodata/api/registre/natures", "/geodata/api/registre/metier", "/geodata/api/registre/referentiels", "/geodata/api/registre/selection",
    ]);
    expect(appels.every(([, init]) => init.method === undefined && init.signal === a.signal)).toBe(true);
    const url = new URL(appels[3]![0], "https://test.invalid");
    expect(url.searchParams.getAll("fournisseurs")).toEqual(["Agence, direction", "Institut A"]);
    expect(url.searchParams.getAll("familles")).toEqual(["A01", "B"]);
    expect(url.searchParams.getAll("natures")).toEqual(["N07", "inconnue"]);
    expect(url.searchParams.has("niveau-preuve")).toBe(false);
  });
  it("ne transforme pas le retrait de matrice ou un compteur inconnu en zéro", () => {
    const r = assemblerInstantaneSource(axes, selection);
    expect(r.etat).toBe("pret");
    if (r.etat !== "pret") throw new Error("instantané absent");
    expect(r.selection.compteurs).toMatchObject({ fournisseurs: null, produits: null });
    expect(r.selection.metier).toMatchObject({ statut: null, motif: "matrice_metier_non_disponible" });
  });
  it.each(["revision", "registreRevision"] as const)("refuse de mêler des lectures ayant un autre %s", (champ) => {
    expect(assemblerInstantaneSource({ ...axes, referentiels: { regroupements: { ...generation, [champ]: "autre" }, referentiels: [] } }, selection))
      .toEqual({ etat: "revisions-divergentes" });
  });
  it("distingue génération absente et matrice retirée entre les appels", () => {
    expect(assemblerInstantaneSource(axes, { regroupements: null, motif: "regroupements_non_charges" }))
      .toEqual({ etat: "non-charge" });
    expect(assemblerInstantaneSource({ ...axes, metier: { regroupements: generation, statut: "proposition", domaines: [] } }, selection))
      .toEqual({ etat: "revisions-divergentes" });
  });
});

describe("Fiche d'une référence et révision du registre", () => {
  // Même identifiant, nature différente entre la révision A (sélection) et la révision B (fiche relue).
  const enrichiA = { id: "SRC-1", natures: [{ code: "N07", rang: 1, provenance: "maquette" }] };

  it("joint les natures de la sélection quand la fiche porte la même empreinte", () => {
    expect(enrichissementsFiche({ empreinte: "A" }, { empreinte: "A" }, enrichiA)).toEqual({ decalee: false, enrichissement: enrichiA });
  });

  it("masque les natures de A sur une fiche relue en B et signale le décalage", () => {
    expect(enrichissementsFiche({ empreinte: "B" }, { empreinte: "A" }, enrichiA)).toEqual({ decalee: true, enrichissement: undefined });
  });

  it("ne joint rien sans registre natif lu, sans alerte", () => {
    expect(enrichissementsFiche({ empreinte: "A" }, null, enrichiA)).toEqual({ decalee: false, enrichissement: undefined });
  });

  it("laisse la liste (aucune fiche ouverte) inchangée", () => {
    expect(enrichissementsFiche(null, { empreinte: "A" }, enrichiA)).toEqual({ decalee: false, enrichissement: enrichiA });
  });
});
