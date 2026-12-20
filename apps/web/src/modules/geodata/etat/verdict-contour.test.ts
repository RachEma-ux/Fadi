import { describe, expect, it } from "vitest";
import { svgPlanZone } from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, VerdictContour, ZoneRecue } from "../client";
import { EXPIRATION, INCOMPLET, verifierContour } from "./verdict-contour";

const carte = { id: "carte", revision: 3 } as CarteRecue;
const zone = { id: "zone", nom: "Contour", revision: 2, geometrie: {
  type: "Polygon", coordinates: [[[1,1],[1,2],[2,2],[2,1],[1,1]]],
} } as ZoneRecue;
const source = { titre: "Couche", version: "Version", periode: null, attribution: "Auteur", licence: "Licence" };
const couche = { id: "couche", titre: source.titre, version: {
  id: "version", libelle: source.version, attribution: source.attribution, licence: source.licence, periode: null,
} } as CoucheRecue;
const contenu = svgPlanZone(zone, zone.nom, "rectangle", {
  zoneId: zone.id, revision: zone.revision, coucheId: couche.id, versionId: couche.version.id,
  attribution: source.attribution, licence: source.licence, decisionExportId: "export", exportAutorise: true,
})!;
const planSvg = { contenu, nomFichier: "plan-contour-export.svg", mediaType: "image/svg+xml" };
const verdict: VerdictContour = {
  id: "export", carteId: carte.id, carteRevision: carte.revision, etat: "autorise", refus: [],
  attributions: [source.attribution], sources: [source], fiche: "/geodata/api/exports/export/fiche",
  expireLe: new Date(Date.now() + 3600000).toISOString(), planSvg,
};
const verifier = (ecart: Partial<VerdictContour>) => verifierContour({ ...verdict, ...ecart }, carte, zone, couche);

describe("Téléchargement du contour SVG", () => {
  it("exige le verdict complet, même lorsque le fichier est présent", () => {
    expect(verifier({})).toBeNull();
    for (const cle of Object.keys(verdict)) expect(verifier({ [cle]: undefined }), cle).toBeTruthy();
    for (const cle of Object.keys(planSvg)) expect(verifier({ planSvg: { ...planSvg, [cle]: undefined } }), cle).toBeTruthy();
  });
  it("un refus prime sur le contenu SVG joint", () => {
    const refus = [{ titre: source.titre, motif: "Retrait", coucheId: couche.id }];
    expect(verifier({ etat: "refuse", refus })).toBe("Retrait");
    expect(verifier({ refus })).toBe(INCOMPLET);
  });
  it("refuse les incohérences de carte, de provenance et de fichier", () => {
    for (const ecart of [
      { carteId: "autre" }, { carteRevision: 4 }, { attributions: [] }, { sources: [] },
      { sources: [{ ...source, licence: "Autre" }] }, { fiche: null }, { planSvg: null },
      { planSvg: { ...planSvg, nomFichier: "../plan.svg" } }, { planSvg: { ...planSvg, mediaType: "text/html" } },
      { planSvg: { ...planSvg, contenu: contenu.replace("version", "autre") } },
      { planSvg: { ...planSvg, contenu: contenu.replace("</svg>", "<script/></svg>") } },
    ]) expect(verifier(ecart)).toBe(INCOMPLET);
  });
  it("refuse une date invalide ou expirée", () => {
    expect(verifier({ expireLe: "invalide" })).toBe(INCOMPLET);
    expect(verifier({ expireLe: new Date().toISOString() })).toBe(EXPIRATION);
  });
});
