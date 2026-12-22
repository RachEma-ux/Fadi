/**
 * Fonds de carte fournis par la plateforme (T11-4), rendus par `GET /geodata/api/espace` sous l'identifiant
 * `serveur:<fournisseur>:<style>` :
 *
 * - `relais` (conditions qui l'autorisent, jamais MapTiler) : adresse de tuiles de Fadi (`/geodata/api/fonds-relais/…`),
 *   aucune clé au navigateur. Absent tant qu'un site privé est actif (sortie gardée `fond-relais`).
 * - `cle-derivee` : modèle du fournisseur avec la clé restreinte posée par l'admin (jamais une clé principale).
 *
 * Un fournisseur inactif, ou dont la clé requise est absente ou illisible, ne donne aucun fond (jamais un fond présenté
 * comme fonctionnel à tort). Export : seulement si ses conditions déclarées l'autorisent.
 */
import { PREFIXE_FOND_SERVEUR } from "@parcours/geodata-model";
import { lireFournisseurCarte, lireFournisseursCarte, ouvrirJetonNavigateur, type Ex } from "./depot.js";
import { cleRequise, modeleAutorise, natureDuMode, type LigneFournisseur, type MetaSecret, type StyleCarte } from "./modele.js";

export interface FondServeur {
  readonly id: string;
  readonly libelle: string;
  readonly type: "raster";
  readonly tuiles: string[];
  readonly attribution: string;
  readonly export: boolean;
  readonly zoomMax: number | null;
}

const RELAIS = "/geodata/api/fonds-relais";
const libelle = (l: LigneFournisseur, s: StyleCarte) => (l.styles.length > 1 ? `${l.nom} — ${s.libelle}` : l.nom);
export const idFondServeur = (fournisseur: string, style: string) => `${PREFIXE_FOND_SERVEUR}${fournisseur}:${style}`;
const relaye = (l: LigneFournisseur) => l.mode === "relais" && l.conditions.relaisAutorise && l.type !== "maptiler";

/** Le secret qu'exige le mode est posé (et, pour un jeton navigateur, son origine confirmée à la pose). */
const secretUtilisable = (l: LigneFournisseur, secrets: readonly MetaSecret[]) => {
  const nature = natureDuMode(l.mode);
  return secrets.some((s) => s.nature === nature && (nature !== "jeton-navigateur" || s.origineConfirmee));
};

export async function fondsServeur(ex: Ex, opts: { relaisPermis: boolean; jetonPermis?: boolean }): Promise<FondServeur[]> {
  return (await fondsServeurEtRemises(ex, { relaisPermis: opts.relaisPermis, jetonPermis: opts.jetonPermis ?? true })).fonds;
}

/**
 * Fonds `serveur:*` et fournisseurs dont le **jeton navigateur** a été placé dans une adresse de tuiles (`remises`,
 * journalisées par l'appelant, sans la valeur ; revue de A, P1). Le mode `cle-derivee` n'utilise que le jeton
 * navigateur, jamais la clé serveur du relais.
 */
/**
 * `jetonPermis` (revue de A, P1) : un fond qui place un jeton navigateur dans son adresse n'est rendu qu'à un compte
 * GeoData déjà actif qui a déclaré l'usage `fond` (mêmes conditions que `/cle-maptiler`) ; sinon il est omis.
 */
export async function fondsServeurEtRemises(ex: Ex, opts: { relaisPermis: boolean; jetonPermis: boolean }): Promise<{ fonds: FondServeur[]; remises: string[] }> {
  const fonds: FondServeur[] = [];
  const remises: string[] = [];
  for (const { ligne: l, secrets } of await lireFournisseursCarte(ex)) {
    if (!l.actif) continue;
    // Contre-revue de A (P2) : seuls les styles dont le modèle est encore admis sont servis ; aucun, aucun fond.
    const styles = l.styles.filter((s) => modeleAutorise(l.id, s.modele));
    if (!styles.length) continue;
    const requise = cleRequise(styles);
    if (requise && !secretUtilisable(l, secrets)) continue;
    if (relaye(l)) {
      if (!opts.relaisPermis) continue;
      for (const s of styles) {
        fonds.push({ id: idFondServeur(l.id, s.id), libelle: libelle(l, s), type: "raster", tuiles: [`${RELAIS}/${l.id}/${s.id}/{z}/{x}/{y}`], attribution: l.attribution, export: l.conditions.exportAutorise, zoomMax: l.zoomMax });
      }
      continue;
    }
    if (l.mode !== "cle-derivee") continue;
    let cle = "";
    if (requise) {
      if (!opts.jetonPermis) continue;
      try { cle = (await ouvrirJetonNavigateur(ex, l.id)) ?? ""; } catch { cle = ""; }
      if (!cle) continue;
      remises.push(l.id);
    }
    for (const s of styles) {
      fonds.push({ id: idFondServeur(l.id, s.id), libelle: libelle(l, s), type: "raster", tuiles: [s.modele.replaceAll("{cle}", encodeURIComponent(cle))], attribution: l.attribution, export: l.conditions.exportAutorise, zoomMax: l.zoomMax });
    }
  }
  return { fonds, remises };
}

/** Fond `serveur:*` d'une composition, pour l'export : libellé, attribution et droit d'export, sans ouvrir de clé. */
export async function fondServeurPourExport(ex: Ex, id: string): Promise<{ libelle: string; attribution: string; export: boolean } | null> {
  if (!id.startsWith(PREFIXE_FOND_SERVEUR)) return null;
  const [fournisseur, style] = id.slice(PREFIXE_FOND_SERVEUR.length).split(":");
  if (!fournisseur || !style) return null;
  const f = await lireFournisseurCarte(ex, fournisseur);
  const s = f?.ligne.styles.find((x) => x.id === style);
  if (!f || !f.ligne.actif || !s) return null;
  return { libelle: libelle(f.ligne, s), attribution: f.ligne.attribution, export: f.ligne.conditions.exportAutorise };
}

/** Fournisseur dont la plateforme fournit des fonds, résumé pour Paramètres (T11, plan §9) : ni adresse ni clé. */
export interface FournisseurFourni {
  readonly id: string;
  readonly nom: string;
  readonly styles: string[];
  readonly mode: "relais" | "cle-derivee";
  readonly attribution: string;
}

/**
 * Les mêmes fournisseurs que ceux qui donnent un fond `serveur:*` à `fondsServeur` (mêmes règles : actif, clé requise
 * présente et lisible, relais permis), résumés sans adresse de tuiles ni clé, et sans créer d'espace GeoData.
 */
export async function fournisseursFournis(ex: Ex, opts: { relaisPermis: boolean }): Promise<FournisseurFourni[]> {
  const fonds = new Set((await fondsServeur(ex, opts)).map((f) => f.id));
  const resultat: FournisseurFourni[] = [];
  for (const { ligne: l } of await lireFournisseursCarte(ex)) {
    const styles = l.styles.filter((s) => fonds.has(idFondServeur(l.id, s.id)));
    if (styles.length === 0) continue;
    resultat.push({ id: l.id, nom: l.nom, styles: styles.map((s) => s.libelle), mode: relaye(l) ? "relais" : "cle-derivee", attribution: l.attribution });
  }
  return resultat;
}
