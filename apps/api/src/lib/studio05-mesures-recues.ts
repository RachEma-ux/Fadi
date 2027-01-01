/**
 * QA-29 : mesures d'une étude de site reçues par une étude économique, relues à chaque lecture et à chaque écriture.
 *
 * Rien n'est gardé de l'envoi que ses références (migration 0142). La publication figée, son empreinte, et les droits
 * d'export courants de ses sources (`droitsCourantsPublication05`) sont relus ici ; si l'un manque, la publication est
 * « source retirée » : elle ne donne plus de valeur. Une couche personnelle dont l'export est autorisé et le partage
 * refusé passe : l'auteur envoie ses propres mesures, jamais la couche. Export refusé ou droit illisible : refus.
 */
import {
  canonique, liensMesureIncoherents, quantiteRecue, refusPourPoste, resultatPublie,
  type EtudeEconomique, type LienMesure, type PosteEconomique, type PublicationRecue, type PublicationSite, type ResultatPublie,
} from "@parcours/domain-model";
import { droitsCourantsPublication05, empreinteSha256, lirePublication05, type GestePublication } from "../routes/analyse-sites-publications.js";
import { LIMITES_RATIO } from "../routes/analyse-sites-resultats.js";
import { requete, type Executeur } from "./geodata/acces.js";

/** Contenu exact de l'envoi d'une publication (liste blanche `CHAMPS_ENVOYES`). */
export const contenuEnvoye = (id: string, p: PublicationSite): ResultatPublie => resultatPublie(id, p, LIMITES_RATIO, empreinteSha256);

/** Pourquoi une publication ne se relit pas : étude de site archivée, ou tout autre motif (retirée, altérée, non permise). */
export type RefusPublication = "archivee" | "refusee";

/** Publication relue pour son auteur, sous les droits courants du geste ; sinon son motif. */
async function publicationPermise(ex: Executeur, utilisateur: string, publication: string, geste: GestePublication): Promise<PublicationSite | RefusPublication> {
  if (!/^[1-9]\d{0,17}$/.test(publication)) return "refusee";
  const lu = await lirePublication05(publication, ex);
  if (!lu || lu.ligne.auteur_id !== utilisateur) return "refusee";
  const [etude] = await requete<{ archivee: boolean }>("SELECT archivee FROM studio05_etudes WHERE id = $1", [lu.ligne.etude_id], ex);
  if (etude?.archivee) return "archivee";
  return etude && await droitsCourantsPublication05(ex, utilisateur, lu.publication, geste) === null ? lu.publication : "refusee";
}

export interface EnvoiRecu extends PublicationRecue {
  readonly envoi: string;
  readonly envoyeLe: string;
  readonly publieLe: string;
}

/** Publications envoyées à l'étude économique, la plus récente d'abord. */
export async function mesuresRecues(ex: Executeur, utilisateur: string, etude06: string): Promise<EnvoiRecu[]> {
  const lignes = await requete<{ id: string; publication_id: string; etude_id: string; envoye_le: string; publie_le: string; empreinte: string }>(`
    SELECT n.id, n.publication_id, p.etude_id, n.envoye_le, p.publie_le, n.empreinte
      FROM studio05_envois n JOIN studio05_publications p ON p.id = n.publication_id
     WHERE n.etude06_id = $1 ORDER BY n.publication_id DESC`, [etude06], ex);
  const recues: EnvoiRecu[] = [];
  for (const l of lignes) {
    const id = String(l.publication_id);
    const p = await publicationPermise(ex, utilisateur, id, "relire");
    recues.push({
      envoi: String(l.id), envoyeLe: l.envoye_le, publieLe: l.publie_le,
      publication: { etude: String(l.etude_id), id }, resultat: typeof p === "string" ? null : contenuEnvoye(id, p), archivee: p === "archivee",
    });
  }
  return recues;
}

interface Reprise { readonly poste: PosteEconomique; readonly cle: string }
/** Reprises d'un document : la clé porte le scénario et le poste, une reprise ne vaut que pour le poste qui l'a reçue. */
const reprisesDe = (e: EtudeEconomique): Reprise[] => e.scenarios.flatMap((s) => s.postes.filter((p) => p.mesure).map((p) => ({
  poste: p, cle: canonique({ scenario: s.id, poste: p.id, mesure: p.mesure, quantite: p.valorisation.mode === "unitaire" ? p.valorisation.quantite : null }) })));

export const MESSAGES_MESURE = {
  measure_link_invalid: "Un poste cite une mesure de Studio 05 sans en porter la quantité.",
  measure_not_received: "Une mesure citée n’a pas été reçue par cette étude, ou sa source est retirée. Revenez à la valeur précédente du poste, ou remplacez sa quantité, puis enregistrez.",
  measure_value_mismatch: "La quantité d’un poste n’est pas celle de la mesure publiée.",
  measure_unit_mismatch: "L’unité de la mesure n’est pas celle du poste : rien n’est converti.",
} as const;
export type RefusMesureRecue = keyof typeof MESSAGES_MESURE;

/** Forme des liens, sans base : un forfait ou une quantité saisie ne cite pas de mesure. */
export const refusFormeMesure = (e: EtudeEconomique): RefusMesureRecue | null =>
  liensMesureIncoherents(e.scenarios).length > 0 ? "measure_link_invalid" : null;

/**
 * Vérifie les reprises nouvelles d'un document. Une reprise déjà enregistrée dans `connus` (même poste, même lien,
 * même quantité) a été vérifiée alors : elle reste, même si sa source est retirée depuis. Toute autre est relue dans la
 * publication. L'unité du poste se contrôle toujours : le prix d'un poste peut changer après la reprise.
 */
export async function refusMesures(ex: Executeur, utilisateur: string, etude06: string | null, etude: EtudeEconomique, connus: readonly unknown[]):
  Promise<RefusMesureRecue | null> {
  const reprises = reprisesDe(etude);
  if (reprises.length === 0) return null;
  const vues = new Set(connus.flatMap((d) => reprisesDe(d as EtudeEconomique).map((r) => r.cle)));
  if (reprises.some(({ poste: p }) => p.valorisation.mode === "unitaire" && "unite" in p.valorisation.quantite
    && refusPourPoste(p, p.valorisation.quantite.unite) !== null)) return "measure_unit_mismatch";
  const nouvelles = reprises.filter((r) => !vues.has(r.cle)).map((r) => r.poste);
  if (nouvelles.length === 0) return null;
  if (etude06 === null) return "measure_not_received";
  const recues = new Map((await mesuresRecues(ex, utilisateur, etude06)).map((r) => [r.publication.id, r.resultat]));
  for (const p of nouvelles) {
    const lien = p.mesure!;
    const resultat = recues.get(lien.publication.id);
    const lue = resultat ? quantiteRecue(resultat, lien.mesure.cle, lien.grandeur) : null;
    if (!lue || canonique(lue.lien) !== canonique(lien)) return "measure_not_received";
    if (p.valorisation.mode !== "unitaire" || canonique(lue.quantite) !== canonique(p.valorisation.quantite)) return "measure_value_mismatch";
    if (refusPourPoste(p, lue.quantite.unite)) return "measure_unit_mismatch";
  }
  return null;
}

/**
 * Ce qui interdit de transmettre les mesures citées par des scénarios, relu pour ce compte ; `null` si toutes sont encore
 * permises à la consultation et à l'export. L'étude archivée est dite d'abord : aucun droit rétabli ne la rendrait transmissible.
 */
export async function refusTransmissionMesures(ex: Executeur, utilisateur: string, etude: EtudeEconomique, scenarios: readonly string[]): Promise<RefusPublication | null> {
  const liens = etude.scenarios.filter((s) => scenarios.includes(s.id)).flatMap((s) => s.postes.flatMap((p): LienMesure[] => (p.mesure ? [p.mesure] : [])));
  let refus: RefusPublication | null = null;
  for (const id of new Set(liens.map((l) => l.publication.id))) {
    const p = await publicationPermise(ex, utilisateur, id, "transmettre");
    if (p === "archivee") return p;
    if (p === "refusee") refus = p;
  }
  return refus;
}
