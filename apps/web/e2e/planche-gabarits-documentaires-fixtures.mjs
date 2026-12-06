import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const M = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const v = M.v3;
const w = { scene: null, coupe: "aucune", echelle: 100, x: 40, y: 40 };
const l = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" };
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r)); return r; };

const feuilleNomme = (m, type, nom) => {
  const f = ok(M.creerFeuilleDepuisGabarit(m, type, nom, 100));
  return { id: f.id, modele: ok(M.modifierFeuille(f.modele, f.id, { indice: "A" })).modele };
};

const diagnostic = (m, id) => {
  const f = m.annotations.feuilles[id];
  const page = M.composerFeuille(m, f, l);
  return { page, etats: M.etatsGabaritDocumentaire(f, page.fenetres).map((x) => x.etat) };
};

export function fixturesGabaritsD7() {
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const sol = M.ajouterRectangle(M.modeleVide(), v(0,0,0), v(4,0,0), v(0,3,0)).modele;
  const [id, face] = Object.entries(sol.racine.faces)[0];
  const cube = M.pousserTirer(sol, id, face.normale.z > 0 ? 2 : -2).modele;
  const scenes = M.modifierAnnotations(cube, (a) => {
    directions.forEach(([x, y], i) => {
      const idScene = `d7facade${i}`;
      a.scenes[idScene] = { id: idScene, nom: idScene, position: v(x * 10, y * 10, 0), cible: v(0,0,0), projection: "parallele", champDeVision: 40 };
    });
  }).modele;
  const pc5 = (m, doublon) => {
    const f = feuilleNomme(m, "pc5", doublon ? "PC5 témoin doublon" : "PC5 quatre façades");
    let suite = f.modele;
    for (const [i, role] of M.GABARITS_DOCUMENTAIRES.pc5.entries()) {
      const sceneIndex = doublon && i === 3 ? 0 : i;
      const fen = ok(M.ajouterFenetre(suite, f.id, { ...w, scene: `d7facade${sceneIndex}`, x: 40 + i * 58 }));
      suite = ok(M.lierRoleDocumentaire(fen.modele, f.id, role, fen.id)).modele;
    }
    return { id: f.id, modele: suite };
  };
  const bon = pc5(scenes, false);
  const faux = pc5(bon.modele, true);
  const source = { latitude: 33.5, longitude: -7.5, nord: 25 };
  const avecLieu = (m) => M.modifierAnnotations(m, (a) => { a.reglages = { ...M.REGLAGES_DEFAUT, emplacement: source }; }).modele;
  const solaire = (m) => {
    const f = feuilleNomme(m, "ensoleillement", "Ensoleillement témoin");
    const fen = ok(M.ajouterFenetre(f.modele, f.id, w));
    return { id: f.id, modele: ok(M.lierRoleDocumentaire(fen.modele, f.id, "ensoleillement", fen.id)).modele };
  };
  const absent = solaire(avecLieu(faux.modele));
  const diagramme = M.diagrammeSolaire3D({ rayon: 3, annee: 2026, ...source, moment: { jour: 172, heure: 12.5 }, decalage: () => 60 });
  // Résultat natif posé avant l’ouverture de la Planche : la recette du gabarit ne déclenche aucun recalcul.
  const present = { id: absent.id, modele: M.poserDiagrammeSolaire(absent.modele, diagramme).modele };
  const avant = M.lireModelePlanche(JSON.parse(JSON.stringify(absent.modele)));
  const apres = M.lireModelePlanche(JSON.parse(JSON.stringify(present.modele)));
  assert.ok(avant && apres, "Les deux états doivent être des modèles natifs relisibles par la Planche.");
  const attendu = "F17 · 2026-06-21 · 12:30 · heure légale UTC+01:00 · N 25°";
  const a = diagnostic(avant, bon.id), b = diagnostic(avant, faux.id);
  assert.deepEqual(a.etats, ["prete", "prete", "prete", "prete"]);
  assert.deepEqual(a.page.fenetres.map((f) => f.axeFacade?.map(Math.round)), directions);
  assert.deepEqual(a.page.fenetres.map((f) => f.mesurePapier), Array(4).fill({ largeur: 40, hauteur: 20 }));
  assert.deepEqual(b.etats, ["perimee", "perimee", "perimee", "perimee"]);
  assert.deepEqual(diagnostic(avant, absent.id).etats, ["perimee"]);
  const positive = diagnostic(apres, present.id);
  assert.deepEqual(positive.etats, ["prete"]);
  assert.ok(M.svgFeuille(positive.page).includes(attendu));
  return { avant, apres, pc5: bon.id, doublon: faux.id, soleil: absent.id, attendu };
}
