import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ScenarioEconomique } from "@parcours/domain-model";
import dicoEn from "../../../../lib/i18n/en.json";
import { definirTraducteurInterface } from "../../../../lib/i18n";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { EstimationEtude } from "./EstimationEtude";
import { avecPoste, ligneAffichee, nouveauPoste, nouveauScenario, posteDeSaisie } from "./estimation";
import { motifRefus } from "./comparaison";

/**
 * Revue G1 (suite #881, P3 de littéralité) : en anglais, un libellé saisi (« Dalle 1,2 ») qui entre dans un texte de
 * l'interface garde sa virgule une fois la page traduite. Le rendu réel d'Estimation passe ici par la même règle que le
 * traducteur du DOM (`dom.ts` : chaque nœud texte relu par `Traducteur.traduire`, sauf sous `translate="no"`).
 */
vi.mock("../../../../lib/i18n", async (origine) => ({ ...(await origine<typeof import("../../../../lib/i18n")>()), LANGUE: "en" }));

const dico = dicoEn as Record<string, string>;
beforeAll(() => definirTraducteurInterface(new Traducteur(dico)));
afterAll(() => definirTraducteurInterface(null));

const VIDES = new Set(["br", "hr", "img", "input", "meta", "link", "col", "source", "wbr"]);
const ENTITES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };

/** Texte visible du balisage après la traduction de la page : chaque nœud texte hors `translate="no"` est retraduit. */
function apresTraductionDeLaPage(html: string, t: Traducteur): string {
  const pile: boolean[] = [];
  let sortie = "";
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z0-9]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      const texte = m[5].replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (e) => ENTITES[e] ?? e);
      sortie += pile.some(Boolean) ? texte : t.traduire(texte);
    } else if (m[2] !== undefined) {
      const balise = m[2].toLowerCase();
      if (m[1] === "/") pile.pop();
      else if (m[4] !== "/" && !VIDES.has(balise)) pile.push(/\btranslate="no"/.test(m[3] ?? ""));
    }
    sortie += m[2] !== undefined ? " " : "";
  }
  return sortie.replace(/\s+/g, " ");
}

const hyp = (valeur: string, unite: string) => ({ etat: "hypothese" as const, valeur, unite, justification: "Saisie de recette", source: "", motif: "" });
function scenario(): ScenarioEconomique {
  let s = nouveauScenario([]);
  const poste = (id: string, extra: Partial<ReturnType<typeof nouveauPoste>>) => {
    const r = posteDeSaisie({ ...nouveauPoste(id), categorie: "investissement", ...extra }, []);
    if (!r.ok) throw new Error(r.motif);
    return r.poste;
  };
  s = avecPoste(s, poste("p1", { libelle: "Travaux", quantite: hyp("10", "m2"), prix: hyp("20", "XTS/m2") }));
  s = avecPoste(s, poste("p4", { libelle: "Dalle 1,2", mode: "forfait", montant: hyp("5", "xts"), relation: "exclu", motifExclusion: "Dalle 1,2" }));
  return s;
}

describe("revue G1 : la valeur saisie échappe au traducteur de la page", () => {
  it("le traducteur de la page altérerait la virgule d'un texte non protégé (témoin du risque)", () => {
    expect(new Traducteur(dico).traduire("Exclu : Dalle 1,2")).toContain("1.2");
  });

  it("Estimation en anglais : Montant et Couverture du poste exclu gardent « Dalle 1,2 », préfixe anglais compris", () => {
    const html = renderToStaticMarkup(createElement(EstimationEtude, { scenarios: [scenario()], modifier: vi.fn(), sources: [], devise: "XTS" }));
    const visible = apresTraductionDeLaPage(html, new Traducteur(dico));
    expect(html).toContain("data-studio-poste-hors-total");
    expect(html).toContain("data-studio-poste-couverture");
    expect(visible.match(/Excluded: Dalle 1,2/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(visible).not.toContain("Dalle 1.2");
    expect(visible).not.toContain("Exclu : ");
  });

  it("ligneAffichee : gabarit localisé, valeur posée une seule fois", () => {
    expect(ligneAffichee({ etat: "exclu", motif: "Dalle 1,2 {0} $&" } as never, "exclu")).toEqual({ etat: "hors-total", texte: "Excluded: Dalle 1,2 {0} $&" });
  });

  it("Comparer : le refus d'unité porte les unités saisies telles quelles et se rend hors traduction", () => {
    const m = motifRefus({ code: "unite-differente", declaree: "Dalle 1,2", actuelle: "m2" } as never, "en", String);
    expect(m.chiffre).toBe(true);
    expect(m.texte).toContain("from Dalle 1,2 to m2");
    const html = renderToStaticMarkup(createElement("p", { translate: m.chiffre ? "no" : undefined }, m.texte));
    expect(apresTraductionDeLaPage(html, new Traducteur(dico))).toContain("from Dalle 1,2 to m2");
  });
});
