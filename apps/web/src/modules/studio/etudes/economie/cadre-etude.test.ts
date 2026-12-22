import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  conventionsNonDeclarees, documentDeSaisie, nouvelleSaisieCadre, projetsRattachables, revisionDuRattachement, saisieDeDocument, type SaisieCadre,
} from "./cadre-etude";
import { ColonneEtudes, ConflitEnregistrement, FormulaireCadre, type Rattachement } from "./CadrerEtude";
import PageAnalyseEconomique from "./AnalyseEconomique";

const autonome: Rattachement = { choix: { etat: "ferme" }, enregistre: null, refus: false, proposer: () => undefined, rester: () => undefined };

const remplie: SaisieCadre = {
  ...nouvelleSaisieCadre(), question: "Comparer deux programmes", perimetre: "Investissement initial", devise: "xts",
  dateReference: "20.12.2026", taxes: "hors-taxes", montants: "courants",
};

describe("ECO-L01 : onglet Cadrer", () => {
  it("ouvre une étude vide, sans aucune convention choisie à la place de l'auteur", () => {
    const vide = nouvelleSaisieCadre();
    expect(Object.values(vide).every((v) => v === "")).toBe(true);
    expect(conventionsNonDeclarees(vide)).toEqual(["devise", "date de référence", "traitement des taxes", "montants"]);
    expect(documentDeSaisie(vide)).toEqual({ ok: false, motif: "Renseignez la question et le périmètre pour enregistrer l’étude." });
  });

  it("produit un document autonome, conventions vides à null, et le relit à l'identique", () => {
    const doc = documentDeSaisie(remplie);
    expect(doc.ok).toBe(true);
    if (!doc.ok) return;
    expect(doc.etude).toMatchObject({
      format: "studio06.etude-economique/1", rattachement: { type: "autonome" }, usage: null, sources: [], scenarios: [],
      conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
    });
    expect(saisieDeDocument(doc.etude)).toEqual({ ...remplie, devise: "XTS" });
    expect(conventionsNonDeclarees(remplie)).toEqual([]);
  });

  it("lit et affiche la date au format de la langue, et refuse une date inexistante", () => {
    expect(documentDeSaisie({ ...remplie, dateReference: "20/12/2026" }, "en")).toMatchObject({ ok: true, etude: { conventions: { dateReference: "2026-12-20" } } });
    expect(documentDeSaisie({ ...remplie, dateReference: "20/12/2026" }, "fr")).toMatchObject({ ok: false, motif: "La date de référence doit s’écrire JJ.MM.AAAA, ou rester vide." });
    expect(documentDeSaisie({ ...remplie, dateReference: "31.02.2026" }).ok).toBe(false);
    const doc = documentDeSaisie(remplie);
    expect(doc.ok && saisieDeDocument(doc.etude, "en").dateReference).toBe("20/12/2026");
    expect(conventionsNonDeclarees({ ...remplie, dateReference: "2026" })).toEqual([]);
  });

  it("refuse une devise ou un horizon mal formés avec leur motif", () => {
    expect(documentDeSaisie({ ...remplie, devise: "EU" })).toMatchObject({ ok: false, motif: "La devise doit être un code à trois lettres, ou rester vide." });
    expect(documentDeSaisie({ ...remplie, horizon: "2,5" })).toMatchObject({ ok: false, motif: "L’horizon doit être un nombre entier de périodes, ou rester vide." });
    expect(documentDeSaisie({ ...remplie, horizon: "0" }).ok).toBe(false);
    expect(documentDeSaisie({ ...remplie, horizon: "12" })).toMatchObject({ ok: true, etude: { conventions: { horizon: 12 } } });
  });

  it("affiche responsable et rattachement en lecture seule et l'avis des conventions manquantes", () => {
    const html = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: nouvelleSaisieCadre(), modifier: vi.fn(), rattachement: autonome }));
    expect(html).toContain("Vous (compte connecté)");
    expect(html).toContain("Étude autonome, sans projet");
    expect(html).toContain('data-etat="manquantes"');
    expect(html).toContain("Conventions non déclarées :");
    const complet = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: remplie, modifier: vi.fn(), rattachement: autonome }));
    expect(complet).toContain("Toutes les conventions requises sont déclarées.");
  });

  it("ECO-L08d : rattachement proposé à la demande, choix annoncé définitif, rattachement relu en lecture, refus", () => {
    const html = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: nouvelleSaisieCadre(), modifier: vi.fn(), rattachement: autonome }));
    expect(html).toContain("data-studio-rattachement-proposer");
    expect(html).toContain("Le projet n’est lu qu’à votre demande.");
    const liste = { ...autonome, choix: { etat: "liste" as const, projets: [{ id: "p1", code: "R-01", nom: "Maison de recette" }] } };
    const choix = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: { ...remplie, projet: "p1" }, modifier: vi.fn(), rattachement: liste }));
    expect(choix).toContain("À l’enregistrement, l’étude sera rattachée au projet R-01, Maison de recette. Ce rattachement ne pourra plus changer.");
    const refus = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: { ...remplie, projet: "p1" }, modifier: vi.fn(), rattachement: { ...liste, refus: true } }));
    expect(refus).toContain("data-studio-rattachement-refus");
    expect(refus).not.toContain("data-studio-rattachement-avis");
    const lue = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: { ...remplie, projet: "p1" }, modifier: vi.fn(),
      rattachement: { ...autonome, enregistre: { id: "p1", code: "R-01", nom: "Maison de recette", revision: 3 } } }));
    expect(lue).toContain("Projet R-01, Maison de recette");
    expect(lue).toContain("Rattachement définitif, enregistré à la révision 3.");
    expect(lue).not.toContain("data-studio-rattachement-projet");
  });

  it("ECO-L08d : document rattaché, projets modifiables seuls, première révision rattachée trouvée par dichotomie", async () => {
    const r = documentDeSaisie({ ...remplie, projet: "p1" });
    expect(r).toMatchObject({ ok: true, etude: { rattachement: { type: "projet", projectId: "p1" } } });
    if (r.ok) expect(saisieDeDocument(r.etude).projet).toBe("p1");
    expect(projetsRattachables([
      { id: "a", code: "A", name: "Propre", role: "proprietaire" }, { id: "b", code: "B", name: "Édité", role: "editeur" },
      { id: "c", code: "C", name: "Lu", role: "lecteur" }, { id: 4, code: "D", name: "Mal formé", role: "editeur" },
    ])).toEqual([{ id: "a", code: "A", nom: "Propre" }, { id: "b", code: "B", nom: "Édité" }]);
    const lues: number[] = [];
    expect(await revisionDuRattachement(9, async (n) => { lues.push(n); return n >= 6; })).toBe(6);
    expect(lues.length).toBeLessThanOrEqual(4);
    expect(await revisionDuRattachement(1, async () => true)).toBe(1);
  });

  it("L08c : garde le rattachement transmis de l'étude ouverte", () => {
    expect(documentDeSaisie(remplie, "fr", [], [], [], null, { type: "projet", projectId: "p1" }))
      .toMatchObject({ ok: true, etude: { rattachement: { type: "projet", projectId: "p1" } } });
  });

  it("liste les études du compte et les révisions de l'étude ouverte", () => {
    const html = renderToStaticMarkup(createElement(ColonneEtudes, {
      liste: { etat: "prete", etudes: [{ id: "7", revision: 2, question: "Comparer", enregistre_le: "2026-12-20T21:41:00Z" }] },
      ouverte: { id: "7", revision: 2, projet: null, revisions: [{ revision: 2, enregistre_le: "2026-12-20T21:41:00Z" }, { revision: 1, enregistre_le: "2026-12-20T21:30:00Z" }] },
      occupe: false, ouvrir: vi.fn(),
    }));
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("Modifiée le 20.12.2026 à 22 h 41");
    expect(html).toContain("Révision 2");
    expect(html).toContain("enregistrée le 20.12.2026 à 22 h 30");
    expect(renderToStaticMarkup(createElement(ColonneEtudes, { liste: { etat: "prete", etudes: [] }, ouverte: null, occupe: false, ouvrir: vi.fn() })))
      .toContain("Aucune étude enregistrée pour ce compte.");
  });

  it("ouvre la page sur Cadrer en session temporaire, Analyser masqué", () => {
    const html = renderToStaticMarkup(createElement(PageAnalyseEconomique));
    expect(html).toContain("Session temporaire : rien n’est enregistré");
    expect(html).toMatch(/aria-selected="true"[^>]*data-studio-economie-onglet="cadrer"/);
    expect(html).toMatch(/id="studio-economie-panneau-analyser"[^>]*hidden=""/);
    expect(html).toContain("Enregistrer l’étude");
  });
});

describe("Saisie gardée · conflit d'enregistrement", () => {
  const rendre = (parties: ("saisie" | "sources" | "scenarios" | "sensibilites" | "diagnostic")[], enregistreLe: string | null = "2026-12-22T11:45:00Z") =>
    renderToStaticMarkup(createElement(ConflitEnregistrement, { conflit: { revision: 7, enregistreLe, parties }, reprendre: vi.fn(), remplacer: vi.fn() }));
  it("dit la révision, l'heure suisse, l'origine et les sections touchées, puis les deux choix", () => {
    const html = rendre(["saisie", "sources"]);
    expect(html).toContain("Conflit d’enregistrement");
    expect(html).toContain("Révision 7, enregistrée le 22.12.2026 à 12 h 45 par vous, depuis un autre onglet ou un autre appareil.");
    expect(html).toContain("Sections modifiées : cadre de l’étude, sources");
    expect(html).toContain("Reprendre l’autre version");
    expect(html).toContain("Garder ma saisie");
    expect(html).toMatch(/translate="no" data-studio-conflit-detail/);
    expect(html).toContain("L’autre révision reste dans la liste des révisions.");
  });
  it("sans date relue ni section différente, ne l'invente pas", () => {
    const html = rendre([], null);
    expect(html).toContain("Révision 7, enregistrée par vous, depuis un autre onglet ou un autre appareil.");
    expect(html).toContain("Aucune section ne diffère de votre lecture.");
  });
  it("étude rattachée entre-temps à un projet : le dit, sans la donnée hors traduction", () => {
    const html = renderToStaticMarkup(createElement(ConflitEnregistrement, {
      conflit: { revision: 3, enregistreLe: null, parties: ["saisie"], rattacheA: "R-01, Maison de recette" }, reprendre: vi.fn(), remplacer: vi.fn(),
    }));
    expect(html).toContain('<p translate="no" data-studio-conflit-rattachement="true">Étude rattachée entre-temps au projet R-01, Maison de recette. Votre saisie y restera rattachée.</p>');
    expect(rendre(["saisie"])).not.toContain("data-studio-conflit-rattachement");
  });
});
