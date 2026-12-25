/** Relais de lecture ponctuelle F23.2. Aucun octet ni état de demande persistant. */
import { randomUUID } from "node:crypto";
import { z } from "zod";

export const maxOctetsCaptureAgent=180_000;
/** `CAP_COMPTE` : part d'une personne, demandes closes comprises. `CAP_GLOBAL` : plafond commun des demandes ouvertes, les seules qui gardent une réponse. */
const EXPIRATION_MS=90_000, CAP_GLOBAL=64, CAP_COMPTE=4, DIMENSION_MAX=1024;
const idSelection=z.string().regex(/^[a-z][a-z0-9-]{0,79}$/i);
const selectionSchema=z.object({type:z.literal("selection"),ids:z.array(idSelection).max(200),
  chemin:z.array(idSelection).max(32)}).strict();
const captureSchema=z.object({type:z.literal("capture"),png:z.string().min(40).max(Math.ceil(maxOctetsCaptureAgent/3)*4)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict();
export const reponsePontSchema=z.discriminatedUnion("type",[selectionSchema,captureSchema,z.object({type:z.literal("refus")}).strict()]);
type Reponse=z.infer<typeof reponsePontSchema>;
export type TypePont="capture"|"selection";
export interface ClePont {readonly compte:string; readonly destinataire:string;readonly planche:string;readonly type:TypePont;readonly version:number; readonly incarnation:string}
interface Demande extends ClePont { readonly id:string;readonly expiration:number;readonly nomJeton:string }
type Entree={demande:Demande;etat:"attente"|"pret"|"consomme"|"retire";reponse?:Reponse};
const ouverte=(e:Entree)=>e.etat==="attente"||e.etat==="pret";
const memePortee=(a:ClePont,b:ClePont)=>a.compte===b.compte&&a.destinataire===b.destinataire&&a.planche===b.planche&&a.type===b.type;
const meme=(a:ClePont,b:ClePont)=>memePortee(a,b)&&a.version===b.version&&a.incarnation===b.incarnation;

export function pngPontValide(png:string):boolean{
  const b=Buffer.from(png,"base64");
  if(b.length<45||b.length>maxOctetsCaptureAgent||b.toString("base64")!==png)return false;
  if(!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(8)!==13||b.toString("ascii",12,16)!=="IHDR")return false;
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
  return w>0&&h>0&&w<=DIMENSION_MAX&&h<=DIMENSION_MAX&&b.toString("hex",b.length-12)==="0000000049454e44ae426082";
}
export function creerPontAgents(maintenant=Date.now,programmer=(fn:()=>void,ms:number)=>{setTimeout(fn,ms).unref();}){
  const demandes=new Map<string,Entree>();
  const nettoyer=()=>{for(const [k,v] of demandes)if(v.demande.expiration<=maintenant())demandes.delete(k);};
  const obtenir=(id:string)=>{nettoyer();return demandes.get(id);};
  return {
    ouvrir(cle:ClePont,nomJeton:string):Demande|null{
      nettoyer();const compte=[...demandes.values()].filter(x=>x.demande.compte===cle.compte);
      const precedente=compte.find(x=>ouverte(x)&&meme(x.demande,cle));
      if(precedente)return precedente.demande;
      if(compte.length>=CAP_COMPTE||[...demandes.values()].filter(ouverte).length>=CAP_GLOBAL)return null;
      const demande={...cle,nomJeton,id:randomUUID(),expiration:maintenant()+EXPIRATION_MS};
      demandes.set(demande.id,{demande,etat:"attente"});
      programmer(()=>demandes.delete(demande.id),EXPIRATION_MS);
      return demande;
    },
    enAttente(compte:string,planche:string,version:number,incarnation:string){
      nettoyer();
      return [...demandes.values()].flatMap(({demande:d,etat})=>etat==="attente"&&d.compte===compte&&d.planche===planche&&d.version===version&&d.incarnation===incarnation?[d]:[]);
    },
    demande(compte:string,id:string):Demande|null{
      const e=obtenir(id);return e?.etat==="attente"&&e.demande.compte===compte?e.demande:null;
    },
    repondre(cle:ClePont,id:string,reponse:Reponse):boolean{
      const e=obtenir(id);
      if(!e||e.etat!=="attente"||!meme(e.demande,cle)||(reponse.type!=="refus"&&reponse.type!==cle.type))return false;
      if(reponse.type==="capture"&&!pngPontValide(reponse.png))return false;
      e.etat="pret";e.reponse=reponse;return true;
    },
    prendre(cle:ClePont,id:string):{etat:"attente"|"indisponible"|"incarnation_modifiee"}|{etat:"pret";reponse:Reponse}{
      const e=obtenir(id);
      if(!e||!memePortee(e.demande,cle))return {etat:"indisponible"};
      if(e.etat==="retire"||e.demande.incarnation!==cle.incarnation)return {etat:"incarnation_modifiee"};
      if(!meme(e.demande,cle)||e.etat==="consomme")return {etat:"indisponible"};
      if(e.etat==="attente"||!e.reponse)return {etat:"attente"};
      const reponse=e.reponse;e.etat="consomme";delete e.reponse;return {etat:"pret",reponse};
    },
    retirerIncarnation(compte:string,planche:string,incarnation:string){
      for(const e of demandes.values())if(e.demande.compte===compte&&e.demande.planche===planche&&e.demande.incarnation===incarnation){
        e.etat="retire";
        delete e.reponse;
      }
    },
    retireJeton(compte:string,destinataire:string){
      for(const [id,e] of demandes)if(e.demande.compte===compte&&e.demande.destinataire===destinataire)demandes.delete(id);
    },
  };
}
export const pontAgents=creerPontAgents();
