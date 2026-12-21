import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { valoriserScenario, type PosteEconomique, type ScenarioEconomique } from "@parcours/domain-model";
import { documentDeSaisie, nouvelleSaisieCadre } from "./cadre-etude";
import { EstimationEtude } from "./EstimationEtude";
import {
  avecPoste, avertissementsAffiches, changementPoste, echeancierDeSaisie, identifiantLibre, ligneAffichee, origineAffichee, postesLiesMetre, postesNonEvalues, totalParts, nouveauPoste, nouveauScenario, posteDeSaisie, saisieDePoste, sansPoste, sourcesOrphelines,
} from "./estimation";
import dicoEn from "../../../../lib/i18n/en.json";
import { definirTraducteurInterface } from "../../../../lib/i18n";
import { Traducteur } from "../../../../lib/i18n/traduire";

// D-163 : l'anglais des gabarits chiffrés vient de en.json, chargé au démarrage de l'interface (`demarrerLangue`).
beforeAll(() => definirTraducteurInterface(new Traducteur(dicoEn as Record<string, string>)));
afterAll(() => definirTraducteurInterface(null));

// Valeurs de recette saisies par un utilisateur fictif, devise de test ISO « XTS » : aucun prix réel.
const source = { id: "v1", revision: "e1", titre: "Source de recette" };
const hyp = (valeur: string, unite: string) => ({ etat: "hypothese" as const, valeur, unite, justification: "Saisie de recette", source: "", motif: "" });

function scenarioRecette(): ScenarioEconomique {
  let s = nouveauScenario([]);
  const poste = (id: string, extra: Partial<ReturnType<typeof nouveauPoste>>) => {
    const r = posteDeSaisie({ ...nouveauPoste(id), categorie: "investissement", ...extra }, [source]);
    if (!r.ok) throw new Error(r.motif);
    return r.poste;
  };
  s = avecPoste(s, poste("p1", { libelle: "Travaux, ratio global", quantite: hyp("1200", "m2"), prix: hyp("2000", "XTS/m2") }));
  s = avecPoste(s, poste("p2", { libelle: "Honoraires", mode: "forfait", montant: { ...hyp("", ""), etat: "manquante", motif: "devis non reçu" } }));
  s = avecPoste(s, poste("p3", { libelle: "Gros œuvre détaillé", mode: "forfait", montant: hyp("900000", "xts"), relation: "inclus-dans", cibles: ["p1"] }));
  s = avecPoste(s, poste("p4", { libelle: "Foncier", mode: "forfait", montant: { ...hyp("", ""), etat: "manquante", motif: "hors étude" }, relation: "exclu", motifExclusion: "hors périmètre de l’étude" }));
  return s;
}

describe("ECO-L03 : scénarios et estimation initiale", () => {
  it("ne propose aucune valeur : un poste neuf est vide et refusé tant qu'il n'est pas complet", () => {
    const vide = nouveauPoste("p1");
    expect([vide.libelle, vide.categorie, vide.quantite.valeur, vide.quantite.unite, vide.prix.valeur, vide.prix.unite]).toEqual(["", "", "", "", "", ""]);
    expect(posteDeSaisie(vide, [])).toEqual({ ok: false, motif: "Renseignez le libellé du poste." });
    const sansJustif = { ...nouveauPoste("p1"), libelle: "L", categorie: "investissement" as const, quantite: { ...hyp("2", "u"), justification: "" } };
    expect(posteDeSaisie(sansJustif, [])).toEqual({ ok: false, motif: "Quantité : justifiez l’hypothèse." });
    const observeeSansSource = { ...sansJustif, quantite: { ...hyp("2", "u"), etat: "observee" as const } };
    expect(posteDeSaisie(observeeSansSource, [source])).toEqual({ ok: false, motif: "Quantité : choisissez une source de l’étude." });
  });

  it("relit un poste à l'identique et garde la couverture cohérente quand un poste est retiré", () => {
    const s = scenarioRecette();
    for (const p of s.postes) {
      const r = posteDeSaisie(saisieDePoste(p), [source]);
      expect(r.ok && { ...r.poste, valorisation: r.poste.valorisation }).toEqual({ ...p, valorisation: p.valorisation } as PosteEconomique);
    }
    const sans = sansPoste(s, "p1");
    expect(sans.postes.find((p) => p.id === "p3")!.couverture).toEqual({ relation: "autonome" });
    expect(sans.revision).toBe(s.revision + 1);
    expect(identifiantLibre(["p1", "p3"], "p")).toBe("p2");
    expect(nouveauScenario([s]).id).toBe("B");
  });

  it("enregistre les scénarios avec l'étude et repère une valeur dont la source a été retirée", () => {
    const quantiteObservee = { ...hyp("2", "u"), etat: "observee" as const, source: "v1" };
    const r = posteDeSaisie({ ...nouveauPoste("p1"), libelle: "L", categorie: "recette", quantite: quantiteObservee, prix: hyp("1", "XTS/u") }, [source]);
    expect(r.ok).toBe(true);
    const s = avecPoste(nouveauScenario([]), (r as { poste: PosteEconomique }).poste);
    const doc = documentDeSaisie({ ...nouvelleSaisieCadre(), question: "Q", perimetre: "P" }, "fr", [source], [s]);
    expect(doc.ok && doc.etude.scenarios).toHaveLength(1);
    expect(sourcesOrphelines({ sources: [source], scenarios: [s] })).toEqual([]);
    expect(sourcesOrphelines({ sources: [], scenarios: [s] })).toEqual(["v1"]);
  });

  it("affiche « Non évaluée » avec son motif, exclut le manquant du total et le compte dans la couverture", () => {
    const s = scenarioRecette();
    const html = renderToStaticMarkup(createElement(EstimationEtude, { scenarios: [s], modifier: vi.fn(), sources: [source], devise: "XTS" }));
    expect(html).toContain("Montant manquant : devis non reçu");
    expect(html.match(/data-studio-poste="p2" data-etat="non-evalue"/)).not.toBeNull();
    expect(html).toContain("Inclus, non additionné");
    expect(html).toContain("Exclu : hors périmètre de l’étude");
    expect(html).toMatch(/data-studio-total="investissement">.*2[\s\u202f\u00a0]400[\s\u202f\u00a0]000 XTS/);
    expect(html).toContain(">1 / 2<");
    // Le gros œuvre porte un montant et est inclus : le double comptage est signalé, jamais additionné.
    expect(html).toContain("« Gros œuvre détaillé » porte un montant et est aussi couvert par un autre poste");

    const sansDevise = renderToStaticMarkup(createElement(EstimationEtude, { scenarios: [s], modifier: vi.fn(), sources: [source], devise: null }));
    expect(sansDevise).toContain("Devise non déclarée dans Cadrer : les montants ne sont pas évalués.");
    expect(sansDevise).not.toContain("2 400 000");
    expect(sansDevise).toContain("Devise non déclarée dans Cadrer</small>");

    const vide = renderToStaticMarkup(createElement(EstimationEtude, { scenarios: [], modifier: vi.fn(), sources: [], devise: "XTS" }));
    expect(vide).toContain("Aucun scénario. Ajoutez-en un pour estimer l’étude.");
  });

  it("ECO-L07 : échéancier saisi en %, somme exactement 100 %, aucune répartition proposée", () => {
    expect(nouveauPoste("p1").echeancier).toEqual([]);
    expect(echeancierDeSaisie([])).toEqual({ ok: true, valeur: null });
    expect(echeancierDeSaisie([{ periode: "0", part: "30" }, { periode: "1", part: "70" }]))
      .toEqual({ ok: true, valeur: [{ periode: 0, part: 0.3 }, { periode: 1, part: 0.7 }] });
    expect(echeancierDeSaisie([{ periode: "0", part: "30" }])).toEqual({ ok: false, motif: "Échéancier : la somme des parts doit valoir 100 %." });
    expect(echeancierDeSaisie([{ periode: "0", part: "50" }, { periode: "0", part: "50" }])).toEqual({ ok: false, motif: "Échéancier : une seule échéance par période." });
    expect(echeancierDeSaisie([{ periode: "1,5", part: "100" }]).ok).toBe(false);
    expect(echeancierDeSaisie([{ periode: "0", part: "0" }, { periode: "1", part: "100" }]).ok).toBe(false);
    expect(totalParts([{ periode: "0", part: "33,5" }, { periode: "1", part: "x" }])).toBeNull();
    const saisie = { ...nouveauPoste("p1"), libelle: "Ajustement", categorie: "ajustement" as const, mode: "forfait" as const, sens: "entree" as const,
      montant: { etat: "hypothese" as const, valeur: "10", unite: "XTS", justification: "Test", source: "", motif: "" },
      echeancier: [{ periode: "0", part: "30" }, { periode: "2", part: "70" }] };
    const r = posteDeSaisie(saisie, []);
    expect(r).toMatchObject({ ok: true, poste: { sens: "entree", echeancier: [{ periode: 0, part: 0.3 }, { periode: 2, part: 0.7 }] } });
    if (r.ok) expect(saisieDePoste(r.poste)).toMatchObject({ sens: "entree", echeancier: [{ periode: "0", part: "30" }, { periode: "2", part: "70" }] });
  });
});

describe("ECO-L04c : quantités ressaisies, origine du montant, total partiel", () => {
  const document = (s: ScenarioEconomique) => {
    const d = documentDeSaisie({ ...nouvelleSaisieCadre(), question: "Q", perimetre: "P", devise: "XTS" }, "fr", [source], [s]);
    if (!d.ok) throw new Error(d.motif);
    return d.etude;
  };

  it("nomme l'origine de chaque montant et les postes non évalués avec leur motif", () => {
    const s = scenarioRecette();
    const v = valoriserScenario(document(s), s.id)!;
    const lignes = new Map(v.lignes.map((l) => [l.poste, l]));
    const origine = (id: string) => origineAffichee(s.postes.find((p) => p.id === id)!, ligneAffichee(lignes.get(id)!, s.postes.find((p) => p.id === id)!.couverture.relation));
    expect(origine("p1")).toBe("Quantité ressaisie × prix déclaré");
    expect(origine("p2")).toBe("Montant manquant : devis non reçu");
    expect(origine("p4")).toBe("");
    expect(postesNonEvalues(v, new Map(s.postes.map((p) => [p.id, p.libelle])))).toEqual([{ poste: "p2", libelle: "Honoraires", motif: "Montant manquant : devis non reçu" }]);
  });

  it("dit ce qui a changé dans un poste depuis la révision enregistrée", () => {
    const p1 = scenarioRecette().postes[0]!;
    if (p1.valorisation.mode !== "unitaire") throw new Error("unitaire attendu");
    const prix = { ...p1, valorisation: { ...p1.valorisation, prixUnitaire: { ...p1.valorisation.prixUnitaire, valeur: 2100 } as typeof p1.valorisation.prixUnitaire } };
    const quantite = { ...prix, valorisation: { ...prix.valorisation, quantite: { ...p1.valorisation.quantite, valeur: 1300 } as typeof p1.valorisation.quantite } };
    expect([changementPoste(p1, p1), changementPoste(p1, prix), changementPoste(prix, quantite), changementPoste(p1, quantite), changementPoste(undefined, p1)])
      .toEqual([null, "prix", "quantite", "deux", null]);
  });

  it("refuse avant l'envoi un poste lié à un métré de la Planche, et l'annonce dans l'onglet", () => {
    const s = scenarioRecette();
    const lie = { ...s, postes: s.postes.map((p, i) => (i === 0 ? { ...p, metre: { origine: "planche.f11" as const, modele: { origine: "planche" as const, id: "m1", revision: 1 }, ligne: "l1", grandeur: "faces" as const } } : p)) };
    expect(postesLiesMetre([s])).toEqual([]);
    expect(postesLiesMetre([lie]).map((p) => p.id)).toEqual(["p1"]);
    const html = renderToStaticMarkup(createElement(EstimationEtude, { scenarios: [lie], modifier: vi.fn(), sources: [source], devise: "XTS" }));
    expect(html).toContain("data-studio-metre-refus");
    expect(html).toContain("data-studio-total-partiel");
    expect(html).toContain("Quantité ressaisie × prix déclaré");
  });
});

describe("six états du contrat à l'édition (revue D #881)", () => {
  const forfaitDe = (montant: PosteEconomique extends { valorisation: infer V } ? V extends { mode: "forfait"; montant: infer M } ? M : never : never): PosteEconomique => ({
    id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" }, valorisation: { mode: "forfait", montant },
  });
  it("un état non saisi ici (calculé, non applicable, non accessible) se réenregistre tel quel quand on modifie un autre champ", () => {
    for (const montant of [
      { etat: "calculee" as const, valeur: 12, unite: "XTS", methode: "somme-test" },
      { etat: "non-applicable" as const, motif: "Hors programme" },
      { etat: "non-accessible" as const, motif: "Registre fermé" },
    ]) {
      const saisie = saisieDePoste(forfaitDe(montant));
      expect(saisie.montant.conserve).toEqual(montant);
      const r = posteDeSaisie({ ...saisie, libelle: "Poste renommé" }, []);
      expect(r.ok && r.poste.valorisation).toEqual({ mode: "forfait", montant });
    }
  });

  it("montre l'état exact, son motif ou sa méthode, sans le ranger sous « Hypothèse » ou « Manquante »", () => {
    const html = renderToStaticMarkup(createElement(EstimationEtude, {
      pas: null, horizon: null, date: null, devise: "XTS", sources: [], enregistres: [], modifier: vi.fn(),
      scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, hypotheses: [], postes: [
        forfaitDe({ etat: "calculee", valeur: 12, unite: "XTS", methode: "somme-test" }),
        { ...forfaitDe({ etat: "non-accessible", motif: "Registre fermé" }), id: "p2" },
      ] }],
    }));
    expect(html).toContain('data-etat="calculee"');
    expect(html).toContain('data-etat="non-accessible"');
    expect(html).toContain("somme-test");
    expect(html).toContain("Registre fermé");
  });
});

describe("provenance lisible sans éditer (2e lecture de D et de C, #881)", () => {
  const unitaire = (quantite: PosteEconomique extends { valorisation: infer V } ? V extends { mode: "unitaire"; quantite: infer Q } ? Q : never : never,
    prixUnitaire: typeof quantite): PosteEconomique => ({
    id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" }, valorisation: { mode: "unitaire", quantite, prixUnitaire },
  });
  const rendre = (postes: PosteEconomique[], nom = "A") => renderToStaticMarkup(createElement(EstimationEtude, {
    pas: null, horizon: null, date: null, devise: "XTS", sources: [], enregistres: [], modifier: vi.fn(),
    scenarios: [{ id: "A", nom, revision: 1, programme: null, hypotheses: [], postes }],
  }));

  it("montre le motif de chaque valeur absente du poste, quantité comme prix", () => {
    const html = rendre([unitaire({ etat: "non-accessible", motif: "Relevé fermé" }, { etat: "non-applicable", motif: "Sans objet ici" })]);
    expect(html).toContain("Relevé fermé");
    expect(html).toContain("Sans objet ici");
  });

  it("la colonne Origine garde la provenance d'une valeur calculée", () => {
    const calc = { etat: "calculee" as const, valeur: 2, unite: "u", methode: "somme" };
    const hyp = { etat: "hypothese" as const, valeur: 3, unite: "XTS/u", justification: "Test", auteur: "r" };
    expect(origineAffichee(unitaire(calc, hyp), { etat: "valorise" } as never)).toBe("Quantité calculée × prix déclaré");
    expect(origineAffichee(unitaire(hyp as never, { ...calc, unite: "XTS/u" }), { etat: "valorise" } as never)).toBe("Quantité ressaisie × prix calculé");
  });

  it("un nom de scénario contenant « $& » est rendu tel quel dans les titres", () => {
    const html = rendre([], "A $&");
    expect(html).toContain("Résultat du scénario « A $&amp; »");
    expect(html).toContain("Flux par période (scénario A $&amp;)");
    expect(html).not.toContain("{0}");
  });

  it("les avertissements gardent le libellé saisi tel quel, dans la langue de l'interface (revues B et D #881)", () => {
    const v = { avertissements: [{ code: "probleme", poste: "p1", detail: "{0} $&" }, { code: "chevauchement", poste: "p2" }] } as never;
    const libelles = new Map([["p1", "Dalle 1,2 {1}"], ["p2", "Lot $'"]]);
    expect(avertissementsAffiches(v, libelles, "fr")).toEqual(["« Dalle 1,2 {1} » : couverture incohérente ({0} $&).", "« Lot $' » porte un montant et est aussi couvert par un autre poste : vérifiez le double comptage."]);
    expect(avertissementsAffiches(v, libelles, "en")[0]).toBe("“Dalle 1,2 {1}”: inconsistent coverage ({0} $&).");
  });

  it("un motif d'exclusion contenant « $& » est inséré littéralement (seconde lecture #881, P3-1)", () => {
    expect(ligneAffichee({ etat: "exclu", motif: "hors $& périmètre" } as never, "exclu")).toEqual({ etat: "hors-total", texte: "Exclu : hors $& périmètre" });
  });
});
