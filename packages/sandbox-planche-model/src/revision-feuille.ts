/** Différence de deux éditions de la même feuille, exprimée en millimètres papier. */
export type CadreRevision = readonly [xMin: number, yMin: number, xMax: number, yMax: number];
export type EtatGraphiqueRevision = "existant" | "a-demolir" | "projete";
export interface MarqueRevision {
  /** Identité stable de l'objet dans une vue, indépendante de son ordre de rendu. */
  readonly id: string;
  readonly cadre: CadreRevision;
  /** Signature canonique de son dessin et de son texte, à fournir par le producteur du rendu. */
  readonly signature: string;
  readonly etat?: EtatGraphiqueRevision;
}
export interface InstantaneRevision {
  readonly feuille: string;
  readonly largeur: number;
  readonly hauteur: number;
  readonly marques: readonly MarqueRevision[];
}
export interface EcartRevision {
  readonly id: string;
  readonly genre: "ajout" | "suppression" | "modification";
  readonly avant: MarqueRevision | null;
  readonly apres: MarqueRevision | null;
}
export type ComparaisonRevision =
  | { readonly genre: "incomparable"; readonly cause: "feuille" | "format" | "instantane" }
  | { readonly genre: "compare"; readonly ecarts: readonly EcartRevision[] };

const positionValide = (c: CadreRevision) =>
  c.length === 4 && c.every(Number.isFinite) && c[0] <= c[2] && c[1] <= c[3];
function indexer(s: InstantaneRevision): Map<string, MarqueRevision> | null {
  const m = new Map<string, MarqueRevision>();
  for (const p of s.marques) {
    if (!p.id || !p.signature || m.has(p.id) || !positionValide(p.cadre)) return null;
    m.set(p.id, p);
  }
  return m;
}
export function comparerInstantanesRevision(a: InstantaneRevision, b: InstantaneRevision): ComparaisonRevision {
  if (!a.feuille || a.feuille !== b.feuille) return { genre: "incomparable", cause: "feuille" };
  if (![a.largeur, a.hauteur].every((n) => Number.isFinite(n) && n > 0) ||
      a.largeur !== b.largeur || a.hauteur !== b.hauteur) return { genre: "incomparable", cause: "format" };
  const avant = indexer(a);
  const apres = indexer(b);
  if (!avant || !apres) return { genre: "incomparable", cause: "instantane" };
  const ecarts: EcartRevision[] = [];
  for (const id of [...new Set([...avant.keys(), ...apres.keys()])].sort()) {
    const x = avant.get(id) ?? null;
    const y = apres.get(id) ?? null;
    if (x && y && x.signature === y.signature && x.etat === y.etat &&
        x.cadre.every((n, i) => n === y.cadre[i])) continue;
    ecarts.push({ id, genre: x ? y ? "modification" : "suppression" : "ajout", avant: x, apres: y });
  }
  return { genre: "compare", ecarts };
}

export interface NuageRevision {
  readonly id: string;
  readonly indice: string;
  readonly cadre: CadreRevision;
  readonly genre: EcartRevision["genre"];
}
/** Garde les deux emplacements d'un déplacement sans entourer une grande zone inchangée. */
export function cadrerNuagesRevision(
  ecarts: readonly EcartRevision[], indice: string, largeur: number, hauteur: number,
): NuageRevision[] {
  if (!indice.trim() || !Number.isFinite(largeur) || largeur <= 0 ||
      !Number.isFinite(hauteur) || hauteur <= 0) return [];
  const r: NuageRevision[] = [];
  for (const e of ecarts) {
    const cadres: CadreRevision[] = [];
    for (const m of [e.avant, e.apres]) {
      if (!m || !positionValide(m.cadre)) continue;
      const [x0, y0, x1, y1] = m.cadre;
      const c: CadreRevision = [Math.max(0, x0 - 2), Math.max(0, y0 - 2),
        Math.min(largeur, x1 + 2), Math.min(hauteur, y1 + 2)];
      if (!(c[2] > c[0] && c[3] > c[1])) continue;
      if (!cadres.some((precedent) => precedent.every((n, i) => n === c[i]))) cadres.push(c);
    }
    for (const [i, cadre] of cadres.entries()) r.push({ id: e.id + ":" + i, genre: e.genre, indice: indice.trim(), cadre });
  }
  return r;
}

/** Deux états temporels du moteur et un filtre des objets à démolir ; l'absence de statut n'est pas assignée à une phase. */
export type FiltreRevisionTravaux = "existant" | "demoli" | "construit";
export function visibleRevisionTravaux(etat: EtatGraphiqueRevision | undefined, filtre: FiltreRevisionTravaux): boolean {
  return filtre === "demoli" ? etat === "a-demolir"
    : filtre === "existant" ? etat === undefined || etat === "existant" || etat === "a-demolir"
    : etat === undefined || etat === "existant" || etat === "projete";
}
