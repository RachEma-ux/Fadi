import { describe, expect, it } from "vitest";
import {
  FORMAT_ETUDE_ECONOMIQUE, cleCalculScenario, conventionsManquantes, lireEtudeEconomique, peutEngagerResultat,
  produireResultat, valoriserScenario, type EtudeEconomique, type PosteEconomique, type ValeurEconomique,
} from "./studio06-etude.js";

// Valeurs artificielles de test : aucune n'est un prix, un taux ou un ratio réel.
const source = { id: "source-test", revision: "r1" };
const hyp = (valeur: number, unite: string): ValeurEconomique =>
  ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const unitaire = (id: string, q: ValeurEconomique, pu: ValeurEconomique, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: q, prixUnitaire: pu }, couverture: { relation: "autonome" }, ...extra,
});
const etude = (postes: PosteEconomique[], devise: string | null = "XTS"): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test",
  usage: null, rattachement: { type: "autonome" },
  conventions: { devise, dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [source],
  scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, postes, hypotheses: [] }],
});

describe("contrat de l'étude économique (ECO-L00)", () => {
  it("relit un document exporté et refuse une forme inconnue", () => {
    const e = etude([unitaire("p1", hyp(2, "m2"), hyp(3, "XTS/m2"))]);
    const lu = lireEtudeEconomique(JSON.parse(JSON.stringify(e)));
    expect(lu).toEqual({ ok: true, etude: e, problemes: [] });
    expect(lireEtudeEconomique({ ...e, format: "autre/1" }).ok).toBe(false);
    expect(lireEtudeEconomique({ ...e, inconnu: 1 }).ok).toBe(false);
  });

  it("ne choisit aucune convention : devise absente, poste non valorisé et conventions listées", () => {
    const e = etude([unitaire("p1", hyp(2, "m2"), hyp(3, "XTS/m2"))], null);
    const v = valoriserScenario(e, "A")!;
    expect(v.lignes[0]).toMatchObject({ etat: "non-valorise", motif: "devise-non-declaree" });
    expect(v.conventionsManquantes).toEqual(["devise"]);
    expect(conventionsManquantes({ ...e.conventions, taxes: null, dateReference: null })).toEqual(["devise", "dateReference", "taxes"]);
    expect(lireEtudeEconomique({ ...e, conventions: { ...e.conventions, devise: "eur" } }).ok).toBe(false);
  });

  it("distingue prix absent, prix nul et prix non applicable (ECO-A04)", () => {
    const e = etude([
      unitaire("absent", hyp(2, "m2"), { etat: "manquante", motif: "Devis attendu" }),
      unitaire("nul", hyp(2, "m2"), hyp(0, "XTS/m2")),
      unitaire("na", hyp(2, "m2"), { etat: "non-applicable", motif: "Prestation hors programme" }),
    ]);
    const v = valoriserScenario(e, "A")!;
    expect(v.lignes.map((l) => l.etat)).toEqual(["non-valorise", "valorise", "non-applicable"]);
    expect(v.lignes[0]).toMatchObject({ motif: "prix-absent", detail: "Devis attendu" });
    expect(v.totaux.investissement).toBe(0);
    expect(v.couverture).toEqual({ valorises: 1, comptes: 2, part: 0.5 });
  });

  it("bloque les unités incompatibles et les devises différentes sans conversion (ECO-A05, ECO-A09)", () => {
    const e = etude([
      unitaire("u", hyp(2, "m2"), hyp(3, "XTS/m3")),
      unitaire("d", hyp(2, "m2"), hyp(3, "XXX/m2")),
      { id: "f", libelle: "Forfait", categorie: "investissement", valorisation: { mode: "forfait", montant: hyp(5, "XXX") }, couverture: { relation: "autonome" } },
    ]);
    const v = valoriserScenario(e, "A")!;
    expect(v.lignes.map((l) => (l.etat === "non-valorise" ? l.motif : l.etat))).toEqual(["unites-incompatibles", "devise-differente", "devise-differente"]);
    expect(v.totaux.investissement).toBeNull();
  });

  it("signale un chevauchement et n'additionne pas un poste couvert (ECO-A06)", () => {
    const global: PosteEconomique = {
      id: "global", libelle: "Gros œuvre", categorie: "investissement",
      valorisation: { mode: "forfait", montant: hyp(100, "XTS") }, couverture: { relation: "autonome" },
    };
    const detail = unitaire("detail", hyp(2, "m2"), hyp(3, "XTS/m2"), { couverture: { relation: "inclus-dans", poste: "global" } });
    const v = valoriserScenario(etude([global, detail]), "A")!;
    expect(v.totaux.investissement).toBe(100);
    expect(v.lignes[1]).toEqual({ poste: "detail", categorie: "investissement", etat: "couvert", par: ["global"], chevauchement: true });
    expect(v.avertissements).toEqual([{ code: "chevauchement", poste: "detail", detail: "global" }]);
  });

  it("remplace un ratio par son détail et signale un détail incomplet", () => {
    const ratio: PosteEconomique = {
      id: "ratio", libelle: "Ratio", categorie: "investissement",
      valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "Ratio non sourcé" } },
      couverture: { relation: "remplace-par", postes: ["d1", "d2"] },
    };
    const v = valoriserScenario(etude([ratio, unitaire("d1", hyp(2, "m2"), hyp(3, "XTS/m2")),
      unitaire("d2", hyp(1, "u"), { etat: "non-accessible", motif: "Source révoquée" })]), "A")!;
    expect(v.totaux.investissement).toBe(6);
    expect(v.couverture).toEqual({ valorises: 1, comptes: 2, part: 0.5 });
    expect(v.avertissements.map((a) => a.code)).toEqual(["remplacement-incomplet"]);
  });

  it("rend la couverture partielle même quand le calcul réussit (ECO-A22) et garde les exclus visibles", () => {
    const v = valoriserScenario(etude([
      unitaire("p1", hyp(2, "m2"), hyp(3, "XTS/m2")),
      unitaire("p2", { etat: "manquante", motif: "Métré attendu" }, hyp(3, "XTS/m2")),
      unitaire("p3", hyp(2, "m2"), hyp(3, "XTS/m2"), { couverture: { relation: "exclu", motif: "Hors périmètre" } }),
    ]), "A")!;
    expect(v.totaux.investissement).toBe(6);
    expect(v.couverture.part).toBe(0.5);
    expect(v.lignes[2]).toMatchObject({ etat: "exclu", motif: "Hors périmètre" });
  });

  it("détecte renvois inconnus, doublons et cycles de couverture", () => {
    const e = etude([
      unitaire("a", hyp(1, "u"), hyp(1, "XTS/u"), { couverture: { relation: "inclus-dans", poste: "b" } }),
      unitaire("b", hyp(1, "u"), hyp(1, "XTS/u"), { couverture: { relation: "inclus-dans", poste: "a" } }),
      unitaire("c", hyp(1, "u"), hyp(1, "XTS/u"), { couverture: { relation: "inclus-dans", poste: "z" } }),
      unitaire("c", hyp(1, "u"), hyp(1, "XTS/u")),
    ]);
    const lu = lireEtudeEconomique(e);
    expect(lu.ok && lu.problemes.map((p) => p.code).sort()).toEqual(
      ["couverture-circulaire", "couverture-circulaire", "poste-en-double", "poste-inconnu"]);
    // Le renvoi inconnu ne fait rien disparaître du total.
    expect(valoriserScenario(e, "A")!.lignes.find((l) => l.poste === "c")).toMatchObject({ etat: "valorise", montant: 1 });
    // Une même version citée deux fois comme source de l'étude (ECO-L02).
    const doublon = lireEtudeEconomique({ ...etude([]), sources: [source, { ...source, titre: "Autre titre" }] });
    expect(doublon.ok && doublon.problemes).toEqual([{ code: "source-en-double", source: "source-test" }]);
  });

  it("produit un résultat immuable, reproductible et refuse un calcul tardif (ECO-A14, ECO-A15)", () => {
    const e = etude([unitaire("p1", hyp(2, "m2"), hyp(3, "XTS/m2"))]);
    const r = produireResultat(e, 1, "A")!;
    expect(Object.isFrozen(r.valorisation.lignes[0])).toBe(true);
    expect(() => { (r.valorisation.totaux as Record<string, unknown>).investissement = 9; }).toThrow();
    expect(produireResultat(structuredClone(e), 1, "A")!.cleEntrees).toBe(r.cleEntrees);
    expect(peutEngagerResultat(r, e, 1)).toBe(true);
    const modifiee = etude([unitaire("p1", hyp(2, "m2"), hyp(4, "XTS/m2"))]);
    expect(cleCalculScenario(modifiee, "A")).not.toBe(r.cleEntrees);
    expect(peutEngagerResultat(r, modifiee, 2)).toBe(false);
    expect(peutEngagerResultat(r, e, 2)).toBe(false);
    expect(produireResultat(e, 1, "inconnu")).toBeNull();
  });

  it("ne contient aucune valeur par défaut dans le contrat", () => {
    const e = etude([]);
    expect(valoriserScenario(e, "A")).toMatchObject({ totaux: { investissement: null, exploitation: null, recette: null, ajustement: null }, couverture: { part: null } });
  });
});
