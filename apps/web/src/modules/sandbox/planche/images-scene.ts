/**
 * Images des matières texturées pour la scène de présentation (FAB-012). Chaque image est relue (copie de la Planche, sinon
 * serveur ou bibliothèque), réduite pour chaque version, colorée si la matière est un coloris, puis réécrite par le
 * navigateur : JPEG, ou PNG si elle est translucide. Ces deux formats se lisent partout, Blender compris ; les métadonnées
 * du fichier d'origine ne sont pas reprises. Une image introuvable ou illisible est laissée : sa matière garde sa couleur.
 */
import { COTE_IMAGE_SCENE, colorisNeutre, imageDeTexture, matieresTextureesDeLaScene, matricesColoris, type Coloris, type Id, type ImageScene, type ImagesMatiere, type Modele } from "@parcours/sandbox-planche-model";
import { imageTextureBibliotheque } from "./bibliotheque-matieres-client";
import { lireOriginal } from "./textures-client";

const QUALITE_JPEG = 0.88;

/** Pixels (RVBA) passés par le coloris, comme la vue : teinte, saturation, luminosité, bornés à chaque étape. */
export function colorerPixels(p: Uint8ClampedArray, c: Omit<Coloris, "couleurOrigine">): void {
  const { teinte: t, saturation: s, luminosite } = matricesColoris(c);
  const borne = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i]!, v = p[i + 1]!, b = p[i + 2]!;
    const r1 = borne(t[0]! * r + t[1]! * v + t[2]! * b), v1 = borne(t[3]! * r + t[4]! * v + t[5]! * b), b1 = borne(t[6]! * r + t[7]! * v + t[8]! * b);
    p[i] = borne(s[0]! * r1 + s[1]! * v1 + s[2]! * b1) * luminosite;
    p[i + 1] = borne(s[3]! * r1 + s[4]! * v1 + s[5]! * b1) * luminosite;
    p[i + 2] = borne(s[6]! * r1 + s[7]! * v1 + s[8]! * b1) * luminosite;
  }
}

/** Image décodée depuis une adresse locale (`data:` ou `blob:`), comme la vue la charge. */
async function decoder(adresse: string): Promise<ImageBitmap> {
  const image = new Image();
  image.src = adresse;
  await image.decode();
  return createImageBitmap(image);
}

async function source(m: Modele, id: Id): Promise<ImageBitmap | null> {
  const t = m.annotations?.materiaux[id]?.texture;
  if (!t) return null;
  const image = imageDeTexture(m, t);
  if (image) return decoder(image);
  const original = await lireOriginal(t.empreinte);
  if (original) return createImageBitmap(original);
  const bibliotheque = await imageTextureBibliotheque(t.empreinte);
  return bibliotheque ? decoder(bibliotheque) : null;
}

async function ecrire(image: ImageBitmap, cote: number, coloris: Coloris | null): Promise<ImageScene> {
  const k = Math.min(1, cote / Math.max(image.width, image.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(image.width * k));
  c.height = Math.max(1, Math.round(image.height * k));
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("canvas");
  g.imageSmoothingQuality = "high";
  g.drawImage(image, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height);
  if (coloris) {
    colorerPixels(d.data, coloris);
    g.putImageData(d, 0, 0);
  }
  // Moyenne linéaire des pixels, un sur seize : ce que la matière renvoie de lumière (X-357).
  const somme = [0, 0, 0];
  let nombre = 0;
  for (let i = 0; i < d.data.length; i += 64, nombre++) for (let k = 0; k < 3; k++) somme[k]! += (d.data[i + k]! / 255) ** 2.2;
  let translucide = false;
  for (let i = 3; i < d.data.length && !translucide; i += 4) translucide = d.data[i]! < 255;
  const type = translucide ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, type, QUALITE_JPEG));
  if (!blob) throw new Error("canvas");
  return { octets: new Uint8Array(await blob.arrayBuffer()), type, moyenne: [somme[0]! / nombre, somme[1]! / nombre, somme[2]! / nombre] };
}

/** Images de la scène, par matière ; une image partagée (même empreinte, même coloris) n'est écrite qu'une fois. */
export async function imagesDeLaScene(m: Modele): Promise<ReadonlyMap<Id, ImagesMatiere>> {
  const images = new Map<Id, ImagesMatiere>();
  const faites = new Map<string, ImagesMatiere | null>();
  for (const id of matieresTextureesDeLaScene(m)) {
    const mat = m.annotations!.materiaux[id]!;
    const coloris = mat.coloris && !colorisNeutre(mat.coloris) ? mat.coloris : null;
    const cle = `${mat.texture!.empreinte}|${coloris ? [coloris.teinte, coloris.saturation, coloris.luminosite].join() : ""}`;
    let x = faites.get(cle);
    if (x === undefined) {
      x = null;
      try {
        const image = await source(m, id);
        if (image) {
          try {
            const complete = await ecrire(image, COTE_IMAGE_SCENE.complete, coloris);
            const allegee = Math.max(image.width, image.height) > COTE_IMAGE_SCENE.allegee ? await ecrire(image, COTE_IMAGE_SCENE.allegee, coloris) : complete;
            x = { complete, allegee };
          } finally {
            image.close();
          }
        }
      } catch {
        // Image illisible : la matière garde sa couleur, le panneau la compte.
      }
      faites.set(cle, x);
    }
    if (x) images.set(id, x);
  }
  return images;
}
