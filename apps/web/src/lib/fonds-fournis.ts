/**
 * T11 (plan §9) : fournisseurs dont la plateforme fournit des fonds de carte (`GET /geodata/api/fonds-fournis`), pour
 * Paramètres : nom, styles, mode et attribution, sans adresse ni clé. Réponse absente ou refusée : liste vide, et
 * Paramètres reste l'écran d'avant (rien d'inventé).
 */
import { liberer } from "./maptiler";
export interface FournisseurFourni {
  id: string;
  nom: string;
  styles: string[];
  mode: "relais" | "cle-derivee";
  attribution: string;
}

export const ADRESSE_FONDS_FOURNIS = "/geodata/api/fonds-fournis";

const estFourni = (f: unknown): f is FournisseurFourni => {
  const x = f as Partial<FournisseurFourni> | null;
  return !!x && typeof x.id === "string" && typeof x.nom === "string" && Array.isArray(x.styles) && x.styles.every((s) => typeof s === "string")
    && (x.mode === "relais" || x.mode === "cle-derivee") && typeof x.attribution === "string";
};

/**
 * Une seule lecture en vol : Paramètres et la carte des fournisseurs la demandent au même affichage ; le second appel
 * reçoit la réponse du premier (recette `appels-doublons`). Une fois réglée, la lecture suivante repart du serveur.
 */
let enVol: Promise<FournisseurFourni[]> | null = null;
export function lireFondsFournis(): Promise<FournisseurFourni[]> {
  if (!enVol) enVol = lireUneFois().finally(() => { enVol = null; });
  return enVol;
}

async function lireUneFois(): Promise<FournisseurFourni[]> {
  try {
    const r = await fetch(ADRESSE_FONDS_FOURNIS, { credentials: "include", cache: "no-store" });
    // #914 : le corps d'un refus est lu, sinon la requête reste en cours pour le navigateur.
    if (!r.ok) return liberer(r).then(() => []);
    const j = (await r.json()) as { fournisseurs?: unknown };
    return Array.isArray(j?.fournisseurs) ? j.fournisseurs.filter(estFourni) : [];
  } catch {
    return [];
  }
}
