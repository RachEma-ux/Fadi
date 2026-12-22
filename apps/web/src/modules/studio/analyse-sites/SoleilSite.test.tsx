import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SiteOuvert } from "../../../lib/sites/client";
import { lectureSite, SoleilSite } from "./SoleilSite";

const site = { id: "site-1", revision: 2 } as SiteOuvert;

describe("SoleilSite", () => {
  it("n’emploie que la révision du site retenue dans le contexte de l’étude", () => {
    expect(lectureSite({ id: "site-1", revision: "2" }, site)).toEqual({ etat: "prete", valeur: site });
    expect(lectureSite({ id: "site-1", revision: "1" }, site)).toEqual({ etat: "revision" });
    expect(lectureSite({ id: "site-2", revision: "2" }, site)).toEqual({ etat: "revision" });
  });

  it("propose la saisie libre sans contexte et lit le site du contexte sinon", () => {
    const libre = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition={false} />);
    expect(libre).toContain("Coordonnées saisies, sans site de l’étude.");
    expect(libre).toContain("Calculer la trajectoire sur une heure");
    expect(libre).toMatch(/<input[^>]+value="UTC"/);
    expect(libre).not.toContain("readonly");
    expect(libre).not.toContain("Durée d’exposition");
    const contexte = renderToStaticMarkup(<SoleilSite selectionContexte={{ site: { id: "site-1", revision: "2" }, zones: [] }} exposition={false} />);
    expect(contexte).toContain('role="status"');
    expect(contexte).not.toContain("Calculer la trajectoire sur une heure");
  });

  it("déclare non évaluées la durée d’exposition et l’irradiation", () => {
    const html = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition />);
    expect(html).toContain("Durée d’exposition");
    expect(html).toContain("Non évalué : aucun obstacle ni récepteur référencé.");
    expect(html).toContain("Non évalué : aucune méthode énergétique.");
  });
});
