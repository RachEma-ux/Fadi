import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PosteEconomique, ScenarioEconomique } from "@parcours/domain-model";
import { documentDeSaisie, nouvelleSaisieCadre } from "./cadre-etude";
import { EstimationEtude } from "./EstimationEtude";
import {
  avecPoste, echeancierDeSaisie, identifiantLibre, totalParts, nouveauPoste, nouveauScenario, posteDeSaisie, saisieDePoste, sansPoste, sourcesOrphelines,
} from "./estimation";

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
