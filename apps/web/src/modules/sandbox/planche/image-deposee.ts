/**
 * Image choisie par la personne pour une matière (famille F12, O71 ; maquette `f12-image-et-balises`, visa du 25.12.2026) :
 * lue, contrôlée et préparée dans ce navigateur, avant tout dépôt. Les pixels sont ceux que l'on voit : l'orientation de la
 * photo est appliquée, puis la position, la date et tout ce qui n'est pas l'image sont retirés (`imageSansTraces`). Les
 * mêmes octets vont au serveur et dans la Planche. Rien n'est envoyé ici.
 */
import { BORNES_ORIGINAL_TEXTURE, imageSansTraces, OCTETS_TEXTURE_MAX, textureEmbarquable, type ImageSansTraces, type TypeImageTexture } from "@parcours/sandbox-planche-model";

export interface ImagePreparee {
  /** Nom du fichier choisi : montré à l'écran seulement, jamais envoyé (il porte souvent la date de la photo). */
  readonly nom: string;
  readonly fichier: File;
  readonly empreinte: string;
  readonly type: TypeImageTexture;
  readonly largeurPx: number;
  readonly hauteurPx: number;
  /** Copie pour la Planche (data URI) ; `null` si l'image dépasse les bornes d'une image embarquée. */
  readonly image: string | null;
}

export type RefusImage = { readonly refus: "type" | "illisible" | "rotation" } | { readonly refus: "lourde"; readonly octets: number } | { readonly refus: "cote"; readonly px: number };

export interface OutilsImage {
  /** Pixels redressés selon l'orientation de la photo, dans le même format ; `null` si l'appareil n'y arrive pas. */
  readonly redresser: (original: Blob, type: TypeImageTexture) => Promise<Blob | null>;
  /** L'image se décode-t-elle ? */
  readonly seDecode: (image: Blob) => Promise<boolean>;
}

const QUALITE_JPEG = 0.92;

export const outilsNavigateur: OutilsImage = {
  async redresser(original, type) {
    const image = await createImageBitmap(original, { imageOrientation: "from-image" });
    try {
      const c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      const g = c.getContext("2d");
      if (!g) return null;
      g.drawImage(image, 0, 0);
      return await new Promise<Blob | null>((ok) => c.toBlob(ok, type, QUALITE_JPEG));
    } finally {
      image.close();
    }
  },
  async seDecode(image) {
    (await createImageBitmap(image)).close();
    return true;
  },
};

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Octets en data URI, par tranches : une image de plusieurs Mo dépasserait le nombre d'arguments d'un appel. */
function enDataUri(o: Uint8Array, type: TypeImageTexture): string {
  let binaire = "";
  for (let i = 0; i < o.length; i += 0x8000) binaire += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binaire)}`;
}

const plusGrandCote = (x: ImageSansTraces) => Math.max(x.largeurPx, x.hauteurPx);
const blob = (x: ImageSansTraces) => new Blob([x.octets], { type: x.type });

/** Prépare l'image choisie, ou dit pourquoi elle est refusée. */
export async function preparerImage(f: File, outils: OutilsImage = outilsNavigateur): Promise<ImagePreparee | RefusImage> {
  if (f.size > BORNES_ORIGINAL_TEXTURE.octets) return { refus: "lourde", octets: f.size };
  const recus = new Uint8Array(await f.arrayBuffer());
  const png = recus[0] === 0x89 && recus[1] === 0x50;
  const jpeg = recus[0] === 0xff && recus[1] === 0xd8;
  if (!png && !jpeg) return { refus: "type" };
  let x = imageSansTraces(recus);
  if (!x) return { refus: "illisible" };
  if (plusGrandCote(x) > BORNES_ORIGINAL_TEXTURE.cote) return { refus: "cote", px: plusGrandCote(x) };
  if (x.orientation !== 1) {
    const droite = await outils.redresser(f, x.type).catch(() => null);
    x = droite && droite.type === x.type ? imageSansTraces(new Uint8Array(await droite.arrayBuffer())) : null;
    if (!x) return { refus: "rotation" };
    if (x.octets.length > BORNES_ORIGINAL_TEXTURE.octets) return { refus: "lourde", octets: x.octets.length };
  }
  if (!(await outils.seDecode(blob(x)).catch(() => false))) return { refus: "illisible" };
  const { octets, type, largeurPx, hauteurPx } = x;
  return {
    nom: f.name,
    fichier: new File([octets], type === "image/png" ? "texture.png" : "texture.jpg", { type }),
    empreinte: hex(await crypto.subtle.digest("SHA-256", octets)),
    type,
    largeurPx,
    hauteurPx,
    image: textureEmbarquable(x) && octets.length <= OCTETS_TEXTURE_MAX ? enDataUri(octets, type) : null,
  };
}
