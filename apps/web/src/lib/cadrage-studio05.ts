/**
 * Studio 05, onglet « Cadrer » : ce que la personne a écrit et que son étude enregistrée ne porte pas encore, tenu entre
 * l'écran et la mise de côté d'une session expirée (`mise-de-cote.ts`). Seulement les cinq champs saisis, jamais le site,
 * les contextes ni les références de l'étude. Sans React ni réseau ; rien n'est gardé quand l'écran est simplement quitté.
 */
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

let ouvert: (() => CadrageDeCote) | null = null;
const retrouves = new Map<string | null, CadrageDeCote>();

/** L'écran ouvert dit ce qu'il porte ; rend le retrait. */
export function declarerCadrage(lire: () => CadrageDeCote): () => void {
  ouvert = lire;
  return () => { if (ouvert === lire) ouvert = null; };
}
/** Cadrages pas encore enregistrés : ceux rendus et pas encore rouverts, et celui de l'écran. */
export function cadragesNonEnregistres(): CadrageDeCote[] {
  const c = ouvert?.();
  return [...new Map([...retrouves.values(), ...(c && !memeCadrage(c.formulaire, c.base) ? [c] : [])]
    .map((x) => [x.etude, { etude: x.etude, formulaire: champs(x.formulaire), base: champs(x.base) }])).values()];
}
export function rendreCadrages(l: readonly CadrageDeCote[]): void { for (const c of l) retrouves.set(c.etude, c); }
/** Ce qui attend pour cette étude ; `cadrageRepris` une fois à l'écran, pour ne le rendre qu'une fois. */
export const cadrageRetrouve = (etude: string | null): CadrageDeCote | null => retrouves.get(etude) ?? null;
export function cadrageRepris(etude: string | null): void { retrouves.delete(etude); }
export function oublierCadrages(): void { retrouves.clear(); }
