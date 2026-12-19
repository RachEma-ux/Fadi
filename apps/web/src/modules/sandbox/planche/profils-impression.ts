import { appelerProfilsImpression } from "../preferences/client";

export interface ProfilImpression {
  readonly nom: string;
  readonly plateauMm: readonly [number, number, number];
  readonly echelle: number;
  readonly seuilMm: number;
}

export const MAX_PROFILS_IMPRESSION = 20;
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const valide = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0.000001 && x <= 1_000_000;
export const cleProfilImpression = (nom: string): string => nom.trim().toLocaleLowerCase("fr").normalize("NFC");

function lireReponse(r: unknown, compte: string): readonly ProfilImpression[] {
  if (!objet(r) || r["compte"] !== compte || !Array.isArray(r["profils"]) || r["profils"].length > MAX_PROFILS_IMPRESSION) {
    throw new Error("Réponse des profils d'impression invalide");
  }
  const uniques = new Set<string>();
  return r["profils"].map((p: unknown) => {
    if (!objet(p)) throw new Error("Profil d'impression invalide");
    const nom = p["nom"], a = p["plateauMm"], echelle = p["echelle"], seuilMm = p["seuilMm"];
    if (typeof nom !== "string" || nom.trim() !== nom || !nom || nom.length > 60 || /[\x00-\x1f\x7f]/.test(nom) ||
        uniques.has(cleProfilImpression(nom)) || !Array.isArray(a) || a.length !== 3 ||
        !valide(a[0]) || !valide(a[1]) || !valide(a[2]) || !valide(echelle) || !valide(seuilMm)) throw new Error("Profil d'impression invalide");
    uniques.add(cleProfilImpression(nom));
    return { nom, plateauMm: [a[0], a[1], a[2]], echelle, seuilMm };
  });
}

export const lireProfilsImpression = async (compte: string, signal: AbortSignal) =>
  lireReponse(await appelerProfilsImpression(compte, "GET", undefined, signal), compte);
export const enregistrerProfilImpression = async (compte: string, profil: ProfilImpression, signal: AbortSignal) =>
  lireReponse(await appelerProfilsImpression(compte, "PUT", profil, signal), compte);
export const supprimerProfilImpression = async (compte: string, nom: string, signal: AbortSignal) =>
  lireReponse(await appelerProfilsImpression(compte, "DELETE", nom, signal), compte);
