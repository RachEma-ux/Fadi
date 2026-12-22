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

/** Contenants qui arrêtent la remontée : l'objet est dans un ouvrage. */
const OUVRAGES: ReadonlySet<string> = new Set(["IFCBUILDING", "IFCBUILDINGSTOREY"]);
/** Relations « contenant, contenus » : rang de chaque argument. */
const RELATIONS: Readonly<Record<string, readonly [number, number]>> = { IFCRELCONTAINEDINSPATIALSTRUCTURE: [5, 4], IFCRELAGGREGATES: [4, 5], IFCRELNESTS: [4, 5] };

/** Origine de chaque entité d'un fichier lu ; `refs` : numéros des entités citées par un argument (référence ou liste). */
export function origineIfcDe<A>(entites: ReadonlyMap<number, { readonly id: number; readonly type: string; readonly args: readonly A[] }>, refs: (a: A | undefined) => readonly number[]): (id: number) => OrigineIfc {
  const contenants = new Map<number, number[]>();
  for (const r of entites.values()) {
    const rangs = RELATIONS[r.type];
    if (!rangs) continue;
    for (const p of refs(r.args[rangs[0]])) for (const e of refs(r.args[rangs[1]])) contenants.set(e, [...(contenants.get(e) ?? []), p]);
  }
  return (id) => {
    const parents = new Set<string>(), vus = new Set<number>([id]), file = [id];
    let batiment = true;
    for (let n = file.pop(); n !== undefined; n = file.pop()) {
      const dessus = contenants.get(n) ?? [];
      if (!dessus.length) batiment = false;
      for (const p of dessus) {
        const type = entites.get(p)?.type;
        if (type !== undefined && OUVRAGES.has(type)) continue;
        parents.add(type ?? "");
        // Une boucle ne mène à aucun bâtiment.
        if (vus.has(p)) batiment = false;
        else { vus.add(p); file.push(p); }
      }
    }
    return { classe: entites.get(id)?.type ?? "", parents: [...parents], batiment };
  };
}
