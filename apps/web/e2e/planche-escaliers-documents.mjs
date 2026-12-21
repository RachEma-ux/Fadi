/** LOD-1.10 · Projections F10 et export décomposé du modèle effectivement relu. */
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
import { relire } from "./planche-escaliers-persistance.mjs";

export const M = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const { v3, guidIfc, boiteOccurrence, projeterEscalierF10, exporterEscalierIfcDecompose, lireIfcStructure } = M;

function ok(r) {
  assert.ok(r.ok, r.motif ?? r.erreur);
  return r;
}

function avecSection(modele, z) {
  return M.modifierAnnotations(modele, a => {
    a.plansDeCoupe.section = { id: "section", nom: "Section témoin", origine: v3(0,0,z),
      normale: v3(0,0,1), u: v3(1,0,0), w: v3(0,1,0), actif: false, inverse: false, demiU: 20, demiW: 20 };
  }).modele;
}

function projection(m, e) {
  const vue = ok(projeterEscalierF10(m, e.occurrence, "section"));
  assert.equal(vue.escalier, e.id);
  assert.equal(vue.occurrence, e.occurrence);
  assert.equal(vue.signature, e.signature);
  assert.ok(vue.coupe.poches.length && vue.plan.traits.length);
  const boite = boiteOccurrence(m, e.occurrence);
  for (const borne of ["min", "max"]) for (const axe of ["x", "y"]) {
    assert.ok(Math.abs(vue.plan.cadre[borne][axe] - boite[borne][axe]) < 1e-6);
  }
  return vue;
}

function identites(m, e, schema) {
  const parent = m.racine.occurrences[e.occurrence].ifc?.globalId ?? guidIfc("objet|" + e.occurrence);
  const attendus = new Map();
  const ajouter = (classe, cle) => attendus.set(guidIfc(JSON.stringify([parent, classe, cle])), classe);
  if (e.liaison) {
    for (const v of e.liaison.declaration.volees) ajouter("IfcStairFlight", v.id);
    for (const s of e.liaison.surfaces) if (s.role === "palier") ajouter("IfcSlab", String(s.rang));
    assert.equal(attendus.size, 3);
  } else {
    assert.ok(!e.parametres, "une forme sans liaison n’atteste aucune volée");
    ajouter("IfcStairFlight", e.id);
  }
  const r = ok(exporterEscalierIfcDecompose(m, e.occurrence, { schema, nom: "LOD", maintenant: new Date(0) }));
  const lu = lireIfcStructure(r.export.contenu);
  assert.equal(lu.schema, schema);
  assert.ok(r.export.contenu.includes("IFCSTAIR('" + parent + "'"));
  assert.deepEqual(new Map(lu.objets.map(o => [o.globalId, o.classe])), attendus);
  assert.equal(lu.objets.length, attendus.size);
  assert.ok(lu.objets.every(o => o.etage === guidIfc("niveau|" + (e.pose ?? e).depart)));
  return { parent, attendus, contenu: r.export.contenu };
}

// Témoin synthétique explicite de escaliers-ifc.test.ts. La carte F07.4 ne déclare pas ces liens.
export async function cycleDeclare(page, base, droit) {
  const url = base + "/sandbox/planches/lod-escaliers";
  const enregistrer = async (modele, versionBase) => {
    const r = await page.request.put(url, { data: { nom: "LOD Escaliers", modele, versionBase, operations: [] } });
    assert.equal(r.status(), 200);
    const document = await relire(page, url);
    assert.equal(document.version, versionBase + 1);
    assert.equal(document.version, (await r.json()).version);
    assert.deepEqual(document.modele, JSON.parse(JSON.stringify(modele)));
    return document;
  };
  const m = avecSection(droit.modele, .25);
  const { depart, arrivee } = m.annotations.escaliers[droit.id];
  const declaration = {
    repere: "local-escalier-m",
    source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
      volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
    volees: [{ id: "haut", source: "Y", rangs: [6,7,8,9] }, { id: "bas", source: "X", rangs: [1,2,3,4,5] }],
    supports: [{ id: "appui", role: "appui", cible: { palier: 5 },
      profilM: [v3(1.2,0,0),v3(1.4,0,0),v3(1.4,.2,0),v3(1.2,.2,0)], extrusionM: v3(0,0,1.4) }],
  };
  const p = { type: "l", sens: "gauche", hauteurM: 3, contremarches: 10, contremarchesAvantPalier: 5,
    largeurM: 1, gironM: .30, epaisseurM: .10, materiau: "bois", contexte: "interieur" };
  const angle = ok(M.poserObjetEscalierV2(m, p, { depart, arrivee, xM: 7, yM: -4, angleRad: Math.PI/2 }, 2, undefined, declaration));
  let document = await enregistrer(angle.modele, 0);
  const objets = m => [m.annotations.escaliers[droit.id], m.annotations.escaliersV2[angle.id]];
  const precedents = new Map();
  for (const largeur of [1.1, 1.2]) {
    const [d, a] = objets(document.modele);
    const modifie = ok(M.modifierEscalier(document.modele, d.id, { largeur }, d.signature));
    const reedite = ok(M.modifierObjetEscalierV2(modifie.modele, a.id, { ...p, largeurM: largeur }, a.signature, declaration));
    document = await enregistrer(reedite.modele, document.version);
    const relus = objets(document.modele);
    assert.deepEqual(relus[1].liaison.declaration, declaration);
    assert.deepEqual(relus[1].liaison.surfaces.map(s => [s.rang, s.role]), a.liaison.surfaces.map(s => [s.rang, s.role]));
    assert.deepEqual(relus[1].pose, a.pose);
    assert.deepEqual(relus.map(e => e.occurrence), [d.occurrence, a.occurrence]);
    assert.equal(relus[1].parametres.largeurM, largeur);
    assert.equal(relus[0].largeur, largeur);
    for (const e of relus) {
      const vue = projection(document.modele, e);
      for (const schema of ["IFC4", "IFC2X3"]) {
        const cle = schema + e.id;
        const preuve = identites(document.modele, e, schema);
        if (largeur === 1.2) {
          const avant = precedents.get(cle);
          assert.equal(preuve.parent, avant.preuve.parent);
          assert.deepEqual(preuve.attendus, avant.preuve.attendus);
          assert.notEqual(preuve.contenu, avant.preuve.contenu);
          assert.notDeepEqual(vue.plan.traits, avant.vue.plan.traits);
          assert.notDeepEqual(vue.coupe.poches, avant.vue.coupe.poches);
        }
        precedents.set(cle, { preuve, vue });
      }
    }
    assert.deepEqual(await relire(page, url), document);
    console.log("✓ LOD-1.10 · version", document.version, "plan, coupe, IFC4 et IFC2X3, droit et L déclaré");
  }
  return document;
}

// Sur la révision de la carte elle-même, aucune déclaration ne peut être reconstruite par proximité.
export function verifierCarte({ modele, version }) {
  const [droit] = Object.values(modele.annotations.escaliers);
  const [angle] = Object.values(modele.annotations.escaliersV2);
  // Plan de coupe auxiliaire de la recette sur une copie. Aucun enregistrement de la coupe.
  const copie = avecSection(modele, .22);
  projection(copie, droit);
  projection(copie, angle);
  for (const schema of ["IFC4", "IFC2X3"]) {
    identites(modele, droit, schema);
    if (angle.liaison) {
      identites(modele, angle, schema);
    } else {
      const refus = exporterEscalierIfcDecompose(modele, angle.occurrence, { schema, nom: "Carte", maintenant: new Date(0) });
      assert.equal(refus.ok, false);
      assert.equal(refus.erreur, "non-evaluee");
      assert.match(refus.motif, /correspondance des volées et des surfaces absente/);
    }
  }
  console.log("✓ LOD-1.10 · carte, version", version, angle.liaison ? "L déclaré" : "L sans liaison, décomposition refusée");
}

// F07.4 P4 · Hélicoïdal et courbe sur tracé : deux rééditions enregistrées par l’API et relues, identité constante.
// La courbe garde l’instantané du tracé : la courbe d’origine est supprimée avant les rééditions.
export async function cycleRadial(page, base, droit) {
  const url = base + "/sandbox/planches/lod-escaliers-radiaux";
  const { depart, arrivee } = droit.modele.annotations.escaliers[droit.id];
  const commun = { hauteurM: 3, epaisseurM: .12, materiau: "beton", contexte: "interieur" };
  const helice = { ...commun, type: "helicoidal", contremarches: 16, gironM: .27, largeurM: .9, sens: "droite",
    rayonInterieurM: .4, fouleeM: .45, degagementEntreToursM: 2.1 };
  const controle = { type: "points", fermee: false, points: [v3(10, 0, 0), v3(12, 0, 0), v3(13, 1.5, 0)] };
  // Plan horizontal à 0,16 m : il traverse la première marche des deux formes (épaisseur 0,12 m).
  let m = avecSection(M.ajouterCourbeControlee(droit.modele, controle, 8).modele, .16);
  const source = Object.keys(m.racine.courbes)[0];
  const trajetM = [[0, 0], [2, 0], [3, 1.5]];
  const courbe = { ...commun, type: "courbe", contremarches: 12, gironM: .27, largeurM: 1, sens: "gauche", fouleeM: .5, trajetM };
  const h = ok(M.poserObjetEscalierV2(m, helice, { depart, arrivee, xM: 4, yM: 6, angleRad: .3 }, 2));
  const c = ok(M.poserObjetEscalierV2(h.modele, courbe, { depart, arrivee, xM: 10, yM: 0, angleRad: 0 }, 2, source));
  m = M.effacerEntites(c.modele, c.modele.racine.courbes[source].aretes).modele;
  assert.deepEqual(Object.keys(m.racine.courbes), []);
  const enregistrer = async (modele, versionBase) => {
    const r = await page.request.put(url, { data: { nom: "LOD Escaliers radiaux", modele, versionBase, operations: [] } });
    assert.equal(r.status(), 200);
    const document = await relire(page, url);
    assert.equal(document.version, versionBase + 1);
    assert.deepEqual(document.modele, JSON.parse(JSON.stringify(modele)));
    return document;
  };
  let document = await enregistrer(m, 0);
  const initiaux = [h.id, c.id].map(id => document.modele.annotations.escaliersV2[id]);
  const precedentes = new Map();
  for (const largeur of [1.05, 1.1]) {
    let modele = document.modele;
    for (const objet of initiaux) {
      const avant = modele.annotations.escaliersV2[objet.id];
      modele = ok(M.modifierObjetEscalierV2(modele, objet.id, { ...avant.parametres, largeurM: largeur }, avant.signature)).modele;
    }
    document = await enregistrer(modele, document.version);
    assert.deepEqual(Object.keys(document.modele.annotations.escaliersV2).sort(), [h.id, c.id].sort());
    for (const objet of initiaux) {
      const e = document.modele.annotations.escaliersV2[objet.id];
      assert.deepEqual([e.version, e.occurrence, e.pose, e.sourceCourbe], [2, objet.occurrence, objet.pose, objet.sourceCourbe]);
      assert.deepEqual(e.parametres, { ...objet.parametres, largeurM: largeur });
      assert.equal(M.ouvrirObjetEscalierV2(document.modele, e.occurrence).geometrie, "intacte");
      if (e.parametres.type === "courbe") {
        assert.deepEqual(e.parametres.trajetM, trajetM);
        assert.equal(e.sourceCourbe, source);
        assert.equal("rayonInterieurM" in e.parametres, false);
      }
      const vue = projection(document.modele, e);
      const avant = precedentes.get(e.id);
      if (avant) {
        assert.notDeepEqual(vue.plan.traits, avant.plan.traits);
        assert.notDeepEqual(vue.coupe.poches, avant.coupe.poches);
      }
      precedentes.set(e.id, vue);
      for (const schema of ["IFC4", "IFC2X3"]) {
        const refus = exporterEscalierIfcDecompose(document.modele, e.occurrence, { schema, nom: "Radial", maintenant: new Date(0) });
        assert.equal(refus.ok, false);
        assert.equal(refus.erreur, "non-evaluee");
      }
    }
    assert.deepEqual(await relire(page, url), document);
    console.log("✓ F07.4 P4 · version", document.version, "hélicoïdal et courbe sur tracé réédités, identité et instantané constants, relus");
  }
  return document;
}
