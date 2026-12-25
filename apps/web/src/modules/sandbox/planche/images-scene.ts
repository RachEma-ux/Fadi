/**
 * Images des matières texturées pour la scène de présentation (FAB-012). Chaque image est relue (copie de la Planche, sinon
 * serveur ou bibliothèque), réduite pour chaque version, colorée si la matière est un coloris, puis réécrite par le
 * navigateur : JPEG, ou PNG si elle est translucide. Ces deux formats se lisent partout, Blender compris ; les métadonnées
 * du fichier d'origine ne sont pas reprises. Une image introuvable ou illisible est laissée : sa matière garde sa couleur.
 *
 * (FAB-176) Rugosité, métal et creux ombrés sont réunis dans une image, au format glTF ; le relief est tourné dans le sens glTF
 * (OpenGL). Une de ces images introuvable est laissée seule : la couleur et les autres restent.
 */
import { COTE_IMAGE_SCENE, colorisNeutre, imageDeTexture, matieresTextureesDeLaScene, matricesColoris, type Coloris, type Id, type ImageScene, type ImagesMatiere, type ImagesSurfaceScene, type ImageSurface, type Modele, type SurfaceMatiere } from "@parcours/sandbox-planche-model";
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
  return image ? decoder(image) : imageServie(t.empreinte);
}

/** `brute` : valeurs telles quelles, sans le profil de couleur du fichier (rugosité, creux, relief). */
async function imageServie(empreinte: string, brute = false): Promise<ImageBitmap | null> {
  const original = await lireOriginal(empreinte);
  if (original) return createImageBitmap(original, brute ? { colorSpaceConversion: "none" } : {});
  const bibliotheque = await imageTextureBibliotheque(empreinte);
  return bibliotheque ? decoder(bibliotheque) : null;
}

/** Toile à la taille voulue, et l'image dessinée dessus. */
function toile(largeur: number, hauteur: number, image: ImageBitmap): { readonly c: HTMLCanvasElement; readonly g: CanvasRenderingContext2D; readonly d: ImageData } {
  const c = document.createElement("canvas");
  c.width = largeur;
  c.height = hauteur;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("canvas");
  g.imageSmoothingQuality = "high";
  g.drawImage(image, 0, 0, largeur, hauteur);
  return { c, g, d: g.getImageData(0, 0, largeur, hauteur) };
}
const taille = (i: { readonly width: number; readonly height: number }, cote: number): [number, number] => {
  const k = Math.min(1, cote / Math.max(i.width, i.height));
  return [Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k))];
};
async function octetsDe(c: HTMLCanvasElement, type: ImageScene["type"]): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, type, QUALITE_JPEG));
  if (!blob) throw new Error("canvas");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Octet sRGB en valeur linéaire, par la même courbe que les matières unies et le lecteur. */
export const lineaire = (o: number): number => (o <= 10 ? o / 255 / 12.92 : ((o / 255 + 0.055) / 1.055) ** 2.4);

async function ecrire(image: ImageBitmap, cote: number, coloris: Coloris | null): Promise<ImageScene> {
  const { c, g, d } = toile(...taille(image, cote), image);
  if (coloris) {
    colorerPixels(d.data, coloris);
    g.putImageData(d, 0, 0);
  }
  // Moyenne linéaire des pixels, un sur seize : ce que la matière renvoie de lumière (X-357).
  const somme = [0, 0, 0];
  let nombre = 0;
  for (let i = 0; i < d.data.length; i += 64, nombre++) for (let k = 0; k < 3; k++) somme[k]! += lineaire(d.data[i + k]!);
  let translucide = false;
  for (let i = 3; i < d.data.length && !translucide; i += 4) translucide = d.data[i]! < 255;
  const type = translucide ? "image/png" : "image/jpeg";
  return { octets: await octetsDe(c, type), type, moyenne: [somme[0]! / nombre, somme[1]! / nombre, somme[2]! / nombre] };
}

/**
 * Rouge de l'image de creux (blanc sans elle), vert de l'image de rugosité (blanc sans elle) et bleu de l'image de métal,
 * dans `sortie`. Sans image de métal, le bleu est nul, ou plein si la matière déclare un métal par un nombre (`true`).
 */
export function reunirRugositeEtCreux(sortie: Uint8ClampedArray, rugosite: Uint8ClampedArray | null, creux: Uint8ClampedArray | null, metal: Uint8ClampedArray | boolean = false): void {
  for (let i = 0; i < sortie.length; i += 4) {
    sortie[i] = creux ? creux[i]! : 255;
    sortie[i + 1] = rugosite ? rugosite[i]! : 255;
    sortie[i + 2] = typeof metal === "boolean" ? (metal ? 255 : 0) : metal[i]!;
    sortie[i + 3] = 255;
  }
}
/** Carte DirectX vers OpenGL : le vert s'inverse. */
export function inverserVert(p: Uint8ClampedArray): void {
  for (let i = 1; i < p.length; i += 4) p[i] = 255 - p[i]!;
}

/** Image servie, ou `null` si elle manque ou ne se lit pas. */
const lireSurface = async (x: { readonly empreinte: string } | undefined): Promise<ImageBitmap | null> => (x ? imageServie(x.empreinte, true).catch(() => null) : null);

const placementDe = (i: ImageSurface | null | undefined): Pick<ImageSurface, "placement"> => (i?.placement ? { placement: i.placement } : {});

/** Images de rugosité, de métal, de creux et de relief d'une matière, pour chaque version. */
async function imagesDeSurface(s: SurfaceMatiere | undefined): Promise<{ readonly complete: ImagesSurfaceScene; readonly allegee: ImagesSurfaceScene } | null> {
  const [rugosite, creux, metal, relief] = await Promise.all([lireSurface(s?.imageRugosite), lireSurface(s?.imageCreux), lireSurface(s?.imageMetal), lireSurface(s?.imageRelief)]);
  const lues = [rugosite, creux, metal, relief].flatMap((x) => x ?? []);
  if (!lues.length) return null;
  const version = async (cote: number): Promise<ImagesSurfaceScene> => {
    const sortie: { -readonly [K in keyof ImagesSurfaceScene]: ImagesSurfaceScene[K] } = {};
    const base = rugosite ?? metal ?? creux;
    if (base) {
      const [l, h] = taille(base, cote), t = toile(l, h, base);
      reunirRugositeEtCreux(t.d.data, rugosite && new Uint8ClampedArray(t.d.data), creux && toile(l, h, creux).d.data, metal ? toile(l, h, metal).d.data : (s?.metal ?? 0) > 0);
      t.g.putImageData(t.d, 0, 0);
      sortie.rugositeEtCreux = { octets: await octetsDe(t.c, "image/jpeg"), type: "image/jpeg", rugosite: rugosite !== null, creux: creux !== null, metal: metal !== null, ...placementDe((rugosite && s?.imageRugosite) ?? (metal && s?.imageMetal) ?? s?.imageCreux) };
    }
    if (relief) {
      const t = toile(...taille(relief, cote), relief);
      if (s?.sensRelief === "directx") {
        inverserVert(t.d.data);
        t.g.putImageData(t.d, 0, 0);
      }
      sortie.relief = { octets: await octetsDe(t.c, "image/jpeg"), type: "image/jpeg", ...placementDe(s?.imageRelief) };
    }
    return sortie;
  };
  try {
    const complete = await version(COTE_IMAGE_SCENE.complete);
    return { complete, allegee: lues.some((i) => Math.max(i.width, i.height) > COTE_IMAGE_SCENE.allegee) ? await version(COTE_IMAGE_SCENE.allegee) : complete };
  } finally {
    for (const i of lues) i.close();
  }
}

/** Images de la scène, par matière ; une image partagée (même empreinte, même coloris) n'est écrite qu'une fois. */
export async function imagesDeLaScene(m: Modele): Promise<ReadonlyMap<Id, ImagesMatiere>> {
  const images = new Map<Id, ImagesMatiere>();
  const faites = new Map<string, ImagesMatiere | null>();
  const surfaces = new Map<string, Awaited<ReturnType<typeof imagesDeSurface>>>();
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
    if (!x) continue;
    const s = mat.surface, cleSurface = JSON.stringify([s?.imageRugosite, s?.imageMetal ?? s?.metal, s?.imageCreux, s?.imageRelief, s?.sensRelief]);
    if (!surfaces.has(cleSurface)) surfaces.set(cleSurface, await imagesDeSurface(s).catch(() => null));
    const surface = surfaces.get(cleSurface);
    images.set(id, surface ? { complete: { ...x.complete, surface: surface.complete }, allegee: { ...x.allegee, surface: surface.allegee } } : x);
  }
  return images;
}
