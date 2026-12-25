/**
 * Étages répétés (cas 4 du catalogue des extensions, lot C1, étape 1c : D4-F5-117 ; maquette
 * `c1-etape-1c-etages-repetes.png`). Pur : ni React, ni DOM.
 *
 * « Répéter l'étage » crée n niveaux au-dessus d'un étage courant (la source), chacun lié à elle (`Niveau.lien`) : les
 * objets de la source (occurrences de la racine rattachées à son niveau) y sont copiés, décalés de l'écart d'altitude, et
 * chaque copie porte `copieDe`. Après chaque opération, `synchroniserEtagesLies` fait suivre les copies : une modification
 * de la source passe aux étages liés dans le même pas d'annulation. Une copie modifiée ou effacée sur un étage lié devient
 * une exception locale (listée dans le lien), qui n'est plus suivie, jusqu'à « Rétablir ». « Détacher » rompt le lien
 * sans rien déplacer.
 */
import type { Niveau } from "./annotations.js";
import { type Id, type Modele, type Occurrence, composer, ecrireRacineEtAnnotations, translation } from "./geometrie-libre.js";
import { NOM_NIVEAU_MAX, niveauxTries, objetsDuNiveau } from "./niveaux.js";

/** Nombre maximal d'étages créés d'un coup (choix Fadi : garde la commande lisible et le pas d'annulation raisonnable). */
export const REPETITIONS_MAX = 50;

export type ErreurRepetition = "source" | "source-liee" | "fois" | "hauteur" | "noms" | "nom-pris" | "occupe" | "absent" | "pas-lie" | "pas-exception";

export type ResultatRepetition = { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[] } | { readonly ok: false; readonly erreur: ErreurRepetition };

export interface ValeursRepetition {
  readonly fois: number;
  readonly hauteur: number;
  readonly noms: readonly string[];
}

const refus = (erreur: ErreurRepetition): ResultatRepetition => ({ ok: false, erreur });
const EPS_ALTITUDE = 1e-6;

/**
 * Noms proposés pour n étages au-dessus de la source : « R+k » suivants si la source s'appelle « RDC » ou « R+k », sinon
 * « <source> (2) », « <source> (3) »… Rien n'est supposé d'autre.
 */
export function nomsProposes(m: Modele, source: Id, fois: number): string[] {
  const s = m.annotations?.niveaux?.[source];
  if (!s || !(fois >= 1)) return [];
  const r = /^R\+(\d+)$/i.exec(s.nom.trim());
  const base = /^(rdc|rez-de-chauss[ée]e)$/i.test(s.nom.trim()) ? 0 : r ? Number(r[1]) : null;
  return Array.from({ length: Math.min(fois, REPETITIONS_MAX) }, (_, k) => (base === null ? `${s.nom} (${k + 2})` : `R+${base + k + 1}`));
}

/** Saisie du formulaire « Répéter l'étage » : nombre de fois, hauteur d'étage, noms séparés par des virgules. */
export function lireSaisieRepetition(s: { readonly fois: string; readonly hauteur: string; readonly noms: string }): { readonly valeurs: ValeursRepetition } | { readonly erreur: ErreurRepetition } {
  const fois = Number(s.fois.trim().replace(/\s*fois$/i, ""));
  if (!Number.isInteger(fois) || fois < 1 || fois > REPETITIONS_MAX) return { erreur: "fois" };
  const hauteur = Number(s.hauteur.trim().replace(/\s*m$/i, "").replace(",", "."));
  if (!Number.isFinite(hauteur) || hauteur <= 0) return { erreur: "hauteur" };
  const noms = s.noms.split(",").map((x) => x.trim());
  if (noms.length !== fois || noms.some((x) => x === "" || x.length > NOM_NIVEAU_MAX)) return { erreur: "noms" };
  return { valeurs: { fois, hauteur, noms } };
}

/** Champs d'une occurrence qui ne passent pas à sa copie liée (propres à l'objet ou à son étage). */
export function attributsCopiables(o: Occurrence): Omit<Occurrence, "id" | "transformation"> {
  const { id: _i, transformation: _t, niveau: _n, verrouille: _v, ifc: _f, ouverture: _o, repere: _r, copieDe: _c, ...reste } = o;
  return reste;
}

/** Copie attendue d'un objet de la source sur l'étage lié `l` (décalée de l'écart d'altitude des deux niveaux). */
function copieAttendue(o: Occurrence, source: Niveau, l: Niveau, id: Id): Occurrence {
  return { ...attributsCopiables(o), id, transformation: composer(translation({ x: 0, y: 0, z: l.altitude - source.altitude }), o.transformation), niveau: l.id, copieDe: o.id };
}

/** Deux occurrences égales (transformation à 1e-9 près, autres champs à l'identique, ordre des clés indifférent). */
function memeOccurrence(a: Occurrence, b: Occurrence): boolean {
  if (a.transformation.length !== b.transformation.length || a.transformation.some((x, i) => Math.abs(x - b.transformation[i]!) > 1e-9)) return false;
  const tri = (o: Occurrence): string => {
    const { transformation: _t, ...r } = o;
    return JSON.stringify(Object.entries(r).sort(([x], [y]) => x.localeCompare(y)));
  };
  return tri(a) === tri(b);
}

/** Étages liés à une source, du plus bas au plus haut. */
export function etagesLies(m: Modele, source: Id): Niveau[] {
  return niveauxTries(m)
    .filter((n) => n.lien?.source === source)
    .reverse();
}

/**
 * Répète un étage : `fois` niveaux nommés au-dessus de la source, de hauteur `hauteur`, le premier à l'altitude de la source
 * plus `hauteur` ; chacun lié à la source et rempli de copies de ses objets. Un pas. Refus nommés : source absente ou
 * elle-même liée, nom pris, altitude déjà occupée par un niveau.
 */
export function repeterEtage(m: Modele, source: Id, v: ValeursRepetition): ResultatRepetition {
  const s = m.annotations?.niveaux?.[source];
  if (!s) return refus("source");
  if (s.lien) return refus("source-liee");
  if (!Number.isInteger(v.fois) || v.fois < 1 || v.fois > REPETITIONS_MAX) return refus("fois");
  if (!Number.isFinite(v.hauteur) || v.hauteur <= 0) return refus("hauteur");
  const noms = v.noms.map((x) => x.trim());
  if (noms.length !== v.fois || noms.some((x) => x === "" || x.length > NOM_NIVEAU_MAX)) return refus("noms");
  const cles = noms.map((x) => x.toLocaleLowerCase("fr"));
  const pris = new Set(niveauxTries(m).map((n) => n.nom.toLocaleLowerCase("fr")));
  if (new Set(cles).size !== cles.length || cles.some((c) => pris.has(c))) return refus("nom-pris");
  const altitudes = noms.map((_, k) => Math.round((s.altitude + (k + 1) * v.hauteur) * 1e9) / 1e9);
  const haut = altitudes[altitudes.length - 1]!;
  if (niveauxTries(m).some((n) => n.altitude > s.altitude + EPS_ALTITUDE && n.altitude <= haut + EPS_ALTITUDE)) return refus("occupe");
  const r = ecrireRacineEtAnnotations(m, (_occ, a, id) => {
    const ids: Id[] = [];
    noms.forEach((nom, k) => {
      const n = id("n");
      a.niveaux[n] = { id: n, nom, altitude: altitudes[k]!, hauteur: v.hauteur, ...(s.solFini !== undefined && s.solFini < v.hauteur ? { solFini: s.solFini } : {}), lien: { source } };
      ids.push(n);
    });
    return ids;
  });
  return { ok: true, modele: synchroniserEtagesLies(m, r.modele), ids: r.extra };
}

/**
 * Fait suivre les copies des étages liés après une opération (`avant` → `apres`), dans le même pas :
 * 1. une copie suivie que l'opération a modifiée (autrement que par le suivi lui-même) ou effacée devient une exception ;
 * 2. chaque objet de la source sans exception a sa copie à jour sur chaque étage lié (créée, remplacée) ;
 * 3. une copie suivie dont l'objet source n'existe plus est retirée ;
 * 4. un étage dont la source a disparu est détaché (ses objets restent, sans marque de copie).
 * Rend `apres` inchangé (même objet) s'il n'y a rien à faire.
 */
export function synchroniserEtagesLies(avant: Modele, apres: Modele): Modele {
  const niveaux = apres.annotations?.niveaux ?? {};
  const lies = Object.values(niveaux).filter((n) => n.lien);
  const orphelines = Object.values(apres.racine.occurrences).filter((o) => o.copieDe !== undefined && !niveaux[o.niveau ?? ""]?.lien);
  if (lies.length === 0 && orphelines.length === 0) return apres;
  const occ = apres.racine.occurrences;
  const source = (l: Niveau): Niveau | null => (l.lien ? (niveaux[l.lien.source] ?? null) : null);
  // 1. Exceptions nouvelles, par étage lié.
  const exceptions = new Map<Id, Set<Id>>();
  for (const l of lies) {
    const ex = new Set(l.lien!.exceptions ?? []);
    const s = source(l);
    // Une copie qui était déjà une exception avant l'opération n'en redevient pas une (Rétablir la retire de la liste).
    const exAvant = new Set(avant.annotations?.niveaux?.[l.id]?.lien?.exceptions ?? []);
    if (s) {
      for (const a of Object.values(avant.racine.occurrences)) {
        if (a.copieDe === undefined || a.niveau !== l.id || ex.has(a.copieDe) || exAvant.has(a.copieDe)) continue;
        const b = occ[a.id];
        const src = occ[a.copieDe];
        if (!src || src.niveau !== s.id) continue;
        if (!b || b.niveau !== l.id) ex.add(a.copieDe);
        else if (!memeOccurrence(a, b) && !memeOccurrence(b, copieAttendue(src, s, l, b.id))) ex.add(a.copieDe);
      }
    }
    exceptions.set(l.id, ex);
  }
  // 2–4. Écriture, seulement si quelque chose change.
  let change = orphelines.length > 0;
  const plan: { remplacer: Occurrence[]; creer: { o: Occurrence; s: Niveau; l: Niveau }[]; retirer: Id[]; liens: Map<Id, Niveau> } = { remplacer: [], creer: [], retirer: [], liens: new Map() };
  for (const l of lies) {
    const s = source(l);
    const ex = exceptions.get(l.id)!;
    if (!s) {
      change = true;
      const { lien: _l, ...reste } = l;
      plan.liens.set(l.id, reste);
      for (const o of Object.values(occ)) if (o.niveau === l.id && o.copieDe !== undefined) orphelines.push(o);
      continue;
    }
    const copies = new Map<Id, Occurrence>();
    for (const o of Object.values(occ)) {
      if (o.niveau !== l.id || o.copieDe === undefined) continue;
      const deja = copies.get(o.copieDe);
      if (!deja) {
        copies.set(o.copieDe, o);
        continue;
      }
      // Doublon (Copier une copie sur l'étage lié) : la copie suivie reste celle qui l'était avant l'opération ; l'autre
      // devient un objet indépendant, laissé où il a été posé.
      const suivi = (x: Occurrence) => avant.racine.occurrences[x.id]?.copieDe === o.copieDe;
      const garde = suivi(deja) ? deja : suivi(o) ? o : deja.id < o.id ? deja : o;
      copies.set(o.copieDe, garde);
      orphelines.push(garde === deja ? o : deja);
      change = true;
    }
    const objets = new Set(objetsDuNiveau(apres, s.id));
    for (const o of objets) {
      if (ex.has(o)) continue;
      const c = copies.get(o);
      if (!c) {
        plan.creer.push({ o: occ[o]!, s, l });
        change = true;
      } else {
        const attendue = copieAttendue(occ[o]!, s, l, c.id);
        if (!memeOccurrence(c, attendue)) {
          plan.remplacer.push(attendue);
          change = true;
        }
      }
    }
    for (const [o, c] of copies) {
      if (objets.has(o)) continue;
      // Objet source disparu : une copie suivie part avec lui ; une exception (travail local) reste, devenue indépendante.
      if (ex.has(o)) orphelines.push(c);
      else plan.retirer.push(c.id);
      change = true;
    }
    // Exceptions dont l'objet source a disparu : plus rien à suivre, elles sortent de la liste.
    const gardees = [...ex].filter((o) => objets.has(o)).sort();
    const avantEx = [...(l.lien!.exceptions ?? [])].sort();
    if (gardees.join("|") !== avantEx.join("|")) {
      change = true;
      plan.liens.set(l.id, { ...l, lien: gardees.length > 0 ? { source: s.id, exceptions: gardees } : { source: s.id } });
    }
  }
  if (!change) return apres;
  return ecrireRacineEtAnnotations(apres, (o, a, id) => {
    for (const x of orphelines) {
      const cur = o.get(x.id);
      if (!cur) continue;
      const { copieDe: _c, ...reste } = cur;
      o.set(x.id, reste);
    }
    for (const r of plan.remplacer) o.set(r.id, r);
    for (const c of plan.creer) {
      const k = id("o");
      o.set(k, copieAttendue(c.o, c.s, c.l, k));
    }
    for (const k of plan.retirer) o.delete(k);
    for (const [k, n] of plan.liens) a.niveaux[k] = n;
  }).modele;
}

/** Rétablit une exception : la copie redevient suivie (remise à l'image de la source, ou recréée) au prochain suivi. Un pas. */
export function retablirException(m: Modele, etage: Id, objet: Id): ResultatRepetition {
  const l = m.annotations?.niveaux?.[etage];
  if (!l) return refus("absent");
  if (!l.lien) return refus("pas-lie");
  if (!(l.lien.exceptions ?? []).includes(objet)) return refus("pas-exception");
  const reste = l.lien.exceptions!.filter((x) => x !== objet);
  const r = ecrireRacineEtAnnotations(m, (o, a) => {
    a.niveaux[etage] = { ...l, lien: reste.length > 0 ? { source: l.lien!.source, exceptions: reste } : { source: l.lien!.source } };
    // La copie locale modifiée est retirée : le suivi pose la copie à l'image de la source.
    for (const x of [...o.values()]) if (x.niveau === etage && x.copieDe === objet) o.delete(x.id);
  });
  return { ok: true, modele: synchroniserEtagesLies(r.modele, r.modele), ids: [etage] };
}

/** Détache un étage lié : le lien et les marques de copie sont retirés, rien ne bouge. Un pas. */
export function detacherEtage(m: Modele, etage: Id): ResultatRepetition {
  const l = m.annotations?.niveaux?.[etage];
  if (!l) return refus("absent");
  if (!l.lien) return refus("pas-lie");
  const r = ecrireRacineEtAnnotations(m, (o, a) => {
    const { lien: _l, ...reste } = l;
    a.niveaux[etage] = reste;
    for (const x of [...o.values()]) {
      if (x.niveau !== etage || x.copieDe === undefined) continue;
      const { copieDe: _c, ...sans } = x;
      o.set(x.id, sans);
    }
  });
  return { ok: true, modele: r.modele, ids: [etage] };
}

/** Lien d'un étage pour le tableau : étage lié (source, nombre d'exceptions), source (nombre d'étages liés) ou rien. */
export type EtatLien = { readonly genre: "lie"; readonly source: Niveau; readonly exceptions: readonly Id[] } | { readonly genre: "source"; readonly lies: number } | { readonly genre: "aucun" };

export function etatLien(m: Modele, etage: Id): EtatLien {
  const n = m.annotations?.niveaux?.[etage];
  const s = n?.lien ? m.annotations?.niveaux?.[n.lien.source] : undefined;
  if (n?.lien && s) return { genre: "lie", source: s, exceptions: n.lien.exceptions ?? [] };
  const lies = n ? etagesLies(m, etage).length : 0;
  return lies > 0 ? { genre: "source", lies } : { genre: "aucun" };
}
