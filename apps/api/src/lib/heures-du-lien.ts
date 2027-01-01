/**
 * Heures légales du lieu d'un lien de consultation (EXT-287), pour la rubrique « Étude d'ombres » : mêmes conditions que la
 * copie servie. Le lien et les droits de l'auteur sont relus à chaque appel. Le dessin rangé ne change pas : ce qu'il dit
 * est lu une fois puis gardé, et son contrôle n'est refait que si les lieux retenus pour l'auteur ont changé.
 */
import { anneesProposees, type InstantOmbres, lireDossierConsultation, type Modele, ombresDuLien } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { type AutoriteFuseau, tableFuseauSolaire } from "./fuseau-solaire.js";
import { droitsOuverts, refusDuDessin } from "./position-accordee.js";
import { lieuxRetenus, pointsDuDessin } from "./position-projet.js";

interface EtudeDuLien {
  readonly fuseau: string;
  readonly heures: readonly InstantOmbres[];
  readonly droit: Parameters<typeof droitsOuverts>[1];
  /** Lieux retenus pour l'auteur lors du dernier contrôle accepté du dessin. */
  lieux?: string;
}
/** Par lien : ce que son dessin dit de l'étude ; `null` : rien à servir. */
const etudes = new Map<string, EtudeDuLien | null>();
const ETUDES_MAX = 1_000;

function etudeDe(modele: Modele): EtudeDuLien | null {
  const d = lireDossierConsultation(modele), ombres = ombresDuLien(modele), fuseau = ombres?.etat === "pret" ? ombres.emplacement.fuseau : undefined;
  return ombres?.etat === "pret" && fuseau && d?.position === true && d.planche
    ? { fuseau, heures: ombres.heures, droit: { planche: d.planche, projets: d.projets ?? [], points: pointsDuDessin(modele) } } : null;
}

export async function heuresDuLien(jeton: string, annee: number): Promise<AutoriteFuseau | null> {
  const r = await pool.query<{ proprietaire_id: string }>(
    `SELECT proprietaire_id FROM sandbox_consultations
      WHERE jeton = $1
        AND revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)`, [jeton]);
  const auteur = r.rows[0]?.proprietaire_id;
  if (!auteur) {
    etudes.delete(jeton);
    return null;
  }
  let lue: { readonly nom: string; readonly modele: Modele } | undefined;
  const lireDessin = async () => (lue ??= (await pool.query<{ nom: string; modele: Modele }>("SELECT nom, modele FROM sandbox_consultations WHERE jeton = $1", [jeton])).rows[0]);
  let etude = etudes.get(jeton);
  if (etude === undefined) {
    const l = await lireDessin();
    if (!l) return null;
    etude = etudeDe(l.modele);
    if (etudes.size >= ETUDES_MAX) etudes.delete(etudes.keys().next().value!);
    etudes.set(jeton, etude);
  }
  if (!etude) return null;
  const { min, max } = anneesProposees(etude.heures, new Date().getFullYear());
  if (annee < min || annee > max || !await droitsOuverts(auteur, etude.droit)) return null;
  const lieux = JSON.stringify(await lieuxRetenus(auteur));
  if (etude.lieux !== lieux) {
    const l = await lireDessin();
    if (!l || await refusDuDessin(auteur, l.nom, l.modele) !== null) return null;
    etude.lieux = lieux;
  }
  return tableFuseauSolaire(etude.fuseau, annee);
}
