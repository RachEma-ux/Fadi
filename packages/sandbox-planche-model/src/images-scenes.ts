import type { Scene } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { segmentFichier } from "./lot-echange.js";
import { listeScenes } from "./scenes-liste.js";

export const DEFINITIONS_IMAGES_SCENES = {
  hd:{largeur:1920,hauteur:1080},
  a4:{largeur:3508,hauteur:2480},
} as const;
export const MAX_IMAGES_SCENES = 48;
export type PorteeImagesScenes = "toutes"|"dossier"|"selection";
export interface ReglagesImagesScenes {
  readonly portee: PorteeImagesScenes;
  readonly dossier: Id|"";
  readonly selection: readonly Id[];
  readonly definition: keyof typeof DEFINITIONS_IMAGES_SCENES;
  readonly format: "png"|"jpeg";
  readonly transparent: boolean;
  readonly motif: string;
  readonly filigrane: boolean;
  readonly feuille: Id|"";
}
export const REGLAGES_IMAGES_SCENES: ReglagesImagesScenes = {
  portee:"toutes",dossier:"",selection:[],definition:"hd",format:"png",transparent:false,motif:"{planche}-{n}-{scene}",filigrane:false,feuille:"",
};
export type LigneImageScene={readonly scene:Scene;readonly nom:string};
export type RefusImagesScenes = "vide"|"plafond"|"motif"|"feuille";
type ResultatImages = {ok:true;lignes:readonly LigneImageScene[]} | {ok:false;motif:RefusImagesScenes};

export function planifierImagesScenes(m: Modele,planche:string,r:ReglagesImagesScenes):ResultatImages {
  const liste=listeScenes(m);
  const toutes=liste.flatMap(e=>e.genre==="scene"?[e.scene]:e.scenes);
  const choix=new Set(r.selection);
  const scenes=r.portee==="dossier" ? toutes.filter(s=>!!r.dossier&&s.dossier===r.dossier) :
    r.portee==="selection" ? toutes.filter(s=>choix.has(s.id)) : toutes;
  if(!scenes.length)return {ok:false,motif:"vide"};
  if(scenes.length>MAX_IMAGES_SCENES)return {ok:false,motif:"plafond"};
  const feuille=r.feuille?m.annotations?.feuilles?.[r.feuille]:undefined;
  if(r.filigrane&&!feuille)return {ok:false,motif:"feuille"};
  const motif=r.motif.trim();
  if(!motif||motif.length>96||/[\/\\\u0000-\u001f\u007f]/.test(motif)||/[{}]/.test(motif.replace(/\{(?:planche|n|scene)\}/g,""))) return {ok:false,motif:"motif"};
  const pris=new Set<string>(); const ext=r.format==="jpeg"?"jpg":"png";
  const lignes=scenes.map((scene,i)=>{
    const v={planche, n:String(i+1).padStart(2,"0"), scene:scene.nom};
    const stem=Array.from(segmentFichier(motif.replace(/\{(planche|n|scene)\}/g,(_,k:keyof typeof v)=>v[k]))).slice(0,105).join("");
    let nom=`${stem}.${ext}`, suffixe=2;
    while(pris.has(nom.toLowerCase()))nom=`${stem}-${suffixe++}.${ext}`;
    pris.add(nom.toLowerCase()); return {scene,nom};
  });
  return {ok:true,lignes};
}
