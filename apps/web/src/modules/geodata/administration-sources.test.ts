import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ETATS_PLAN, lireDroits, lireSaisieActivation, MOTIFS_ACTIVATION, USAGES } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { traductionsIncompletes } from "./aide-essai-traduction";
import {
  corpsActivation, effetActivation, effetCoupure, etatPlan, etatSource, filtrerSources, libellesRefus, phraseActivation, phraseBudget, phraseFichesBloquees, phrasePlansPrives,
  resumeSources, SECTIONS_SOURCES, usagesBloques, type FicheActivableRecue, type SourceAdministreeRecue,
} from "./administration-sources-ops";
import { VueSources } from "./panneaux/AdministrationSources";

const tout = lireDroits(Object.fromEntries(USAGES.map((u) => [u, "autorise"])));
const source = (o: Partial<SourceAdministreeRecue> = {}): SourceAdministreeRecue => ({
  id: "src-fictive-1", producteur: "Producteur fictif", jeu: "Jeu fictif", territoire: "Région d'Oujda", licenceIndicative: "CC BY 4.0", activation: null, revocation: null,
  plans: [], plansPrives: 0, plansEnService: 0, ...o,
});
const active = source({ id: "src-fictive-2", activation: { le: "2026-05-06T08:00:00Z", motif: "Recette", couverturePreuve: "Relevé fictif", qualitePreuve: null, fiche: "Fiche fictive", licence: "Licence fictive", droits: { ...tout, partage: "inconnu" } },
  plans: [{ etat: "autorise", octets: 10_500_000, requetes: 3 }], plansPrives: 2, plansEnService: 3 });
const coupee = source({ id: "src-fictive-3", revocation: { le: "2026-06-01T08:00:00Z", motif: "Fin d'essai" } });
const fiche = (o: Partial<FicheActivableRecue> = {}): FicheActivableRecue => ({ type: "terrain", fiche: "fiche-fictive", titre: "Fiche fictive", licence: "Licence fictive", motifs: [], ...o });
const rien = () => {};
const vue = (sources: readonly SourceAdministreeRecue[], erreur: string | null = null) =>
  renderToStaticMarkup(createElement(VueSources, { lu: { sources, fiches: [fiche()] }, erreur, avis: null, onFermer: rien, onFait: rien, onPerimee: rien }));
const NB = "\u202f";

describe("B7-3 · sources d'acquisition", () => {
  it("états : activée, coupée, jamais activée", () => {
    expect([active, coupee, source()].map(etatSource)).toEqual(["active", "coupee", "jamais"]);
    expect(phraseActivation(source())).toBe("Jamais activée");
  });
  it("budgets des plans, singulier et pluriel ; aucun plan → quota non évalué, jamais zéro", () => {
    expect(phraseBudget({ octets: 10_500_000, requetes: 3 })).toBe("Budget : 10,5 Mo et 3 requêtes.");
    expect(phraseBudget({ octets: 2_000_000_000, requetes: 1 })).toBe(`Budget : 2${NB}000 Mo et 1 requête.`);
    expect(phraseBudget({ octets: 99_999, requetes: 0 })).toBe(`Budget : 99${NB}999 octets, aucune requête.`);
    const h = vue([source()]);
    expect(h).toContain("Quota : Non évalué.");
    expect(vue([active])).not.toContain("Quota : Non évalué.");
  });
  it("activation : fiche admissible et couverture exigées ; le serveur lirait la même saisie ; qualité vide = non évaluée", () => {
    const fiches = [fiche(), fiche({ fiche: "fiche-bloquee", motifs: ["commercial"] })];
    const s = { cle: "terrain:fiche-fictive", couverture: " Relevé fictif ", qualite: "" };
    const c = corpsActivation(s, fiches)!;
    expect(c.corps).toEqual({ cible: { type: "terrain", fiche: "fiche-fictive" }, couverturePreuve: "Relevé fictif", qualitePreuve: null });
    expect(lireSaisieActivation({ ...c.corps, motif: "Recette fictive" }).ok).toBe(true);
    expect(corpsActivation({ ...s, cle: "terrain:fiche-bloquee" }, fiches)).toBeNull();
    expect(corpsActivation({ ...s, couverture: "  " }, fiches)).toBeNull();
    expect(corpsActivation({ ...s, qualite: "x" }, fiches)).toBeNull();
    expect(phraseFichesBloquees(fiches)).toMatch(/^1 fiche n'est/);
    expect(effetActivation(false).join()).toContain("Non évalué");
  });
  it("coupure : plans touchés dits avant le geste, rien n'est effacé", () => {
    expect(effetCoupure(active)[0]).toBe("3 plans d'acquisition sont autorisés ou en cours : ils seront refusés à leur prochaine action.");
    expect(effetCoupure({ plansEnService: 1 })[0]).toMatch(/^1 plan d'acquisition est/);
    expect(effetCoupure(source()).join()).toContain("Rien n'est effacé");
  });
  it("recherche sans accents ni casse, tous les mots", () => {
    expect(filtrerSources([source(), active], "REGION oujda")).toHaveLength(2);
    expect(filtrerSources([source()], "oujda absent")).toEqual([]);
  });
  it("écran : sections pliées, licence et preuves visibles, aucun geste direct, aucun identifiant lisible", () => {
    const h = vue([source(), active, coupee]);
    expect(h.match(/<details/g)).toHaveLength(SECTIONS_SOURCES.length);
    expect(h).not.toMatch(/<details[^>]*open|data-gd-confirmer/);
    const texte = h.replace(/<[^>]*>/g, "");
    expect(texte).toContain("Licence : Licence fictive");
    expect(texte).toContain("Usages non autorisés : Partage");
    expect(texte).toContain("Preuve de la qualité : Non évalué");
    expect(texte).toContain("2 plans privés");
    expect(texte).not.toMatch(/src-fictive|fiche-fictive/);
  });
  it("registre absent ou lecture en échec : dit", () => {
    expect(vue([])).toContain("registre des sources n&#x27;est pas chargé");
    expect(vue([source()], "Réseau indisponible")).toContain("Sources illisibles");
  });
});

it("B7-3 · tous les textes de l'écran existent en anglais", () => {
  const t = new Traducteur(en as Record<string, string>);
  const textes = [...new Set([
    ...SECTIONS_SOURCES.map((s) => s.titre), resumeSources(0), ...[active, coupee, source()].map(phraseActivation),
    ...[[10_500_000, 3], [2_000_000, 1], [5000, 0], [5000, 1], [5000, 4], [2_000_000, 0]].map(([octets, requetes]) => phraseBudget({ octets: octets!, requetes: requetes! })),
    ...ETATS_PLAN.map(etatPlan), ...[1, 4].map((n) => phrasePlansPrives(n)!), ...usagesBloques(lireDroits({})), ...libellesRefus(MOTIFS_ACTIVATION),
    phraseFichesBloquees([fiche({ motifs: ["commercial"] })])!, phraseFichesBloquees([fiche({ motifs: ["commercial"] }), fiche({ motifs: ["commercial"] })])!,
    ...effetActivation(false), ...[0, 1, 5].flatMap((plansEnService) => effetCoupure({ plansEnService })),
    "Sources d'acquisition", "Réservé au responsable de publication. Une source s'active sur une fiche approuvée ; ses budgets se règlent dans ses plans d'acquisition.",
    "Sources illisibles :", "Lecture des sources…", "Le registre des sources n'est pas chargé sur ce serveur.", "Chercher un producteur, un jeu ou un territoire",
    "Fiche approuvée", "Fiche approuvée :", "Choisir une fiche", "Licence :", "Licence indiquée par le registre, à vérifier :", "Usages non autorisés :", "Preuve de la couverture :", "Preuve de la qualité :",
    "Motif de l'activation :", "Motif de la coupure :", "Preuve de la couverture vérifiée", "Preuve de la qualité (facultative)", "Voir l'effet et confirmer", "Confirmer l'activation",
    "Confirmer la coupure", "Couper cette source", "Activer cette source", "Source coupée.", "Source activée.", "Quota : Non évalué. Aucun plan d'acquisition commun n'a de budget.",
    "Cette source a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer.", "Source inconnue.", "Aucune activation courante pour cette source.",
    "Source déjà activée : révoquer l'activation courante avant d'en décider une autre.", "Réservé au rôle GeoData « responsable de publication ».",
  ])];
  expect(traductionsIncompletes((s) => t.traduire(s), textes)).toEqual([]);
  expect(t.traduire("Budget : 10,5 Mo et 3 requêtes.")).toBe("Budget: 10.5 MB and 3 requests.");
});
