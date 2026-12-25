import { lignesCsvFluides } from "./fluides.js";
/**
 * Nomenclature électrique (famille F21, lot 3 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot3a-nomenclature.png` et `f21-lot3b-export-csv.png`, validation n° 109 du 05.12.2026). Pur : ni React, ni DOM.
 *
 * Comptage seul de ce qui est posé : appareils par local et par appareil (élément de bibliothèque, sinon genre), repères
 * regroupés ; câbles par circuit (désignation saisie, nombre, longueur réserves comprises, « non évaluée » sans câble).
 * Aucun prix, aucune section, aucune norme. Le fichier CSV (point-virgule, UTF-8 avec BOM, comme le débit) est un
 * document produit : ses libellés restent en français.
 */
import type { Id, Modele } from "./geometrie-libre.js";
import { locauxTries } from "./locaux.js";
import { type AppareilElectrique, type GenreAppareil, circuits, longueurCable } from "./reseaux-electriques.js";

/** Libellés des genres dans le fichier exporté (document produit, non traduit). */
export const LIBELLES_GENRE_CSV: Readonly<Record<GenreAppareil, string>> = { prise: "Prise", interrupteur: "Interrupteur", "point-lumineux": "Point lumineux", luminaire: "Luminaire", tableau: "Tableau", boite: "Boîte" };

export interface LigneNomenclatureAppareils {
  /** Local (identifiant) ; `null` = hors local. */
  readonly local: Id | null;
  readonly nomLocal: string | null;
  readonly genre: GenreAppareil;
  /** Élément de bibliothèque cité ; `null` = symbole conventionnel du genre. */
  readonly element: AppareilElectrique["element"];
  readonly reperes: readonly string[];
  readonly nombre: number;
}

export interface LigneNomenclatureCables {
  readonly circuit: Id;
  readonly nom: string;
  /** Désignation saisie au circuit ; `null` = non saisie. */
  readonly cable: string | null;
  /** « P1 à P2 » pour chaque câble. */
  readonly trajets: readonly string[];
  readonly nombre: number;
  /** Somme des câbles, réserves comprises ; `null` = aucun câble (non évaluée). */
  readonly longueur: number | null;
  /** Au moins une réserve saisie. */
  readonly avecReserve: boolean;
}

const naturel = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true });

/** Appareils comptés par local puis par appareil ; les locaux dans l'ordre des numéros, « hors local » en dernier. */
export function nomenclatureAppareils(m: Modele): readonly LigneNomenclatureAppareils[] {
  const locaux = locauxTries(m);
  const rang = new Map(locaux.map((l, i) => [l.id, i] as const));
  const groupes = new Map<string, { local: Id | null; genre: GenreAppareil; element: AppareilElectrique["element"]; reperes: string[] }>();
  for (const a of Object.values(m.annotations?.appareils ?? {})) {
    const local = a.local && m.annotations?.locaux?.[a.local] ? a.local : null;
    const cle = `${local ?? ""}|${a.element ? `e:${a.element.id}:${a.element.version}` : `g:${a.genre}`}`;
    const g = groupes.get(cle) ?? { local, genre: a.genre, element: a.element, reperes: [] };
    g.reperes.push(a.repere);
    groupes.set(cle, g);
  }
  const designation = (g: { genre: GenreAppareil; element: AppareilElectrique["element"] }) => g.element?.nom ?? LIBELLES_GENRE_CSV[g.genre];
  return [...groupes.values()]
    .map((g) => {
      const l = g.local ? m.annotations!.locaux![g.local]! : null;
      return { local: g.local, nomLocal: l ? l.nom || l.numero : null, genre: g.genre, element: g.element, reperes: [...g.reperes].sort(naturel), nombre: g.reperes.length };
    })
    .sort((a, b) => (a.local === null ? 1 : 0) - (b.local === null ? 1 : 0) || (rang.get(a.local ?? "") ?? 0) - (rang.get(b.local ?? "") ?? 0) || naturel(designation(a), designation(b)) || naturel(a.reperes[0] ?? "", b.reperes[0] ?? ""));
}

/** Câbles par circuit, dans l'ordre des circuits ; un circuit sans câble garde sa ligne (longueur non évaluée). */
export function nomenclatureCables(m: Modele): readonly LigneNomenclatureCables[] {
  const cab = Object.values(m.annotations?.cables ?? {});
  const rep = (id: Id) => m.annotations?.appareils?.[id]?.repere ?? "?";
  return circuits(m).map((c) => {
    const siens = cab.filter((x) => x.circuit === c.id).sort((a, b) => naturel(rep(a.depart), rep(b.depart)) || naturel(rep(a.arrivee), rep(b.arrivee)));
    return {
      circuit: c.id,
      nom: c.nom,
      cable: c.cable,
      trajets: siens.map((x) => `${rep(x.depart)} à ${rep(x.arrivee)}`),
      nombre: siens.length,
      longueur: siens.length ? siens.reduce((s, x) => s + longueurCable(x), 0) : null,
      avecReserve: siens.some((x) => x.reserve !== null),
    };
  });
}

/**
 * Repères regroupés pour l'affichage : une suite d'au moins trois numéros consécutifs d'un même préfixe devient
 * « P1 à P3 », le reste est séparé par des virgules (« L1, L2 »). `liaison` est le mot d'interface entre les bornes
 * (« à » par défaut, traduit par l'interface).
 */
export function reperesRegroupes(reperes: readonly string[], liaison = "à"): string {
  const parties: string[] = [];
  let i = 0;
  while (i < reperes.length) {
    const x = /^(.*?)(\d+)$/.exec(reperes[i]!);
    let j = i;
    if (x) {
      while (j + 1 < reperes.length) {
        const y = /^(.*?)(\d+)$/.exec(reperes[j + 1]!);
        if (!y || y[1] !== x[1] || Number(y[2]) !== Number(x[2]) + (j + 1 - i)) break;
        j++;
      }
    }
    if (j - i >= 2) parties.push(`${reperes[i]} ${liaison} ${reperes[j]}`);
    else for (let k = i; k <= j; k++) parties.push(reperes[k]!);
    i = j + 1;
  }
  return parties.join(", ");
}

const texte = (v: string) => `"${v.replace(/"/g, '""')}"`;
const metres = (x: number) => (Math.round(x * 1000) / 1000).toFixed(3).replace(".", ",");

/** Fichier « nomenclature-electrique.csv » : une ligne par local et appareil, une par circuit, puis le total. */
export function csvNomenclatureElectrique(m: Modele): string {
  const app = nomenclatureAppareils(m);
  const cab = nomenclatureCables(m);
  const entete = ["Section", "Local / circuit", "Désignation", "Repère(s)", "Nombre (u)", "Longueur (m)", "Source"].map(texte).join(";");
  const lignesA = app.map((l) =>
    [texte("Appareils"), texte(l.nomLocal ?? "hors local"), texte(l.element?.nom ?? LIBELLES_GENRE_CSV[l.genre]), texte(l.reperes.join(", ")), String(l.nombre), "", texte(l.element ? `bibliothèque v${l.element.version}, fichier sourcé` : "symbole conventionnel")].join(";"),
  );
  const lignesC = cab.map((l) =>
    [texte("Câbles"), texte(l.nom), texte(l.cable ?? "non saisi"), texte(l.trajets.join(" ; ")), String(l.nombre), l.longueur === null ? texte("non évaluée") : metres(l.longueur), l.nombre ? texte(l.avecReserve ? "tracé + réserve saisie" : "tracé") : ""].join(";"),
  );
  const nA = app.reduce((s, l) => s + l.nombre, 0);
  const nC = cab.reduce((s, l) => s + l.nombre, 0);
  const evaluees = cab.filter((l) => l.longueur !== null);
  const total = [texte("Total"), "", "", "", texte(`${nA} appareil${nA > 1 ? "s" : ""}, ${nC} câble${nC > 1 ? "s" : ""}`), evaluees.length ? metres(evaluees.reduce((s, l) => s + l.longueur!, 0)) : texte("non évaluée"), ""].join(";");
  return "﻿" + [entete, ...lignesA, ...lignesC, total, ...(m.annotations?.fluides ? lignesCsvFluides(m.annotations.fluides) : [])].join("\r\n") + "\r\n";
}
