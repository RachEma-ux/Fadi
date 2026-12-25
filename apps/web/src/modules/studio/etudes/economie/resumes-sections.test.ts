import { describe, expect, it } from "vitest";
import { nouvelleSaisieCadre } from "./cadre-etude";
import { TEXTES_SECTIONS_STUDIO06 } from "./messages";
import {
  conventionInvalide, enumerer, resumeConventions, resumeDiagnostic, resumeEtude, resumeEtudes, resumeRetenues, resumeRevisions, resumeRubriques, resumeComparerScenarios, resumeDemande, resumeEcartsPostes, resumeFlux, resumePostes, resumePublications, resumePublier, resumeResultat, resumeSensibilite, resumeSources,
} from "./resumes-sections";

const saisie = { ...nouvelleSaisieCadre(), question: "Comparer deux variantes", perimetre: "Hors foncier" };
const conventions = { ...saisie, devise: "XTS", dateReference: "20.12.2026", taxes: "hors-taxes" as const, montants: "courants" as const };

describe("Studio 06 · sections pliables : résumés de Cadrer", () => {
  it("Étude : « À remplir » tant que la personne n'a pas essayé d'enregistrer, « Bloquant » après un refus", () => {
    const vide = nouvelleSaisieCadre();
    expect(resumeEtude(vide, false, "fr")).toEqual({ texte: "À remplir : question et périmètre", bloquant: false });
    expect(resumeEtude(vide, true, "fr")).toEqual({ texte: "Bloquant : question et périmètre", bloquant: true });
    expect(resumeEtude({ ...vide, question: "Q" }, true, "en")).toEqual({ texte: "Blocking: scope", bloquant: true });
    expect(resumeEtude({ ...saisie, question: "Comparer\n deux  variantes" }, true, "fr")).toEqual({ texte: "Comparer deux variantes", bloquant: false });
  });

  it("Conventions : valeur fausse bloquante dès la saisie, puis non déclarées, puis les valeurs", () => {
    expect(resumeConventions({ ...conventions, devise: "xt" }, "fr")).toEqual({ texte: "Bloquant : devise « xt »", bloquant: true });
    expect(resumeConventions({ ...conventions, dateReference: "32.12.2026" }, "fr")).toEqual({ texte: "Bloquant : date de référence « 32.12.2026 »", bloquant: true });
    expect(resumeConventions({ ...conventions, dateReference: "20/12/2026", horizon: "0" }, "en")).toEqual({ texte: "Blocking: horizon “0”", bloquant: true });
    expect(conventionInvalide(conventions, "fr")).toBeNull();
    expect(resumeConventions(nouvelleSaisieCadre(), "fr")).toEqual({ texte: "Non déclarées : 4 conventions", bloquant: false });
    expect(resumeConventions({ ...conventions, montants: "" }, "fr").texte).toBe("Non déclarée : montants · XTS · 20.12.2026 · hors taxes");
    expect(resumeConventions(conventions, "fr").texte).toBe("XTS · 20.12.2026 · hors taxes");
    expect(resumeConventions({ ...conventions, dateReference: "20/12/2026", taxes: "toutes-taxes-comprises" }, "en").texte).toBe("XTS · 20/12/2026 · incl. taxes");
  });

  it("Mes études et Révisions", () => {
    expect(resumeEtudes({ etat: "prete", etudes: [{}] }, 2, "fr").texte).toBe("1 étude · révision 2 ouverte");
    expect(resumeEtudes({ etat: "prete", etudes: [{}, {}] }, null, "en").texte).toBe("2 studies · none open");
    expect(resumeEtudes({ etat: "prete", etudes: [] }, null, "fr").texte).toBe("Aucune étude");
    expect(resumeEtudes({ etat: "chargement" }, null, "fr").texte).toBe("Lecture…");
    expect(resumeRevisions(2, "21.12.2026", "fr").texte).toBe("2 révisions · dernière le 21.12.2026");
    expect(resumeRevisions(1, "21.12.2026", "en").texte).toBe("1 revision · on 21.12.2026");
    expect(enumerer(["a", "b", "c"], "fr")).toBe("a, b et c");
  });

  it("Données : source indisponible bloquante, droits refusés, rubriques, diagnostic, données retenues", () => {
    const source = (disponible: boolean, droits: Record<string, string> | null) => ({ disponible, droits });
    expect(resumeSources([source(true, { consultation: "autorise", export: "refuse" })], "fr")).toEqual({ texte: "Export refusé · 1 source retenue", bloquant: false });
    expect(resumeSources([source(false, null), source(true, { calcul: "refuse", export: "refuse" })], "fr"))
      .toEqual({ texte: "Bloquant : 1 source indisponible · Refusés : calcul, export · 2 sources retenues", bloquant: true });
    expect(resumeSources([], "en")).toEqual({ texte: "No source selected", bloquant: false });
    // Enregistrement refusé pour une source retirée : « Bloquant » même si toutes les sources listées sont disponibles.
    expect(resumeSources([source(true, null)], "fr", true)).toEqual({ texte: "Bloquant : source retirée · 1 source retenue", bloquant: true });
    expect(resumeRubriques([{ declaree: null }, { declaree: "2 indicateurs" }, { declaree: null }, { declaree: null }], "fr").texte).toBe("Non évaluées : 3 sur 4");
    const vide = { territoires: [], indicateurs: [], agregations: [] };
    expect(resumeDiagnostic(vide, false, "fr")).toEqual({ texte: "Aucun territoire ni indicateur", bloquant: false });
    expect(resumeDiagnostic({ ...vide, territoires: [1], indicateurs: [1, 2], agregations: [1] }, true, "fr"))
      .toEqual({ texte: "Bloquant : diagnostic incohérent · 1 territoire · 2 indicateurs · 1 agrégation", bloquant: true });
    expect(resumeRetenues("prete", 1, 1, "fr").texte).toBe("1 donnée retenue · 1 dans l’étude");
    expect(resumeRetenues("prete", 2, 0, "en").texte).toBe("2 data items selected");
    expect(resumeRetenues("chargement", 0, 0, "fr").texte).toBe("Lecture…");
  });

  it("Analyser : demande, postes (métré bloquant), résultat partiel, VAN et TRI", () => {
    expect(resumeDemande("sans-scenario", 0, null, "fr").texte).toBe("Non évaluée : aucun scénario");
    expect(resumeDemande("non-evaluee", 2, null, "fr").texte).toBe("Non évaluée : chaîne incomplète · 2 étapes");
    expect(resumeDemande("evaluee", 1, "120 ménages", "fr").texte).toBe("120 ménages · 1 étape");
    expect(resumePostes(3, ["Gros œuvre"], true, true, "fr"))
      .toEqual({ texte: "Bloquant : quantité liée à un métré · Non évalué : Gros œuvre · 3 postes", bloquant: true });
    expect(resumePostes(2, [], false, false, "fr")).toEqual({ texte: "Non évalué : devise non déclarée · 2 postes", bloquant: false });
    expect(resumePostes(0, [], true, false, "fr").texte).toBe("Aucun poste");
    expect(resumeResultat(2, 3, ["Gros œuvre"], true, "fr").texte).toBe("Non évalué : Gros œuvre · partiel 2 sur 3");
    expect(resumeResultat(3, 3, [], true, "fr").texte).toBe("Valorisés : 3 sur 3");
    expect(resumeResultat(0, 3, [], false, "fr").texte).toBe("Non évalué : devise non déclarée");
    expect(resumeFlux(null, null, "fr").texte).toBe("Non évaluées : VAN, TRI");
    expect(resumeFlux("1 200 XTS", "4,5 %", "fr").texte).toBe("VAN 1 200 XTS · TRI 4,5 %");
    expect(resumeFlux("1,200 XTS", null, "en").texte).toBe("Not evaluated: IRR · NPV 1,200 XTS");
  });

  it("Comparer : catégories non évaluées en tête, écart par catégorie, postes en écart, plage refusée bloquante", () => {
    expect(resumeComparerScenarios(null, "fr").texte).toBe("Indisponible : 2 scénarios requis");
    expect(resumeComparerScenarios([
      { categorie: "investissement", ecart: "+0 XTS", nul: true }, { categorie: "exploitation", ecart: null, nul: false },
    ], "fr").texte).toBe("Non évaluée : exploitation · écart nul");
    expect(resumeComparerScenarios([
      { categorie: "investissement", ecart: "+54 000 XTS", nul: false }, { categorie: "recette", ecart: "-1 000 XTS", nul: false },
    ], "fr").texte).toBe("écart investissement +54 000 XTS, recettes -1 000 XTS");
    expect(resumeComparerScenarios([{ categorie: "investissement", ecart: null, nul: false }, { categorie: "recette", ecart: null, nul: false }], "en").texte)
      .toBe("Not evaluated: investment, revenue");
    expect(resumeEcartsPostes(0, [], "fr").texte).toBe("Aucun écart");
    expect(resumeEcartsPostes(3, ["Aléas"], "fr").texte).toBe("Non évalué : Aléas · 3 postes en écart");
    expect(resumeSensibilite({ valeurs: 0, plages: 0, refus: null, plage: null }, "fr").texte).toBe("Aucune valeur à faire varier");
    expect(resumeSensibilite({ valeurs: 4, plages: 0, refus: null, plage: null }, "fr").texte).toBe("Aucune plage");
    expect(resumeSensibilite({ valeurs: 4, plages: 1, refus: null, plage: ["2 280 000", "2 520 000 XTS"] }, "fr").texte).toBe("1 plage · 2 280 000 à 2 520 000 XTS");
    expect(resumeSensibilite({ valeurs: 4, plages: 0, refus: "bornes inversées", plage: null }, "fr"))
      .toEqual({ texte: "Bloquant : plage refusée (bornes inversées)", bloquant: true });
    // Refus du serveur sans motif local : le résumé plié l'écrit, pas seulement par la couleur.
    expect(resumeSensibilite({ valeurs: 4, plages: 1, refus: null, plage: ["2 280 000", "2 520 000 XTS"], refuseeServeur: true }, "fr"))
      .toEqual({ texte: "Bloquant : plage refusée à l’enregistrement · 1 plage", bloquant: true });
    expect(resumeSensibilite({ valeurs: 4, plages: 1, refus: null, plage: null, refuseeServeur: true }, "en").texte)
      .toBe("Blocking: range refused on saving · 1 range");
  });

  it("Publier : révision, scénarios et limites ; publication dépassée en tête, « à jour » si toutes le sont", () => {
    expect(resumePublier(2, 2, 0, false, "fr").texte).toBe("Révision 2 · 2 scénarios · sans limite");
    expect(resumePublier(3, 1, 2, true, "en").texte).toBe("Unsaved changes · Revision 3 · 1 scenario · 2 limitations");
    const p = (id: string, etat: string) => ({ id, situation: { etat } });
    expect(resumePublications([p("1", "a-jour")], "fr").texte).toBe("1 publication · à jour");
    expect(resumePublications([p("2", "a-jour"), p("1", "revision-posterieure")], "fr").texte).toBe("Révision postérieure : publication 1 · 2 publications");
    expect(resumePublications([], "fr").texte).toBe("Aucune publication");
    expect(resumePublications(null, "fr").texte).toBe("Lecture…");
    expect(resumePublications("erreur", "en").texte).toBe("List unavailable");
  });

  it("textes français et anglais aux mêmes clés", () => {
    const cles = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? cles(v).map((x) => `${k}.${x}`) : [k])).sort();
    expect(cles(TEXTES_SECTIONS_STUDIO06.en)).toEqual(cles(TEXTES_SECTIONS_STUDIO06.fr));
  });
});
