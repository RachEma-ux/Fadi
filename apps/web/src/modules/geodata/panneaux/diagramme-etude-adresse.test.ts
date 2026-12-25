/**
 * R1-064 : un diagramme ouvert par son adresse ne s'ouvre qu'une fois ; refermé puis rouvert, l'éditeur part à neuf.
 * La consommation est retenue par la page : le volet Études démonté puis remonté (changement de volet) ne rouvre rien.
 * R1-060 : liste des zones non lue, l'échec est dit sous « Zones et annotations » avec « Réessayer ».
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleDiagrammeAdresse, revisionAdresseAOuvrir, type DiagrammeOuvert, type SituationDiagrammeAdresse } from "../etat/diagramme-adresse";
import type { ZoneRecue } from "../client";

const d = { id: "gddiag_1", revision: 3, zoneId: "z1", zoneRevision: 2 } as unknown as DiagrammeOuvert;
const ouvrir = { etat: "ouvrir", zone: { id: "z1" } as ZoneRecue } as SituationDiagrammeAdresse;

describe("R1-064 : révision de l'adresse consommée une fois, retenue par la page", () => {
  it("ouverte pour sa zone tant que la page ne l'a pas notée consommée", () => {
    expect(revisionAdresseAOuvrir(d, ouvrir, "z1", null)).toEqual({ id: "gddiag_1", revision: 3 });
    expect(revisionAdresseAOuvrir(d, ouvrir, "z2", null)).toBeUndefined();
    expect(revisionAdresseAOuvrir(d, { etat: "lecture" }, "z1", null)).toBeUndefined();
    expect(revisionAdresseAOuvrir(null, ouvrir, "z1", null)).toBeUndefined();
  });
  it("démontage puis remontage du volet : l'état de la page seul décide, rien ne se rouvre après la fermeture", () => {
    // Le panneau ne garde rien : chaque montage relit l'adresse et la marque de la page.
    let consommee: string | null = null;
    const monter = () => revisionAdresseAOuvrir(d, ouvrir, "z1", consommee);
    expect(monter()).toBeDefined();
    consommee = cleDiagrammeAdresse(d); // fermeture du dialogue
    expect(monter()).toBeUndefined(); // volet changé, puis revenu
    // Une autre révision publiée (nouvelle adresse) s'ouvre encore une fois.
    expect(revisionAdresseAOuvrir({ ...d, revision: 4 }, ouvrir, "z1", consommee)).toEqual({ id: "gddiag_1", revision: 4 });
  });
  it("la fermeture prévient la page ; l'éditeur ne reçoit plus la révision une fois consommée", () => {
    const src = readFileSync(new URL("./DiagrammeEtude.tsx", import.meta.url), "utf8");
    expect(src).toContain("onConsommer?.()");
    expect(src).toContain("revisionInitiale={initiale}");
    const travail = readFileSync(new URL("./travail.tsx", import.meta.url), "utf8");
    expect(travail).toContain("revisionAdresseAOuvrir(p.diagrammeAdresse ?? null, situation ?? null, z.id, p.diagrammeConsomme ?? null)");
    const page = readFileSync(new URL("../PageGeoData.tsx", import.meta.url), "utf8");
    expect(page).toContain("diagrammeConsomme={diagrammeConsomme} onDiagrammeConsomme={setDiagrammeConsomme}");
  });
});

describe("R1-060 : échec de la liste des zones dit à sa place", () => {
  const travail = readFileSync(new URL("./travail.tsx", import.meta.url), "utf8");
  it("échec et « Réessayer » sous « Zones et annotations », avec ou sans adresse de diagramme ; « Aucune zone » pour une liste lue", () => {
    expect(travail).toContain("{!p.zonesLues && p.zonesEchec && <div className=\"gd-actions\" data-gd-zones-echec>");
    expect(travail).toContain("{p.zonesLues !== false && p.zones.length === 0 && <p className=\"gd-etat\">Aucune zone ni annotation.</p>}");
    // Une seule relance : l'avis du diagramme ne porte plus son propre bouton.
    expect(travail.match(/data-gd-relire-zones/g)).toHaveLength(1);
  });
});
