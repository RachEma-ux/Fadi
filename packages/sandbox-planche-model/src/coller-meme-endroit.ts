/**
 * PL1-212 : « Coller au même endroit ». Les entités copiées retombent aux coordonnées du dessin où elles étaient au
 * moment de la copie, quel que soit le groupe ouvert, tourné ou étiré. Sans React ni DOM.
 */
import { contexteDuChemin } from "./cotes.js";
import { type Id, IDENTITE, type Matrice4, type Modele, collerDepuisInstantane, composer, inverserMatrice, isolerGroupesEdition } from "./geometrie-libre.js";
import { entitesCachees } from "./variantes-vue.js";

/** Ce que la copie a retenu : le dessin d'alors, les entités et le chemin du groupe ouvert (vide à la racine). */
export interface CopieGardee {
  readonly source: Modele;
  readonly ids: readonly Id[];
  readonly chemin: readonly Id[];
}
/**
 * « pose » : collé ; « par-dessus » : collé, un original est encore au même endroit ; « deja-la » : traits et faces déjà
 * présents, rien à créer ; « dans-lui-meme » : l'objet contiendrait le groupe ouvert ; « conflit » : la géométrie en
 * place devrait changer ; « absent » : la copie ou le groupe ouvert n'existe plus.
 */
export type IssueColle = "pose" | "par-dessus" | "deja-la" | "dans-lui-meme" | "conflit" | "absent";
export interface ResultatColle {
  readonly modele: Modele;
  readonly selection: readonly Id[];
  readonly issue: IssueColle;
}

const memeMatrice = (a: Matrice4, b: Matrice4): boolean => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 1e-6);

/** Vrai si une définition de `depart`, ou une définition qu'elle contient, est dans `cibles`. */
function contientDefinition(m: Modele, depart: readonly Id[], cibles: ReadonlySet<Id>): boolean {
  const vues = new Set<Id>(), pile = [...depart];
  while (pile.length) {
    const id = pile.pop()!;
    if (vues.has(id)) continue;
    if (cibles.has(id)) return true;
    vues.add(id);
    for (const o of Object.values(m.definitions[id]?.contenu.occurrences ?? {})) pile.push(o.definition);
  }
  return false;
}

/** Colle la copie aux mêmes coordonnées du dessin, dans le contexte au bout de `chemin` (racine si vide). */
export function collerAuMemeEndroit(m: Modele, copie: CopieGardee, chemin: readonly Id[] = []): ResultatColle {
  const refus = (issue: IssueColle): ResultatColle => ({ modele: m, selection: [], issue });
  const dans = chemin.at(-1), depuis = copie.chemin.at(-1);
  // Un groupe copié devient unique avant d'être modifié, comme pour toute autre opération.
  const base = dans === undefined ? m : isolerGroupesEdition(m, dans, chemin);
  const lu = contexteDuChemin(copie.source, copie.chemin), cible = contexteDuChemin(base, chemin);
  if (!lu || !cible || copie.ids.length === 0) return refus("absent");
  const inverse = cible.M ? inverserMatrice(cible.M) : IDENTITE;
  if (!inverse) return refus("absent");
  // Même place avant et après : l'identité exacte, sans arrondi.
  const memePlace = memeExact(lu.M ?? IDENTITE, cible.M ?? IDENTITE);
  const matrice = memePlace ? IDENTITE : composer(inverse, lu.M ?? IDENTITE);
  const occurrences = copie.ids.flatMap((id) => lu.contexte.occurrences[id] ?? []);
  const ouvertes = new Set<Id>();
  let c = base.racine;
  for (const id of chemin) {
    const definition = c.occurrences[id]!.definition;
    ouvertes.add(definition);
    c = base.definitions[definition]!.contenu;
  }
  const definitions = occurrences.map((o) => o.definition);
  if (contientDefinition(copie.source, definitions, ouvertes) || contientDefinition(base, definitions, ouvertes)) return refus("dans-lui-meme");

  // Un original caché par la variante active n'est pas « encore là ».
  const cachees = dans === undefined ? entitesCachees(base) : new Set<Id>();
  const enPlace = Object.values(cible.contexte.occurrences).filter((x) => !cachees.has(x.id));
  const dessus = occurrences.some((o) => enPlace.some((x) => x.definition === o.definition && memeMatrice(x.transformation, composer(matrice, o.transformation))));
  const r = collerDepuisInstantane(base, copie.source, copie.ids, { x: 0, y: 0, z: 0 }, dans === undefined ? {} : { dans }, { dans: depuis, matrice });
  if (r.selection.length) return { modele: r.modele, selection: r.selection, issue: dessus ? "par-dessus" : "pose" };
  const presentes = memePlace && copie.ids.every((id) => cible.contexte.sommets[id] || cible.contexte.aretes[id] || cible.contexte.faces[id] || cible.contexte.courbes[id]);
  return refus(presentes ? "deja-la" : "conflit");
}

function memeExact(a: Matrice4, b: Matrice4): boolean {
  return a.every((v, i) => v === b[i]);
}
