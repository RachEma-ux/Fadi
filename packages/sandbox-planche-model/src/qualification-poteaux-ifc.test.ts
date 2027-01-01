import { describe, expect, it } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import {
  ajouterFaceContour, copier, grouper, modeleVide, pousserTirer, rattacherOccurrencesNiveau, rotation, transformer, translation,
  type Modele,
} from "./geometrie-libre.js";
import { lireStep, refsDe, refDe, texteDe } from "./ifc-step.js";
import {
  classerObjetIfc, exporterIfcStructure, lireIfcStructure, relireIfcStructure, SCHEMAS_IFC,
  type OptionsExportIfcStructure, type SectionPoteauPlancheAttestee,
} from "./ifc-structure.js";
import { ajouterNiveau } from "./niveaux.js";
import { qualifierPoteauxIfc } from "./qualification-poteaux-ifc.js";
import { maillagesPlanche } from "./representation.js";
import { empreinteModele } from "./versions-l7.js";
import { v3 } from "./vecteur.js";

const EXPORT: OptionsExportIfcStructure = {
  schema: "IFC4X3_ADD2", georef: false, reference: null, nom: "Témoin synthétique Q08", maintenant: new Date("2026-12-20T00:00:00Z"),
};
const PLANCHE = "qualif-temoin";
const SOURCE = "Témoin structure S-01, révision 2";
const LARGEUR = 0.3;
const PROFONDEUR = 0.4;
const HAUTEUR = 2.5;

function ok<T extends { ok: boolean }>(resultat: T): Extract<T, { ok: true }> {
  if (!resultat.ok) throw new Error(JSON.stringify(resultat));
  return resultat as Extract<T, { ok: true }>;
}

function temoin(forme: "rectangle" | "triangle" = "rectangle") {
  const bas = ok(ajouterNiveau(modeleVide(), { nom: "Niveau 1", altitude: 0, hauteur: 3 }));
  const haut = ok(ajouterNiveau(bas.modele, { nom: "Niveau 2", altitude: 3, hauteur: 3 }));
  const coins = [v3(0, 0, 0), v3(LARGEUR, 0, 0), v3(LARGEUR, PROFONDEUR, 0), v3(0, PROFONDEUR, 0)];
  const profil = ajouterFaceContour(haut.modele, forme === "rectangle" ? coins : coins.slice(0, 3), v3(0, 0, 1)).modele;
  const face = Object.values(profil.racine.faces)[0]!;
  const corps = pousserTirer(profil, face.id, face.normale.z > 0 ? HAUTEUR : -HAUTEUR).modele;
  const groupe = grouper(corps, Object.keys(corps.racine.faces), { genre: "composant", nom: "Poteau témoin" });
  const occurrenceId = groupe.occurrence;
  const classe = ok(classerObjetIfc(groupe.modele, occurrenceId, "IfcColumn", "Témoin Q08")).modele;
  const modele = rattacherOccurrencesNiveau(classe, [occurrenceId], bas.id).modele;
  return { modele, occurrenceId, niveauId: bas.id, autreNiveau: haut.id };
}

function attestation(
  exemple: Pick<ReturnType<typeof temoin>, "modele" | "occurrenceId" | "niveauId">,
): SectionPoteauPlancheAttestee {
  return {
    plancheId: PLANCHE, empreinteModele: empreinteModele(exemple.modele), occurrenceId: exemple.occurrenceId,
    niveauId: exemple.niveauId, sourceStructure: SOURCE, profil: "rectangle",
    largeurM: LARGEUR, profondeurM: PROFONDEUR, hauteurM: HAUTEUR,
  };
}

function exporter(modele: Modele, preuves: readonly SectionPoteauPlancheAttestee[], options = EXPORT) {
  return exporterIfcStructure(modele, { ...options, qualificationPoteaux: { plancheId: PLANCHE, preuves } });
}

describe("LOD-P1 · qualification des poteaux Planche", () => {
  it.each(SCHEMAS_IFC)("relit un IfcColumn attesté sur le même niveau en %s sans changer le STEP", (schema) => {
    const exemple = temoin();
    const { modele, occurrenceId, niveauId } = exemple;
    const etatAvant = JSON.stringify(modele);
    const options = { ...EXPORT, schema };
    const historique = exporterIfcStructure(modele, options);
    const resultat = exporter(modele, [attestation(exemple)], options);
    const globalId = guidIfc(`objet|${occurrenceId}`);
    expect(resultat.poteauxQualifies).toEqual([{
      occurrenceId, niveauId, globalId, sourceStructure: SOURCE, sectionM2: 0.12, volumeM3: 0.3, motifs: [],
    }]);
    const lecture = lireIfcStructure(resultat.contenu);
    const etage = guidIfc(`niveau|${niveauId}`);
    expect(lecture.objets).toMatchObject([{ classe: "IfcColumn", globalId, etage: etage }]);
    expect(lecture.etages.find(e => e.globalId === etage)?.altitude).toBe(0);
    const entites = [...lireStep(resultat.contenu).entites.values()];
    const produit = entites.find(e => e.type === "IFCCOLUMN" && texteDe(e.args[0]) === globalId)!;
    const structure = entites.find(e => e.type === "IFCBUILDINGSTOREY" && texteDe(e.args[0]) === etage)!;
    const contenance = entites.filter(e => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(e.args[4]).includes(produit.id));
    expect(contenance.map(e => refDe(e.args[5]))).toEqual([structure.id]);
    expect(relireIfcStructure(resultat, schema, resultat.contenu).identique).toBe(true);
    expect(resultat.contenu).toBe(historique.contenu);
    expect(JSON.stringify(modele)).toBe(etatAvant);
  });

  it("ne transfère pas une attestation à une autre occurrence de la définition", () => {
    const exemple = temoin();
    const { occurrenceId, autreNiveau } = exemple;
    const copie = copier(exemple.modele, [occurrenceId], v3(1, 2, 3)).modele;
    const autre = Object.keys(copie.racine.occurrences).find(id => id !== occurrenceId)!;
    const modele = rattacherOccurrencesNiveau(copie, [autre], autreNiveau).modele;
    expect(modele.racine.occurrences[autre]?.definition).toBe(modele.racine.occurrences[occurrenceId]?.definition);
    const rapport = exporter(modele, [attestation({ ...exemple, modele })]).poteauxQualifies!;
    expect(rapport.find(p => p.occurrenceId === occurrenceId)).toMatchObject({ sectionM2: 0.12, volumeM3: 0.3 });
    expect(rapport.find(p => p.occurrenceId === autre)).toMatchObject({
      niveauId: autreNiveau, sectionM2: null, volumeM3: null, motifs: ["section-non-attestee"],
    });
  });

  it("retient une section vérifiée sans faire passer la hauteur d'étage pour une hauteur attestée", () => {
    const exemple = temoin();
    const { hauteurM: _nonAttestee, ...section } = attestation(exemple);
    expect(exporter(exemple.modele, [section]).poteauxQualifies).toMatchObject([{
      sectionM2: 0.12, volumeM3: null, motifs: ["hauteur-non-attestee"],
    }]);
  });

  it.each([
    { cas: "absence", variantes: () => [], motif: "section-non-attestee" },
    { cas: "autre version", variantes: p => [{ ...p, empreinteModele: "ancienne révision" }], motif: "section-non-attestee" },
    { cas: "autre niveau", variantes: (p, exemple) => [{ ...p, niveauId: exemple.autreNiveau }], motif: "section-non-concordante" },
    { cas: "association ambiguë", variantes: p => [p, p], motif: "section-ambigue" },
  ] satisfies readonly {
    cas: string;
    variantes: (p: SectionPoteauPlancheAttestee, exemple: ReturnType<typeof temoin>) => readonly SectionPoteauPlancheAttestee[];
    motif: string;
  }[])("écarte une preuve non exploitable ($cas)", ({ variantes, motif }) => {
    const exemple = temoin();
    const resultat = exporter(exemple.modele, variantes(attestation(exemple), exemple));
    expect(resultat.poteauxQualifies).toMatchObject([{ sectionM2: null, volumeM3: null, motifs: [motif] }]);
  });

  it("qualifie le même profil tourné autour de la verticale", () => {
    const exemple = temoin();
    const modele = transformer(exemple.modele, [exemple.occurrenceId], rotation(v3(0, 0, 0), v3(0, 0, 1), Math.PI / 6)).modele;
    expect(exporter(modele, [attestation({ ...exemple, modele })]).poteauxQualifies).toMatchObject([{
      sectionM2: 0.12, volumeM3: 0.3, motifs: [],
    }]);
  });

  it("refuse une section triangulaire de même boîte englobante", () => {
    const exemple = temoin("triangle");
    expect(exporter(exemple.modele, [attestation(exemple)]).poteauxQualifies?.[0]).toMatchObject({
      sectionM2: null, volumeM3: null, motifs: ["corps-ifc-non-concordant"],
    });
  });

  it.each([
    { cause: "unité modifiée", motif: "corps-ifc-non-concordant" },
    { cause: "GUID de contenance répété", motif: "definition-step-dupliquee" },
    { cause: "contenance doublée", motif: "lien-ifc-non-concordant" },
    { cause: "corps déplacé", motif: "corps-ifc-non-concordant" },
  ])("écarte un IFC divergent ($cause) malgré une preuve valide", ({ cause, motif }) => {
    const exemple = temoin();
    const { modele, occurrenceId } = exemple;
    const globalId = guidIfc(`objet|${occurrenceId}`);
    const maillage = maillagesPlanche(modele).find(objet => objet.id === occurrenceId)!;
    const contenu = exporterIfcStructure(modele, EXPORT).contenu;
    let divergent: string;
    if (cause === "unité modifiée") {
      divergent = contenu.replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)");
    } else if (cause === "contenance doublée" || cause === "GUID de contenance répété") {
      const ligne = contenu.split("\n").find(s => s.includes("=IFCRELCONTAINEDINSPATIALSTRUCTURE("))!;
      const copie = ligne.replace(/^#\d+/, "#9999");
      const duplication = cause === "GUID de contenance répété" ? copie
        : copie.replace(/'[^']+'/, () => `'${guidIfc("autre contenance")}'`);
      divergent = contenu.replace("\nENDSEC;\nEND-ISO-10303-21;", `\n${duplication}\nENDSEC;\nEND-ISO-10303-21;`);
    } else {
      const deplace = transformer(modele, [occurrenceId], translation(v3(1, 0, 0))).modele;
      divergent = exporterIfcStructure(deplace, EXPORT).contenu;
    }
    expect(divergent).not.toBe(contenu);
    expect(qualifierPoteauxIfc(
      modele,
      divergent,
      [{ occurrenceId, globalId, maillage }],
      { plancheId: PLANCHE, preuves: [attestation(exemple)] },
      lireIfcStructure,
    )).toMatchObject([{ globalId, sectionM2: null, volumeM3: null, motifs: [motif] }]);
  });
});
