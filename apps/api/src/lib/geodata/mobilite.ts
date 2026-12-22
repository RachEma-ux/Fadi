import type { Executeur } from "./acces.js";
import { CHEMIN_REGISTRE_SOURCES } from "./registre-sources.js";

const reseau = "Graphe orienté par mode, restrictions, durées et couverture vérifiées";
const horaires = "Courses datées, arrêts reliés au graphe, calendrier et correspondances vérifiés";
const produits = new Map([
  ["MA-ROAD", reseau], ["GL-OSM", reseau],
  ["MA-RAIL", horaires], ["MA-TRANSIT", horaires], ["GL-MOBILITY", horaires],
]);

interface Candidat {
  id: string;
  empreinte: string;
  statut: string;
  couverture: string;
  droits: Record<string, string>;
}

/** Le registre décrit des pistes. Aucune entrée ne vaut décision sur une version routable. */
export async function blocagesMobilite(ex: Executeur) {
  const { rows } = await ex.query<Candidat>(`
    SELECT s.id, f.empreinte, s.statut, s.couverture_effective AS couverture, s.droits
    FROM geodata_registre_sources s
    JOIN geodata_fichiers f ON f.empreinte = s.empreinte_registre
    WHERE s.id = ANY($1::text[]) AND s.retire_le IS NULL
      AND f.chemin = $2 AND f.role = 'registre' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte`, [[...produits.keys()], CHEMIN_REGISTRE_SOURCES]);
  const candidats = new Map(rows.map(c => [c.id, c]));
  return Array.from(produits, ([id, piece]) => {
    const preuve = candidats.get(id) ?? null;
    return {
      id, preuve, etat: "blocage qualifié", valeur: null,
      motif: preuve ? "Version de mobilité et droits par usage à qualifier" : "Fiche active et archive vérifiable manquantes",
      piece,
    } as const;
  });
}

export interface Liaison {
  de: string;
  vers: string;
  duree: number | null;
  /** Départ unique en secondes Unix. Champ absent pour un arc disponible en continu. */
  depart?: number;
}

interface Passage { noeud: string; instant: number }
const entier = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const identifiant = (s: string) => typeof s === "string" && s.length > 0 && s.trim() === s;

/** Étalon interne, sans publication. Durées et budget en secondes. Les services sont
 * déjà développés par date. Les transferts doivent être des arcs explicites.
 * Dijkstra FIFO avec attente possible, une entrée par amélioration dans le tas min. */
export function isochroneNoeuds(arcs: readonly Liaison[], origine: string, depart: number, budget: number) {
  const limite = depart + budget;
  if (!entier(depart) || !entier(budget) || !entier(limite) || !identifiant(origine)) return null;
  const sorties = new Map<string, Liaison[]>();
  for (const arc of arcs) {
    if (!identifiant(arc.de) || !identifiant(arc.vers) || !entier(arc.duree) ||
        ("depart" in arc && !entier(arc.depart))) return null;
    if (!sorties.has(arc.de)) sorties.set(arc.de, []);
    sorties.get(arc.de)!.push(arc);
  }
  if (!sorties.has(origine) && !arcs.some(a => a.vers === origine)) return null;
  const meilleurs = new Map([[origine, depart]]);
  const file: Passage[] = [{ noeud: origine, instant: depart }];
  const accessibles = new Map<string, number>();
  while (file.length) {
    const { noeud, instant } = retirerMinimum(file);
    if (meilleurs.get(noeud) !== instant) continue;
    accessibles.set(noeud, instant - depart);
    for (const arc of sorties.get(noeud) ?? []) {
      const debut = arc.depart ?? instant;
      if (debut < instant || arc.duree! > limite - debut) continue;
      const fin = debut + arc.duree!;
      if (fin >= (meilleurs.get(arc.vers) ?? Infinity)) continue;
      meilleurs.set(arc.vers, fin);
      let i = file.length;
      while (i > 0) {
        const parent = Math.floor((i - 1) / 2);
        if (file[parent]!.instant <= fin) break;
        file[i] = file[parent]!;
        i = parent;
      }
      file[i] = { noeud: arc.vers, instant: fin };
    }
  }
  return accessibles;
}

function retirerMinimum(file: Passage[]): Passage {
  const premier = file[0]!;
  const dernier = file.pop()!;
  if (file.length) {
    let i = 0;
    while (2 * i + 1 < file.length) {
      let enfant = 2 * i + 1;
      if (enfant + 1 < file.length && file[enfant + 1]!.instant < file[enfant]!.instant) enfant++;
      if (dernier.instant <= file[enfant]!.instant) break;
      file[i] = file[enfant]!;
      i = enfant;
    }
    file[i] = dernier;
  }
  return premier;
}
