import { describe, expect, it } from "vitest";
import {
  comparerRevisions, comparerScenarios, comparerScenariosEntre, controlerSensibilites, evaluerSensibilite,
} from "./studio06-comparaison.js";
import {
  FORMAT_ETUDE_ECONOMIQUE, lireEtudeEconomique, type EtudeEconomique, type PosteEconomique, type ScenarioEconomique,
  type Sensibilite, type ValeurEconomique,
} from "./studio06-etude.js";
import { diagnosticVide } from "./studio06-diagnostic.js";

// Valeurs artificielles de test (devise de test ISO XTS) : aucune n'est un prix, un taux ou un ratio réel.
const hyp = (valeur: number, unite: string): ValeurEconomique =>
  ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const manquante: ValeurEconomique = { etat: "manquante", motif: "devis non reçu" };
const unitaire = (id: string, q: number, pu: number, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: hyp(q, "m2"), prixUnitaire: hyp(pu, "XTS/m2") }, couverture: { relation: "autonome" }, ...extra,
});
const forfait = (id: string, montant: ValeurEconomique, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", valorisation: { mode: "forfait", montant }, couverture: { relation: "autonome" }, ...extra,
});
const scenario = (id: string, postes: PosteEconomique[]): ScenarioEconomique => ({ id, nom: id, revision: 1, programme: null, postes, hypotheses: [] });
const etude = (scenarios: ScenarioEconomique[], sensibilites?: Sensibilite[], devise: string | null = "XTS"): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test",
  usage: null, rattachement: { type: "autonome" },
  conventions: { devise, dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [], scenarios, ...(sensibilites ? { sensibilites } : {}),
});
const plage = (extra: Partial<Sensibilite> = {}): Sensibilite => ({
  scenario: "A", poste: "p1", valeur: "prixUnitaire", unite: "XTS/m2", basse: 1800, haute: 2200, justification: "Écart entre deux devis de test", auteur: "recette", ...extra,
});

/** Étude où chaque champ facultatif est renseigné : la comparaison doit voir chacun. Valeurs de test. */
const complete = (): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test", usage: "Arbitrage",
  rattachement: { type: "projet", projectId: "projet-test" },
  conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: "SIA 416", pas: "annee", horizon: 3 },
  sources: [{ id: "s1", revision: "v1", titre: "Source de test" }],
  scenarios: [{
    id: "A", nom: "Variante A", revision: 2, programme: { id: "prog", revision: "r1", titre: "Programme de test" },
    postes: [
      unitaire("p1", 1200, 2000, {
        perimetre: "Lot 1", echeancier: [{ periode: 0, part: 0.5 }, { periode: 1, part: 0.5 }],
        metre: { origine: "planche.f11", modele: { origine: "planche", id: "m1", revision: 3 }, ligne: "l1", grandeur: "faces" },
      }),
      forfait("p2", { etat: "observee", valeur: 5000, unite: "XTS", source: { id: "s1", revision: "v1" }, periode: "2026" }, { categorie: "ajustement", sens: "entree" }),
      forfait("p3", hyp(100, "XTS"), { couverture: { relation: "inclus-dans", poste: "p2" } }),
    ],
    hypotheses: [{ id: "h1", enonce: "Taux de test", valeur: hyp(5, "%") }],
    actualisation: { tauxPourcent: 3, justification: "Taux de test", auteur: "recette" },
  }],
  sensibilites: [plage({ basse: 1500, haute: 2500 })],
  diagnostic: {
    territoires: [
      { id: "t1", nom: "Territoire de test", role: "zone-projet", decoupage: "Découpage de test" },
      { id: "t2", nom: "Sous-territoire de test", role: "unite-statistique", decoupage: "Découpage de test", inclusDans: "t1" },
    ],
    indicateurs: [
      { id: "i1", definition: "Ménages", territoire: "t1", periode: "2026", nature: "effectif", valeur: hyp(100, "menages") },
      { id: "i2", definition: "Ménages", territoire: "t2", periode: "2026", nature: "part", valeur: hyp(40, "%"), denominateur: "i1" },
    ],
    agregations: [{ id: "g1", nom: "Ensemble", methode: "somme", indicateurs: ["i1", "i2"], transformation: { enonce: "Aucune", justification: "Test", auteur: "recette" } }],
    demandes: [{ id: "d1", scenario: "A", base: { type: "indicateur", id: "i1" }, etapes: [{ id: "e1", nature: "besoin", enonce: "Besoin de test", taux: hyp(20, "%") }] }],
  },
});
type Chemin = (string | number)[];
/** Chemins de toutes les feuilles (texte, nombre, booléen, null) d'un document. */
const feuilles = (v: unknown, chemin: Chemin = []): Chemin[] =>
  v !== null && typeof v === "object"
    ? Object.entries(v).flatMap(([k, x]) => feuilles(x, [...chemin, Array.isArray(v) ? Number(k) : k]))
    : [chemin];
/** Valeurs permises des listes fermées du document : une autre valeur de la même liste reste un document valide. */
const AUTRES_VALEURS = [
  "toutes-taxes-comprises", "hors-taxes", "date-reference", "courants", "mois", "annee", "exploitation", "investissement", "recette",
  "sortie", "entree", "atelier", "planche", "aretes", "faces", "volume", "montant", "quantite", "prixUnitaire", "zone-chalandise",
  "zone-projet", "moyenne-ponderee", "somme", "taux", "effectif", "acces", "besoin", "XXX", "2027-01-01",
];
/**
 * Copie valide du document dont une seule feuille change (texte allongé, nombre + 1 ou divisé, autre valeur d'une
 * liste fermée), ou `null` si aucune autre valeur de cette feuille ne garde un document valide (discriminant).
 */
const modifier = (e: EtudeEconomique, chemin: Chemin): EtudeEconomique | null => {
  const v = chemin.reduce<unknown>((o, k) => (o as Record<string | number, unknown>)[k], e);
  const candidats = typeof v === "string" ? [`${v}-autre`, ...AUTRES_VALEURS.filter((x) => x !== v)]
    : typeof v === "number" ? [v + 1, v / 2] : typeof v === "boolean" ? [!v] : ["autre"];
  for (const candidat of candidats) {
    const copie = structuredClone(e) as unknown as Record<string | number, unknown>;
    const parent = chemin.slice(0, -1).reduce<Record<string | number, unknown>>((o, k) => o[k] as Record<string | number, unknown>, copie);
    parent[chemin.at(-1)!] = candidat;
    if (lireEtudeEconomique(copie).ok) return copie as unknown as EtudeEconomique;
  }
  return null;
};

describe("comparaison de deux scénarios (ECO-L06)", () => {
  const A = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", manquante)]);
  const B = scenario("B", [unitaire("p1", 1080, 2000), forfait("p2", manquante), forfait("p5", hyp(150000, "XTS"))]);

  it("attribue chaque écart au poste et à la valeur qui le produisent", () => {
    const c = comparerScenarios(etude([A, B]), "A", "B")!;
    expect(c.totaux.investissement).toBe(2310000 - 2400000);
    expect(c.totaux.exploitation).toBeNull();
    expect(c.couverture).toBe(1);
    expect(c.postes.map((p) => [p.poste, p.ecart, p.origines])).toEqual([
      ["p1", -240000, [{ code: "quantite", de: { valeur: 1200, unite: "m2" }, a: { valeur: 1080, unite: "m2" } }]],
      ["p2", null, [{ code: "non-evalue-des-deux-cotes" }]],
      ["p5", 150000, [{ code: "present-compare-seulement" }]],
    ]);
  });

  it("n'affiche pas un poste identique et compte un poste exclu comme hors total", () => {
    const exclu = { couverture: { relation: "exclu" as const, motif: "hors périmètre" } };
    const c = comparerScenarios(etude([scenario("A", [unitaire("p1", 2, 3), unitaire("p2", 1, 10)]), scenario("B", [unitaire("p1", 2, 3), unitaire("p2", 1, 10, exclu)])]), "A", "B")!;
    expect(c.postes).toEqual([expect.objectContaining({ poste: "p2", ecart: -10, origines: [{ code: "couverture-differente" }] })]);
  });

  it("ne compare pas la couverture sans devise déclarée ; scénario inconnu : null", () => {
    const e = etude([A, B], undefined, null);
    expect(comparerScenarios(e, "A", "B")!.couverture).toBeNull();
    expect(comparerScenarios(e, "A", "Z")).toBeNull();
  });
});

describe("plages de sensibilité (ECO-L06)", () => {
  const A = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", manquante)]);

  it("valorise le scénario aux deux bornes", () => {
    const r = evaluerSensibilite(etude([A]), plage());
    expect(r).toEqual({ ok: true, resultat: { scenario: "A", categorie: "investissement", actuelle: 2000, basse: 2160000, haute: 2640000 } });
  });

  it("refuse une plage dont la valeur actuelle tombe hors des bornes, avec son motif", () => {
    expect(evaluerSensibilite(etude([A]), plage({ basse: 2100 }))).toEqual({ ok: false, refus: { code: "hors-bornes", actuelle: 2000 } });
    expect(evaluerSensibilite(etude([A]), plage({ basse: 2200, haute: 2200 }))).toEqual({ ok: false, refus: { code: "bornes-inversees" } });
    expect(evaluerSensibilite(etude([A]), plage({ poste: "p2", valeur: "montant" }))).toEqual({ ok: false, refus: { code: "valeur-non-numerique" } });
    expect(evaluerSensibilite(etude([A]), plage({ valeur: "montant" }))).toEqual({ ok: false, refus: { code: "valeur-non-numerique" } });
    expect(evaluerSensibilite(etude([A]), plage({ poste: "p9" }))).toEqual({ ok: false, refus: { code: "poste-inconnu" } });
    // Témoin : l'unité de la valeur visée a changé depuis la déclaration de la plage.
    expect(evaluerSensibilite(etude([A]), plage({ unite: "XTS/m3" })))
      .toEqual({ ok: false, refus: { code: "unite-differente", declaree: "XTS/m3", actuelle: "XTS/m2" } });
  });

  it("contrôle les plages d'une étude : doublon et valeur devenue hors bornes", () => {
    const e = etude([A], [plage(), plage({ basse: 1000 }), plage({ valeur: "quantite", unite: "m2", basse: 1300, haute: 1400 })]);
    expect(controlerSensibilites(e)).toEqual([
      { index: 1, refus: { code: "plage-en-double" } },
      { index: 2, refus: { code: "hors-bornes", actuelle: 1200 } },
    ]);
  });

  it("exige une justification ; une étude antérieure sans plage reste lisible", () => {
    expect(lireEtudeEconomique(etude([A], [plage({ justification: " " })])).ok).toBe(false);
    expect(lireEtudeEconomique(etude([A])).ok).toBe(true);
  });
});

describe("comparaison de deux révisions d'une étude (Studio 06 · révisions)", () => {
  const A4 = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", hyp(310000, "XTS")), forfait("p3", manquante), unitaire("p4", 10, 5)]);
  const A7 = scenario("A", [unitaire("p1", 1200, 2100), forfait("p2", hyp(295000, "XTS")), forfait("p3", manquante), unitaire("p4", 10, 5), forfait("p6", hyp(400, "XTS"))]);
  const B = scenario("B", [unitaire("p1", 2, 3)]);
  const C = scenario("C", [unitaire("p1", 2, 3)]);
  const source = (id: string, revision: string) => ({ id, revision });

  it("apparie les scénarios par identifiant et attribue chaque écart à son poste", () => {
    const r4 = { ...etude([A4, B]), sources: [source("s1", "v1"), source("s2", "v3")] };
    const r7 = { ...etude([A7, C]), sources: [source("s1", "v2"), source("s3", "v1")] };
    const c = comparerRevisions(r4, r7);
    expect(c.memeDevise).toBe(true);
    expect(c.devise).toBe("XTS");
    expect(c.conventions).toEqual([]);
    expect(c.sources).toEqual({ ajoutees: [source("s3", "v1")], retirees: [source("s2", "v3")], changees: [{ id: "s1", de: "v1", a: "v2" }] });
    expect(c.scenarios.map((s) => [s.id, s.etat])).toEqual([["A", "compare"], ["B", "ancienne-seulement"], ["C", "actuelle-seulement"]]);
    const a = c.scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.comparaison.postes.map((p) => [p.poste, p.ecart, p.origines.map((o) => o.code)])).toEqual([
      ["p1", 120000, ["prix-unitaire"]],
      ["p2", -15000, ["montant"]],
      ["p6", 400, ["present-compare-seulement"]],
    ]);
    // p3, identique et non évalué des deux côtés, et p4 ne changent pas.
    expect(a.inchanges).toBe(2);
    expect(a.ecartTotal).toBe(120000 - 15000 + 400);
    expect([c.postesChanges, c.postesInchanges]).toEqual([3, 2]);
  });

  it("un poste non évalué dans une seule révision rend l'écart total non évalué", () => {
    const A7manque = { ...A7, postes: A7.postes.map((p) => (p.id === "p4" ? forfait("p4", manquante) : p)) };
    const a = comparerRevisions(etude([A4]), etude([A7manque])).scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.comparaison.postes.find((p) => p.poste === "p4")).toMatchObject({ ecart: null });
    expect(a.ecartTotal).toBeNull();
  });

  it("deux révisions identiques : aucun écart", () => {
    const meme = comparerRevisions(etude([A4, B]), etude([A4, B]));
    expect([meme.postesChanges, meme.postesInchanges, meme.conventions, meme.sources.ajoutees, meme.sources.retirees, meme.sources.changees])
      .toEqual([0, 5, [], [], [], []]);
    expect(meme.scenarios.every((s) => s.etat === "compare" && s.ecartTotal === 0 && s.comparaison.postes.length === 0)).toBe(true);
  });

  it("devise différente : conventions signalées, aucun écart de montant évalué, aucune conversion", () => {
    const c = comparerRevisions(etude([A4]), etude([A7], undefined, "XXX"));
    expect(c.conventions).toEqual([{ cle: "devise", de: "XTS", a: "XXX" }]);
    expect(c.memeDevise).toBe(false);
    expect(c.devise).toBeNull();
    const a = c.scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.ecartTotal).toBeNull();
    expect(a.comparaison.postes.every((p) => p.ecart === null)).toBe(true);
    expect(Object.values(a.comparaison.totaux).every((t) => t === null)).toBe(true);
    expect(a.comparaison.couverture).toBeNull();
    // Les origines restent lisibles : la cause de l'écart ne dépend pas de la devise.
    expect(a.comparaison.postes[0]!.origines).toContainEqual(expect.objectContaining({ code: "prix-unitaire" }));
  });

  it("devise non déclarée des deux côtés : écarts non évalués", () => {
    const c = comparerRevisions(etude([A4], undefined, null), etude([A7], undefined, null));
    expect(c.memeDevise).toBe(false);
    const a = c.scenarios[0]!;
    expect(a.etat === "compare" && a.ecartTotal).toBeNull();
  });

  it("autres conventions : de quoi à quoi", () => {
    const r7 = etude([A4]);
    const c = comparerRevisions(etude([A4]), { ...r7, conventions: { ...r7.conventions, dateReference: "2027-01-01", horizon: 25 } });
    expect(c.conventions).toEqual([{ cle: "dateReference", de: "2026-12-20", a: "2027-01-01" }, { cle: "horizon", de: null, a: 25 }]);
    expect(c.memeDevise).toBe(true);
  });

  it("conventions de montant différentes : non comparable, aucun écart chiffré, raison donnée", () => {
    const r4 = etude([A4]);
    const r7 = etude([A7]);
    for (const [cle, conventions, raisons] of [
      ["taxes", { taxes: "toutes-taxes-comprises" }, ["taxes"]],
      ["montants", { montants: "date-reference" }, ["montants"]],
      ["dateReference", { dateReference: "2027-01-01" }, ["dateReference"]],
      ["devise", { devise: "XXX" }, ["devise"]],
      ["plusieurs", { taxes: null, montants: "date-reference" }, ["taxes", "montants"]],
    ] as const) {
      const c = comparerRevisions(r4, { ...r7, conventions: { ...r7.conventions, ...conventions } });
      expect([cle, c.nonComparable]).toEqual([cle, raisons]);
      expect(c.devise).toBeNull();
      const a = c.scenarios[0]!;
      if (a.etat !== "compare") throw new Error("A comparé");
      expect(a.ecartTotal).toBeNull();
      expect(a.comparaison.postes.every((p) => p.ecart === null)).toBe(true);
      // Ce qui change reste dit : poste et valeur en cause (une autre devise rend les prix non évalués côté actuel).
      if (cle !== "devise") expect(a.comparaison.postes.map((p) => [p.poste, p.origines[0]!.code])).toEqual(expect.arrayContaining([
        ["p1", "prix-unitaire"], ["p2", "montant"], ["p6", "present-compare-seulement"],
      ]));
    }
    // Pas, horizon et surfaces ne changent pas la mesure des montants : les écarts restent chiffrés.
    const c = comparerRevisions(r4, { ...r7, conventions: { ...r7.conventions, pas: "annee", horizon: 3, definitionSurface: "SIA 416" } });
    expect([c.nonComparable, c.devise]).toEqual([[], "XTS"]);
    expect(c.scenarios[0]!.etat === "compare" && c.scenarios[0]!.ecartTotal).toBe(120000 - 15000 + 400);
  });

  it("autres parties du document : cadre, scénarios hors postes, diagnostic, plages", () => {
    const r = etude([A4, B]);
    expect(comparerRevisions(r, r).autres).toEqual([]);
    // Le compteur de révision d'un scénario, seul : différence du document que rien d'autre ne dit.
    expect(comparerRevisions(r, etude([{ ...A4, revision: 9 }, B])).autres).toEqual(["compteur"]);
    expect(comparerRevisions(r, { ...r, question: "Autre question" }).autres).toEqual(["cadre"]);
    expect(comparerRevisions(r, { ...r, perimetre: "Autre périmètre", usage: "Arbitrage" }).autres).toEqual(["cadre"]);
    const renomme = comparerRevisions(r, etude([{ ...A4, nom: "Variante nord" }, B]));
    expect([renomme.autres, renomme.postesChanges, renomme.conventions]).toEqual([["scenarios"], 0, []]);
    expect(comparerRevisions(r, etude([{ ...A4, hypotheses: [{ id: "h1", enonce: "Taux", valeur: hyp(5, "%") }] }, B])).autres).toEqual(["scenarios"]);
    expect(comparerRevisions(etude([A4]), etude([A4], [plage({ poste: "p1", basse: 1000, haute: 3000 })])).autres).toEqual(["sensibilites"]);
    // Diagnostic absent (étude antérieure) et diagnostic vide : rien ne change.
    const vide = { territoires: [], indicateurs: [], agregations: [], demandes: [] };
    expect(comparerRevisions(r, { ...r, diagnostic: vide }).autres).toEqual([]);
    const declare = { ...vide, territoires: [{ id: "t1", nom: "Territoire de test" }] } as unknown as EtudeEconomique["diagnostic"];
    expect(comparerRevisions(r, { ...r, diagnostic: declare }).autres).toEqual(["diagnostic"]);
  });

  it("« identiques » seulement si les deux documents entiers sont égaux : chaque champ modifié l'un après l'autre est dit", () => {
    const r = complete();
    expect(lireEtudeEconomique(r).ok).toBe(true);
    const c0 = comparerRevisions(r, structuredClone(r));
    expect([c0.identiques, c0.autres]).toEqual([true, []]);
    const chemins = feuilles(r);
    expect(chemins.length).toBeGreaterThan(80);
    const sansAutreValeur: string[] = [];
    for (const chemin of chemins) {
      const apres = modifier(r, chemin);
      if (apres === null) { sansAutreValeur.push(chemin.join(".")); continue; }
      const c = comparerRevisions(r, apres);
      const dit = c.conventions.length + c.postesChanges + c.autres.length + c.sources.ajoutees.length + c.sources.retirees.length
        + c.sources.changees.length + c.scenarios.filter((s) => s.etat !== "compare").length;
      expect([chemin.join("."), c.identiques, dit > 0]).toEqual([chemin.join("."), false, true]);
    }
    // Seuls les discriminants et les constantes (format, origine du métré) n'ont aucune autre valeur valide seule ;
    // un changement d'état (hypothèse devenue prix sourcé) est essayé à part ci-dessous.
    expect(sansAutreValeur.length).toBe(18);
    expect(sansAutreValeur.filter((c) => !/(^format|\.(type|mode|etat|relation)|metre\.origine)$/.test(c))).toEqual([]);
    // Absent et vide valent pareil pour le diagnostic et les plages (études antérieures à ces champs).
    const { diagnostic: _d, sensibilites: _s, ...ancienne } = { ...r, diagnostic: diagnosticVide(), sensibilites: [] };
    expect(comparerRevisions(ancienne as EtudeEconomique, { ...r, diagnostic: diagnosticVide(), sensibilites: [] }).identiques).toBe(true);
  });

  it("changements sans effet sur les montants : libellé, périmètre, justification, métré, prix sourcé de même montant", () => {
    const r = complete();
    const sc = (f: (p: PosteEconomique) => PosteEconomique) => ({ ...r, scenarios: r.scenarios.map((s) => ({ ...s, postes: s.postes.map((p) => (p.id === "p1" ? f(p) : p)) })) });
    const valeur = r.scenarios[0]!.postes[0]!.valorisation;
    if (valeur.mode !== "unitaire" || valeur.prixUnitaire.etat !== "hypothese") throw new Error("p1 unitaire en hypothèse");
    const prix = valeur.prixUnitaire;
    for (const [nom, apres] of [
      ["libellé", sc((p) => ({ ...p, libelle: "Autre libellé" }))],
      ["périmètre", sc((p) => ({ ...p, perimetre: "Autre périmètre" }))],
      ["justification", sc((p) => ({ ...p, valorisation: { ...valeur, prixUnitaire: { ...prix, justification: "Autre justification" } } }))],
      ["lien de métré", sc(({ metre: _m, ...p }) => p)],
      ["prix sourcé", sc((p) => ({ ...p, valorisation: { ...valeur, prixUnitaire: { etat: "observee", valeur: prix.valeur, unite: prix.unite, source: { id: "s1", revision: "v1" } } } }))],
    ] as const) {
      const c = comparerRevisions(r, apres);
      expect([nom, c.identiques, c.autres.includes("postes") || c.postesChanges > 0]).toEqual([nom, false, true]);
    }
    const libelle = comparerRevisions(r, sc((p) => ({ ...p, libelle: "Autre libellé" })));
    expect([libelle.autres, libelle.postesChanges, libelle.postesInchanges]).toEqual([["postes"], 0, 2]);
    const titre = comparerRevisions(r, { ...r, sources: r.sources.map((s) => ({ ...s, titre: "Autre titre" })) });
    expect([titre.autres, titre.sources.changees]).toEqual([["sources"], []]);
    // Le compteur de révision d'un scénario, seul, est une différence du document : jamais « identiques ».
    const compteur = comparerRevisions(r, { ...r, scenarios: r.scenarios.map((s) => ({ ...s, revision: s.revision + 1 })) });
    expect([compteur.identiques, compteur.autres]).toEqual([false, ["compteur"]]);
    // Seul l'ordre d'une liste change : dit tel quel ; ordre et compteur ensemble : les deux.
    const s0 = r.scenarios[0]!;
    const inverse = { ...s0, postes: [...s0.postes].reverse() };
    expect(comparerRevisions(r, { ...r, scenarios: [inverse] }).autres).toEqual(["ordre"]);
    expect(comparerRevisions(r, { ...r, scenarios: [{ ...inverse, revision: 9 }] }).autres).toEqual(["compteur", "ordre"]);
    expect(comparerRevisions(r, { ...r, scenarios: [{ ...s0, revision: 9, nom: "Autre" }] }).autres).toEqual(["scenarios"]);
  });

  it("comparerScenariosEntre sur une même étude rend exactement comparerScenarios", () => {
    const e = etude([A4, A7].map((s, i) => ({ ...s, id: i === 0 ? "X" : "Y" })));
    expect(comparerScenariosEntre(e, "X", e, "Y")).toEqual(comparerScenarios(e, "X", "Y"));
  });
});
