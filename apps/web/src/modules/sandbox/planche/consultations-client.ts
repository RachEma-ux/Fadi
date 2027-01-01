/**
 * Client des liens de consultation de la Planche (cas 4 du catalogue, étape 7d : D11-F18-018). Seul appelant de
 * `/sandbox/consultations` (liens du compte : créer, lister, révoquer) et de `/consultation/api` (lecture publique d'une
 * copie figée, sans compte). Le dessin d'origine n'est jamais modifié par un lien.
 */
import { signalDuCompte } from "../../../lib/envois-du-compte";
import { corpsJson } from "./corps-compresse";
import { lireTableFuseauSolaire, type FormatDerive, type Modele, type NiveauDerive, type TableFuseauSolaire } from "@parcours/sandbox-planche-model";
import { relireTexture, type TextureLue } from "./textures-client";

export const ADRESSE_CONSULTATIONS = "/sandbox/consultations";
export const ADRESSE_CONSULTATION_PUBLIQUE = "/consultation/api";

export interface LienConsultation {
  readonly jeton: string;
  readonly nom: string;
  readonly creeLe: string;
  readonly echeance: string | null;
  readonly mesure: boolean;
  readonly revoqueLe: string | null;
}

export interface ConsultationPublique {
  readonly nom: string;
  readonly creeLe: string;
  readonly mesure: boolean;
  readonly modele: unknown;
}

/** Erreur d'appel : code du serveur (`invalid_input`, `indisponible`…) ou `http_<statut>`, `reseau`. */
export class ErreurConsultation extends Error {
  /** `objets` : textes du dessin en cause, sans leurs nombres (refus « position »). */
  constructor(readonly code: string, readonly statut: number, readonly objets: readonly string[] = [], readonly motif = "") {
    super(code);
  }
}

/** Lit le corps au fil de sa réception. La taille annoncée est celle du texte, même quand un relais le comprime. */
async function lireEnSuivant(r: Response, suivre: (recu: number, total: number | null) => void): Promise<unknown> {
  if (!r.body) return r.json();
  const annoncee = Number(r.headers.get("X-Taille-Copie")), total = Number.isInteger(annoncee) && annoncee > 0 ? annoncee : null;
  const lecteur = r.body.getReader(), decodeur = new TextDecoder(), morceaux: string[] = [];
  let recu = 0;
  suivre(0, total);
  for (let m = await lecteur.read(); !m.done; m = await lecteur.read()) {
    morceaux.push(decodeur.decode(m.value, { stream: true }));
    recu += m.value.byteLength;
    suivre(recu, total);
  }
  return JSON.parse(morceaux.join("") + decodeur.decode());
}

async function appeler<T>(adresse: string, init?: RequestInit, suivre?: (recu: number, total: number | null) => void): Promise<T> {
  let r: Response;
  try {
    r = await fetch(adresse, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ErreurConsultation("reseau", 0);
  }
  const corps: unknown = await (suivre && r.ok ? lireEnSuivant(r, suivre) : r.json()).catch(() => null);
  if (!r.ok) {
    const c = (corps && typeof corps === "object" ? corps : {}) as { error?: unknown; motif?: unknown; objets?: unknown };
    const objets = Array.isArray(c.objets) ? c.objets.flatMap((o: { texte?: unknown }) => (typeof o?.texte === "string" ? [o.texte] : [])) : [];
    throw new ErreurConsultation(c.error === undefined ? `http_${r.status}` : String(c.error), r.status, objets, typeof c.motif === "string" ? c.motif : "");
  }
  return corps as T;
}

export const listerLiens = async (): Promise<readonly LienConsultation[]> => (await appeler<{ liens: LienConsultation[] }>(ADRESSE_CONSULTATIONS)).liens;

/** `pointsRetenus` : noms des points de visite que l'auteur montrait et que le client ne reçoit pas. */
export const creerLien = async (d: { nom: string; modele: Modele; echeance: string | null; mesure: boolean }): Promise<{ readonly lien: LienConsultation; readonly pointsRetenus?: readonly string[] }> => {
  // Relevé avant la compression : le lien reste celui du compte qui l'a demandé.
  const signal = signalDuCompte();
  return appeler(ADRESSE_CONSULTATIONS, { method: "POST", ...(await corpsJson(JSON.stringify(d))), signal });
};

export const revoquerLien = async (jeton: string): Promise<LienConsultation> =>
  (await appeler<{ lien: LienConsultation }>(`${ADRESSE_CONSULTATIONS}/${encodeURIComponent(jeton)}/revoquer`, { method: "POST", body: "{}" })).lien;

/** `suivre` : octets reçus, et taille de la copie si le serveur l'a dite. */
export const lireConsultation = (jeton: string, suivre?: (recu: number, total: number | null) => void): Promise<ConsultationPublique> =>
  appeler<ConsultationPublique>(`${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}`, undefined, suivre);

/** Adresse publique du lien (page de l'application, servie sans compte). */
export const adresseLien = (jeton: string, origine: string): string => `${origine}/consultation/${jeton}`;

/** Un lien est actif s'il n'est ni révoqué ni échu (échéance passée, jour de l'appareil). */
export const lienActif = (l: LienConsultation, aujourdhui: string): boolean => l.revoqueLe === null && (l.echeance === null || l.echeance >= aujourdhui);

/**
 * (F12, lot 5c) Textures servies par le serveur, lues par le lien (sans compte) : seulement celles qu'emploie une matière
 * du dessin figé. `null` si le lien ou la texture est indisponible (la face garde la couleur de sa matière).
 */
export async function lireTextureConsultation(jeton: string, empreinte: string): Promise<TextureLue | null> {
  try {
    return relireTexture((await appeler<{ texture?: unknown }>(`${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}/textures/${empreinte}`)).texture);
  } catch {
    return null;
  }
}

/** Heures légales du lieu de la copie, pour l'étude d'ombres ; `null` si le serveur ne les donne pas. */
export async function lireFuseauConsultation(jeton: string, zone: string, annee: number): Promise<TableFuseauSolaire | null> {
  try {
    return lireTableFuseauSolaire(await appeler<unknown>(`${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}/fuseau-solaire?annee=${annee}`), zone);
  } catch {
    return null;
  }
}

/** Adresses des fichiers d'une texture par le lien de consultation. */
export const adressesTexturesConsultation = (jeton: string) => {
  const base = (e: string) => `${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}/textures/${e}`;
  return {
    original: (e: string) => `${base(e)}/original`,
    derive: (e: string, n: NiveauDerive, f: FormatDerive) => `${base(e)}/derives/${n}.${f}`,
    repli: null,
  };
};
