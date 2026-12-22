import { sha256Hex, tailleArchiveC5Valide, type JeuJalonC5 } from "@parcours/sandbox-planche-model";
import { requeteEmission } from "./planches-client";

export type EtapeC5="verifier"|"approuver"|"publier";
/** `deposant` : la signature vient de la personne qui a déposé le paquet. `nom` : absent si le compte n'en porte pas. */
export interface DecisionC5 {etape:EtapeC5;accord:boolean;auteur:string;nom?:string|null;deposant?:boolean;date:string}
export interface PieceC5 {
  id:string;planche:string;jalon:string;nom:string;/** Nul : tu faute de droit d'export. */indice:string|null;empreinte:string;sha256:string;manifeste:string;partage:string;
  valides:Record<EtapeC5,boolean>;
  decisions:DecisionC5[];
}
export interface ListeC5 {
  droits:Record<EtapeC5|"exporter"|"deposer",boolean>;
  pieces:PieceC5[];
}
/** `nom` ou `contenu` absent : le texte peut porter une position, il ne se montre pas sans le droit d'export. */
export interface FichierPaquetC5 {nom:string|null;type:string;contenu:string|null;taille:number;sha256:string}
export type DepotC5=JeuJalonC5 & Pick<PieceC5,"planche"|"jalon"|"empreinte"|"sha256"|"manifeste"> & {indice:string};
async function lire(projet:string,cible:Parameters<typeof requeteEmission>[1],corps?:unknown,archive?:Blob){
  const r=await requeteEmission(projet,cible,{...(archive?{
    method:"POST",headers:{"Content-Type":"application/zip","X-Fadi-Emission":encodeURIComponent(JSON.stringify(corps))},body:archive
  }:corps===undefined?{}:{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(corps)})});
  if(!r.ok)throw Error((await r.json().catch(()=>null))?.error??"indisponible");
  return r;
}
export const apiEmissionC5={
  async liste(projet:string):Promise<ListeC5>{return (await lire(projet,null)).json();},
  async partager(projet:string,d:DepotC5,archive:Blob):Promise<{id:string}>{
    if(!tailleArchiveC5Valide(archive.size))throw Error("taille");
    return (await lire(projet,null,d,archive)).json();
  },
  async decider(projet:string,p:PieceC5,etape:EtapeC5,accord:boolean){
    await lire(projet,{piece:p.id,operation:"decisions"},{etape,accord,sha256:p.sha256,manifeste:p.manifeste});
  },
  async contenu(projet:string,p:PieceC5):Promise<FichierPaquetC5[]>{
    const r=await (await lire(projet,{piece:p.id,operation:"contenu"})).json() as {sha256:string;manifeste:string;fichiers:FichierPaquetC5[]};
    if(r.sha256!==p.sha256||r.manifeste!==p.manifeste)throw Error("empreinte");
    return r.fichiers;
  },
  async archive(projet:string,p:PieceC5){
    const r=await lire(projet,{piece:p.id,operation:"archive"});
    const octets=await r.arrayBuffer();
    if(!tailleArchiveC5Valide(octets.byteLength)||sha256Hex(new Uint8Array(octets))!==p.sha256)throw Error("empreinte");
    return new Blob([octets],{type:"application/zip"});
  },
};
