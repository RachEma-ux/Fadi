/**
 * R1-064 : un diagramme ouvert par son adresse ne s'ouvre qu'une fois ; refermé, il ne se rouvre pas au retour dans le
 * volet, et l'éditeur rouvert part à neuf. La page garde la marque : le volet, lui, est démonté.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleDiagrammeAdresse, revisionAdresseAOuvrir, type DiagrammeOuvert, type SituationDiagrammeAdresse } from "../etat/diagramme-adresse";
import type { ZoneRecue } from "../client";

const d = { id: "gddiag_1", revision: 3, zoneId: "z1", zoneRevision: 2 } as unknown as DiagrammeOuvert;
const ouvrir = { etat: "ouvrir", zone: { id: "z1" } as ZoneRecue } as SituationDiagrammeAdresse;
const lire = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");

describe("R1-064 : révision de l'adresse consommée une fois, retenue par la page", () => {
  it("ouverte pour sa zone tant que la page ne l'a pas notée consommée", () => {
    expect(revisionAdresseAOuvrir(d, ouvrir, "z1", null)).toEqual({ id: "gddiag_1", revision: 3 });
    expect(revisionAdresseAOuvrir(d, ouvrir, "z2", null)).toBeUndefined();
    expect(revisionAdresseAOuvrir(d, { etat: "lecture" }, "z1", null)).toBeUndefined();
    expect(revisionAdresseAOuvrir(null, ouvrir, "z1", null)).toBeUndefined();
  });
  it("volet changé puis revenu : rien ne se rouvre après la fermeture, une autre révision si", () => {
    const consommee = cleDiagrammeAdresse(d);
    expect(revisionAdresseAOuvrir(d, ouvrir, "z1", consommee)).toBeUndefined();
    expect(revisionAdresseAOuvrir({ ...d, revision: 4 }, ouvrir, "z1", consommee)).toEqual({ id: "gddiag_1", revision: 4 });
  });
  it("la fermeture prévient la page, l'éditeur ne reçoit plus la révision consommée", () => {
    const src = lire("./DiagrammeEtude.tsx");
    expect(src).toContain("onConsommer?.()");
    expect(src).toContain("revisionInitiale={initiale ?? epoqueInitiale}");
    expect(lire("../PageGeoData.tsx")).toContain("diagrammeConsomme={diagrammeConsomme} onDiagrammeConsomme={setDiagrammeConsomme}");
  });
});

describe("R1-060 : échec de la liste des zones dit à sa place", () => {
  it("une seule relance, jamais « Aucune zone » pour une liste non lue", () => {
    const travail = lire("./travail.tsx");
    expect(travail.match(/data-gd-relire-zones/g)).toHaveLength(1);
    expect(travail).toContain('echecZones ? "Liste non lue." : "Aucune zone ni annotation."');
  });
});
