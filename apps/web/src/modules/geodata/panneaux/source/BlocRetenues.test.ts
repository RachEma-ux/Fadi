import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlocRetenues, type LigneRetenue } from "./BlocRetenues";

const publiee: LigneRetenue = {
  id: "version-essai-1", titre: "Couche synthétique", etat: "consultable", ficheAccessible: true,
  fournisseur: "Producteur de test", version: "V1", dateLecture: "05/12/2026",
  territoire: "Emprise de test", periode: "2025", nature: "Grille", resolution: "50 m",
  droits: "Consultation autorisée", limites: "Jeu de test limité",
};

function rendre(retenues: readonly LigneRetenue[]) {
  const onRetirer = vi.fn();
  const onRetrouverFiche = vi.fn();
  const html = renderToStaticMarkup(createElement(BlocRetenues, { retenues, onRetirer, onRetrouverFiche }));
  expect(onRetirer).not.toHaveBeenCalled();
  expect(onRetrouverFiche).not.toHaveBeenCalled();
  return html;
}

describe("Bloc Données retenues", () => {
  it("conserve le bloc identifiable à vide et n'affiche aucune commande", () => {
    const html = rendre([]);
    expect(html).toContain("Données retenues");
    expect(html).toContain("0 retenues");
    expect(html).toContain("Aucune donnée retenue.");
    expect(html).not.toContain("<button");
  });

  it("affiche la version et les métadonnées reçues, avec une commande de fiche et un retrait accessibles", () => {
    const html = rendre([publiee]);
    expect(html).toContain("1 retenue");
    expect(html).toContain('data-gd-source-retenue-etat="consultable"');
    expect(html).toContain(">Consultable</strong>");
    expect(html).toContain("Retrouver la fiche");
    expect(html).toContain("data-gd-source-retirer");
    expect(html).toMatch(/aria-labelledby="([^\s"]+) ([^\s"]+)"[^>]*data-gd-source-retirer/);
    expect(html).toContain(">Retirer</span><svg");
    for (const valeur of [publiee.titre, publiee.fournisseur, publiee.version, publiee.dateLecture, publiee.territoire,
      publiee.periode, publiee.nature, publiee.resolution, publiee.droits, publiee.limites]) {
      expect(html).toContain(`translate="no">${valeur}<`);
    }
    expect(html).not.toContain("<a ");
  });

  it("distingue instruction, obsolescence, révocation et absence de preuve sans déduire une valeur", () => {
    const html = rendre([
      { id: "document", titre: "Référence documentaire témoin", etat: "instruction", motif: "Aucune version publiée sur le territoire de test." },
      { id: "ancienne", titre: "Grille ancienne", etat: "obsolete", version: "V1" },
      { id: "droits", titre: null, etat: "revoquee", ficheAccessible: false },
      { id: "inconnue", titre: null, etat: null },
    ]);
    expect(html).toContain("4 retenues");
    expect(html).toContain("Non consultable : en instruction");
    expect(html).toContain("Aucune version publiée sur le territoire de test.");
    expect(html).toContain("Version obsolète");
    expect(html).toContain("Accès révoqué");
    expect(html).toContain("État non renseigné");
    expect(html).toContain("Le motif n’est pas renseigné.");
    expect(html).toContain(">Donnée retenue</span>");
    expect(html).not.toContain("Retrouver la fiche");
    expect(html).not.toContain("Résolution effective");
    expect(html).not.toContain("Droits par usage");
    expect(html).not.toContain("V2");
  });
});
