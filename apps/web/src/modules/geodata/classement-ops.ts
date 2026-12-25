/** Réglage des classes d'une couche et d'un calque d'étude (D-GD-61) : opérations pures, sans React ni réseau. */
import {
  calculerSeuils, canonique, CLASSES_MAX, classesDuReglage, couleursPalette, REGLAGE_ORIGINE,
  type Composition, type ReglageClasses, type StyleCouche, type ValeurIndicateur,
} from "@parcours/geodata-model";

type StyleThematique = Extract<StyleCouche, { mode: "thematique" }>;

/** Décimales des seuils : aucune à partir de 100, deux sinon, davantage si deux nombres voisins se liraient pareil. */
export function decimalesSeuils(seuils: readonly number[], presentes: readonly number[]): number {
  let d = seuils.every((s) => Math.abs(s) >= 100) ? 0 : 2;
  const min = presentes.reduce((m, x) => Math.min(m, x), Infinity), max = presentes.reduce((m, x) => Math.max(m, x), -Infinity);
  const nombres = [...new Set([...(min < max ? [min, max] : []), ...seuils])];
  while (d < 8 && new Set(nombres.map((x) => x.toFixed(d))).size < nombres.length) d++;
  return d;
}

/** Décimales des bornes d'un refus : assez pour que le nombre refusé se lise bien hors des bornes écrites. */
export function decimalesRefus([bas, haut]: readonly [number, number], valeur: number, decimales: number): number {
  let d = decimales;
  while (d < 8 && valeur > Number(bas.toFixed(d)) && valeur < Number(haut.toFixed(d))) d++;
  return d;
}

/** Oublie les pas des couches retirées : une couche ajoutée de nouveau repart sans historique. */
export function pasDesPresentes(m: ReadonlyMap<string, readonly PasClassement[]>, presentes: ReadonlySet<string>): ReadonlyMap<string, readonly PasClassement[]> {
  return [...m.keys()].every((id) => presentes.has(id)) ? m : new Map([...m].filter(([id]) => presentes.has(id)));
}

/** Réglage d'une couche ; le réglage d'origine n'est pas écrit, la carte redevient identique à ce qu'elle était. */
export function definirClassement(c: Composition, coucheId: string, r: ReglageClasses | undefined): Composition {
  const ecrit = r && canonique(r) !== canonique(REGLAGE_ORIGINE) ? r : undefined;
  return { ...c, couches: c.couches.map((k) => {
    if (k.coucheId !== coucheId) return k;
    const { classement: _c, ...reste } = k;
    return ecrit ? { ...reste, classement: ecrit } : reste;
  }) };
}

/** Pas d'historique d'une couche : le réglage d'avant et le geste qui l'a changé. */
export interface PasClassement { readonly avant: ReglageClasses | undefined; readonly geste: string | undefined }

/** Ajoute un pas ; un même geste continu (couleur que l'on fait glisser) n'en fait qu'un. Au plus 50 pas. */
export function retenirPas(h: readonly PasClassement[], avant: ReglageClasses | undefined, geste: string | undefined): PasClassement[] {
  if (geste !== undefined && h.at(-1)?.geste === geste) return [...h];
  return [...h, { avant, geste }].slice(-50);
}

/** Style d'un calque d'étude selon un réglage ; null sans classe possible. */
export function styleDuReglage(indicateurId: string, vs: readonly ValeurIndicateur[], r: ReglageClasses | undefined): StyleThematique | null {
  const c = classesDuReglage(vs, indicateurId, r);
  return c && { mode: "thematique", indicateurId, methode: c.methode, seuils: c.seuils, couleurs: c.couleurs, ...(r ? { palette: c.palette } : {}), ...(c.inverser ? { inverser: true as const } : {}) };
}

/** Réglage lu dans le style d'un calque d'étude ; undefined quand c'est celui d'origine. */
export function reglageDuStyle(s: StyleThematique, vs: readonly ValeurIndicateur[]): ReglageClasses | undefined {
  const n = s.seuils.length + 1, palette = s.palette ?? REGLAGE_ORIGINE.palette;
  // Le style garde les classes obtenues ; le nombre demandé pouvait être plus grand (valeurs qui se répètent).
  const demande = (methode: Exclude<StyleThematique["methode"], "manuel">) => {
    for (let c = n; c <= CLASSES_MAX; c++) if (canonique(calculerSeuils(vs, methode, c)) === canonique(s.seuils)) return c;
    return null;
  };
  let classes: number | null = null;
  if (s.methode !== "manuel") classes = s.methode === "quantiles" && canonique(calculerSeuils(vs, "quantiles", REGLAGE_ORIGINE.classes)) === canonique(s.seuils) ? REGLAGE_ORIGINE.classes : demande(s.methode);
  const base = { palette, ...(s.inverser ? { inverser: true as const } : {}), ...(canonique(couleursPalette(palette, n, s.inverser)) === canonique(s.couleurs) ? {} : { couleurs: s.couleurs }) };
  const r: ReglageClasses = s.methode === "manuel" || classes === null
    ? { methode: "manuel", classes: n, seuils: s.seuils, indicateurId: s.indicateurId, ...base } : { methode: s.methode, classes, ...base };
  return canonique(r) === canonique(REGLAGE_ORIGINE) ? undefined : r;
}
