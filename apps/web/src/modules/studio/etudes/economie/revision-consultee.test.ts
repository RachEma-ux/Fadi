import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  comparerRevisions, FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique, type PosteEconomique, type ScenarioEconomique, type ValeurEconomique,
} from "@parcours/domain-model";
import dico from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import type { SourceVue } from "./donnees-etude";
import { MESSAGES_REVISION, TEXTES_CHIFFRES_STUDIO06, TEXTES_REVISION_STUDIO06 } from "./messages";
import { accorder } from "./gabarit";
import { RevisionConsultee, type RevisionLue } from "./RevisionConsultee";
import {
  ecartAffiche, ecartRevision, formatsNombres, origineRevision, resumeCadre, resumeComparaison, resumeScenarios, resumeSources, valeurConvention,
} from "./revision-consultee";

// Valeurs artificielles de test (devise de test ISO XTS) : aucune n'est un prix réel.
const hyp = (valeur: number, unite: string): ValeurEconomique => ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const unitaire = (id: string, q: number, pu: number): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: hyp(q, "m3"), prixUnitaire: hyp(pu, "XTS/m3") }, couverture: { relation: "autonome" },
});
const forfait = (id: string, montant: number): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", valorisation: { mode: "forfait", montant: hyp(montant, "XTS") }, couverture: { relation: "autonome" },
});
const scenario = (id: string, postes: PosteEconomique[]): ScenarioEconomique => ({ id, nom: `Variante ${id}`, revision: 1, programme: null, postes, hypotheses: [] });
const etude = (scenarios: ScenarioEconomique[], devise: string | null = "XTS"): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux variantes", responsable: "recette", perimetre: "Test", usage: null,
  rattachement: { type: "autonome" },
  conventions: { devise, dateReference: "2027-01-01", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "annee", horizon: 25 },
  sources: [], scenarios,
});
const ancienne = etude([scenario("A", [unitaire("p1", 1200, 420), forfait("p2", 310000), unitaire("p3", 10, 5)])]);
const actuelle = etude([scenario("A", [unitaire("p1", 1200, 465), forfait("p2", 295000), unitaire("p3", 10, 5), forfait("p4", 400)])]);
const source = (id: string, disponible: boolean): SourceVue => ({
  id, revision: "v1", titre: `Source ${id}`, fournisseur: null, version: null, periode: null, licence: null, attribution: null, droits: null,
  disponible, motif: disponible ? null : "introuvable", usage: null,
});

describe("Studio 06 · révisions : textes de la révision consultée", () => {
  it("écart signé, sans couleur, dans le format de la langue ; non évalué sans devise", () => {
    expect(ecartAffiche(54000, "XTS", "fr")).toBe("+54\u202f000 XTS");
    expect(ecartAffiche(-15000, "XTS", "fr")).toBe("\u221215\u202f000 XTS");
    expect(ecartAffiche(54000, "XTS", "en")).toBe("+54,000 XTS");
    expect(ecartAffiche(-400.5, "XTS", "en")).toBe("\u2212400.5 XTS");
    expect(ecartAffiche(0, "XTS", "fr")).toBe("0 XTS");
    expect(ecartAffiche(null, "XTS", "fr")).toBe("Non évalué");
    expect(ecartAffiche(12, null, "en")).toBe("Not evaluated");
  });

  it("résumés pliés : cadre, sources, scénarios, comparaison avec l'écart total", () => {
    expect(resumeCadre(ancienne, null, "fr")).toBe("XTS · 01.01.2027 · autonome");
    expect(resumeCadre(etude([], null), null, "en")).toBe("currency not declared · 01/01/2027 · standalone");
    expect(resumeCadre({ ...ancienne, rattachement: { type: "projet", projectId: "p-9" } }, "P118", "fr")).toBe("XTS · 01.01.2027 · projet P118");
    expect(resumeSources([source("a", true), source("b", false), source("c", true)], "fr")).toBe("3 sources · 1 indisponible aujourd’hui");
    expect(resumeSources([], "en")).toBe("no source");
    expect(resumeScenarios(ancienne, "fr")).toBe("1 scénario · 3 postes");
    const c = comparerRevisions(ancienne, actuelle);
    expect(resumeComparaison(c, "fr")).toBe("3 postes changent · 1 inchangé · écart +39\u202f400 XTS");
    expect(resumeComparaison(c, "en")).toBe("3 items change · 1 unchanged · difference +39,400 XTS");
    expect(resumeComparaison(comparerRevisions(ancienne, ancienne), "fr")).toBe("Identique à la révision actuelle");
    // Devise différente : « Non comparable » en premier avec la raison, aucun écart chiffré, jamais converti.
    expect(resumeComparaison(comparerRevisions(ancienne, etude(actuelle.scenarios, "XXX")), "fr"))
      .toBe("Non comparable, conventions différentes : devise · 4 postes changent · 0 inchangé");
  });

  it("« Identique » seulement si tout le document l'est ; sinon ce qui change hors postes est dit", () => {
    const meme = (e: Partial<EtudeEconomique>) => resumeComparaison(comparerRevisions(ancienne, { ...ancienne, ...e }), "fr");
    expect(meme({ question: "Autre question", perimetre: "Autre périmètre" }))
      .toBe("Aucun écart sur les conventions, les sources et les postes · Autres changements : cadre de l’étude");
    expect(meme({ scenarios: ancienne.scenarios.map((s) => ({ ...s, nom: "Variante nord" })) }))
      .toBe("Aucun écart sur les conventions, les sources et les postes · Autres changements : noms ou hypothèses des scénarios");
    expect(resumeComparaison(comparerRevisions(ancienne, { ...actuelle, usage: "Arbitrage" }), "en"))
      .toBe("3 items change · 1 unchanged · difference +39,400 XTS · Other changes: study framework");
    expect(meme({})).toBe("Identique à la révision actuelle");
  });

  it("changements sans effet sur les montants : jamais « Identique », toujours « Autres changements »", () => {
    const sourcee = etude([scenario("A", [unitaire("p1", 1200, 420), forfait("p2", 310000)])]);
    const r: EtudeEconomique = {
      ...sourcee, sources: [{ id: "s1", revision: "v1", titre: "Source de test" }],
      scenarios: sourcee.scenarios.map((s) => ({ ...s, postes: s.postes.map((p) => (p.id === "p1" ? {
        ...p, perimetre: "Lot 1", metre: { origine: "planche.f11" as const, modele: { origine: "planche" as const, id: "m1", revision: 3 }, ligne: "l1", grandeur: "faces" as const },
      } : p)) })),
    };
    const p1 = (f: (p: PosteEconomique) => PosteEconomique): EtudeEconomique =>
      ({ ...r, scenarios: r.scenarios.map((s) => ({ ...s, postes: s.postes.map((p) => (p.id === "p1" ? f(p) : p)) })) });
    const v = r.scenarios[0]!.postes[0]!.valorisation;
    if (v.mode !== "unitaire" || v.prixUnitaire.etat !== "hypothese") throw new Error("p1 unitaire en hypothèse");
    const prix = v.prixUnitaire;
    const postes = "Autres changements : libellés, périmètres ou justifications des postes";
    const cas: [string, EtudeEconomique, string][] = [
      ["libellé", p1((p) => ({ ...p, libelle: "Autre libellé" })), postes],
      ["périmètre", p1((p) => ({ ...p, perimetre: "Lot 2" })), postes],
      ["justification", p1((p) => ({ ...p, valorisation: { ...v, prixUnitaire: { ...prix, justification: "Autre justification" } } })), postes],
      ["lien de métré", p1(({ metre: _m, ...p }) => p), postes],
      ["titre de source", { ...r, sources: [{ id: "s1", revision: "v1", titre: "Autre titre" }] }, "Autres changements : fiches des sources"],
      ["compteur", { ...r, scenarios: r.scenarios.map((s) => ({ ...s, revision: 2 })) }, "Autres changements : compteur de révision d’un scénario"],
      ["ordre", { ...r, scenarios: r.scenarios.map((s) => ({ ...s, postes: [...s.postes].reverse() })) }, "Autres changements : ordre des éléments"],
      ["question et ordre", { ...r, question: "Autre", scenarios: r.scenarios.map((s) => ({ ...s, postes: [...s.postes].reverse() })) },
        "Aucun écart sur les conventions, les sources et les postes · Autres changements : cadre de l’étude"],
    ];
    for (const [nom, apres, attendu] of cas) {
      expect([nom, resumeComparaison(comparerRevisions(r, apres), "fr")]).toEqual([nom, attendu]);
    }
    // Hypothèse remplacée par un prix sourcé de même montant : l'origine du prix change, jamais « Identique ».
    const sourcePrix = p1((p) => ({ ...p, valorisation: { ...v, prixUnitaire: { etat: "observee", valeur: prix.valeur, unite: prix.unite, source: { id: "s1", revision: "v1" } } } }));
    expect(resumeComparaison(comparerRevisions(r, sourcePrix), "fr")).not.toBe(TEXTES_REVISION_STUDIO06.fr.identique);
    expect(resumeComparaison(comparerRevisions(r, p1((p) => ({ ...p, libelle: "Other label" }))), "en"))
      .toBe("Other changes: item labels, scopes or justifications");
  });

  it("hors taxes contre toutes taxes comprises, montants courants contre constants, autre date : aucun écart chiffré", () => {
    for (const conventions of [{ taxes: "toutes-taxes-comprises" }, { montants: "date-reference" }, { dateReference: "2027-06-30" }] as const) {
      const c = comparerRevisions(ancienne, { ...actuelle, conventions: { ...actuelle.conventions, ...conventions } });
      const resume = resumeComparaison(c, "fr");
      expect(resume).toMatch(/^Non comparable, conventions différentes : (taxes|montants courants ou constants|date de référence) · 3 postes changent · 1 inchangé$/);
      expect(resume).not.toMatch(/\d{2}/);
      expect(ecartRevision(54000, c, "fr")).toBe("Non comparable");
      expect(ecartRevision(54000, c, "en")).toBe("Not comparable");
    }
    expect(ecartRevision(54000, comparerRevisions(ancienne, actuelle), "fr")).toBe("+54\u202f000 XTS");
  });

  it("plusieurs scénarios qui changent : l'écart de chacun, nommé", () => {
    const deux = (e: EtudeEconomique, pu: number) => ({ ...e, scenarios: [...e.scenarios, scenario("B", [unitaire("q1", 2, pu)])] });
    expect(resumeComparaison(comparerRevisions(deux(ancienne, 3), deux(actuelle, 4)), "fr"))
      .toBe("4 postes changent · 1 inchangé · écart Variante A +39\u202f400 XTS, Variante B +2 XTS");
  });

  it("origines d'écart dites pour deux révisions, valeurs de-à sans flèche", () => {
    const c = comparerRevisions(ancienne, actuelle);
    const a = c.scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    const textes = a.comparaison.postes.map((p) => p.origines.map((o) => origineRevision(o, 4, "fr").texte));
    expect(textes).toEqual([["Prix unitaire : de 420 à 465 XTS/m³"], ["Montant : de 310\u202f000 à 295\u202f000 XTS"], ["présent seulement dans la révision actuelle"]]);
    expect(origineRevision({ code: "present-reference-seulement" }, 4, "en")).toEqual({ texte: "present only in revision 4", traduire: false });
    expect(origineRevision({ code: "calendrier" }, 4, "en")).toEqual({ texte: "Calendrier différent", traduire: true });
    expect(textes.flat().join(" ")).not.toMatch(/[→←]/);
  });

  it("conventions : date dans le format de la langue, valeur absente dite « non déclaré »", () => {
    expect(valeurConvention("dateReference", "2027-01-01", "en")).toBe("01/01/2027");
    expect(valeurConvention("horizon", null, "fr")).toBe("non déclaré");
    expect(valeurConvention("horizon", 1200, "fr")).toBe("1\u202f200 périodes");
    expect(valeurConvention("taxes", "hors-taxes", "en")).toBe("excluding taxes");
    expect(valeurConvention("pas", "annee", "fr")).toBe("année");
    expect(valeurConvention("devise", "XTS", "fr")).toBe("XTS");
    expect(formatsNombres("en").nombre(1200.5)).toBe("1,200.5");
  });
});

describe("Studio 06 · accords des nombres, sans « (s) »", () => {
  it("1 scénario · 1 poste ; 0 au singulier en français, au pluriel en anglais", () => {
    const un = { ...ancienne, scenarios: [{ ...ancienne.scenarios[0]!, postes: ancienne.scenarios[0]!.postes.slice(0, 1) }] };
    expect(resumeScenarios(un, "fr")).toBe("1 scénario · 1 poste");
    expect(resumeScenarios(un, "en")).toBe("1 scenario · 1 item");
    expect(resumeScenarios({ ...ancienne, scenarios: [] }, "fr")).toBe("0 scénario · 0 poste");
    expect(resumeScenarios({ ...ancienne, scenarios: [] }, "en")).toBe("0 scenarios · 0 items");
    expect(resumeSources([source("a", false), source("b", false)], "fr")).toBe("2 sources · 2 indisponibles aujourd’hui");
    expect(accorder(TEXTES_CHIFFRES_STUDIO06.fr.postesValorises, 2, "fr")).toBe("2 postes valorisés");
    expect(accorder(TEXTES_REVISION_STUDIO06.en.inchanges, 1, "en")).toBe("1 unchanged item");
    const textes = JSON.stringify([TEXTES_REVISION_STUDIO06, TEXTES_CHIFFRES_STUDIO06]);
    expect(textes).not.toContain("(s)");
  });
});

describe("Studio 06 · révisions : panneau de lecture", () => {
  const lue: RevisionLue = {
    revision: 4, enregistreLe: "2026-12-12T09:30:00Z", etude: { ...ancienne, sources: [{ id: "a", revision: "v1" }, { id: "b", revision: "v1" }] },
    sources: [source("a", true), source("b", false)], projet: null, actuelle: { revision: 7, etude: actuelle },
  };
  const rendre = (consultation: Parameters<typeof RevisionConsultee>[0]["consultation"]) =>
    renderToStaticMarkup(createElement(RevisionConsultee, { consultation, fermer: vi.fn() }));

  it("texte seul : aucun champ de saisie, sections pliées par défaut, écart neutre", () => {
    const html = rendre({ etat: "ouverte", lue });
    expect(html).not.toMatch(/<(input|select|textarea)\b/);
    expect(html.match(/<details class="as-section-pliee">/g)).toHaveLength(4);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(html).toContain("Révision 4 du 12.12.2026 à 10 h 30 · lecture seule");
    expect(html).toContain("Révision actuelle : 7. Rien ici ne modifie l’étude.");
    expect(html).toContain("3 postes changent · 1 inchangé · écart +39\u202f400 XTS");
    expect(html).toContain('data-studio-revision-ecart-poste="p1"');
    expect(html).toContain('<span translate="no" class="studio-economie-revision-ecart">+54\u202f000 XTS</span>');
    expect(html).toContain('data-disponible="non"');
    // Le panneau ne connaît que « Fermer » ; la reprise est une action passée par le parent.
    expect(html.match(/<button\b/g)).toHaveLength(1);
  });

  it("sources nommées par leur titre et leur fournisseur, jamais par une empreinte", () => {
    const empreinte = "e".repeat(64);
    const autre = "f".repeat(64);
    const avecSources: RevisionLue = {
      ...lue,
      etude: { ...ancienne, sources: [{ id: "a", revision: empreinte }] },
      sources: [{ ...source("a", true), revision: empreinte, fournisseur: "Fournisseur de test", version: "Édition 2" }],
      actuelle: { revision: 7, etude: { ...actuelle, sources: [{ id: "a", revision: autre }] } },
    };
    const html = rendre({ etat: "ouverte", lue: avecSources });
    expect(html).toContain("Source a<small> · Fournisseur de test, Édition 2</small>");
    expect(html).toContain("Source a : version changée");
    expect(html).not.toMatch(/[0-9a-f]{64}/);
  });

  it("révisions non comparables : la raison au-dessus des écarts, chaque écart dit « Non comparable »", () => {
    const html = rendre({ etat: "ouverte", lue: { ...lue, actuelle: { revision: 7, etude: { ...actuelle, conventions: { ...actuelle.conventions, taxes: "toutes-taxes-comprises" } } } } });
    expect(html).toContain('<p data-studio-revision-non-comparable="true">Non comparable, conventions différentes : taxes</p>');
    expect(html).toContain('<span translate="no" class="studio-economie-revision-ecart">Non comparable</span>');
    expect(html).not.toContain("+54\u202f000");
    expect(html).toContain("Total de « Variante A » : Non comparable");
  });

  it("lecture en cours et révision illisible : un message, et Fermer", () => {
    expect(rendre({ etat: "lecture", revision: 4 })).toContain("Lecture de la révision…");
    const erreur = rendre({ etat: "erreur", revision: 4 });
    expect(erreur).toContain('role="alert"');
    expect(erreur).toContain("Révision indisponible.");
    expect(rendre({ etat: "fermee" })).toBe("");
  });

  it("chaque texte fixe a sa traduction anglaise ; les textes chiffrés ont leur version anglaise", () => {
    const t = new Traducteur(dico as Record<string, string>);
    for (const texte of [...Object.values(MESSAGES_REVISION), "Consulter la révision 4"]) expect(t.traduire(texte), texte).not.toBeNull();
    const cles = (o: object) => Object.keys(o).sort();
    expect(cles(TEXTES_REVISION_STUDIO06.en)).toEqual(cles(TEXTES_REVISION_STUDIO06.fr));
  });
});

describe("Studio 06 · révisions : repartir d'une révision passée", () => {
  it("modifications non enregistrées : l'empreinte de l'éditeur change dès qu'un champ ou un poste change", async () => {
    const { empreinteEditeur } = await import("./CadrerEtude");
    const { diagnosticVide } = await import("@parcours/domain-model");
    const { nouvelleSaisieCadre } = await import("./cadre-etude");
    const saisie = { ...nouvelleSaisieCadre(), question: "Comparer", perimetre: "Test" };
    const base = empreinteEditeur(saisie, [], ancienne.scenarios, [], diagnosticVide());
    expect(empreinteEditeur({ ...saisie }, [], structuredClone(ancienne.scenarios), [], diagnosticVide())).toBe(base);
    expect(empreinteEditeur({ ...saisie, question: "Comparer encore" }, [], ancienne.scenarios, [], diagnosticVide())).not.toBe(base);
    expect(empreinteEditeur(saisie, [], actuelle.scenarios, [], diagnosticVide())).not.toBe(base);
    expect(empreinteEditeur(saisie, [source("s1", true)], ancienne.scenarios, [], diagnosticVide())).not.toBe(base);
  });

  it("refus du serveur : un texte par cause, aucune révision créée", async () => {
    const { texteRefusReprise } = await import("./CadrerEtude");
    const { ApiError } = await import("../../../../lib/api");
    const { MESSAGES_CADRE } = await import("./messages");
    const M = MESSAGES_REVISION;
    expect(texteRefusReprise(new ApiError(409, "revision_conflict"))).toBe(MESSAGES_CADRE.conflit);
    expect(texteRefusReprise(new ApiError(422, "source_reference_unavailable"))).toBe(M.refusSource);
    expect(texteRefusReprise(new ApiError(422, "project_not_accessible"))).toBe(M.refusProjet);
    expect(texteRefusReprise(new ApiError(422, "invalid_study"))).toBe(M.refusRegles);
    expect(texteRefusReprise(new ApiError(422, "indicator_differs_from_source", "Raison du serveur."))).toBe("Raison du serveur.");
    expect(texteRefusReprise(new ApiError(422, "indicator_differs_from_source"))).toBe(M.refusRegles);
    for (const t of [M.refusSource, M.refusProjet, M.refusRegles, M.echecReprise, M.modifications, M.nonVisible, M.resultatInconnu]) expect(t).toMatch(/révision/);
    for (const t of [M.echecReprise, M.repriseEnCours, M.repartir, M.confirmer, M.renoncer, M.modifications, M.nonVisible, M.resultatInconnu, M.reessayer, M.relire, M.relectureEnCours]) {
      expect(new Traducteur(dico as Record<string, string>).traduire(t)).not.toBe(t);
    }
  });

  it("réponse perdue : issue inconnue, jamais « aucune révision créée » ; l'état relu au serveur décide", async () => {
    const { texteRefusReprise, issueRelue } = await import("./CadrerEtude");
    const { ApiError } = await import("../../../../lib/api");
    const M = MESSAGES_REVISION;
    // Pas de réponse, ou panne du serveur : l'issue est inconnue, aucun texte n'affirme quoi que ce soit.
    expect(texteRefusReprise(new Error("réseau"))).toBeNull();
    expect(texteRefusReprise(new ApiError(0, "network_error"))).toBeNull();
    expect(texteRefusReprise(new ApiError(502, "bad_gateway"))).toBeNull();
    expect(M.resultatInconnu).not.toMatch(/aucune révision/);
    expect(M.nonVisible).toMatch(/^Résultat inconnu .*peut encore arriver/);
    // Étude relue : tête inchangée, rien n'est visible pour l'instant ; une révision de plus qui reprend la 1, créée ; sinon une autre.
    const liste = (...r: [number, number | null][]) => r.map(([revision, reprise_de]) => ({ revision, enregistre_le: "2026-12-22T10:00:00Z", reprise_de }));
    expect(issueRelue(3, 1, { revision: 3, revisions: liste([3, null], [2, null], [1, null]) })).toBe("non-visible");
    expect(issueRelue(3, 1, { revision: 4, revisions: liste([4, 1], [3, null], [2, null], [1, null]) })).toBe("creee");
    expect(issueRelue(3, 1, { revision: 4, revisions: liste([4, null], [3, null]) })).toBe("autre");
    expect(issueRelue(3, 1, { revision: 4, revisions: liste([4, 2], [3, null]) })).toBe("autre");
    expect(issueRelue(3, 1, { revision: 5, revisions: liste([5, 1], [4, null]) })).toBe("autre");
  });

  it("bouton secondaire « Repartir de cette révision », sans requête au rendu ; la liste dit « reprise de la révision N »", async () => {
    const { RepartirDeRevision } = await import("./RevisionConsultee");
    const { ColonneEtudes } = await import("./CadrerEtude");
    const repartir = vi.fn();
    const html = renderToStaticMarkup(createElement(RepartirDeRevision, { revision: 2, actuelle: 4, modifiee: false, occupe: false, repartir }));
    expect(html).toContain('data-studio-revision-repartir="2"');
    expect(html).toContain("Repartir de cette révision");
    expect(html).not.toContain("studio-bouton-principal");
    expect(repartir).not.toHaveBeenCalled();
    expect(gabaritTexte(TEXTES_REVISION_STUDIO06.fr.confirmation, 4, 5, 2)).toBe("La révision 4 est gardée ; une révision 5 reprendra le contenu de la révision 2.");
    expect(gabaritTexte(TEXTES_REVISION_STUDIO06.en.confirmation, 4, 5, 2)).toBe("Revision 4 is kept; a revision 5 will take the content of revision 2.");
    const colonne = renderToStaticMarkup(createElement(ColonneEtudes, {
      liste: { etat: "prete", etudes: [] }, occupe: false, ouvrir: () => undefined, consulter: () => undefined, consultee: null,
      ouverte: { id: "e", revision: 3, projet: null, revisions: [
        { revision: 3, enregistre_le: "2026-12-22T09:00:00Z", reprise_de: 1 },
        { revision: 2, enregistre_le: "2026-12-21T09:00:00Z", reprise_de: null },
        { revision: 1, enregistre_le: "2026-12-20T09:00:00Z" },
      ] },
    }));
    expect(colonne).toContain('<small translate="no" data-studio-revision-reprise-de="1">reprise de la révision 1</small>');
    expect(colonne.match(/data-studio-revision-reprise-de/g)).toHaveLength(1);
  });
});

function gabaritTexte(modele: string, ...v: number[]) { return modele.replace(/\{(\d)\}/g, (_, i: string) => String(v[Number(i)])); }
