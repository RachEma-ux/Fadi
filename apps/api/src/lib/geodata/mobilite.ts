// Studio 05, ASP-L08. Profil lu dans les propriétés publiées par le producteur : chaque objet du réseau est un arc
// orienté pour un mode. Plus court chemin (Dijkstra) en longueur géodésique des arcs ou en durée `duree_s` ; une
// extraction de plus de `limiteArcs` arcs est refusée en entier, jamais tronquée.
export type ModeAcces = "marche" | "velo" | "voiture" | "pmr";
export type MethodeAcces = "distance-reseau" | "temps-reseau";
export const limiteArcs = 2000;
export const champsEquipement = ["categorie", "portee_service"] as const;
export const champsReseau = ["noeud_depart", "noeud_arrivee", "mode"] as const;

export function calculerTrajet(arcs: Record<string, unknown>[], depart: string, arrivee: string, mode: ModeAcces, methode: MethodeAcces) {
  if (arcs.length > limiteArcs) return { motif: "reseau-trop-grand" } as const;
  const voisins = new Map<string, { destination: string; cout: number }[]>();
  const noeuds = new Set<string>();
  for (const arc of arcs) {
    if (arc.mode !== mode) continue;
    const a = arc.noeud_depart, b = arc.noeud_arrivee;
    const cout = methode === "temps-reseau" ? arc.duree_s : arc.metres;
    if (typeof a !== "string" || !a || typeof b !== "string" || !b || typeof cout !== "number" || !Number.isFinite(cout) || cout <= 0) {
      return { motif: "impedance-incomplete" } as const;
    }
    noeuds.add(a);
    noeuds.add(b);
    const liste = voisins.get(a) ?? [];
    liste.push({ destination: b, cout });
    voisins.set(a, liste);
  }
  if (!noeuds.has(depart) || !noeuds.has(arrivee)) return { motif: "acces-non-reference" } as const;
  const ouverts = new Map([[depart, 0]]);
  const traites = new Set<string>();
  while (ouverts.size) {
    let actuel = "", minimum = Infinity;
    for (const [id, cout] of ouverts) {
      if (cout < minimum) { actuel = id; minimum = cout; }
    }
    if (actuel === arrivee) return { valeur: minimum, unite: methode === "temps-reseau" ? "s" : "m" } as const;
    ouverts.delete(actuel);
    traites.add(actuel);
    for (const { destination, cout } of voisins.get(actuel) ?? []) {
      const candidat = minimum + cout;
      if (!traites.has(destination) && candidat < (ouverts.get(destination) ?? Infinity)) ouverts.set(destination, candidat);
    }
  }
  return { motif: "sans-chemin" } as const;
}
