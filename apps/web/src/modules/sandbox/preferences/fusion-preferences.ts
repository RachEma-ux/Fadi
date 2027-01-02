/**
 * Deux onglets ouverts sur le même compte : chacun garde ses changements. Ce qu'un onglet a changé depuis l'état du
 * compte qu'il connaissait est reporté sur l'état du compte relu, au lieu de le remplacer en entier. Pur.
 * Le même élément changé des deux côtés prend la valeur de l'onglet qui enregistre en dernier ; un élément supprimé d'un
 * côté et changé de l'autre est gardé.
 */
import { MAX_RECENTES, PREFERENCES_SANDBOX_DEFAUT, validerPreferencesSandbox, type PreferencesSandbox } from "@parcours/sandbox-planche-model";

const memes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function fusionListe<T>(base: readonly T[], ici: readonly T[], compte: readonly T[], cle: (x: T) => string): readonly T[] {
  if (memes(ici, base)) return compte;
  if (memes(compte, base)) return ici;
  const parCle = (l: readonly T[]) => new Map(l.map((x) => [cle(x), x]));
  const [b, i, c] = [parCle(base), parCle(ici), parCle(compte)];
  const garde = (k: string): T | undefined => {
    const [avant, d, s] = [b.get(k), i.get(k), c.get(k)];
    if (d !== undefined && s !== undefined) return memes(d, avant) ? s : d;
    const seul = d ?? s;
    return memes(seul, avant) ? undefined : seul; // Absent d'un côté et intact de l'autre : supprimé.
  };
  // L'ordre est celui d'ici s'il y a été changé, sinon celui du compte ; un ajout de l'autre côté suit son voisin.
  const reordonne = !memes(ici.map(cle).filter((k) => b.has(k)), base.map(cle).filter((k) => i.has(k)));
  const [premier, second] = (reordonne ? [ici, compte] : [compte, ici]).map((l) => l.map(cle)) as [string[], string[]];
  const ordre = [...premier];
  second.forEach((k, n) => { if (!ordre.includes(k)) ordre.splice(n === 0 ? 0 : ordre.indexOf(second[n - 1]!) + 1, 0, k); });
  return ordre.map(garde).filter((x): x is T => x !== undefined);
}

/** Lancés ici depuis `base`, puis l'historique du compte. */
function fusionRecentes(base: readonly string[], ici: readonly string[], compte: readonly string[]): readonly string[] {
  let n = 0;
  while (n < ici.length && !memes(ici.slice(n), base.filter((k) => !ici.slice(0, n).includes(k)).slice(0, ici.length - n))) n++;
  return [...new Set([...ici.slice(0, n), ...compte])].slice(0, MAX_RECENTES);
}

export function fusionPreferences(base: PreferencesSandbox, ici: PreferencesSandbox, compte: PreferencesSandbox): PreferencesSandbox {
  const texte = (x: string) => x;
  const parId = (x: { readonly id: string }) => x.id;
  const reunies: PreferencesSandbox = {
    profil: ici.profil === base.profil ? compte.profil : ici.profil,
    barrePersonnelle: fusionListe(base.barrePersonnelle, ici.barrePersonnelle, compte.barrePersonnelle, texte),
    favoris: fusionListe(base.favoris, ici.favoris, compte.favoris, texte),
    regroupements: fusionListe(base.regroupements, ici.regroupements, compte.regroupements, parId),
    extensions: Object.fromEntries(fusionListe(Object.entries(base.extensions), Object.entries(ici.extensions), Object.entries(compte.extensions), ([k]) => k)),
    scripts: fusionListe(base.scripts, ici.scripts, compte.scripts, parId),
    recentes: fusionRecentes(base.recentes, ici.recentes, compte.recentes),
  };
  if (validerPreferencesSandbox(reunies).ok) return reunies;
  // Réunion hors des bornes (trop de scripts, même nom, même numéro de macro) : ce champ reste celui d'ici, comme affiché.
  const valide = (champ: keyof PreferencesSandbox) => validerPreferencesSandbox({ ...PREFERENCES_SANDBOX_DEFAUT, [champ]: reunies[champ] }).ok;
  return Object.fromEntries((Object.keys(reunies) as (keyof PreferencesSandbox)[]).map((k) => [k, (valide(k) ? reunies : ici)[k]])) as unknown as PreferencesSandbox;
}

/** Une attente plus longue (onglet figé, réseau muet) n'empêche jamais d'enregistrer. */
const ATTENTE_MAX_MS = 10_000;
/** Relire le compte puis l'écrire, sans qu'un autre onglet de ce navigateur écrive entre les deux. */
export async function unOngletALaFois<T>(suite: () => Promise<T>): Promise<T> {
  const verrous = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!verrous) return suite();
  let prise = false;
  try {
    return await verrous.request("fadi-preferences", { signal: AbortSignal.timeout(ATTENTE_MAX_MS) }, () => { prise = true; return suite(); });
  } catch (e) {
    if (prise) throw e;
    return suite();
  }
}
