import {randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import {z} from "zod";
import type {Tx} from "./step-rows.js";
import {lockAccessRows} from "./access-locks.js";
import {loadProjectAccess,projectAccessRefusal} from "./owned-project.js";

const compte=z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const liste=z.array(compte).min(1).refine(ids=>new Set(ids).size===ids.length);
const uuid=z.string().uuid();
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("suivi")}).strict(),
  z.object({action:z.literal("verifier"),comptes:liste}).strict(),
  z.object({action:z.literal("diffuser"),comptes:liste}).strict(),
  z.object({action:z.literal("revoquer"),acces:uuid}).strict(),
  z.object({action:z.literal("lire"),acces:uuid}).strict(),
]);
const demande=z.object({sha256:z.string(),manifeste:z.string(),operation:schema}).strict();
export class RefusDiffusion extends Error {
  constructor(readonly status:number,readonly motif:string){super(motif);}
}
type Piece={id:string;sha256:string;manifeste:string;archive:Buffer};
type Identite={id:string;nom:string|null};
type Acces={id:string;destinataire:string;diffuseur:string;revoque:string|null};

// Le routeur g4 tient les verrous projet et émission durant toute l'opération.
// Un aperçu ne confère aucun droit. Le serveur refait le contrôle à la confirmation et à la lecture.
export async function diffusionC5(c:PoolClient,tx:Tx,projet:string,user:string,p:Piece,
  droits:{publier:boolean;exporter:boolean},publicationValide:boolean,body:unknown){
  const lu=demande.safeParse(body);
  if(!lu.success)throw new RefusDiffusion(400,"demande");
  if(lu.data.sha256!==p.sha256||lu.data.manifeste!==p.manifeste)throw new RefusDiffusion(409,"empreinte");
  const op=lu.data.operation;
  const gerer=droits.publier&&droits.exporter;
  const refus=()=>new RefusDiffusion(403,"droits");
  const absent=()=>new RefusDiffusion(404,"absent");
  const identites=async()=> (await c.query<Identite>(`SELECT u.id,NULLIF(btrim(u.display_name),'') AS nom
    FROM project_effective_access a JOIN users u ON u.id=a.user_id
    WHERE a.project_id=$1 AND a.user_id<>$2 AND u.status='active'
    AND (u.locked_until IS NULL OR u.locked_until<=clock_timestamp()) AND a.can_export
    ORDER BY u.id`,[projet,user])).rows;
  async function autoriser(id:string,diffuseur=false){
    await lockAccessRows(tx,projet,id);
    const actif=await c.query(`SELECT id FROM users WHERE id=$1 AND status='active'
      AND (locked_until IS NULL OR locked_until<=clock_timestamp()) FOR SHARE`,[id]);
    const a=await loadProjectAccess(projet,id,tx);
    if(!actif.rowCount||!a||a.role==="support"||projectAccessRefusal(a,id,"read")||
       projectAccessRefusal(a,id,"export")||(diffuseur&&projectAccessRefusal(a,id,"publish")))throw refus();
  }
  if(op.action==="suivi"){
    const lignes=await c.query(`SELECT d.id,d.destinataire,d.accorde_le AS date,d.revoque_le AS revoque,
      (SELECT max(servi_le) FROM sandbox_lectures_c5 WHERE acces=d.id) AS dernier,
      (SELECT count(*)::int FROM sandbox_lectures_c5 WHERE acces=d.id) AS lectures
      FROM sandbox_diffusions_c5 d WHERE d.emission=$1 AND ($2::boolean OR d.destinataire=$3)
      ORDER BY d.accorde_le,d.id`,[p.id,gerer,user]);
    return {gerer,publicationValide,comptes:gerer&&publicationValide?await identites():[],
      acces:lignes.rows.map(x=>({...x,mien:x.destinataire===user}))};
  }
  if(op.action==="revoquer"||op.action==="lire"){
    // Même ordre que la suspension d'un compte : la ligne du compte, puis ses diffusions.
    if(op.action==="lire")await c.query("SELECT 1 FROM users WHERE id=$1 FOR SHARE",[user]);
    const a=(await c.query<Acces>(`SELECT id,destinataire,diffuseur,revoque_le AS revoque
      FROM sandbox_diffusions_c5 WHERE emission=$1 AND id=$2 FOR UPDATE`,[p.id,op.acces])).rows[0];
    if(!a)throw absent();
    if(op.action==="revoquer"){
      if(!droits.publier)throw refus();
      await c.query(`UPDATE sandbox_diffusions_c5 SET revoque_le=clock_timestamp(),revoque_par=$2
        WHERE id=$1 AND revoque_le IS NULL`,[a.id,user]);
      return {id:a.id};
    }
    if(a.destinataire!==user||a.revoque)throw absent();
    if(!publicationValide||!droits.exporter)throw refus();
    await autoriser(a.diffuseur,true);
    await autoriser(user);
    // Journal de demandes autorisées, pas de déclaration de réception sur le poste.
    await c.query("INSERT INTO sandbox_lectures_c5(acces) VALUES ($1)",[a.id]);
    return p.archive;
  }
  if(!gerer||!publicationValide)throw refus();
  await autoriser(user,true);
  const candidats=new Map((await identites()).map(x=>[x.id,x]));
  const comptes=[];
  for(const id of [...op.comptes].sort()){
    const personne=candidats.get(id);
    if(!personne)throw refus();
    await autoriser(id);
    comptes.push(personne);
  }
  if((await c.query(`SELECT id FROM sandbox_diffusions_c5 WHERE emission=$1
    AND destinataire=ANY($2::text[]) AND revoque_le IS NULL`,[p.id,op.comptes])).rowCount)
    throw new RefusDiffusion(409,"conflit");
  if(op.action==="diffuser"){
    for(const id of op.comptes)await c.query(`INSERT INTO sandbox_diffusions_c5(id,emission,diffuseur,destinataire)
      VALUES ($1,$2,$3,$4)`,[randomUUID(),p.id,user,id]);
  }
  return {comptes};
}
