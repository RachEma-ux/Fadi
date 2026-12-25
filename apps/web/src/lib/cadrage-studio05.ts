/**
 * Studio 05, onglet « Cadrer » : ce que la personne a écrit et que son étude enregistrée ne porte pas encore, tenu entre
 * l'écran et la mise de côté d'une session expirée (`mise-de-cote.ts`). Seulement les cinq champs saisis, jamais le site,
 * les contextes ni les références de l'étude. Sans React ni réseau. L'écran quitté puis rouvert les rend, et une copie sur
 * l'appareil les rend après un rechargement (`modules/studio/analyse-sites/travail-garde.ts`).
 */
import { lireCopie } from "./saisie-sur-appareil";

const CHAMPS = ["nom", "question", "territoire", "phase", "scenario"] as const;
export type FormulaireCadrage = Readonly<Record<(typeof CHAMPS)[number], string>>;
export interface CadrageDeCote {
  /** Étude enregistrée dont le formulaire est issu ; `null` : pas encore enregistrée. */
  readonly etude: string | null;
  readonly formulaire: FormulaireCadrage;
  /** Formulaire de l'étude enregistrée sur lequel la saisie se fonde. */
  readonly base: FormulaireCadrage;
}
/** Seuls les champs saisis, dans un ordre fixe. */
const champs = (f: FormulaireCadrage): FormulaireCadrage => Object.fromEntries(CHAMPS.map((c) => [c, String(f[c] ?? "")])) as Record<(typeof CHAMPS)[number], string>;
export const memeCadrage = (a: FormulaireCadrage, b: FormulaireCadrage): boolean => CHAMPS.every((c) => a[c] === b[c]);

let ouvert: { compte: string | undefined; lire: () => CadrageDeCote | null } | null = null;
const retrouves = new Map<string | null, CadrageDeCote>();

/** Nom de la copie sur l'appareil : les cadrages non enregistrés, un par étude, celui de l'étude ouverte en dernier. */
export const COPIE_CADRAGE = "studio05-cadrage";
const lisible = (f: unknown): f is FormulaireCadrage => f !== null && typeof f === "object" && CHAMPS.every((x) => typeof (f as Record<string, unknown>)[x] === "string");
/** La copie de ce compte ; ce qui n'y est pas lisible est ignoré. */
export async function lireCopieCadrages(compte: string): Promise<{ jeton: string; cadrages: CadrageDeCote[] } | null> {
  const copie = await lireCopie(compte, COPIE_CADRAGE);
  if (!copie) return null;
  const cadrages = (Array.isArray(copie.valeur) ? copie.valeur as (Partial<CadrageDeCote> | null)[] : []).flatMap((c) =>
    c && (c.etude === null || typeof c.etude === "string") && lisible(c.formulaire) && lisible(c.base)
      ? [{ etude: c.etude, formulaire: champs(c.formulaire), base: champs(c.base) }] : []);
  return { jeton: copie.jeton, cadrages };
}

/** L'écran dit de quel compte il est et ce qu'il porte (`null` : rien qui soit de ce compte) ; rend le retrait. */
export function declarerCadrage(compte: string | undefined, lire: () => CadrageDeCote | null): () => void {
  const o = { compte, lire };
  ouvert = o;
  return () => { if (ouvert === o) ouvert = null; };
}
/** Cadrages pas encore enregistrés : ceux rendus et pas encore rouverts, et celui de l'écran. */
export function cadragesNonEnregistres(compte: string): CadrageDeCote[] {
  const c = ouvert?.compte === compte ? ouvert.lire() : null;
  return [...new Map([...retrouves.values(), ...(c && !memeCadrage(c.formulaire, c.base) ? [c] : [])]
    .map((x) => [x.etude, { etude: x.etude, formulaire: champs(x.formulaire), base: champs(x.base) }])).values()];
}
export function rendreCadrages(l: readonly CadrageDeCote[]): void { for (const c of l) retrouves.set(c.etude, c); }
/** Ce qui attend pour cette étude ; `cadrageRepris` une fois à l'écran, pour ne le rendre qu'une fois. */
export const cadrageRetrouve = (etude: string | null): CadrageDeCote | null => retrouves.get(etude) ?? null;
/** Ce que l'appareil doit garder : les cadrages des études pas encore rouvertes, puis celui de l'écran. `null` : rien. */
export function cadragesACopier(ouverte: CadrageDeCote | null): CadrageDeCote[] | null {
  const l = [...retrouves.values()].filter((c) => c.etude !== ouverte?.etude);
  if (ouverte) l.push(ouverte);
  return l.length ? l : null;
}
export function cadrageRepris(etude: string | null): void { retrouves.delete(etude); }
export function oublierCadrages(): void { retrouves.clear(); }

/** L'étude (`null` : jamais enregistrée) porte maintenant le cadrage de l'écran : ce qui l'attendait sur l'appareil n'a plus lieu d'être. */
let surEnregistre: (etude: string | null) => void = () => undefined;
export function ecouterCadrageEnregistre(f: (etude: string | null) => void): void { surEnregistre = f; }
export function cadrageEnregistre(etude: string | null): void { retrouves.delete(etude); surEnregistre(etude); }
