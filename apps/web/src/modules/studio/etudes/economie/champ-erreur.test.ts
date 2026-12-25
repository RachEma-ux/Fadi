import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { nouvelleSaisieCadre } from "./cadre-etude";
import { FormulaireCadre, type Rattachement } from "./CadrerEtude";
import { CHAMPS_ERREUR, champDuCadre } from "./champ-erreur";
import { FournisseurSections, useSectionsEtude } from "./sections-etude";

const remplie = { ...nouvelleSaisieCadre(), question: "Comparer deux variantes", perimetre: "Test" };
const autonome: Rattachement = { choix: { etat: "ferme" }, enregistre: null, refus: false, proposer: vi.fn(), rester: vi.fn() };

describe("Studio 06 · sections pliables : champ en cause d'un enregistrement refusé", () => {
  it("le champ de Cadrer suit l'ordre des refus : question, périmètre, date, devise, horizon", () => {
    expect(champDuCadre(nouvelleSaisieCadre(), "fr")).toBe(CHAMPS_ERREUR.question);
    expect(champDuCadre({ ...remplie, perimetre: " " }, "fr")).toBe(CHAMPS_ERREUR.perimetre);
    expect(champDuCadre({ ...remplie, dateReference: "32.13.2026" }, "fr")).toBe(CHAMPS_ERREUR.date);
    expect(champDuCadre({ ...remplie, devise: "xt" }, "fr")).toBe(CHAMPS_ERREUR.devise);
    expect(champDuCadre({ ...remplie, horizon: "2,5" }, "fr")).toBe(CHAMPS_ERREUR.horizon);
    expect(champDuCadre(remplie, "fr")).toBeUndefined();
    expect(CHAMPS_ERREUR.devise).toEqual({ onglet: "cadrer", section: "cadrer-conventions", champ: "[data-studio-cadre-devise]" });
  });

  it("après un refus, la section en cause dit « Bloquant » en mots, porte sa clé, et seulement elle", () => {
    const rendre = (refus: string[]) => renderToStaticMarkup(createElement(function Page() {
      const s = useSectionsEtude(["cadrer-etude"], new Set(refus));
      return createElement(FournisseurSections, {
        valeur: s.valeur, children: createElement(FormulaireCadre, { saisie: nouvelleSaisieCadre(), modifier: vi.fn(), rattachement: autonome }),
      });
    }));
    const avant = rendre([]);
    expect(avant).toContain('data-section="cadrer-etude"');
    expect(avant).toContain("À remplir : question et périmètre");
    expect(avant).not.toContain('data-ton="erreur"');
    const apres = rendre(["cadrer-etude"]);
    expect(apres).toMatch(/<details class="as-section-pliee" open="" data-ton="erreur" data-section="cadrer-etude">/);
    expect(apres).toContain("Bloquant : question et périmètre");
    expect(apres.match(/data-ton="erreur"/g)).toHaveLength(1);
  });
});
