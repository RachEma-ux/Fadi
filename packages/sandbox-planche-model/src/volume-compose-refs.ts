/**
 * Références des volumes composés (F04, lot 0), sans dépendance : lues par `Travail` (purge, retouche refusée) et par
 * `volume-compose.ts`. Les types sont ceux de `volume-compose.ts`, réduits ici à ce qui est lu.
 */
type Id = string;
export type OperationVolume = "union" | "soustraction" | "intersection";
export const OPERATIONS_VOLUME: readonly OperationVolume[] = ["union", "soustraction", "intersection"];
interface VolumeCite {
  readonly sources: readonly { readonly definition: Id }[];
  readonly resultat?: Id;
}

/** Message de la retouche directe refusée (lu par `Travail.ouvrir` ; décision de Roch du 29.11.2026). */
export const MOTIF_RETOUCHE_VOLUME = "Volume composé : ouvrez-le pour modifier ses volumes sources, ou finalisez-le pour le retoucher directement.";

/** Définitions citées par les volumes composés (sources et résultat rangé), de proche en proche depuis `racines`. */
export function definitionsCitees(definitions: Readonly<Record<Id, { readonly volumeCompose?: VolumeCite | undefined }>>, racines: Iterable<Id>): Set<Id> {
  const vues = new Set<Id>();
  const pile = [...racines];
  while (pile.length) {
    const id = pile.pop()!;
    const v = definitions[id]?.volumeCompose;
    if (!v) continue;
    for (const c of [...v.sources.map((s) => s.definition), ...(v.resultat ? [v.resultat] : [])]) if (!vues.has(c)) (vues.add(c), pile.push(c));
  }
  return vues;
}

/** Vrai si une définition se cite elle-même à travers ses volumes sources (refusé à la lecture). */
export function volumeEnBoucle(definitions: Readonly<Record<Id, { readonly volumeCompose?: VolumeCite | undefined }>>, id: Id): boolean {
  return definitionsCitees(definitions, [id]).has(id);
}

// ————————————————————————————————————————————————————————————— Validation (valeurs reçues)

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const estId = (v: unknown): v is Id => typeof v === "string" && v.length > 0 && v.length <= 64;

/** Forme d'un volume composé reçu (document, delta) : jamais crue sur parole. Les références sont vérifiées à la lecture du modèle. */
export function estVolumeCompose(v: unknown): v is VolumeCite {
  if (!estObjet(v) || typeof v["ouvert"] !== "boolean" || !Array.isArray(v["sources"])) return false;
  if (v["resultat"] !== undefined && !estId(v["resultat"])) return false;
  if (v["ouvert"] === true && v["resultat"] === undefined) return false;
  if (v["motif"] !== undefined && typeof v["motif"] !== "string") return false;
  const ids = new Set<Id>();
  for (const s of v["sources"]) {
    if (!estObjet(s) || !estId(s["id"]) || !estId(s["definition"]) || typeof s["active"] !== "boolean") return false;
    if (!OPERATIONS_VOLUME.includes(s["operation"] as OperationVolume)) return false;
    const t = s["transformation"];
    if (!Array.isArray(t) || t.length !== 16 || !t.every((x) => typeof x === "number" && Number.isFinite(x))) return false;
    if (ids.has(s["id"] as Id)) return false;
    ids.add(s["id"] as Id);
  }
  return true;
}

/** Références d'un modèle lu : chaque définition citée existe et aucun volume ne se contient. */
export function volumesCoherents(definitions: Readonly<Record<Id, { readonly volumeCompose?: VolumeCite | undefined }>>): boolean {
  for (const [id, d] of Object.entries(definitions)) {
    const v = d.volumeCompose;
    if (!v) continue;
    for (const s of v.sources) if (!definitions[s.definition]) return false;
    if (v.resultat && !definitions[v.resultat]) return false;
    if (volumeEnBoucle(definitions, id)) return false;
  }
  return true;
}
