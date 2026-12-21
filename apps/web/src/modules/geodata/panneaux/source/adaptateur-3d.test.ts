import { describe, expect, it } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { maillerTerrain, type GrilleTerrain } from "../../../../lib/moteur-3d/terrain-multiechelle";
import { modeTroisDSource, type RelectureTroisDSource } from "./adaptateur-3d";
import { motifsModeTroisD } from "./messages";

const coucheRetenue = { coucheId: "terrain-synthetique", versionId: "version-1" };
const coucheRelue = {
  id: coucheRetenue.coucheId,
  typeGeometrie: "raster",
  version: {
    id: coucheRetenue.versionId,
    etat: "publiee",
    droits: lireDroits({ consultation: "autorise", calcul: "autorise", tuiles: "autorise" }),
  },
};
const relecture: RelectureTroisDSource = {
  etatSelection: "pret",
  revisionSelection: 3,
  revisionRelue: 3,
  ecriture: false,
  echecCatalogue: false,
};

describe("SRC-4d — disponibilité du mode 3D de Source", () => {
  it("T2 — les métadonnées, un raster, un profil ou une emprise de bâti ne qualifient pas une surface", () => {
    const representations = [
      coucheRelue,
      { ...coucheRelue, typeGeometrie: "ligne", titre: "Profil d'altitude synthétique" },
      { ...coucheRelue, typeGeometrie: "polygone", titre: "Emprise synthétique de bâti" },
    ];
    for (const couche of representations) {
      expect(modeTroisDSource([coucheRetenue], [couche], relecture)).toEqual({
        disponible: false, motif: motifsModeTroisD.surfaceNonQualifiee,
      });
    }
  });

  it.each([
    { etat: "publiee", consultation: "refuse" },
    { etat: "publiee", consultation: "inconnu" },
    { etat: "remplacee", consultation: "autorise" },
  ])("T2 — écarte la version $etat avec consultation $consultation", ({ etat, consultation }) => {
    const couche = { ...coucheRelue, version: { ...coucheRelue.version, etat, droits: lireDroits({ consultation }) } };
    expect(modeTroisDSource([coucheRetenue], [coucheRelue, couche], relecture)).toEqual({
      disponible: false, motif: motifsModeTroisD.aucuneRetenueConsultable,
    });
  });

  it("T2 — ne substitue ni une autre couche ni une autre version au couple retenu", () => {
    const autre = { ...coucheRelue, id: "autre-couche" };
    const voisine = { ...coucheRelue, version: { ...coucheRelue.version, id: "version-2" } };
    expect(modeTroisDSource([coucheRetenue], [autre, voisine], relecture)).toEqual({
      disponible: false, motif: motifsModeTroisD.aucuneRetenueConsultable,
    });
  });

  it("T3 — le noyau préserve les lacunes et une grille vide ne produit aucune face", () => {
    const demande = { cellulesParTuile: 2, tuiles: [{ colonne: 0, ligne: 0, pas: 1 }] };
    const grille: GrilleTerrain = [
      [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 2, y: 0, z: 2 }],
      [{ x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 2 }, { x: 2, y: 1, z: 3 }],
      [{ x: 0, y: 2, z: 2 }, { x: 1, y: 2, z: 3 }, null],
    ];
    const partielle = maillerTerrain(grille, demande, 9);
    const vide = maillerTerrain(grille.map((rang) => rang.map(() => null)), demande, 9);
    if (!partielle.ok || !vide.ok) throw new Error("Grilles de test invalides");
    const [tuile] = partielle.tuiles;
    expect(tuile?.indices.length).toBeGreaterThan(0);
    expect(tuile?.echantillons).not.toContain(8);
    expect(vide.tuiles[0]?.indices.length).toBe(0);
    expect(modeTroisDSource([coucheRetenue], [coucheRelue], relecture)).toEqual({
      disponible: false, motif: motifsModeTroisD.surfaceNonQualifiee,
    });
  });

  it("T4 — invalide une lecture pendant l’écriture et lorsque la révision suivante arrive", () => {
    const lire = (l: RelectureTroisDSource) => modeTroisDSource([coucheRetenue], [coucheRelue], l);
    const enCours = { disponible: false, motif: motifsModeTroisD.lectureEnCours };
    expect(lire({ ...relecture, ecriture: true })).toEqual(enCours);
    expect(lire({ ...relecture, revisionSelection: 4 })).toEqual(enCours);
    expect(lire({ ...relecture, revisionSelection: 4, revisionRelue: null })).toEqual(enCours);
    expect(modeTroisDSource([], [coucheRelue], { ...relecture, revisionSelection: 4, revisionRelue: 4 })).toEqual({
      disponible: false, motif: motifsModeTroisD.aucuneRetenueConsultable,
    });
  });

  it("T4 — distingue une relecture en attente de l’échec de la révision courante", () => {
    const erreur = { disponible: false, motif: motifsModeTroisD.lectureImpossible };
    expect(modeTroisDSource([], [], { ...relecture, etatSelection: "erreur" })).toEqual(erreur);
    expect(modeTroisDSource([coucheRetenue], [coucheRelue], { ...relecture, echecCatalogue: true })).toEqual(erreur);
    expect(modeTroisDSource([coucheRetenue], [coucheRelue], { ...relecture, revisionSelection: 4, echecCatalogue: true })).toEqual({
      disponible: false, motif: motifsModeTroisD.lectureEnCours,
    });
  });
});
