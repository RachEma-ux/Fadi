/**
 * Repères de niveau de la vue (nom et altitude) : quand deux repères se gênent, la pile s'écarte et un trait relie chaque
 * repère au coin de son niveau ; très loin, il reste le premier, « N niveaux » et le dernier. Pur : ni DOM, ni three.js.
 *
 * Deux temps : `placerReperes` suit la caméra à chaque image, sans saut ; `choisirPile` (côté, ordre, repli) n'est refait
 * qu'une fois le geste fini, avec un seuil plus large au retour qu'à l'aller.
 */
export type Point2 = { readonly x: number; readonly y: number };

/** Repère d'un niveau : les coins de son plan à l'écran (le premier porte l'étiquette au repos) et la taille de l'étiquette. */
export interface RepereNiveau {
  readonly coins: readonly (Point2 | null)[];
  readonly l: number;
  readonly h: number;
}

/** Partie de la vue que les panneaux laissent libre (px). */
export interface ZoneReperes {
  readonly largeur: number;
  readonly hauteur: number;
  readonly gauche: number;
  readonly droite: number;
}

/** `gauche` / `droite` du dessin, ou `dessus` quand aucun côté n'a la place. `coin` : coin du plan que rejoint le trait. */
export interface PileReperes {
  readonly cote: "gauche" | "droite" | "dessus";
  readonly coin: number;
  /** Vue par dessous : le niveau le plus bas est en haut de l'écran. */
  readonly inverse: boolean;
  readonly replie: boolean;
}

/** Place d'un repère (coin haut gauche, px) ; `rang` : son rang dans la liste reçue, `null` pour « N niveaux ». */
export interface PlaceRepere {
  readonly rang: number | null;
  readonly x: number;
  readonly y: number;
  readonly trait: readonly Point2[] | null;
}

/** Blanc entre deux repères, recul des repères par rapport au dessin (px). */
const ECART = 3;
const RECUL = 20;
/** Gêne (px) à partir de laquelle la pile est entièrement sortie du dessin ; en dessous, elle en sort peu à peu. */
const GENE_PLEINE = 16;
/** La pile se replie quand ses points tiennent dans cette part de sa hauteur ; elle se rouvre au second seuil. */
const REPLI = 0.2;
const REOUVERTURE = 0.28;
/** Place en moins tolérée avant de quitter un côté déjà choisi (px). */
const TENUE = 12;
/** Un seul niveau entre le premier et le dernier se montre : rien à replier en dessous de quatre. */
export const REPLI_MIN = 4;

/** Écarte des boîtes empilées dans l'ordre reçu, au plus près de leur place voulue (moindres carrés, blocs fusionnés). */
export function empiler(voulus: readonly number[], hauteurs: readonly number[]): number[] {
  const blocs: { debut: number; n: number; somme: number; h: number }[] = [];
  voulus.forEach((v, i) => {
    let b = { debut: i, n: 1, somme: v, h: hauteurs[i]! + ECART };
    for (let a = blocs.at(-1); a && a.somme / a.n + a.h > b.somme / b.n; a = blocs.at(-1)) {
      blocs.pop();
      b = { debut: a.debut, n: a.n + b.n, somme: a.somme + b.somme - b.n * a.h, h: a.h + b.h };
    }
    blocs.push(b);
  });
  return blocs.flatMap((b) => {
    let y = b.somme / b.n;
    return Array.from({ length: b.n }, (_, k) => {
      const place = y;
      y += hauteurs[b.debut + k]! + ECART;
      return place;
    });
  });
}

const entre = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Côté, ordre et repli de la pile ; `avant` : le choix en cours, gardé tant qu'il tient. Repères du plus haut au plus bas. */
export function choisirPile(reperes: readonly RepereNiveau[], zone: ZoneReperes, avant: PileReperes | null): PileReperes {
  const hauts = reperes.map((r) => r.coins[0]?.y).filter((y) => y !== undefined);
  const pente = hauts.length > 1 ? hauts.at(-1)! - hauts[0]! : 0;
  const besoin = reperes.reduce((s, r) => s + r.h + ECART, 0);
  const replie = reperes.length >= REPLI_MIN && (Math.abs(pente) < besoin * (avant?.replie ? REOUVERTURE : REPLI) || besoin > zone.hauteur);
  const inverse = Math.abs(pente) < 4 ? avant?.inverse ?? false : pente < 0;
  const l = Math.max(0, ...reperes.map((r) => r.l));
  let [gauche, droite] = [{ x: Infinity, coin: 0 }, { x: -Infinity, coin: 0 }];
  for (const r of reperes) r.coins.forEach((c, coin) => {
    if (c && c.x < gauche.x) gauche = { x: c.x, coin };
    if (c && c.x > droite.x) droite = { x: c.x, coin };
  });
  const tient = (cote: PileReperes["cote"], place: number) => place + (avant?.cote === cote ? TENUE : 0) >= l + RECUL;
  if (tient("gauche", gauche.x - zone.gauche)) return { cote: "gauche", coin: gauche.coin, inverse, replie };
  if (tient("droite", zone.largeur - zone.droite - droite.x)) return { cote: "droite", coin: droite.coin, inverse, replie };
  return { cote: "dessus", coin: 0, inverse, replie };
}

/**
 * Place des repères pour cette image. Sans gêne, chacun reste sur le coin de son niveau, comme sans pile. `bouton` : taille
 * de « N niveaux », rendu seulement si la pile est repliée et n'est pas `ouvert`e. `force` : 0 sans gêne, 1 pile sortie.
 */
export function placerReperes(reperes: readonly RepereNiveau[], pile: PileReperes, zone: ZoneReperes, bouton: { readonly l: number; readonly h: number }, ouvert: boolean): { readonly places: PlaceRepere[]; readonly force: number } {
  type Ligne = { rang: number | null; repos: Point2; ancre: Point2; l: number; h: number };
  // Coin passé sous la palette de gauche : le repère glisse le long de son niveau pour rester lisible, tant que le niveau se voit.
  const aRepos = (r: RepereNiveau, coin: Point2): Point2 => {
    if (coin.x >= zone.gauche) return coin;
    const bout = Math.max(...r.coins.map((c) => c?.x ?? -Infinity));
    return { x: Math.max(coin.x, Math.min(zone.gauche, bout - r.l)), y: coin.y };
  };
  const lignes: Ligne[] = reperes.flatMap((r, rang) => {
    const ancre = r.coins[pile.coin] ?? r.coins[0];
    return ancre ? [{ rang, repos: aRepos(r, r.coins[0] ?? ancre), ancre, l: r.l, h: r.h }] : [];
  });
  if (pile.inverse) lignes.reverse();
  const reduite = pile.replie && !ouvert && lignes.length >= REPLI_MIN;
  if (reduite) {
    const milieu = lignes.slice(1, -1);
    const centre = (de: "repos" | "ancre"): Point2 => ({ x: milieu.reduce((s, m) => s + m[de].x, 0) / milieu.length, y: milieu.reduce((s, m) => s + m[de].y, 0) / milieu.length });
    lignes.splice(1, milieu.length, { rang: null, repos: centre("repos"), ancre: centre("ancre"), ...bouton });
  }
  if (lignes.length === 0) return { places: [], force: 0 };
  const hauteurs = lignes.map((x) => x.h);
  const repos = lignes.map((x) => x.repos.y - x.h);
  const gene = Math.max(...empiler(repos, hauteurs).map((y, i) => Math.abs(y - repos[i]!)));
  const force = pile.replie ? 1 : Math.min(1, gene / GENE_PLEINE);
  const tops = empiler(lignes.map((x, i) => entre(repos[i]!, x.ancre.y - x.h / 2, force)), hauteurs);
  if (pile.replie) {
    // Pile longue ouverte près d'un bord : ramenée dans la vue, le haut d'abord.
    const bas = tops.at(-1)! + hauteurs.at(-1)! - (zone.hauteur - 4);
    const decalage = Math.max(4 - tops[0]!, Math.min(0, -bas));
    for (let i = 0; i < tops.length; i++) tops[i]! += decalage;
  }
  const l = Math.max(...lignes.map((x) => x.l));
  const colonne = pile.cote === "gauche"
    ? Math.max(zone.gauche, Math.min(...lignes.map((x) => x.ancre.x)) - RECUL - l)
    : Math.max(zone.gauche, Math.min(Math.max(...lignes.map((x) => x.ancre.x)) + RECUL, zone.largeur - zone.droite - l));
  const xs = lignes.map((x) => entre(x.repos.x, colonne, force));
  const coude = Math.max(...lignes.map((x, i) => xs[i]! + x.l)) + 4;
  const places = lignes.map((x, i): PlaceRepere => {
    const y = tops[i]!;
    if (force === 0 || x.rang === null) return { rang: x.rang, x: xs[i]!, y, trait: null };
    const milieu = y + x.h / 2;
    const trait = pile.cote === "gauche" ? [{ x: xs[i]! + x.l, y: milieu }, { x: coude, y: milieu }, x.ancre] : [{ x: xs[i]!, y: milieu }, { x: xs[i]! - 6, y: milieu }, x.ancre];
    return { rang: x.rang, x: xs[i]!, y, trait };
  });
  return { places, force };
}
