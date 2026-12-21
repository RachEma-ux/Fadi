/** F08.8 : liste de commande sourcée ; PDF A4 par le format natif des feuilles, jamais de prix. */
import { pdfFeuilles, type CompositionFeuille, type PrimitiveFeuille } from "./feuilles.js";
import { type Contexte, type Id, type Modele } from "./geometrie-libre.js";
import { referenceFacadeQualifiee, type ReferenceFacade } from "./facades-caisson.js";
import { listeQuincaillerieBois } from "./quincaillerie-percages-bois.js";
import { montagesBoisDuModele } from "./quincaillerie-percages-natif.js";

export type GenreCommandeBois="facade"|"poignee"|"coulisse"|"charniere"|"taquet";
export interface LigneCommandeBois {readonly genre:GenreCommandeBois;readonly ref:ReferenceFacade;readonly quantite:number;readonly unite:"piece"}
export function dresserCommandeBois(m:Modele,selection:readonly Id[]=[]):readonly LigneCommandeBois[]{
  const lignes=new Map<string,LigneCommandeBois>(),s=new Set(selection);
  const ajouter=(genre:GenreCommandeBois,ref:ReferenceFacade|null,quantite:number)=>{
    if(typeof ref?.source!=="string"||!referenceFacadeQualifiee(ref)||!Number.isSafeInteger(quantite)||quantite<=0)return;
    const k=`${genre}/${ref.id}@${ref.version}`;
    lignes.set(k,{genre,ref,quantite:(lignes.get(k)?.quantite??0)+quantite,unite:"piece"});
  };
  for(const l of listeQuincaillerieBois(montagesBoisDuModele(m,selection)))ajouter(l.genre,l.ref,l.quantite);
  const visiter=(c:Contexte,cl:boolean,n:number)=>{
    if(n>48)return;
    for(const o of Object.values(c.occurrences)){
      const d=m.definitions[o.definition];
      if(!d)continue;
      const lu=cl||s.has(o.id),b=d.donnees?.bois;
      if(lu&&b?.format==="facades/1"){
        const p=(b.parametres??null) as {profil?:ReferenceFacade}|null;
        ajouter("facade",p?.profil??null,Object.keys(d.contenu.occurrences).length);
      }
      if(lu&&b?.format==="poignee/1"){
        ajouter("poignee",b.reference as ReferenceFacade,1);
        continue;
      }
      if(lu&&b?.format==="quincaillerie/1"&&d.nom==="Coulisse")ajouter("coulisse",b.reference as ReferenceFacade,1);
      visiter(d.contenu,lu,n+1);
    }
  };
  visiter(m.racine,!s.size,0);
  return [...lignes].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
}

export interface LibellesCommandeBois {
  readonly nom:string;
  readonly type:string;
  readonly reference:string;
  readonly quantite:string;
  readonly unite:string;
  readonly source:string;
  readonly vide:string;
  readonly genres:Readonly<Record<GenreCommandeBois,string>>;
  readonly pieces:string;
}
export const LIBELLES_COMMANDE_BOIS:LibellesCommandeBois={
  nom:"Liste de commande bois",type:"Article",reference:"Référence / version",quantite:"Quantité",unite:"Unité",source:"Source",vide:"Aucune référence qualifiée",
  genres:{facade:"Façade",poignee:"Poignée",coulisse:"Coulisse",charniere:"Charnière",taquet:"Taquet"},pieces:"pce",
};
const MAXLIGNES=31;
const court=(a:string,n:number)=>a.length>n?a.slice(0,n-1)+"…":a;
export function pagesCommandeBois(lignes:readonly LigneCommandeBois[],l:LibellesCommandeBois=LIBELLES_COMMANDE_BOIS):readonly CompositionFeuille[]{
  const n=Math.max(1,Math.ceil(lignes.length/MAXLIGNES));
  return Array.from({length:n},(_,i)=>{
    const primitives:PrimitiveFeuille[]=[];
    const texte=(x:number,y:number,texte:string,gras=false,taille=3.1)=>primitives.push({genre:"texte",x,y,taille,texte,gras});
    const trait=(y:number)=>primitives.push({genre:"trait",a:{x:12,y},b:{x:198,y},epaisseur:0.2});
    texte(12,17,l.nom,true,5);texte(176,17,`${i+1}/${n}`);
    const col=[12,41,94,114,132] as const;
    [l.type,l.reference,l.quantite,l.unite,l.source].forEach((x,j)=>texte(col[j]!,30,x,true));trait(33);
    for(const [k,e] of lignes.slice(i*MAXLIGNES,(i+1)*MAXLIGNES).entries()){
      const y=39+k*7.4;
      [l.genres[e.genre],court(`${e.ref.id} / v${e.ref.version}`,30),String(e.quantite),l.pieces,court(e.ref.source,41)]
        .forEach((x,j)=>texte(col[j]!,y,x));trait(y+2.6);
    }
    if(!lignes.length)texte(12,42,l.vide);
    return {largeur:210,hauteur:297,primitives,fenetres:[],echelles:[]};
  });
}
export function pdfCommandeBois(lignes:readonly LigneCommandeBois[],l:LibellesCommandeBois=LIBELLES_COMMANDE_BOIS):Uint8Array {
  return pdfFeuilles(pagesCommandeBois(lignes,l),l.nom);
}
