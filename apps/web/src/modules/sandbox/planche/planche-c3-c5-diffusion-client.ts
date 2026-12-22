import {lireZip,sha256Hex,tailleArchiveC5Valide} from "@parcours/sandbox-planche-model";
import {requeteEmission} from "./planches-client";
import type {DecisionC5,EtapeC5,PieceC5} from "./planche-c3-c5-emission-client";

export interface DestinataireC5 {id:string;nom:string|null}
export interface SuiviC5 {
  gerer:boolean;
  publicationValide:boolean;
  decisions?:DecisionC5[];
  valides?:Record<EtapeC5,boolean>;
  comptes:DestinataireC5[];
  acces:{id:string;destinataire:string;date:string;revoque:string|null;lectures:number;dernier:string|null;mien:boolean}[];
}
type Operation={action:"suivi"}|{action:"verifier"|"diffuser";comptes:string[]}|{action:"revoquer"|"lire";acces:string};
async function requete(projet:string,p:PieceC5,operation:Operation){
  const r=await requeteEmission(projet,{piece:p.id,operation:"diffusion"},{method:"POST",
    headers:{"Content-Type":"application/json"},body:JSON.stringify({sha256:p.sha256,manifeste:p.manifeste,operation})});
  if(!r.ok)throw Error("diffusion");
  return r;
}
export const diffusion={
  async suivi(projet:string,p:PieceC5):Promise<SuiviC5>{
    return (await requete(projet,p,{action:"suivi"})).json();
  },
  async verifier(projet:string,p:PieceC5,comptes:string[]):Promise<DestinataireC5[]>{
    const r=await (await requete(projet,p,{action:"verifier",comptes})).json();
    if(r.comptes.length!==comptes.length||!comptes.every(id=>r.comptes.some((x:DestinataireC5)=>x.id===id)))throw Error("comptes");
    return r.comptes;
  },
  async agir(projet:string,p:PieceC5,operation:{action:"diffuser";comptes:string[]}|{action:"revoquer";acces:string}){
    await requete(projet,p,operation);
  },
  async lire(projet:string,p:PieceC5,acces:string){
    const r=await requete(projet,p,{action:"lire",acces});
    const octets=await r.arrayBuffer();
    if(!tailleArchiveC5Valide(octets.byteLength)||sha256Hex(new Uint8Array(octets))!==p.sha256)throw Error("archive");
    const manifeste=lireZip(new Uint8Array(octets))?.find(f=>f.nom==="manifeste.txt");
    if(!manifeste||sha256Hex(manifeste.donnees)!==p.manifeste)throw Error("manifeste");
    return new Blob([octets],{type:"application/zip"});
  },
};
