/**
 * GEO-108 · Lignes d'une feuille PDF que la police incorporée ne sait pas écrire (arabe, tifinagh…) : le navigateur les
 * dessine avec les polices de l'appareil, qui lient les lettres et suivent le sens de lecture, puis leur image prend la
 * place que le serveur leur a gardée. Un caractère que l'appareil ne sait pas dessiner refuse le fichier : jamais de carrés.
 */
import { completerPdfFeuille, type ImageLigne, type LigneImage } from "@parcours/geodata-model";

/** 1 200 points par pouce : la finesse d'une bonne impression. */
const POINTS_PAR_MM = 1200 / 25.4;
const POLICE = "'Liberation Sans', Arial, Helvetica, sans-serif";

const pinceau = (largeur: number, hauteur: number, corps: number) => {
  const c = Object.assign(document.createElement("canvas"), { width: largeur, height: hauteur }).getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("Image indisponible sur ce navigateur.");
  c.font = `${corps}px ${POLICE}`;
  c.textBaseline = "alphabetic";
  return c;
};
const opacites = (c: CanvasRenderingContext2D) => { const { data } = c.getImageData(0, 0, c.canvas.width, c.canvas.height); return Uint8Array.from({ length: data.length / 4 }, (_, i) => data[i * 4 + 3]!); };

/** Caractères que l'appareil dessine comme un point de code sans dessin (U+0378, jamais attribué). */
export function caracteresSansDessin(texte: string): string[] {
  const c = pinceau(48, 48, 28);
  const dessin = (s: string) => { c.clearRect(0, 0, 48, 48); c.fillText(s, 8, 34); return opacites(c).join(); };
  const absent = dessin("\u0378");
  return [...new Set(texte)].filter((x) => !/[\p{White_Space}\p{Cf}\p{M}]/u.test(x) && x.codePointAt(0)! > 0x7e && dessin(x) === absent);
}

/** Ligne écrite dans le sens de la feuille, ou de droite à gauche si elle ne porte aucune lettre latine, grecque ou cyrillique. */
export const sensLigne = (texte: string): "ltr" | "rtl" =>
  /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(texte) && !/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u.test(texte) ? "rtl" : "ltr";

async function dessinerLigne({ texte, tailleMm, largeurMm }: LigneImage): Promise<ImageLigne> {
  const place = largeurMm * POINTS_PAR_MM;
  const mesurer = (corps: number) => { const c = pinceau(1, 1, corps); c.direction = sensLigne(texte); c.textAlign = "left"; return c.measureText(texte); };
  let corps = tailleMm * POINTS_PAR_MM, m = mesurer(corps);
  // Une ligne plus longue que sa place rétrécit : elle n'est jamais coupée.
  const avance = Math.max(m.width, m.actualBoundingBoxRight);
  if (avance > place) { corps *= place / avance; m = mesurer(corps); }
  const marge = 2;
  const debut = marge + Math.max(0, m.actualBoundingBoxLeft);
  const largeur = Math.ceil(debut + Math.max(m.width, m.actualBoundingBoxRight)) + marge, base = Math.ceil(m.actualBoundingBoxAscent) + marge, hauteur = base + Math.ceil(m.actualBoundingBoxDescent) + marge;
  const c = pinceau(largeur, hauteur, corps);
  c.direction = sensLigne(texte); c.textAlign = "left";
  c.fillText(texte, debut, base);
  const a = opacites(c), rangee = Math.ceil(largeur / 8), bits = new Uint8Array(rangee * hauteur).fill(0xff);
  a.forEach((v, i) => { if (v >= 128) { const x = i % largeur; bits[Math.floor(i / largeur) * rangee + (x >> 3)]! &= ~(0x80 >> (x & 7)); } });
  const donnees = new Uint8Array(await new Response(new Blob([bits]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  return { largeur, hauteur, base, pointsParMm: POINTS_PAR_MM, donnees };
}

/** Feuille PDF complète : les lignes demandées par le serveur y sont dessinées en images nettes. */
export async function ajouterLignesImages(pdf: Uint8Array<ArrayBuffer>, lignes: readonly LigneImage[]): Promise<Uint8Array<ArrayBuffer>> {
  if (!lignes.length) return pdf;
  const illisible = lignes.find((l) => caracteresSansDessin(l.texte).length > 0);
  if (illisible) throw new Error(`Cet appareil n'a pas de police pour écrire « ${illisible.texte} » dans le PDF. Choisissez le format SVG, qui garde ce texte.`);
  const complet = completerPdfFeuille(pdf, await Promise.all(lignes.map(dessinerLigne)));
  if (!complet) throw new Error("La feuille reçue ne peut pas être complétée : relancez l'export.");
  return complet as Uint8Array<ArrayBuffer>;
}
