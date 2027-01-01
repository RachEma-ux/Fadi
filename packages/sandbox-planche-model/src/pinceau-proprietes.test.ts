/**
 * F16 BIM, lot 3 (point 78 validé le 30.11.2026) : pinceau de propriétés — modèle prélevé, objets peints en un pas
 * (classe et type, jeux du même nom remplacés, balise en option), refus motivés sans rien changer.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, grouper, modeleVide, pousserTirer, renommerOccurrence } from "./geometrie-libre.js";
import { classerObjetIfc, classeurIfc } from "./ifc-structure.js";
import { jeuxProprietesDe, poserProprieteIfc } from "./proprietes-ifc.js";
import { OPTIONS_PINCEAU_DEFAUT, peindreProprietesIfc, resumeModelePinceau } from "./pinceau-proprietes.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { clicVers, echap, partie, touche } from "./outils/essais-modification.js";
import { CONSIGNE_PEINDRE, CONSIGNE_PRELEVER, machinePinceauProprietes } from "./outils/pinceau-proprietes.js";
import { machineParId } from "./outils/index.js";
import { outilParId } from "./catalogue-outils.js";
import { entreeOutil } from "./registre-sandbox.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Un bloc de 0,3 × 0,3 × 3 m groupé à x, nommé. */
function bloc(m: Modele, x: number, nom: string): { m: Modele; id: Id } {
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const sol = ajouterRectangle(m, v3(x, 0, 0), v3(0.3, 0, 0), v3(0, 0.3, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((id) => !avant.has(id)) as Id;
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 3 : -3).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((id) => !avant.has(id)) as Id[]);
  return { m: renommerOccurrence(g.modele, g.occurrence, nom).modele, id: g.occurrence };
}

/** P1 classé IfcColumn « Poteau 30×30 » avec Pset_ColumnCommon ; P2 générique avec son propre jeu ; un mur de 4 m. */
function scene() {
  let { m, id: p1 } = bloc(modeleVide(), 0, "P1");
  m = ok(classerObjetIfc(m, p1, "IfcColumn", "Poteau 30×30")).modele;
  m = ok(poserProprieteIfc(m, p1, { jeu: "Pset_ColumnCommon", nom: "Reference", valeur: "P-30", genre: "texte" })).modele;
  m = ok(poserProprieteIfc(m, p1, { jeu: "Pset_ColumnCommon", nom: "LoadBearing", valeur: "Oui", genre: "booleen" })).modele;
  const b = bloc(m, 2, "P2");
  m = ok(poserProprieteIfc(b.m, b.id, { jeu: "Pset_ColumnCommon", nom: "FireRating", valeur: "REI 60", genre: "texte" })).modele;
  m = ok(poserProprieteIfc(m, b.id, { jeu: "Fabricant", nom: "Nom", valeur: "", genre: "texte" })).modele;
  const w = ok(poserMurs(m, [[v3(0, 4, 0), v3(4, 4, 0)]], { epaisseur: 0.2, hauteur: 2.6, reference: "axe" }));
  return { m: w.modele, p1, p2: b.id, mur: mursDuModele(w.modele)[0]!.occurrence };
}

describe("F16 lot 3 : pinceau de propriétés", () => {
  it("classe, type et jeux recopiés en un pas ; un jeu du même nom remplacé, les autres restent", () => {
    const { m, p1, p2 } = scene();
    const r = ok(peindreProprietesIfc(m, p1, p2, OPTIONS_PINCEAU_DEFAUT));
    expect(classeurIfc(r.modele)(p2)).toMatchObject({ classe: "IfcColumn", origine: "choisie", type: "Poteau 30×30" });
    const def = r.modele.racine.occurrences[p2]!.definition;
    expect(jeuxProprietesDe(r.modele, def).map((j) => [j.nom, j.proprietes.map((p) => p.nom)])).toEqual([["Pset_ColumnCommon", ["Reference", "LoadBearing"]], ["Fabricant", ["Nom"]]]);
    expect([r.classe, r.type, r.jeux]).toEqual(["IfcColumn", "Poteau 30×30", ["Pset_ColumnCommon"]]);
    // Jeux seuls : la classe de P2 reste générique.
    const j = ok(peindreProprietesIfc(m, p1, p2, { classe: false, jeux: true, classification: false, balise: false }));
    expect(classeurIfc(j.modele)(p2).origine).toBe("generique");
    expect(resumeModelePinceau(m, p1)).toEqual({ nom: "P1", classe: "IfcColumn", type: "Poteau 30×30", jeux: 1, proprietes: 2, codes: [] });
  });

  it("un nom de type lu dans un fichier est recopié entier, même plus long que la saisie", () => {
    const { m, p1, p2 } = scene();
    const nom = "Poteau préfabriqué ".repeat(6).trim(), occ = m.racine.occurrences[p1]!, def = m.definitions[occ.definition]!;
    const recu: Modele = { ...m, definitions: { ...m.definitions, [def.id]: { ...def, donnees: { ifc: { typeObjet: { nom, utilisateur: true } } } } }, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [p1]: { ...occ, ifc: { classe: "IfcColumn", globalId: "0".repeat(22) } } } } };
    const r = ok(peindreProprietesIfc(recu, p1, p2, OPTIONS_PINCEAU_DEFAUT));
    expect([nom.length > 64, r.classe, r.type, classeurIfc(r.modele)(p2).type]).toEqual([true, "IfcColumn", nom, nom]);
    // Un nom fait d'espaces n'est pas un type.
    const vide: Modele = { ...recu, definitions: { ...recu.definitions, [def.id]: { ...def, donnees: { ifc: { typeObjet: { nom: "   ", utilisateur: true } } } } } };
    expect(classeurIfc(vide)(p1).type).toBeUndefined();
    // Renvoyé tel quel, avec une autre classe, il reste ; un autre texte trop long est refusé comme à la saisie.
    expect(classerObjetIfc(r.modele, p2, "IfcBeam", nom).ok).toBe(true);
    expect(classerObjetIfc(r.modele, p2, "IfcBeam", `${nom} bis`)).toEqual({ ok: false, erreur: "type" });
  });

  it("refus motivés, rien ne change : classe fixe, classe d'outil, même composant, aucune case", () => {
    const { m, p1, p2, mur } = scene();
    expect(peindreProprietesIfc(m, p1, mur, OPTIONS_PINCEAU_DEFAUT)).toEqual({ ok: false, erreur: "fixe", classe: "IfcWall" });
    expect(peindreProprietesIfc(m, mur, p2, OPTIONS_PINCEAU_DEFAUT)).toEqual({ ok: false, erreur: "classe-outil", classe: "IfcWall" });
    expect(peindreProprietesIfc(m, p1, p1, OPTIONS_PINCEAU_DEFAUT)).toEqual({ ok: false, erreur: "meme" });
    expect(peindreProprietesIfc(m, p1, p2, { classe: false, jeux: false, classification: false, balise: false })).toEqual({ ok: false, erreur: "rien" });
    expect(peindreProprietesIfc(m, p1, "inconnu", OPTIONS_PINCEAU_DEFAUT)).toEqual({ ok: false, erreur: "objet" });
    // Classe décochée : les jeux vont sur le mur.
    const r = ok(peindreProprietesIfc(m, p1, mur, { classe: false, jeux: true, classification: false, balise: false }));
    expect(jeuxProprietesDe(r.modele, r.modele.racine.occurrences[mur]!.definition).map((j) => j.nom)).toEqual(["Pset_ColumnCommon"]);
  });

  it("outil : prélever, peindre (un pas par objet), Maj+clic nouveau modèle, refus motivé, Échap", () => {
    const { m, p1, p2, mur } = scene();
    const p = partie(machinePinceauProprietes, m);
    expect(p.vue().consigne).toBe(CONSIGNE_PRELEVER);
    p.jouer(clicVers(v3(0.15, 0.15, 3)));
    expect(p.selection).toEqual([p1]);
    expect(p.vue().pinceau?.modele?.classe).toBe("IfcColumn");
    expect(p.vue().consigne).toBe(CONSIGNE_PEINDRE);
    p.jouer(clicVers(v3(2.15, 0.15, 3)));
    expect(p.operations).toEqual(["Pinceau de propriétés"]);
    expect(classeurIfc(p.modele)(p2).classe).toBe("IfcColumn");
    expect(p.vue().consigne).toBe(`P2 peint : IfcColumn « Poteau 30×30 », Pset_ColumnCommon. ${CONSIGNE_PEINDRE}`);
    // Sur le mur : refusé, rien ne change.
    p.jouer(clicVers(v3(2, 4, 2.6)));
    expect(p.operations).toHaveLength(1);
    expect(p.vue().erreur).toContain("Refusé : la classe de cet objet est fixe (IfcWall)");
    // Case décochée : les jeux vont sur le mur.
    p.configurer("classe", "non");
    expect(p.vue().pinceau?.options).toEqual({ classe: false, jeux: true, classification: true, balise: false });
    p.jouer(clicVers(v3(2, 4, 2.6)));
    expect(p.operations).toHaveLength(2);
    // Maj+clic : nouveau modèle.
    p.jouer(touche("Maj"), clicVers(v3(2, 4, 2.6)), touche("Maj", "relachee"));
    expect(p.selection).toEqual([mur]);
    expect(p.operations).toHaveLength(2);
    // Dans le vide : refus.
    p.jouer(clicVers(v3(10, 10, 0)));
    expect(p.vue().erreur).toContain("Cliquez un objet");
    p.jouer(echap);
    expect(p.selection).toEqual([]);
    expect(p.vue().consigne).toBe(CONSIGNE_PRELEVER);
  });

  it("outil déclaré : icône, raccourci Maj+I, Maj+C, machine et catalogue", () => {
    expect(machineParId("pinceau-proprietes")).toBe(machinePinceauProprietes);
    expect(entreeOutil("pinceau-proprietes").raccourci).toBe("Ctrl+Maj+Espace, Maj+I, Maj+C");
    expect(entreeOutil("pinceau-proprietes").pictogramme.nom).toBe("brush");
    expect(outilParId("pinceau-proprietes")?.statutReleve).toBe("fadi");
  });
});
