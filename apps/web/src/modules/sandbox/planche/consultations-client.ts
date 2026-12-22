/**
 * Client des liens de consultation de la Planche (cas 4 du catalogue, étape 7d : D11-F18-018). Seul appelant de
 * `/sandbox/consultations` (liens du compte : créer, lister, révoquer) et de `/consultation/api` (lecture publique d'une
 * copie figée, sans compte). Le dessin d'origine n'est jamais modifié par un lien.
 */
import type { FormatDerive, Modele, NiveauDerive } from "@parcours/sandbox-planche-model";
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
  /** Fin de la copie hors réseau ; absente : aucune copie permise. */
  readonly copieJusqua?: string | null;
}

export interface ConsultationPublique {
  readonly copieJusqua?: string | null;
  readonly maintenant?: string;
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

async function appeler<T>(adresse: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(adresse, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ErreurConsultation("reseau", 0);
  }
  const corps: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const c = (corps && typeof corps === "object" ? corps : {}) as { error?: unknown; motif?: unknown; objets?: unknown };
    const objets = Array.isArray(c.objets) ? c.objets.flatMap((o: { texte?: unknown }) => (typeof o?.texte === "string" ? [o.texte] : [])) : [];
    throw new ErreurConsultation(c.error === undefined ? `http_${r.status}` : String(c.error), r.status, objets, typeof c.motif === "string" ? c.motif : "");
  }
  return corps as T;
}

export const listerLiens = async (): Promise<readonly LienConsultation[]> => (await appeler<{ liens: LienConsultation[] }>(ADRESSE_CONSULTATIONS)).liens;

export const creerLien = async (d: { dureeHeures?: number | null; nom: string; modele: Modele; echeance: string | null; mesure: boolean }): Promise<LienConsultation> =>
  (await appeler<{ lien: LienConsultation }>(ADRESSE_CONSULTATIONS, { method: "POST", body: JSON.stringify(d) })).lien;

export const revoquerLien = async (jeton: string): Promise<LienConsultation> =>
  (await appeler<{ lien: LienConsultation }>(`${ADRESSE_CONSULTATIONS}/${encodeURIComponent(jeton)}/revoquer`, { method: "POST", body: "{}" })).lien;

export const lireConsultation = (jeton: string): Promise<ConsultationPublique> => appeler<ConsultationPublique>(`${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}`);

/**
 * Droit de sortir la position de cette Planche (elle est à ce compte, avec le droit d'export sur chaque projet où il l'a
 * rattachée), dit par le serveur. Sans réponse claire : non.
 */
export const positionExportable = async (planche: string): Promise<boolean> =>
  appeler<{ accordee?: unknown }>(`${ADRESSE_CONSULTATIONS}/position/${encodeURIComponent(planche)}`).then((r) => r.accordee === true, () => false);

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

/** Adresses des fichiers d'une texture par le lien de consultation. */
export const adressesTexturesConsultation = (jeton: string) => {
  const base = (e: string) => `${ADRESSE_CONSULTATION_PUBLIQUE}/${encodeURIComponent(jeton)}/textures/${e}`;
  return {
    original: (e: string) => `${base(e)}/original`,
    derive: (e: string, n: NiveauDerive, f: FormatDerive) => `${base(e)}/derives/${n}.${f}`,
    repli: null,
  };
};
