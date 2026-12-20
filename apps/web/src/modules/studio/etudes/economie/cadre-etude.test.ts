import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { conventionsNonDeclarees, documentDeSaisie, nouvelleSaisieCadre, saisieDeDocument, type SaisieCadre } from "./cadre-etude";
import { ColonneEtudes, FormulaireCadre } from "./CadrerEtude";
import PageAnalyseEconomique from "./AnalyseEconomique";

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
    const html = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: nouvelleSaisieCadre(), modifier: vi.fn() }));
    expect(html).toContain("Vous (compte connecté)");
    expect(html).toContain("Étude autonome, sans projet");
    expect(html).toContain('data-etat="manquantes"');
    expect(html).toContain("Conventions non déclarées :");
    const complet = renderToStaticMarkup(createElement(FormulaireCadre, { saisie: remplie, modifier: vi.fn() }));
    expect(complet).toContain("Toutes les conventions requises sont déclarées.");
  });

  it("liste les études du compte et les révisions de l'étude ouverte", () => {
    const html = renderToStaticMarkup(createElement(ColonneEtudes, {
      liste: { etat: "prete", etudes: [{ id: "7", revision: 2, question: "Comparer", enregistre_le: "2026-12-20T21:41:00Z" }] },
      ouverte: { id: "7", revision: 2, revisions: [{ revision: 2, enregistre_le: "2026-12-20T21:41:00Z" }, { revision: 1, enregistre_le: "2026-12-20T21:30:00Z" }] },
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
