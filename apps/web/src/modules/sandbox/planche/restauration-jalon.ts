/**
 * « Versions et jalons » : restaurer un jalon (maquette au visa le 22.12.2026). Le dessin actuel est d'abord gardé dans un
 * jalon et relu ; s'il ne peut pas l'être, rien n'est restauré. L'ancien dessin devient ensuite un pas de l'historique de
 * la Planche, enregistré comme tout autre changement (conflit montré, Annuler possible). Aucun jalon n'est effacé ; le
 * ±0,00 du projet, rangé hors du dessin, n'est jamais changé.
 */
import { empreinteModele, type Jalon, type Modele, type RegistreVersions } from "@parcours/sandbox-planche-model";
import type { CleMessage } from "../messages";
import { garderDessin, jalonDuContenu, relireJalon, type CauseJalonIllisible } from "./versions-stockage";

/** Offert au propriétaire seulement ; inactif, avec sa raison, tant que le dessin ne peut pas être remplacé. */
export interface OffreRestauration {
  readonly offerte: boolean;
  readonly motif: CleMessage | null;
}

export function offreRestauration(s: { readonly lecture: boolean; readonly invite: boolean; readonly session: boolean; readonly vueEclatee: boolean }): OffreRestauration {
  if (s.lecture || s.invite) return { offerte: false, motif: null };
  if (s.session) return { offerte: true, motif: "planche.version.restaurer.motif.session" };
  if (s.vueEclatee) return { offerte: true, motif: "planche.version.restaurer.motif.eclatee" };
  return { offerte: true, motif: null };
}

/** ±0,00 noté à la pose du jalon, s'il l'a été et s'il diffère de celui du projet ; sinon `null` (rien n'est supposé). */
export function ecartZero(jalon: Jalon, projet: number | null): { readonly jalon: number | null; readonly projet: number | null } | null {
  return jalon.altitudeZero === undefined || jalon.altitudeZero === projet ? null : { jalon: jalon.altitudeZero, projet };
}

/** Ce que la confirmation doit dire avant de restaurer `jalon` : où le dessin actuel est déjà gardé, et le ±0,00. */
export async function questionRestauration(planche: string, r: RegistreVersions, jalon: Jalon, actuel: Modele, zeroProjet: number | null): Promise<Extract<EtatRestauration, { phase: "question" }>> {
  const empreinte = empreinteModele(actuel);
  const garde = await jalonDuContenu(planche, r, empreinte).catch(() => null);
  return { phase: "question", jalon, garde, identique: jalon.empreinte === empreinte, zero: ecartZero(jalon, zeroProjet), occupe: false };
}

/** `ecart` : le dessin à poser n'a pas l'empreinte du jalon. */
export type CauseEchec = "garde" | "change" | "ecart" | CauseJalonIllisible;
export type EtatRestauration =
  /** `garde` : jalon qui garde déjà le dessin actuel. `identique` : le dessin actuel est celui du jalon demandé. */
  | { readonly phase: "question"; readonly jalon: Jalon; readonly garde: Jalon | null; readonly identique: boolean; readonly zero: ReturnType<typeof ecartZero>; readonly occupe: boolean }
  | { readonly phase: "echec"; readonly jalon: Jalon; readonly cause: CauseEchec; readonly occupe: boolean }
  /** `cree` : le jalon `garde` vient d'être posé ; sinon il existait déjà. */
  | { readonly phase: "faite"; readonly jalon: Jalon; readonly garde: Jalon; readonly cree: boolean };

export type IssueRestauration =
  | { readonly genre: "prete"; readonly modele: Modele; readonly registre: RegistreVersions; readonly garde: Jalon; readonly cree: boolean }
  | { readonly genre: "echec"; readonly cause: CauseEchec };

/** Relit le jalon demandé, puis garde le dessin actuel. Ne remplace rien : l'appelant pose `modele` si l'issue est « prête ». */
export async function preparerRestauration(o: {
  readonly planche: string;
  readonly jalon: Jalon;
  readonly actuel: Modele;
  readonly nom: string;
  readonly date: string;
  readonly id: string;
  readonly altitudeZero: number | null;
}): Promise<IssueRestauration> {
  const lu = await relireJalon(o.planche, o.jalon).catch(() => ({ modele: null, cause: "contenu" as const }));
  if (!lu.modele) return { genre: "echec", cause: lu.cause };
  const modele = lu.modele;
  try {
    const g = await garderDessin(o.planche, o.actuel, { nom: o.nom, date: o.date, id: o.id, altitudeZero: o.altitudeZero });
    return { genre: "prete", modele, registre: g.registre, garde: g.jalon, cree: g.cree };
  } catch {
    return { genre: "echec", cause: "garde" };
  }
}

/** Une restauration en cours : ses boutons attendent, ceux des autres jalons aussi. */
export const restaurationOccupee = (e: EtatRestauration | null): boolean => e !== null && e.phase !== "faite" && e.occupe;

/** Jalons d'une même journée (date de cet appareil), dans l'ordre du registre : le plus récent en tête. */
export interface JourneeJalons {
  readonly jour: string;
  readonly jalons: readonly Jalon[];
}
const p2 = (n: number) => String(n).padStart(2, "0");
const partie = (iso: string): { readonly jour: string; readonly heure: string } => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? { jour: iso, heure: "" } : { jour: `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`, heure: `${p2(d.getHours())}:${p2(d.getMinutes())}` };
};
export const heureJalon = (iso: string): string => partie(iso).heure;
export const jourJalon = (iso: string): string => partie(iso).jour;
export function jalonsParJour(jalons: readonly Jalon[]): readonly JourneeJalons[] {
  const jours = new Map<string, Jalon[]>();
  for (const j of [...jalons].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))) {
    const jour = jourJalon(j.date);
    jours.set(jour, [...(jours.get(jour) ?? []), j]);
  }
  return [...jours].map(([jour, l]) => ({ jour, jalons: l }));
}
