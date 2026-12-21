import assert from "node:assert/strict";
import { describe, expect, it, vi } from "vitest";
import { chaineIfc, guidIfc } from "./echanges-ifc.js";
import { ajouterRectangle, grouper, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { lireStep, type EntiteIfcStep } from "./ifc-step.js";
import {
  classerObjetIfc, exporterIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc,
} from "./ifc-structure.js";
import { creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-12-20T00:00:00Z");

function exporterTemoin(modele: ReturnType<typeof modeleVide>, schema: SchemaIfc) {
  return exporterIfcStructure(modele, {
    schema, nom: "Témoin parseur STEP", maintenant: DATE, georef: false, reference: null,
  }).contenu;
}

/** Un local, deux niveaux et un rectangle libre produisent l'effectif de référence dans les trois schémas. */
function temoinSections(schema: SchemaIfc): string {
  const rez = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
  assert(rez.ok);
  const haut = ajouterNiveau(rez.modele, { nom: "Étage", altitude: 3, hauteur: 3 });
  assert(haut.ok);
  const rectangle = ajouterRectangle(haut.modele, v3(0, 0, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
  const face = Object.keys(rectangle.racine.faces)[0];
  assert(face);
  const local = creerLocal(rectangle, face, { numero: "T1", nom: "Local témoin" });
  assert(local.ok);
  return exporterTemoin(local.modele, schema);
}

function temoinProduit(schema: SchemaIfc) {
  const rez = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
  assert(rez.ok);
  const rectangle = ajouterRectangle(rez.modele, v3(0, 0, 0), v3(0.3, 0, 0), v3(0, 0.4, 0)).modele;
  const groupe = grouper(rectangle, Object.keys(rectangle.racine.faces), { genre: "composant", nom: "Poteau témoin" });
  const classe = classerObjetIfc(groupe.modele, groupe.occurrence, "IfcColumn", "");
  assert(classe.ok);
  const modele = rattacherOccurrencesNiveau(classe.modele, [groupe.occurrence], rez.id).modele;
  const contenu = exporterTemoin(modele, schema);
  const entites = lireStep(contenu).entites;
  const produit = [...entites.values()].find(e => e.type === "IFCCOLUMN");
  assert(produit);
  return {
    contenu, produit,
    demande: {
      occurrenceId: groupe.occurrence,
      globalId: guidIfc(`objet|${groupe.occurrence}`),
      classe: "IfcColumn",
      niveau: { id: rez.id, altitude: 0 },
    },
  };
}

function remplacer(contenu: string, motif: RegExp | string, transform: (texte: string) => string): string {
  const resultat = contenu.replace(motif, transform);
  assert.notEqual(resultat, contenu, "Le témoin doit réellement modifier le STEP");
  return resultat;
}

function modifierProduit(contenu: string, produit: EntiteIfcStep, transform: (texte: string) => string): string {
  return remplacer(contenu, new RegExp(`^#${produit.id}=.*;$`, "m"), transform);
}

describe.each(SCHEMAS_IFC)("Sections STEP et identité directe en %s", schema => {
  it("ignore DATA; dans un commentaire de l'en-tête et conserve toutes les entités", () => {
    const contenu = temoinSections(schema);
    const attendu = lireStep(contenu);
    expect(attendu.entites.size).toBe(schema === "IFC2X3" ? 50 : 35);
    const commente = remplacer(contenu, "HEADER;", ligne => ligne + "\n/* DATA; */");
    const relu = lireStep(commente);
    expect(relu.entites.size).toBe(attendu.entites.size);
    expect(relu).toEqual(attendu);
  });

  it("ignore DATA; et ENDSEC; dans une chaîne d'en-tête avec apostrophe doublée", () => {
    const contenu = temoinSections(schema);
    const modifie = remplacer(contenu, /^FILE_DESCRIPTION\(.*\);$/m,
      () => "FILE_DESCRIPTION(('L''entête de la pièce indique DATA; puis ENDSEC;'),'2;1');");
    const attendu = lireStep(contenu);
    const relu = lireStep(modifie);
    expect(relu.entites.size).toBe(attendu.entites.size);
    expect(relu).toEqual(attendu);
  });

  it("ignore ENDSEC; dans un commentaire de DATA sans interrompre la lecture", () => {
    const contenu = temoinSections(schema);
    const modifie = remplacer(contenu, /^DATA;$/m, ligne => ligne + "\n/* ENDSEC; #1=ENTITE_FICTIVE(); */");
    expect(lireStep(modifie)).toEqual(lireStep(contenu));
  });

  it("refuse la définition répétée d'un produit, même si la seconde rétablit la classe attendue", () => {
    const { contenu, produit, demande } = temoinProduit(schema);
    const relireCorps = vi.fn(lireIfcStructure);
    const temoinValide = creerLecteurQualificationIfc(contenu, relireCorps).lireIdentite(demande);
    expect(temoinValide).toMatchObject({ ok: true, globalId: demande.globalId, niveauId: demande.niveau.id });

    for (const prefixe of ["", "0"]) {
      const repetee = modifierProduit(contenu, produit, ligne => {
        const discordante = ligne.replace(/^#\d+=IFCCOLUMN\(/, `#${prefixe}${produit.id}=IFCBEAM(`);
        assert.notEqual(discordante, ligne);
        return discordante + "\n" + ligne;
      });
      expect(creerLecteurQualificationIfc(repetee, relireCorps).lireIdentite(demande)).toMatchObject({
        ok: false, motif: "definition-step-dupliquee",
      });
    }
    expect(relireCorps).not.toHaveBeenCalled();
  });

  it("ignore les pseudo-définitions STEP dans un commentaire et dans le nom du produit", () => {
    const { contenu, produit, demande } = temoinProduit(schema);
    const commentaire = remplacer(contenu, /^DATA;$/m, ligne =>
      ligne + `\n/* #${produit.id}=IFCBEAM(); DATA; ENDSEC; */`,
    );
    const avecNom = modifierProduit(commentaire, produit, ligne => remplacer(ligne, chaineIfc("Poteau témoin"), () =>
      chaineIfc(`L'annotation #${produit.id}=IFCBEAM(); cite DATA; et ENDSEC;`),
    ));
    const relireCorps = vi.fn(lireIfcStructure);
    expect(lireStep(avecNom).entites.size).toBe(lireStep(contenu).entites.size);
    expect(creerLecteurQualificationIfc(avecNom, relireCorps).lireIdentite(demande)).toMatchObject({
      ok: true, globalId: demande.globalId, niveauId: demande.niveau.id,
    });
    expect(relireCorps).not.toHaveBeenCalled();
  });
});

it.each(SCHEMAS_IFC)("conserve l’identité directe hors d’un doublon STEP en %s", schema => {
  const { contenu, produit, demande } = temoinProduit(schema);
  const n = Math.max(...lireStep(contenu).entites.keys()) + 1;
  const ajout = `#${n}=IFCCARTESIANPOINT((0.,0.,0.));\n`;
  const modifie = modifierProduit(contenu, produit, ligne => ajout + ajout + ligne);
  expect(creerLecteurQualificationIfc(modifie, lireIfcStructure).lireIdentite(demande)).toMatchObject({ ok: true });
});

it.each(SCHEMAS_IFC)("refuse la contenance répétée du produit en %s", schema => {
  const { contenu, demande } = temoinProduit(schema);
  const double = remplacer(contenu, /^#\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE.*;$/m,
    ligne => ligne + "\n" + ligne.replace("=", "/* note */="));
  const n = Math.max(...lireStep(contenu).entites.keys()) + 1;
  const autre = `#${n}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("hors-preuve")}',$,$,$,(#${n + 1}),#${n + 2});\n`;
  const horsPreuve = remplacer(contenu, /^DATA;$/m, ligne => ligne + "\n" + autre + autre);
  expect(creerLecteurQualificationIfc(horsPreuve, lireIfcStructure).lireIdentite(demande)).toMatchObject({ ok: true });
  const lecteur = creerLecteurQualificationIfc(double, lireIfcStructure);
  expect(lecteur.lireIdentite(demande)).toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
});

describe.each(SCHEMAS_IFC)("preuve d’unité en %s", schema => {
  it.each(["L+L", "L+M", "L+L+M", "M+L+L"])("refuse le projet %s avant de lire le corps", variante => {
    const { contenu, demande } = temoinProduit(schema);
    const fichier = remplacer(contenu, /^#\d+=IFCPROJECT.*;$/m, ligne =>
      variante.split("+").map(c => c === "L" ? ligne : ligne.replace(/^#\d+/, "#99999")).join("\n"));
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(fichier, relire);
    expect(lecteur.lireIdentite(demande)).toMatchObject({ ok: true });
    expect(lecteur.lire(demande)).toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
    expect(relire).not.toHaveBeenCalled();
  });

  it("conserve le corps si une identité étrangère est ambiguë", () => {
    const { contenu, demande } = temoinProduit(schema);
    const fichier = remplacer(contenu, /^#\d+=IFCSITE.*;$/m, ligne =>
      ligne + "\n" + ligne.replace(/^#\d+/, "#99999"));
    expect(creerLecteurQualificationIfc(fichier, lireIfcStructure).lire(demande)).toMatchObject({ ok: true });
  });

  it("refuse la contenance dont le GlobalId est partagé par deux numéros", () => {
    const { contenu, demande } = temoinProduit(schema);
    const fichier = remplacer(contenu, /^#\d+=IFCRELCONTAINEDINSPATIALSTRUCTURE.*;$/m, ligne =>
      ligne + "\n" + ligne.replace(/^#\d+/, "#99999"));
    expect(creerLecteurQualificationIfc(fichier, lireIfcStructure).lireIdentite(demande))
      .toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
  });
});
