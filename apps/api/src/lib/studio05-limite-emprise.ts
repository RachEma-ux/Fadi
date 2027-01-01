/**
 * X-229 (Studio 05) : limite d'emprise au sol d'une étude, reprise d'un document du projet et reconnue par l'empreinte de
 * son contenu. Le serveur pose le nom et l'empreinte du document ; l'écran n'envoie que l'identifiant du fichier.
 *
 * Déclarer une limite, ou l'attester en approuvant sa publication, demande de pouvoir ouvrir le document : droit d'export
 * du projet. Les règles d'état (déclarée, attestée, tombée) sont dans `domain-model`.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { FORMAT_LIMITE_EMPRISE, LimiteEmpriseSchema, limiteDuProjet, memeLimiteEmprise, type DecisionLimite, type LimiteEmprise, type SaisieLimiteEmprise } from "@parcours/domain-model";
import * as schemaDb from "../db/schema.js";
import { requete, type Executeur } from "./geodata/acces.js";
import { accessAllows, loadProjectAccess, type ProjectNeed } from "./owned-project.js";
import { NOM_MASQUE } from "./position-projet.js";

/** Droit du compte sur le projet, relu dans la transaction de l'appelant quand `client` est fourni. */
export async function projetPermis05(projet: string, utilisateur: string, besoin: ProjectNeed, client?: PoolClient): Promise<boolean> {
  const acces = await loadProjectAccess(projet, utilisateur, client ? drizzle(client, { schema: schemaDb }) : undefined);
  return acces !== null && accessAllows(acces, besoin);
}

export interface FichierLimite { id: string; etape: number; nom: string; empreinte: string }

/** Un fichier du projet qui a ce contenu ; les fichiers rangés avant l'empreinte la calculent ici. */
export async function fichierDuDocument(projet: string, empreinte: string, ex?: Executeur): Promise<FichierLimite | null> {
  const [f] = await requete<FichierLimite>(`
    SELECT id, step_number AS etape, name AS nom, coalesce(empreinte, encode(sha256(content), 'hex')) AS empreinte
      FROM step_files WHERE project_id = $1 AND coalesce(empreinte, encode(sha256(content), 'hex')) = $2
     ORDER BY added_at, id LIMIT 1`, [projet, empreinte], ex);
  return f ?? null;
}

/** Même lecture, sous verrou partagé : le fichier ne peut plus être supprimé avant la fin de la décision. */
export async function confirmerDocument(projet: string, empreinte: string, ex: Executeur): Promise<boolean> {
  const [f] = await requete<{ id: string }>(`
    SELECT id FROM step_files WHERE project_id = $1 AND coalesce(empreinte, encode(sha256(content), 'hex')) = $2
     ORDER BY added_at, id LIMIT 1 FOR SHARE`, [projet, empreinte], ex);
  return f !== undefined;
}

/** Limite à enregistrer, avec le nom et l'empreinte lus dans le projet ; `null` : document absent ou non lisible. */
export async function composerLimite(ex: PoolClient, utilisateur: string, projet: string | null, s: SaisieLimiteEmprise): Promise<LimiteEmprise | null> {
  if (projet === null || !await projetPermis05(projet, utilisateur, "export", ex)) return null;
  const [f] = await requete<{ nom: string; empreinte: string | null }>(`
    SELECT name AS nom, coalesce(empreinte, encode(sha256(content), 'hex')) AS empreinte
      FROM step_files WHERE project_id = $1 AND id = $2`, [projet, s.fichier], ex);
  if (!f?.empreinte) return null;
  return {
    format: FORMAT_LIMITE_EMPRISE, valeurM2: s.valeurM2, document: { nom: f.nom, empreinte: f.empreinte },
    reference: s.reference, dateDocument: s.dateDocument,
  };
}

/**
 * Contenu (configuration, rapport) tel que ce compte peut le lire : le nom du document de la limite, libre et souvent
 * parlant, suit le droit d'export du projet, comme le document. Son empreinte, sa page et sa date restent.
 */
export async function limiteServie<T extends { readonly limiteEmprise?: LimiteEmprise }>(contenu: T, projet: string | null, utilisateur: string): Promise<T> {
  const limite = contenu.limiteEmprise;
  if (!limite || (projet !== null && await projetPermis05(projet, utilisateur, "export"))) return contenu;
  return { ...contenu, limiteEmprise: { ...limite, document: { ...limite.document, nom: NOM_MASQUE } } };
}

/** Limite portée par un JSON enregistré (configuration ou rapport) ; illisible : absente. */
export function limiteDe(brut: unknown): LimiteEmprise | null {
  const lue = LimiteEmpriseSchema.safeParse(brut);
  return lue.success ? lue.data : null;
}

/** Demandes de transmission des publications de l'étude qui portent une limite. */
export async function decisionsLimiteEtude(etude: string, ex?: Executeur): Promise<DecisionLimite[]> {
  const lignes = await requete<{ etat: DecisionLimite["etat"]; limite: unknown; document_lu: string | null }>(`
    SELECT d.etat, p.rapport->'limiteEmprise' AS limite, d.limite_document_lue AS document_lu
      FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id
     WHERE p.etude_id = $1 AND p.rapport->'limiteEmprise' IS NOT NULL ORDER BY d.id`, [etude], ex);
  return lignes.flatMap((l) => {
    const limite = limiteDe(l.limite);
    return limite ? [{ etat: l.etat, limite, documentLu: l.document_lu }] : [];
  });
}

export interface DecisionLimiteProjet extends DecisionLimite {
  readonly decision: string;
  readonly publication: string;
  readonly archivee: boolean;
  /** Limite que porte aujourd'hui l'étude de cette publication. */
  readonly actuelle: LimiteEmprise | null;
}

/** Demandes de transmission du projet dont la publication porte une limite, dans l'ordre de leurs attestations. */
export async function decisionsLimiteProjet(projet: string, ex?: Executeur): Promise<DecisionLimiteProjet[]> {
  const lignes = await requete<{ etat: DecisionLimite["etat"]; limite: unknown; document_lu: string | null; decision: string; publication: string; archivee: boolean; actuelle: unknown }>(`
    SELECT d.etat, p.rapport->'limiteEmprise' AS limite, d.limite_document_lue AS document_lu, d.id AS decision, p.id AS publication, e.archivee,
           v.configuration->'limiteEmprise' AS actuelle
      FROM studio05_decisions_k5 d
      JOIN studio05_publications p ON p.id = d.publication_id
      JOIN studio05_etudes e ON e.id = p.etude_id
      JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
     WHERE d.projet_id = $1 AND p.rapport->'limiteEmprise' IS NOT NULL
     ORDER BY d.limite_attestee_le NULLS LAST, d.id`, [projet], ex);
  return lignes.flatMap((l) => {
    const limite = limiteDe(l.limite);
    return limite ? [{ etat: l.etat, limite, documentLu: l.document_lu, decision: String(l.decision), publication: String(l.publication), archivee: l.archivee, actuelle: limiteDe(l.actuelle) }] : [];
  });
}

/** Limite retenue par le projet ; `reprenable` : la précédente peut être approuvée de nouveau telle quelle. */
export async function limiteRetenueProjet(projet: string, ex?: Executeur) {
  const decisions = await decisionsLimiteProjet(projet, ex);
  const presents = new Set<string>();
  for (const empreinte of new Set(decisions.filter((d) => d.documentLu !== null).map((d) => d.limite.document.empreinte))) {
    if (await fichierDuDocument(projet, empreinte, ex)) presents.add(empreinte);
  }
  const present = (d: DecisionLimiteProjet) => presents.has(d.limite.document.empreinte);
  const r = limiteDuProjet(decisions, present);
  const p = r.precedente;
  return { ...r, reprenable: p !== null && present(p) && p.actuelle !== null && memeLimiteEmprise(p.actuelle, p.limite) };
}
