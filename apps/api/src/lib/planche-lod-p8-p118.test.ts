import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  deplacer, exporterIfcStructure, mettreAEchelle, relireIfcStructure, controlerAvantEmissionIfc, tourner, guidIfc as guidPlanche, importerIfcStructure, lireIfcStructure, globalIdNiveau, modeleVide, modifierAnnotations,
  lireStep, qualifierBaiesIfc, releverBaiesIfc, SCHEMAS_IFC, type BaieLueIfc, type Modele, type SchemaIfc,
} from "@parcours/sandbox-planche-model";

type BaieNative = { id: string; hostWallId: string; width: number; height: number };
type Niveau = { elevation: number; walls: { id: string }[]; doors: BaieNative[]; windows: BaieNative[] };

it("LOD-P8 · P.118, chaque baie conserve son ouverture, son mur et son étage sur deux passages isolés", () => {
  const piece = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url));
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
  // Aucune valeur du jeu n'est figée : tout est dérivé de la source, qui doit porter les deux familles à identités uniques.
  expect(noms.size).toBe(attendues.length);
  for (const classe of ["IfcDoor", "IfcWindow"]) expect(attendues.some(b => b.classe === classe), classe).toBe(true);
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
      // Q15 : la Planche attribue ses propres identifiants de niveaux, et chaque étage garde le GlobalId de sa source.
      const niveaux = new Map(Object.values(modele.racine.occurrences).map(o => [o.ifc?.globalId, o.niveau]));
      const refs = attendues.map(b => {
        const id = niveaux.get(b.globalId);
        if (!id || id !== niveaux.get(b.lien!.mur)) throw new Error("Étage incohérent " + b.globalId);
        return b;
      });
      const fichier = exporterIfcStructure(modele, { schema, nom: "P118", maintenant: new Date(horodatage), georef: false, reference: null });
      verifier(fichier.contenu, refs, schema + "/" + passage);
      if (passage === 1) modele = importer(fichier.contenu);
    }
  }
}, 300_000);

/** Témoins de la revue E-27 : la première porte du jeu, son mur, et ce que le réexport en dit. */
const HORODATAGE = "2026-12-20T00:00:00.000Z";
const jeuP118 = () => JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const atelierP118 = exporterIfc(importerModeleNatif(jeuP118()).modele, { projet: { id: "temoin-p8", code: "P118", nom: "P118" }, revision: 1, horodatage: HORODATAGE }).contenu;
const planche = (texte: string) => importerIfcStructure(modeleVide(), lireIfcStructure(texte), { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
/** Import du jeu entier, partagé par les témoins : les modèles sont immuables et l'import est le poste le plus long. */
let importe: Modele | null = null;
const initiale = () => importe ??= planche(atelierP118);
/** Baies de la source dont le lien complet est importé. */
const liees = () => Object.values(initiale().racine.occurrences).filter((o) => o.ifc?.baie?.lien).length;
function porteEtMur(m: Modele) {
  const occurrences = Object.values(m.racine.occurrences);
  const porte = occurrences.find((o) => o.ifc?.classe === "IfcDoor" && o.ifc.baie?.lien)!;
  const lien = porte.ifc!.baie!.lien!;
  const surMur = occurrences.filter((o) => o.ifc?.baie?.lien?.mur === lien.mur).length;
  return { porte, mur: occurrences.find((o) => o.ifc?.globalId === lien.mur)!, surMur };
}
function reexporter(m: Modele, schema: SchemaIfc = "IFC4") {
  const x = exporterIfcStructure(m, { schema, nom: "P118", maintenant: new Date(HORODATAGE), georef: false, reference: null });
  const baies = new Map([...releverBaiesIfc(lireStep(x.contenu)).values()].map((b) => [b.globalId, b]));
  return { x, baies, lies: [...baies.values()].filter((b) => b.lien).length, relecture: relireIfcStructure(x, schema, x.contenu) };
}

it("LOD-P8-R · une porte déplacée seule perd son ouverture et garde ses cotes ; à l'échelle, elle perd aussi ses cotes", () => {
  const m = initiale();
  const { porte } = porteEtMur(m);
  const { largeur, hauteur, globalId } = porte.ifc!.baie!;
  for (const schema of SCHEMAS_IFC) {
    const deplacee = reexporter(deplacer(m, [porte.id], { x: 50, y: 0, z: 0 }).modele, schema);
    expect(deplacee.baies.get(globalId), schema).toMatchObject({ lien: null, largeur, hauteur });
    expect(deplacee.lies).toBe(liees() - 1);
    expect(deplacee.x.pertesBaies).toEqual([{ baie: globalId, motif: "position-modifiee" }]);
    expect(deplacee.relecture).toMatchObject({ identique: true, ecarts: [] });
    const agrandie = reexporter(mettreAEchelle(m, [porte.id], { x: 0, y: 0, z: 0 }, 2).modele, schema);
    expect(agrandie.baies.get(globalId), schema).toMatchObject({ lien: null, largeur: null, hauteur: null });
    expect(agrandie.lies).toBe(liees() - 1);
    expect(agrandie.x.pertesBaies?.map((p) => p.motif)).toEqual(["dimensions-modifiees", "position-modifiee"]);
  }
}, 300_000);

it("LOD-P8-R · le mur déplacé seul perd ses baies ; l'ensemble déplacé et tourné garde tout ; l'ensemble agrandi perd ses cotes", () => {
  const m = initiale();
  const { porte, mur, surMur } = porteEtMur(m);
  const murDeplace = deplacer(m, [mur.id], { x: 0, y: 1, z: 0 }).modele;
  const murSeul = reexporter(murDeplace);
  // Le compte de référence est celui de la source : un lien perdu à l'import ne passerait pas pour normal.
  const niveaux = Object.values((jeuP118() as JeuNatif & { domains: { floorDesign: { levels: Record<string, Niveau> } } }).domains.floorDesign.levels);
  expect(liees()).toBe(niveaux.reduce((n, x) => n + x.doors.length + x.windows.length, 0));
  const constat = (x: Modele) => controlerAvantEmissionIfc(x, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "baies-modifiees");
  expect(constat(m)).toBeUndefined();
  expect(constat(murDeplace)).toMatchObject({ niveau: "attention", nombre: surMur, motifs: [{ motif: "position-modifiee", nombre: surMur }] });
  expect(murSeul.lies).toBe(liees() - surMur);
  expect(murSeul.x.pertesBaies).toHaveLength(surMur);
  const tout = Object.keys(m.racine.occurrences);
  const deplace = tourner(deplacer(m, tout, { x: 500, y: -20, z: 0 }).modele, tout, { x: 3, y: 4, z: 0 }, { x: 0, y: 0, z: 1 }, 0.7).modele;
  // Un document enregistré puis rouvert garde la même preuve.
  const ensemble = reexporter(JSON.parse(JSON.stringify(deplace)) as Modele);
  expect(ensemble.lies).toBe(liees());
  expect(ensemble.x.pertesBaies).toBeUndefined();
  expect(ensemble.baies.get(porte.ifc!.globalId)).toMatchObject({ largeur: porte.ifc!.baie!.largeur, hauteur: porte.ifc!.baie!.hauteur });
  const agrandi = reexporter(mettreAEchelle(m, tout, { x: 0, y: 0, z: 0 }, 2).modele);
  expect(agrandi.lies).toBe(liees());
  expect([...agrandi.baies.values()].every((b) => b.largeur === null && b.hauteur === null)).toBe(true);
}, 300_000);

it("LOD-P8-R · une ouverture qui porte le GlobalId d'un étage réexporté n'est pas réémise ; un doublon fait échouer la relecture", () => {
  const { porte } = porteEtMur(initiale());
  const etage = guidPlanche("niveau|" + porte.niveau);
  // Document sans étage d'origine (antérieur à Q15) : le GlobalId d'étage est dérivé de l'identifiant du niveau.
  const m = modifierAnnotations(planche(atelierP118.replaceAll(porte.ifc!.baie!.lien!.ouverture, etage)), (a) => {
    for (const [id, { ifc: _origine, ...niveau }] of Object.entries(a.niveaux)) a.niveaux[id] = niveau;
  }).modele;
  expect(porteEtMur(m).porte).toMatchObject({ id: porte.id, niveau: porte.niveau });
  for (const schema of SCHEMAS_IFC) {
    const { x, baies, lies, relecture } = reexporter(m, schema);
    expect(x.contenu.split(`'${etage}'`), schema).toHaveLength(2);
    expect(baies.get(porte.ifc!.globalId)).toMatchObject({ lien: null, largeur: porte.ifc!.baie!.largeur });
    expect(lies).toBe(liees() - 1);
    expect(x.pertesBaies).toEqual([{ baie: porte.ifc!.globalId, motif: "identite-reservee" }]);
    expect(relecture.identique).toBe(true);
  }
  const sain = reexporter(initiale()).x;
  const double = { ...sain, contenu: sain.contenu.replaceAll(porte.ifc!.baie!.lien!.ouverture, globalIdNiveau(initiale().annotations!.niveaux![porte.niveau!]!)) };
  expect(relireIfcStructure(double, "IFC4", double.contenu)).toMatchObject({ identique: false, ecarts: expect.arrayContaining([expect.objectContaining({ cle: "globalIds" })]) });
}, 300_000);
