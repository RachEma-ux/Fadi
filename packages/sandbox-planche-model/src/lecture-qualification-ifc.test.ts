import assert from "node:assert/strict";
import { describe, expect, it, vi } from "vitest";
import { guidIfc } from "./echanges-ifc.js";
import {
  ajouterRectangle, grouper, modeleVide, pousserTirer, rattacherOccurrencesNiveau, type Id,
} from "./geometrie-libre.js";
import { enumDe, lireStep, refDe, refsDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import { classerObjetIfc, exporterIfcStructure, lireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { creerLecteurQualificationIfc } from "./lecture-qualification-ifc.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

type Requete = Parameters<ReturnType<typeof creerLecteurQualificationIfc>["lire"]>[0];

function temoin(schema: SchemaIfc = "IFC4X3_ADD2") {
  const rez = ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 });
  assert(rez.ok);
  const etage = ajouterNiveau(rez.modele, { nom: "Étage", altitude: 3, hauteur: 3 });
  assert(etage.ok);

  const rectangle = ajouterRectangle(etage.modele, v3(0, 0, 0), v3(0.3, 0, 0), v3(0, 0.4, 0)).modele;
  const face = Object.values(rectangle.racine.faces)[0];
  assert(face);
  const extrusion = pousserTirer(rectangle, face.id, face.normale.z > 0 ? 2.5 : -2.5).modele;
  const groupe = grouper(extrusion, Object.keys(extrusion.racine.faces), { genre: "composant", nom: "Poteau témoin" });
  const classe = classerObjetIfc(groupe.modele, groupe.occurrence, "IfcColumn", "");
  assert(classe.ok);

  const m = rattacherOccurrencesNiveau(classe.modele, [groupe.occurrence], rez.id).modele;
  const pose = poserMurs(m, [[v3(2, 0, 3), v3(5, 0, 3)]], { epaisseur: 0.2, hauteur: 2.6, reference: "axe" });
  assert(pose.ok);
  const idMur = pose.ids[0];
  assert(idMur);
  const mur = pose.modele.annotations?.murs?.[idMur]?.occurrence;
  assert(mur);
  const modele = rattacherOccurrencesNiveau(pose.modele, [mur], etage.id).modele;
  const contenu = exporterIfcStructure(modele, {
    schema, georef: false, reference: null, nom: "Lecteur commun - témoin IFC", maintenant: new Date("2026-12-20T00:00:00Z"),
  }).contenu;

  const requete = (id: Id, classe: Requete["classe"], niveau: Requete["niveau"]): Requete => ({
    occurrenceId: id, globalId: guidIfc(`objet|${id}`), classe, niveau,
  });
  return {
    contenu,
    poteau: requete(groupe.occurrence, "IfcColumn", { id: rez.id, altitude: 0 }),
    mur: requete(mur, "IfcWall", { id: etage.id, altitude: 3 }),
  };
}

function trouverEntite(
  entities: Iterable<EntiteIfcStep>, predicat: (entite: EntiteIfcStep) => boolean,
): EntiteIfcStep {
  const entite = [...entities].find(predicat);
  assert(entite, "L'entité attendue manque dans le fichier IFC témoin");
  return entite;
}

function modifierLigne(contenu: string, id: number, modifier: (ligne: string) => string): string {
  const expression = new RegExp(`^#${id}=.*;$`, "m");
  assert(expression.test(contenu), `Ligne STEP #${id} absente du témoin`);
  const resultat = contenu.replace(expression, modifier);
  assert.notEqual(resultat, contenu, `La ligne STEP #${id} doit être changée`);
  return resultat;
}

describe("Lecteur commun de qualification IFC Planche", () => {
  /** Le poteau du témoin écrit en volée : l'étage ne contient que l'escalier qui l'agrège. */
  function volee(schema: SchemaIfc) {
    const { contenu, poteau } = temoin(schema);
    const { entites } = lireStep(contenu);
    const objet = trouverEntite(entites.values(), (e) => texteDe(e.args[0]) === poteau.globalId);
    const contenance = trouverEntite(entites.values(), (e) => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(e.args[4]).includes(objet.id));
    const escalier = Math.max(...entites.keys()) + 1;
    let s = modifierLigne(contenu, objet.id, (l) => l.replace("=IFCCOLUMN(", "=IFCSTAIRFLIGHT(").replace(/\);$/, ",$,$,$,$);"));
    s = modifierLigne(s, contenance.id, (l) => l.replace(new RegExp(`#${objet.id}(?=[,)])`), `#${escalier}`));
    const lien = (n: number, parent: number) => `#${n}=IFCRELAGGREGATES('${guidIfc(`lien|${n}`)}',$,$,$,#${parent},(#${objet.id}));\n`;
    const produit = `#${escalier}=IFCSTAIR('${guidIfc("escalier")}',$,'E',$,$,$,$,$,.NOTDEFINED.);\n`;
    const fin = s.lastIndexOf("ENDSEC;");
    return { demande: { ...poteau, classe: "IfcStairFlight" }, escalier, ecrire: (...lignes: string[]) => s.slice(0, fin) + lignes.join("") + s.slice(fin), produit, lien };
  }
  it.each(SCHEMAS_IFC)("une volée est dans l'étage de l'escalier qui l'agrège, et de lui seul, en %s", (schema) => {
    const { demande, escalier, ecrire, produit, lien } = volee(schema);
    const lire = (contenu: string) => creerLecteurQualificationIfc(contenu, lireIfcStructure).lireIdentite(demande);
    expect(lire(ecrire(produit, lien(escalier + 1, escalier)))).toMatchObject({ ok: true, niveauId: demande.niveau?.id });
    const refus = { ok: false, motif: "lien-ifc-non-concordant" };
    expect(lire(ecrire(produit)), "sans agrégation").toMatchObject(refus);
    expect(lire(ecrire(produit, lien(escalier + 1, escalier), lien(escalier + 2, escalier))), "agrégée deux fois").toMatchObject(refus);
    expect(lire(ecrire(produit.replace("IFCSTAIR(", "IFCRAMP("), lien(escalier + 1, escalier))), "portée par une rampe").toMatchObject(refus);
    expect(lire(ecrire(produit, lien(escalier + 1, escalier), lien(escalier + 1, escalier))), "relation répétée").toMatchObject({ ok: false, motif: "definition-step-dupliquee" });
  });

  it.each(SCHEMAS_IFC)("relit un poteau et un mur dans leur niveau en %s", (schema) => {
    const { contenu, poteau, mur } = temoin(schema);
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(contenu, relire);
    const objetsAttendus = lireIfcStructure(contenu).objets;

    for (const demande of [poteau, mur]) {
      const corps = objetsAttendus.find(objet => objet.globalId === demande.globalId);
      assert(corps);
      expect(corps.classe).toBe(demande.classe);
      expect(corps.etage).toBe(guidIfc(`niveau|${demande.niveau?.id}`));
      expect(corps.positions.length).toBeGreaterThan(0);
      expect(corps.triangles.length).toBeGreaterThan(0);

      const resultat = lecteur.lire(demande);
      expect(resultat).toMatchObject({
        ok: true, occurrenceId: demande.occurrenceId, globalId: demande.globalId, niveauId: demande.niveau?.id,
        corps: { globalId: corps.globalId, classe: corps.classe, etage: corps.etage, positions: corps.positions, triangles: corps.triangles },
      });
    }
    expect(relire).toHaveBeenCalled();
    expect(relire.mock.calls.every(([fichier]) => fichier === contenu)).toBe(true);
  });

  it("établit l'identité et la contenance sans lire le maillage", () => {
    const { contenu, poteau } = temoin();
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(contenu, relire);
    expect(lecteur.lireIdentite(poteau)).toMatchObject({
      ok: true, occurrenceId: poteau.occurrenceId, globalId: poteau.globalId, niveauId: poteau.niveau?.id,
    });
    expect(relire).not.toHaveBeenCalled();
  });

  it("reconnaît le nom STEP de la classe dans la même relecture", () => {
    const { contenu, poteau } = temoin();
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(contenu, relire);
    const lecture = lecteur.lire(poteau);
    expect(lecture.ok).toBe(true);
    expect(lecteur.lire({ ...poteau, classe: "IFCCOLUMN" })).toEqual(lecture);
    expect(relire).toHaveBeenCalledExactlyOnceWith(contenu);
  });

  it("distingue le niveau absent et le mauvais niveau de contenance", () => {
    const { contenu, poteau, mur } = temoin();
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(contenu, relire);
    expect(lecteur.lire({ ...poteau, niveau: null })).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, niveauId: null, motif: "niveau-non-resolu",
    });
    expect(lecteur.lire({ ...poteau, niveau: mur.niveau })).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, motif: "lien-ifc-non-concordant",
    });
    assert(poteau.niveau);
    expect(lecteur.lire({ ...poteau, niveau: { ...poteau.niveau, altitude: 3 } })).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, motif: "lien-ifc-non-concordant",
    });
    expect(relire).not.toHaveBeenCalled();
  });

  it.each(["absent", "dupliqué", "duplicata d'autre classe"] as const)("refuse un produit %s", variante => {
    const { contenu, poteau } = temoin();
    const entites = lireStep(contenu).entites;
    const produit = trouverEntite(entites.values(), e => texteDe(e.args[0]) === poteau.globalId);
    const nouveauId = Math.max(...entites.keys()) + 1;
    const fichier = modifierLigne(contenu, produit.id, ligne => {
      if (variante === "absent") return "";
      const copie = ligne.replace(/^#\d+=/, `#${nouveauId}=`);
      return ligne + "\n" + (variante === "dupliqué" ? copie : copie.replace("IFCCOLUMN(", "IFCWALL("));
    });
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(fichier, relire);
    expect(lecteur.lire(poteau)).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId,
      motif: variante === "absent" ? "lien-ifc-non-concordant" : "definition-step-dupliquee",
    });
    expect(relire).not.toHaveBeenCalled();
  });

  it.each(["absente", "dupliquée", "produit répété dans une relation"] as const)("refuse une contenance %s", variante => {
    const { contenu, poteau } = temoin();
    const entites = lireStep(contenu).entites;
    const produit = trouverEntite(entites.values(), e => texteDe(e.args[0]) === poteau.globalId);
    const relation = trouverEntite(entites.values(), e =>
      e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE" && refsDe(e.args[4]).includes(produit.id),
    );
    const nouveauId = Math.max(...entites.keys()) + 1;
    const fichier = modifierLigne(contenu, relation.id, ligne => {
      if (variante === "absente") return "";
      if (variante === "produit répété dans une relation") {
        return ligne.replace(`(#${produit.id})`, `(#${produit.id},#${produit.id})`);
      }
      const copie = ligne.replace(/^#\d+=/, `#${nouveauId}=`).replace(
        `'${texteDe(relation.args[0])}'`,
        `'${guidIfc("deuxième contenance du poteau témoin")}'`,
      );
      return ligne + "\n" + copie;
    });
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(fichier, relire);
    expect(lecteur.lire(poteau)).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, motif: "lien-ifc-non-concordant",
    });
    expect(relire).not.toHaveBeenCalled();
  });

  it.each(["absente", "en millimètres"] as const)("refuse l'unité de longueur %s", variante => {
    const { contenu, poteau } = temoin();
    const unite = trouverEntite(lireStep(contenu).entites.values(), e =>
      e.type === "IFCSIUNIT" && enumDe(e.args[1]) === "LENGTHUNIT",
    );
    const fichier = modifierLigne(contenu, unite.id, ligne =>
      variante === "absente" ? "" : ligne.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE."),
    );
    const relire = vi.fn(lireIfcStructure);
    const lecteur = creerLecteurQualificationIfc(fichier, relire);
    expect(lecteur.lire(poteau)).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, motif: "unite-ifc-non-concordante",
    });
    expect(relire).not.toHaveBeenCalled();
  });

  it("refuse un produit sans représentation Body, même si un maillage lui est fourni", () => {
    const { contenu, poteau } = temoin();
    const entites = lireStep(contenu).entites;
    const produit = trouverEntite(entites.values(), e => texteDe(e.args[0]) === poteau.globalId);
    const forme = entites.get(refDe(produit.args[6]) ?? -1);
    assert(forme);
    const corps = trouverEntite(entites.values(), e =>
      refsDe(forme.args[2]).includes(e.id) && e.type === "IFCSHAPEREPRESENTATION" && texteDe(e.args[1]) === "Body",
    );
    const fichier = modifierLigne(contenu, corps.id, ligne => ligne.replace("'Body'", "'Axis'"));
    const relire = vi.fn(() => lireIfcStructure(contenu));
    const lecteur = creerLecteurQualificationIfc(fichier, relire);
    expect(lecteur.lire(poteau)).toMatchObject({
      ok: false, occurrenceId: poteau.occurrenceId, motif: "corps-ifc-non-concordant",
    });
  });

  it.each(["absent", "dupliqué", "autre classe", "autre étage", "triangles absents"] as const)(
    "refuse le corps relu %s",
    (variante) => {
      const { contenu, poteau, mur } = temoin();
      const { objets } = lireIfcStructure(contenu);
      const corps = objets.find(objet => objet.globalId === poteau.globalId);
      assert(corps && mur.niveau);
      const autreEtage = guidIfc(`niveau|${mur.niveau.id}`);
      const relire = vi.fn((fichier: string) => {
        expect(fichier).toBe(contenu);
        switch (variante) {
          case "absent": return { objets: [] };
          case "dupliqué": return { objets: [corps, corps] };
          case "autre classe": return { objets: [{ ...corps, classe: "IfcWall" }] };
          case "autre étage": return { objets: [{ ...corps, etage: autreEtage }] };
          case "triangles absents": return { objets: [{ ...corps, triangles: [] }] };
        }
      });
      const lecteur = creerLecteurQualificationIfc(contenu, relire);
      expect(lecteur.lire(poteau)).toMatchObject({
        ok: false, occurrenceId: poteau.occurrenceId, motif: "corps-ifc-non-concordant",
      });
      expect(relire).toHaveBeenCalledWith(contenu);
    },
  );
});
