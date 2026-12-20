import { PLACEMENT_DEFAUT } from "./profiles.js";
import { v3 } from "./vecteur.js";
import { expect,it } from "vitest";
import { ajouterFenetre, modifierFenetre, creerFeuille } from "./feuilles.js";
import { modifierAnnotations, ajouterSegment, poserPiecesSurAretes, modeleVide } from "./geometrie-libre.js";
import { contenuJalon, lireContenuJalon, poserJalon, poserRevision, registreVide } from "./versions-l7.js";
import { LIMITE_ARCHIVE_C5, preparerEmissionC5, tailleArchiveC5Valide, type JeuJalonC5 } from "./lot-echange.js";
import { lireZip } from "./zip.js";
import { sha256Hex } from "./empreinte.js";

const date="2026-12-20T09:10:00.000Z";
const o:JeuJalonC5={date,sorties:["pdf","dxf"],jeu:"Essai",destinataire:"",schema:"IFC4",georef:false};
const feuille=creerFeuille(modeleVide(),{numero:"A101",nom:"Plan initial"});
if(!feuille.ok)throw Error();
const a=poserRevision(feuille.modele,{indice:"A",statut:"Partagé"}).modele;
const {jalon,contenu}=poserJalon(registreVide(),a,{id:"j1",nom:"Premier",date});
it("reproduit la même archive depuis le jalon A après modification du dessin en B",()=>{
  const b=poserRevision(a,{indice:"B",statut:"Brouillon"}).modele;
  const avant=contenuJalon(b);
  const r=preparerEmissionC5(jalon,lireContenuJalon(jalon,contenu),o);
  if(!r.ok)throw Error(r.motif);
  const fichiers=lireZip(r.lot.octets)!;
  expect(fichiers.map(f=>f.nom)).toContain("Premier-Essai-Plan-initial.dxf");
  expect(r.lot.manifeste).toContain("Indice : A");
  expect(r.lot.manifeste).toContain(jalon.empreinte);
  expect(sha256Hex(r.lot.octets)).toBe(r.sha256);
  expect(sha256Hex(fichiers.find(f=>f.nom==="manifeste.txt")!.donnees)).toBe(r.lot.empreinteManifeste);
  expect(preparerEmissionC5(jalon,a,o)).toMatchObject({ok:true,sha256:r.sha256});
  expect(preparerEmissionC5(jalon,b,o)).toEqual({ok:false,motif:"jalon"});
  expect(contenuJalon(b)).toBe(avant);
});
it("refuse le jeu entier si une preuve, une vue ou une sortie manque",()=>{
  expect(preparerEmissionC5(jalon,null,o).ok).toBe(false);
  expect(preparerEmissionC5({...jalon,indice:"B"},a,o).ok).toBe(false);
  expect(preparerEmissionC5(jalon,a,{...o,sorties:["pdf","png"]})).toEqual({ok:false,motif:"vue"});
  expect(preparerEmissionC5(jalon,a,{...o,sorties:["pdf","csv"]})).toEqual({ok:false,motif:"debit"});
});
it("applique la limite technique au ZIP complet, borne comprise",()=>{
  expect(LIMITE_ARCHIVE_C5).toBe(5242880);
  expect(tailleArchiveC5Valide(5242880)).toBe(true);
  expect(tailleArchiveC5Valide(5242881)).toBe(false);
});
function avecPiece(){
  const m=ajouterSegment(a,v3(0,0,0),v3(4,0,0)).modele;
  const section={exterieur:[{y:0,z:0},{y:0.1,z:0},{y:0.1,z:0.05},{y:0,z:0.05}],trous:[]};
  return poserPiecesSurAretes(m,Object.keys(m.racine.aretes),section,PLACEMENT_DEFAUT,
    {designation:"Échantillon",source:{genre:"saisie"}}).modele;
}
it("relit les quatre formats du même jalon et refuse une identité de contenu altérée",()=>{
  const piece=avecPiece();
  const j=poserJalon(registreVide(),piece,{id:"j2",nom:"Structure",date});
  const options:JeuJalonC5={...o,sorties:["ifc","csv","pdf","dxf"]};
  const r=preparerEmissionC5(j.jalon,lireContenuJalon(j.jalon,j.contenu),options);
  if(!r.ok)throw Error(r.motif);
  expect(r.lot.manifeste).not.toContain("Feuilles : non incluses");
  expect(lireZip(r.lot.octets)!.map(e=>e.nom.split(".").pop()).sort()).toEqual(["csv","dxf","ifc","pdf","txt","txt","txt","txt","txt"]);
  expect(preparerEmissionC5(j.jalon,piece,options)).toMatchObject({ok:true,sha256:r.sha256});
  expect(preparerEmissionC5({...j.jalon,empreinte:jalon.empreinte},piece,options)).toEqual({ok:false,motif:"jalon"});
});

it("refuse la demande géoréférencée sans point de base sans repli en local",()=>{
  expect(preparerEmissionC5(jalon,a,{...o,sorties:["ifc"],georef:true})).toEqual({ok:false,motif:"base"});
});
function jalonPerime(){
  const m=modifierAnnotations(avecPiece(),x=>{x.plansDeCoupe["c1"]={id:"c1",origine:v3(0,0,1),normale:v3(0,0,1),
    u:v3(1,0,0),w:v3(0,1,0),demiU:3,demiW:3,actif:true,inverse:false,nom:"RDC"};}).modele;
  if(!feuille.ok)throw Error();
  const w=ajouterFenetre(m,feuille.id,{scene:null,echelle:50,coupe:null,x:40,y:30});
  if(!w.ok)throw Error(w.erreur);
  const id=w.modele.annotations!.feuilles![feuille.id]!.fenetres[0]!.id;
  const mod=modifierFenetre(w.modele,feuille.id,id,{nature:"coupe",coupeVue:{plans:["c1"]}});
  if(!mod.ok)throw Error(mod.erreur);
  const sans=modifierAnnotations(mod.modele,x=>{delete x.plansDeCoupe["c1"];}).modele;
  return poserJalon(registreVide(),sans,{id:"j3",nom:"Coupe",date});
}
it.each(["ifc","csv"] as const)("émet %s seul sans inclure les feuilles périmées",sortie=>{
  const j=jalonPerime();
  const r=preparerEmissionC5(j.jalon,lireContenuJalon(j.jalon,j.contenu),{...o,sorties:[sortie]});
  if(!r.ok)throw Error(r.motif);
  const zip=lireZip(r.lot.octets)!;
  expect(zip.filter(e=>!e.nom.endsWith(".txt")).map(e=>e.nom.split(".").pop())).toEqual([sortie]);
  const manifeste=zip.find(e=>e.nom==="manifeste.txt")!;
  expect(new TextDecoder().decode(manifeste.donnees)).toContain("Feuilles : non incluses");
});
it.each(["ifc","dxf"] as const)("refuse %s avec PDF si une fenêtre ordinaire perd sa source",sortie=>{
  const j=jalonPerime();
  expect(preparerEmissionC5(j.jalon,lireContenuJalon(j.jalon,j.contenu),{...o,sorties:[sortie,"pdf"]})).toEqual({ok:false,motif:"perimee"});
});
