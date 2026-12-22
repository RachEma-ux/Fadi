/**
 * Client des présentations 3D publiées (cas 4, lot C2, volet P, étape 5, point 61). Seul appelant de
 * `/sandbox/presentations` (publications du compte : publier, lister, révoquer) et de `/presentation/api` (lecture
 * réservée au propriétaire et aux membres de ses organisations, jamais sans compte).
 */
import type { PublicationPresentation } from "@parcours/sandbox-planche-model";

export const ADRESSE_PRESENTATIONS = "/sandbox/presentations";
export const ADRESSE_LECTURE_PRESENTATION = "/presentation/api";
/** Lecteur hors ligne construit à part (`scripts/construire-lecteur-hors-ligne.mjs`), servi avec l'application. */
export const ADRESSE_LECTEUR_HORS_LIGNE = "/hors-ligne/lecteur-hors-ligne";

export interface PresentationPubliee {
  readonly jeton: string;
  readonly nom: string;
  readonly creeLe: string;
  readonly echeance: string | null;
  readonly revoqueLe: string | null;
  readonly taille: number;
}

export interface LecturePresentation {
  readonly nom: string;
  readonly creeLe: string;
  readonly publication: PublicationPresentation;
}

/** Erreur d'appel : code du serveur (`connexion`, `indisponible`, `limite`, `trop_grand`…) ou `http_<statut>`, `reseau`. */
export class ErreurPresentation extends Error {
  constructor(readonly code: string, readonly statut: number) {
    super(code);
  }
}

async function appeler<T>(adresse: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(adresse, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ErreurPresentation("reseau", 0);
  }
  const corps: unknown = await r.json().catch(() => null);
  if (!r.ok) throw new ErreurPresentation(corps && typeof corps === "object" && "error" in corps ? String((corps as { error: unknown }).error) : `http_${r.status}`, r.status);
  return corps as T;
}

/** Script et feuille du lecteur hors ligne, à embarquer dans le fichier .html. */
export async function lireLecteurHorsLigne(): Promise<{ script: string; feuille: string }> {
  const [script, feuille] = await Promise.all(
    [".js", ".css"].map(async (extension) => {
      let r: Response;
      try {
        r = await fetch(`${ADRESSE_LECTEUR_HORS_LIGNE}${extension}`, { credentials: "same-origin" });
      } catch {
        throw new ErreurPresentation("reseau", 0);
      }
      if (!r.ok) throw new ErreurPresentation(`http_${r.status}`, r.status);
      return r.text();
    }),
  );
  return { script: script!, feuille: feuille! };
}

export const listerPresentations = (): Promise<{ presentations: readonly PresentationPubliee[]; organisations: number }> => appeler(ADRESSE_PRESENTATIONS);

/**
 * `plancheId` : la Planche d'où part la publication (P.118 bis) ; sa suppression révoque le lien. `plancheVersion` : la
 * version que ce navigateur sait sur le serveur (0 : jamais envoyée) ; si elle y est censée être et n'y est plus, le
 * serveur refuse (409 planche_absente) au lieu de créer un lien qu'aucune suppression ne révoquerait ; de même pour une
 * Planche retirée entre-temps, à toute version. Sans `plancheId`, le serveur refuse (400, arbitrage du coordinateur).
 */
export const publierPresentation = async (publication: PublicationPresentation, echeance: string | null, plancheId: string, plancheVersion = 0): Promise<PresentationPubliee> =>
  (await appeler<{ presentation: PresentationPubliee }>(ADRESSE_PRESENTATIONS, { method: "POST", body: JSON.stringify({ publication, echeance, plancheId, plancheVersion }) })).presentation;

/** (P.118 bis) Révoque les liens d'une Planche qui n'est pas sur le serveur (supprimée de ce navigateur) ; rend leur nombre. */
export const revoquerPresentationsPlanche = async (plancheId: string): Promise<number> =>
  (await appeler<{ revoquees: number }>(`${ADRESSE_PRESENTATIONS}/planches/${encodeURIComponent(plancheId)}/revoquer`, { method: "POST", body: "{}" })).revoquees;

export const revoquerPresentation = async (jeton: string): Promise<PresentationPubliee> =>
  (await appeler<{ presentation: PresentationPubliee }>(`${ADRESSE_PRESENTATIONS}/${encodeURIComponent(jeton)}/revoquer`, { method: "POST", body: "{}" })).presentation;

export const lirePresentation = (jeton: string): Promise<LecturePresentation> => appeler<LecturePresentation>(`${ADRESSE_LECTURE_PRESENTATION}/${encodeURIComponent(jeton)}`);

/** Adresse du lien (page de l'application ; s'ouvre après connexion, pour les organisations du propriétaire). */
export const adressePresentation = (jeton: string, origine: string): string => `${origine}/presentation/${jeton}`;

/** Active : ni révoquée ni échue (échéance passée, jour de l'appareil). */
export const presentationActive = (p: PresentationPubliee, aujourdhui: string): boolean => p.revoqueLe === null && (p.echeance === null || p.echeance >= aujourdhui);

/** Octets → base64 (par tranches, sans dépasser la pile). */
export function versBase64(o: Uint8Array): string {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}

/** base64 → octets. */
export function depuisBase64(b: string): Uint8Array {
  const s = atob(b);
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
