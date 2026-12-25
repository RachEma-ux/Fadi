/**
 * STU-369 : indicateurs d'une source de l'étude, lus dans GeoData pour le diagnostic territorial. Pur : ni React ni DOM.
 *
 * Rien n'est coché ni qualifié à la place de la personne : elle choisit les lignes et la nature de chacune, que GeoData ne
 * publie pas. Une valeur absente n'est jamais reprise, et une période non publiée se saisit.
 */
import type { DiagnosticTerritorial, Indicateur, NatureIndicateur, SourceEconomique } from "@parcours/domain-model";
import { identifiantLibre } from "./estimation";

export interface CoucheLue { readonly id: string; readonly titre: string }
export interface UniteLue { readonly code: string; readonly nom: string | null }
export interface IndicateurLu {
  readonly id: string; readonly titre: string; readonly unite: string; readonly periode: string | null;
  readonly valeur: number | null; readonly motifAbsence: string | null;
}
export interface LectureUnites { readonly couches: readonly CoucheLue[]; readonly unites: readonly UniteLue[]; readonly tronque: boolean }
export interface LectureValeurs { readonly publieeLe: string | null; readonly indicateurs: readonly IndicateurLu[] }

/** Ligne cochée : sa nature reste vide jusqu'au choix ; la période ne se saisit que si la source n'en publie pas. */
export interface LigneChoisie { readonly nature: NatureIndicateur | ""; readonly periode: string }
export interface SaisieGeoData {
  readonly source: string;
  readonly couche: string;
  readonly recherche: string;
  readonly unite: UniteLue | null;
  /** Territoire de l'étude ; vide : un territoire portant le nom de l'unité est créé. */
  readonly territoire: string;
  readonly lignes: Readonly<Record<string, LigneChoisie>>;
}
export const saisieGeoData = (sources: readonly SourceEconomique[]): SaisieGeoData =>
  ({ source: sources.length === 1 ? sources[0]!.id : "", couche: "", recherche: "", unite: null, territoire: "", lignes: {} });

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texte = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Une réponse illisible est refusée entière : elle ne devient jamais une liste plus courte. */
function lireListe<T>(x: unknown, lire: (o: Record<string, unknown>) => T | null): T[] {
  return liste(x).map((e) => {
    const lu = objet(e) ? lire(e) : null;
    if (lu === null) throw new Error("Réponse GeoData illisible.");
    return lu;
  });
}

export function lireUnites(x: unknown): LectureUnites {
  if (!objet(x) || !Array.isArray(x["couches"]) || !Array.isArray(x["unites"])) throw new Error("Réponse GeoData illisible.");
  return {
    couches: lireListe(x["couches"], (c) => { const id = texte(c["id"]); return id ? { id, titre: texte(c["titre"]) ?? id } : null; }),
    unites: lireListe(x["unites"], (u) => (typeof u["code"] === "string" && u["code"] ? { code: u["code"], nom: texte(u["nom"]) } : null)),
    tronque: x["tronque"] === true,
  };
}

export function lireValeurs(x: unknown): LectureValeurs {
  if (!objet(x) || !Array.isArray(x["indicateurs"])) throw new Error("Réponse GeoData illisible.");
  return {
    publieeLe: texte(x["publieeLe"]),
    indicateurs: lireListe(x["indicateurs"], (i) => {
      const id = texte(i["id"]), titre = texte(i["titre"]), unite = texte(i["unite"]), motif = texte(i["motifAbsence"]);
      const valeur = typeof i["valeur"] === "number" && Number.isFinite(i["valeur"]) ? i["valeur"] : null;
      // Une valeur nulle sans motif, ou un nombre avec un motif, ne se lit ni comme zéro ni comme une valeur.
      if (!id || !titre || !unite || (valeur === null) !== (motif !== null)) return null;
      return { id, titre, unite, periode: texte(i["periode"]), valeur, motifAbsence: motif };
    }),
  };
}

export const nomUnite = (u: UniteLue): string => u.nom ?? u.code;
export const libelleUnite = (u: UniteLue): string => (u.nom ? `${u.nom} (${u.code})` : u.code);

const plat = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
/** Lignes dont le titre contient le texte cherché, sans égard aux accents ; une ligne cochée reste toujours montrée. */
export function filtrerIndicateurs(indicateurs: readonly IndicateurLu[], filtre: string, lignes: SaisieGeoData["lignes"]): IndicateurLu[] {
  const f = plat(filtre.trim());
  return indicateurs.filter((i) => i.id in lignes || plat(i.titre).includes(f));
}

/** Indicateur déjà dans le diagnostic, pour la même unité de la même version. */
export function dejaRepris(d: DiagnosticTerritorial, source: string, couche: string, code: string, indicateur: string): boolean {
  return d.indicateurs.some((i) => i.geodata?.indicateur === indicateur && i.geodata.couche === couche && i.geodata.code === code &&
    i.valeur.etat === "observee" && i.valeur.source.id === source);
}

/** Lignes cochées qui se reprennent : lues avec une valeur, et pas encore dans le diagnostic. */
export function lignesReprises(s: SaisieGeoData, lus: readonly IndicateurLu[], d: DiagnosticTerritorial): (IndicateurLu & { valeur: number })[] {
  return lus.filter((i): i is IndicateurLu & { valeur: number } =>
    i.id in s.lignes && i.valeur !== null && s.unite !== null && !dejaRepris(d, s.source, s.couche, s.unite.code, i.id));
}

export interface Manque { readonly indicateur: string; readonly champ: "nature" | "periode" }
/** Champs à remplir avant de reprendre, dans l'ordre des lignes. */
export function manques(s: SaisieGeoData, reprises: readonly IndicateurLu[]): Manque[] {
  return reprises.flatMap((i): Manque[] => {
    const l = s.lignes[i.id]!;
    return [...(l.nature ? [] : [{ indicateur: i.id, champ: "nature" as const }]),
      ...(i.periode === null && !l.periode.trim() ? [{ indicateur: i.id, champ: "periode" as const }] : [])];
  });
}

/**
 * Territoire déjà déclaré pour cette unité : proposé avant d'en créer un second. Deux unités d'un même découpage peuvent
 * porter le même nom : le code GeoData des indicateurs déjà repris décide. Le nom ne suffit que pour un territoire qui
 * n'en porte encore aucun.
 */
export function territoireDeUnite(d: DiagnosticTerritorial, unite: UniteLue, couche: string) {
  const codes = (id: string) => d.indicateurs.flatMap((i) => (i.territoire === id && i.geodata ? [i.geodata.code] : []));
  const nommes = d.territoires.filter((t) => t.role === "unite-statistique" && t.decoupage === couche && [nomUnite(unite), libelleUnite(unite)].includes(t.nom));
  return nommes.find((t) => codes(t.id).includes(unite.code)) ?? nommes.find((t) => t.nom === libelleUnite(unite) && codes(t.id).length === 0)
    ?? nommes.find((t) => codes(t.id).length === 0);
}
/** Nom du territoire à créer : avec son code quand l'étude en a déjà un du même nom. */
export const nomNouveauTerritoire = (d: DiagnosticTerritorial, unite: UniteLue): string =>
  d.territoires.some((t) => t.nom === nomUnite(unite)) ? libelleUnite(unite) : nomUnite(unite);

/** Diagnostic complété des lignes reprises ; appelé seulement quand rien ne manque. */
export function reprendre(d: DiagnosticTerritorial, s: SaisieGeoData, lus: readonly IndicateurLu[], source: SourceEconomique, couche: CoucheLue, lu: string): DiagnosticTerritorial {
  const reprises = lignesReprises(s, lus, d);
  if (s.unite === null || reprises.length === 0 || manques(s, reprises).length > 0) return d;
  const { code } = s.unite;
  const existant = d.territoires.find((t) => t.id === s.territoire) ?? territoireDeUnite(d, s.unite, couche.titre);
  const territoire = existant ?? {
    id: identifiantLibre(d.territoires.map((t) => t.id), "t"), nom: nomNouveauTerritoire(d, s.unite), role: "unite-statistique" as const, decoupage: couche.titre,
  };
  const indicateurs: Indicateur[] = [...d.indicateurs];
  for (const i of reprises) {
    const l = s.lignes[i.id]!;
    if (!l.nature) continue;
    const periode = i.periode ?? l.periode.trim();
    indicateurs.push({
      id: identifiantLibre(indicateurs.map((x) => x.id), "i"), definition: i.titre, territoire: territoire.id, periode, nature: l.nature,
      valeur: { etat: "observee", valeur: i.valeur, unite: i.unite, source, periode },
      geodata: { couche: couche.id, indicateur: i.id, code, lu },
    });
  }
  return { ...d, territoires: existant ? d.territoires : [...d.territoires, territoire], indicateurs };
}
