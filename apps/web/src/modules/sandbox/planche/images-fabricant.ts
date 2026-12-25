/**
 * Images d'un objet importé (X-398) : celles que le glTF range dans ses matières deviennent la texture, la rugosité, le
 * relief, le métal et les creux des matières de la Planche (FAB-176). Une image que le fichier emploie telle quelle est
 * rangée sans être réécrite ; une couleur multipliée, un canal ou un relief atténué est calculé ici. Rien n'est complété :
 * ce que le fichier ne déclare pas reste « non évalué ». Un canal uni devient une valeur.
 */
import { dimensionsImage, imagesEmployees, type ImageSurface, type LectureScene, type MatiereImportee, type MatiereLue, type SceneConstruite, type SurfaceMatiere, type TypeImageTexture } from "@parcours/sandbox-planche-model";
import { lineaire } from "./images-scene";
import { deposerImage, deposerDerive, lireOriginal, type TextureLue } from "./textures-client";
import { produireManquants } from "./producteur-derives";

const QUALITE = 0.92;
const octet = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 255);
const srgb = (x: number): number => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

/** Multiplie les pixels (RVBA, sRGB) par une couleur linéaire. */
export function multiplierCouleur(p: Uint8ClampedArray, facteur: readonly [number, number, number]): void {
  const tables = facteur.map((f) => Uint8Array.from({ length: 256 }, (_, o) => octet(srgb(Math.min(1, lineaire(o) * f)))));
  for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = tables[k]![p[i + k]!]!;
}

/** Écrit en gris le canal `c`, chaque octet passé par `valeur` (de 0 à 1) ; rend cette valeur si le canal est uni. */
export function extraireCanal(p: Uint8ClampedArray, c: 0 | 1 | 2, valeur: (x: number) => number): number | null {
  const table = Uint8Array.from({ length: 256 }, (_, o) => octet(valeur(o / 255)));
  let min = 255, max = 0;
  for (let i = 0; i < p.length; i += 4) {
    min = Math.min(min, p[i + c]!);
    max = Math.max(max, p[i + c]!);
    p[i] = p[i + 1] = p[i + 2] = table[p[i + c]!]!;
    p[i + 3] = 255;
  }
  return max - min <= 1 ? Math.round(Math.min(1, Math.max(0, valeur(max / 255))) * 1000) / 1000 : null;
}

/** Multiplie la pente d'une carte de relief. */
export function attenuerRelief(p: Uint8ClampedArray, echelle: number): void {
  for (let i = 0; i < p.length; i += 4) {
    const x = (p[i]! / 127.5 - 1) * echelle, y = (p[i + 1]! / 127.5 - 1) * echelle, z = Math.max(1e-3, p[i + 2]! / 127.5 - 1), l = Math.hypot(x, y, z);
    p[i] = octet((x / l + 1) / 2);
    p[i + 1] = octet((y / l + 1) / 2);
    p[i + 2] = octet((z / l + 1) / 2);
  }
}

/** Couleur moyenne (`#rrggbb`), prise en lumière linéaire. */
export function couleurMoyenne(p: Uint8ClampedArray): string {
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < p.length; i += 64, n++) for (let k = 0; k < 3; k++) s[k]! += lineaire(p[i + k]!);
  return `#${s.map((x) => octet(srgb(x / n)).toString(16).padStart(2, "0")).join("")}`;
}

interface Pixels {
  readonly toile: HTMLCanvasElement;
  readonly contexte: CanvasRenderingContext2D;
  readonly image: ImageData;
}
function toile(largeur: number, hauteur: number): Omit<Pixels, "image"> {
  const c = document.createElement("canvas");
  c.width = largeur;
  c.height = hauteur;
  const contexte = c.getContext("2d", { willReadFrequently: true });
  if (!contexte) throw new Error("canvas");
  return { toile: c, contexte };
}
async function pixelsDe(octets: Uint8Array, type: TypeImageTexture): Promise<Pixels> {
  const image = await createImageBitmap(new Blob([octets as BlobPart], { type }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  try {
    const t = toile(image.width, image.height);
    t.contexte.drawImage(image, 0, 0);
    return { ...t, image: t.contexte.getImageData(0, 0, image.width, image.height) };
  } finally {
    image.close();
  }
}

export interface MatieresPreparees {
  readonly matieres: Readonly<Record<string, MatiereImportee>>;
  /** Images du fichier rangées (une image commune à plusieurs matières compte une fois). */
  readonly rangees: number;
  /** Images que le compte n'a pas pu ranger : leurs matières restent sans elles. */
  readonly refusees: number;
}

/**
 * Range les images des matières posées et rend ces matières, prêtes pour `poserScene`. `annulee` est lue entre deux images.
 */
export async function preparerImagesFabricant(
  scene: SceneConstruite,
  lecture: LectureScene,
  o: { readonly fichier: string; readonly licenceAbsente: string; readonly lireImage: (rang: number) => Uint8Array | null; readonly suivre?: (fait: number, total: number) => void; readonly annulee?: () => boolean },
): Promise<MatieresPreparees> {
  const posees = new Set(scene.objets.flatMap((x) => x.matiere ?? []));
  const avecImages = Object.entries(scene.matieres).filter(([cle, m]) => posees.has(cle) && m.images);
  const nom = o.fichier.replace(/^.*\//, "").replace(/\.[^.]*$/, "").slice(0, 80) || "image";
  const depots = new Map<string, Promise<TextureLue | null>>();
  const rangees = new Set<number>();
  let refusees = 0;
  /** Une même image (même rang, même calcul) ne part qu'une fois. */
  const ranger = (cle: string, faire: () => Promise<{ readonly octets: BlobPart; readonly type: TypeImageTexture }>): Promise<TextureLue | null> => {
    let d = depots.get(cle);
    if (!d) {
      d = (async () => {
        const { octets, type } = await faire();
        const r = await deposerImage(new File([octets], `${nom}-${cle}.${type === "image/png" ? "png" : "jpg"}`, { type }));
        return "refus" in r ? null : r;
      })().catch(() => null).then((r) => (r === null && refusees++, r));
      depots.set(cle, d);
    }
    return d;
  };
  const originale = (rang: number) => {
    const octets = o.lireImage(rang), d = octets && dimensionsImage(octets);
    if (!octets || !d) throw new Error("image");
    return { octets, type: d.type };
  };
  const ecrire = async ({ toile: c, contexte, image }: Pixels) => {
    contexte.putImageData(image, 0, 0);
    let translucide = false;
    for (let i = 3; i < image.data.length && !translucide; i += 4) translucide = image.data[i]! < 255;
    const type: TypeImageTexture = translucide ? "image/png" : "image/jpeg";
    const octets = await new Promise<Blob | null>((ok) => c.toBlob(ok, type, QUALITE));
    if (!octets) throw new Error("canvas");
    return { octets, type };
  };
  const surfaceDe = (t: TextureLue, placement: ImageSurface["placement"]): ImageSurface => ({ empreinte: t.empreinte, largeurPx: t.pixels.largeur, hauteurPx: t.pixels.hauteur, type: t.type as TypeImageTexture, ...(placement ? { placement } : {}) });

  const matieres: Record<string, MatiereImportee> = {};
  const couleurs = new Map<string, TextureLue>();
  for (const [cle, m] of Object.entries(scene.matieres)) matieres[cle] = { nom: m.nom, couleur: m.couleur, ...valeurs(m) };
  let fait = 0;
  for (const [cle, m] of avecImages) {
    if (o.annulee?.()) break;
    o.suivre?.(fait++, avecImages.length);
    const x = m.images!;
    let couleur = m.couleur;
    let texture: TextureLue | null;
    if (x.couleur) {
      const { image, facteur } = x.couleur, neutre = facteur.every((f) => f >= 1);
      const p = await Promise.resolve().then(() => originale(image)).then((s) => pixelsDe(s.octets, s.type)).catch(() => null);
      if (p) {
        if (!neutre) multiplierCouleur(p.image.data, facteur);
        couleur = couleurMoyenne(p.image.data);
      }
      texture = await ranger(neutre ? `${image}` : `${image}-${facteur.map((f) => f.toFixed(3)).join("-")}`, async () => {
        if (neutre) return originale(image) as { octets: BlobPart; type: TypeImageTexture };
        if (!p) throw new Error("image");
        return ecrire(p);
      });
    } else {
      // Une image de surface demande une texture : couleur unie de la matière.
      texture = await ranger(`unie-${m.couleur.slice(1)}`, async () => {
        const t = toile(4, 4);
        t.contexte.fillStyle = m.couleur;
        t.contexte.fillRect(0, 0, 4, 4);
        return ecrire({ ...t, image: t.contexte.getImageData(0, 0, 4, 4) });
      });
    }
    if (!texture) continue;
    couleurs.set(texture.empreinte, texture);
    if (x.couleur) rangees.add(x.couleur.image);
    const surface: { -readonly [K in keyof SurfaceMatiere]: SurfaceMatiere[K] } = { ...valeurs(m).surface };
    const canal = async (cleImage: "imageRugosite" | "imageMetal" | "imageCreux", lue: { readonly image: number; readonly placement?: ImageSurface["placement"] } | undefined, c: 0 | 1 | 2, facteur: number, valeur: (v: number) => number) => {
      if (!lue) return;
      const p = await Promise.resolve().then(() => originale(lue.image)).then((s) => pixelsDe(s.octets, s.type)).catch(() => null);
      if (!p) return void refusees++;
      const unie = extraireCanal(p.image.data, c, valeur);
      if (unie !== null) {
        rangees.add(lue.image);
        if (cleImage === "imageRugosite") surface.rugosite = unie;
        else if (cleImage === "imageMetal") surface.metal = unie;
        return;
      }
      const t = await ranger(`${lue.image}-${cleImage.slice(5).toLowerCase()}-${facteur}`, () => ecrire(p));
      if (!t) return;
      rangees.add(lue.image);
      surface[cleImage] = surfaceDe(t, lue.placement);
    };
    await canal("imageRugosite", x.rugosite, 1, x.rugosite?.facteur ?? 1, (v) => v * x.rugosite!.facteur);
    await canal("imageMetal", x.metal, 2, x.metal?.facteur ?? 1, (v) => v * x.metal!.facteur);
    await canal("imageCreux", x.creux, 0, x.creux?.force ?? 1, (v) => 1 + x.creux!.force * (v - 1));
    if (x.relief) {
      const { image, echelle, placement } = x.relief;
      const t = await ranger(`${image}-relief-${echelle}`, async () => {
        const s = originale(image);
        if (echelle === 1) return s as { octets: BlobPart; type: TypeImageTexture };
        const p = await pixelsDe(s.octets, s.type);
        attenuerRelief(p.image.data, echelle);
        return ecrire(p);
      });
      if (t) rangees.add(image), Object.assign(surface, { imageRelief: surfaceDe(t, placement), sensRelief: "opengl" });
    }
    // Une image dont la place ne varie pas (un seul point d'une palette) n'a pas de taille : un mètre, sans effet visible.
    const { largeur, hauteur } = scene.motifs?.[cle] ?? { largeur: 1, hauteur: 1 };
    matieres[cle] = {
      nom: m.nom,
      couleur,
      texture: { empreinte: texture.empreinte, largeur, hauteur, licence: lecture.licence ?? o.licenceAbsente, largeurPx: texture.pixels.largeur, hauteurPx: texture.pixels.hauteur, type: texture.type as TypeImageTexture },
      ...(Object.keys(surface).length ? { surface } : {}),
    };
  }
  // Copies réduites pour la vue de dessin, sans faire attendre la pose.
  void (async () => {
    for (const t of couleurs.values()) await produireManquants(t, { lireOriginal, deposer: (e, tache, b, p) => deposerDerive(e, tache.niveau, tache.format, b, p) }).catch(() => 0);
  })();
  return { matieres, rangees: rangees.size, refusees };
}

/** Rugosité et métal déclarés par un nombre. */
function valeurs(m: MatiereLue): { readonly surface?: SurfaceMatiere } {
  const s = { ...(m.rugosite !== undefined ? { rugosite: m.rugosite } : {}), ...(m.metal !== undefined ? { metal: m.metal } : {}) };
  return Object.keys(s).length ? { surface: s } : {};
}

/** Nombre d'images que Fadi gardera de cette lecture. */
export const compterImages = (l: LectureScene): number => {
  const employees = new Set(l.objets.flatMap((x) => x.matiere ?? []));
  return new Set([...employees].flatMap((c) => imagesEmployees(l.matieres[c]?.images))).size;
};
