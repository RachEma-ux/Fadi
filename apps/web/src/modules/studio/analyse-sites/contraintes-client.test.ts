import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "../../../lib/api";
import {
  lireContraintes, lireCouchesDocumentaires, lireReponseContraintes, motifRefusContraintes, type DemandeContraintes,
} from "./contraintes-client";
import { MESSAGES_CONTRAINTES as M } from "./messages-contraintes";

vi.mock("../../../lib/api", async original => ({ ...await original<typeof import("../../../lib/api")>(), apiRequest: vi.fn() }));
const api = vi.mocked(apiRequest);
afterEach(() => api.mockReset());

const demande: DemandeContraintes = { zone: "z1", revision: "7", couche: "c1", version: "v1", famille: "regles", date: "2025-02-01" };
const clause = {
  code: "A", nature: "clause", document: "Document", repere: "Article 1", constat: "Extrait", juridiction: "Secteur",
  debut: "2025-01-01", fin: null, scenario: null, nonCompensable: null,
};
const reponse = (plus: object = {}) => ({
  zone: "z1", revision: 7, couche: "c1", version: "v1", source: "s1", licence: "l", attribution: "a",
  date: "2025-02-01", constats: [clause], ecartes: 0, ...plus,
});

describe("lecture des constats documentaires", () => {
  it("conserve la dureté inconnue et la fin non déclarée", () => {
    const lue = lireReponseContraintes(reponse(), demande);
    expect(lue.constats[0]).toMatchObject({ nonCompensable: null, fin: null });
    expect(lue.finsMasquees).toBe(0);
  });

  it("restitue les références écartées et les fins masquées", () => {
    expect(lireReponseContraintes(reponse({ constats: [], ecartes: 3, motifsEcartes: { fin_validite_masquee: 2 } }), demande))
      .toMatchObject({ constats: [], ecartes: 3, finsMasquees: 2 });
    expect(() => lireReponseContraintes(reponse({ ecartes: 1, motifsEcartes: { fin_validite_masquee: 2 } }), demande)).toThrow();
  });

  it("distingue les trois pertes documentaires sans transmettre le contenu écarté", () => {
    const lue = lireReponseContraintes(reponse({
      ecartes: 8, motifsEcartes: {
        champ_documentaire_perdu: 1, texte_documentaire_tronque: 2, integrite_non_prouvee: 3, fin_validite_masquee: 1,
      }, objetsEcartes: [{ constat: "DOCUMENT_ECARTE" }],
    }), demande);
    expect(lue).toMatchObject({ ecartes: 8, champsPerdus: 1, textesTronques: 2, integritesNonProuvees: 3, finsMasquees: 1 });
    expect(lue.constats).toHaveLength(1);
    expect(lue.constats[0]?.constat).toBe(clause.constat);
    expect(JSON.stringify(lue)).not.toContain("DOCUMENT_ECARTE");
    expect(lireReponseContraintes(reponse({ ecartes: 1 }), demande))
      .toMatchObject({ champsPerdus: 0, textesTronques: 0, integritesNonProuvees: 0 });
  });

  it.each([
    { champ_documentaire_perdu: -1 }, { texte_documentaire_tronque: 0.5 }, { integrite_non_prouvee: "1" },
    { champ_documentaire_perdu: null }, { texte_documentaire_tronque: 2 },
    { fin_validite_masquee: 1, integrite_non_prouvee: 1 },
  ])("refuse des compteurs invalides ou incohérents avec le total écarté : %o", motifsEcartes => {
    expect(() => lireReponseContraintes(reponse({ ecartes: 1, motifsEcartes }), demande)).toThrow(M.lectureImpossible);
  });

  it.each([{ zone: "z2" }, { revision: 8 }, { couche: "c2" }, { version: "v2" }, { date: "2025-02-02" }])(
    "refuse une réponse relative à une autre demande : %o", plus => {
      expect(() => lireReponseContraintes(reponse(plus), demande)).toThrow(M.lectureImpossible);
    });

  it("refuse un constat incomplet et un risque sans scénario source", () => {
    expect(() => lireReponseContraintes(reponse({ constats: [{ ...clause, document: " " }] }), demande)).toThrow();
    const risques = { ...demande, famille: "eau-risques" as const };
    const risque = { ...clause, nature: "risque" };
    expect(() => lireReponseContraintes(reponse({ constats: [risque] }), risques)).toThrow();
    expect(lireReponseContraintes(reponse({ constats: [{ ...risque, scenario: "Centennal" }] }), risques).constats).toHaveLength(1);
    expect(() => lireReponseContraintes(reponse({ constats: [{ ...risque, scenario: "Centennal" }] }), demande)).toThrow();
  });

  it("transmet la demande exacte sans cache", async () => {
    api.mockResolvedValue(reponse());
    const { signal } = new AbortController();
    await lireContraintes(demande, signal);
    const [chemin, options] = api.mock.calls[0]!;
    expect(Object.fromEntries(new URL(chemin, "http://x").searchParams)).toEqual(demande);
    expect(options).toEqual({ cache: "no-store", signal });
  });
});

it("ne retient que les couches surfaciques publiées, qualifiées et documentaires, sur toutes les pages", async () => {
  const couche = (id: string, plus: object = {}, version: object = {}) => ({
    id, titre: id, typeGeometrie: "polygone", proprietesExposees: ["studio05_nature"],
    version: { id: "v-" + id, libelle: "Version " + id, etat: "publiee", qualification: { etat: "qualifiee" }, ...version }, ...plus,
  });
  api.mockResolvedValueOnce({ couches: [
    couche("a"), couche("b", { typeGeometrie: "ligne" }), couche("c", { proprietesExposees: [] }),
    couche("d", {}, { etat: "retiree" }), couche("e", {}, { qualification: { etat: "provisoire" } }),
  ], suivant: 200 }).mockResolvedValueOnce({ couches: [couche("f")], suivant: null });
  expect(await lireCouchesDocumentaires(new AbortController().signal)).toEqual([
    { id: "a", titre: "a", version: "v-a", libelle: "Version a" }, { id: "f", titre: "f", version: "v-f", libelle: "Version f" },
  ]);
  expect(api.mock.calls[1]![0]).toBe("/geodata/api/catalogue?debut=200");
});

it("associe chaque refus HTTP au motif de la maquette, sans déduire la cause du 404", () => {
  const refus = (status: number) => motifRefusContraintes(new ApiError(status, "refus"));
  expect(refus(400)).toBe(M.incomplet);
  expect(refus(404)).toBe(M.lectureIndisponible);
  expect(refus(409)).toBe(M.lectureIndisponible);
  expect(refus(422)).toBe(M.porteeTropLarge);
  expect(refus(500)).toBe(M.lectureImpossible);
  expect(motifRefusContraintes(new Error("x"))).toBe(M.lectureImpossible);
});
