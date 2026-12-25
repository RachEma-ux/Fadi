import {
  choixDeVariante, definitionDeCritere, idClause, METHODE_RATIO_VARIANTE, METHODE_SEUIL_VARIANTE, resultatDepuisRatioVariante,
  type IntentionComparaison,
} from "@parcours/domain-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Executeur } from "./geodata/acces.js";
import { definitionContrainteVariante, type BordVariante } from "./geodata/contrainte-variante.js";
import { definitionRatioVariante } from "./geodata/ratio-variante.js";
import { relireComparaisonStudio05, scellerComparaisonStudio05, type ContexteComparaisonStudio05 } from "./studio05-comparaison.js";

// Pilote SQL simulé : la suite sur base (DB-3) est dans geodata.test.ts (Comparer, étape 3).
const pilote = vi.hoisted(() => ({ calcul: vi.fn(), couche: vi.fn(), clause: vi.fn(), remplacees: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
vi.mock("../routes/geodata/ratio-variante.js", () => ({ calculerRatioVariante: pilote.calcul }));
vi.mock("../routes/geodata/consultation.js", () => ({ coucheConsultable: pilote.couche }));
import { SQL_CONTOUR_CONSERVE, sqlBordVarianteConservee, sqlRatioVarianteConservee } from "./studio05-variante-conservee.js";
vi.mock("./geodata/clause-variante.js", () => ({ lireClauseVariante: pilote.clause, couchesRemplacees: pilote.remplacees }));
import { reglementsRemplaces } from "./studio05-clauses.js";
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
const resultat = (id: string, couverture: number | null = 1, revisionMethode: "1" | "2" = "1") => resultatDepuisRatioVariante({
  revisionMethode,
  resultatId: uuid[id]!, etude: { id: "7", revision: "2" }, executionId: uuid[id]!, empreinteEntrees: "b".repeat(64), limites: [],
  entrees: { perimetre: { id: "p", revision: 2 }, variante: { id, revision: 1 }, couche }, mesure: mesureDe(VALEURS[id]!, couverture),
});

const BORDS: Record<string, BordVariante> = {};
const query = vi.fn();
const ex = { query } as unknown as Executeur;
function base({ zones = { va: 1, vb: 1 } as Record<string, number>, sans = "", couverture = 1 as number | null, conserves = [] as string[] } = {}) {
  query.mockImplementation(async (sql: string, args: unknown[] = []) => {
    if (sql.includes("distanceBord")) return { rows: [BORDS[String(args[1])] ?? { refuses: 0, distance: 0, contenue: false, distanceBord: 0 }] };
    if (sql === SQL_CONTOUR_CONSERVE) return { rows: conserves.includes(`${String(args[1])}/${String(args[2])}`) ? [{}] : [] };
    if (sql.includes("geodata_espaces")) return { rows: [{ id: "esp" }] };
    if (sql.includes("FROM geodata_zones")) {
      const id = String(args[0]);
      return { rows: zones[id] ? [{ id, revision: zones[id], nom: `Variante ${id}` }] : [] };
    }
    const id = String(args[5]);
    return { rows: id === sans ? [] : [{ id: uuid[id], version_id: "v1", empreinte, resultat: resultat(id, couverture, String(args[2]).endsWith("/2") ? "2" : "1"), emprise: "e".repeat(64) }] };
  });
}
const sceller = (autorite = admise, saisie: IntentionComparaison = intention) => scellerComparaisonStudio05(ex, "a", contexte, saisie, autorite);
const motifs = async (...args: Parameters<typeof sceller>) =>
  (await sceller(...args)).evaluation.variantes.map(v => v.criteres[0] && "motif" in v.criteres[0] ? v.criteres[0].motif : v.criteres[0]?.etat ?? ("motif" in v ? v.motif : v.etat));

beforeEach(() => {
  vi.resetAllMocks();
  base();
  pilote.couche.mockResolvedValue(ligneCouche);
  pilote.calcul.mockImplementation(async (_ex, _u, { variante }) => ({ statut: 200, mesure: mesureDe(VALEURS[variante.id]!), couche: ligneCouche }));
});

describe("autorité native des variantes", () => {
  it("GeoData et le modèle Studio nomment les mêmes méthodes (GeoData n'importe pas le modèle Studio)", () => {
    expect(definitionRatioVariante.id).toBe(METHODE_RATIO_VARIANTE.id);
    expect(String(definitionRatioVariante.version)).toBe(METHODE_RATIO_VARIANTE.revision);
    expect(definitionContrainteVariante.id).toBe(METHODE_SEUIL_VARIANTE.id);
    expect(String(definitionContrainteVariante.version)).toBe(METHODE_SEUIL_VARIANTE.revision);
  });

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

  it("admet les seules méthodes décidées ; sans admission, le critère reste « méthode indisponible »", async () => {
    expect([...METHODES_ADMISES]).toEqual([
      "emprise-couche-sur-variante/1", "seuil-emprise-couche-sur-variante/1",
      "emprise-couche-sur-variante/2", "seuil-emprise-couche-sur-variante/2",
    ]);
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

  describe("révision passée, contour gardé avec l'étude", () => {
    const admises = autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1", "emprise-couche-sur-variante/2", "seuil-emprise-couche-sur-variante/2"]));
    const definition = definitionDeCritere(couche, "2");
    const passee: IntentionComparaison = { ...intention, criteres: [{ ...critere, definition }] };

    it("la mesure et la compare à la révision citée, avec la révision 2 pour toutes les variantes", async () => {
      base({ zones: { va: 4, vb: 1 }, conserves: ["va/1"] });
      const { preuves, evaluation } = await sceller(admises, passee);
      expect(evaluation.variantes.map(v => [v.scenario.revision, v.criteres[0]])).toEqual([
        ["1", expect.objectContaining({ etat: "evaluee", valeur: 20 })], ["1", expect.objectContaining({ etat: "evaluee", valeur: 60 })]]);
      expect(evaluation.profils[0]!.classement.map(c => c.scenarios.map(s => s.id))).toEqual([["vb"], ["va"]]);
      expect(preuves[0]).toMatchObject({ criteres: [{ base: { methode: { revision: "2" }, repere: { revision: "emprise-couche-sur-variante/2" } } }] });
      expect(pilote.calcul.mock.calls.map(c => c[3])).toEqual(Array(2).fill({ sql: sqlRatioVarianteConservee, valeurs: ["7"] }));
      expect(pilote.calcul.mock.calls[0]![2].variante).toMatchObject({ id: "va", revision: 1 });
    });

    it("reste « révision incompatible » sans contour gardé, avec la révision 1, ou avant l'admission", async () => {
      base({ zones: { va: 4, vb: 1 } });
      expect((await motifs(admises, passee))[0]).toBe("revision_incompatible");
      base({ zones: { va: 4, vb: 1 }, conserves: ["va/1"] });
      expect((await motifs(admises))[0]).toBe("revision_incompatible");
      expect((await motifs(admise, passee))).toEqual(["revision_incompatible", "methode_indisponible"]);
    });

    it("contrôle un seuil au bord sur le même contour", async () => {
      base({ zones: { va: 4, vb: 1 }, conserves: ["va/1"] });
      pilote.calcul.mockImplementation(async () => ({ statut: 200, mesure: mesureDe(0), couche: ligneCouche }));
      VALEURS["va"] = 0;
      try {
        await sceller(admises, { ...passee, variantes: [passee.variantes[0]!], contraintes: [
          { id: "k", definition, controle: { type: "seuil", comparateur: "<=", seuil: 0, unite: "%" } }] });
      } finally { VALEURS["va"] = 20; }
      expect(query).toHaveBeenCalledWith(sqlBordVarianteConservee, ["esp", "va", 1, "c1", "7"]);
    });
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

  describe("contraintes dures", () => {
    const admise = autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1", "seuil-emprise-couche-sur-variante/1"]));
    const seuil = (comparateur: "<=" | ">=" | "<" | "=" | ">", valeur: number): IntentionComparaison => ({
      ...intention, format: "studio.comparison-intent/2", criteres: [critere],
      contraintes: [{ id: "k", definition: critere.definition, controle: { type: "seuil", comparateur, seuil: valeur, unite: "%" } }],
    });
    const lus = async (saisie: IntentionComparaison, autorite = admise) => (await sceller(autorite, saisie)).evaluation.variantes
      .map(v => [v.etat, v.contraintes[0]!.etat, "motif" in v.contraintes[0]! ? v.contraintes[0].motif : null]);

    it("écarte la variante au-delà du seuil, garde sa mesure et ne mesure qu'une fois pour le critère et la contrainte", async () => {
      const { preuves, evaluation } = await sceller(admise, seuil("<=", 30));
      expect(evaluation.variantes.map(v => [v.etat, v.contraintes[0]])).toEqual([
        ["admissible", expect.objectContaining({ etat: "satisfaite", valeur: 20, precision: 0.03 })],
        ["ecartee", expect.objectContaining({ etat: "echouee", valeur: 60, precision: 0.03, portee: { id: "p", revision: "2" } })],
      ]);
      expect(evaluation.profils[0]).toMatchObject({ classement: [], scores: [{ etat: "evaluee" }, { motif: "contrainte_echouee" }] });
      expect(pilote.calcul).toHaveBeenCalledTimes(2);
      expect(preuves[0]).toMatchObject({ contraintes: [{ preuve: { resultat: { id: uuid["va"], revision: "1" } } }] });
    });

    it("ne tranche pas dans la précision, sauf quand la géométrie établit 0 % ou 100 %", async () => {
      expect(await lus(seuil("<=", 60.03))).toEqual([["admissible", "satisfaite", null], ["non_evaluee", "non_evaluee", "seuil_indistinct"]]);
      VALEURS["va"] = 0; VALEURS["vb"] = 100;
      try {
        expect(await lus(seuil("<=", 0))).toEqual([["non_evaluee", "non_evaluee", "seuil_indistinct"], ["ecartee", "echouee", null]]);
        BORDS["va"] = { refuses: 0, distance: null, contenue: false, distanceBord: null };
        BORDS["vb"] = { refuses: 0, distance: 0, contenue: true, distanceBord: 1e-5 };
        expect(await lus(seuil("<=", 0))).toEqual([["admissible", "satisfaite", null], ["ecartee", "echouee", null]]);
        expect(await lus(seuil(">=", 100))).toEqual([["ecartee", "echouee", null], ["admissible", "satisfaite", null]]);
      } finally { VALEURS["va"] = 20; VALEURS["vb"] = 60; delete BORDS["va"]; delete BORDS["vb"]; }
    });

    it("reste non évaluée sans méthode admise, sans mesure, ou pour une règle documentaire", async () => {
      const refus = (motif: string) => ["non_evaluee", "non_evaluee", motif];
      // La mesure admise ne suffit pas : le contrôle d'un seuil a sa propre admission.
      expect(await lus(seuil("<=", 30), autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1"])))).toEqual([refus("methode_indisponible"), refus("methode_indisponible")]);
      const documentaire = { ...seuil("<=", 30), contraintes: [{ id: "k", definition: critere.definition, controle: { type: "documentaire" } }] } as IntentionComparaison;
      expect(await lus(documentaire)).toEqual([refus("methode_indisponible"), refus("methode_indisponible")]);
      // Un comparateur que la définition ne couvre pas ne tranche rien, et rien n'est mesuré pour lui.
      pilote.calcul.mockClear();
      for (const comparateur of ["<", "=", ">"] as const) {
        expect(await lus({ ...seuil(comparateur, 30), criteres: [], profils: [] })).toEqual([refus("methode_indisponible"), refus("methode_indisponible")]);
      }
      expect(pilote.calcul).not.toHaveBeenCalled();
      base({ sans: "vb" });
      expect(await lus(seuil("<=", 30))).toEqual([["admissible", "satisfaite", null], refus("resultat_introuvable")]);
    });

    it("relit une contrainte sans critère sous les droits courants, et refuse une mesure falsifiée", async () => {
      const seule = { ...seuil("<=", 30), criteres: [], profils: [] };
      const sceau = await sceller(admise, seule);
      expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(sceau);
      const occultee = { etat: "non_evaluee", motif: "droit_indisponible" };
      const falsifie = JSON.parse(JSON.stringify(sceau).replaceAll('"valeur":20', '"valeur":21'));
      expect(await relireComparaisonStudio05(ex, "a", falsifie, "consultation", admise)).toEqual(occultee);
      // Une part établie ajoutée après coup ne s'accorde pas avec la mesure.
      const etablie = JSON.parse(JSON.stringify(sceau).replaceAll('"valeur":20,', '"valeur":20,"exacte":0,'));
      expect(await relireComparaisonStudio05(ex, "a", etablie, "consultation", admise)).toEqual(occultee);
      pilote.couche.mockResolvedValue(null);
      expect(await relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).toEqual(occultee);
    });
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

describe("clause d'un règlement (STU-297)", () => {
  const cible = { couche: "reglement", code: "12" };
  const definition = { id: idClause(cible), revision: "contenu-1" };
  const avisDe = (id: string, extra: object = {}) => ({ scenario: { id, revision: "1" }, definition, avis: "respectee", motif: "Motif de recette", ...extra });
  const declaree = (...avis: object[]) => ({
    ...intention, format: "studio.comparison-intent/3", criteres: [], profils: [],
    contraintes: [{ id: "k", definition, controle: { type: "clause", ...cible, version: "r3", date: "2026-12-25", avis } }],
  }) as unknown as IntentionComparaison;
  const lue = { remplacee: false, entiere: true, enVigueur: true, empreinte: "contenu-1", contact: "touche", version: { empreinte: "e".repeat(64), qualification: "qualifiee" }, droits: DROITS };
  const premier = "2026-12-20T08:00:00.000Z";
  let gardes: object[] = [];
  beforeEach(() => {
    gardes = [];
    pilote.clause.mockResolvedValue(lue);
    pilote.couche.mockResolvedValue({ ...ligneCouche, version_id: "r3", empreinte: lue.version.empreinte });
    const zones = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string, args: unknown[] = []) => {
      if (sql.includes("jsonb_path_query")) {
        const cherche = JSON.parse(String(args[1])) as { motif: string; scenario: { id: string } };
        return { rows: gardes.filter(a => JSON.stringify(a).includes(JSON.stringify(cherche).slice(1, -1))).map(avis => ({ avis })) };
      }
      if (sql.includes("FROM users")) return { rows: [{ nom: "Personne témoin", le: new Date("2026-12-25T19:00:00Z") }] };
      return zones(sql, args) as Promise<{ rows: object[] }>;
    });
  });
  const etats = async (saisie: IntentionComparaison) => (await sceller(admise, saisie)).evaluation.variantes
    .map(v => [v.etat, v.contraintes[0]!.etat, "motif" in v.contraintes[0]! ? v.contraintes[0].motif : null]);

  it("l'avis motivé tranche ; sans avis, la variante reste sans rang", async () => {
    expect(await etats(declaree(avisDe("va"), avisDe("vb", { avis: "non_respectee" })))).toEqual([["admissible", "satisfaite", null], ["ecartee", "echouee", null]]);
    expect(await etats(declaree(avisDe("va")))).toEqual([["admissible", "satisfaite", null], ["non_evaluee", "non_evaluee", "avis_absent"]]);
  });

  it("signe un avis nouveau, et garde l'auteur et la date d'un avis déjà enregistré", async () => {
    gardes = [{ ...avisDe("va"), auteur: "a", nom: "Nom d'alors", le: premier, version: "r3" }];
    const { preuves } = await sceller(admise, declaree(avisDe("va"), avisDe("vb")));
    const avis = preuves.map(p => p.etat === "qualifiee" && "avis" in p.contraintes[0]! ? p.contraintes[0].avis : null);
    expect(avis).toEqual([gardes[0], { ...avisDe("vb"), auteur: "a", nom: "Personne témoin", le: "2026-12-25T19:00:00.000Z", version: "r3" }]);
  });

  it("montre à revoir un avis donné pour une autre révision de la variante ou un autre contenu de la clause", async () => {
    const ancien = avisDe("vb", { definition: { ...definition, revision: "contenu-0" } });
    const sceau = await sceller(admise, declaree(avisDe("va", { scenario: { id: "va", revision: "0" } }), ancien));
    for (const variante of sceau.evaluation.variantes) {
      expect(variante).toMatchObject({ etat: "non_evaluee", contraintes: [{ motif: "avis_a_revoir", avis: { motif: "Motif de recette", nom: "Personne témoin" } }] });
    }
  });

  it("ne conclut pas pour une clause remplacée, changée, hors validité ou au contact indistinct, même avec un avis", async () => {
    for (const [extra, motif] of [
      [{ remplacee: true }, "clause_remplacee"], [{ empreinte: "contenu-2" }, "revision_incompatible"], [{ enVigueur: false }, "clause_hors_validite"],
      [{ entiere: false, enVigueur: false }, "donnee_non_qualifiee"],
      [{ contact: "indistinct" }, "contact_indistinct"], [{ contact: "non-mesurable" }, "donnee_non_qualifiee"],
    ] as const) {
      pilote.clause.mockResolvedValue({ ...lue, ...extra });
      expect((await etats(declaree(avisDe("va"))))[0]).toEqual(["non_evaluee", "non_evaluee", motif]);
    }
    pilote.clause.mockResolvedValue("definition_introuvable");
    expect((await etats(declaree(avisDe("va"))))[0]![2]).toBe("definition_introuvable");
  });

  it("est sans objet quand la clause ne touche pas la variante, quel que soit l'avis", async () => {
    pilote.clause.mockResolvedValue({ ...lue, contact: "sans-contact" });
    expect(await etats(declaree(avisDe("va", { avis: "non_respectee" })))).toEqual([["admissible", "sans_objet", null], ["admissible", "sans_objet", null]]);
  });

  it("occulte la comparaison quand le droit sur le règlement tombe", async () => {
    const sceau = await sceller(admise, declaree(avisDe("va"), avisDe("vb")));
    const relire = () => relireComparaisonStudio05(ex, "a", sceau, "consultation", admise);
    expect(await relire()).toEqual(sceau);
    pilote.couche.mockResolvedValue({ ...ligneCouche, version_id: "r3", empreinte: lue.version.empreinte, droits: { ...DROITS, calcul: "refuse" } });
    expect(await relire()).toEqual({ etat: "non_evaluee", motif: "droit_indisponible" });
  });

  it("refuse un sceau dont un avis signé n'est pas celui déclaré", async () => {
    const sceau = structuredClone(await sceller(admise, declaree(avisDe("va"), avisDe("vb"))));
    const [preuve] = sceau.preuves;
    if (preuve?.etat !== "qualifiee" || !("avis" in preuve.contraintes[0]!)) throw new Error("Avis attendu.");
    preuve.contraintes[0].avis!.motif = "Autre motif";
    await expect(relireComparaisonStudio05(ex, "a", sceau, "consultation", admise)).rejects.toThrow();
  });

  it("nomme les contraintes dont le règlement a une version plus récente, et rien sans clause", async () => {
    pilote.remplacees.mockResolvedValue(new Set(["reglement"]));
    expect(await reglementsRemplaces(ex, "a", declaree())).toEqual(["k"]);
    pilote.remplacees.mockResolvedValue(new Set());
    expect(await reglementsRemplaces(ex, "a", declaree())).toEqual([]);
    pilote.remplacees.mockClear();
    expect([await reglementsRemplaces(ex, "a", intention), pilote.remplacees.mock.calls.length]).toEqual([[], 0]);
  });
});
