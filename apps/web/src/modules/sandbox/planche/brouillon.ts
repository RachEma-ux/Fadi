/**
 * Brouillon de la Planche de Sandbox : le modèle de géométrie libre est conservé dans ce navigateur (IndexedDB via
 * `localStore`, table clé / valeur), sous une clé qui n'appartient qu'à Sandbox — aucune relation avec le brouillon de
 * la Planche de l'étape 10, aucun projet, rien envoyé au serveur. Lecture tolérante : un brouillon illisible est
 * ignoré (jamais une erreur bloquante).
 */
import { lireModelePlanche, type Modele } from "@parcours/sandbox-planche-model";
import { localStore } from "../../../lib/local-store";
import { nomCompare } from "./empreinte-dessin";

export const FORMAT_BROUILLON = "sandbox-planche-brouillon/1";

export const CLE_BROUILLON = "sandbox-planche-brouillon";

export function serialiserBrouillon(modele: Modele, maintenant = new Date()): string {
  return JSON.stringify({ format: FORMAT_BROUILLON, enregistreA: maintenant.toISOString(), modele });
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Modèle d'un brouillon sérialisé, ou `null` s'il est absent, d'un autre format ou mal formé (lecture validée du noyau, lot 7). */
export function lireBrouillon(texte: string | null): Modele | null {
  if (!texte) return null;
  try {
    const brut: unknown = JSON.parse(texte);
    if (!estObjet(brut) || brut["format"] !== FORMAT_BROUILLON) return null;
    return lireModelePlanche(brut["modele"]);
  } catch {
    return null;
  }
}

/** Stockage local disponible dans ce navigateur (sinon le brouillon ne vit que dans la page). */
export const stockageDisponible = (): boolean => typeof indexedDB !== "undefined";

/** Clé du document d'une Planche : la Planche historique garde `CLE_BROUILLON`, les autres `CLE_BROUILLON/<id>`. */
export const cleDe = (id: string | null): string => (id === null || id === "brouillon" ? CLE_BROUILLON : `${CLE_BROUILLON}/${id}`);

/** `id` absent = brouillon d'origine (comportement antérieur). */
export async function chargerBrouillon(id: string | null = null): Promise<Modele | null> {
  const texte = await localStore.getValueChecked(cleDe(id));
  const modele = lireBrouillon(texte);
  if (texte !== null && modele === null) throw new Error("Brouillon local illisible : conservation non confirmée.");
  return modele;
}

export async function enregistrerBrouillon(modele: Modele, id: string | null = null): Promise<void> {
  await localStore.setValueChecked(cleDe(id), serialiserBrouillon(modele));
}

/**
 * Lot 7 (écart 7) : ce que ce navigateur sait du serveur, par Planche — la version sur laquelle le dessin local a été
 * fait (`versions`, 0 ou absente = jamais envoyée) et l'instant du dernier envoi accepté (`envois`), pour reprendre
 * à l'ouverture les Planches modifiées ici depuis. Lecture tolérante : une valeur illisible est ignorée.
 */
export const CLE_SERVEUR = "sandbox-planche-brouillon:serveur";
export interface SuiviServeur {
  readonly versions: Readonly<Record<string, number>>;
  readonly envois: Readonly<Record<string, string>>;
  /** (F19, lot 1) Empreinte du dernier nom et dessin acceptés par le serveur, par Planche. */
  readonly empreintes?: Readonly<Record<string, string>>;
  /**
   * Réponse du serveur au dernier envoi accepté, par Planche : version, date du serveur et incarnation. Relue à la
   * réouverture d'une Planche que le serveur a déjà, qui ne repart pas : l'état annoncé est celui que le serveur a donné.
   */
  readonly acceptes?: Readonly<Record<string, AccepteServeur>>;
}
export interface AccepteServeur {
  readonly version: number;
  readonly modifieLe: string;
  readonly incarnation?: string;
}

/**
 * Suivi après l'annonce d'un dessin enregistré sur le serveur. Une réponse nouvelle (autre version, date ou incarnation)
 * est gardée avec l'instant de l'envoi ; la même réponse annoncée de nouveau (réouverture sans envoi) ne change rien :
 * ni la date d'envoi, ni la réponse gardée.
 */
export function suiviApresEnregistre(s: SuiviServeur, id: string, e: AccepteServeur, maintenant: string): SuiviServeur {
  const avant = s.acceptes?.[id];
  if (avant && avant.version === e.version && avant.modifieLe === e.modifieLe && avant.incarnation === e.incarnation) return s;
  const accepte: AccepteServeur = { version: e.version, modifieLe: e.modifieLe, ...(e.incarnation ? { incarnation: e.incarnation } : {}) };
  return { ...s, envois: { ...s.envois, [id]: maintenant }, acceptes: { ...(s.acceptes ?? {}), [id]: accepte } };
}

/**
 * Le serveur a-t-il déjà ce dessin ? Oui seulement si son empreinte est celle du dernier envoi accepté, si la réponse
 * de ce dernier envoi est gardée pour la version connue ici, et si la liste légère du serveur la confirme : elle est
 * alors rendue telle quelle (date et incarnation du serveur). Sinon `null` : le dessin part, comme avant.
 */
export function dejaSurServeurSelonSuivi(
  s: SuiviServeur,
  id: string,
  empreinte: string,
  serveur: { readonly nom: string; readonly liste: readonly { readonly id: string; readonly nom: string; readonly version: number; readonly modifieLe: string; readonly incarnation?: string }[] | null },
): AccepteServeur | null {
  const version = s.versions[id] ?? 0;
  const accepte = s.acceptes?.[id];
  if (!(version > 0 && s.empreintes?.[id] === empreinte && accepte !== undefined && accepte.version === version)) return null;
  // La liste légère du serveur (sans dessin) doit montrer la même Planche, au même nom, à la même version, date et
  // incarnation. Plus récente ailleurs, retirée, ou liste muette : `null`, l'envoi part et le serveur tranche (conflit).
  const fiche = serveur.liste?.find((p) => p.id === id);
  if (!fiche || nomCompare(fiche.nom) !== nomCompare(serveur.nom) || fiche.version !== accepte.version || fiche.modifieLe !== accepte.modifieLe || (fiche.incarnation ?? null) !== (accepte.incarnation ?? null)) return null;
  return accepte;
}
/**
 * (X-433) Planche changée ailleurs, inchangée ici : le dessin et le nom d'ici sont exactement ceux du dernier envoi accepté,
 * et le compte a une version plus récente de la même Planche (même incarnation). Le moindre écart rend `false`.
 */
export function changeeAilleursSeulement(s: SuiviServeur, id: string, empreinte: string, serveur: { readonly version: number; readonly incarnation?: string }): boolean {
  const version = s.versions[id] ?? 0;
  const accepte = s.acceptes?.[id];
  return version > 0 && accepte?.version === version && s.empreintes?.[id] === empreinte && serveur.version > version && (serveur.incarnation ?? null) === (accepte.incarnation ?? null);
}
export function lireSuiviServeur(texte: string | null): SuiviServeur {
  const versions: Record<string, number> = {};
  const envois: Record<string, string> = {};
  const empreintes: Record<string, string> = {};
  const acceptes: Record<string, AccepteServeur> = {};
  try {
    const brut: unknown = texte === null ? null : JSON.parse(texte);
    const o = typeof brut === "object" && brut !== null ? (brut as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(typeof o["versions"] === "object" && o["versions"] !== null ? (o["versions"] as Record<string, unknown>) : {})) if (typeof v === "number" && Number.isInteger(v) && v >= 1) versions[k] = v;
    for (const [k, v] of Object.entries(typeof o["envois"] === "object" && o["envois"] !== null ? (o["envois"] as Record<string, unknown>) : {})) if (typeof v === "string") envois[k] = v;
    for (const [k, v] of Object.entries(typeof o["empreintes"] === "object" && o["empreintes"] !== null ? (o["empreintes"] as Record<string, unknown>) : {})) if (typeof v === "string" && /^[0-9a-f]{64}$/.test(v)) empreintes[k] = v;
    for (const [k, v] of Object.entries(typeof o["acceptes"] === "object" && o["acceptes"] !== null ? (o["acceptes"] as Record<string, unknown>) : {})) {
      const a = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
      if (typeof a["version"] === "number" && Number.isInteger(a["version"]) && a["version"] >= 1 && typeof a["modifieLe"] === "string")
        acceptes[k] = { version: a["version"], modifieLe: a["modifieLe"], ...(typeof a["incarnation"] === "string" && a["incarnation"] ? { incarnation: a["incarnation"] } : {}) };
    }
  } catch {
    // Illisible : comme jamais envoyé (le serveur refusera d'écraser, c'est un conflit, rien n'est perdu).
  }
  return { versions, envois, empreintes, acceptes };
}
export async function chargerSuiviServeur(): Promise<SuiviServeur> {
  return lireSuiviServeur(await localStore.getValueChecked(CLE_SERVEUR));
}
export async function enregistrerSuiviServeur(s: SuiviServeur): Promise<void> {
  await localStore.setValueChecked(CLE_SERVEUR, JSON.stringify(s));
}

type CarteSuivi = Readonly<Record<string, unknown>>;
const CARTES_SUIVI = ["versions", "envois", "empreintes", "acceptes"] as const;

/** Suivi enregistré après un changement de cet onglet : ses Planches changées ici, celles des autres onglets telles quelles. */
function joindreSuivi(enregistre: SuiviServeur, ici: SuiviServeur, changees: ReadonlySet<string>): SuiviServeur {
  const joint = CARTES_SUIVI.map((c) => {
    const garde = ([id]: [string, unknown], deIci: boolean) => changees.has(`${c}/${id}`) === deIci;
    return [c, Object.fromEntries([
      ...Object.entries((enregistre[c] ?? {}) as CarteSuivi).filter((x) => garde(x, false)),
      ...Object.entries((ici[c] ?? {}) as CarteSuivi).filter((x) => garde(x, true)),
    ])];
  });
  return Object.fromEntries(joint) as unknown as SuiviServeur;
}

/** Relire puis écrire le suivi sans qu'un autre onglet s'intercale (navigateurs sans verrous : comme un seul onglet). */
const seulOnglet = <T>(faire: () => Promise<T>): Promise<T> => {
  const verrous = globalThis.navigator?.locks;
  return verrous ? verrous.request(CLE_SERVEUR, faire) as Promise<T> : faire();
};

/**
 * Suivi du serveur tenu en mémoire par la Planche : lu une seule fois, puis changé et écrit dans l'ordre. Chaque
 * changement part du suivi tel qu'il est au moment de le changer, jamais d'une copie lue avant une attente : deux
 * changements demandés dans le même instant (empreinte acceptée, puis version) se suivent, aucun n'efface l'autre.
 * À l'écriture, seul ce que cet onglet vient de changer est remplacé : ce qu'un autre onglet a noté reste.
 */
export function creerSuiviServeur(charger: () => Promise<SuiviServeur> = chargerSuiviServeur, enregistrer: (s: SuiviServeur) => Promise<void> = enregistrerSuiviServeur) {
  let suivi: SuiviServeur = { versions: {}, envois: {} };
  /** Ce que cet onglet a changé et n'a pas encore écrit ; écrit, il ne le réécrit plus par-dessus un autre onglet. */
  let changees = new Set<string>();
  let lecture: Promise<void> | null = null;
  let ecriture: Promise<void> = Promise.resolve();
  const lu = () => (lecture ??= charger().then((s) => void (suivi = s), () => undefined));
  const noterChangees = (avant: SuiviServeur, apres: SuiviServeur) => {
    for (const c of CARTES_SUIVI) {
      const a = (avant[c] ?? {}) as CarteSuivi;
      const b = (apres[c] ?? {}) as CarteSuivi;
      for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[id] !== b[id]) changees.add(`${c}/${id}`);
    }
  };
  const ranger = async () => {
    const siennes = changees;
    if (siennes.size === 0) return;
    changees = new Set();
    const ici = suivi;
    // Stockage refusé : ces changements repartiront avec la prochaine écriture.
    await seulOnglet(async () => enregistrer(joindreSuivi(await charger(), ici, siennes))).catch(() => { changees = new Set([...siennes, ...changees]); });
  };
  return {
    async lire(): Promise<SuiviServeur> {
      await lu();
      return suivi;
    },
    async ecrire(change: (s: SuiviServeur) => SuiviServeur): Promise<void> {
      await lu();
      const avant = suivi;
      suivi = change(avant);
      noterChangees(avant, suivi);
      ecriture = ecriture.then(ranger);
      await ecriture;
    },
  };
}

/**
 * Empreintes des dessins écrits par CET ONGLET et pas encore acceptés par le serveur, par Planche. Dans la mémoire de
 * l'onglet (`sessionStorage`) : elles survivent à un rechargement, et un autre onglet du même navigateur ne les voit pas
 * (son dessin doit rester un conflit). Absentes ou illisibles : le dialogue de conflit s'ouvre, comme avant.
 */
const cleEcrits = (id: string): string => `sandbox-planche-ecrits/${id}`;
export function lireEcritsOnglet(id: string): readonly string[] {
  try {
    const brut: unknown = JSON.parse(sessionStorage.getItem(cleEcrits(id)) ?? "[]");
    return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x)) : [];
  } catch {
    return [];
  }
}
export function ecrireEcritsOnglet(id: string, empreintes: readonly string[]): void {
  try {
    if (empreintes.length) sessionStorage.setItem(cleEcrits(id), JSON.stringify(empreintes));
    else sessionStorage.removeItem(cleEcrits(id));
  } catch {
    // Mémoire de l'onglet refusée ou pleine : rien n'est perdu, un envoi sans réponse ouvrira le dialogue.
  }
}
