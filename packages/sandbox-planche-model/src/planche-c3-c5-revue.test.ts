import {expect,it} from "vitest";
import {ajouterRectangle,modeleVide} from "./geometrie-libre.js";
import {ajouterFenetre,creerFeuille,modifierFeuille} from "./feuilles.js";
import {v3} from "./vecteur.js";
import {ajouterReference,referencesDe} from "./references.js";
import {pieceVisaC5} from "./planche-c3-c5-coordination.js";
import {chantierRevueC5,consignerRetourC5,lierRevueC5,lienRevueC5,lirePieceC5,memeRemiseC5,retoursC5} from "./planche-c3-c5-revue.js";
import {lireModelePlanche} from "./delta.js";

function ok<T extends {ok:boolean}>(r:T) {
  if(!r.ok)throw Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
}
const sol=()=>ajouterRectangle(modeleVide(),v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
it("029 conserve la seule cible, invalide une ancre modifiée et purge un numéro réutilisé",()=>{
  const f=ok(creerFeuille(sol(),{numero:"D8",nom:"Essai"}));
  const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
  const action={type:"remarque",fenetre:w.id,sommet:Object.keys(w.modele.racine.sommets)[0]!,texte:"Essai"} as const;
  const m=ok(chantierRevueC5(w.modele,f.id,action)).modele;
  const c={projet:"p",paquet:"a",constat:"b",revisionId:"c"};
  const prive={...c,responsable:"PRIVE",statut:"PRIVE",replies:["PRIVE"]};
  expect(lierRevueC5(m,f.id,"r2",c)).toBeNull();
  expect(lierRevueC5(m,f.id,"r1",{...c,revisionId:""})).toBeNull();
  const lie=lierRevueC5(m,f.id,"r1",prive)!;
  expect(JSON.stringify(lie)).not.toContain("PRIVE");
  expect(lienRevueC5(lie,f.id,"r1")).toEqual(c);
  const chantier=lie.annotations!.feuilles![f.id]!.chantier!;
  const autre=ok(modifierFeuille(lie,f.id,{chantier:{...chantier,remarques:[{...chantier.remarques[0]!,texte:"Autre"}]}}));
  expect(lienRevueC5(autre.modele,f.id,"r1")).toBeNull();
  const retire=ok(chantierRevueC5(lie,f.id,{type:"retirer-remarque",id:"r1"}));
  const reprise=ok(chantierRevueC5(retire.modele,f.id,action));
  expect(lienRevueC5(reprise.modele,f.id,"r1")).toBeNull();
  expect(lienRevueC5(lie,f.id,"r1")).toEqual(c);
});
function piece(tolerance:number|null){
  const r=ok(ajouterReference(sol(),{nom:"Essai",format:"ifc",echelle:1,triangles:1,date:"2026-12-20",
    fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}}));
  return pieceVisaC5(r.modele,referencesDe(r.modele)[0]!,[0,0,0,1,0,0,0,1,0],tolerance,"Essai")!;
}
it("101 accepte les sorties 056 sourcées ou sans seuil et refuse les pièces incohérentes",()=>{
  const p=piece(0);
  expect(lirePieceC5(JSON.parse(JSON.stringify(piece(null))))).not.toBeNull();
  expect(lirePieceC5(p)?.partenaire).toEqual(p.partenaire);
  for(const v of [null,{}, {...p,source:null},{...p,distances:[]},{...p,max:-1},{...p,moyen:55},{...p,horsTolerance:[]},
    {...p,partenaire:{...p.partenaire,empreinte:""}},{...p,repere:"geographic"}])expect(lirePieceC5(v)).toBeNull();
});
it("101 distingue les retours datés, leurs octets, leur indice et leur partenaire",()=>{
  const p={...lirePieceC5(piece(0))!,sha256:"b".repeat(64)};
  const f={piece:p,indice:"A",auteur:"Test",source:"Essai",date:"2026-12-20",avis:"À revoir"};
  for(const k of ["indice","auteur","source","avis","date"])expect(consignerRetourC5(sol(),{...f,[k]:" "})).toBeNull();
  expect(consignerRetourC5(sol(),{...f,date:"2026-02-30"})).toBeNull();
  const m=consignerRetourC5(sol(),f)!;
  const suite=consignerRetourC5(m,{...f,avis:"Second retour"})!;
  expect(retoursC5(suite)).toHaveLength(2);
  expect(retoursC5(m)).toEqual([f]);
  expect(memeRemiseC5(f,p,"A")).toBe(true);
  expect(memeRemiseC5(f,p,"B")).toBe(false);
  for(const x of [{...p,sha256:"c".repeat(64)},{...p,revision:"d".repeat(16)},{...p,partenaire:{...p.partenaire,version:2}}])
    expect(memeRemiseC5(f,x,"A")).toBe(false);
  expect(lireModelePlanche(JSON.parse(JSON.stringify(suite)))).toBeTruthy();
});

import { figerDossierConsultation } from "./planche-c3-consultation.js";
it("101 ne livre aucun avis nominatif dans la copie publique et garde l’original privé",()=>{
  const f={piece:{...lirePieceC5(piece(0))!,sha256:"b".repeat(64)},indice:"A",auteur:"AUTEUR_PRIVE_101",source:"Essai",date:"2026-12-20",avis:"AVIS_PRIVE_101"};
  const m=consignerRetourC5(sol(),f)!;
  for(const rubriques of [[],["ombres"],["surfaces"]] as const){
    const copie=figerDossierConsultation(m,{revision:"r1",rubriques});
    const publique=lireModelePlanche(JSON.parse(JSON.stringify(copie)));
    expect(publique).not.toBeNull();
    expect(JSON.stringify(publique)).not.toContain("PRIVE_101");
    expect(retoursC5(publique!)).toEqual([]);
    expect(retoursC5(m)).toEqual([f]);
  }
});
