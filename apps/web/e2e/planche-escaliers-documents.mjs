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
