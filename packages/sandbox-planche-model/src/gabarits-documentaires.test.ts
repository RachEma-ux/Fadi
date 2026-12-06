import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { ajouterFenetre, composerFeuille, creerFeuille, estFeuille, supprimerFenetre } from "./feuilles.js";
import { creerFeuilleDepuisGabarit, lierRoleDocumentaire } from "./edition-gabarits-documentaires.js";
import { estGabaritDocumentaire, etatsGabaritDocumentaire, GABARITS_DOCUMENTAIRES } from "./gabarits-documentaires.js";
import { lireModelePlanche } from "./delta.js";

const l = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" };
const w = { scene: null, coupe: "aucune" as const, echelle: 100, x: 40, y: 40 };
const sol = ajouterRectangle(modeleVide(), { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 0, y: 3, z: 0 }).modele;
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
describe("C2 D7 · gabarits de feuilles natifs", () => {
  it("a neuf gabarits (sept familles), sans droits ou révisions fictifs", () => {
    expect(Object.keys(GABARITS_DOCUMENTAIRES)).toHaveLength(9);
    expect(GABARITS_DOCUMENTAIRES.pc5).toHaveLength(4);
    expect(estGabaritDocumentaire({version: 1, type: "pc2", echelle: 100, liens: {coupe: "v1"}})).toBe(false);
    expect(estGabaritDocumentaire({version: 1, type: "pc5", echelle: 100, liens: {"facade-1": "v1", "facade-2": "v1"}})).toBe(false);
    expect(estGabaritDocumentaire({version: 1, type: "__proto__", echelle: 100, liens: {}})).toBe(false);
  });
  it("crée un brouillon vide natif, sérialisable ; feuilles historiques inchangées", () => {
    const a = ok(creerFeuilleDepuisGabarit(sol, "pc2", "Plan d’implantation", 100));
    const m = lireModelePlanche(JSON.parse(JSON.stringify(a.modele)))!;
    const f = m.annotations!.feuilles![a.id]!;
    expect(estFeuille(f.id, f)).toBe(true);
    expect(f.indice).toBe("");
    expect(etatsGabaritDocumentaire(f, [])).toEqual([{role: "implantation", etat: "a-lier"}]);
    const b = ok(creerFeuille(m, {nom: "Ancienne", numero: "A100"}));
    expect(etatsGabaritDocumentaire(b.modele.annotations!.feuilles![b.id]!, [])).toEqual([]);
  });
  it("préserve l'échelle et refuse les substitutions par une vue incompatible", () => {
    const a = ok(creerFeuilleDepuisGabarit(sol, "pc2", "Plan d’implantation", 100));
    const b = ok(ajouterFenetre(a.modele, a.id, {...w, echelle: 50}));
    expect(lierRoleDocumentaire(b.modele, a.id, "implantation", b.id)).toEqual({ok: false, erreur: "echelle"});
    const c = ok(ajouterFenetre(b.modele, a.id, w));
    const d = ok(lierRoleDocumentaire(c.modele, a.id, "implantation", c.id));
    const f = d.modele.annotations!.feuilles![a.id]!;
    const page = composerFeuille(d.modele, f, l);
    expect(etatsGabaritDocumentaire(f, page.fenetres)).toEqual([{role: "implantation", etat: "prete", fenetre: c.id}]);
    expect(etatsGabaritDocumentaire(f, [{id: c.id, depasse: true}])[0]?.etat).toBe("perimee");
  });
  it("refuse une scène (façade ou oblique) comme plan d'implantation PC2 (Codex #731)", () => {
    const avecScene = modifierAnnotations(sol, (x) => { x.scenes["s1"] = {id: "s1", nom: "Façade", position: {x: 0, y: -10, z: 0}, cible: {x: 0, y: 0, z: 0}, projection: "parallele", champDeVision: 40}; }).modele;
    const a = ok(creerFeuilleDepuisGabarit(avecScene, "pc2", "Plan d’implantation", 100));
    const b = ok(ajouterFenetre(a.modele, a.id, {...w, scene: "s1"}));
    expect(lierRoleDocumentaire(b.modele, a.id, "implantation", b.id)).toEqual({ok: false, erreur: "nature"});
    const f0 = b.modele.annotations!.feuilles![a.id]!;
    const f = {...f0, gabaritDocumentaire: {...f0.gabaritDocumentaire!, liens: {implantation: b.id}}};
    expect(etatsGabaritDocumentaire(f, [{id: b.id}])[0]?.etat).toBe("perimee");
  });
  it("ne réutilise pas l'identifiant d’une source disparue ; le brouillon n'est pas émis", () => {
    const a = ok(creerFeuilleDepuisGabarit(sol, "pc2", "Plan d’implantation", 100));
    const b = ok(ajouterFenetre(a.modele, a.id, w));
    const c = ok(lierRoleDocumentaire(b.modele, a.id, "implantation", b.id));
    const d = ok(supprimerFenetre(c.modele, a.id, b.id));
    const e = ok(ajouterFenetre(d.modele, a.id, w));
    const f = e.modele.annotations!.feuilles![a.id]!;
    expect(e.id).not.toBe(b.id);
    expect(etatsGabaritDocumentaire(f, composerFeuille(e.modele, f, l).fenetres)[0]?.etat).toBe("perimee");
  });
  it("ne fabrique pas d'analyse solaire à partir d’une vue générique", () => {
    const a = ok(creerFeuilleDepuisGabarit(sol, "ensoleillement", "Soleil", 100));
    const b = ok(ajouterFenetre(a.modele, a.id, w));
    const c = ok(lierRoleDocumentaire(b.modele, a.id, "ensoleillement", b.id));
    const f = c.modele.annotations!.feuilles![a.id]!;
    expect(etatsGabaritDocumentaire(f, composerFeuille(c.modele, f, l).fenetres)[0]?.etat).toBe("perimee");
  });
});

import { poserDalle } from "./dalles.js";
import { modifierAnnotations } from "./geometrie-libre.js";
import { reservationsDocumentaires } from "./reservations-documentaires.js";
it("repère et cote seulement les trémies natives de l’étage lié", () => {
  const b0 = (x: number, y: number, z = 0) => ({x, y, z});
  const perimetre = [b0(0,0), b0(4,0), b0(4,3), b0(0,3)];
  const tremie = [b0(1,1), b0(2,1), b0(2,2), b0(1,2)];
  const m = modifierAnnotations(modeleVide(), a => {
    a.niveaux.n1 = {id: "n1", nom: "RDC", altitude: 0, hauteur: 3};
    a.niveaux.n2 = {id: "n2", nom: "R+1", altitude: 3, hauteur: 3};
  }).modele;
  const e1 = ok(poserDalle(m, perimetre, [tremie], {epaisseur: 0.2, usage: "plancher", decalage: 0}, m.annotations!.niveaux!.n1!));
  const e2 = ok(poserDalle(e1.modele, perimetre, [tremie], {epaisseur: 0.2, usage: "plancher", decalage: 0}, m.annotations!.niveaux!.n2!));
  const fenetre = {...w, id: "v1", nature: "plan-etage" as const, etage: {niveau: "n1"}};
  const r = reservationsDocumentaires(e2.modele, fenetre, {min: {x:0,y:0}, max: {x:4,y:3}});
  expect(r.map(x => [x.repere, x.dimensions])).toEqual([[`R-${e1.id}-1`, {x: 1, y: 1}]]);
  expect(reservationsDocumentaires(e2.modele, fenetre, {min: {x:0,y:0}, max: {x:1.5,y:3}})).toEqual([]);
  const g = ok(creerFeuilleDepuisGabarit(e2.modele, "reservations", "Réservations RDC", 100));
  const {id: _id, ...vue} = fenetre;
  const f0 = ok(ajouterFenetre(g.modele, g.id, vue));
  const f1 = ok(lierRoleDocumentaire(f0.modele, g.id, "reservations", f0.id));
  const f = f1.modele.annotations!.feuilles![g.id]!;
  const c = composerFeuille(f1.modele, f, l);
  expect(etatsGabaritDocumentaire(f, c.fenetres)[0]?.etat).toBe("prete");
  expect(c.primitives.some(p => p.genre === "texte" && p.texte.startsWith(`R-${e1.id}-1`))).toBe(true);
  expect(c.primitives.some(p => p.genre === "texte" && p.texte.startsWith(`R-${e2.id}-1`))).toBe(false);
});

it("utilise les mêmes balises pour le plan et le métré, sans convertir un volume inconnu en zéro", () => {
  const plat = ajouterRectangle(modeleVide(), {x:0,y:0,z:0}, {x:3,y:0,z:0}, {x:0,y:2,z:0}).modele;
  // La face et ses arêtes portent la même catégorie (la couleur est native).
  const m = modifierAnnotations({ ...plat, racine: { ...plat.racine,
    faces: Object.fromEntries(Object.entries(plat.racine.faces).map(([id, a]) => [id, {...a, balise: "b1"}])),
    aretes: Object.fromEntries(Object.entries(plat.racine.aretes).map(([id, a]) => [id, {...a, balise: "b1"}])),
  }}, a => { a.balises.b1 = {id:"b1", nom:"Zone témoin", couleur:"#2855b0", visible:true}; }).modele;
  const g = ok(creerFeuilleDepuisGabarit(m, "metre", "Métré", 100));
  const v = ok(ajouterFenetre(g.modele, g.id, w));
  const lie = ok(lierRoleDocumentaire(v.modele, g.id, "metre", v.id));
  const f = lie.modele.annotations!.feuilles![g.id]!;
  const c = composerFeuille(lie.modele, f, l);
  expect(etatsGabaritDocumentaire(f,c.fenetres)[0]?.etat).toBe("prete");
  expect(c.primitives.some(p=>p.genre==="trait" && p.balise==="b1" && !!p.couleur)).toBe(true);
  expect(c.primitives.some(p=>p.genre==="texte" && p.texte.includes("Zone témoin") && p.texte.includes("6") && p.texte.includes("m²"))).toBe(true);
  expect(c.primitives.some(p=>p.genre==="texte" && p.texte.includes("volume non évalué"))).toBe(true);
});

import { preparerPermisModificatif } from "./edition-gabarits-documentaires.js";
import { modifierFeuille } from "./feuilles.js";
import { poserTerrainSite } from "./terrain-site.js";
import { diagrammeSolaire3D, poserDiagrammeSolaire } from "./etude-solaire.js";
import { soleilDocumentaire } from "./soleil-documentaire.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
it("prépare un modificatif sans changer l’identité de la feuille de référence", () => {
  const a = ok(creerFeuille(sol,{nom:"Permis A", numero:"PC-A"}));
  const b = ok(modifierFeuille(a.modele,a.id,{indice:"A"}));
  const v = ok(ajouterFenetre(b.modele,a.id,w));
  const mod = ok(preparerPermisModificatif(v.modele,a.id,100));
  const li = ok(lierRoleDocumentaire(mod.modele,a.id,"comparatif",v.id));
  const feuille = li.modele.annotations!.feuilles![a.id]!;
  const c = composerFeuille(li.modele,feuille,l,true);
  expect(feuille.indice).toBe("");
  expect(b.modele.annotations!.feuilles![a.id]!.indice).toBe("A");
  expect(etatsGabaritDocumentaire(feuille,c.fenetres)[0]?.etat).toBe("perimee");
  expect(etatsGabaritDocumentaire(feuille,c.fenetres,new Set(["comparatif"]))[0]?.etat).toBe("prete");
});
it("vérifie les quatre scènes orthographiques distinctes de PC5", () => {
  const directions = [[1,0],[0,1],[-1,0],[0,-1]] as const;
  const face = Object.keys(sol.racine.faces)[0]!;
  const cube = pousserTirer(sol, face, sol.racine.faces[face]!.normale.z > 0 ? 2 : -2).modele;
  const m = modifierAnnotations(cube,a => {
    directions.forEach(([x,y],i)=> { const id="sc"+i; a.scenes[id]={id,nom:id,position:{x: x*10,y:y*10,z:0},cible:{x:0,y:0,z:0},projection:"parallele",champDeVision:40}; });
  }).modele;
  let g = ok(creerFeuilleDepuisGabarit(m,"pc5","Façades",100));
  const id = g.id;
  // Quatre scènes d’un volume, deux largeurs natives différentes, un cadre papier commun.
  for (const [i,role] of GABARITS_DOCUMENTAIRES.pc5.entries()) {
    const r = ok(ajouterFenetre(g.modele,id,{...w,scene:"sc"+i,x:40+i*58}));
    g=ok(lierRoleDocumentaire(r.modele,id,role,r.id));
  }
  const f=g.modele.annotations!.feuilles![id]!;
  const rendu = f.fenetres.map((x,i)=>({id:x.id,axeFacade:directions[i]!}));
  expect(etatsGabaritDocumentaire(f,rendu).every(s=>s.etat==="prete")).toBe(true);
  const memeDirection = [...rendu.slice(0,3), {...rendu[3]!,axeFacade:directions[0]}];
  expect(etatsGabaritDocumentaire(f,memeDirection).every(s=>s.etat==="perimee")).toBe(true);
  const page=composerFeuille(g.modele,f,l);
  expect(page.fenetres.map(x=>x.axeFacade?.map(v=>Math.round(v)))).toEqual(directions);
  expect(page.fenetres.map(x=>x.mesurePapier)).toEqual(Array(4).fill({largeur:40,hauteur:20}));
});
it("ne substitue pas la nouvelle version d’un terrain ni de simples libellés non attestés", () => {
  const a = {x:0,y:0,z:0}, b = {x:4,y:0,z:0}, c = {x:0,y:3,z:0};
  const terrain = (m: typeof sol, version: string) => poserTerrainSite(m,[[[a,b,c]]],{
    produit:"MNT",largeur:4,profondeur:3,pas:1,zero:0,referenceVerticale:"repère de test",sources:[{versionId:version}],
    points:3,lacunes:0,triangles:1,charge:"2026-12-06T00:00:00Z"}, "Terrain").modele;
  const root = ok(creerFeuilleDepuisGabarit(terrain(modeleVide(),"sourceN"),"site","Terrain source",100));
  const v=ok(ajouterFenetre(root.modele,root.id,w));
  const li=ok(lierRoleDocumentaire(v.modele,root.id,"site",v.id));
  const f=li.modele.annotations!.feuilles![root.id]!;
  const attestationsTerrain=new Map([["sourceN","Source locale autorisée"]]);
  expect(etatsGabaritDocumentaire(f,composerFeuille(li.modele,f,l).fenetres)[0]?.etat).toBe("perimee");
  expect(etatsGabaritDocumentaire(f,composerFeuille(li.modele,f,{...l,attestationsTerrain}).fenetres)[0]?.etat).toBe("prete");
  const N1=terrain(li.modele,"sourceN1");
  expect(etatsGabaritDocumentaire(f,composerFeuille(N1,f,{...l,attestationsTerrain}).fenetres)[0]?.etat).toBe("perimee");
});
it("utilise la date, le décalage et le nord enregistrés par le diagramme F17 sans recalcul implicite", () => {
  const e={latitude:33.5,longitude:-7.5,nord:25};
  const m=modifierAnnotations(modeleVide(),a=>{a.reglages={...REGLAGES_DEFAUT,emplacement:e};}).modele;
  const g=poserDiagrammeSolaire(m,diagrammeSolaire3D({rayon:3,annee:2026,...e,moment:{jour:172,heure:12.5},decalage:()=>60}));
  const tag=g.modele.racine.occurrences[g.occurrence]!.balise!;
  expect(soleilDocumentaire(g.modele,{...w,id:"v1"},new Set([tag]))).toMatchObject({annee:2026,mois:6,jour:21,heure:12.5,nord:25,decalageMinutes:60});
  expect(soleilDocumentaire(modifierAnnotations(g.modele,a=>{a.reglages={...a.reglages!,emplacement:{...e,nord:26}};}).modele,{...w,id:"v1"},new Set([tag]))).toBeNull();
});

import { creerLocal } from "./locaux.js";
import { poserSolPlinthes } from "./sols-plinthes.js";
import { revetementsDocumentaires } from "./revetements-documentaires.js";
it("distingue un local sans revêtement configuré d’un fini non renseigné sans redessiner les cloisons", () => {
  const geo = ajouterRectangle(sol,{x:5,y:0,z:0},{x:4,y:0,z:0},{x:0,y:3,z:0}).modele;
  const m=modifierAnnotations(geo,a=>{a.niveaux.n1={id:"n1",nom:"RDC",altitude:0,hauteur:3};}).modele;
  const ids=Object.keys(m.racine.faces);
  const a=ok(creerLocal(m,ids[0]!,{numero:"01",nom:"Pièce A"}));
  const b=ok(creerLocal(a.modele,ids[1]!,{numero:"02",nom:"Pièce B"}));
  const c=ok(poserSolPlinthes(b.modele,a.id,{sol:null,hauteur:0.1,epaisseur:0.01}));
  const vues={...w,id:"v1",nature:"plan-etage" as const,etage:{niveau:"n1"}};
  const r=revetementsDocumentaires(c.modele,vues,{min:{x:0,y:0},max:{x:9,y:3}});
  expect(r.map(x=>[x.repere,x.sol.genre])).toEqual([["01 Pièce A","sans-sol"],["02 Pièce B","non-renseigne"]]);
  expect(Object.keys(c.modele.racine.faces)).toEqual(ids);
});
