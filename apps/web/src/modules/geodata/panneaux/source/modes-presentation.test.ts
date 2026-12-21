import { describe, expect, it } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { modesPresentationSource } from "./modes-presentation";

const reference = { coucheId: "couche", versionId: "edition" };
const couche = {
  id: reference.coucheId,
  typeGeometrie: "point" as const,
  version: { id: reference.versionId, etat: "publiee", droits: lireDroits({ consultation: "autorise", tuiles: "autorise" }) },
};

describe("Disponibilité des modes de présentation de Source", () => {
  it("préserve les deux capacités réellement disponibles et motive chaque mode réservé", () => {
    const modes = modesPresentationSource([reference], [couche], true);

    expect(modes.carte).toMatchObject({ disponible: true, aide: expect.any(String) });
    expect(modes.tableau).toMatchObject({ disponible: true, aide: expect.any(String) });
    for (const mode of ["diagramme", "serie", "profil", "3d"] as const) {
      expect(modes[mode]).toMatchObject({ disponible: false, motif: expect.stringMatching(/\.$/) });
    }
  });

  it("écarte Carte si le canevas est indisponible et conserve le Tableau de la même retenue", () => {
    const modes = modesPresentationSource([reference], [couche], false);

    expect(modes.carte).toMatchObject({ disponible: false, motif: expect.stringContaining("carte de Source") });
    expect(modes.tableau.disponible).toBe(true);
  });

  it("distingue un raster autorisé sur la carte d’une retenue tabulable et ignore une version non retenue", () => {
    const raster = { ...couche, typeGeometrie: "raster" as const };
    const versionNonRetenue = { ...couche, version: { ...couche.version, id: "edition-autre" } };
    const modes = modesPresentationSource([reference], [raster, versionNonRetenue], true);

    expect(modes.carte.disponible).toBe(true);
    expect(modes.tableau).toMatchObject({ disponible: false, motif: expect.stringContaining("tableau consultable") });
    expect(modesPresentationSource([], [couche], true).carte.disponible).toBe(false);
  });

  it("grise Carte quand la carte native garde la même couche masquée ou dans une autre version (SRC-5b)", () => {
    const masquee = [{ coucheId: "couche", versionId: "edition", visible: false }];
    const autre = [{ coucheId: "couche", versionId: "edition-autre", visible: true }];
    const visible = [{ coucheId: "couche", versionId: "edition", visible: true }];

    expect(modesPresentationSource([reference], [couche], true, masquee).carte).toMatchObject({ disponible: false, motif: expect.stringContaining("autre version") });
    expect(modesPresentationSource([reference], [couche], true, autre).carte.disponible).toBe(false);
    expect(modesPresentationSource([reference], [couche], true, visible).carte.disponible).toBe(true);
  });
});
