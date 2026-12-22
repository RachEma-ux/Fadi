import {
  choixDeVariante, definitionDeCritere, resultatDepuisRatioVariante, type IntentionComparaison,
} from "@parcours/domain-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Executeur } from "./geodata/acces.js";
import { relireComparaisonStudio05, scellerComparaisonStudio05, type ContexteComparaisonStudio05 } from "./studio05-comparaison.js";

// Pilote SQL simulé : la suite sur base (DB-3) est dans geodata.test.ts (Comparer, étape 3).
const pilote = vi.hoisted(() => ({ calcul: vi.fn(), couche: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("../routes/geodata/ratio-variante.js", () => ({ calculerRatioVariante: pilote.calcul }));
vi.mock("../routes/geodata/consultation.js", () => ({ coucheConsultable: pilote.couche }));
import { autoriteVariantesStudio05, METHODES_ADMISES } from "./studio05-autorite-variantes.js";

const admise = autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1"]));
const empreinte = "c".repeat(64);
const couche = { id: "c1", version: "v1", empreinte };
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise", partage: "autorise", telechargement: "autorise", export: "autorise" };
const ligneCouche = { version_id: "v1", empreinte, droits: DROITS, periode: "2025", qualification: "qualifiee" };
const critere = { id: "vegetation", intitule: "Végétation", definition: definitionDeCritere(couche), repere: { bas: 0, haut: 100, unite: "%", sens: "maximiser" } } as const;
const intention: IntentionComparaison = {
  format: "studio.comparison-intent/2", variantes: ["va", "vb"].map(id => choixDeVariante({ id, revision: 1 })),
  criteres: [critere], contraintes: [], profils: [{ id: "p1", poids: [{ critereId: critere.id, points: 100 }] }],
};
const contexte = {
  etudeId: "7", revision: 3, sources: [],
  configuration: { contexteSite: { perimetres: [{ role: "zone-etude", geometrie: { id: "p", revision: "2" } }] } },
} as unknown as ContexteComparaisonStudio05;

const mesureDe = (pourcentage: number, couverture: number | null = 1) => ({
  etat: "mesure" as const, numerateurM2: pourcentage, denominateurM2: 100, nonClasseM2: 100 - pourcentage, pourcentage, precision: 0.03, couverture,
});
const VALEURS: Record<string, number> = { va: 20, vb: 60 };
const uuid: Record<string, string> = { va: "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b", vb: "1c9f7b1f-7e1d-4d2f-8c8b-3a4d2e5f6b7c" };
const resultat = (id: string, couverture: number | null = 1) => resultatDepuisRatioVariante({
  resultatId: uuid[id]!, etude: { id: "7", revision: "2" }, executionId: uuid[id]!, empreinteEntrees: "b".repeat(64), limites: [],
  entrees: { perimetre: { id: "p", revision: 2 }, variante: { id, revision: 1 }, couche }, mesure: mesureDe(VALEURS[id]!, couverture),
});

const query = vi.fn();
const ex = { query } as unknown as Executeur;
function base({ zones = { va: 1, vb: 1 } as Record<string, number>, sans = "", couverture = 1 as number | null } = {}) {
  query.mockImplementation(async (sql: string, args: unknown[] = []) => {
    if (sql.includes("geodata_espaces")) return { rows: [{ id: "esp" }] };
    if (sql.includes("geodata_zones")) {
      const id = String(args[0]);
      return { rows: zones[id] ? [{ id, revision: zones[id], nom: `Variante ${id}` }] : [] };
    }
    const id = String(args[5]);
    return { rows: id === sans ? [] : [{ id: uuid[id], version_id: "v1", empreinte, resultat: resultat(id, couverture), emprise: "e".repeat(64) }] };
  });
}
const sceller = (autorite = admise, saisie = intention) => scellerComparaisonStudio05(ex, "a", contexte, saisie, autorite);
const motifs = async (...args: Parameters<typeof sceller>) =>
  (await sceller(...args)).evaluation.variantes.map(v => v.criteres[0] && "motif" in v.criteres[0] ? v.criteres[0].motif : v.criteres[0]?.etat ?? ("motif" in v ? v.motif : v.etat));

beforeEach(() => {
  vi.resetAllMocks();
  base();
  pilote.couche.mockResolvedValue(ligneCouche);
  pilote.calcul.mockImplementation(async (_ex, _u, { variante }) => ({ statut: 200, mesure: mesureDe(VALEURS[variante.id]!), couche: ligneCouche }));
});

describe("autorité native des variantes", () => {
  it("départage deux variantes mesurées sur la même zone d'étude et la même version de couche", async () => {
    const { preuves, evaluation } = await sceller();
    expect(evaluation.variantes.map(v => [v.etat, v.titre, v.criteres[0]])).toEqual([
      ["admissible", "Variante va", expect.objectContaining({ etat: "evaluee", valeur: 20, normalisee: 0.2 })],
      ["admissible", "Variante vb", expect.objectContaining({ etat: "evaluee", valeur: 60, normalisee: 0.6 })],
    ]);
    expect(evaluation.profils[0]!.classement.map(c => c.scenarios.map(s => s.id))).toEqual([["vb"], ["va"]]);
    expect(preuves[0]).toMatchObject({ criteres: [{
      preuve: { resultat: { id: uuid["va"], revision: "1" }, sources: [{ id: "v1", revision: empreinte }] },
      base: { perimetre: { id: "p", revision: "2" }, periode: { id: "v1/periode", revision: "2025" }, couverture: { proportion: 1 } },
    }] });
  });

  it("met à égalité deux variantes que la précision de leurs mesures ne distingue pas", async () => {
    const rangs = async (vb: number) => {
      VALEURS["vb"] = vb;
      try {
        return (await sceller()).evaluation.profils[0]!.classement.map(c => [c.rang, c.scenarios.map(s => s.id).sort()]);
      } finally { VALEURS["vb"] = 60; }
    };
    // Précision de 0,03 point pour chacune : 0,06 point réunies.
    expect(await rangs(20.05)).toEqual([[1, ["va", "vb"]]]);
    expect(await rangs(20.07)).toEqual([[1, ["vb"]], [2, ["va"]]]);
  });

  it("admet la seule méthode décidée ; sans admission, le critère reste « méthode indisponible »", async () => {
    expect([...METHODES_ADMISES]).toEqual(["emprise-couche-sur-variante/1"]);
    expect(await motifs(autoriteVariantesStudio05(new Set()))).toEqual(["methode_indisponible", "methode_indisponible"]);
    expect(pilote.calcul).not.toHaveBeenCalled();
  });

  it("ne mesure pas à la place de l'utilisateur : sans mesure enregistrée, le résultat est introuvable et rien ne se classe", async () => {
    base({ sans: "vb" });
    const { evaluation } = await sceller();
    expect(evaluation.variantes[1]!.criteres[0]).toMatchObject({ etat: "non_evaluee", motif: "resultat_introuvable" });
    expect(evaluation.profils[0]).toMatchObject({ etat: "non_evaluee", classement: [] });
    expect(pilote.calcul).toHaveBeenCalledTimes(1);
  });

  it("dit le motif d'une variante supprimée ou révisée", async () => {
    base({ zones: { vb: 2 } });
    const { evaluation } = await sceller();
    expect(evaluation.variantes.map(v => "motif" in v && v.motif)).toEqual(["definition_introuvable", "revision_incompatible"]);
    expect(pilote.calcul).not.toHaveBeenCalled();
  });

  it.each([
    [{ statut: 409, motif: "m", zoneId: "p" }, "revision_incompatible"],
    [{ statut: 404, zoneId: "p" }, "revision_incompatible"],
    [{ statut: 422, motif: "m" }, "donnee_non_qualifiee"],
    [{ statut: 200, couche: ligneCouche, mesure: { etat: "indisponible", motif: "denominateur" } }, "denominateur_invalide"],
    [{ statut: 200, couche: ligneCouche, mesure: { etat: "indisponible", motif: "hors_perimetre" } }, "donnee_non_qualifiee"],
    // Le recalcul ne reproduit pas la valeur enregistrée.
    [{ statut: 200, couche: ligneCouche, mesure: mesureDe(21) }, "donnee_non_qualifiee"],
    [{ statut: 200, couche: ligneCouche, mesure: mesureDe(20, 0.99) }, "couverture_insuffisante"],
    [{ statut: 200, couche: ligneCouche, mesure: mesureDe(20, null) }, "couverture_insuffisante"],
  ])("écarte une mesure qui ne tient plus : %j", async (calcul, motif) => {
    pilote.calcul.mockResolvedValueOnce(calcul);
    expect(await motifs()).toEqual([motif, "evaluee"]);
  });

  it("ne lit pas une couverture non déclarée comme complète", async () => {
    base({ couverture: null });
    expect(await motifs()).toEqual(["couverture_insuffisante", "couverture_insuffisante"]);
  });

  it("laisse sans mesure un critère non relié ou relevant d'une autre méthode", async () => {
    const autre = { id: "bruit", definition: { id: "bruit-de-la-rue", revision: "1" } };
    const { evaluation } = await sceller(admise, { ...intention, format: "studio.comparison-intent/2", criteres: [{ id: "x", intitule: "Vue" }, autre], profils: [] });
    expect(evaluation.variantes[0]!.criteres.map(c => "motif" in c && c.motif)).toEqual(["critere_non_relie", "methode_indisponible"]);
  });

  it("relit le sceau sous les droits courants, même après la révision d'une zone", async () => {
    const sceau = await sceller();
    base({ zones: {} });
    expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(sceau);
    expect(await relireComparaisonStudio05(ex, "a", sceau, "export", admise)).toEqual(sceau);
    const occultee = { etat: "non_evaluee", motif: "droit_indisponible" };
    pilote.couche.mockResolvedValue({ ...ligneCouche, droits: { ...DROITS, export: "interdit" } });
    expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(sceau);
    expect(await relireComparaisonStudio05(ex, "a", sceau, "export", admise)).toEqual(occultee);
    pilote.couche.mockResolvedValue(null);
    expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(occultee);
    pilote.couche.mockResolvedValue(ligneCouche);
    base({ sans: "vb" });
    expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(occultee);
  });

  it("ne scelle aucune valeur quand un droit manque", async () => {
    pilote.couche.mockResolvedValue({ ...ligneCouche, droits: { ...DROITS, stockage: "interdit" } });
    const sansStockage = await sceller();
    expect(JSON.stringify(sansStockage.preuves)).not.toContain('"valeur"');
    expect(sansStockage.evaluation.variantes.map(v => "motif" in v && v.motif)).toEqual(["droit_indisponible", "droit_indisponible"]);
    pilote.calcul.mockResolvedValue({ statut: 403, motif: "m" });
    expect(await motifs()).toEqual(["droit_indisponible", "droit_indisponible"]);
  });
});
