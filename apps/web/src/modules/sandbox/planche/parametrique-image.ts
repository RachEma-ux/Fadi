/**
 * (F12, lot 7a) Fabrique l'image d'une matière paramétrique dans le navigateur, sans réseau : le motif périodique du
 * modèle (`motifParametrique`) dessiné sur un canvas à 2 px par mm (plus grand côté plafonné à 2 048 px), éléments
 * répétés par la période pour que l'image se raccorde sans couture. PNG ; empreinte = sha256 de ses octets.
 */
import { motifParametrique, pixelsMotif, type ImageFabriquee, type MotifParametrique, type ParametresMatiere } from "@parcours/sandbox-planche-model";

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/**
 * Translations de la période qui ramènent une partie de l'élément dans la tuile : toutes celles dont la boîte de l'élément
 * coupe [0, largeur] × [0, hauteur]. Une lame de bâton rompu ou de point de Hongrie peut s'étendre sur plusieurs périodes
 * (relecture Codex de #728) : les neuf voisines ne suffisent pas.
 */
export function translationsUtiles(pts: readonly (readonly [number, number])[], largeur: number, hauteur: number): [number, number][] {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const r: [number, number][] = [];
  for (let i = Math.floor(-x1 / largeur); i <= Math.ceil((largeur - x0) / largeur); i++)
    for (let k = Math.floor(-y1 / hauteur); k <= Math.ceil((hauteur - y0) / hauteur); k++) r.push([i, k]);
  return r;
}

/** Dessine le motif sur un canvas de `largeurPx` × `hauteurPx` (y du motif vers le haut, y de l'image vers le bas). */
export function dessinerMotif(ctx: CanvasRenderingContext2D, mo: MotifParametrique, p: Pick<ParametresMatiere, "couleurs" | "couleurJoint">, largeurPx: number, hauteurPx: number): void {
  const fx = largeurPx / mo.largeur, fy = hauteurPx / mo.hauteur;
  ctx.fillStyle = p.couleurJoint;
  ctx.fillRect(0, 0, largeurPx, hauteurPx);
  for (const e of mo.elements) {
    ctx.fillStyle = p.couleurs[e.couleur] ?? p.couleurs[0]!;
    // Chaque élément est posé à chaque translation de la période qui le ramène dans la tuile : l'image se raccorde.
    for (const [i, k] of translationsUtiles(e.pts, mo.largeur, mo.hauteur)) {
      ctx.beginPath();
      e.pts.forEach(([x, y], n) => {
        const px = (x + i * mo.largeur) * fx, py = hauteurPx - (y + k * mo.hauteur) * fy;
        if (n === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** Image PNG de la matière ; `null` si les paramètres ne sont pas valables ou si le canvas manque. */
export async function fabriquerImage(p: ParametresMatiere): Promise<ImageFabriquee | null> {
  const mo = motifParametrique(p);
  if (!mo) return null;
  const { largeurPx, hauteurPx } = pixelsMotif(mo);
  const canvas = document.createElement("canvas");
  canvas.width = largeurPx;
  canvas.height = hauteurPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  dessinerMotif(ctx, mo, p, largeurPx, hauteurPx);
  const image = canvas.toDataURL("image/png");
  const octets = Uint8Array.from(atob(image.slice(image.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const empreinte = hex(await crypto.subtle.digest("SHA-256", octets));
  return { empreinte, image, largeurPx, hauteurPx };
}
