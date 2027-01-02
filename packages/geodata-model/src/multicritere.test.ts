import { describe, expect, it } from "vitest";
import { evaluerSynthese, lireSynthese, MOTIFS_SYNTHESE as M, noter, syntheseVide, rubriquesPlusieursSources, valeursDuCatalogue, type Critere, type Synthese, type ValeurCatalogue } from "./multicritere.js";
import { FORME_ANALYSE, rubrique, type ResultatAnalyse } from "./analyses-territoire.js";

const vide = () => syntheseVide({ a: "Un", b: "Deux", c: "Trois" });
const e = "a".repeat(64);
const saisie = (valeur: number | null, origine = "relevé d’essai") => ({ mode: "saisie", valeur, unite: "m", origine }) as const;
const critere = (id: string, poids: number | null, valeur: Critere["valeur"], plus: Partial<Critere> = {}): Critere =>
  ({ id, nom: id, valeur, valeurZero: 0, valeurCent: 100, poids, seuilOpportunite: null, ...plus });
const avec = (criteres: Critere[], plus: Partial<Synthese> = {}) => evaluerSynthese({ ...vide(), criteres, ...plus }, []);

describe("critères et total", () => {
  it("part vide : aucun critère, aucun poids, aucun total", () => {
    const s = vide();
    expect(lireSynthese(s)).toEqual(s);
    expect(JSON.stringify(s)).not.toMatch(/\d(?<!synthese\/1)/);
    const r = evaluerSynthese(s, []);
    expect(r.total).toEqual({ etat: "aucun", motif: M.criteres });
    expect(r.verdict).toBeNull();
    expect(r.demande.ecartBesoin).toBeNull();
  });
  it("les deux bornes donnent le sens, et la note reste entre 0 et 100", () => {
    expect(noter(5, 20, 0)).toBe(75);
    expect(noter(30, 20, 0)).toBe(0);
    expect(noter(-3, 20, 0)).toBe(100);
  });
  it("tous évalués : total complet", () => {
    expect(avec([critere("a", 60, saisie(50)), critere("b", 40, saisie(100))]).total)
      .toEqual({ etat: "complet", points: 70, poidsEvalue: 100, minimum: 70, maximum: 70 });
  });
  it("un critère absent rend le total partiel, sans compter comme zéro ni changer les autres poids", () => {
    expect(avec([critere("a", 60, saisie(50)), critere("b", 40, saisie(null))]).total)
      .toEqual({ etat: "partiel", points: 30, poidsEvalue: 60, minimum: 30, maximum: 70 });
    expect(avec([critere("a", 100, saisie(50)), critere("b", 0, saisie(null))]).total.etat).toBe("partiel");
    expect(avec([critere("a", 100, saisie(null))]).total).toEqual({ etat: "aucun", motif: M.aucun });
  });
  it("zéro est une valeur, pas une absence", () => {
    expect(avec([critere("a", 100, saisie(0))]).total).toMatchObject({ etat: "complet", points: 0 });
  });
  it("poids manquant ou somme différente de 100 : aucun total, rien n’est corrigé", () => {
    expect(avec([critere("a", 60, saisie(50)), critere("b", null, saisie(50))]).total).toEqual({ etat: "aucun", motif: M.poids });
    expect(avec([critere("a", 60, saisie(50)), critere("b", 30, saisie(50))]).total).toEqual({ etat: "aucun", motif: M.somme });
    expect(avec([33.3, 33.3, 33.4].map((p, i) => critere("c" + i, p, saisie(50)))).total.etat).toBe("complet");
  });
  it("sans origine, sans borne ou avec deux bornes égales : non évalué", () => {
    const motif = (c: Critere) => avec([c]).criteres[0]!.note.motif;
    expect(motif(critere("a", 100, saisie(5, " ")))).toBe(M.origine);
    expect(motif(critere("a", 100, saisie(5), { valeurCent: null }))).toBe(M.bornes);
    expect(motif(critere("a", 100, saisie(5), { valeurCent: 0 }))).toBe(M.bornesEgales);
  });
});

describe("valeur reprise du catalogue", () => {
  const lue: ValeurCatalogue = { analyse: "pentes", rubrique: "pente-moyenne", valeur: 5, unite: "°", lecture: { version: "v1", empreinte: e, methode: "m 1", revisionZone: 1 } };
  const c = (lecture: ValeurCatalogue["lecture"] | null) => critere("a", 100, { mode: "catalogue", analyse: "pentes", rubrique: "pente-moyenne", lecture }, { valeurZero: 20, valeurCent: 0 });
  const lire = (lecture: ValeurCatalogue["lecture"] | null, catalogue: ValeurCatalogue[]) => evaluerSynthese({ ...vide(), criteres: [c(lecture)] }, catalogue).criteres[0]!;
  it("se relit, et revient « à relire » si la source est retirée ou remplacée", () => {
    expect(lire(lue.lecture, [lue]).note).toMatchObject({ note: 75 });
    expect(lire(lue.lecture, []).note).toEqual({ etat: "non évalué", motif: M.source });
    for (const autre of [{ version: "v0" }, { empreinte: "b".repeat(64) }, { methode: "m 2" }, { revisionZone: 2 }])
      expect(lire({ ...lue.lecture, ...autre }, [lue]).note.motif).toBe(M.change);
    expect(lire(null, [lue]).note.motif).toBe(M.change);
  });
  it("seules les rubriques chiffrées et prouvées sont proposées", () => {
    const source = { nom: "Relief", edition: null, publieeLe: "2026-01-01", version: "v1", empreinte: e, periode: null, licence: "libre", attribution: "essai" };
    const a: ResultatAnalyse = { forme: FORME_ANALYSE, analyse: "pentes", mention: null, methode: { id: "m", version: "1" }, portee: { genre: "zone", id: "z", revision: 1 },
      rubriques: [rubrique("pente-moyenne", 5, "°", [source], ""), rubrique("pente-maximale", null, "°", [source], "absente"), rubrique("reference", "texte", null, [source], ""), rubrique("pas", 3, "m", [], ""),
        { ...rubrique("voies-categorie", 12, "km", [source], ""), objet: "highway=primary" }] };
    expect(valeursDuCatalogue([a, { ...a, analyse: "opportunités" }], 1)).toEqual([lue]);
  });
  it("une rubrique tirée de plusieurs sources n'est pas proposée, et elle est nommée", () => {
    const s = (version: string) => ({ nom: version, edition: null, publieeLe: "2026-01-01", version, empreinte: e, periode: null, licence: "libre", attribution: "essai" });
    const a: ResultatAnalyse = { forme: FORME_ANALYSE, analyse: "population", mention: null, methode: { id: "m", version: "1" }, portee: { genre: "zone", id: "z", revision: 1 },
      rubriques: [rubrique("population", 12, null, [s("v1"), s("v2")], ""), rubrique("densite", 3, "hab./km²", [s("v1")], ""), { ...rubrique("population", 5, null, [s("v1"), s("v2")], ""), lieu: "Commune" }] };
    expect(valeursDuCatalogue([a], 1).map((x) => x.rubrique)).toEqual(["densite"]);
    expect(rubriquesPlusieursSources([a, { ...a, analyse: "opportunités" }])).toEqual([{ analyse: "population", rubrique: "population" }]);
  });
});

describe("contraintes éliminatoires", () => {
  const k = (valeur: number | null, seuil: number | null, sens: "minimum" | "maximum" = "maximum") => ({ id: "k", nom: "k", valeur: saisie(valeur), sens, seuil });
  const de = (...contraintes: ReturnType<typeof k>[]) => avec([critere("a", 100, saisie(100))], { contraintes: contraintes.map((x, i) => ({ ...x, id: "k" + i })) });
  it("non respectée, elle l’emporte sur un total complet ; absente, elle reste à vérifier", () => {
    expect(de(k(11, 10)).verdict).toBe("écartée");
    expect(de(k(11, 10), k(null, 4)).verdict).toBe("écartée");
    expect(de(k(null, 4)).verdict).toBe("à vérifier");
    expect(de(k(4, null)).contraintes[0]).toMatchObject({ etat: "non évaluée", motif: M.seuil });
    expect(de(k(10, 10), k(10, 10, "minimum")).verdict).toBeNull();
    expect(de(k(9, 10, "minimum")).verdict).toBe("écartée");
  });
});

describe("stabilité", () => {
  const trois = [critere("a", 50, saisie(100)), critere("b", 30, saisie(0)), critere("c", 20, saisie(null))];
  it("ne déplace que les poids des critères évalués", () => {
    expect(avec(trois, { deplacement: 10 }).stabilite).toEqual({ etat: "évalué", motif: null, bas: 40, haut: 60, sensible: "a" });
  });
  it("sans déplacement donné ou sans poids à déplacer : non évaluée", () => {
    expect(avec(trois).stabilite).toEqual({ etat: "non évalué", motif: M.deplacement });
    expect(avec([critere("a", 100, saisie(1))], { deplacement: 10 }).stabilite).toEqual({ etat: "non évalué", motif: M.stabilite });
  });
});

it("opportunité calculée : seuil atteint, non atteint ou non évalué", () => {
  const r = avec([critere("a", 40, saisie(70), { seuilOpportunite: 70 }), critere("b", 30, saisie(69), { seuilOpportunite: 70 }),
    critere("c", 20, saisie(null), { seuilOpportunite: 0 }), critere("d", 10, saisie(100))]);
  expect(r.opportunites.map((o) => [o.critere.id, o.atteinte])).toEqual([["a", true], ["b", false], ["c", null]]);
});

describe("demande", () => {
  const h = { variationMenages: 400, aRemplacer: 50, disponibles: 200, partSegment: 30, partSolvable: 40, partCaptee: 10 };
  const de = (a: object, b: object = {}, origine = "étude d’essai") => {
    const s = vide(), sc = s.demande.scenarios;
    return avec([], { demande: { ...s.demande, origine, scenarios: { a: { ...sc.a, ...a }, b: { ...sc.b, ...b }, c: sc.c } } }).demande;
  };
  it("sépare le besoin, la demande solvable et la demande captée", () => {
    const { a } = de(h).scenarios;
    expect([a.besoin, a.solvable, a.captee]).toMatchObject([{ valeur: 250 }, { valeur: 30 }, { valeur: 3 }]);
  });
  it("sans part solvable, seul le besoin est donné", () => {
    const { a } = de({ ...h, partSolvable: null }).scenarios;
    expect(a.besoin.etat).toBe("évalué");
    expect(a.solvable).toEqual({ etat: "non évalué", motif: M.etape });
    expect(a.captee.etat).toBe("non évalué");
  });
  it("logements disponibles en excédent : besoin nul, excédent dit", () => {
    expect(de({ ...h, disponibles: 500 }).scenarios.a.besoin).toMatchObject({ valeur: 0, excedent: 50 });
  });
  it("aucune hypothèse sans origine ; un écart demande deux scénarios évalués", () => {
    expect(de(h, h, "").scenarios.a.besoin.motif).toBe(M.hypotheses);
    expect(de(h).ecartBesoin).toBeNull();
    expect(de(h, { ...h, variationMenages: 600 }).ecartBesoin).toEqual({ minimum: 250, maximum: 450, scenarios: 2 });
  });
});

it("refuse une forme inconnue, une part hors bornes et deux identifiants égaux", () => {
  const s = vide(), c = critere("a", 50, saisie(1));
  expect(lireSynthese({ ...s, note: 1 })).toBeNull();
  expect(lireSynthese({ ...s, criteres: [{ ...c, poids: 101 }] })).toBeNull();
  expect(lireSynthese({ ...s, criteres: [c, c] })).toBeNull();
  expect(lireSynthese({ ...s, criteres: [{ ...c, valeur: { mode: "catalogue", analyse: "pentes", rubrique: "x", lecture: null, valeur: 5 } }] })).toBeNull();
});
