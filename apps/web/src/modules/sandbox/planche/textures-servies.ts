/**
 * Source de l'image d'une texture pour le moteur 3D (famille F12, lot 5c, repris de #699). L'image d'une matière est
 * rangée par le serveur sous son empreinte (`/sandbox/textures`) ; le moteur 3D demande le dérivé qui couvre les pixels
 * utiles à l'écran (`niveauPourAffichage`, `choisirDerive`), l'original tant qu'aucun dérivé n'est prêt, et, pour une
 * image que le serveur ne range pas encore (bibliothèque importée avant le lot 5c), l'image de la bibliothèque.
 * Pur hormis les accès fournis : testable sans réseau.
 */
import { choisirDerive, niveauPourAffichage } from "@parcours/sandbox-planche-model";
import { adresseTexture } from "./bibliotheque-matieres-client";
import { adresseDerive, adresseOriginal, lireTexture, type TextureLue } from "./textures-client";

/** Adresse à charger et sa clé (deux sources de même clé sont la même image). */
export interface SourceTexture {
  readonly cle: string;
  readonly url: string;
}

export interface AccesTexturesServies {
  readonly lire: (empreinte: string) => Promise<TextureLue | null>;
  readonly maintenant: () => number;
}

/** Un état sans le dérivé voulu se relit au plus toutes les 30 s (les dérivés arrivent après l'import). */
export const RELECTURE_MS = 30_000;

export function creerResolveurTextures(acces: AccesTexturesServies = { lire: lireTexture, maintenant: () => Date.now() }): (empreinte: string, besoin: number) => Promise<SourceTexture | null> {
  const etats = new Map<string, { readonly lu: Promise<TextureLue | null>; readonly le: number }>();
  const lire = (empreinte: string, force: boolean) => {
    const deja = etats.get(empreinte);
    if (deja && !(force && acces.maintenant() - deja.le >= RELECTURE_MS)) return deja.lu;
    const lu = acces.lire(empreinte);
    etats.set(empreinte, { lu, le: acces.maintenant() });
    return lu;
  };
  return async (empreinte, besoin) => {
    if (!/^[0-9a-f]{64}$/.test(empreinte)) return null;
    let t = await lire(empreinte, false);
    const voulu = (x: TextureLue) => niveauPourAffichage(besoin, x.pixels);
    const pret = (x: TextureLue) => x.derives.some((d) => d.niveau === voulu(x) && d.format === "webp" && d.etat === "pret");
    if (!t || !pret(t)) t = (await lire(empreinte, true)) ?? t;
    if (!t) return { cle: "bibliotheque", url: adresseTexture(empreinte) };
    // Le moteur 3D lit le WebP ; le KTX2 attend son transcodeur (3D Engine) et reste au Compute Engine.
    const d = choisirDerive(t.derives, voulu(t), false);
    return d ? { cle: `${d.niveau}.${d.format}`, url: adresseDerive(empreinte, d.niveau, d.format) } : { cle: "original", url: adresseOriginal(empreinte) };
  };
}
