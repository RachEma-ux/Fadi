import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  exporterIfcStructure, guidIfc as guidPlanche, importerIfcStructure, lireIfcStructure, modeleVide,
  qualifierBaiesIfc, SCHEMAS_IFC, type BaieLueIfc,
} from "@parcours/sandbox-planche-model";

type BaieNative = { id: string; hostWallId: string; width: number; height: number };
type Niveau = { elevation: number; walls: { id: string }[]; doors: BaieNative[]; windows: BaieNative[] };

it("LOD-P8 · P.118, chaque baie conserve son ouverture, son mur et son étage sur deux passages isolés", () => {
  const piece = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
  expect(createHash("sha256").update(piece).digest("hex")).toBe("590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285");
  const jeu = JSON.parse(piece.toString()) as JeuNatif & { domains: { floorDesign: { levels: Record<string, Niveau> } } };
  const projet = { id: "temoin-p8", code: "P118", nom: "P118" };
  const gid = (id: string) => guidIfc(projet.id + "|" + id);
  const attendues: BaieLueIfc[] = [];
  const noms = new Map<string, string>();
  for (const [niveau, n] of Object.entries(jeu.domains.floorDesign.levels)) {
    for (const famille of ["doors", "windows"] as const) {
      for (const b of n[famille]) {
        expect(n.walls.filter(w => w.id === b.hostWallId)).toHaveLength(1);
        noms.set(gid(b.id), niveau);
        attendues.push({ globalId: gid(b.id), classe: famille === "doors" ? "IfcDoor" : "IfcWindow",
          niveau: gid("niveau|" + niveau), altitude: n.elevation, largeur: b.width, hauteur: b.height, motif: null,
          lien: { mur: gid(b.hostWallId), ouverture: gid("vide|" + b.id), remplissage: gid("rel-remplit|" + b.id),
            percement: gid("rel-vide|" + b.id) } });
      }
    }
  }
  expect(noms.size).toBe(210);
  expect(attendues.filter(b => b.classe === "IfcDoor")).toHaveLength(84);
  expect(attendues.filter(b => b.classe === "IfcWindow")).toHaveLength(126);
  const horodatage = "2026-12-20T00:00:00.000Z";
  const atelier = exporterIfc(importerModeleNatif(jeu).modele, { projet, revision: 1, horodatage }).contenu;
  function verifier(contenu: string, refs: BaieLueIfc[], etape: string) {
    const { lignes, surplus } = qualifierBaiesIfc(contenu, refs);
    expect(surplus).toEqual([]);
    const bilan = new Map<string, number[]>();
    for (const [i, ligne] of lignes.entries()) {
      const cle = noms.get(ligne.globalId) + "/" + ligne.classe;
      const compte = bilan.get(cle) ?? [0, 0, 0];
      compte[0]!++;
      compte[ligne.motif ? 2 : 1]!++;
      bilan.set(cle, compte);
      expect(ligne, ligne.globalId).toEqual({ globalId: refs[i]!.globalId, classe: refs[i]!.classe,
        motif: null, largeur: refs[i]!.largeur, hauteur: refs[i]!.hauteur });
    }
    console.log(etape, "relevées/qualifiées/refusées", Object.fromEntries(bilan));
  }
  verifier(atelier, attendues, "Atelier");
  const importer = (texte: string) => importerIfcStructure(modeleVide(), lireIfcStructure(texte),
    { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
  const initial = importer(atelier);
  for (const schema of SCHEMAS_IFC) {
    let modele = initial;
    for (const passage of [1, 2]) {
      // La Planche attribue ses propres identifiants de niveaux à chaque import.
      const niveaux = new Map(Object.values(modele.racine.occurrences).map(o => [o.ifc?.globalId, o.niveau]));
      const refs = attendues.map(b => {
        const id = niveaux.get(b.globalId);
        if (!id || id !== niveaux.get(b.lien!.mur)) throw new Error("Étage incohérent " + b.globalId);
        return { ...b, niveau: guidPlanche("niveau|" + id) };
      });
      const fichier = exporterIfcStructure(modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
      verifier(fichier.contenu, refs, schema + "/" + passage);
      if (passage === 1) modele = importer(fichier.contenu);
    }
  }
}, 300_000);
