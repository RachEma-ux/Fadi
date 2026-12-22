import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { assemblerLectureSite, constituerReferenceSite } from "@parcours/geodata-model";
import type { StudioEtudeSite } from "../../../lib/api";
import { dateReprise, resumerReference, SiteEtude } from "./SiteEtude";

const date = new Date("2026-12-21T12:40:00Z");
const lecture = constituerReferenceSite(assemblerLectureSite({
  entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: -12, lat: 30 } },
  maintenant: date, unites: null, fiche: null, prix: null, terrain: null, services: null,
}), [], date);
const contour = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
const v2 = {
  format: "geodata.reference-site/2", lecture,
  perimetres: [{ id: "z", revision: "1", role: "zone-etude", geometrie: { type: "Polygon", repere: "geographic", coordinates: [contour] }, qualification: "declare", source: { id: "a", revision: "v1" } }],
};

function rendre(vue: StudioEtudeSite): string {
  const client = new QueryClient();
  client.setQueryData(["studio-study-site", "p", "s"], vue);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(SiteEtude, { projectId: "p", studyId: "s" })));
}
const site = (reference: unknown): NonNullable<StudioEtudeSite["site"]> => ({
  referenceGeoData: reference, empreinteGeoData: reference === null ? null : lecture.empreinte, origine: { etudeId: "41", revision: 3 }, reprisLe: date.toISOString(), reprisPar: "u1", reprisParNom: "Compte témoin",
});

describe("Site de l'étude (V02)", () => {
  it("résume la référence réelle : repère, système, versions, périmètres ; refuse une empreinte altérée", () => {
    expect(resumerReference(lecture)).toEqual({ repere: "Latitude 30,000000°, longitude -12,000000°", crs: "EPSG:4326", versions: 0, rubriques: [], perimetres: [] });
    expect(resumerReference(v2)?.perimetres).toEqual(["Zone d’étude"]);
    expect(resumerReference({ ...lecture, empreinte: "0".repeat(64) })).toBeNull();
    expect(dateReprise(date.toISOString())).toBe("21.12.2026 13:40");
  });

  it("site repris, droit d'écriture : fiche lue dans la référence, remplacement et retrait", () => {
    const html = rendre({ revision: 1, site: site(v2), canWrite: true, choices: [{ id: "41", nom: "Étude témoin", revision: 3 }] });
    expect(html).toContain("Site de l’étude");
    expect(html).toContain("Étude témoin");
    expect(html).toContain("Latitude 30,000000°, longitude -12,000000°");
    expect(html).toContain("Zone d’étude");
    expect(html).toContain("par <span translate=\"no\">Compte témoin</span>");
    // Identifiants et empreinte seulement dans la section pliée « Références techniques ».
    const [fiche, references] = html.split("Références techniques");
    expect(fiche).not.toContain(lecture.empreinte);
    expect(references).toContain(lecture.empreinte);
    expect(html).not.toContain("<details open");
    expect(html).toContain("data-studio-site-remplacer");
    expect(html).toContain("data-studio-site-retirer");
    expect(html).not.toContain("data-studio-site-lecture-seule");
  });

  it("lecture seule : la fiche sans commande", () => {
    const html = rendre({ revision: 1, site: site(lecture), canWrite: false, choices: [] });
    expect(html).toContain("data-studio-site-fiche");
    expect(html).toContain("Aucun périmètre");
    expect(html).toContain("data-studio-site-lecture-seule");
    expect(html).not.toContain("data-studio-site-retirer");
    expect(html).not.toContain("<select");
  });

  it("aucun site : reprise proposée, ou rattachement à faire d'abord", () => {
    const avec = rendre({ revision: 0, site: null, canWrite: true, choices: [{ id: "41", nom: null, revision: 3 }] });
    expect(avec).toContain("Aucun site repris");
    expect(avec).toContain("Étude d’analyse sans nom (n° 41)");
    expect(avec).toContain("data-studio-site-reprendre");
    const sans = rendre({ revision: 0, site: null, canWrite: true, choices: [] });
    expect(sans).toContain("Aucune étude d’analyse rattachée");
    expect(sans).not.toContain("data-studio-site-reprendre");
  });

  it("sans droit d'export : position dite non montrée, ni référence ni empreinte", () => {
    const html = rendre({ revision: 1, site: site(null), canWrite: false, choices: [] });
    expect(html).toContain("Position non montrée par le propriétaire.");
    expect(html).not.toContain("Référence illisible");
    expect(html).not.toContain("Latitude");
  });

  it("aucun symbole Unicode dans le bloc (flèches, chevrons, points médians, points de suspension)", () => {
    const html = rendre({ revision: 1, site: site(v2), canWrite: true, choices: [{ id: "41", nom: "Étude témoin", revision: 3 }] })
      + rendre({ revision: 0, site: null, canWrite: true, choices: [] });
    expect(html).not.toMatch(/[\u2190-\u21FF\u2039\u203A\u00B7\u2026\u25B8-\u25BE]/);
  });
});
