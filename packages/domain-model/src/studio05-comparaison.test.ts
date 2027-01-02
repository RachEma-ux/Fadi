import { describe, expect, it } from "vitest";
import {
  ComparaisonEvalueeSchema,
  evaluerComparaison,
  idClause,
  IntentionComparaisonSchema,
  PreuvesComparaisonSchema,
  type IntentionComparaison,
  type PreuvesComparaison,
} from "./studio05-comparaison.js";

const ref = (id: string, revision = "r1") => ({ id, revision });
const reperes = { bas: 0, haut: 100, unite: "m", sens: "maximiser" } as const;

const variantes = ["a", "b"].map(id => ({
  scenario: ref(`scenario-${id}`),
  definition: ref(`definition-scenario-${id}`),
}));
const criteres = ["premier", "second"].map(id => ({
  id,
  definition: ref(`definition-${id}`),
  repere: reperes,
}));
const contrainteDocumentaire = {
  id: "condition-synthetique",
  definition: ref("definition-condition"),
  controle: { type: "documentaire" },
} as const;

function profil(id: string, premier: number, second: number) {
  return { id, poids: [{ critereId: "premier", points: premier }, { critereId: "second", points: second }] };
}

type IntentionAncienne = Extract<IntentionComparaison, { format: "studio.comparison-intent/1" }>;

function intention(changements: Partial<IntentionAncienne> = {}): IntentionAncienne {
  return {
    format: "studio.comparison-intent/1",
    variantes,
    criteres,
    contraintes: [],
    profils: [profil("p1", 80, 20), profil("p2", 20, 80)],
    ...changements,
  };
}

type VarianteQualifiee = Extract<PreuvesComparaison[number], { etat: "qualifiee" }>;
type CritereQualifie = Extract<VarianteQualifiee["criteres"][number], { etat: "qualifiee" }>;

function mesure(id: string, critere: typeof criteres[number], valeur: number): CritereQualifie {
  const sources = [ref("source-synthetique"), ref("source-annexe-synthetique")];
  return {
    critereId: critere.id,
    definition: critere.definition,
    etat: "qualifiee",
    valeur,
    unite: "m",
    preuve: {
      resultat: ref(`resultat-${id}-${critere.id}`),
      sources,
      qualite: ref("qualification-synthetique"),
      droits: [ref("autorisation-synthetique")],
    },
    base: {
      perimetre: ref("perimetre-evaluation-commun"),
      repere: ref("repere-commun"),
      periode: ref("periode-commune"),
      methode: ref("methode-commune"),
      parametres: { option: true, seuil: 2 },
      resolution: { pas: 1, unite: "m" },
      couverture: { emprise: ref("emprise-commune"), proportion: 1 },
      sources,
      nature: "observed",
    },
  };
}

function preuves(
  valeursA: readonly [number, number] = [80, 20],
  valeursB: readonly [number, number] = [20, 80],
): [VarianteQualifiee, VarianteQualifiee] {
  const preuveVariante = (indice: 0 | 1, valeurs: readonly [number, number]): VarianteQualifiee => ({
    ...variantes[indice]!,
    etat: "qualifiee",
    titre: `Variante synthétique ${indice + 1}`,
    criteres: criteres.map((critere, index) =>
      mesure(variantes[indice]!.scenario.id, critere, valeurs[index]!)),
    contraintes: [],
  });
  return [preuveVariante(0, valeursA), preuveVariante(1, valeursB)];
}

function changerMesure(
  donnees: [VarianteQualifiee, VarianteQualifiee],
  variante: 0 | 1,
  changement: (critere: CritereQualifie) => VarianteQualifiee["criteres"][number],
): PreuvesComparaison {
  return donnees.map((donnee, index) => index === variante
    ? { ...donnee, criteres: donnee.criteres.map(critere =>
      critere.critereId === "premier" && critere.etat === "qualifiee" ? changement(critere) : critere) }
    : donnee);
}

it("admet seulement les entrées déclaratives, avec des poids absents distincts de zéro", () => {
  const declare = intention({ profils: [{ id: "p1", poids: [{ critereId: "premier", points: 0 }] }] });
  expect(IntentionComparaisonSchema.parse(declare)).toEqual(declare);
  expect(IntentionComparaisonSchema.safeParse({ ...declare, preuves: preuves() }).success).toBe(false);
  expect(IntentionComparaisonSchema.safeParse({
    ...declare,
    variantes: [{ ...variantes[0], titre: "Titre transmis" }, variantes[1]],
  }).success).toBe(false);
  for (const points of [-1, 0.5, 101, Infinity, NaN]) {
    expect(IntentionComparaisonSchema.safeParse({ ...declare, profils: [profil("p1", points, 0)] }).success).toBe(false);
  }
});

it.each([
  { bas: 10, haut: 10 },
  { bas: 10, haut: 0 },
  { bas: 0, haut: Infinity },
  { bas: -Infinity, haut: 0 },
  { bas: NaN, haut: 0 },
])("rejette les repères non ordonnés ou non finis $bas à $haut", bornes => {
  const invalide = intention({ criteres: [{ ...criteres[0]!, repere: { ...reperes, ...bornes } }] });
  expect(IntentionComparaisonSchema.safeParse(invalide).success).toBe(false);
});

const score = (resultat: ReturnType<typeof evaluerComparaison>, profilId: string, indice: 0 | 1) =>
  resultat.profils.find(profil => profil.id === profilId)?.scores.find(
    ligne => ligne.scenario.id === variantes[indice]!.scenario.id,
  );

it("distingue poids absent, zéro explicite, total nul et total libre au-dessus de 100", () => {
  const donnees = changerMesure(preuves(), 0, critere => ({
    critereId: critere.critereId, definition: critere.definition,
    etat: "non_evaluee", motif: "preuve_absente",
  }));
  const incomplet = evaluerComparaison(intention({
    profils: [{ id: "p1", poids: [{ critereId: "second", points: 100 }] }],
  }), donnees);
  expect(incomplet.profils[0]).toMatchObject({ etat: "non_evaluee", motif: "poids_absent", total: 100 });
  const vide = evaluerComparaison(intention({ profils: [{ id: "p1", poids: [] }] }), donnees);
  expect(vide.profils[0]).toMatchObject({ etat: "non_evaluee", motif: "poids_absent", total: null });

  const explicite = evaluerComparaison(intention({ profils: [profil("p1", 0, 100)] }), donnees);
  expect(explicite.profils[0]).toMatchObject({ etat: "evaluee", total: 100 });
  expect(score(explicite, "p1", 0)).toMatchObject({ etat: "evaluee", score: 0.2 });

  const nul = evaluerComparaison(intention({ profils: [profil("p1", 0, 0)] }), preuves());
  expect(nul.profils[0]).toMatchObject({ etat: "non_evaluee", motif: "total_nul", total: 0, classement: [] });

  const libre = evaluerComparaison(intention({ profils: [profil("p1", 60, 60)] }), preuves());
  expect(libre.profils[0]).toMatchObject({ etat: "evaluee", total: 120 });
  expect(score(libre, "p1", 0)).toMatchObject({ etat: "evaluee", score: 0.5 });
});

it("garde un zéro mesuré et distingue l’absence de critère déclaré", () => {
  const evaluation = evaluerComparaison(intention({ profils: [profil("p1", 100, 0)] }), preuves([0, 20]));
  expect(evaluation.variantes[0]?.criteres.find(critere => critere.critereId === "premier")).toMatchObject({
    etat: "evaluee", normalisee: 0,
  });
  expect(score(evaluation, "p1", 0)).toMatchObject({ etat: "evaluee", score: 0 });
  const vide = evaluerComparaison(intention({ criteres: [], profils: [{ id: "p1", poids: [] }] }), []);
  expect(vide.profils[0]).toMatchObject({ etat: "non_evaluee", motif: "aucun_critere_declare", classement: [] });
});

const basesIncomparables: Array<[string, (base: CritereQualifie["base"]) => CritereQualifie["base"]]> = [
  ["périmètre révisé", base => ({ ...base, perimetre: ref(base.perimetre.id, "r2") })],
  ["repère", base => ({ ...base, repere: ref("repere-different") })],
  ["période", base => ({ ...base, periode: ref("periode-differente") })],
  ["révision de méthode", base => ({ ...base, methode: ref(base.methode.id, "r2") })],
  ["paramètres", base => ({ ...base, parametres: { ...base.parametres, seuil: 3 } })],
  ["résolution", base => ({ ...base, resolution: { pas: 2, unite: "m" } })],
  ["couverture", base => ({ ...base, couverture: { ...base.couverture, proportion: 0.5 } })],
  ["emprise couverte", base => ({ ...base, couverture: { ...base.couverture, emprise: ref("emprise-distincte") } })],
  ["source révisée", base => ({ ...base, sources: [ref(base.sources[0]!.id, "r2"), base.sources[1]!] })],
];

it.each(basesIncomparables)("identifie une base incomparable pour %s", (_nom, changerBase) => {
  const donnees = changerMesure(preuves(), 1, critere => {
    const base = changerBase(critere.base);
    return { ...critere, base, preuve: { ...critere.preuve, sources: base.sources } };
  });
  const resultat = evaluerComparaison(intention(), donnees);
  expect(resultat.variantes.flatMap(variante => variante.criteres)).toContainEqual(
    expect.objectContaining({ critereId: "premier", etat: "non_evaluee", motif: "base_incomparable" }),
  );
  expect(resultat.profils[0]).toMatchObject({ etat: "non_evaluee", classement: [] });
});

function troisiemeVariante(): VarianteQualifiee {
  const scenario = ref("scenario-c");
  return {
    scenario, definition: ref("definition-scenario-c"), etat: "qualifiee", titre: "Variante synthétique 3",
    criteres: criteres.map(critere => mesure(scenario.id, critere, 100)),
    contraintes: [],
  };
}

function changerPerimetre(variante: VarianteQualifiee, id: string): VarianteQualifiee {
  return {
    ...variante,
    criteres: variante.criteres.map(critere => critere.etat === "qualifiee" && critere.critereId === id
      ? { ...critere, base: { ...critere.base, perimetre: ref(`perimetre-alternatif-${id}`) } }
      : critere),
  };
}

it("classe les variantes qui partagent la base, même si une troisième variante qualifiée s’en écarte", () => {
  const [a, b] = preuves();
  const c = changerPerimetre(troisiemeVariante(), "premier");
  const choix = { scenario: c.scenario, definition: c.definition };
  const resultat = evaluerComparaison(intention({ variantes: [...variantes, choix] }), [a, b, c]);
  expect(resultat.profils[0]).toMatchObject({
    etat: "evaluee",
    classement: [{ rang: 1, scenarios: [a.scenario] }, { rang: 2, scenarios: [b.scenario] }],
  });
  expect(resultat.profils[0]?.scores.find(ligne => ligne.scenario.id === c.scenario.id))
    .toMatchObject({ etat: "non_evaluee", motif: "critere_non_evalue" });
  expect(resultat.variantes.find(variante => variante.scenario.id === c.scenario.id)).toMatchObject({
    etat: "admissible",
    criteres: expect.arrayContaining([expect.objectContaining({
      critereId: "premier", etat: "non_evaluee", motif: "base_incomparable", valeur: 100, unite: "m",
      preuve: { ...mesure(c.scenario.id, criteres[0]!, 100).preuve },
    })]),
  });
});

it("ne fabrique pas de classement multicritère si les paires comparables diffèrent", () => {
  const [a, b] = preuves();
  const c = changerPerimetre(troisiemeVariante(), "premier");
  const choix = { scenario: c.scenario, definition: c.definition };
  const definition = intention({ variantes: [...variantes, choix], profils: [profil("ensemble", 50, 50)] });
  const donnees = [a, changerPerimetre(b, "second"), c];
  const multicritere = evaluerComparaison(definition, donnees);
  expect(multicritere.profils[0]).toMatchObject({
    etat: "non_evaluee", motif: "variantes_insuffisantes", classement: [],
  });

  const parCritere = evaluerComparaison({
    ...definition,
    profils: [profil("premier-seul", 100, 0), profil("second-seul", 0, 100)],
  }, donnees);
  expect(parCritere.profils.map(profil => profil.classement.flatMap(groupe => groupe.scenarios))).toEqual([
    [a.scenario, b.scenario], [c.scenario, a.scenario],
  ]);
  expect(parCritere.sensibilite).toMatchObject({ etat: "non_evaluee", motif: "variantes_insuffisantes" });
});

it("ne substitue pas une mesure qui appartient à une autre révision de définition", () => {
  const donnees = changerMesure(preuves(), 0, critere => ({
    ...critere, definition: ref(critere.definition.id, "r2"),
  }));
  const resultat = evaluerComparaison(intention(), donnees);
  expect(resultat.variantes.find(variante => variante.scenario.id === variantes[0]!.scenario.id)?.criteres)
    .toContainEqual(expect.objectContaining({ critereId: "premier", etat: "non_evaluee", motif: "revision_incompatible" }));
});

it("ne réutilise pas un résultat d’une révision de scénario différente", () => {
  const [a, b] = preuves();
  const resultat = evaluerComparaison(intention(), [{ ...a, scenario: ref(a.scenario.id, "r2") }, b]);
  expect(resultat.variantes.find(variante => variante.scenario.id === a.scenario.id)).toMatchObject({
    scenario: a.scenario,
    etat: "non_evaluee",
    motif: "definition_introuvable",
  });
});

it.each([
  ["valeur inférieure au repère bas", { valeur: -1 }, "hors_domaine"],
  ["valeur supérieure au repère haut", { valeur: 101 }, "hors_domaine"],
] as const)("motive une normalisation indisponible pour %s", (_nom, modification, motif) => {
  const donnees = changerMesure(preuves(), 0, critere => ({ ...critere, ...modification }));
  const resultat = evaluerComparaison(intention(), donnees);
  expect(resultat.variantes.find(variante => variante.scenario.id === variantes[0]!.scenario.id)?.criteres)
    .toContainEqual(expect.objectContaining({ critereId: "premier", etat: "non_evaluee", motif }));
});

it("distingue unités différentes entre variantes et unité commune incompatible avec les repères", () => {
  const definition = intention();
  const [a, b] = preuves();
  const enCentimetres = (variante: VarianteQualifiee): VarianteQualifiee => ({
    ...variante,
    criteres: variante.criteres.map(critere => critere.etat === "qualifiee" && critere.critereId === "premier"
      ? { ...critere, unite: "cm" } : critere),
  });
  const bases = evaluerComparaison(definition, [enCentimetres(a), b]);
  const normalisation = evaluerComparaison(definition, [enCentimetres(a), enCentimetres(b)]);
  for (const [resultat, motif] of [[bases, "base_incomparable"], [normalisation, "unite_incompatible"]] as const) {
    for (const variante of resultat.variantes) {
      expect(variante.criteres.find(critere => critere.critereId === "premier")).toMatchObject({
        etat: "non_evaluee", motif,
      });
    }
  }
});

it("applique les repères déclarés et le sens décroissant, sans valeur de repli", () => {
  const [premier, second] = criteres;
  const definition = intention({
    criteres: [{ ...premier!, repere: { bas: 20, haut: 80, unite: "m", sens: "minimiser" } }, second!],
    profils: [profil("p1", 100, 0)],
  });
  const resultat = evaluerComparaison(definition, preuves());
  expect(score(resultat, "p1", 0)).toMatchObject({ etat: "evaluee", score: 0 });
  expect(score(resultat, "p1", 1)).toMatchObject({ etat: "evaluee", score: 1 });

  const sansRepere = evaluerComparaison({
    ...definition,
    criteres: [{ id: premier!.id, definition: premier!.definition }, second!],
  }, preuves());
  expect(sansRepere.variantes[0]?.criteres.find(critere => critere.critereId === "premier"))
    .toMatchObject({ etat: "non_evaluee", motif: "repere_absent" });
});

it("normalise le centre de deux repères finis même si leur différence dépasse la plage des nombres", () => {
  const definition = intention({
    criteres: [
      { ...criteres[0]!, repere: { ...reperes, bas: -Number.MAX_VALUE, haut: Number.MAX_VALUE } },
      criteres[1]!,
    ],
    profils: [profil("p1", 100, 0)],
  });
  const resultat = evaluerComparaison(definition, preuves([0, 20], [Number.MAX_VALUE, 80]));
  expect(score(resultat, "p1", 0)).toMatchObject({ etat: "evaluee", score: 0.5 });
  expect(score(resultat, "p1", 1)).toMatchObject({ etat: "evaluee", score: 1 });
});

it.each(["source_non_integree", "droit_indisponible", "resultat_introuvable"] as const)(
  "conserve le motif autorisé %s sans produire ni valeur ni preuve affichable",
  motif => {
    const donnees = changerMesure(preuves(), 0, critere => ({
      critereId: critere.critereId, definition: critere.definition, etat: "non_evaluee", motif,
    }));
    const resultat = evaluerComparaison(intention(), donnees);
    const premiere = resultat.variantes.find(variante => variante.scenario.id === variantes[0]!.scenario.id);
    const critere = premiere?.criteres.find(critere => critere.critereId === "premier");
    expect(critere).toMatchObject({ etat: "non_evaluee", motif });
    expect(critere).not.toHaveProperty("normalisee");
    expect(critere).not.toHaveProperty("preuve");
  },
);

const pieceContrainte = {
  resultat: ref("resultat-condition"),
  sources: [ref("source-condition")],
  qualite: ref("qualification-condition"),
  droits: [ref("autorisation-condition")],
};
const portee = ref("perimetre-evaluation-commun");
const decisionSatisfaite = {
  contrainteId: contrainteDocumentaire.id,
  definition: contrainteDocumentaire.definition,
  etat: "satisfaite",
  preuve: pieceContrainte,
  portee,
} as const;

it("suspend une variante dont la contrainte requise n’a pas été évaluée", () => {
  const definition = intention({ contraintes: [contrainteDocumentaire] });
  const [a, b] = preuves();
  const resultat = evaluerComparaison(definition, [a, { ...b, contraintes: [{ ...decisionSatisfaite }] }]);
  expect(resultat.variantes.find(variante => variante.scenario.id === a.scenario.id))
    .toMatchObject({ etat: "non_evaluee", motif: "contrainte_non_evaluee" });
  expect(score(resultat, "p1", 0)).not.toHaveProperty("score");
  expect(resultat.variantes.find(variante => variante.scenario.id === b.scenario.id)).toMatchObject({ etat: "admissible" });
});

it("exclut une variante malgré son score théorique maximal et des poids nuls pour le second critère", () => {
  const [a, b] = preuves([100, 100], [20, 20]);
  const definition = intention({ contraintes: [contrainteDocumentaire], profils: [profil("p1", 100, 0)] });
  const resultat = evaluerComparaison(definition, [
    { ...a, contraintes: [{ ...decisionSatisfaite, etat: "echouee" }] },
    { ...b, contraintes: [{ ...decisionSatisfaite }] },
  ]);
  expect(resultat.variantes.find(variante => variante.scenario.id === a.scenario.id))
    .toMatchObject({ etat: "ecartee", motif: "contrainte_echouee" });
  expect(score(resultat, "p1", 0)).not.toHaveProperty("score");
  expect(resultat.profils[0]?.classement.flatMap(groupe => groupe.scenarios)).not.toContainEqual(a.scenario);
});

it("distingue le sans objet motivé par une preuve de l’inapplicabilité non établie", () => {
  const [a, b] = preuves();
  const definition = intention({ contraintes: [contrainteDocumentaire] });
  const sansObjet = { ...decisionSatisfaite, etat: "sans_objet" } as const;
  const sansJustificatif = {
    contrainteId: sansObjet.contrainteId, definition: sansObjet.definition, etat: sansObjet.etat, portee,
  };
  expect(PreuvesComparaisonSchema.safeParse([{ ...a, contraintes: [sansJustificatif] }]).success).toBe(false);
  const resultat = evaluerComparaison(definition, [
    { ...a, contraintes: [sansObjet] },
    { ...b, contraintes: [{
      contrainteId: contrainteDocumentaire.id,
      definition: contrainteDocumentaire.definition,
      etat: "non_evaluee",
      motif: "preuve_inapplicabilite_absente",
    }] },
  ]);
  expect(resultat.variantes.find(variante => variante.scenario.id === a.scenario.id)).toMatchObject({ etat: "admissible" });
  expect(resultat.variantes.find(variante => variante.scenario.id === b.scenario.id)).toMatchObject({
    etat: "non_evaluee",
    motif: "contrainte_non_evaluee",
    contraintes: [expect.objectContaining({ motif: "preuve_inapplicabilite_absente" })],
  });
});

it("évalue une contrainte dure numérique dans son unité, y compris au seuil déclaré", () => {
  const [a, b] = preuves();
  const contrainte = { ...contrainteDocumentaire, controle: { type: "seuil", comparateur: ">=", unite: "m", seuil: 10 } } as const;
  const definition = intention({ contraintes: [contrainte] });
  const resultat = evaluerComparaison(definition, [
    { ...a, contraintes: [{ ...decisionSatisfaite, etat: "mesuree", valeur: 10, unite: "m" }] },
    { ...b, contraintes: [{ ...decisionSatisfaite, etat: "mesuree", valeur: 9, unite: "m" }] },
  ]);
  expect(resultat.variantes.find(variante => variante.scenario.id === a.scenario.id)).toMatchObject({ etat: "admissible" });
  expect(resultat.variantes.find(variante => variante.scenario.id === b.scenario.id))
    .toMatchObject({ etat: "ecartee", motif: "contrainte_echouee" });
});

it("ne tranche pas une contrainte dont le seuil reste dans la précision de la mesure", () => {
  const [a, b] = preuves();
  const lire = (comparateur: "<=" | ">=", valeur: number, precision?: number, seuil = 30, exacte?: number) => {
    const contrainte = { ...contrainteDocumentaire, controle: { type: "seuil", comparateur, unite: "%", seuil } } as const;
    const mesure = { ...decisionSatisfaite, etat: "mesuree", valeur, unite: "%", ...(precision === undefined ? {} : { precision }), ...(exacte === undefined ? {} : { exacte }) } as const;
    const { variantes: lues } = evaluerComparaison(intention({ contraintes: [contrainte] }), [{ ...a, contraintes: [mesure] }, b]);
    const lue = lues.find(({ scenario }) => scenario.id === a.scenario.id)!;
    const [controle] = lue.contraintes;
    return [lue.etat, controle!.etat, "motif" in controle! ? controle.motif : null, "valeur" in controle! ? controle.valeur : null];
  };
  const respectee = (valeur: number) => ["admissible", "satisfaite", null, valeur];
  const refusee = (valeur: number) => ["ecartee", "echouee", null, valeur];
  const indistincte = (valeur: number) => ["non_evaluee", "non_evaluee", "seuil_indistinct", valeur];
  // La frontière est exacte : 30,02 et 29,98 sont à 0,02 du seuil, ce que l'addition flottante ne garantit pas.
  expect(lire("<=", 29.97, 0.02)).toEqual(respectee(29.97));
  expect(lire("<=", 29.98, 0.02)).toEqual(indistincte(29.98));
  expect(lire("<=", 30.02, 0.02)).toEqual(indistincte(30.02));
  expect(lire("<=", 30.0201, 0.02)).toEqual(refusee(30.0201));
  expect(lire(">=", 30.0201, 0.02)).toEqual(respectee(30.0201));
  expect(lire(">=", 29.97, 0.02)).toEqual(refusee(29.97));
  // Un seuil nul ne se prouve pas avec une mesure arrondie ; une valeur exacte tranche.
  expect(lire("<=", 0, 0.02, 0)).toEqual(indistincte(0));
  expect(lire("<=", 0, 0, 0)).toEqual(respectee(0));
  expect(lire("<=", 0, undefined, 0)).toEqual(respectee(0));
  // Une valeur établie par la géométrie tranche aussi, malgré la précision de la mesure.
  expect(lire("<=", 0, 0.02, 0, 0)).toEqual(respectee(0));
  expect(lire(">=", 99.99, 0.02, 100, 100)).toEqual(respectee(99.99));
  expect(lire(">=", 0, 0.02, 0.01, 0)).toEqual(refusee(0));
});

it("regroupe les ex æquo au même rang, sans départage par l’ordre d’affichage", () => {
  const resultat = evaluerComparaison(intention({ profils: [profil("uniforme", 50, 50)] }), preuves());
  expect(resultat.profils[0]?.classement).toHaveLength(1);
  expect(resultat.profils[0]?.classement[0]).toMatchObject({
    rang: 1,
    scenarios: expect.arrayContaining(variantes.map(variante => variante.scenario)),
  });
  expect(score(resultat, "uniforme", 0)).toMatchObject({ etat: "evaluee", score: 0.5 });
  expect(score(resultat, "uniforme", 1)).toMatchObject({ etat: "evaluee", score: 0.5 });
});

it("conserve un ex æquo de décimales qui divergerait à l’addition en virgule flottante", () => {
  const definition = intention({
    criteres: criteres.map(critere => ({ ...critere, repere: { ...reperes, haut: 1 } })),
    profils: [profil("uniforme", 50, 50)],
  });
  const resultat = evaluerComparaison(definition, preuves([0.1, 0.2], [0.3, 0]));
  expect(resultat.profils[0]?.classement).toMatchObject([{
    rang: 1, scenarios: expect.arrayContaining(variantes.map(variante => variante.scenario)),
  }]);
  expect(score(resultat, "uniforme", 0)).toMatchObject({ etat: "evaluee", score: 0.15 });
  expect(score(resultat, "uniforme", 1)).toMatchObject({ etat: "evaluee", score: 0.15 });
});

it("explique la bascule de classement entre deux profils appliqués aux mêmes preuves", () => {
  const resultat = evaluerComparaison(intention(), preuves());
  expect(score(resultat, "p1", 0)).toMatchObject({ etat: "evaluee", score: expect.closeTo(0.68, 12) });
  expect(score(resultat, "p2", 0)).toMatchObject({ etat: "evaluee", score: expect.closeTo(0.32, 12) });
  expect(resultat.profils.map(profil => profil.classement[0]?.scenarios)).toEqual([
    [variantes[0]!.scenario],
    [variantes[1]!.scenario],
  ]);
  expect(resultat.sensibilite).toMatchObject({
    etat: "evaluee",
    profils: ["p1", "p2"],
    paires: [{
      scenarios: variantes.map(variante => variante.scenario),
      ordreInitial: 1,
      ordreVarie: -1,
      changement: "bascule",
      contributions: expect.arrayContaining([
        { critereId: "premier", ecartInitial: expect.closeTo(0.48, 12), ecartVarie: expect.closeTo(0.12, 12) },
        { critereId: "second", ecartInitial: expect.closeTo(-0.12, 12), ecartVarie: expect.closeTo(-0.48, 12) },
      ]),
    }],
  });
});

it("conserve scores, rangs et sensibilité quand l’affichage ou l’ordre des preuves change", () => {
  const definition = intention();
  const donnees = preuves();
  const initial = evaluerComparaison(definition, donnees);
  const permute = evaluerComparaison({
    ...definition,
    variantes: [...definition.variantes].reverse(),
    criteres: [...definition.criteres].reverse(),
    profils: definition.profils.map(profil => ({ ...profil, poids: [...profil.poids].reverse() })),
  }, [...donnees].reverse().map(variante => ({
    ...variante,
    criteres: [...variante.criteres].reverse().map(critere => critere.etat === "qualifiee" ? {
      ...critere,
      base: {
        ...critere.base, parametres: { seuil: 2, option: true }, sources: [...critere.base.sources].reverse(),
      },
      preuve: { ...critere.preuve, sources: [...critere.preuve.sources].reverse() },
    } : critere),
  })));
  expect(permute.profils.map(profil => ({ id: profil.id, classement: profil.classement })))
    .toEqual(initial.profils.map(profil => ({ id: profil.id, classement: profil.classement })));
  for (const id of ["p1", "p2"]) {
    for (const variante of [0, 1] as const) {
      const avant = score(initial, id, variante);
      const apres = score(permute, id, variante);
      if (avant?.etat !== "evaluee" || apres?.etat !== "evaluee") {
        throw new Error(`La variante ${variante + 1} doit avoir un score dans le profil ${id}`);
      }
      expect(apres.score).toBe(avant.score);
    }
  }
  expect(permute.sensibilite).toEqual(initial.sensibilite);
});

describe("format /2 des critères", () => {
  const nomme = (criteres: unknown[], profils: unknown[] = []) => ({
    format: "studio.comparison-intent/2", variantes, criteres, contraintes: [], profils,
  });

  it("garde le format /1 fermé : ni intitulé, ni définition absente", () => {
    const ancienne = intention();
    expect(JSON.stringify(IntentionComparaisonSchema.parse(ancienne).criteres)).toBe(JSON.stringify(ancienne.criteres));
    const [premier, ...suite] = ancienne.criteres;
    const { definition: _definition, ...sansDefinition } = premier!;
    for (const criteres of [[{ ...premier, intitule: "Nom" }, ...suite], [sansDefinition, ...suite]]) {
      expect(IntentionComparaisonSchema.safeParse({ ...ancienne, criteres }).success).toBe(false);
    }
  });

  it("exige en /2 un intitulé quand aucune définition n'existe", () => {
    expect(IntentionComparaisonSchema.safeParse(nomme([{ id: "c1", intitule: "Nom de recette" }])).success).toBe(true);
    expect(IntentionComparaisonSchema.safeParse(nomme([{ id: "c1", definition: ref("definition") }])).success).toBe(true);
    for (const critere of [{ id: "c1" }, { id: "c1", intitule: "  " }, { id: "c1", intitule: "x".repeat(151) }]) {
      expect(IntentionComparaisonSchema.safeParse(nomme([critere])).success).toBe(false);
    }
  });

  it("n'évalue jamais un critère saisi sans définition, même devant des variantes qualifiées", () => {
    const poids = criteres.map(({ id }) => ({ critereId: id, points: 50 }));
    const declaree = IntentionComparaisonSchema.parse(nomme(
      [{ ...criteres[0]!, intitule: "Relié" }, { id: "second", intitule: "Saisi", repere: reperes }],
      [{ id: "p1", poids }],
    ));
    const lue = evaluerComparaison(declaree, preuves());
    expect(lue.variantes).toHaveLength(2);
    for (const variante of lue.variantes) {
      expect(variante.criteres[0]).toMatchObject({ critereId: "premier", etat: "evaluee" });
      expect(variante.criteres[1]).toEqual({ critereId: "second", etat: "non_evaluee", motif: "critere_non_relie" });
    }
    expect(lue.profils[0]).toMatchObject({ etat: "non_evaluee", classement: [], total: 100 });
    expect(ComparaisonEvalueeSchema.parse(lue)).toEqual(lue);
  });

  it("donne le même résultat en /2 qu'en /1 pour des critères repris avec leur définition", () => {
    const ancienne = intention();
    expect(evaluerComparaison({ ...ancienne, format: "studio.comparison-intent/2" }, preuves()))
      .toEqual(evaluerComparaison(ancienne, preuves()));
  });
});

describe("précision des mesures", () => {
  const seul = criteres.slice(0, 1);
  const rangs = (valeurs: readonly (readonly [valeur: number, precision?: number])[]) => {
    const ids = ["a", "b", "c"].slice(0, valeurs.length);
    const choix = ids.map(id => ({ scenario: ref(`scenario-${id}`), definition: ref(`definition-scenario-${id}`) }));
    const preuves = PreuvesComparaisonSchema.parse(ids.map((id, i) => {
      const [valeur, precision] = valeurs[i]!;
      return {
        ...choix[i]!, titre: id, etat: "qualifiee", contraintes: [],
        criteres: [{ ...mesure(id, criteres[0]!, valeur), ...(precision === undefined ? {} : { precision }) }],
      };
    }));
    const lu = evaluerComparaison(IntentionComparaisonSchema.parse(intention({
      variantes: choix, criteres: seul, profils: [{ id: "p", poids: [{ critereId: "premier", points: 50 }] }],
    })), preuves);
    return lu.profils[0]!.classement.map(c => [c.rang, c.scenarios.map(s => s.id.slice(-1))]);
  };

  it("met à égalité un écart qui tient dans les deux précisions réunies, et départage juste au-dessus", () => {
    expect(rangs([[50, 0.03], [50.06, 0.03]])).toEqual([[1, ["b", "a"]]]);
    expect(rangs([[50, 0.03], [50.0601, 0.03]])).toEqual([[1, ["b"]], [2, ["a"]]]);
  });
  it("lit une valeur sans précision comme exacte", () => {
    expect(rangs([[50], [50.001]])).toEqual([[1, ["b"]], [2, ["a"]]]);
  });
  it("ne donne jamais le même rang à deux variantes nettement distinctes, même reliées par une troisième", () => {
    expect(rangs([[50, 0.03], [50.05, 0.03], [50.1, 0.03]])).toEqual([[1, ["c", "b"]], [2, ["a"]]]);
    // b est mesurée grossièrement : elle rejoint c au premier rang, a en reste séparée.
    expect(rangs([[50, 0.01], [49.95, 1], [50.1, 0.01]])).toEqual([[1, ["c", "b"]], [2, ["a"]]]);
  });
  it("tient cette règle sur tous les triplets d'une grille de valeurs et de précisions", () => {
    const mesures = [50, 50.03, 50.06, 50.12].flatMap(v => [0.01, 0.03, 0.08].map(p => [v, p] as const));
    let chaines = 0;
    for (const a of mesures) for (const b of mesures) for (const c of mesures) {
      const trois = [a, b, c];
      const lus = rangs(trois) as [number, string[]][];
      const rang = (i: number) => lus.find(([, ids]) => ids.includes("abc"[i]!))![0];
      let nets = 0;
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]] as const) {
        const ecart = Math.round(1e6 * (trois[i]![0] - trois[j]![0]));
        const nette = Math.abs(ecart) > Math.round(1e6 * (trois[i]![1] + trois[j]![1]));
        if (nette) { nets++; expect(ecart > 0 ? rang(i) < rang(j) : rang(j) < rang(i)).toBe(true); }
      }
      if (nets === 1) chaines++;
    }
    expect(chaines).toBeGreaterThan(100);
  });
});

describe("clause d'un règlement (/3)", () => {
  const cible = { couche: "reglement", code: "12" };
  const definition = ref(idClause(cible), "contenu-1");
  const avis = (lettre: string, extra: object = {}) => ({
    scenario: ref(`scenario-${lettre}`), definition, avis: "respectee", motif: "Motif de recette", ...extra,
  });
  const declaree = (listeAvis: readonly object[] = [], extra: object = {}) => ({
    ...intention(), format: "studio.comparison-intent/3",
    contraintes: [{ id: "k", definition, controle: { type: "clause", ...cible, version: "v3", date: "2026-12-25", avis: listeAvis, ...extra } }],
  });
  const valide = (valeur: unknown) => IntentionComparaisonSchema.safeParse(valeur).success;
  const preuve = { resultat: ref("resultat"), sources: [ref("v3")], qualite: ref("qualite"), droits: [ref("droits")] };
  const signe = (lettre: string, extra: object = {}) => ({ ...avis(lettre, extra), auteur: "personne", nom: null, le: "2026-12-25T19:00:00.000Z", version: "v3" });
  /** Variante a, puis b : état de la contrainte prouvé par le serveur. */
  const lire = (...etats: readonly object[]) => {
    const recues = PreuvesComparaisonSchema.parse(preuves().map((v, i) => ({
      ...v, contraintes: [{ contrainteId: "k", definition, ...etats[i] }],
    })));
    const lue = evaluerComparaison(IntentionComparaisonSchema.parse(declaree()), recues);
    expect(ComparaisonEvalueeSchema.parse(lue)).toEqual(lue);
    return lue.variantes.map(v => [v.etat, v.contraintes[0]!.etat, "motif" in v.contraintes[0]! ? v.contraintes[0].motif : null]);
  };
  const portee = ref("perimetre");

  it("n'existe qu'en /3, et exige un motif et un seul avis par variante", () => {
    expect(valide(declaree([avis("a")]))).toBe(true);
    expect(valide({ ...declaree(), format: "studio.comparison-intent/2" })).toBe(false);
    for (const motif of ["", "   ", undefined, "x".repeat(501)]) expect(valide(declaree([avis("a", { motif })]))).toBe(false);
    expect(valide(declaree([avis("a"), avis("a", { scenario: ref("scenario-a", "r2") })]))).toBe(false);
    expect(valide(declaree([], { code: "13" }))).toBe(false);
    expect(valide(declaree([], { date: "2026-02-30" }))).toBe(false);
  });

  it("garde lisible un avis donné pour une autre version de la clause ou de la variante", () => {
    expect(valide(declaree([avis("a", { definition: ref("clause-reglement/1:autre", "contenu-0") }), avis("b", { scenario: ref("scenario-b", "r0") })]))).toBe(true);
  });

  it("écarte la variante sur un avis contraire, la garde sur un avis favorable ou sans contact", () => {
    expect(lire({ etat: "satisfaite", preuve, portee, avis: signe("a") }, { etat: "echouee", preuve, portee, avis: signe("b", { avis: "non_respectee" }) }))
      .toEqual([["admissible", "satisfaite", null], ["ecartee", "echouee", null]]);
    expect(lire({ etat: "sans_objet", preuve, portee }, { etat: "non_evaluee", motif: "avis_a_revoir", avis: signe("b") }))
      .toEqual([["admissible", "sans_objet", null], ["non_evaluee", "non_evaluee", "avis_a_revoir"]]);
  });

  it("refuse un état sans avis, contraire à l'avis, ou tiré d'un avis sur une autre clause", () => {
    const refus = ["non_evaluee", "non_evaluee", "controle_incompatible"];
    expect(lire({ etat: "satisfaite", preuve, portee }, { etat: "echouee", preuve, portee, avis: signe("b") })).toEqual([refus, refus]);
    expect(lire({ etat: "satisfaite", preuve, portee, avis: signe("a", { definition: ref("autre") }) },
      { etat: "mesuree", preuve, portee, valeur: 0, unite: "%" })).toEqual([refus, refus]);
  });
});
