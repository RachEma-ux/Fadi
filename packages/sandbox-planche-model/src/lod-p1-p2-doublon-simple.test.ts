/**
 * Témoins LOD-P1 (poteau) et LOD-P2 (mur) : une définition STEP répétée À L'IDENTIQUE (doublon simple, sans
 * commentaire ni zéro initial) n'est plus acceptée en silence. Avant LECTEUR-R, `lireStep` gardait la dernière
 * définition d'un `#N=` répété et la qualification passait ; ces témoins sont rouges sans le correctif.
 */
import assert from "node:assert/strict";
import { describe, expect, it, vi } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import { ajouterRectangle, grouper, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { lireStep } from "./ifc-step.js";
import { classerObjetIfc, exporterIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-12-21T00:00:00Z");
const CLASSES = [
  { lot: "LOD-P1", classe: "IfcColumn", type: "IFCCOLUMN", nom: "Poteau témoin", cote: [0.3, 0.4] },
  { lot: "LOD-P2", classe: "IfcWall", type: "IFCWALL", nom: "Mur témoin", cote: [4, 0.2] },
] as const;

function temoin(schema: SchemaIfc, c: (typeof CLASSES)[number]) {
  const rez = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
  assert(rez.ok);
  let occurrence: string;
  let pose: ReturnType<typeof modeleVide>;
  if (c.classe === "IfcWall") {
    // Mur natif de la Planche, comme la qualification LOD-P2 (qualification-murs-ifc.test.ts).
    const mur = poserMurs(rez.modele, [[v3(0, 0, 0), v3(c.cote[0], 0, 0)]], { epaisseur: c.cote[1], hauteur: 2.5, reference: "axe" });
    assert(mur.ok);
    occurrence = Object.values(mur.modele.annotations!.murs!)[0]!.occurrence;
    pose = mur.modele;
  } else {
    const rectangle = ajouterRectangle(rez.modele, v3(0, 0, 0), v3(c.cote[0], 0, 0), v3(0, c.cote[1], 0)).modele;
    const groupe = grouper(rectangle, Object.keys(rectangle.racine.faces), { genre: "composant", nom: c.nom });
    const classe = classerObjetIfc(groupe.modele, groupe.occurrence, c.classe, "");
    assert(classe.ok);
    occurrence = groupe.occurrence;
    pose = classe.modele;
  }
  const modele = rattacherOccurrencesNiveau(pose, [occurrence], rez.id).modele;
  const contenu = exporterIfcStructure(modele, {
    schema, nom: "Témoin doublon simple", maintenant: DATE, georef: false, reference: null,
  }).contenu;
  const produit = [...lireStep(contenu).entites.values()].find(e => e.type.startsWith(c.type));
  assert(produit, `${c.type} absent de l'export`);
  const demande = {
    occurrenceId: occurrence,
    globalId: guidIfc(`objet|${occurrence}`),
    classe: c.classe,
    niveau: { id: rez.id, altitude: 0 },
  };
  return { contenu, produit, demande };
}

function doubler(contenu: string, motif: RegExp): string {
  const resultat = contenu.replace(motif, ligne => `${ligne}\n${ligne}`);
  assert.notEqual(resultat, contenu, "Le témoin doit réellement répéter une définition");
  return resultat;
}

describe.each(SCHEMAS_IFC)("Doublon STEP simple en %s", schema => {
  it.each(CLASSES)("$lot : produit $classe défini deux fois à l'identique, refusé", c => {
    const { contenu, produit, demande } = temoin(schema, c);
    const relireCorps = vi.fn(lireIfcStructure);
    expect(creerLecteurQualificationIfc(contenu, relireCorps).lireIdentite(demande)).toMatchObject({ ok: true });
    const double = doubler(contenu, new RegExp(`^#${produit.id}=.*;$`, "m"));
    relireCorps.mockClear();
    expect(creerLecteurQualificationIfc(double, relireCorps).lireIdentite(demande)).toMatchObject({
      ok: false, motif: "definition-step-dupliquee",
    });
    expect(relireCorps).not.toHaveBeenCalled();
  });

  it.each(CLASSES)("$lot : contenance du $classe définie deux fois à l'identique, refusée", c => {
    const { contenu, demande } = temoin(schema, c);
    const double = doubler(contenu, /^#\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE.*;$/m);
    expect(creerLecteurQualificationIfc(double, lireIfcStructure).lireIdentite(demande)).toMatchObject({
      ok: false, motif: "definition-step-dupliquee",
    });
  });
});
