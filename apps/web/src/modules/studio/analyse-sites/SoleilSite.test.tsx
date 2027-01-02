import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SiteOuvert } from "../../../lib/sites/client";
import { SAISIE_OMBRES_VIDE } from "./ombres";
import { lectureSite, SoleilSite } from "./SoleilSite";
import * as affichage from "./course-affichage";

// Câblage (relecture P3, point 5) : SoleilSite décide de la lecture animée par fuseauValide et lectureAnimee.
vi.mock("./course-affichage", async (original) => {
  const reel = await original<typeof import("./course-affichage")>();
  return { ...reel, fuseauValide: vi.fn(reel.fuseauValide), lectureAnimee: vi.fn(reel.lectureAnimee) };
});

const vueEtOmbres = { vue: "Perspective" as const, ombres: SAISIE_OMBRES_VIDE, modifierOmbres: () => {} };
const site = { id: "site-1", revision: 2 } as SiteOuvert;

describe("SoleilSite", () => {
  it("n’emploie que la révision du site retenue dans le contexte de l’étude", () => {
    expect(lectureSite({ id: "site-1", revision: "2" }, site)).toEqual({ etat: "prete", valeur: site });
    expect(lectureSite({ id: "site-1", revision: "1" }, site)).toEqual({ etat: "revision" });
    expect(lectureSite({ id: "site-2", revision: "2" }, site)).toEqual({ etat: "revision" });
  });

  it("propose la saisie libre sans contexte et lit le site du contexte sinon", () => {
    const libre = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition={false} {...vueEtOmbres} />);
    expect(libre).toContain("Coordonnées saisies, sans site de l’étude.");
    // Maquette validée : sections pliées par défaut, résumé d'une ligne, contrôles désactivés et non évalués sans emplacement.
    expect(libre.match(/<details class="as-section-pliee">/g)).toHaveLength(4);
    expect(libre).not.toMatch(/<details[^>]* open/);
    expect(libre).toMatch(/<fieldset class="as-soleil-curseurs" disabled="">/);
    expect(libre).toContain("Non évalué : aucun emplacement renseigné.");
    expect(libre).toMatch(/<input type="range" min="0" max="1430" step="10" value="720"/);
    expect(libre).toMatch(/<input type="range" min="1" max="365"/);
    expect(libre).toMatch(/<button type="button" aria-pressed="false">Lecture<\/button>/);
    expect(libre).not.toContain("Calculer la trajectoire sur une heure");
    // Relecture (P2) : aucun fuseau par défaut, jamais « UTC » silencieux.
    expect(libre).not.toMatch(/value="UTC"/);
    expect(libre).toMatch(/<input translate="no" value=""\/>/);
    expect(libre).toContain("fuseau non évalué");
    expect(libre).not.toContain("readonly");
    expect(libre).not.toContain("Durée d’exposition");
    const contexte = renderToStaticMarkup(<SoleilSite selectionContexte={{ site: { id: "site-1", revision: "2" }, zones: [] }} exposition={false} {...vueEtOmbres} />);
    expect(contexte).toContain('role="status"');
    expect(contexte).not.toContain("as-soleil-curseurs");
  });

  it("déclare non évaluées la durée d’exposition et l’irradiation", () => {
    const html = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition {...vueEtOmbres} />);
    expect(html).toContain("Durée d’exposition");
    expect(html.match(/<details class="as-section-pliee">/g)).toHaveLength(7);
    expect(html).toContain("Non évalué : aucun obstacle ni récepteur référencé.");
    expect(html).toContain("Non évalué : aucune méthode énergétique.");
  });

  describe("jour de l’année (relecture #884, P3)", () => {
    afterEach(() => { vi.useRealTimers(); });
    it("le curseur atteint le 31 décembre d’une année bissextile", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2024-12-31T12:00:00Z"));
      const html = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition={false} {...vueEtOmbres} />);
      expect(html).toMatch(/<input type="range" min="1" max="366" value="366"/);
      vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
      expect(renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition={false} {...vueEtOmbres} />)).toMatch(/<input type="range" min="1" max="365" value="365"/);
    });
  });

  it("câble la lecture animée sur le fuseau saisi et la date (point 5)", () => {
    vi.mocked(affichage.fuseauValide).mockClear();
    vi.mocked(affichage.lectureAnimee).mockClear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 21, 12, 0));
    try {
      const html = renderToStaticMarkup(<SoleilSite selectionContexte={null} exposition={false} {...vueEtOmbres} />);
      // Saisie libre : fuseau vide, date du jour locale ; la lecture n'est pas demandée, pas d'emplacement.
      expect(affichage.fuseauValide).toHaveBeenCalledWith("", "2026-06-21");
      expect(affichage.lectureAnimee).toHaveBeenCalledWith(false, false, false);
      // Le bouton suit la lecture effective, pas la seule demande.
      expect(html).toMatch(/<button type="button" aria-pressed="false">Lecture<\/button>/);
    } finally { vi.useRealTimers(); }
  });
});
