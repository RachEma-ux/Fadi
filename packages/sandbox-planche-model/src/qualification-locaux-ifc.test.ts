import { describe, expect, it } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import { ajouterRectangle, deplacer, effacerEntites, modeleVide, type Modele } from "./geometrie-libre.js";
import { lireStep, refDe, refsDe, texteDe } from "./ifc-step.js";
import { importerIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { creerLocal, locauxTries, modifierLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { capturerLocauxIfc, qualifierLocauxIfc } from "./qualification-locaux-ifc.js";
import { v3 } from "./vecteur.js";

const version = "temoin-1";
const designation = { numero: "001", nom: "Séjour d’été", usage: "Habitation" };

function emettre(modele: Modele, schema: SchemaIfc, maintenant = new Date(0)) {
  const options = { schema, nom: "Locaux synthétiques", maintenant, reference: null, georef: false };
  return { modele, version, emission: capturerLocauxIfc(modele, options, version) };
}

function niveau(modele: Modele, nom: string, altitude: number) {
  const r = ajouterNiveau(modele, { nom, altitude, hauteur: 3 });
  if (!r.ok) throw new Error(r.erreur);
  return r;
}

function rectangle(modele: Modele, z: number) {
  return ajouterRectangle(modele, v3(0, 0, z), v3(5, 0, 0), v3(0, 4, 0)).modele;
}

function sejour() {
  const rez = niveau(modeleVide(), "Rez", 0);
  const sol = rectangle(rez.modele, 0);
  const face = Object.keys(sol.racine.faces)[0]!;
  const local = creerLocal(rectangle(sol, 2.5), face, { ...designation, hauteur: 2.4 });
  if (!local.ok) throw new Error(local.erreur);
  return { modele: local.modele, id: local.id, niveauId: rez.id, face };
}

function verifierRefus(entree: ReturnType<typeof emettre>) {
  const rapport = qualifierLocauxIfc(entree);
  expect(rapport.motifs).toContain("etat-non-concordant");
  expect(rapport.locaux).toEqual([]);
}

describe.each(SCHEMAS_IFC)("LOD-P7 · locaux Planche en %s", schema => {
  it("distingue le numéro du nom et la hauteur déclarée de la hauteur mesurée", () => {
    const { modele, id, niveauId } = sejour();
    const entree = emettre(modele, schema);
    const avant = structuredClone(entree);
    const rapport = qualifierLocauxIfc(entree);
    expect(entree).toEqual(avant);
    expect(rapport).toMatchObject({ schema, version, acceptationP118: "NE" });
    expect(rapport.locaux).toMatchObject([{
      id, globalId: guidIfc(`local|${id}`), niveauId, identite: true, nom: designation.nom, numero: "001",
      surfaceDeclaree: null, surfaceMesuree: 20, hauteurDeclaree: 2.4, hauteurMesuree: 2.5,
    }]);
    expect(rapport.locaux[0]!.motifs).toContain("surface-non-declaree");

    // Attester séparément le lien effectivement écrit, sans utiliser le rang de l’espace.
    const entites = [...lireStep(entree.emission.contenu).entites.values()];
    const espaces = entites.filter(e => e.type === "IFCSPACE");
    expect(espaces).toHaveLength(1);
    const espace = espaces[0]!;
    expect(texteDe(espace.args[0])).toBe(rapport.locaux[0]!.globalId);
    expect(texteDe(espace.args[2])).toBe("001");
    expect(texteDe(espace.args[7])).toBe(designation.nom);
    expect(espace.args[6]).toBeNull();
    const parents = entites.filter(e => e.type === "IFCRELAGGREGATES" && refsDe(e.args[5]).includes(espace.id));
    expect(parents).toHaveLength(1);
    const etage = entites.find(e => e.id === refDe(parents[0]!.args[4]));
    expect(etage?.type).toBe("IFCBUILDINGSTOREY");
    expect(texteDe(etage?.args[0])).toBe(guidIfc(`niveau|${niveauId}`));
    const placement = entites.find(e => e.id === refDe(espace.args[5]));
    expect(placement?.type).toBe("IFCLOCALPLACEMENT");
    expect(refDe(placement?.args[0])).toBe(refDe(etage?.args[5]));
  });

  it("déduit le trou du sol et ne déduit aucune hauteur de celle du niveau", () => {
    const rez = niveau(modeleVide(), "Rez", 0);
    const sol = ajouterRectangle(rectangle(rez.modele, 0), v3(1, 1, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const face = Object.values(sol.racine.faces).find(f => f.trous.length === 1);
    if (!face) throw new Error("Sol sans trou");
    const local = creerLocal(sol, face.id, designation);
    if (!local.ok) throw new Error(local.erreur);
    const ligne = qualifierLocauxIfc(emettre(local.modele, schema)).locaux[0]!;
    expect(ligne).toMatchObject({ surfaceDeclaree: null, surfaceMesuree: 19, hauteurDeclaree: null, hauteurMesuree: null });
    expect(ligne.motifs).toEqual(expect.arrayContaining(["surface-non-declaree", "hauteur-non-declaree", "hauteur-non-mesuree"]));
  });

  it("deux locaux homonymes gardent leurs GlobalId même si le tri des numéros inverse l’ordre de création", () => {
    const premier = sejour();
    const sol = ajouterRectangle(premier.modele, v3(10, 0, 0), v3(3, 0, 0), v3(0, 3, 0)).modele;
    const face = Object.keys(sol.racine.faces).find(id => !premier.modele.racine.faces[id])!;
    const second = creerLocal(sol, face, { ...designation, numero: "000", hauteur: 2.4 });
    if (!second.ok) throw new Error(second.erreur);
    const { locaux } = qualifierLocauxIfc(emettre(second.modele, schema));
    expect(locaux).toHaveLength(2);
    expect(locaux.find(l => l.id === premier.id)).toMatchObject({
      globalId: guidIfc(`local|${premier.id}`), numero: "001", nom: designation.nom,
      surfaceMesuree: 20, hauteurDeclaree: 2.4, hauteurMesuree: 2.5,
    });
    expect(locaux.find(l => l.id === second.id)).toMatchObject({
      globalId: guidIfc(`local|${second.id}`), numero: "000", nom: designation.nom,
      surfaceMesuree: 9, hauteurDeclaree: 2.4, hauteurMesuree: null,
    });
  });

  it("un contour ouvert conserve seulement la hauteur déclarée", () => {
    const { modele, face } = sejour();
    const ouvert = effacerEntites(modele, [face]).modele;
    const ligne = qualifierLocauxIfc(emettre(ouvert, schema)).locaux[0]!;
    expect(ligne).toMatchObject({ surfaceMesuree: null, hauteurMesuree: null, hauteurDeclaree: 2.4, niveauId: null });
    expect(ligne.motifs).toEqual(expect.arrayContaining(["surface-non-mesuree", "hauteur-non-mesuree", "niveau-non-resolu"]));
  });

  it.each(["absent", "ambigu à 1 mm"])("ne crédite pas un étage %s", cas => {
    let base = modeleVide();
    if (cas !== "absent") {
      const rez = niveau(base, "Rez", 0);
      base = niveau(rez.modele, "Autre", 0.001).modele;
    }
    const sol = rectangle(base, 0);
    const local = creerLocal(sol, Object.keys(sol.racine.faces)[0]!, designation);
    if (!local.ok) throw new Error(local.erreur);
    const ligne = qualifierLocauxIfc(emettre(local.modele, schema)).locaux[0]!;
    expect(ligne.niveauId).toBeNull();
    expect(ligne.motifs).toContain("niveau-non-resolu");
  });

  it("signale la perte du local après réimport et réexport du produit", () => {
    const entree = emettre(sejour().modele, schema);
    const lecture = lireIfcStructure(entree.emission.contenu);
    expect(lecture.espaces).toBe(1);
    const choix = { niveaux: true, trame: false, georef: false };
    const fichier = "local.ifc";
    const retour = importerIfcStructure(modeleVide(), lecture, choix, fichier);
    expect(retour.niveaux).toBe(1);
    expect(locauxTries(retour.modele)).toEqual([]);
    const reexport = { ...emettre(retour.modele, schema), choix, fichier };
    expect(lireIfcStructure(reexport.emission.contenu).espaces).toBe(0);
    const rapport = qualifierLocauxIfc({ ...entree, reexport });
    expect(rapport.motifs).toEqual([]);
    expect(rapport.locaux).toMatchObject([{ identite: true, conserve: false }]);
    expect(rapport.locaux[0]!.motifsRetour).toContain("local-non-reimporte");
  });

  it("ne crédite pas l’aller présenté comme retour, même à GlobalId identique", () => {
    const entree = emettre(sejour().modele, schema);
    const reexport = { ...entree, choix: { niveaux: true, trame: false, georef: false }, fichier: "local.ifc" };
    const rapport = qualifierLocauxIfc({ ...entree, reexport });
    expect(rapport.locaux[0]?.conserve).toBe(false);
    expect(rapport.motifs).toContain("retour-non-concordant");
  });

  it("signale un retour incohérent même sans local à l'aller", () => {
    const entree = emettre(modeleVide(), schema);
    const rapport = qualifierLocauxIfc({ ...entree, reexport: { ...entree, version: "autre" } });
    expect(rapport.motifs).toContain("retour-non-concordant");
  });

  it("refuse une version différente, même lorsque le modèle et le STEP sont inchangés", () => {
    const entree = emettre(sejour().modele, schema);
    verifierRefus({ ...entree, version: "temoin-2" });
  });

  it("refuse un décalage de 1 ms dans les options malgré l’horodatage à la seconde du STEP", () => {
    const entree = emettre(sejour().modele, schema);
    const autre = emettre(entree.modele, schema, new Date(1));
    expect(autre.emission.contenu).toBe(entree.emission.contenu);
    expect(autre.emission.options).not.toEqual(entree.emission.options);
    verifierRefus({ ...entree, emission: { ...entree.emission, options: autre.emission.options } });
  });

  it("un retour discordant reste visible sans annuler les preuves initiales", () => {
    const entree = emettre(sejour().modele, schema);
    const reexport = { ...entree, version: "temoin-2" };
    const ligne = qualifierLocauxIfc({ ...entree, reexport }).locaux[0]!;
    expect(ligne).toMatchObject({ identite: true, conserve: false });
    expect(ligne.motifsRetour).toContain("etat-non-concordant");
  });

  it("refuse le contenu STEP altéré en mémoire", () => {
    const entree = emettre(sejour().modele, schema);
    const contenu = entree.emission.contenu.replace("'001'", "'002'");
    expect(contenu).not.toBe(entree.emission.contenu);
    verifierRefus({ ...entree, emission: { ...entree.emission, contenu } });
  });

  it("refuse une face déplacée depuis l’émission", () => {
    const { modele, face } = sejour();
    const entree = emettre(modele, schema);
    const deplace = deplacer(modele, [face], v3(0, 0, 1)).modele;
    expect(emettre(deplace, schema).emission.contenu).not.toBe(entree.emission.contenu);
    verifierRefus({ ...entree, modele: deplace });
  });

  it("refuse une hauteur déclarée modifiée à STEP identique", () => {
    const { modele, id } = sejour();
    const entree = emettre(modele, schema);
    const modification = modifierLocal(modele, id, { ...designation, hauteur: 2.3 });
    if (!modification.ok) throw new Error(modification.erreur);
    const autre = emettre(modification.modele, schema);
    expect(autre.emission.contenu).toBe(entree.emission.contenu);
    expect(autre.emission.empreinte).not.toBe(entree.emission.empreinte);
    verifierRefus({ ...entree, modele: modification.modele });

    // Avec deux captures valides, l'écart reste attribué au retour, même à GlobalId constant.
    const ligne = qualifierLocauxIfc({ ...entree, reexport: autre }).locaux[0]!;
    expect(ligne.hauteurDeclaree).toBe(2.4);
    expect(ligne.motifsRetour).toContain("hauteur-divergente");
    expect(ligne.conserve).toBe(false);
  });
});
