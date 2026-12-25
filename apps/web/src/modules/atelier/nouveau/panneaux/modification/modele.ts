/**
 * Modifier un objet métier posé (O62) : ce qu'une fiche de modification décrit, sans React ni réseau. Une classe déclare
 * ses champs (`lire`), ses sections, la commande qu'ils donnent (`ecrire`), ce qu'elle touche (`liens`) et ce qui en
 * dépend (`resultats`). Règles : seuls les champs changés partent ; une valeur exacte non touchée n'est jamais arrondie ;
 * un champ facultatif vidé est enregistré vide ; un champ que la géométrie exige reste vide et retient l'application.
 */
import { appliquerLot, CLASSES, CONTRAT_COMMANDES, ErreurCommande, longueurSaisie, nombreSaisi, type Commande, type ModeleAtelier, type OccurrenceQuelconque } from "@parcours/atelier-model";
import type { IconName } from "../../../../../components/Icon";
import { LANGUE, NOMBRES } from "../../../../../lib/i18n";
import { memeContenu } from "../../../../../lib/saisie-gardee";

/** Une ligne d'une liste (pli, axe, sommet…) ; `_id` la suit quand une autre est retirée, il n'est jamais envoyé. */
export type Ligne = Readonly<Record<string, string>>;
export type Valeur = string | boolean | readonly string[] | readonly Ligne[];
export type Brouillon = Readonly<Record<string, Valeur>>;
export type Erreurs = Record<string, string>;

/** Morceau d'un résumé : texte d'interface, ou donnée du projet (jamais traduite). */
export type Morceau = string | { donnee: string };

export interface Option { valeur: string; libelle: string; /** Nom venu du projet : jamais traduit. */ donnee?: boolean }

export type ChampSimple = { cle: string; libelle: string; aide?: string } & (
  | { genre: "texte"; max: number }
  | { genre: "nombre"; unite?: string }
  | { genre: "choix"; options: readonly Option[] }
);
export type Champ =
  | ChampSimple
  | { cle: string; libelle: string; aide?: string; genre: "case" }
  /** Plusieurs objets du modèle (éléments reliés). */
  | { cle: string; libelle: string; aide?: string; genre: "objets"; options: readonly Option[]; max: number; ajouter: string }
  | { cle: string; libelle: string; aide?: string; genre: "liste"; colonnes: readonly (ChampSimple & { /** Colonne montrée pour cette ligne seulement. */ si?: (l: Ligne) => boolean })[]; ligne: string; /** Points « x ; y ; z » : tableau par pages, collage de plusieurs lignes. */ points?: boolean; resumer?: (l: Ligne) => Morceau[]; nouvelle: (lignes: readonly Ligne[]) => Ligne; min: number; max: number; ajouter: string };

export interface Section { id: string; titre: string; icone: IconName; resume: Morceau[]; champs: Champ[] }
export interface Lien { icone: IconName; objetId: string }
export interface Avertissement { titre: string; texte: string; liens: Lien[] }
/** Valeur dérivée. `selon` : débuts des clés dont elle dépend ; l'une refusée, elle devient « Non évalué ». */
export interface Resultat { libelle: string; valeur: string; selon: readonly string[]; attribut?: string; donnee?: boolean }

export interface Modification<O extends OccurrenceQuelconque = OccurrenceQuelconque> {
  commande: string;
  /** Repère de la fiche, lu par les recettes. */
  attribut: string;
  lire(o: O, etat: ModeleAtelier): Brouillon;
  sections(b: Brouillon, o: O, etat: ModeleAtelier): Section[];
  ecrire(e: Ecriture, o: O, etat: ModeleAtelier): void;
  avertissements?(change: (...debuts: string[]) => boolean, o: O, etat: ModeleAtelier, b: Brouillon): Avertissement[];
  resultats?(o: O, etat: ModeleAtelier): Resultat[];
}

// --- Écriture des nombres dans les champs ---------------------------------------------------------------------------

/** Nombre tel qu'il s'écrit dans un champ : décimale de la langue, jamais de séparateur de milliers. */
export function ecrireNombre(v: number | null | undefined, echelle = 1): string {
  if (v === null || v === undefined) return "";
  const n = Math.round(v * echelle * 1e6) / 1e6;
  const t = String(Object.is(n, -0) ? 0 : n);
  return LANGUE === "en" ? t : t.replace(".", ",");
}
export const enMm = (l: { value: number } | null | undefined): string => ecrireNombre(l?.value, 1000);
export const fmt = (v: number, d = 3): string => v.toLocaleString(NOMBRES, { maximumFractionDigits: d });
export const fmtMm = (l: { value: number }): string => fmt(l.value * 1000, 2);

/** Texte d'un champ lu comme un nombre ; une longueur accepte aussi son unité (« 0,2 m » dans un champ en millimètres). */
export function lireSaisie(texte: string, echelle: number, longueur: boolean): number | null {
  const n = nombreSaisi(texte);
  if (n !== null) return Math.round((n / echelle) * 1e12) / 1e12;
  return longueur ? longueurSaisie(texte) : null;
}

// --- Du brouillon à la commande -------------------------------------------------------------------------------------

export interface ReglesNombre {
  original: number | null;
  /** Ce qu'affiche le champ : 1000 pour des millimètres. */
  echelle?: number;
  longueur?: boolean;
  /** Exigé par la géométrie : vide, il retient l'application. */
  exige?: boolean;
  /** Supérieur à zéro. */
  positif?: boolean;
  entier?: boolean;
  min?: number;
  max?: number;
}

export const NECESSAIRE = "Valeur nécessaire pour dessiner cet objet. Le projet garde l'ancienne tant que rien n'est appliqué.";
export const L = (value: number) => ({ value, unit: "m" as const });
export const DEG = (value: number) => ({ value, unit: "deg" as const });
export const PT = (x: number, y: number) => ({ x, y, frame: "local" as const, unit: "m" as const });

/** Lit le brouillon et compose les paramètres à envoyer : un groupe refusé n'y entre pas, les autres restent essayables. */
export class Ecriture {
  readonly erreurs: Erreurs = {};
  readonly params: Record<string, unknown> = {};
  /** Commandes propres à la classe, envoyées dans le même lot que la modification (un seul pas d'annulation). */
  readonly autres: Commande[] = [];
  constructor(readonly b: Brouillon, readonly base: Brouillon) {}

  change(...debuts: string[]): boolean {
    return Object.keys(this.b).some((k) => debuts.some((d) => k === d || k.startsWith(`${d}.`)) && !memeContenu(this.b[k], this.base[k]));
  }
  refuser(cle: string, motif: string): void { this.erreurs[cle] ??= motif; }

  /** Compose `param` si l'un des champs `debuts` a changé et si aucun n'est refusé. */
  groupe(param: string, debuts: string[], composer: () => unknown): void {
    if (!this.change(...debuts)) return;
    const avant = Object.keys(this.erreurs).length;
    const v = composer();
    if (Object.keys(this.erreurs).length === avant) this.params[param] = v;
  }

  brut(cle: string): string { return String(this.b[cle] ?? ""); }
  texte(cle: string, exige?: string): string | null {
    const t = this.brut(cle).trim();
    if (!t && exige) this.refuser(cle, exige);
    return t || null;
  }
  case(cle: string): boolean { return this.b[cle] === true; }
  liste(cle: string): readonly Ligne[] { return (this.b[cle] ?? []) as readonly Ligne[]; }
  objets(cle: string): readonly string[] { return (this.b[cle] ?? []) as readonly string[]; }
  nombre(cle: string, r: ReglesNombre): number | null { return this.lireNombre(cle, this.brut(cle), String(this.base[cle] ?? ""), r); }
  /** Cellule d'une liste : comparée à la même ligne du modèle, retrouvée par `_id`. */
  cellule(liste: string, l: Ligne, col: string, r: Omit<ReglesNombre, "original"> & { original?: (i: number) => number | null | undefined }): number | null {
    const avant = (this.base[liste] as readonly Ligne[] | undefined) ?? [];
    // Une ligne du modèle a son rang pour identifiant : un semis de 20 000 points se lit sans recherche.
    const rang = Number(l["_id"]);
    const i = avant[rang]?.["_id"] === l["_id"] ? rang : avant.findIndex((x) => x["_id"] === l["_id"]);
    return this.lireNombre(`${liste}.${l["_id"]}.${col}`, l[col] ?? "", i < 0 ? null : (avant[i]![col] ?? ""), { ...r, original: i < 0 ? null : (r.original?.(i) ?? null) });
  }

  private lireNombre(cle: string, texte: string, avant: string | null, { original, echelle = 1, longueur = false, exige = false, positif = false, entier = false, min, max }: ReglesNombre): number | null {
    if (texte === avant && original !== null) return original;
    if (!texte.trim()) { if (exige) this.refuser(cle, NECESSAIRE); return null; }
    const v = lireSaisie(texte, echelle, longueur);
    if (v === null) { this.refuser(cle, "Nombre non reconnu."); return null; }
    if (positif && v <= 0) this.refuser(cle, "Cette valeur doit être supérieure à zéro.");
    else if (entier && !Number.isInteger(v)) this.refuser(cle, "Un nombre entier est attendu.");
    else if ((min !== undefined && v < min) || (max !== undefined && v > max)) this.refuser(cle, min !== undefined && max !== undefined ? `Valeur attendue entre ${ecrireNombre(min)} et ${ecrireNombre(max)}.` : max === undefined ? `Valeur attendue : ${ecrireNombre(min)} ou plus.` : `Valeur attendue : ${ecrireNombre(max)} ou moins.`);
    return v;
  }
}

// --- Champs communs -------------------------------------------------------------------------------------------------

export const texteChamp = (cle: string, libelle: string, max = 80, aide?: string): Champ => ({ cle, libelle, genre: "texte", max, ...(aide ? { aide } : {}) });
export const nombreChamp = (cle: string, libelle: string, unite?: string, aide?: string): ChampSimple => ({ cle, libelle, genre: "nombre", ...(unite ? { unite } : {}), ...(aide ? { aide } : {}) });
export const choixChamp = (cle: string, libelle: string, options: readonly (readonly [string, string])[]): ChampSimple => ({ cle, libelle, genre: "choix", options: options.map(([valeur, l]) => ({ valeur, libelle: l })) });
export const libelleDe = (options: readonly (readonly [string, string])[], v: unknown): string => options.find(([x]) => x === v)?.[1] ?? String(v ?? "");

/** Nom montré d'un objet ; sans nom, sa classe. Jamais son identifiant technique. */
export function nomObjet(o: OccurrenceQuelconque): Morceau {
  const p = o.params as unknown as { nom?: string | null; repere?: string | null };
  const nom = p.nom?.trim() || p.repere?.trim();
  return nom ? { donnee: nom } : `${CLASSES[o.classe].libelle} sans nom`;
}
/** Libellé d'un lot : classe, nom de l'objet, ce qui change (« Élément de structure · Poutre P1 · Section »). */
export const libelleLot = (o: OccurrenceQuelconque, sections: readonly string[]): string => [CLASSES[o.classe].libelle, ...(typeof nomObjet(o) === "string" ? [] : [texteMorceau(nomObjet(o))]), sections.join(", ")].join(" · ");
export const texteMorceau = (m: Morceau): string => (typeof m === "string" ? m : m.donnee);

/** Objets proposables à un choix : même niveau (tous si `niveauId` est `null`), classes permises, et ceux déjà choisis où qu'ils soient ; homonymes numérotés. */
export function optionsObjets(etat: ModeleAtelier, niveauId: string | null, permis: (o: OccurrenceQuelconque) => boolean, choisis: readonly string[]): Option[] {
  const vus = new Map<string, number>();
  const presents = Object.values(etat.objets)
    .filter((o) => choisis.includes(o.id) || ((niveauId === null || o.niveauId === niveauId) && permis(o)))
    .map((o) => ({ o, nom: nomObjet(o) }))
    .sort((a, b) => texteMorceau(a.nom).localeCompare(texteMorceau(b.nom), "fr", { numeric: true }) || (a.o.id < b.o.id ? -1 : 1))
    .map(({ o, nom }): Option => {
      const t = texteMorceau(nom), n = (vus.get(t) ?? 0) + 1;
      vus.set(t, n);
      return { valeur: o.id, libelle: n > 1 ? `${t} (${n})` : t, donnee: typeof nom !== "string" };
    });
  return [...presents, ...choisis.filter((id) => !etat.objets[id]).map((id): Option => ({ valeur: id, libelle: "Objet disparu" }))];
}
export const optionDe = (options: readonly Option[], v: string): Morceau => { const o = options.find((x) => x.valeur === v); return !o ? "Aucun" : o.donnee ? { donnee: o.libelle } : o.libelle; };

/** Catalogues sourcés du projet pour une ontologie ; celui déjà employé reste proposé. */
export function cataloguesPour(etat: ModeleAtelier, ontologie: string, actuel: string): { id: string; nom: string; lignes: { valeurs: Record<string, unknown> }[] }[] {
  return Object.values(etat.definitions)
    .filter((d) => String(d.classe) === "catalogue" && (d.params["ontologie"] === ontologie || d.id === actuel))
    .map((d) => ({ id: d.id, nom: d.nom, lignes: (d.params["lignes"] as { valeurs: Record<string, unknown> }[] | undefined) ?? [] }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}
export const SAISIE = "saisie";
/** Origine d'une section (dimensions saisies ou catalogue du projet) et, pour un catalogue, sa désignation. */
export function champsOrigine(prefixe: string, b: Brouillon, etat: ModeleAtelier, ontologie: string, saisies: readonly Option[] = [{ valeur: SAISIE, libelle: "Dimensions saisies" }], filtre: (v: Record<string, unknown>) => boolean = () => true): ChampSimple[] {
  const origine = String(b[`${prefixe}.origine`]);
  const cats = cataloguesPour(etat, ontologie, origine);
  const out: ChampSimple[] = [{ cle: `${prefixe}.origine`, libelle: "Origine", genre: "choix", options: [...saisies, ...cats.map((c) => ({ valeur: c.id, libelle: c.nom, donnee: true }))] }];
  if (saisies.some((s) => s.valeur === origine)) return out;
  const lignes = (cats.find((c) => c.id === origine)?.lignes ?? []).filter((l) => filtre(l.valeurs)).map((l) => String(l.valeurs["designation"] ?? "").trim()).filter(Boolean);
  const d = String(b[`${prefixe}.designation`] ?? "");
  const presente = !d || lignes.some((x) => x.toLowerCase() === d.toLowerCase());
  return [...out, { cle: `${prefixe}.designation`, libelle: "Désignation", genre: "choix", options: [{ valeur: "", libelle: "À choisir" }, ...(presente ? [] : [{ valeur: d, libelle: d, donnee: true }]), ...[...new Set(lignes)].map((x) => ({ valeur: x, libelle: x, donnee: true }))] }];
}
/** Section prise dans un catalogue ; `null` quand les dimensions sont saisies. */
export function ecrireOrigine(e: Ecriture, prefixe: string, saisies: readonly string[] = [SAISIE]): { catalogueId: string; designation: string } | null {
  const origine = e.brut(`${prefixe}.origine`);
  if (saisies.includes(origine)) return null;
  return { catalogueId: origine, designation: e.texte(`${prefixe}.designation`, "Choisissez une désignation du catalogue.") ?? "" };
}

/** Lignes collées « x ; y ; z » (point-virgule, tabulation ou espaces) : tout est lu, ou la première ligne illisible est nommée. */
export function lirePointsColles(texte: string): { points: Ligne[] } | { ligne: number } {
  const points: Ligne[] = [];
  const lignes = texte.split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const t = lignes[i]!.trim();
    if (!t) continue;
    const c = t.split(/\s*;\s*|\t+|\s+/).filter(Boolean).map((v) => nombreSaisi(v));
    if (c.length !== 3 || c.some((v) => v === null)) return { ligne: i + 1 };
    points.push({ x: ecrireNombre(c[0]), y: ecrireNombre(c[1]), z: ecrireNombre(c[2]) });
  }
  return { points };
}

// --- Essai et application -------------------------------------------------------------------------------------------

/** Message d'un réducteur : les identifiants techniques y sont remplacés par les noms. */
export function messageLisible(etat: ModeleAtelier, message: string): string {
  let t = message.replace(/^commands\[\d+\]\.\S* : /, "");
  for (const o of Object.values(etat.objets)) if (t.includes(o.id)) t = t.replace(new RegExp(`(^|[^\\w-])${o.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "g"), (_x, tete: string) => `${tete}« ${texteMorceau(nomObjet(o))} »`);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export type Essai = { etat: ModeleAtelier; objet: OccurrenceQuelconque; refus: null } | { etat: null; objet: null; refus: string };
/** Essai à blanc, local : mêmes règles que l'application, rien n'est envoyé. */
export function essayer(etat: ModeleAtelier, id: string, commandes: Commande[]): Essai {
  try {
    const r = appliquerLot(etat, { requestId: "essai", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands: commandes });
    return { etat: r.etat, objet: r.etat.objets[id]!, refus: null };
  } catch (err) {
    if (err instanceof ErreurCommande) return { etat: null, objet: null, refus: messageLisible(etat, err.message) };
    throw err;
  }
}

/** Lignes que l'autre membre a ajoutées ou changées, absentes de la saisie : « Garder ma saisie » les enlèverait. */
export function lignesPerdues(mienne: unknown, base: unknown, projet: unknown): number {
  const compte = new Map<string, number>();
  const lignes = (v: unknown) => ((v as readonly unknown[] | undefined) ?? []).map((l) => JSON.stringify(l));
  for (const l of [...lignes(base), ...lignes(mienne)]) compte.set(l, 1);
  return lignes(projet).filter((l) => !compte.has(l)).length;
}

export const champsChanges = (b: Brouillon, base: Brouillon): string[] => Object.keys(b).filter((k) => !memeContenu(b[k], base[k]));

/**
 * Ce que l'écran montre : la saisie sur les champs touchés, le modèle sur les autres. `conflits` : champs touchés que le
 * modèle a aussi changés depuis le début de la saisie ; `ailleurs` : tous les champs changés dans le modèle entre-temps.
 */
export function superposer(saisie: Brouillon, base: Brouillon, modele: Brouillon): { affiche: Brouillon; ailleurs: string[]; conflits: string[] } {
  const touches = champsChanges(saisie, base);
  const ailleurs = champsChanges(modele, base);
  return { affiche: { ...modele, ...Object.fromEntries(touches.map((k) => [k, saisie[k]!])) }, ailleurs, conflits: ailleurs.filter((k) => touches.includes(k) && !memeContenu(modele[k], saisie[k])) };
}
