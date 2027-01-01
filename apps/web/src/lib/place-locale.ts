/**
 * Place du navigateur (CPT-136) : ce que fait l'application quand une écriture locale est refusée faute de place.
 *
 * 1. Seul ce qui se relit au serveur est retiré, du plus ancien au plus récent, et l'écriture est tentée à nouveau après
 *    chaque retrait : les versions lues de Studio, puis les modèles lus de l'Atelier.
 * 2. Un travail pas encore envoyé n'est jamais retiré : ni lot, ni brouillon, ni photo, ni quarantaine, ni aucune valeur
 *    de `keyValue`. Le cache des requêtes y est compris, car il porte aussi les saisies en attente de réseau. Ce qui sert
 *    à rouvrir un travail en attente (la version lue de la même variante, le modèle du même projet) reste aussi.
 * 3. Si la place manque encore, le refus dit ce qui l'occupe.
 *
 * Pur : ni React, ni DOM, ni IndexedDB (la base est décrite par `BaseMesurable`).
 */
import { NOMBRES } from "./i18n";

/** Le dépassement de quota du stockage, éventuellement enveloppé (Dexie `inner`, `cause`). */
export function estErreurQuota(e: unknown, profondeur = 0): boolean {
  if (!e || typeof e !== "object" || profondeur > 4) return false;
  const x = e as { name?: unknown; code?: unknown; inner?: unknown; cause?: unknown };
  if (x.name === "QuotaExceededError" || x.code === 22) return true;
  return estErreurQuota(x.inner, profondeur + 1) || estErreurQuota(x.cause, profondeur + 1);
}

interface Parcourable<T> { each(f: (ligne: T) => void): PromiseLike<unknown> }
interface Retirable { bulkDelete(cles: string[]): PromiseLike<unknown> }
/** Les tables lues ou allégées, telles que Dexie les sert. */
export interface BaseMesurable {
  lots: Parcourable<{ projectId: string; enveloppe: string }>;
  studioBrouillons: Parcourable<{ cle: string; donnees: string }>;
  comPhotos: Parcourable<{ blob: { size: number } }>;
  keyValue: Parcourable<{ key: string; value: string }>;
  quarantaine: Parcourable<{ donnees: string }>;
  modelCache: Parcourable<{ projectId: string; modele: string; fetchedAt: string }> & Retirable;
  studioContextes: Parcourable<{ cle: string; contexte: string; luA: string }> & Retirable;
}

/** Octets occupés, estimés d'après la longueur des textes gardés (la mesure du navigateur ne distingue pas les tables). */
export interface PlaceOccupee {
  /** Dessins de la Planche, leurs versions et leur journal. */
  readonly dessins: number;
  /** Lots de l'Atelier, brouillons de Studio et photos pas encore acceptés par le serveur. */
  readonly nonEnvoye: number;
  /** Écrans, modèles et versions lus au serveur, avec les saisies en attente de réseau que porte le même cache. */
  readonly lus: number;
  readonly autres: number;
  /** Fichiers de l'application gardés pour ouvrir sans réseau : le reste de ce que compte le navigateur ; null s'il ne le dit pas. */
  readonly application: number | null;
}

const estDessin = (cle: string): boolean => cle.startsWith("sandbox-planche") || cle.startsWith("planche-brouillon:");
const estCacheRequetes = (cle: string): boolean => cle.startsWith("fadi-queries");

/** `totalNavigateur` : place occupée dite par le navigateur (`navigator.storage.estimate`). */
export async function mesurerPlace(d: BaseMesurable, totalNavigateur: number | null): Promise<PlaceOccupee> {
  let dessins = 0, nonEnvoye = 0, lus = 0, autres = 0;
  await Promise.all([
    d.lots.each((l) => { nonEnvoye += l.enveloppe.length; }),
    d.studioBrouillons.each((b) => { nonEnvoye += b.donnees.length; }),
    d.comPhotos.each((p) => { nonEnvoye += p.blob.size; }),
    d.modelCache.each((m) => { lus += m.modele.length; }),
    d.studioContextes.each((c) => { lus += c.contexte.length; }),
    d.quarantaine.each((q) => { autres += q.donnees.length; }),
    d.keyValue.each((v) => {
      if (estDessin(v.key)) dessins += v.value.length;
      else if (estCacheRequetes(v.key)) lus += v.value.length;
      else autres += v.value.length;
    }),
  ]);
  const application = totalNavigateur === null ? null : Math.max(0, totalNavigateur - dessins - nonEnvoye - lus - autres);
  return { dessins, nonEnvoye, lus, autres, application };
}

/** Les retraits permis, un par un, du plus ancien au plus récent. `projetsProteges` : travail encore en mémoire seulement ; sans `avecContextes`, les modèles de l'Atelier seuls. */
export async function retraitsPermis(d: BaseMesurable, projetsProteges: ReadonlySet<string>, avecContextes = true): Promise<(() => PromiseLike<unknown>)[]> {
  const projets = new Set(projetsProteges);
  const variantes = new Set<string>();
  const contextes: { cle: string; date: string }[] = [];
  const modeles: { cle: string; date: string }[] = [];
  await Promise.all([
    d.lots.each((l) => { projets.add(l.projectId); }),
    d.studioBrouillons.each((b) => { variantes.add(b.cle); }),
    d.studioContextes.each((c) => { contextes.push({ cle: c.cle, date: c.luA }); }),
    d.modelCache.each((m) => { modeles.push({ cle: m.projectId, date: m.fetchedAt }); }),
  ]);
  const anciens = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  // La lecture la plus récente est probablement celle de l'écran ouvert : elle reste.
  return [
    ...(avecContextes ? contextes : []).sort(anciens).slice(0, -1).filter((c) => !variantes.has(c.cle)).map((c) => () => d.studioContextes.bulkDelete([c.cle])),
    ...modeles.sort(anciens).slice(0, -1).filter((m) => !projets.has(m.cle)).map((m) => () => d.modelCache.bulkDelete([m.cle])),
  ];
}

/** « 12,3 » : taille en mégaoctets, au dixième ; « moins de 0,1 » pour une petite quantité, jamais 0 quand il y a quelque chose. */
export function enMo(octets: number): string {
  if (octets > 0 && octets < 50_000) return "< 0,1";
  return (octets / 1_000_000).toLocaleString(NOMBRES, { maximumFractionDigits: 1 });
}

export const messagePlacePleine = (p: PlaceOccupee): string => p.application !== null
  ? `La place accordée par ce navigateur est pleine : ${enMo(p.dessins)} Mo de dessins de la Planche, ${enMo(p.nonEnvoye)} Mo de travail pas encore envoyé, ${enMo(p.lus)} Mo d’écrans déjà lus, ${enMo(p.application)} Mo de fichiers de l’application. Aucun travail pas encore envoyé n’a été effacé. Libérez de la place sur cet appareil, puis réessayez.`
  : `La place accordée par ce navigateur est pleine : ${enMo(p.dessins)} Mo de dessins de la Planche, ${enMo(p.nonEnvoye)} Mo de travail pas encore envoyé, ${enMo(p.lus)} Mo d’écrans déjà lus. Aucun travail pas encore envoyé n’a été effacé. Libérez de la place sur cet appareil, puis réessayez.`;

export const MESSAGE_PLACE_PLEINE_SANS_MESURE = "La place accordée par ce navigateur est pleine. Aucun travail pas encore envoyé n’a été effacé. Libérez de la place sur cet appareil, puis réessayez.";
