import { describe, expect, it } from "vitest";
import type { ZoneRecue } from "../client";
import { MESSAGES_DIAGRAMME_ADRESSE as MA, RETOUR_PAR_DEFAUT, situerDiagrammeAdresse, type DiagrammeOuvert } from "./diagramme-adresse";

const zone = (id: string, revision: number, nature: ZoneRecue["nature"] = "zone"): ZoneRecue => ({
  id, nature, nom: "Zone", texte: "", provenance: "dessin", revision, geometrieReparee: false,
  geometrie: { type: "Polygon", coordinates: [] }, aireM2: null, avertissement: "", creeLe: "2026-12-22T08:00:00Z",
});
const d: DiagrammeOuvert = { id: "gdd_7", revision: 3, zoneId: "gdzone_1", zoneRevision: 2, retour: "etude" };

describe("GDE-L12d · diagramme ouvert depuis son adresse directe", () => {
  it("attend la lecture des zones du lecteur avant de conclure", () => {
    expect(situerDiagrammeAdresse(d, [], false)).toEqual({ etat: "lecture" });
  });

  it("ouvre la zone listée avec la révision publiée", () => {
    const z = zone("gdzone_1", 2);
    expect(situerDiagrammeAdresse(d, [zone("autre", 2), z], true)).toEqual({ etat: "ouvrir", zone: z });
  });

  it("refuse une zone absente des droits du lecteur, ou qui n'est qu'une annotation", () => {
    expect(situerDiagrammeAdresse(d, [], true)).toEqual({ etat: "indisponible", motif: "acces" });
    expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 2, "annotation")], true)).toEqual({ etat: "indisponible", motif: "acces" });
  });

  it("refuse une zone modifiée depuis la publication, sans la substituer", () => {
    expect(situerDiagrammeAdresse(d, [zone("gdzone_1", 3)], true)).toEqual({ etat: "indisponible", motif: "zone" });
  });

  it("donne un message clair pour chaque refus et un retour vers chaque page d'origine", () => {
    expect(MA.acces).toMatch(/^Diagramme indisponible : /);
    expect(MA.zone).toMatch(/^Diagramme indisponible : /);
    expect(MA.acces).not.toBe(MA.zone);
    expect(Object.keys(RETOUR_PAR_DEFAUT).sort()).toEqual(["etude", "portfolio"]);
  });
});
