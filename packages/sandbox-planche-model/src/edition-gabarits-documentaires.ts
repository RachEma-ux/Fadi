import { versionsTerrainDocumentaire } from "./site-documentaire.js";
import type { Feuille } from "./annotations.js";
import { creerFeuille, modifierFeuille, type ResultatFeuille } from "./feuilles.js";
import { type Modele, type Id } from "./geometrie-libre.js";
import { estIdGabaritDocumentaire, estGabaritDocumentaire, fenetrePourRole, rolesDocumentaires,
  type IdGabaritDocumentaire, type RoleDocumentaire } from "./gabarits-documentaires.js";

export function creerFeuilleDepuisGabarit(m: Modele, type: IdGabaritDocumentaire, nom: string, echelle: number): ResultatFeuille {
  const gabarit = { version: 1 as const, type, echelle, liens: {} };
  if (type === "modificatif") return { ok: false, erreur: "absent" };
  if (!estIdGabaritDocumentaire(type) || !estGabaritDocumentaire(gabarit)) return { ok: false, erreur: "echelle" };
  const numero = type.toUpperCase();
  const existants = new Set(Object.values(m.annotations?.feuilles ?? {}).map((f: Feuille) => f.numero));
  let n = numero, i = 1;
  while (existants.has(n)) n = numero + "-" + ++i;
  const c = creerFeuille(m, { numero: n, nom });
  if (!c.ok || !c.id) return c;
  return modifierFeuille(c.modele, c.id, { gabaritDocumentaire: gabarit, ...(type === "metre" ? { sortie: { couleurs: "couleur" as const } } : {}) });
}

export function lierRoleDocumentaire(m: Modele, feuille: Id, role: RoleDocumentaire, id: string | null): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  const g = f?.gabaritDocumentaire;
  if (!f || !g || !rolesDocumentaires(g.type).includes(role)) return { ok: false, erreur: "absent" };
  const { versionsSite, terrainOccurrence, ...gabarit } = g;
  let source = versionsSite && terrainOccurrence ? {versions: versionsSite, occurrence: terrainOccurrence} : null;
  const liens = { ...g.liens };
  if (id === null) { delete liens[role]; if (role === "site") source = null; }
  else {
    const w = f.fenetres.find(x => x.id === id);
    if (!w || !fenetrePourRole(role, w)) return { ok: false, erreur: "nature" };
    if (w.echelle !== g.echelle) return { ok: false, erreur: "echelle" };
    if (Object.entries(liens).some(([r, x]) => r !== role && x === id)) return { ok: false, erreur: "lien" };
    if (role === "site") source = versionsTerrainDocumentaire(m, w);
    liens[role] = id;
  }
  return modifierFeuille(m, feuille, { gabaritDocumentaire: { ...gabarit, liens, ...(source ? { versionsSite: source.versions, terrainOccurrence: source.occurrence } : {}) } });
}

/** Le modificatif porte la même identité de feuille que l’indice D6 de référence. */
export function preparerPermisModificatif(m: Modele, feuille: Id, echelle: number): ResultatFeuille {
  const f = m.annotations?.feuilles?.[feuille];
  if (!f || f.gabaritDocumentaire?.type === "modificatif") return { ok: false, erreur: "absent" };
  const gabarit = { version: 1 as const, type: "modificatif" as const, echelle, liens: {} };
  return modifierFeuille(m, feuille, { gabaritDocumentaire: gabarit, indice: "" });
}
