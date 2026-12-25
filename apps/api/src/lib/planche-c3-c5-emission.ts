import {diffusionC5,RefusDiffusion} from "./planche-c3-c5-diffusion.js";
import { createHash,randomUUID } from "node:crypto";
import { raw,Router } from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { z } from "zod";
import { IDENTIFIANT_PLANCHE, lireContenuJalon, lireRegistreCompte, lireZip, preparerEmissionC5,
  LIMITE_ARCHIVE_C5, tailleArchiveC5Valide, SORTIES_LOT, texteSitue } from "@parcours/sandbox-planche-model";
import { NOM_MASQUE, nomSansPosition } from "./position-projet.js";
import { nomSitue } from "./position-proprietes.js";
import { lockAccessRows } from "./access-locks.js";
import { lockProject, type Tx } from "./step-rows.js";
import * as schemaDb from "../db/schema.js";
import { pool } from "../db/client.js";
import { accessAllows, loadProjectAccess, projectAccessRefusal, type ProjectNeed } from "./owned-project.js";

const hash=z.string().regex(/^[0-9a-f]{64}$/);
const identifiant=z.string().regex(IDENTIFIANT_PLANCHE);
const pieces={sha256:hash,manifeste:hash};
const texte=z.string().max(200).regex(/^[^\p{Cc}\p{Cf}]*$/u);
const partage=z.object({...pieces,planche:identifiant,jalon:identifiant,empreinte:hash,indice:texte,
  jeu:texte,destinataire:texte,date:z.string().datetime(),sorties:z.array(z.enum(SORTIES_LOT)).min(1).max(SORTIES_LOT.length),
  schema:z.enum(["IFC2X3","IFC4","IFC4X3_ADD2"]),georef:z.boolean(),categorieSurfaces:texte.optional()}).strict();
const decision=z.object({...pieces,etape:z.enum(["verifier","approuver","publier"]),accord:z.boolean()}).strict();
// Qui peut approuver le projet peut vérifier, y compris un paquet qu'il a déposé : l'écran le dit alors en clair.
// Un droit de dépôt ou de commentaire ne signe aucune étape. Règle : docs/planche/lots/c5-emission-diffusion.md.
const besoins={verifier:"approve",approuver:"approve",publier:"publish"} as const;
type Etape=keyof typeof besoins;
type Decision={etape:Etape;accord:boolean;auteur:string;nom:string|null;deposant:boolean;date:string};
type Piece={id:string;planche:string;jalon:string;nom:string;indice:string;empreinte:string;manifeste:string;
  sha256:string;partage:string;decisions:Decision[]};
const colonnes=`e.id,e.planche_id AS planche,e.jalon_id AS jalon,e.nom,e.indice,e.contenu_sha AS empreinte,
  e.manifeste_sha AS manifeste,e.archive_sha AS sha256,e.partage_le AS partage,
  COALESCE((SELECT json_agg(json_build_object('etape',d.etape,'accord',d.accord,'auteur',d.auteur,
    'nom',(SELECT NULLIF(btrim(u.display_name),'') FROM users u WHERE u.id=d.auteur),
    'deposant',d.auteur=e.proprietaire_id,'date',d.decide_le)
    ORDER BY d.decide_le) FROM sandbox_emissions_decisions d WHERE d.emission=e.id),'[]') AS decisions`;
class Refus extends Error{
  constructor(readonly status:number,readonly motif:string){super(motif);}
}
const sha=(d:Uint8Array)=>createHash("sha256").update(d).digest("hex");
function verifierOctets(p:Piece & {archive:Buffer}){
  if(!tailleArchiveC5Valide(p.archive.length))throw new Refus(413,"taille");
  const manifeste=lireZip(p.archive)?.find(f=>f.nom==="manifeste.txt");
  if(!manifeste||sha(manifeste.donnees)!==p.manifeste||sha(p.archive)!==p.sha256)throw new Refus(409,"empreinte");
}
/**
 * Un nom saisi peut-il dire où est le terrain ? Au moindre doute, oui : la règle commune de la position, puis tout nombre
 * à virgule, de quatre chiffres ou plus, ou répété. Les traits d'un nom de fichier valent des blancs.
 */
export function nomDouteux(nom:string){
  // Même lecture pour toutes les écritures d'un nombre ; un chiffre resté illisible suffit au doute.
  const simple=nom.normalize("NFKC").replace(/\p{Cf}/gu,"").replace(/(?<=\d)[oO](?=[\d.,\s]|$)|(?<=^|[\s.,-])[oO](?=\d)/g,"0");
  if(/[^\P{N}\d]/u.test(simple))return true;
  const lisible=simple.replace(/[-_]+/g," ").trim();
  return [nom,simple,lisible].some(t=>nomSansPosition(t)!==t||nomSitue(t)||texteSitue(t))||
    /\bparcelle|\d\s*[.,]\s*\d|\d{4}|\d{2,}\D+\d{2,}/i.test(lisible);
}
/** Nom d'archive montré sans droit d'export : sa date, écrite par le serveur, n'est pas un doute. */
const nomArchiveMontre=(nom:string)=>nomDouteux(nom.replace(/(?:-\d{4}-\d{2}-\d{2})?\.zip$/i,""))?NOM_MASQUE:nom;
/** Fichiers du paquet, sans les rapports ni le manifeste : ce que chacun contient, sa taille, son empreinte. */
/** Indice saisi au cartouche : même doute que les noms ; nul quand il est tu. */
export const indiceMontre=(indice:string,exporter:boolean)=>exporter||!nomDouteux(indice)?indice:null;
export function compositionPaquet(archive:Buffer,exporter:boolean){
  const entrees=lireZip(archive)??[];
  return entrees.filter(f=>f.nom!=="manifeste.txt"&&!f.nom.startsWith("rapports/")).map(f=>{
    const rapport=entrees.find(r=>r.nom===`rapports/${f.nom}.txt`);
    const contenu=rapport&&/^Contenu : (.+)$/m.exec(new TextDecoder().decode(rapport.donnees))?.[1];
    const [,base=f.nom,type=""]=/^(.*)\.(ifc|dxf|pdf|svg|glb|gltf|bin|obj|mtl|stl|dae|kml|kmz|csv|txt|json|png|jpg|jpeg|bcf|bcfzip|zip)$/i.exec(f.nom)??[];
    const montrer=(t:string)=>exporter||!nomDouteux(t);
    return {nom:montrer(base)?f.nom:null,type:type.toUpperCase(),contenu:contenu&&montrer(contenu)?contenu:null,taille:f.donnees.length,sha256:sha(f.donnees)};
  });
}
async function soumettre(c:PoolClient,projet:string,user:string,body:unknown){
  const entree=z.object({archive:z.instanceof(Buffer),demande:partage}).safeParse(body);
  if(!entree.success)throw new Refus(400,"demande");
  const {archive,demande:b}=entree.data;
  if(!tailleArchiveC5Valide(archive.length))throw new Refus(413,"taille");
  if(sha(archive)!==b.sha256)throw new Refus(409,"empreinte");
  const ligne=(await c.query<{registre:unknown;contenu:string;incarnation:string}>(
    `SELECT v.registre,j.contenu,p.incarnation FROM sandbox_planches p
     JOIN sandbox_planches_versions v ON v.proprietaire_id=p.proprietaire_id AND v.planche_id=p.id
     JOIN sandbox_planches_jalons j ON j.proprietaire_id=p.proprietaire_id AND j.planche_id=p.id
     WHERE p.proprietaire_id=$1 AND p.id=$2 AND j.jalon_id=$3 AND j.empreinte=$4 FOR SHARE`,
    [user,b.planche,b.jalon,b.empreinte])).rows[0];
  const j=ligne&&lireRegistreCompte(ligne.registre)?.jalons.find(x=>x.id===b.jalon);
  if(!ligne||!j||j.empreinte!==b.empreinte||!b.indice.trim()||j.indice!==b.indice)throw new Refus(409,"jalon");
  // Ne jamais faire confiance aux seules empreintes annoncées. Reproduire le jeu
  // du compte avant de conserver les octets reçus. La publication ne le régénère pas.
  const r=preparerEmissionC5(j,lireContenuJalon(j,ligne.contenu),b);
  if(!r.ok)throw new Refus(r.motif==="taille"?413:409,r.motif);
  if(!archive.equals(r.lot.octets)||r.sha256!==b.sha256||r.lot.empreinteManifeste!==b.manifeste)throw new Refus(409,"empreinte");
  const cle=[projet,user,b.planche,ligne.incarnation,j.id,r.sha256];
  const insertion=await c.query<{id:string}>(`INSERT INTO sandbox_emissions
    (projet_id,proprietaire_id,planche_id,incarnation,jalon_id,archive_sha,id,nom,indice,contenu_sha,manifeste_sha,archive,partage_le)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,clock_timestamp()) ON CONFLICT DO NOTHING RETURNING id`,
    [...cle,randomUUID(),r.lot.archive,j.indice,j.empreinte,b.manifeste,archive]);
  const id=insertion.rows[0]?.id??(await c.query<{id:string}>(`SELECT id FROM sandbox_emissions WHERE projet_id=$1
    AND proprietaire_id=$2 AND planche_id=$3 AND incarnation=$4 AND jalon_id=$5 AND archive_sha=$6`,cle)).rows[0]?.id;
  if(!id)throw new Refus(409,"conflit");
  return {id};
}

const ordre=["verifier","approuver","publier"] as const;
async function validite(tx:Tx,projet:string,p:Piece,ecriture:boolean){
  const valides={verifier:false,approuver:false,publier:false};
  let chaine=true;
  for(const etape of ordre){
    const signature=p.decisions.find(d=>d.etape===etape);
    const besoin=besoins[etape];
    if(!signature){chaine=false;continue;}
    if(ecriture)await lockAccessRows(tx,projet,signature.auteur);
    const auteur=await loadProjectAccess(projet,signature.auteur,tx);
    // La réservation appartient à l’action en cours. Pour une signature
    // historique, seule la capacité actuelle du signataire est pertinente.
    valides[etape]=chaine&&!!auteur&&auteur.role!=="support"&&accessAllows(auteur,besoin);
    chaine=valides[etape]&&signature.accord;
  }
  return valides;
}
const complete=(p:Piece,valides:Record<Etape,boolean>)=>ordre.every(etape=>valides[etape]&&p.decisions.some(d=>d.etape===etape&&d.accord));
const publiee=async(tx:Tx,projet:string,p:Piece)=>complete(p,await validite(tx,projet,p,true));
async function traiter(c:PoolClient,db:Tx,projet:string,user:string,action:"liste"|"partage"|"decision"|"archive"|"contenu"|"diffusion",id:string,body:unknown){
  if(action==="partage"||action==="decision"||action==="diffusion"||action==="archive"){
    await lockProject(db,projet);
    await lockAccessRows(db,projet,user);
  }
  if(action==="decision"||action==="diffusion"||action==="archive"){
    if(!z.string().uuid().safeParse(id).success)throw new Refus(404,"absent");
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",["emission:"+id]);
  }
  const acces=await loadProjectAccess(projet,user,db);
  if(!acces||acces.role==="support")throw new Refus(404,"absent");
  const permis=(besoin:ProjectNeed)=>!projectAccessRefusal(acces,user,besoin);
  const droits={deposer:permis("write"),verifier:permis("approve"),approuver:permis("approve"),publier:permis("publish"),exporter:permis("export")};
  if(!permis("read"))throw new Refus(403,"droits");
  if(action==="liste"){
    const liste=await c.query<Piece>(`SELECT ${colonnes} FROM sandbox_emissions e WHERE projet_id=$1
      ORDER BY partage_le DESC`,[projet]);
    const pieces=[];
    for(const p of liste.rows)pieces.push({...p,nom:droits.exporter?p.nom:nomArchiveMontre(p.nom),
      indice:indiceMontre(p.indice,droits.exporter),valides:await validite(db,projet,p,false)});
    return {droits,pieces};
  }
  if(action==="partage"){
    if(!droits.deposer)throw new Refus(403,"droits");
    return soumettre(c,projet,user,body);
  }
  if(!z.string().uuid().safeParse(id).success)throw new Refus(404,"absent");
  const p=(await c.query<Piece & {archive:Buffer;proprietaire:string}>(`SELECT ${colonnes},e.archive,e.proprietaire_id AS proprietaire FROM sandbox_emissions e
    WHERE e.projet_id=$1 AND e.id=$2`,[projet,id])).rows[0];
  if(!p)throw new Refus(404,"absent");
  if(action==="diffusion"){
    const valides=await validite(db,projet,p,true);
    const publie=complete(p,valides);
    verifierOctets(p);
    const r=await diffusionC5(c,db,projet,user,p,droits,publie,body);
    // Le suivi dit aussi où en sont les trois signatures : l'écran nomme celle qui manque et qui peut la donner.
    return "publicationValide" in r?{...r,decisions:p.decisions,valides}:r;
  }
  if(action==="contenu"){
    // Qui signe lit la composition du paquet avant de signer, sans droit d'export : ni l'archive ni ses fichiers ne
    // sortent, et un nom qui peut porter une position est remplacé par un nom neutre.
    if(!droits.approuver&&!droits.publier)throw new Refus(403,"droits");
    verifierOctets(p);
    return {manifeste:p.manifeste,sha256:p.sha256,fichiers:compositionPaquet(p.archive,droits.exporter)};
  }
  if(action==="archive"){
    if(!droits.exporter)throw new Refus(403,"droits");
    verifierOctets(p);
    // Le déposant et le propriétaire du projet gardent leur paquet. Un destinataire ne le reçoit que par une diffusion
    // active à son nom, journalisée comme les autres ; révoquée, elle ferme aussi cette adresse. Qui doit signer peut
    // lire ce qu'il signe, sauf si un accès à son nom a été révoqué.
    if(p.proprietaire!==user&&acces.role!=="proprietaire"){
      const recus=(await c.query<{id:string;revoque:Date|null}>(`SELECT id,revoque_le AS revoque FROM sandbox_diffusions_c5
        WHERE emission=$1 AND destinataire=$2 ORDER BY revoque_le NULLS FIRST`,[id,user])).rows;
      if(recus.length&&recus[0]!.revoque)throw new Refus(410,"revoquee");
      if(recus.length)return diffusionC5(c,db,projet,user,p,droits,await publiee(db,projet,p),
        {sha256:p.sha256,manifeste:p.manifeste,operation:{action:"lire",acces:recus[0]!.id}});
      if(!droits.approuver&&!droits.publier)throw new Refus(403,"diffusion");
    }
    return p.archive;
  }
  const lu=decision.safeParse(body);
  if(!lu.success)throw new Refus(400,"demande");
  const {etape,accord,sha256,manifeste}=lu.data;
  if(!droits[etape])throw new Refus(403,"droits");
  if(sha256!==p.sha256||manifeste!==p.manifeste)throw new Refus(409,"empreinte");
  verifierOctets(p);
  const valides=await validite(db,projet,p,true);
  for(const precedente of ordre){
    if(precedente===etape)break;
    if(!p.decisions.some(d=>d.etape===precedente&&d.accord))throw new Refus(409,"decision");
    if(!valides[precedente])throw new Refus(403,"verification");
  }
  const deja=p.decisions.find(d=>d.etape===etape);
  if(deja){
    if(deja.accord===accord&&deja.auteur===user)return {id};
    throw new Refus(409,"conflit");
  }
  if(etape==="publier"&&!accord)throw new Refus(400,"demande");
  await c.query(`INSERT INTO sandbox_emissions_decisions(emission,etape,accord,auteur,decide_le)
    VALUES ($1,$2,$3,$4,clock_timestamp())`,[id,etape,accord,user]);
  return {id};
}

export const emissionsC5=Router();
const route="/emissions/projets/:projet";
// Le flux binaire est borné indépendamment de la limite JSON de l’application.
const lireArchive=raw({type:"application/zip",limit:LIMITE_ARCHIVE_C5,inflate:false});
emissionsC5.post(route,(req,res,next)=>{
  if(!req.is("application/zip"))return void res.status(400).json({error:"demande"});
  lireArchive(req,res,(err?:unknown)=>{
    if(err){
      if((err as {status?:number}).status===413)return void res.status(413).json({error:"taille"});
      return next(err);
    }
    try{req.body={archive:req.body,demande:JSON.parse(decodeURIComponent(req.get("X-Fadi-Emission")??""))};}
    catch{return void res.status(400).json({error:"demande"});}
    next();
  });
});
for(const action of ["liste","partage","decision","archive","contenu","diffusion"] as const){
  const chemin=route+(action==="diffusion"?"/:piece/diffusion":action==="decision"?"/:piece/decisions":action==="archive"||action==="contenu"?`/:piece/${action}`:"");
  const methode=action==="liste"||action==="archive"||action==="contenu"?"get":"post";
  emissionsC5[methode](chemin,async(req,res,next)=>{
    const c=await pool.connect();
    try{
      const resultat=await drizzle(c,{schema:schemaDb}).transaction(tx=>traiter(c,tx,String(req.params["projet"]),req.user!.id,action,String(req.params["piece"]),req.body));
      if(action==="diffusion"||action==="contenu")res.set("Cache-Control","private, no-store");
      if(Buffer.isBuffer(resultat))res.type("application/zip").attachment("emission.zip").send(resultat);
      else res.json(resultat);
    }catch(e){
      if(e instanceof Refus||e instanceof RefusDiffusion)res.status(e.status).json({error:e.motif});
      else next(e);
    }finally{c.release();}
  });
}
