/** Échantillon réellement lu, dans le repère métrique commun. Une lacune reste `null`. */
export interface EchantillonTerrain {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type GrilleTerrain = readonly (readonly (EchantillonTerrain | null)[])[];

export interface TuileTerrainDemandee {
  readonly colonne: number;
  readonly ligne: number;
  /** Nombre de cellules natives par maille intérieure. Le bord garde les points natifs. */
  readonly pas: number;
}

export interface DemandeTuilageTerrain {
  readonly cellulesParTuile: number;
  readonly tuiles: readonly TuileTerrainDemandee[];
}

export interface TuileTerrainMaillee extends TuileTerrainDemandee {
  /** Pour chaque sommet utilisé, indice dans la grille d'origine, rang par rang. */
  readonly echantillons: Uint32Array;
  /** Coordonnées xyz des échantillons retenus en précision native. */
  readonly positions: Float64Array;
  readonly indices: Uint32Array;
}

type MotifMaillageTerrain = "grille-invalide" | "plafond-points" | "tuilage-invalide";

export type ResultatTuilageTerrain =
  | { readonly ok: true; readonly tuiles: readonly TuileTerrainMaillee[] }
  | { readonly ok: false; readonly motif: MotifMaillageTerrain };

interface RectangleGrille {
  readonly gauche: number;
  readonly bas: number;
  readonly droite: number;
  readonly haut: number;
}

const positifEntier = (n: number) => Number.isSafeInteger(n) && n > 0;
const absent = (motif: MotifMaillageTerrain): ResultatTuilageTerrain => ({ ok: false, motif });

function maillerTuile(points: readonly (EchantillonTerrain | null)[], colonnes: number, rectangle: RectangleGrille, tuile: TuileTerrainDemandee): TuileTerrainMaillee {
  const echantillons: number[] = [];
  const positions: number[] = [];
  const indices: number[] = [];
  const sommets = new Map<number, number>();
  const indice = (x: number, y: number) => y * colonnes + x;

  function sens(a: number, b: number, c: number): number {
    const p = points[a], q = points[b], r = points[c];
    if (!p || !q || !r) return 0;
    const aire = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return Number.isFinite(aire) ? Math.sign(aire) : 0;
  }

  function sommet(i: number): number {
    const connu = sommets.get(i);
    if (connu !== undefined) return connu;
    const local = echantillons.length;
    const point = points[i]!;
    sommets.set(i, local);
    echantillons.push(i);
    positions.push(point.x, point.y, point.z);
    return local;
  }

  function triangle(a: number, b: number, c: number, sensAire: number): void {
    if (sensAire === 0) return;
    indices.push(sommet(a), sommet(sensAire > 0 ? b : c), sommet(sensAire > 0 ? c : b));
  }

  /** Diagonale native C3. Un triangle ne franchit aucune lacune. */
  function cellulesNatives({ gauche, bas, droite, haut }: RectangleGrille, lire: (a: number, b: number, c: number) => boolean): boolean {
    for (let y = bas; y < haut; y++) {
      for (let x = gauche; x < droite; x++) {
        const a = indice(x, y), b = a + 1, d = a + colonnes, c = d + 1;
        if (!lire(a, b, c) || !lire(a, c, d)) return false;
      }
    }
    return true;
  }

  /** Au niveau grossier, conserver tous les points natifs du périmètre, y compris le long d'un voisin fin. */
  function perimetre({ gauche, bas, droite, haut }: RectangleGrille): number[] {
    const bord: number[] = [];
    for (let x = gauche; x < droite; x++) bord.push(indice(x, bas));
    for (let y = bas; y < haut; y++) bord.push(indice(droite, y));
    for (let x = droite; x > gauche; x--) bord.push(indice(x, haut));
    for (let y = haut; y > bas; y--) bord.push(indice(gauche, y));
    return bord;
  }

  function mailleGrossiere(m: RectangleGrille): boolean {
    if (m.droite - m.gauche < 2 || m.haut - m.bas < 2) return false;
    const a = indice(m.gauche, m.bas);
    const orientation = sens(a, a + 1, a + colonnes + 1);
    // Une lacune, une inversion ou une maille native dégénérée conserve la triangulation à pleine résolution.
    if (!orientation || !cellulesNatives(m, (p, q, r) => sens(p, q, r) === orientation)) return false;
    const centre = indice(m.gauche + Math.floor((m.droite - m.gauche) / 2), m.bas + Math.floor((m.haut - m.bas) / 2));
    const bord = perimetre(m);
    const milieu = points[centre]!;
    const angles = bord.map((p) => Math.atan2(points[p]!.y - milieu.y, points[p]!.x - milieu.x));
    let tours = 0;
    for (let i = 0; i < bord.length; i++) {
      const j = (i + 1) % bord.length;
      if (sens(centre, bord[i]!, bord[j]!) !== orientation) return false;
      if ((angles[j]! - angles[i]!) * orientation < 0) tours++;
    }
    // Le périmètre fait un seul tour autour du centre. Un profil replié garde les mailles natives.
    if (tours !== 1) return false;
    bord.forEach((p, i) => triangle(centre, p, bord[(i + 1) % bord.length]!, orientation));
    return true;
  }

  // Le bord garde aussi un point lu isolé : le voisin peut avoir une face qui s'y appuie.
  for (const i of perimetre(rectangle)) if (points[i]) sommet(i);
  for (let y = rectangle.bas; y < rectangle.haut; y += tuile.pas) {
    for (let x = rectangle.gauche; x < rectangle.droite; x += tuile.pas) {
      const maille = { gauche: x, bas: y, droite: Math.min(x + tuile.pas, rectangle.droite), haut: Math.min(y + tuile.pas, rectangle.haut) };
      if (!mailleGrossiere(maille)) {
        cellulesNatives(maille, (a, b, c) => { triangle(a, b, c, sens(a, b, c)); return true; });
      }
    }
  }
  return {
    ...tuile,
    echantillons: new Uint32Array(echantillons),
    positions: new Float64Array(positions),
    indices: new Uint32Array(indices),
  };
}

/** Maillage indépendant du rendu et du planificateur. Toutes les tuiles se réfèrent à la même grille qualifiée. */
export function maillerTerrain(grille: GrilleTerrain, demande: DemandeTuilageTerrain, plafondPoints: number): ResultatTuilageTerrain {
  const colonnes = grille[0]?.length ?? 0;
  const lignes = grille.length;
  if (colonnes < 2 || lignes < 2) return absent("grille-invalide");
  if (!positifEntier(plafondPoints) || colonnes * lignes > plafondPoints) return absent("plafond-points");
  for (const rang of grille) {
    if (!Array.isArray(rang) || rang.length !== colonnes) return absent("grille-invalide");
    for (const p of rang) {
      if (p !== null && (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z))) return absent("grille-invalide");
    }
  }

  const taille = demande.cellulesParTuile;
  if (!positifEntier(taille)) return absent("tuilage-invalide");
  const nbColonnes = Math.ceil((colonnes - 1) / taille);
  const nbLignes = Math.ceil((lignes - 1) / taille);
  if (demande.tuiles.length > nbColonnes * nbLignes) return absent("tuilage-invalide");
  const deja = new Set<number>();
  for (const t of demande.tuiles) {
    if (!t || !Number.isSafeInteger(t.colonne) || t.colonne < 0 || t.colonne >= nbColonnes
      || !Number.isSafeInteger(t.ligne) || t.ligne < 0 || t.ligne >= nbLignes || !positifEntier(t.pas)) return absent("tuilage-invalide");
    const id = t.ligne * nbColonnes + t.colonne;
    if (deja.has(id)) return absent("tuilage-invalide");
    deja.add(id);
  }

  const points = grille.flat();
  return {
    ok: true,
    tuiles: demande.tuiles.map((t) => {
      const gauche = t.colonne * taille, bas = t.ligne * taille;
      return maillerTuile(points, colonnes, {
        gauche, bas, droite: Math.min(gauche + taille, colonnes - 1), haut: Math.min(bas + taille, lignes - 1),
      }, t);
    }),
  };
}
