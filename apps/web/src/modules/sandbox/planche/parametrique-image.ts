/**
 * (F12, lot 7a) Fabrique l'image d'une matière paramétrique dans le navigateur, sans réseau : le motif périodique du
 * modèle (`motifParametrique`) dessiné sur un canvas à 2 px par mm (plus grand côté plafonné à 2 048 px), éléments
 * répétés par la période pour que l'image se raccorde sans couture. PNG ; empreinte = sha256 de ses octets.
 */
import { motifParametrique, pixelsMotif, type ImageFabriquee, type MotifParametrique, type ParametresMatiere } from "@parcours/sandbox-planche-model";

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/** Dessine le motif sur un canvas de `largeurPx` × `hauteurPx` (y du motif vers le haut, y de l'image vers le bas). */
export function dessinerMotif(ctx: CanvasRenderingContext2D, mo: MotifParametrique, p: Pick<ParametresMatiere, "couleurs" | "couleurJoint">, largeurPx: number, hauteurPx: number): void {
  const fx = largeurPx / mo.largeur, fy = hauteurPx / mo.hauteur;
  ctx.fillStyle = p.couleurJoint;
  ctx.fillRect(0, 0, largeurPx, hauteurPx);
  for (const e of mo.elements) {
    ctx.fillStyle = p.couleurs[e.couleur] ?? p.couleurs[0]!;
    // Chaque élément est posé aux neuf translations voisines de la période : ce qui dépasse d'un bord revient par l'autre.
    for (let i = -1; i <= 1; i++)
      for (let k = -1; k <= 1; k++) {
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
