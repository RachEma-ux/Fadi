import { createHash } from "node:crypto";
import {
  idClause, type AvisClause, type AvisSigne, type ControleClause, type IntentionComparaison, type PreuveContrainteComparaison,
  type RevisionEtude,
} from "@parcours/domain-model";
import { espacePersonnel, requete, type Executeur } from "./geodata/acces.js";
import { couchesRemplacees, lireClauseVariante, type ClauseLue } from "./geodata/clause-variante.js";

/**
 * STU-297 : clause d'un règlement parmi les contraintes dures. Le serveur établit si la clause touche la variante ; seul
 * l'avis motivé d'une personne dit si elle est respectée. L'avis vaut pour un contenu exact de la clause et une révision de
 * la variante : si l'un change, il reste montré, à revoir, et la contrainte est « non évaluée ».
 */
type Contrainte = IntentionComparaison["contraintes"][number];
export type ContrainteClause = Omit<Contrainte, "controle"> & { controle: ControleClause };
type Preuve = Exclude<PreuveContrainteComparaison, { etat: "mesuree" | "non_evaluee" }>;
type Motif = Extract<PreuveContrainteComparaison, { etat: "non_evaluee" }>["motif"];
type Variante = { id: string; revision: number };

export const estClause = (contrainte: Contrainte): contrainte is ContrainteClause => contrainte.controle.type === "clause";
const memeRevision = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
const sha256 = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");

/** Un avis déjà enregistré garde son auteur et sa date ; un avis nouveau reçoit ceux de l'enregistrement en cours. */
async function signer(ex: Executeur, utilisateur: string, etudeId: string, version: string, avis: AvisClause): Promise<AvisSigne> {
  const { scenario, definition, motif } = avis;
  const declare = { scenario, definition, avis: avis.avis, motif };
  const [garde] = await requete<{ avis: AvisSigne }>(`
    SELECT a AS avis FROM studio05_etudes_versions v, jsonb_path_query(v.configuration, '$.comparaison.preuves[*].contraintes[*].avis') a
     WHERE v.etude_id = $1 AND a @> $2::jsonb ORDER BY v.revision DESC LIMIT 1`, [etudeId, JSON.stringify(declare)], ex);
  if (garde) return garde.avis;
  const [auteur] = await requete<{ nom: string | null; le: Date }>(
    "SELECT nullif(btrim(display_name), '') AS nom, transaction_timestamp() AS le FROM users WHERE id = $1", [utilisateur], ex);
  if (!auteur) throw new Error("Compte introuvable pour un avis Studio 05.");
  return { ...declare, auteur: utilisateur, nom: auteur.nom, le: auteur.le.toISOString(), version };
}

/** Ce qui empêche de conclure avant de lire l'avis, ou `null`. */
function obstacle(lue: ClauseLue, { definition }: ContrainteClause): Motif | null {
  if (lue.remplacee) return "clause_remplacee";
  if (lue.empreinte !== definition.revision) return "revision_incompatible";
  if (!lue.entiere) return "donnee_non_qualifiee";
  if (!lue.enVigueur) return "clause_hors_validite";
  if (lue.contact === "non-mesurable") return "donnee_non_qualifiee";
  return lue.contact === "indistinct" ? "contact_indistinct" : null;
}

export async function prouverClause(
  ex: Executeur, utilisateur: string, espace: string, etudeId: string, perimetre: RevisionEtude, variante: Variante,
  contrainte: ContrainteClause,
): Promise<PreuveContrainteComparaison> {
  const { id: contrainteId, definition, controle } = contrainte;
  const { couche, version, code, date } = controle;
  const declare = controle.avis.find(a => a.scenario.id === variante.id);
  const lue = await lireClauseVariante(ex, espace, { variante, couche, version, code, date });
  const refus = (motif: Motif, avis?: AvisSigne): PreuveContrainteComparaison =>
    ({ contrainteId, definition, etat: "non_evaluee", motif, ...(avis ? { avis } : {}) });
  // Clause illisible ou introuvable : rien n'est dit de l'avis.
  if (typeof lue === "string") return refus(lue);
  const motif = obstacle(lue, contrainte);
  const avis = declare && await signer(ex, utilisateur, etudeId, version, declare);
  if (motif) return refus(motif, avis);

  const constat = { contrainteId, definition, portee: perimetre };
  const preuve = (resultat: RevisionEtude): Preuve["preuve"] => ({
    resultat, sources: [{ id: version, revision: lue.version.empreinte }],
    qualite: { id: `${version}/qualification`, revision: lue.version.qualification },
    droits: [{ id: `${version}/droits`, revision: sha256(lue.droits) }],
  });
  const scenario = { id: variante.id, revision: String(variante.revision) };
  if (lue.contact === "sans-contact") {
    return { ...constat, etat: "sans_objet", preuve: preuve({ id: `sans-contact:${idClause(controle)}`, revision: sha256([definition, scenario]) }) };
  }
  if (!avis) return refus("avis_absent");
  if (!memeRevision(avis.scenario, scenario) || !memeRevision(avis.definition, definition)) return refus("avis_a_revoir", avis);
  return {
    ...constat, avis, etat: avis.avis === "respectee" ? "satisfaite" : "echouee",
    preuve: preuve({ id: `avis:${idClause(controle)}`, revision: sha256(avis) }),
  };
}

/**
 * Contraintes d'une comparaison enregistrée dont le règlement a une version plus récente. Le sceau garde son résultat ;
 * l'écran le dit à revoir et l'export ne le porte pas.
 */
export async function reglementsRemplaces(ex: Executeur, utilisateur: string, { contraintes }: IntentionComparaison): Promise<string[]> {
  const clauses = contraintes.flatMap(contrainte => estClause(contrainte) ? [contrainte] : []);
  if (!clauses.length) return [];
  const remplacees = await couchesRemplacees(ex, (await espacePersonnel(utilisateur, ex)).id, clauses.map(({ controle }) => controle));
  return clauses.filter(({ controle }) => remplacees.has(controle.couche)).map(({ id }) => id);
}
