import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  IDENTIFIANT_PLANCHE, empreintePlanche, lireDemandeProposition, lireModelePlanche,
  appliquerSelectionC5, type EnsembleC5, type PropositionEnAttente,
} from "@parcours/sandbox-planche-model";

const version = z.number().int().positive().safe();
export const decisionC5 = z.object({
  planche: z.string().regex(IDENTIFIANT_PLANCHE), id: z.string().uuid(), empreinte: z.string().regex(/^[0-9a-f]{64}$/),
  decision: z.string().uuid(), versionBase: version, version: version,
  choix: z.enum(["accepter","refuser"]), indices: z.array(z.number().int().nonnegative().safe()).nonempty(),
}).strict().refine(d => new Set(d.indices).size === d.indices.length);
type Decision = z.infer<typeof decisionC5>;
type Db = Pick<PoolClient,"query">;
type Reservation = { donnees: PropositionEnAttente; courante(): boolean };
export interface Fraction {
  id: string; jeton_id: string; incarnation: string; expiration: Date; demande: unknown;
  version: number; base: string; restants: number[]; empreinte: string;
  ensembles: EnsembleC5[];
}
const echec = (motif: "indisponible"|"perimee"|"portee"|"limite"|"doublon") => ({ok:false as const,motif});

/** Dans la transaction appelante. Même ordre de verrouillage que l'acceptation entière.
 * Après redémarrage le journal, et lui seul, permet de poursuivre une décision commencée. */
export async function deciderC5(c: Db, compte: string, d: Decision, r: Reservation|null, relire = false) {
  const cle = [compte,d.planche,d.id];
  await c.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))",[compte]);
  const p = (await c.query<{modele:unknown;version:number;incarnation:string;nom:string;modifie_le:Date}>(
    "SELECT modele,version,incarnation,nom,modifie_le FROM sandbox_planches WHERE proprietaire_id=$1 AND id=$2 FOR UPDATE",
    [compte,d.planche])).rows[0];
  if (!p || (r && !r.courante())) return echec("indisponible");
  const f = (await c.query<Fraction>(
    "SELECT * FROM sandbox_agents_fractionnements WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3 FOR UPDATE",cle)).rows[0];
  const source = f ?? r?.donnees;
  if (!source || source.incarnation !== p.incarnation || source.empreinte !== d.empreinte) return echec("indisponible");
  const demande = lireDemandeProposition(source.demande);
  if (!demande || demande.script !== undefined || demande.versionBase !== d.versionBase ||
      createHash("sha256").update(JSON.stringify(demande)).digest("hex") !== d.empreinte) return echec("perimee");
  const jeton = f ? f.jeton_id : r!.donnees.jeton;
  const expiration = new Date(source.expiration);
  const actif = async () => (await c.query(
    `SELECT 1 FROM sandbox_agents_jetons j JOIN users u ON u.id=j.proprietaire_id
     WHERE j.proprietaire_id=$1 AND (j.planche_id IS NULL OR j.planche_id=$2) AND j.id=$3
       AND j.revoque_le IS NULL AND j.expire_le>clock_timestamp() AND u.status='active'
       AND $4::timestamptz>clock_timestamp() FOR SHARE OF j,u`, [compte,d.planche,jeton,expiration])).rows.length > 0;
  if (!await actif()) return echec("indisponible");
  const m = lireModelePlanche(p.modele);
  const conforme = m && empreintePlanche(m) === source.base && p.version === (f?.version ?? demande.versionBase);
  const resultat = async (modele: typeof m, restants: number[]) => {
    const verdict = restants.length ? "attente" as const : await verdictFractionC5(c,d.id);
    return {
    ok:true as const, verdict, restants, id:d.planche, version:p.version, nom:p.nom, incarnation:p.incarnation,
    modifieLe:p.modifie_le.toISOString(), modele, libelle:demande.proposition.nom,
    };
  };
  if (relire) {
    if (!f) return echec("indisponible");
    // Un autre enregistrement peut avoir suivi la décision. Son verdict reste
    // consultable sous les mêmes droits, sans restituer le dessin plus récent.
    const trouve = (await c.query<{apres:number;sortie:string;dernier:boolean}>(
      `SELECT apres,sortie,restants=$5::int[] AS dernier FROM sandbox_agents_decisions j
       WHERE proposition=$1 AND decision=$2 AND choix=$3 AND avant=$4
       AND ARRAY(SELECT indice FROM sandbox_agents_actions_decidees a WHERE a.proposition=j.proposition
         AND a.decision=j.decision ORDER BY indice)=$6::int[]`,
      [d.id,d.decision,d.choix,d.version,f.restants,[...d.indices].sort((a,b)=>a-b)])).rows[0];
    if(!trouve)return echec("indisponible");
    if(!m||!conforme||!trouve.dernier||trouve.apres!==p.version||trouve.sortie!==f.base){
      const verdict=f.restants.length?"attente" as const:await verdictFractionC5(c,d.id);
      return {ok:true as const,verdict,verdictSeul:true as const,id:d.planche,incarnation:p.incarnation,version:trouve.apres};
    }
    return resultat(m,f.restants);
  }
  if (!m || !conforme) return echec("perimee");
  if (p.version !== d.version) return echec("perimee");
  if ((await c.query("SELECT 1 FROM sandbox_agents_propositions_acceptees WHERE id=$1 UNION ALL SELECT 1 FROM sandbox_agents_decisions WHERE proposition=$1 AND decision=$2",[d.id,d.decision])).rows.length)
    return echec("doublon");
  if ((await c.query("SELECT 1 FROM sandbox_sessions_dessin WHERE hote_id=$1 AND planche_id=$2 AND statut='ouverte'",[compte,d.planche])).rows.length)
    return echec("indisponible");
  const restants = f?.restants ?? demande.proposition.actions.map((_,i)=>i);
  if (d.indices.some(i=>!restants.includes(i))) return echec("doublon");
  // La preuve a été faite au dépôt ; elle couvre tout ordre de décisions sur ce dessin (`prouverC5`).
  const preuve = f ? f.ensembles : r!.donnees.preuve?.etat === "separable" ? r!.donnees.preuve.ensembles : null;
  if (!preuve || d.indices.some(i=>!preuve.some(e=>e.indice===i))) return echec("portee");
  const simulation = appliquerSelectionC5(m,{...demande,versionBase:p.version},restants,d.indices);
  if (!simulation) return echec("portee");
  const {suite,retenus} = simulation;
  const modele = d.choix === "accepter" ? simulation.modele : m;
  const sortie = empreintePlanche(modele);
  if (d.choix === "accepter") {
    const texte = JSON.stringify(modele), taille = Buffer.byteLength(texte);
    if (taille > 8*1024*1024) return echec("limite");
    const maj = await c.query<{version:number;modifie_le:Date}>(
      `UPDATE sandbox_planches SET modele=$3::jsonb, taille=$4, version=version+1, modifie_le=clock_timestamp()
       WHERE proprietaire_id=$1 AND id=$2 AND version=$5 RETURNING version,modifie_le`,[compte,d.planche,texte,taille,d.version]);
    if (!maj.rows[0]) return echec("perimee");
    Object.assign(p,maj.rows[0]);
  }
  if (!f) await c.query(
    `INSERT INTO sandbox_agents_fractionnements
      (proprietaire_id,planche_id,id,incarnation,jeton_id,empreinte,demande,expiration,version,base,restants,ensembles)
      VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12::jsonb)`,
    [...cle,p.incarnation,jeton,d.empreinte,JSON.stringify(demande),expiration,p.version,sortie,suite,JSON.stringify(preuve)]);
  else await c.query("UPDATE sandbox_agents_fractionnements SET version=$4,base=$5,restants=$6 WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3",
    [...cle,p.version,sortie,suite]);
  await c.query(`INSERT INTO sandbox_agents_decisions (proposition,decision,choix,avant,apres,entree,sortie,restants)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[d.id,d.decision,d.choix,d.version,p.version,source.base,sortie,suite]);
  await c.query("INSERT INTO sandbox_agents_actions_decidees (proposition,decision,indice) SELECT $1,$2,unnest($3::int[])",
    [d.id,d.decision,retenus]);
  if ((r && !r.courante()) || !await actif()) return echec("indisponible");
  return resultat(modele,suite);
}

export async function verdictFractionC5(c:Db,id:string){
  const bilan=(await c.query<{oui:boolean;non:boolean}>(
    "SELECT bool_or(choix='accepter') AS oui,bool_or(choix='refuser') AS non FROM sandbox_agents_decisions WHERE proposition=$1",[id])).rows[0];
  if(!bilan?.oui&&!bilan?.non)throw Error("Décisions absentes");
  return bilan.oui ? bilan.non ? "partielle" as const : "appliquee" as const : "refusee" as const;
}

/**
 * Retire le reste d'une proposition décidée en partie, même si le dessin a changé depuis : rien n'est appliqué, seul le
 * reste est noté refusé. Sans cela, un reste périmé demeurait affiché jusqu'à son échéance.
 */
export async function refuserResteC5(c: Db, compte: string, planche: string, id: string, empreinte: string): Promise<boolean> {
  await c.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))",[compte]);
  const f = (await c.query<Fraction>(
    "SELECT * FROM sandbox_agents_fractionnements WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3 AND empreinte=$4 FOR UPDATE",
    [compte,planche,id,empreinte])).rows[0];
  if (!f?.restants.length) return false;
  const decision = randomUUID();
  await c.query("UPDATE sandbox_agents_fractionnements SET restants='{}' WHERE id=$1",[id]);
  await c.query(`INSERT INTO sandbox_agents_decisions (proposition,decision,choix,avant,apres,entree,sortie,restants)
                 VALUES ($1,$2,'refuser',$3,$3,$4,$4,'{}')`,[id,decision,f.version,f.base]);
  await c.query("INSERT INTO sandbox_agents_actions_decidees (proposition,decision,indice) SELECT $1,$2,unnest($3::int[])",[id,decision,f.restants]);
  return true;
}
