import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { lireContenuK5, type DecisionK5, type ReferenceK5 } from "./contrat-etudes-studio-k5.js";
import type { DroitsReferencesContrat } from "./droits-contrat.js";
import { FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique, type PosteEconomique, type ValeurEconomique } from "./studio06-etude.js";
import {
  composerRapport, contenuCanonique, contenuK5Depuis, memePublication, publierRapport, rapportSerialisable, situationAffichee, situationPublication,
  type RapportEconomique,
} from "./studio06-publication.js";

// Valeurs artificielles de test : aucune n'est un prix, un taux ou un ratio réel.
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const hyp = (valeur: number, unite: string): ValeurEconomique =>
  ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const poste = (id: string, q: ValeurEconomique, pu: ValeurEconomique): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: q, prixUnitaire: pu }, couverture: { relation: "autonome" },
});
const projet = "dossier-1";
const etude = (prixB = 3): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test",
  usage: "Étude de faisabilité", rattachement: { type: "projet", projectId: projet },
  conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [{ id: "source-test", revision: "r1" }],
  scenarios: [
    { id: "A", nom: "A", revision: 1, programme: null, postes: [poste("p1", hyp(2, "m2"), hyp(3, "XTS/m2"))], hypotheses: [] },
    { id: "B", nom: "B", revision: 1, programme: null, hypotheses: [],
      postes: [poste("p1", hyp(2, "m2"), hyp(prixB, "XTS/m2")), poste("p2", hyp(1, "m2"), { etat: "manquante", motif: "Devis attendu" })] },
  ],
});
const redaction = { conclusion: "Le scénario A reste le seul entièrement valorisé.", limites: ["Prix de test, sans source"] };
const ETUDE = "42";

function publier(e: EtudeEconomique, revision: number) {
  const r = composerRapport(e, revision, ["A", "B"], redaction, { reference: "A", compare: "B" });
  if (!r.ok) throw new Error(r.refus);
  const p = publierRapport(e, r.rapport, ETUDE, sha(contenuCanonique(r.rapport)), sha);
  if (!p.ok) throw new Error(p.refus);
  return p.publication;
}

describe("rapport économique (ECO-L08a)", () => {
  it("compose un rapport reproductible, sans rien présenter comme validé", () => {
    const a = composerRapport(etude(), 4, ["A", "B"], redaction, { reference: "A", compare: "B" });
    const b = composerRapport(etude(), 4, ["A", "B"], redaction, { reference: "A", compare: "B" });
    if (!a.ok || !b.ok) throw new Error("composition");
    expect(contenuCanonique(a.rapport)).toBe(contenuCanonique(b.rapport));
    expect(a.rapport.statuts).toEqual({ couverture: "partielle", calcul: "execute", examen: "non-examine", diffusion: "non-diffuse" });
    expect(a.rapport.scenarios.map((s) => s.resultat.valorisation.totaux.investissement)).toEqual([6, 6]);
    expect(a.rapport.limites.couverturesPartielles).toEqual([{ scenario: "B", valorises: 1, comptes: 2 }]);
    expect(a.rapport.limites.declarees).toEqual(["Prix de test, sans source"]);
    expect(a.rapport.sources).toEqual([{ id: "source-test", revision: "r1" }]);
    expect(a.rapport.comparaison).not.toBeNull();
  });

  it("ne rédige rien à la place de l'auteur et refuse une sélection invalide", () => {
    const r = composerRapport(etude(), 1, ["A"], { conclusion: null, limites: [] });
    expect(r.ok && r.rapport.conclusion).toBeNull();
    expect(r.ok && r.rapport.statuts.couverture).toBe("complete");
    expect(r.ok && r.rapport.limites.scenariosNonEvalues).toEqual([]);
    expect(composerRapport(etude(), 1, [], redaction)).toEqual({ ok: false, refus: "aucun-scenario" });
    expect(composerRapport(etude(), 1, ["A", "A"], redaction)).toEqual({ ok: false, refus: "scenario-en-double" });
    expect(composerRapport(etude(), 1, ["Z"], redaction)).toEqual({ ok: false, refus: "scenario-inconnu" });
    expect(composerRapport(etude(), 1, ["A"], redaction, { reference: "A", compare: "B" })).toEqual({ ok: false, refus: "comparaison-hors-selection" });
    expect(composerRapport(etude(), 1, ["A"], { conclusion: " ", limites: [] })).toEqual({ ok: false, refus: "conclusion-invalide" });
  });
});

describe("scénario sans poste compté (revue D #881)", () => {
  it("n'est ni chiffré à zéro ni masqué : la couverture d'une sélection mixte reste partielle", () => {
    const e = etude();
    const vide: EtudeEconomique = { ...e, scenarios: [...e.scenarios, { id: "V", nom: "Vide", revision: 1, programme: null, postes: [], hypotheses: [] }] };
    const r = composerRapport(vide, 2, ["A", "V"], redaction);
    if (!r.ok) throw new Error(r.refus);
    expect(r.rapport.statuts.couverture).toBe("partielle");
    expect(r.rapport.limites.scenariosNonEvalues).toEqual(["V"]);
    const seul = composerRapport(vide, 2, ["V"], redaction);
    expect(seul.ok && seul.rapport.statuts.couverture).toBe("non-evaluee");
  });
});

describe("publication figée (ECO-A18)", () => {
  it("fige la publication ; une étude modifiée donne une révision distincte, l'ancienne reste lisible", () => {
    const p4 = publier(etude(), 4);
    expect(Object.isFrozen(p4) && Object.isFrozen(p4.rapport.scenarios[1]!.resultat.valorisation.totaux)).toBe(true);
    expect(() => { (p4.rapport as { conclusion: string | null }).conclusion = "autre"; }).toThrow();
    expect([p4.etude, p4.etudeRevision]).toEqual([ETUDE, 4]);
    expect(situationPublication(p4, etude(), 4)).toEqual({ etat: "a-jour" });

    const modifiee = etude(5);
    expect(situationPublication(p4, modifiee, 5)).toEqual({ etat: "revision-posterieure", scenariosModifies: ["B"], scenariosRetires: [] });
    const p5 = publier(modifiee, 5);
    expect(p5.empreinte).not.toBe(p4.empreinte);
    expect(p4.rapport.scenarios[1]!.resultat.valorisation.totaux.investissement).toBe(6);
    expect(p5.rapport.scenarios[1]!.resultat.valorisation.totaux.investissement).toBe(10);
  });

  it("STU-365 : clés ou étude actuelle illisibles, la situation est non évaluée avec son motif, jamais une erreur", () => {
    const cles = publier(etude(), 4).cles;
    expect(situationAffichee({ cles, etudeRevision: 4 }, etude(), 4)).toEqual({ etat: "a-jour" });
    expect(situationAffichee({ cles, etudeRevision: 4 }, null, 4)).toEqual({ etat: "non-evaluee", motif: "etude-illisible" });
    for (const brut of [null, undefined, "cles", {}, [], [null], [{ scenario: "A" }], [...cles, { scenario: 3, cle: "x" }]])
      expect(situationAffichee({ cles: brut, etudeRevision: 4 }, etude(), 4)).toEqual({ etat: "non-evaluee", motif: "publication-illisible" });
  });

  it("publie une étude autonome ; refuse une référence ou une empreinte invalide ou qui ne correspond pas au contenu", () => {
    const e = etude();
    const r = composerRapport(e, 1, ["A"], redaction);
    if (!r.ok) throw new Error("composition");
    const bonne = sha(contenuCanonique(r.rapport));
    const autonome = publierRapport({ ...e, rattachement: { type: "autonome" } }, r.rapport, ETUDE, bonne, sha);
    expect(autonome.ok && autonome.publication.rattachement).toEqual({ type: "autonome" });
    expect(publierRapport(e, r.rapport, " ", bonne, sha)).toEqual({ ok: false, refus: "reference-invalide" });
    expect(publierRapport(e, r.rapport, ETUDE, "abc", sha)).toEqual({ ok: false, refus: "empreinte-invalide" });
    expect(publierRapport(e, r.rapport, ETUDE, "0".repeat(64), sha)).toEqual({ ok: false, refus: "empreinte-divergente" });
  });
});

describe("transmission au Parcours par K5 (ECO-A19)", () => {
  const relire = (x: Readonly<ReferenceK5>) => structuredClone(x);
  const droits: DroitsReferencesContrat<ReferenceK5> = { auteur: relire, destinataire: relire };
  const portee = { dossier: projet, projetStudio: projet };

  it("transmet les références et empreintes, relues par K5 seulement sous une décision approuvée", () => {
    const p = publier(etude(), 4);
    const c = contenuK5Depuis([{ id: "pub-7", publication: p, conclusion: { id: "conclusion-1", empreinte: sha(redaction.conclusion) } }], portee, "decision-1");
    if (!c.ok) throw new Error(c.refus);
    const ref = { projet, etude: ETUDE, variante: "pub-7", revision: "4" };
    expect(c.contenu.etudes).toEqual([{ ref, empreinte: p.empreinte }]);
    expect(c.contenu.conclusions[0]).toMatchObject({ texte: redaction.conclusion, source: ref });
    // Aucun montant ni résultat n'est recopié dans l'enveloppe.
    expect(JSON.stringify(c.contenu)).not.toContain("totaux");

    const approuvee: DecisionK5 = { id: "decision-1", ...portee, etat: "approuvee", etudes: c.contenu.etudes, conclusions: c.contenu.conclusions };
    const lu = lireContenuK5(JSON.parse(JSON.stringify(c.contenu)), portee, approuvee, droits);
    expect(lu.ok).toBe(true);
    // Même résultat et mêmes limites à la réception : la référence acceptée désigne la publication figée elle-même.
    expect(lu.ok && memePublication(p, "pub-7", lu.contenu)).toBe(true);
    expect(memePublication(p, "pub-8", c.contenu)).toBe(false);
    expect(memePublication(publier(etude(5), 5), "pub-7", c.contenu)).toBe(false);

    for (const etat of ["non-validee", "retiree", "perimee"] as const)
      expect(lireContenuK5(c.contenu, portee, { ...approuvee, etat }, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContenuK5(c.contenu, portee, null, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
  });

  it("refuse une étude autonome, une portée divergente, une conclusion absente ou une empreinte invalide", () => {
    const p = publier(etude(), 4);
    const t = (publication = p, conclusion: { id: string; empreinte: string } | null = null) => ({ id: "pub-7", publication, conclusion });
    expect(contenuK5Depuis([], portee, "d")).toEqual({ ok: false, refus: "aucune-publication" });
    expect(contenuK5Depuis([t()], { dossier: "autre", projetStudio: "autre" }, "d")).toEqual({ ok: false, refus: "portee-divergente" });
    expect(contenuK5Depuis([t(p, { id: "c", empreinte: "x" })], portee, "d")).toEqual({ ok: false, refus: "empreinte-invalide" });
    const autonome = { ...etude(), rattachement: { type: "autonome" as const } };
    expect(contenuK5Depuis([t(publier(autonome, 4))], portee, "d")).toEqual({ ok: false, refus: "etude-autonome" });
    const e = etude();
    const r = composerRapport(e, 2, ["A"], { conclusion: null, limites: [] });
    if (!r.ok) throw new Error("composition");
    const sans = publierRapport(e, r.rapport, ETUDE, sha(contenuCanonique(r.rapport)), sha);
    if (!sans.ok) throw new Error("publication");
    expect(contenuK5Depuis([t(sans.publication, { id: "c", empreinte: "a".repeat(64) })], portee, "d")).toEqual({ ok: false, refus: "conclusion-absente" });
    expect(contenuK5Depuis([t(sans.publication)], portee, "d")).toMatchObject({ ok: true, contenu: { conclusions: [] } });
  });
});

describe("rapport stockable tel quel (ECO-L08b-4)", () => {
  it("refuse un texte que la base JSON ne garderait pas : demi-paire UTF-16 isolée", () => {
    for (const limite of ["Limite \uD800 isolée", "Limite \uDC00 isolée"]) {
      expect(composerRapport(etude(), 1, ["A"], { conclusion: null, limites: [limite] })).toEqual({ ok: false, refus: "rapport-non-serialisable" });
    }
    expect(composerRapport(etude(), 1, ["A"], { conclusion: "Paire complète \uD83D\uDE00", limites: [] }).ok).toBe(true);
  });

  it("refuse un rapport dont le contenu canonique changerait après un aller-retour JSON", () => {
    const r = composerRapport(etude(), 1, ["A"], redaction);
    if (!r.ok) throw new Error(r.refus);
    expect(rapportSerialisable(r.rapport)).toBe(true);
    const trou = { ...r.rapport, limites: { ...r.rapport.limites, declarees: [undefined] } } as unknown as RapportEconomique;
    expect(rapportSerialisable(trou)).toBe(false);
    const date = { ...r.rapport, conclusion: new Date(0) } as unknown as RapportEconomique;
    expect(rapportSerialisable(date)).toBe(false);
  });
});
