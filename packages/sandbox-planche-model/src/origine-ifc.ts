/**
 * Origine IFC d'un objet importé (IP-1b, contre-revue du 22 décembre 2026) : la classe lue dans le fichier et ce qui le
 * contient, de proche en proche, jusqu'au bâtiment. Un terrain rangé dans un `IfcSite` peut porter la classe d'une dalle :
 * seule la place dans l'arbre du fichier le dit. Les deux imports IFC écrivent cette origine sur la définition
 * (`donnees.ifc.origine`) ; elle suit l'objet renommé, reclassé, copié ou groupé.
 */
export interface OrigineIfc {
  /** Classe du fichier, en capitales STEP (`IFCSLAB`). */
  readonly classe: string;
  /** Classes de ses contenants avant le bâtiment, en capitales STEP, sans doublon. */
  readonly parents: readonly string[];
  /** Toutes les chaînes de contenance mènent à un bâtiment ou à un étage. */
  readonly batiment: boolean;
  /** Empreinte des faces posées par l'import, écrite à sa fin (`scellerImportIfc`). */
  readonly faces?: string;
}

/** Jeu de propriétés des crédits du relief : posé sur le site et sur chaque objet exporté qui montre ce relief. */
export const JEU_CREDITS_RELIEF = "Fadi_CreditsRelief";

/** Contenants qui arrêtent la remontée : l'objet est dans un ouvrage. */
const OUVRAGES: ReadonlySet<string> = new Set(["IFCBUILDING", "IFCBUILDINGSTOREY"]);
/** Relations « contenant, contenus » : rang de chaque argument. */
const RELATIONS: Readonly<Record<string, readonly [number, number]>> = { IFCRELCONTAINEDINSPATIALSTRUCTURE: [5, 4], IFCRELAGGREGATES: [4, 5], IFCRELNESTS: [4, 5] };

/** Classes de contenants gardées pour un objet : un fichier réel en compte moins de dix. Au-delà, l'objet reste à vérifier. */
const PARENTS_MAX = 64;
/** Ce que vaut la remontée depuis un contenant, ou depuis une boucle de contenants (tous la partagent). */
interface Remontee { readonly parents: ReadonlySet<string>; readonly batiment: boolean }

/**
 * Origine de chaque entité d'un fichier lu ; `refs` : numéros des entités citées par un argument (référence ou liste).
 * Chaque contenant n'est remonté qu'une fois : le temps suit la taille du fichier, même piégé (longue suite d'ensembles
 * imbriqués, boucles, contenants croisés).
 */
export function origineIfcDe<A>(entites: ReadonlyMap<number, { readonly id: number; readonly type: string; readonly args: readonly A[] }>, refs: (a: A | undefined) => readonly number[]): (id: number) => OrigineIfc {
  const contenants = new Map<number, number[]>();
  for (const r of entites.values()) {
    const rangs = RELATIONS[r.type];
    if (!rangs) continue;
    // Une relation n'a qu'un contenant ; une liste est un fichier faux : la relation elle-même en tient lieu, sans bâtiment.
    const dessus = refs(r.args[rangs[0]]);
    if (!dessus.length) continue;
    const p = dessus.length === 1 ? dessus[0]! : r.id;
    for (const e of refs(r.args[rangs[1]])) { const l = contenants.get(e); if (l) l.push(p); else contenants.set(e, [p]); }
  }
  const typeDe = (n: number): string => entites.get(n)?.type ?? "";
  const dessusDe = (n: number): readonly number[] => contenants.get(n) ?? [];
  const connues = new Map<number, Remontee>();

  /** Remontée d'un groupe d'entités qui se contiennent l'une l'autre (une seule, presque toujours) ; ses contenants sont connus. */
  const relever = (groupe: readonly number[]): Remontee => {
    const membres = new Set(groupe), parents = new Set<string>();
    let batiment = true;
    const ajouter = (t: string): void => { if (parents.size < PARENTS_MAX) parents.add(t); else if (!parents.has(t)) batiment = false; };
    for (const n of groupe) {
      if (!dessusDe(n).length) batiment = false;
      for (const p of dessusDe(n)) {
        const type = typeDe(p);
        if (OUVRAGES.has(type)) continue;
        ajouter(type);
        // Une boucle ne mène à aucun bâtiment.
        if (membres.has(p)) { batiment = false; continue; }
        const r = connues.get(p)!;
        if (!r.batiment) batiment = false;
        for (const t of r.parents) ajouter(t);
      }
    }
    return { parents, batiment };
  };

  /** Parcours en profondeur sans récursion (algorithme de Tarjan) : un groupe est relevé après tous ses contenants. */
  const remonter = (depart: number): Remontee => {
    const rang = new Map<number, number>(), bas = new Map<number, number>(), attente: number[] = [], enAttente = new Set<number>();
    const pile: { readonly n: number; suivant: number }[] = [];
    const ouvrir = (n: number): void => { rang.set(n, rang.size); bas.set(n, rang.get(n)!); attente.push(n); enAttente.add(n); pile.push({ n, suivant: 0 }); };
    ouvrir(depart);
    while (pile.length) {
      const c = pile[pile.length - 1]!, dessus = dessusDe(c.n);
      if (c.suivant < dessus.length) {
        const p = dessus[c.suivant++]!;
        if (connues.has(p) || OUVRAGES.has(typeDe(p))) continue;
        if (!rang.has(p)) ouvrir(p);
        else if (enAttente.has(p)) bas.set(c.n, Math.min(bas.get(c.n)!, rang.get(p)!));
        continue;
      }
      pile.pop();
      const dessous = pile[pile.length - 1];
      if (dessous) bas.set(dessous.n, Math.min(bas.get(dessous.n)!, bas.get(c.n)!));
      if (bas.get(c.n) !== rang.get(c.n)) continue;
      const groupe = attente.splice(attente.lastIndexOf(c.n));
      for (const n of groupe) enAttente.delete(n);
      const r = relever(groupe);
      for (const n of groupe) connues.set(n, r);
    }
    return connues.get(depart)!;
  };

  return (id) => {
    const { parents, batiment } = connues.get(id) ?? remonter(id);
    return { classe: typeDe(id), parents: [...parents], batiment };
  };
}
