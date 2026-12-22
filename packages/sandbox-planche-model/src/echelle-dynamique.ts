/**
 * (DC-0, 22 décembre 2026) Mise à l'échelle qui recalcule les composants dynamiques au lieu de les étirer. Sur un axe que
 * le composant sait recevoir (paramètre LenX, LenY ou LenZ), le facteur change sa longueur et l'échelle reste à 1 ; sur
 * un autre axe il est étiré, et un avis le dit. Seules les occurrences données changent : une définition employée ailleurs
 * est d'abord détachée. Une longueur que l'option refuse arrête tout le geste. Pur, comme le reste du paquet.
 */
import {
  type AttributLongueur, type ErreurDynamique, type LongueursDynamiques, ATTRIBUTS_LONGUEUR, aLongueurs, boiteDefinition, boucleDe, detacher, ErreurFormule,
  erreur, gesteNeuf, longueurRecue, nomDynamique, poserLongueurs, remplacerOccurrence, verifierNombre, ecrireLongueurs,
} from "./composants-dynamiques.js";
import { type ComposantDynamique, type Definition, type Id, type Matrice4, type Modele, type Occurrence, type OptionsEchelle, type Resultat, appliquer, contexte, inverserMatrice, mettreAEchelle, nombreOccurrences, rapportEntre } from "./geometrie-libre.js";
import { type Vec3, dot, len, v3 } from "./vecteur.js";

const COTES = ["x", "y", "z"] as const;
const TOL_AXES = 1e-7;
const colonne = (M: Matrice4, c: number): Vec3 => v3(M[c] as number, M[4 + c] as number, M[8 + c] as number);
const normes = (M: Matrice4): [number, number, number] => [len(colonne(M, 0)), len(colonne(M, 1)), len(colonne(M, 2))];
const egal = (a: number, b: number): boolean => Math.abs(a - b) <= TOL_AXES * Math.max(1, Math.abs(a), Math.abs(b));

/** Définition qui porte le contexte ouvert par `dans` (`null` : la racine). */
function porteur(m: Modele, dans: Id | undefined): Id | null {
  if (dans === undefined) return null;
  for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)]) {
    const o = c.occurrences[dans];
    if (o) return o.definition;
  }
  return null;
}
/** Un composant qui sait recevoir une longueur se trouve-t-il plus bas dans cette définition ? */
function contientRecepteur(m: Modele, definition: Id, vues = new Set<Id>()): boolean {
  if (vues.has(definition)) return false;
  vues.add(definition);
  return Object.values(m.definitions[definition]?.contenu.occurrences ?? {}).some((o) =>
    ATTRIBUTS_LONGUEUR.some((a) => longueurRecue(m.definitions[o.definition]?.dynamique, a) !== undefined) || contientRecepteur(m, o.definition, vues));
}

export interface OptionsEchelleDynamique extends OptionsEchelle {
  /**
   * Session partagée : la copie étirée prend toujours sa propre définition, même quand elle est la seule du composant. Un
   * autre participant peut annuler et ramener sa copie à la définition d'origine : elle doit y retrouver sa taille.
   */
  readonly enSession?: boolean;
}
export function mettreAEchelleDynamique(m: Modele, entites: readonly Id[], origine: Vec3, facteurs: Vec3 | number, o: OptionsEchelleDynamique = {}): Resultat & { readonly avis: readonly ErreurDynamique[] } {
  const brut = mettreAEchelle(m, entites, origine, facteurs, o);
  const avant = contexte(m, o.dans).occurrences;
  const ou = porteur(brut.modele, o.dans);
  const contenu = ou === null ? brut.modele.racine : (brut.modele.definitions[ou] as Definition).contenu;
  let modele = brut.modele;
  const avis: ErreurDynamique[] = [];
  const signaler = (e: ErreurDynamique): void => {
    if (!avis.some((x) => x.ou === e.ou && x.message === e.message)) avis.push(e);
  };
  interface Cible { readonly occurrence: Occurrence; readonly axes: readonly AttributLongueur[]; readonly longueurs: LongueursDynamiques; readonly tenue: Readonly<Partial<Record<AttributLongueur, true>>> }
  const groupes = new Map<string, { definition: Id; longueurs: LongueursDynamiques; cibles: Cible[] }>();
  for (const id of new Set(entites)) {
    const occ = contenu.occurrences[id];
    const def = occ ? modele.definitions[occ.definition] : undefined;
    if (!occ || !def) continue;
    const M = occ.transformation;
    const n = normes(M);
    const n0 = avant[id] ? normes(avant[id].transformation) : ([1, 1, 1] as const);
    if (n.every((x, k) => egal(x, n0[k] as number))) continue;
    const nom = occ.nom ?? nomDynamique(def);
    const axes = def.dynamique ? ATTRIBUTS_LONGUEUR.filter((a) => longueurRecue(def.dynamique, a) !== undefined) : [];
    if (!def.dynamique || axes.length === 0) {
      if (def.dynamique) signaler(erreur(nom, "etire", { attribut: ATTRIBUTS_LONGUEUR.filter((_, k) => !egal(n[k] as number, n0[k] as number)).join(", ") }));
      if (contientRecepteur(modele, def.id)) signaler(erreur(nom, "etire-contenu"));
      continue;
    }
    // Des axes que l'échelle a rendus obliques ne se réduisent pas à trois longueurs : l'objet reste étiré.
    const oblique = ([[0, 1], [0, 2], [1, 2]] as const).some(([a, b]) => Math.abs(dot(colonne(M, a), colonne(M, b))) > TOL_AXES * n[a] * n[b]);
    const boite = boiteDefinition(modele, def.id);
    const longueurs: LongueursDynamiques = {};
    const etires: AttributLongueur[] = [];
    const tenue: Partial<Record<AttributLongueur, true>> = {};
    ATTRIBUTS_LONGUEUR.forEach((a, k) => {
      const [avantAxe, apresAxe] = [n0[k] as number, n[k] as number];
      if (egal(avantAxe, apresAxe)) return;
      const v = longueurRecue(def.dynamique, a);
      if (v === undefined || oblique) {
        etires.push(a);
        return;
      }
      // Posé par « Ajuster à la face », l'objet est déjà à sa longueur malgré son échelle : seul le facteur compte.
      const juste = !egal(avantAxe, 1) && !!boite && egal((boite.max[COTES[k] as "x"] - boite.min[COTES[k] as "x"]) * avantAxe, v);
      if (juste) tenue[a] = true;
      longueurs[a] = v * (juste ? apresAxe / avantAxe : apresAxe);
    });
    if (etires.length) signaler(erreur(nom, oblique ? "etire-oblique" : "etire", oblique ? {} : { attribut: etires.join(", ") }));
    const voulus = ATTRIBUTS_LONGUEUR.filter((a) => longueurs[a] !== undefined);
    if (voulus.length === 0) continue;
    const cle = JSON.stringify([def.id, ATTRIBUTS_LONGUEUR.map((a) => (longueurs[a] === undefined ? null : Number((longueurs[a] as number).toFixed(7))))]);
    const g = groupes.get(cle) ?? { definition: def.id, longueurs, cibles: [] };
    g.cibles.push({ occurrence: occ, axes: voulus, longueurs, tenue });
    groupes.set(cle, g);
  }
  const separer = (g: { definition: Id; cibles: readonly Cible[] }): boolean => o.enSession === true || nombreOccurrences(modele, g.definition) > g.cibles.length;
  // Un geste trop lourd est refusé avant le premier recalcul.
  const demandes = [...groupes.values()].flatMap((g) => {
    const dyn = (modele.definitions[g.definition] as Definition).dynamique as ComposantDynamique;
    if (aLongueurs(dyn, g.longueurs) || boucleDe(modele, g.definition)) return [];
    try {
      return [{ definition: g.definition, dyn: ecrireLongueurs(modele, dyn, g.longueurs), neuf: separer(g) }];
    } catch {
      return []; // Longueur refusée par l'option : dite plus bas.
    }
  });
  try {
    verifierNombre(modele, demandes);
  } catch (e) {
    if (e instanceof ErreurFormule) throw new RangeError(e.message);
    throw e;
  }
  const geste = gesteNeuf();
  for (const g of groupes.values()) {
    const def = modele.definitions[g.definition] as Definition;
    const nom = nomDynamique(def);
    const boite = boiteDefinition(modele, g.definition);
    let cible = g.definition;
    try {
      const chaine = boucleDe(modele, g.definition);
      if (chaine) throw new ErreurFormule("boucle", { chaine });
      if (!aLongueurs(def.dynamique, g.longueurs)) {
        if (separer(g)) {
          const r = detacher(modele, g.definition);
          modele = r.modele;
          cible = r.definition;
        }
        const r = poserLongueurs(modele, cible, g.longueurs, geste);
        modele = r.modele;
        for (const e of r.erreurs) signaler({ ...e, ou: `${nom} · ${e.ou}` });
      }
    } catch (e) {
      // Longueur refusée par l'option, ou limite du geste : rien n'est modifié.
      if (e instanceof ErreurFormule) throw new RangeError(`${nom} : ${e.message}`);
      throw e;
    }
    const apres = boiteDefinition(modele, cible);
    for (const c of g.cibles) modele = remplacerOccurrence(modele, ou, c.occurrence.id, (x) => ({ ...x, definition: cible, transformation: reposer(c, origine, boite, apres) }));
  }
  return groupes.size ? { modele, rapport: rapportEntre(m, modele), avis } : { ...brut, avis };

  /** Axes reçus ramenés à l'échelle 1, l'ancrage du geste gardé : son rang dans la boîte de l'objet ne change pas. */
  function reposer(c: Cible, ancre: Vec3, b0: ReturnType<typeof boiteDefinition>, b1: ReturnType<typeof boiteDefinition>): Matrice4 {
    const M = c.occurrence.transformation;
    const n = normes(M);
    const r = [...M] as unknown as number[];
    const inverse = inverserMatrice(M);
    const q = inverse ? { ...appliquer(inverse, ancre) } : { x: 0, y: 0, z: 0 };
    for (const a of c.axes) {
      const k = ATTRIBUTS_LONGUEUR.indexOf(a);
      const cote = COTES[k] as "x" | "y" | "z";
      const l1 = b1 ? b1.max[cote] - b1.min[cote] : 0;
      const ech = c.tenue[a] && l1 > 1e-9 ? (c.longueurs[a] as number) / l1 : 1;
      for (const l of [0, 4, 8]) r[l + k] = ((M[l + k] as number) / (n[k] as number)) * ech;
      const l0 = b0 ? b0.max[cote] - b0.min[cote] : 0;
      if (b0 && b1 && l0 > 1e-9) q[cote] = b1.min[cote] + ((q[cote] - b0.min[cote]) / l0) * l1;
    }
    r[3] = r[7] = r[11] = 0;
    const p = appliquer(r as unknown as Matrice4, q);
    r[3] = ancre.x - p.x;
    r[7] = ancre.y - p.y;
    r[11] = ancre.z - p.z;
    return r as unknown as Matrice4;
  }
}

/** Phrase d'un avis, pour les outils : l'objet, puis ce qui lui arrive. */
export const phraseAvis = (e: ErreurDynamique): string => `${e.ou} : ${e.message}`;
