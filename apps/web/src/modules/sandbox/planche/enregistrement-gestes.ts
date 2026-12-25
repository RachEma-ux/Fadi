/** F20.3 — une prise appartient à une Planche ; seuls les commits locaux des outils natifs y entrent. */
import { MAX_CODE_SCRIPT, MAX_COPIES_SCRIPT, lireGesteScript, type OperationRejouable } from "@parcours/sandbox-planche-model";
import { pasDOrigine, type Historique, type Pas } from "./historique";

export type SourceGeste = "local" | "annuler" | "retablir" | "ignore";
type Ligne = { readonly pas: number; readonly code: string | null; readonly active: boolean };
export interface PriseGestes {
  readonly lignes: readonly Ligne[];
  readonly dernier: "capture" | "non-enregistrable" | "plafond" | null;
}
export const commencerPrise = (): PriseGestes => ({ lignes: [], dernier: null });
const MAX_PAS_PRISE = 300;
// Ne pas retenir de gros snapshots par-delà l’historique natif de la Planche.
const numeros = new WeakMap<Pas, number>();
let suivant = 0;
function numeroPas(lu: Pas): number {
  const pas = pasDOrigine(lu);
  const n = numeros.get(pas);
  if (n !== undefined) return n;
  const id = ++suivant;
  numeros.set(pas, id);
  return id;
}
/** JSON canonique sur une ligne : ni identifiants physiques, ni chemins, ni coordonnées capturées du document. */
export function ligneGeste(g: OperationRejouable): string {
  const j = JSON.stringify(g);
  return `planche.rejouerGeste(${j});`;
}
const codeDes = (ls: readonly Ligne[]) => ls.flatMap(l => l.code !== null && l.active ? [l.code] : []).join("\n");
export function resultatPrise(s: PriseGestes): { readonly code: string; readonly nombre: number } {
  return { code: codeDes(s.lignes), nombre: s.lignes.filter(l => l.active && l.code !== null).length };
}

export function suivrePrise(s: PriseGestes, source: SourceGeste, avant: Historique, apres: Historique): PriseGestes {
  if (source === "ignore" || avant.present.modele === apres.present.modele) return s;
  if (source === "annuler" || source === "retablir") {
    const annule = source === "annuler", cible = numeroPas(annule ? avant.present : apres.present);
    if (!s.lignes.some(l => l.pas === cible)) return s;
    return { dernier: null, lignes: s.lignes.map(l => l.pas === cible ? { ...l, active: !annule } : l) };
  }
  // Une correction de la valeur Mesures ne double pas le geste et ne recrée pas un geste commencé avant la prise.
  const remplace = avant.passe === apres.passe;
  const corrige = remplace ? s.lignes.find(l => l.pas === numeroPas(avant.present) && l.active) : null;
  if (remplace && !corrige) return { ...s, dernier: "non-enregistrable" };
  const gardes = s.lignes.filter(l => l.active && l !== corrige);
  if (gardes.length >= MAX_PAS_PRISE) return { ...s, dernier: "plafond" };
  const trace = apres.present.operationRejouable;
  const g = trace ? lireGesteScript(trace, MAX_COPIES_SCRIPT) : null;
  const code = g ? ligneGeste(g) : null;
  const candidat = [...gardes, { pas: numeroPas(apres.present), code, active: true }];
  if (codeDes(candidat).length > MAX_CODE_SCRIPT)
    return { lignes: [...gardes, { pas: numeroPas(apres.present), code: null, active: true }], dernier: "plafond" };
  return { lignes: candidat, dernier: code === null ? "non-enregistrable" : "capture" };
}
