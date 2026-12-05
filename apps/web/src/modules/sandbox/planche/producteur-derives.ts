/**
 * Producteurs des dérivés d'une texture (famille F12, lot 5c, repris de #699). Le contrat est celui des tâches du Compute Engine
 * (`TacheDerive`, modèle de la Planche) : qui produit le fichier importe peu, le serveur contrôle son format et sa taille
 * avant de le servir. Tant qu'aucun travailleur du Compute Engine ne prend ces tâches, ce navigateur produit les dérivés
 * WebP (seuls formats qu'il sait écrire) ; les KTX2 restent « à produire » pour le Compute Engine.
 */
import { tachesDerives, type FormatDerive, type TacheDerive } from "@parcours/sandbox-planche-model";
import type { TextureLue } from "./textures-client";

export interface ProducteurDerives {
  /** Nom déclaré au serveur (en-tête `X-Fadi-Producteur`). */
  readonly id: string;
  readonly formats: readonly FormatDerive[];
  /** Fichier de la tâche, ou `null` si ce producteur ne sait pas le faire ici. */
  produire(original: Blob, tache: TacheDerive): Promise<Blob | null>;
}

/** Réduction par le navigateur (`createImageBitmap` + canevas) ; jamais d'agrandissement (dimensions de la tâche). */
export const producteurNavigateur: ProducteurDerives = {
  id: "navigateur",
  formats: ["webp"],
  async produire(original, tache) {
    if (tache.format !== "webp" || typeof createImageBitmap !== "function") return null;
    const image = await createImageBitmap(original, { resizeWidth: tache.largeur, resizeHeight: tache.hauteur, resizeQuality: "high" });
    try {
      let blob: Blob | null;
      if (typeof OffscreenCanvas === "function") {
        const c = new OffscreenCanvas(tache.largeur, tache.hauteur);
        c.getContext("2d")?.drawImage(image, 0, 0);
        blob = await c.convertToBlob({ type: "image/webp", quality: 0.9 });
      } else {
        const c = document.createElement("canvas");
        c.width = tache.largeur;
        c.height = tache.hauteur;
        c.getContext("2d")?.drawImage(image, 0, 0);
        blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.9));
      }
      // Un navigateur qui ne sait pas écrire le WebP rend un PNG : rien n'est déposé.
      return blob && blob.type === "image/webp" ? blob : null;
    } finally {
      image.close();
    }
  },
};

/** Tâches encore à produire pour une texture rangée, dans les formats du producteur, de la plus petite à la plus grande. */
export function tachesManquantes(texture: TextureLue, formats: readonly FormatDerive[]): readonly TacheDerive[] {
  return tachesDerives(texture.empreinte, texture.pixels).filter(
    (x) => formats.includes(x.format) && !texture.derives.some((d) => d.niveau === x.niveau && d.format === x.format && d.etat === "pret"),
  );
}

export interface AccesDerives {
  readonly lireOriginal: (empreinte: string) => Promise<Blob | null>;
  readonly deposer: (empreinte: string, tache: TacheDerive, octets: Blob, producteur: string) => Promise<boolean>;
}

/** Produit et dépose une à une les tâches manquantes ; rend le nombre de dérivés déposés. */
export async function produireManquants(texture: TextureLue, acces: AccesDerives, producteur: ProducteurDerives = producteurNavigateur): Promise<number> {
  const taches = tachesManquantes(texture, producteur.formats);
  if (taches.length === 0) return 0;
  const original = await acces.lireOriginal(texture.empreinte);
  if (!original) return 0;
  let n = 0;
  for (const tache of taches) {
    const octets = await producteur.produire(original, tache).catch(() => null);
    if (octets && (await acces.deposer(texture.empreinte, tache, octets, producteur.id))) n++;
  }
  return n;
}
