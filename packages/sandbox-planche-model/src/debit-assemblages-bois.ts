/**
 * F08.10 · Assemblages dans la liste de débit : lignes, tourillons à prévoir et CSV. Pur.
 * Aucune référence de tourillon n'est supposée ; la résistance reste « non évaluée ».
 */
import { type TypeAssemblageBois, champsRequis } from "./assemblages-bois-calcul.js";
import { type AssemblageBois, assemblagesBois } from "./assemblages-bois.js";
import type { Contexte, Id, Modele, Occurrence } from "./geometrie-libre.js";
import { modeleCompte } from "./variantes-vue.js";

export type UsinageCompte = { readonly genre: "tenon" | "mortaise" | "queue" | "logement" | "entaille" | "percage"; readonly nombre: number };

export interface LigneAssemblageBois extends AssemblageBois {
  /** A1, A2… dans l'ordre de création. */
  readonly repere: string;
  /** Repère de la pièce, sinon son nom. */
  readonly pieceA: string;
  readonly pieceB: string;
  readonly usinages: readonly UsinageCompte[];
}

const USINAGES: Readonly<Record<TypeAssemblageBois, (n: number) => readonly UsinageCompte[]>> = {
  tenon: () => [{ genre: "tenon", nombre: 1 }, { genre: "mortaise", nombre: 1 }],
  aronde: (n) => [{ genre: "queue", nombre: n }, { genre: "logement", nombre: n }],
  "mi-bois": () => [{ genre: "entaille", nombre: 2 }],
  tourillons: (n) => [{ genre: "percage", nombre: 2 * n }],
};

const racineId = (id: string): string => id.split("~")[0]!;

/**
 * Lignes des assemblages de la base et de la variante active ; le repère reste celui de tout le dessin, il ne change pas
 * avec la variante. `toutes` : aussi les autres variantes (avis de suppression). Portée « sélection » : ceux dont une pièce est sous les occurrences de la racine données. */
export function listeAssemblagesBois(m: Modele, o: { readonly portee: "tout" | "selection"; readonly selection?: readonly Id[]; readonly toutes?: boolean } = { portee: "tout" }): LigneAssemblageBois[] {
  const dessin = m;
  if (!o.toutes) m = modeleCompte(m);
  const reperes = m === dessin ? null : assemblagesBois(dessin);
  const rang = (x: AssemblageBois, i: number): number => {
    const j = reperes?.findIndex((y) => racineId(y.id) === racineId(x.id) && [...y.a, ...y.b].includes(x.a[0] ?? x.b[0]!)) ?? i;
    return (j < 0 ? i : j) + 1;
  };
  const parDefinition = new Map<Id, Occurrence[]>();
  const visiter = (c: Contexte): void => {
    for (const x of Object.values(c.occurrences)) parDefinition.set(x.definition, [...(parDefinition.get(x.definition) ?? []), x]);
  };
  visiter(m.racine);
  for (const d of Object.values(m.definitions)) visiter(d.contenu);
  let dedans: Set<Id> | null = null;
  if (o.portee === "selection") {
    dedans = new Set();
    const descendre = (x: Occurrence | undefined): void => {
      if (!x || dedans!.has(x.definition)) return;
      dedans!.add(x.definition);
      Object.values(m.definitions[x.definition]?.contenu.occurrences ?? {}).forEach(descendre);
    };
    for (const id of o.selection ?? []) descendre(m.racine.occurrences[id]);
  }
  const nom = (defs: readonly Id[]): string => [...new Set(defs.flatMap((d) => (parDefinition.get(d) ?? []).map((x) => x.repere ?? ((x.nom ?? "").trim() || m.definitions[d]?.piece?.designation || m.definitions[d]?.nom || d))))]
    .sort((x, y) => x.localeCompare(y, "fr", { numeric: true })).join(", ");
  return assemblagesBois(m)
    .map((x, i): LigneAssemblageBois => ({ ...x, repere: `A${rang(x, i)}`, pieceA: nom(x.a), pieceB: nom(x.b), usinages: USINAGES[x.type](x.parametres["nombre"] ?? 1) }))
    .filter((x) => !dedans || [...x.a, ...x.b].some((d) => dedans!.has(d)));
}

/** Tourillons à prévoir, par diamètre et longueur (m) : comptés, sans référence. */
export function tourillonsAPrevoir(lignes: readonly LigneAssemblageBois[]): { readonly diametre: number; readonly longueur: number; readonly nombre: number }[] {
  const r = new Map<string, { diametre: number; longueur: number; nombre: number }>();
  for (const l of lignes) if (l.type === "tourillons") {
    const { diametre = 0, longueur = 0, nombre = 0 } = l.parametres;
    const k = `${Math.round(diametre * 1e7)}|${Math.round(longueur * 1e7)}`;
    const t = r.get(k) ?? { diametre, longueur, nombre: 0 };
    t.nombre += nombre * l.nombre;
    r.set(k, t);
  }
  return [...r.values()].filter((t) => t.nombre > 0).sort((a, b) => a.diametre - b.diametre || a.longueur - b.longueur);
}

export const NOMS_TYPES_ASSEMBLAGE: Readonly<Record<TypeAssemblageBois, string>> = { tenon: "Tenon-mortaise", aronde: "Queue d'aronde", "mi-bois": "Mi-bois", tourillons: "Tourillons" };
const NOMS_USINAGES: Readonly<Record<UsinageCompte["genre"], readonly [string, string]>> = {
  tenon: ["tenon", "tenons"], mortaise: ["mortaise", "mortaises"], queue: ["queue", "queues"], logement: ["logement", "logements"], entaille: ["entaille", "entailles"], percage: ["perçage", "perçages"],
};
const COLONNES = [
  ["nombre", "Nombre"], ["epaisseur", "Épaisseur (mm)"], ["largeur", "Largeur (mm)"], ["longueur", "Longueur (mm)"], ["decalage", "Décalage (mm)"], ["angle", "Angle (°)"],
  ["profondeur", "Profondeur (mm)"], ["diametre", "Diamètre (mm)"], ["entraxe", "Entraxe (mm)"], ["jeu", "Jeu par face (mm)"], ["fond", "Jeu en fond (mm)"],
] as const;

const cellule = (v: string): string => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** Millimètres au centième, point décimal, comme les autres exports de débit. */
const mm = (x: number): string => String(Math.round(x * 1e5) / 100);

/** CSV des assemblages : BOM, séparateur « ; », point décimal ; une cote sans objet pour le type reste vide. */
export function csvAssemblagesBois(lignes: readonly LigneAssemblageBois[]): string {
  const entete = ["Repère", "Type", "Première pièce", "Seconde pièce", "Quantité", ...COLONNES.map((c) => c[1]), "Usinages", "Résistance", "Remarque"];
  const corps = lignes.map((l) => {
    const unites = new Map(champsRequis(l.type, l.parametres).map((c) => [c.cle, c.unite]));
    const cotes = COLONNES.map(([cle]) => (unites.has(cle) ? (unites.get(cle) === "longueur" ? mm(l.parametres[cle] as number) : String(l.parametres[cle])) : ""));
    const remarque = [l.seules ? `${l.seules} pièce(s) usinée(s) sans vis-à-vis` : "", l.deplace ? "pièces déplacées depuis l'assemblage" : ""].filter(Boolean).join(", ");
    return [l.repere, NOMS_TYPES_ASSEMBLAGE[l.type], l.pieceA, l.pieceB, String(l.nombre), ...cotes, l.usinages.map((u) => `${u.nombre} ${NOMS_USINAGES[u.genre][u.nombre > 1 ? 1 : 0]}`).join(", "), "non évalué", remarque];
  });
  return "\ufeff" + [entete, ...corps].map((l) => l.map(cellule).join(";")).join("\r\n") + "\r\n";
}
