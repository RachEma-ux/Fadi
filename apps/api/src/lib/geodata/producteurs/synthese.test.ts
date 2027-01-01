import { describe, expect, it, vi } from "vitest";
import { composerCatalogue, estFamilleSynthese, rubrique, syntheseVide, type Synthese } from "@parcours/geodata-model";
import { surLaZone, type Lecture } from "./contrat.js";
import { analysesDeLaZone, PRODUCTEURS } from "./index.js";
import { demande, MOTIFS_FICHE_SYNTHESE as M, opportunites, synthese } from "./synthese.js";

vi.mock("../../../db/client.js", () => ({ pool: {} }));

const empreinte = "a".repeat(64), zone = { id: "z", revision: 3, anneaux: [], geo: "" };
const source = { nom: "Relief", edition: null, publieeLe: "2026-12-01T00:00:00.000Z", version: "v1", empreinte, periode: null, licence: "Licence", attribution: "Producteur" };
const PENTES = { analyse: "pentes", methode: { id: "terrain-pente-horn-zone", version: "1" }, droits: ["calcul"] } as const;
const pentes = (version: string) => ({ ...PENTES, lire: async () => surLaZone(PENTES, zone, [rubrique("pente-moyenne", 5, "°", [{ ...source, version }], "")]) });
const vide = syntheseVide({ a: "A", b: "B", c: "C" });
const contenu: Synthese = { ...vide,
  criteres: [
    { id: "p", nom: "Pente", poids: 60, valeurZero: 20, valeurCent: 0, seuilOpportunite: 70, valeur: { mode: "catalogue", analyse: "pentes", rubrique: "pente-moyenne",
      lecture: { version: "v1", empreinte, methode: "terrain-pente-horn-zone 1", revisionZone: 3 } } },
    { id: "s", nom: "Surface", poids: 40, valeurZero: 0, valeurCent: 100, seuilOpportunite: null, valeur: { mode: "saisie", valeur: 50, unite: "m²", origine: "essai" } },
  ] };
const lire = (ligne: object | null, relief = "v1") => analysesDeLaZone({ stockage: null, zone, ex: { query: async () => ({ rows: ligne ? [ligne] : [] }) } } as unknown as Lecture,
  [pentes(relief), synthese, opportunites, demande]);
const ligne = (c: unknown = contenu, plus: object = {}) => ({ id: "id", version: 2, zone_revision: 3, contenu: c, empreinte, cree_le: new Date("2026-12-25T20:00:00Z"), ...plus });
const valeurs = (r: Awaited<ReturnType<typeof lire>>, famille: string) => Object.fromEntries(r.find((x) => x.analyse === famille)!.rubriques.map((x) => [x.id, x.valeur]));

describe("fiches de la synthèse", () => {
  it("rejoue le calcul sur les valeurs lues maintenant", async () => {
    const r = await lire(ligne());
    expect(valeurs(r, "synthèse multicritère")).toEqual({ "points-acquis": 65, "poids-evalue": 100 });
    expect(valeurs(r, "opportunités")).toEqual({ "opportunites-saisies": 0, "opportunites-calculees": 1, "opportunites-non-evaluees": 0 });
    expect(r.find((x) => x.analyse === "demande immobilière")!.rubriques.every((x) => x.etat === "non évalué")).toBe(true);
  });
  it("une famille raccordée s’ouvre avec une version, et dit son motif sans version", async () => {
    const familles = ["synthèse multicritère", "opportunités"].map((famille) => ({ domaine: "Projet", famille, etat: "producteur-raccorde" as const, condition: "Version enregistrée." }));
    expect(composerCatalogue({ empreinte, familles }, null, "", await lire(ligne())).familles.map((f) => f.disponible)).toEqual([true, true]);
    expect(composerCatalogue({ empreinte, familles }, null, "", await lire(null)).familles).toMatchObject([{ disponible: false, motif: M.absente }, { disponible: false, motif: M.absente }]);
  });
  it("source remplacée : total partiel, jamais l’ancienne valeur", async () => {
    const r = await lire(ligne(), "v2");
    expect(valeurs(r, "synthèse multicritère")).toEqual({ "points-acquis": 20, "poids-evalue": 40, "total-minimum": 20, "total-maximum": 80 });
    expect(valeurs(r, "opportunités")).toMatchObject({ "opportunites-calculees": 0, "opportunites-non-evaluees": 1 });
  });
  it("sans version, zone changée ou contenu illisible : fiche fermée avec son motif", async () => {
    for (const [l, motif] of [[null, M.absente], [ligne(contenu, { zone_revision: 2 }), M.zone], [ligne({ format: "x" }), M.contenu]] as const)
      for (const f of (await lire(l)).slice(1)) expect(f.rubriques).toMatchObject([{ etat: "non évalué", motif }]);
  });
  it("les trois fiches passent après toutes les autres", () => {
    const rangs = PRODUCTEURS.map((p) => estFamilleSynthese(p.analyse));
    expect(rangs.indexOf(true)).toBe(PRODUCTEURS.length - 3);
    expect(rangs.slice(-3)).toEqual([true, true, true]);
  });
});
