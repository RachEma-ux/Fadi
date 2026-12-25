/**
 * Lecture d'un fichier KML / KMZ de site (lot SU-3) **dans le navigateur seulement** : le fichier n'est jamais envoyé, ni à
 * l'API de Fadi ni à un tiers ; seule la géométrie que l'utilisateur retient (`geometrieDepuisKml`) part ensuite vers
 * l'API, dans son espace privé.
 *
 * Ce qui est lu : les polygones (`Polygon`, `LinearRing`, `MultiGeometry`), contour et trous, en WGS 84 (longitude,
 * latitude ; l'altitude est écartée et signalée). Ce qui est écarté, avec un compte rendu : lignes, points, superpositions
 * d'images, modèles 3D, trajets. Rien n'est deviné ni corrigé : une coordonnée illisible refuse le fichier.
 *
 * Lecteur écrit pour GeoData : le lecteur KML de la Planche (`sandbox-planche-model/kml.ts`) est hors des frontières de
 * GeoData (tests d'indépendance) et pose sa lecture dans un dessin ; celui-ci rend une géométrie de site. KMZ : archive ZIP
 * lue sans bibliothèque ni réseau (méthodes « stockée » et « deflate », décompression par les flux intégrés au navigateur,
 * taille bornée, CRC contrôlé). Pur : ni React, ni DOM.
 */
import type { Anneau, GeometrieSite, Position } from "./site-prive.js";

/** Bornes de lecture (techniques). */
export const LIMITES_KML = Object.freeze({ octets: 20 * 1024 * 1024, deplie: 64 * 1024 * 1024 });

export interface PolygoneKml {
  /** Nom du repère (chemin des dossiers compris), ou « Polygone n ». */
  readonly nom: string;
  /** Rang dans son repère quand celui-ci porte plusieurs surfaces (MultiGeometry) ; absent sinon. */
  readonly partie?: { readonly rang: number; readonly total: number };
  /** Contour puis trous, anneaux fermés. */
  readonly anneaux: readonly Anneau[];
}

export interface CompteRenduKml {
  readonly lignes: number;
  readonly points: number;
  readonly superpositions: number;
  readonly modeles3d: number;
  readonly trajets: number;
  /** Des altitudes étaient données : elles ne sont pas conservées. */
  readonly altitudesEcartees: boolean;
}

export interface LectureKmlSite {
  readonly nom: string;
  readonly polygones: readonly PolygoneKml[];
  readonly ecartes: CompteRenduKml;
}

export class ErreurKmlSite extends Error {}

// ——— XML minimal (éléments, texte ; attributs, commentaires, CDATA et instructions ignorés ou lus) ———

interface Noeud { readonly nom: string; readonly enfants: Noeud[]; texte: string }

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decoder = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITES[e] ?? m)));
/** Nom local (préfixe d'espace de noms retiré : `kml:Placemark` → `Placemark`). */
const local = (n: string) => n.slice(n.indexOf(":") + 1);

function lireXml(t: string): Noeud {
  const racine: Noeud = { nom: "#", enfants: [], texte: "" };
  const pile: Noeud[] = [racine];
  let i = 0;
  while (i < t.length) {
    const lt = t.indexOf("<", i);
    const sommet = pile[pile.length - 1]!;
    if (lt < 0) { sommet.texte += decoder(t.slice(i)); break; }
    if (lt > i) sommet.texte += decoder(t.slice(i, lt));
    if (t.startsWith("<!--", lt)) { const f = t.indexOf("-->", lt); if (f < 0) throw new ErreurKmlSite("Commentaire XML non fermé."); i = f + 3; continue; }
    if (t.startsWith("<![CDATA[", lt)) { const f = t.indexOf("]]>", lt); if (f < 0) throw new ErreurKmlSite("Section CDATA non fermée."); sommet.texte += t.slice(lt + 9, f); i = f + 3; continue; }
    if (t[lt + 1] === "?" || t[lt + 1] === "!") { const f = t.indexOf(">", lt); if (f < 0) throw new ErreurKmlSite("Balise non fermée."); i = f + 1; continue; }
    const f = t.indexOf(">", lt);
    if (f < 0) throw new ErreurKmlSite("Balise non fermée.");
    const corps = t.slice(lt + 1, f);
    if (corps.startsWith("/")) {
      const nom = local(corps.slice(1).trim());
      if (pile.length < 2 || pile[pile.length - 1]!.nom !== nom) throw new ErreurKmlSite(`Balise fermante inattendue : ${nom}.`);
      pile.pop();
    } else {
      const auto = corps.endsWith("/");
      const nom = local((/^[^\s/>]+/.exec(corps) ?? [""])[0]);
      if (!nom) throw new ErreurKmlSite("Balise sans nom.");
      const n: Noeud = { nom, enfants: [], texte: "" };
      sommet.enfants.push(n);
      if (!auto) pile.push(n);
    }
    i = f + 1;
  }
  if (pile.length !== 1) throw new ErreurKmlSite("Document XML incomplet.");
  const r = racine.enfants[0];
  if (!r) throw new ErreurKmlSite("Document XML vide.");
  return r;
}

const enfant = (n: Noeud | undefined, nom: string) => n?.enfants.find((e) => e.nom === nom);
const compter = (n: Noeud, noms: readonly string[]): number => (noms.includes(n.nom) ? 1 : 0) + n.enfants.reduce((s, e) => s + compter(e, noms), 0);

// ——— KML ———

function anneau(n: Noeud | undefined, altitudes: { vu: boolean }): Position[] {
  const c = enfant(n, "coordinates");
  if (!c) return [];
  const r: Position[] = [];
  for (const tuple of c.texte.trim().split(/\s+/)) {
    if (!tuple) continue;
    const v = tuple.split(",").map(Number);
    const [lon, lat] = v;
    if (v.length < 2 || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon!) > 180 || Math.abs(lat!) > 90) throw new ErreurKmlSite(`Coordonnée KML illisible : « ${tuple.slice(0, 40)} ».`);
    if (v.length > 2 && v[2] !== 0) altitudes.vu = true;
    const p: Position = [lon!, lat!];
    const der = r[r.length - 1];
    if (!der || der[0] !== p[0] || der[1] !== p[1]) r.push(p);
  }
  if (r.length >= 3 && (r[0]![0] !== r[r.length - 1]![0] || r[0]![1] !== r[r.length - 1]![1])) r.push(r[0]!);
  return r.length >= 4 ? r : [];
}

/** Lit un texte KML. */
export function lireKmlSite(texte: string): LectureKmlSite {
  const racine = lireXml(texte.replace(/^﻿/, ""));
  if (racine.nom !== "kml") throw new ErreurKmlSite("Ce fichier n'est pas un KML (élément racine kml absent).");
  const polygones: PolygoneKml[] = [];
  const altitudes = { vu: false };
  let lignes = 0, points = 0;
  const nomDe = (n: Noeud) => (enfant(n, "name")?.texte ?? "").trim();
  const geometrie = (g: Noeud, nom: string) => {
    if (g.nom === "MultiGeometry") { for (const e of g.enfants) geometrie(e, nom); return; }
    if (g.nom === "Point") points++;
    else if (g.nom === "LineString") lignes++;
    else if (g.nom === "LinearRing") {
      const a = anneau(g, altitudes);
      if (a.length) polygones.push({ nom: nom || `Polygone ${polygones.length + 1}`, anneaux: [a] });
    } else if (g.nom === "Polygon") {
      const ext = anneau(enfant(enfant(g, "outerBoundaryIs"), "LinearRing"), altitudes);
      const trous = g.enfants.filter((e) => e.nom === "innerBoundaryIs").map((e) => anneau(enfant(e, "LinearRing"), altitudes)).filter((a) => a.length);
      if (ext.length) polygones.push({ nom: nom || `Polygone ${polygones.length + 1}`, anneaux: [ext, ...trous] });
    }
  };
  const parcourir = (n: Noeud, chemin: string) => {
    for (const e of n.enfants) {
      if (e.nom === "Folder" || e.nom === "Document") parcourir(e, e.nom === "Folder" && nomDe(e) ? (chemin ? `${chemin} / ${nomDe(e)}` : nomDe(e)) : chemin);
      else if (e.nom === "Placemark") {
        const nom = nomDe(e);
        const debut = polygones.length;
        for (const g of e.enfants) geometrie(g, nom ? (chemin ? `${chemin} / ${nom}` : nom) : "");
        // Plusieurs surfaces sous un même nom : chacune porte son rang, sinon la liste ne permet pas de choisir.
        const total = polygones.length - debut;
        if (total > 1) for (let i = 0; i < total; i++) polygones[debut + i] = { ...polygones[debut + i]!, partie: { rang: i + 1, total } };
      }
    }
  };
  parcourir(racine, "");
  const doc = enfant(racine, "Document");
  return {
    nom: (doc ? nomDe(doc) : "") || "KML",
    polygones,
    ecartes: {
      lignes, points,
      superpositions: compter(racine, ["GroundOverlay", "ScreenOverlay", "PhotoOverlay"]),
      modeles3d: compter(racine, ["Model"]),
      trajets: compter(racine, ["Track", "MultiTrack"]),
      altitudesEcartees: altitudes.vu,
    },
  };
}

// ——— KMZ (ZIP) ———

const TABLE_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (d: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = TABLE_CRC[(c ^ d[i]!) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Signature d'une archive ZIP (« PK\x03\x04 »). */
export const estKmz = (d: Uint8Array): boolean => d.length >= 4 && d[0] === 0x50 && d[1] === 0x4b && d[2] === 0x03 && d[3] === 0x04;

async function inflerBorne(octets: Uint8Array, max: number): Promise<Uint8Array | null> {
  const source = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(octets); c.close(); } });
  const lecteur = source.pipeThrough(new DecompressionStream("deflate-raw") as unknown as TransformStream<Uint8Array, Uint8Array>).getReader();
  const morceaux: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.length;
      if (total > max) { await lecteur.cancel().catch(() => undefined); return null; }
      morceaux.push(value);
    }
  } catch { return null; }
  const r = new Uint8Array(total);
  let k = 0;
  for (const m of morceaux) { r.set(m, k); k += m.length; }
  return r;
}

/** Texte du KML d'une archive KMZ (`doc.kml` d'abord, sinon le premier `.kml`), lu sans réseau. */
export async function kmlDeKmz(d: Uint8Array): Promise<string> {
  if (d.length > LIMITES_KML.octets) throw new ErreurKmlSite("Fichier trop volumineux.");
  if (!estKmz(d)) throw new ErreurKmlSite("Ce fichier n'est pas un KMZ (archive ZIP illisible).");
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let fin = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new ErreurKmlSite("Archive KMZ illisible (répertoire central absent).");
  const nombre = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const entrees: { nom: string; methode: number; crc: number; brut: Uint8Array; taille: number }[] = [];
  for (let k = 0; k < nombre; k++) {
    if (p + 46 > d.length || v.getUint32(p, true) !== 0x02014b50) throw new ErreurKmlSite("Archive KMZ illisible.");
    const methode = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), taille = v.getUint32(p + 20, true), deplie = v.getUint32(p + 24, true);
    const ln = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comm = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(d.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + extra + comm;
    if (loc + 30 > d.length || v.getUint32(loc, true) !== 0x04034b50) throw new ErreurKmlSite("Archive KMZ illisible.");
    const debut = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true);
    if (!nom.endsWith("/")) entrees.push({ nom, methode, crc, brut: d.subarray(debut, debut + taille), taille: deplie });
  }
  const e = entrees.find((x) => x.nom.toLowerCase() === "doc.kml") ?? entrees.find((x) => x.nom.toLowerCase().endsWith(".kml"));
  if (!e) throw new ErreurKmlSite("KMZ sans fichier .kml.");
  if (e.taille > LIMITES_KML.deplie) throw new ErreurKmlSite("KML de l'archive trop volumineux.");
  const octets = e.methode === 0 ? e.brut : e.methode === 8 ? await inflerBorne(e.brut, e.taille) : null;
  if (!octets || octets.length !== e.taille || crc32(octets) !== e.crc) throw new ErreurKmlSite("KML de l'archive illisible (compression ou contrôle CRC).");
  return new TextDecoder().decode(octets);
}

/** Lit un fichier KML ou KMZ (selon sa signature) : rien ne sort du navigateur. */
export async function lireFichierKmlSite(octets: Uint8Array): Promise<LectureKmlSite> {
  if (octets.length > LIMITES_KML.octets) throw new ErreurKmlSite("Fichier trop volumineux.");
  return lireKmlSite(estKmz(octets) ? await kmlDeKmz(octets) : new TextDecoder().decode(octets));
}

/**
 * Géométrie du site depuis les polygones **choisis** (indices dans `lecture.polygones`) : Polygon pour un seul,
 * MultiPolygon pour plusieurs ; aucun choix, aucune géométrie.
 */
export function geometrieDepuisKml(lecture: LectureKmlSite, choisis: readonly number[]): GeometrieSite | null {
  const p = [...new Set(choisis)].sort((a, b) => a - b).map((i) => lecture.polygones[i]).filter((x): x is PolygoneKml => !!x);
  if (!p.length) return null;
  return p.length === 1
    ? { repere: "geographic", type: "Polygon", coordinates: p[0]!.anneaux }
    : { repere: "geographic", type: "MultiPolygon", coordinates: p.map((x) => x.anneaux) };
}
