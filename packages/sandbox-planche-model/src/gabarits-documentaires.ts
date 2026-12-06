/** C2 D7. La feuille et ses fenêtres restent natives ; le gabarit n'est qu'un lien entre des rôles et des fenêtres. */
import type { Feuille, FenetreVue } from "./annotations.js";
import { echelleValide } from "./echelles.js";

export const GABARITS_DOCUMENTAIRES = {
  pc2: ["implantation"],
  pc3: ["coupe"],
  pc5: ["facade-1", "facade-2", "facade-3", "facade-4"],
  modificatif: ["comparatif"],
  cloisonnement: ["cloisonnement"],
  reservations: ["reservations"],
  metre: ["metre"],
  site: ["site"],
  ensoleillement: ["ensoleillement"],
} as const;
export type IdGabaritDocumentaire = keyof typeof GABARITS_DOCUMENTAIRES;
export type RoleDocumentaire = typeof GABARITS_DOCUMENTAIRES[IdGabaritDocumentaire][number];
export interface GabaritDocumentaire {
  readonly version: 1;
  readonly type: IdGabaritDocumentaire;
  readonly echelle: number;
  readonly liens: Readonly<Partial<Record<RoleDocumentaire, string>>>;
  readonly versionsSite?: readonly string[];
  readonly terrainOccurrence?: string;
}
export const rolesDocumentaires = (type: IdGabaritDocumentaire): readonly RoleDocumentaire[] => GABARITS_DOCUMENTAIRES[type];
export function estIdGabaritDocumentaire(x: unknown): x is IdGabaritDocumentaire {
  return typeof x === "string" && Object.hasOwn(GABARITS_DOCUMENTAIRES, x);
}
export function estGabaritDocumentaire(x: unknown): x is GabaritDocumentaire {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const g = x as Record<string, unknown>;
  if (g.version !== 1 || !estIdGabaritDocumentaire(g.type) || !echelleValide(g.echelle) ||
      !g.liens || typeof g.liens !== "object" || Array.isArray(g.liens) ||
      Object.keys(g).some(k => !["version", "type", "echelle", "liens", "versionsSite", "terrainOccurrence"].includes(k))) return false;
  if ((g.versionsSite === undefined) !== (g.terrainOccurrence === undefined)) return false;
  if (g.versionsSite !== undefined) {
    const vs = g.versionsSite;
    if (g.type !== "site" || typeof g.terrainOccurrence !== "string" || !/^[a-z0-9]{1,30}$/.test(g.terrainOccurrence) || !Array.isArray(vs) || !vs.length || vs.length > 20 ||
        vs.some(x => typeof x !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(x)) ||
        new Set(vs).size !== vs.length || !Object.hasOwn(g.liens, "site")) return false;
  }
  const liens = Object.entries(g.liens);
  return liens.every(([k, v]) => rolesDocumentaires(g.type as IdGabaritDocumentaire).some(r => r === k) &&
    typeof v === "string" && /^v[0-9]{1,12}$/.test(v)) && new Set(liens.map(([, v]) => v)).size === liens.length;
}
export type EtatRoleDocumentaire = { readonly role: RoleDocumentaire; readonly fenetre?: string; readonly etat: "a-lier" | "perimee" | "prete" };
export interface EtatFenetreDocumentaire {
  readonly id: string;
  readonly perimee?: true;
  readonly vide?: boolean;
  readonly depasse?: boolean;
  readonly roleDocumentaireVerifie?: RoleDocumentaire;
  readonly axeFacade?: readonly [number, number];
}
export function fenetrePourRole(role: RoleDocumentaire, w: FenetreVue): boolean {
  if (role === "coupe") return w.nature === "coupe" || (w.nature === undefined && w.coupe !== null && w.coupe !== "aucune");
  if (/^facade-[1-4]$/.test(role)) return !w.elevation && w.nature === undefined && w.scene !== null && w.coupe === "aucune";
  if (role === "comparatif") return w.nature !== "perspective";
  // (Codex #731) Le plan d'implantation PC2 est la vue de dessus native : une scène (façade, oblique) n'en est pas un.
  if (role === "implantation") return !w.elevation && w.nature === undefined && w.scene === null && w.coupe === "aucune";
  return !w.elevation && (w.nature === undefined || w.nature === "plan-etage") &&
    (w.coupe === "aucune" || w.nature === "plan-etage");
}
/** Pas de substitution si une fenêtre est supprimée ou si le cadrage dépasse. Les thèmes attendent leur preuve native. */
export function etatsGabaritDocumentaire(f: Feuille, rendu: readonly EtatFenetreDocumentaire[],
  pretes: ReadonlySet<RoleDocumentaire> = new Set()): readonly EtatRoleDocumentaire[] {
  const g = f.gabaritDocumentaire;
  if (!g) return [];
  const roles = rolesDocumentaires(g.type);
  const axes = g.type === "pc5" ? roles.map(role => rendu.find(r => r.id === g.liens[role])?.axeFacade) : [];
  const orthogonaux = axes.some(a => !a) || axes.every((a, i) => axes.every((b, j) => {
    if (i === j) return true;
    const produit = a![0] * b![0] + a![1] * b![1];
    // Quatre directions : une seule opposée, deux perpendiculaires. Deux parallèles identiques sont refusées.
    return Math.abs(produit) <= 1e-4 || produit < -1 + 1e-4;
  })); // Tant que toutes ne sont pas liées, évaluer chaque fenêtre individuellement.
  return roles.map(role => {
    const id = g.liens[role];
    if (!id) return { role, etat: "a-lier" };
    const w = f.fenetres.find(x => x.id === id);
    const r = rendu.find(x => x.id === id);
    const source = role === "implantation" || role === "coupe" || (role.startsWith("facade-") && !!r?.axeFacade && orthogonaux) || (r?.roleDocumentaireVerifie === role) || (role === "comparatif" && pretes.has(role));
    const compatible = w && fenetrePourRole(role, w) && w.echelle === g.echelle &&
      (role === "comparatif" || role !== "implantation" || w.nature === undefined);
    return { role, fenetre: id, etat: compatible && r && !r.perimee && !r.vide && !r.depasse && source ? "prete" : "perimee" };
  });
}
