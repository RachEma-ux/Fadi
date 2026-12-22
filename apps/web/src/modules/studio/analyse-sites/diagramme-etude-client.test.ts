import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { datePublication, lireDiagrammesPublies, memeDiagramme, zoneRetenue } from "./diagramme-etude-client";
import { motifVues, VuesRepresentation } from "./PresenterVues";
import { MOTIFS_RECIT } from "./messages-recit";
import { MOTIFS_VUES_PROPRES } from "./messages";
import { vueCouranteRecit } from "./recit-raccord";

const ref = (id: string, revision: number, zoneRevision = 2) => ({
  format: "geospatial-diagram/1" as const, id, revision, zone: { id: "z-1", revision: zoneRevision }, empreinte: "b".repeat(64),
});
const selection = { site: { id: "s-1", revision: "1" }, zones: [{ role: "zone-etude" as const, zone: { id: "z-1", revision: "2" } }] };

describe("GDE-L12b · diagrammes publiés de la zone retenue", () => {
  it("retient la zone d'étude seulement si elle est relisible", () => {
    expect(zoneRetenue(selection, false)).toEqual({ id: "z-1", revision: 2 });
    expect(zoneRetenue(selection, true)).toBeNull();
    expect(zoneRetenue(null, false)).toBeNull();
    expect(zoneRetenue({ ...selection, zones: [{ role: "zone-etude", zone: { id: "z-1", revision: "x" } }] }, false)).toBeNull();
  });

  it("lit la liste en lecture seule, garde la révision retenue et écarte le reste", async () => {
    const appels: string[] = [];
    const liste = await lireDiagrammesPublies({ id: "z-1", revision: 2 }, undefined, async (chemin, options) => {
      appels.push(chemin + " " + options.cache);
      return {
        publies: [
          { nom: "Superposition", creeLe: "2026-12-18T09:00:00Z", reference: ref("d-1", 3) },
          { nom: "Ancienne zone", creeLe: "2026-12-10T09:00:00Z", reference: ref("d-2", 1, 1) },
          { nom: "Forme inattendue", creeLe: null, reference: { ...ref("d-3", 1), image: "x" } },
          { nom: 4, reference: ref("d-4", 1) },
        ],
        suite: false, indisponibles: null,
      };
    });
    expect(appels).toEqual(["/geodata/api/diagrammes/publies?zoneId=z-1 no-store"]);
    expect(liste).toEqual({
      etat: "prete", suite: false, autresRevisions: 1,
      diagrammes: [{ nom: "Superposition", publieLe: "18.12.2026", reference: ref("d-1", 3) }],
    });
  });

  it("rend « indisponible » sur une panne ou une réponse inattendue, jamais une liste vide", async () => {
    expect(await lireDiagrammesPublies({ id: "z-1", revision: 2 }, undefined, async () => { throw new Error("403"); }))
      .toEqual({ etat: "indisponible" });
    expect(await lireDiagrammesPublies({ id: "z-1", revision: 2 }, undefined, async () => ({ publies: "x" })))
      .toEqual({ etat: "indisponible" });
  });

  it("date en heure suisse et compare les références champ par champ", () => {
    expect(datePublication("2026-12-18T23:30:00Z")).toBe("19.12.2026");
    expect(datePublication("pas une date")).toBeNull();
    expect(memeDiagramme(ref("d-1", 3), ref("d-1", 3))).toBe(true);
    expect(memeDiagramme(ref("d-1", 3), ref("d-1", 4))).toBe(false);
    expect(memeDiagramme(ref("d-1", 3), { ...ref("d-1", 3), empreinte: "c".repeat(64) })).toBe(false);
    expect(memeDiagramme(undefined, ref("d-1", 3))).toBe(false);
  });

  it("donne un motif par cause, et adapte ceux de la zone et de la source à Vues", () => {
    expect(motifVues("zone_divergente")).toBe(MOTIFS_VUES_PROPRES.zone);
    expect(motifVues("actualisation_requise")).toBe(MOTIFS_VUES_PROPRES.zone);
    expect(motifVues("indisponible")).toBe(MOTIFS_VUES_PROPRES.source);
    expect(motifVues("absent")).toBe(MOTIFS_RECIT.absent);
    expect(motifVues("feuille_indisponible")).toBe(MOTIFS_RECIT.feuille_indisponible);
  });
});

describe("GDE-L12b · Récit, la vue courante cite le diagramme choisi", () => {
  it("cite le diagramme en Plan 2D, avant la mesure et la zone", () => {
    const mesure = { resultat: { id: "r-1", revision: "1" }, representation: { id: "p-1", revision: "1" } };
    expect(vueCouranteRecit(selection, false, "Territorial / SIG", "Plan 2D", mesure, ref("d-1", 3))).toEqual({
      etat: "disponible", mode: "Territorial / SIG", vue: "Plan 2D",
      reference: { genre: "diagramme", diagramme: ref("d-1", 3) },
      libelle: "Diagramme GeoData publié, révision 3, zone révision 2",
    });
  });
  it("revient au comportement antérieur hors Plan 2D ou sans diagramme", () => {
    expect(vueCouranteRecit(selection, false, "Territorial / SIG", "Perspective", null, ref("d-1", 3)))
      .toMatchObject({ reference: { genre: "situation", zone: { id: "z-1", revision: 2 } } });
    expect(vueCouranteRecit(selection, false, "Territorial / SIG", "Plan 2D", null, undefined))
      .toMatchObject({ reference: { genre: "situation" } });
  });
});

describe("GDE-L12b · Présenter › Vues, rendu initial", () => {
  const rendre = (diagramme: Parameters<typeof VuesRepresentation>[0]["diagramme"]) => renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(VuesRepresentation, { mode: "Territorial / SIG", vue: "Plan 2D", diagramme })));
  const rien = () => {};

  it("sans zone retenue, renvoie à Cadrer et ne lit aucune liste", () => {
    const html = rendre({ zone: null, choisi: undefined, choisir: rien });
    expect(html).toContain("Retenez une zone dans Cadrer pour choisir un diagramme.");
    expect(html).toContain('href="/studio/analyse-sites?onglet=cadrer"');
    expect(html).not.toContain("<select");
    expect(html).not.toContain("Légende analytique non qualifiée");
  });

  it("avec une zone, annonce la lecture de la liste", () => {
    const html = rendre({ zone: { id: "z-1", revision: 2 }, choisi: undefined, choisir: rien });
    expect(html).toContain("Lecture des diagrammes publiés de la zone");
    expect(html).toContain('data-presenter-diagramme="aucun"');
  });

  it("un diagramme choisi est relu par D6 avant tout affichage, avec ses deux gestes", () => {
    const html = rendre({ zone: { id: "z-1", revision: 2 }, choisi: ref("d-1", 3), choisir: rien });
    expect(html).toContain('<figure data-gd-diagramme-public="lecture" aria-busy="true"></figure>');
    expect(html).toContain("Vérification du diagramme");
    expect(html).toContain("Diagramme retenu, révision 3");
    expect(html).toContain("Ouvrir dans GeoData");
    expect(html).toContain("Retirer de la représentation");
    expect(html).toMatch(/data-tabler-icon="external-link"[\s\S]*data-tabler-icon="unlink"/);
    // Ni provenance ni badge tant que GeoData n'a pas confirmé le diagramme.
    expect(html).not.toContain("Vérifié à l’ouverture");
    expect(html).not.toContain("Lecture seule");
  });

  it("plie les préférences par défaut, avec un résumé d'une ligne", () => {
    const html = rendre({ zone: null, choisi: undefined, choisir: rien });
    expect(html).toMatch(/<details class="as-presenter-pli" data-presenter-pli="preferences"><summary><strong>Mode et vue souhaités<\/strong><span>Territorial \/ SIG · Plan 2D<\/span><\/summary>/);
    expect(html).not.toMatch(/<details[^>]* open/);
  });
});
