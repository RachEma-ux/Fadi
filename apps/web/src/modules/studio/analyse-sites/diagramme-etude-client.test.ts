import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import {
  datePublication, diagrammeDeLaZone, lireDiagrammesPublies, memeDiagramme, vueApresChoix, zoneRetenue,
} from "./diagramme-etude-client";
import { adresseDiagrammeGeoData, etatNavigationDiagramme } from "@parcours/domain-model";
import { CLE_ETAT_RETOUR_DIAGRAMME, lireAdresseVue, retourParHistorique } from "@parcours/geodata-model";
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
      etat: "prete", suite: false, autresRevisions: 1, illisibles: 0,
      diagrammes: [{ nom: "Superposition", publieLe: "18.12.2026", reference: ref("d-1", 3) }],
    });
  });

  it("compte les publications illisibles que le serveur annonce ; un nombre inattendu ne s'affiche pas", async () => {
    const lues = async (indisponibles: unknown) => {
      const liste = await lireDiagrammesPublies({ id: "z-1", revision: 2 }, undefined, async () => ({ publies: [], suite: false, indisponibles }));
      return liste.etat === "prete" ? liste.illisibles : liste.etat;
    };
    expect([await lues({ nombre: 2, motif: "preuve_alteree" }), await lues(null), await lues({ nombre: -1 }), await lues({ nombre: "x" })]).toEqual([2, 0, 0, 0]);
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

  it("GDE-L12d · « Ouvrir dans GeoData » mène au diagramme et à sa révision, retour à l'étude, sans position", () => {
    const html = rendre({ zone: { id: "z-1", revision: 2 }, choisi: ref("d-1", 3), choisir: rien });
    const a = /<a [^>]*data-presenter-geodata[^>]*>/.exec(html)![0];
    const href = /href="([^"]+)"/.exec(a)![1]!.replace(/&amp;/g, "&");
    expect(href).toBe("/geodata#z=z-1&d=d-1%7E3%7E2&retour=etude");
    expect(lireAdresseVue(href.slice(href.indexOf("#")))).toEqual({ camera: null, carteId: null, couches: [], indicateur: null,
      zoneId: "z-1", diagramme: { id: "d-1", revision: 3, zoneRevision: 2, retour: "etude" } });
    expect(adresseDiagrammeGeoData(ref("d-1", 3), "portfolio")).toBe("/geodata#z=z-1&d=d-1%7E3%7E2&retour=portfolio");
  });

  it("GDE-L12d r1 · l'état posé par le lien est celui que GeoData lit pour revenir par l'historique", () => {
    for (const r of ["etude", "portfolio"] as const) {
      expect(Object.keys(etatNavigationDiagramme(r))).toEqual([CLE_ETAT_RETOUR_DIAGRAMME]);
      // react-router range l'état du lien dans history.state.usr.
      expect(retourParHistorique({ usr: etatNavigationDiagramme(r), key: "k", idx: 1 }, r)).toBe(true);
    }
    expect(retourParHistorique({ usr: etatNavigationDiagramme("etude") }, "portfolio")).toBe(false);
  });

  it("plie les préférences par défaut, avec un résumé d'une ligne", () => {
    const html = rendre({ zone: null, choisi: undefined, choisir: rien });
    expect(html).toMatch(/<details class="as-presenter-pli" data-presenter-pli="preferences"><summary><strong>Mode et vue souhaités<\/strong><span>Territorial \/ SIG · Plan 2D<\/span><\/summary>/);
    expect(html).not.toMatch(/<details[^>]* open/);
  });
});

describe("GDE-L12b-r2 · le diagramme suit la zone retenue", () => {
  const rendre = (zone: { id: string; revision: number } | null) => renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(VuesRepresentation, { mode: "Territorial / SIG", vue: "Plan 2D", diagramme: { zone, choisi: ref("d-1", 3), choisir: () => {} } })));
  const autreZone = { site: selection.site, zones: [{ role: "zone-etude" as const, zone: { id: "z-9", revision: "1" } }] };

  it("n'est de la zone que pour le même identifiant et la même révision", () => {
    expect(diagrammeDeLaZone(ref("d-1", 3), { id: "z-1", revision: 2 })).toBe(true);
    expect(diagrammeDeLaZone(ref("d-1", 3), { id: "z-1", revision: 3 })).toBe(false);
    expect(diagrammeDeLaZone(ref("d-1", 3), { id: "z-9", revision: 2 })).toBe(false);
    expect(diagrammeDeLaZone(ref("d-1", 3), null)).toBe(false);
    expect(diagrammeDeLaZone(undefined, { id: "z-1", revision: 2 })).toBe(false);
  });

  it("après un changement de zone, redevient indisponible avec son motif, sans rendu D6 ni provenance", () => {
    const M = MOTIFS_VUES_PROPRES;
    for (const [zone, motif, versCadrer] of [
      [{ id: "z-9", revision: 1 }, M.autreZone, true], [{ id: "z-1", revision: 3 }, M.zone, false], [null, M.aucuneZone, true],
    ] as const) {
      const html = rendre(zone);
      expect(html).toContain('data-presenter-diagramme="indisponible"');
      // X-278 : le motif dit ce qui a changé, et lui seul ; sans zone ou avec une autre zone, le lien mène à Cadrer.
      expect([M.zone, M.autreZone, M.aucuneZone].filter((texte) => html.includes(texte))).toEqual([motif]);
      expect(/data-presenter-cadrer/.test(html)).toBe(versCadrer);
      if (versCadrer) expect(html).toMatch(/<a [^>]*href="\/studio\/analyse-sites\?onglet=cadrer"[^>]*>Aller à Cadrer<\/a>/);
      expect(html).not.toContain("data-gd-diagramme-public");
      expect(html).not.toContain("Vérification du diagramme");
      expect(html).not.toContain("Lecture seule");
      // L'auteur garde ses deux gestes : retirer, ou revenir à la zone du diagramme.
      expect(html).toContain("Retirer de la représentation");
    }
  });

  it("revenu dans sa zone, il est relu par D6", () => {
    const html = rendre({ id: "z-1", revision: 2 });
    expect(html).toContain('data-presenter-diagramme="lecture"');
    expect(html).toContain('<figure data-gd-diagramme-public="lecture" aria-busy="true"></figure>');
    expect(html).not.toContain(MOTIFS_VUES_PROPRES.zone);
  });

  it("n'est pas cité au Récit hors de sa zone : la vue courante revient à la zone retenue", () => {
    expect(vueCouranteRecit(autreZone, false, "Territorial / SIG", "Plan 2D", null, ref("d-1", 3)))
      .toMatchObject({ reference: { genre: "situation", zone: { id: "z-9", revision: 1 } } });
    expect(vueCouranteRecit(selection, true, "Territorial / SIG", "Plan 2D", null, ref("d-1", 3)))
      .toEqual({ etat: "sans_reference" });
  });
});

describe("GDE-L12b-r2 · retirer le diagramme rend la vue de l'auteur", () => {
  it("choisir porte la vue sur Plan 2D en retenant la vue d'avant ; retirer la rend", () => {
    const choisi = vueApresChoix({ vue: "Axonométrie", avant: null }, ref("d-1", 3));
    expect(choisi).toEqual({ vue: "Plan 2D", avant: "Axonométrie" });
    expect(vueApresChoix(choisi, undefined)).toEqual({ vue: "Axonométrie", avant: null });
  });
  it("changer de diagramme garde la toute première vue de l'auteur", () => {
    const premier = vueApresChoix({ vue: "Perspective", avant: null }, ref("d-1", 3));
    const second = vueApresChoix(premier, ref("d-2", 1));
    expect(second).toEqual({ vue: "Plan 2D", avant: "Perspective" });
    expect(vueApresChoix(second, undefined).vue).toBe("Perspective");
  });
  it("une vue choisie ensuite par l'auteur n'est pas écrasée au retrait", () => {
    const choisi = vueApresChoix({ vue: "Perspective", avant: null }, ref("d-1", 3));
    expect(vueApresChoix({ ...choisi, vue: "Coupe" }, undefined)).toEqual({ vue: "Coupe", avant: null });
  });
  it("sans vue retenue (étude importée), retirer laisse la vue telle quelle", () => {
    expect(vueApresChoix({ vue: "Plan 2D", avant: null }, undefined)).toEqual({ vue: "Plan 2D", avant: null });
  });
  it("AnalyseSites passe par cette transition et l'oublie à l'import", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("AnalyseSites.tsx", import.meta.url), "utf8");
    expect(source).toMatch(/vueApresChoix\(\{ vue, avant: vueAvantDiagramme\.current \}, reference\)/);
    expect(source).toMatch(/setDiagramme\(diagrammeLu\);[\s\S]{0,120}vueAvantDiagramme\.current = null;/);
    expect(source).not.toMatch(/setVue\(VUE_DIAGRAMME\)/);
  });
});
