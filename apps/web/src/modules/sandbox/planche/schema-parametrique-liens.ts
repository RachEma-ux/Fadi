/**
 * Extension F18, M1 : relier et délier dans le graphe d'un schéma. Pur : ni React, ni DOM.
 *
 * Un port d'entrée est un champ de référence d'un nœud (`a`, `origine.1`, `entrees.2`…) ; relier y écrit l'id d'un
 * nœud source, délier le vide. Le fichier de schéma ne change pas de format : seuls ces champs existants bougent, la
 * disposition reste automatique (D-M1-1). Le contrôle d'un lien est celui de la compilation (`validerSchema`) : une
 * boucle, un type ou une unité refusés sur le nœud relié refusent le lien, avec leur motif.
 */
import { portSchemaCompatible, refsSchema, SIGNATURES_SCHEMA, validerSchema, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";

/** Port d'entrée d'un nœud : clé stable (`a`, `origine.0`, `entrees.1`, `apres`), valeur actuelle (id ou vide). */
export interface PortEntreeSchema {
  readonly cle: string;
  readonly valeur: string;
  /** Port facultatif (entrée facultative d'un appel, ordre « après »). */
  readonly facultatif: boolean;
}
export type MotifLienSchema = "cycle" | "type" | "unite" | "soi" | "port";

const xyz = ["0", "1", "2"] as const;
/** Ports d'entrée d'un nœud, dans l'ordre du dessin (de haut en bas). */
export function portsEntreeSchema(n: NoeudSchema): readonly PortEntreeSchema[] {
  const p = (cle: string, valeur: string | undefined, facultatif = false): PortEntreeSchema => ({ cle, valeur: valeur ?? "", facultatif });
  switch (n.type) {
    case "calcul":
      return n.operation === "sinus" || n.operation === "cosinus" || n.operation === "radians" ? [p("a", n.a)] : [p("a", n.a), p("b", n.b)];
    case "serie":
      return [p("nombre", n.nombre), p("debut", n.debut), p("pas", n.pas)];
    case "geometrie":
      return [...xyz.map((i) => p(`origine.${i}`, n.origine[Number(i)])), ...xyz.map((i) => p(`mesure.${i}`, n.mesure[Number(i)]))];
    case "point":
      return xyz.map((i) => p(`xyz.${i}`, n.xyz[Number(i)]));
    case "indice":
      return [p("liste", n.liste), p("indice", n.indice)];
    case "appel": {
      const s = SIGNATURES_SCHEMA[n.fonction];
      // Une entrée facultative ne se relie qu'après les précédentes (entrées positionnelles).
      const entrees = s.entrees.filter((e, i) => !e.facultatif || i <= n.entrees.length).map((e, i) => p(`entrees.${i}`, n.entrees[i], !!e.facultatif));
      return [...entrees, p("apres", n.apres, true)];
    }
    default:
      return [];
  }
}

/** Écrit `source` (ou le vide) dans le port `cle` du nœud ; `null` si le port n'existe pas. */
export function ecrirePortSchema(n: NoeudSchema, cle: string, source: string): NoeudSchema | null {
  if (!portsEntreeSchema(n).some((x) => x.cle === cle)) return null;
  const [champ, rang] = cle.split(".") as [string, string | undefined];
  const i = rang === undefined ? -1 : Number(rang);
  const triplet = (t: readonly [string, string, string]): [string, string, string] => {
    const r: [string, string, string] = [t[0], t[1], t[2]];
    r[i] = source;
    return r;
  };
  switch (n.type) {
    case "calcul":
      return champ === "a" ? { ...n, a: source } : { ...n, b: source };
    case "serie":
      return { ...n, [champ]: source };
    case "geometrie":
      return champ === "origine" ? { ...n, origine: triplet(n.origine) } : { ...n, mesure: triplet(n.mesure) };
    case "point":
      return { ...n, xyz: triplet(n.xyz) };
    case "indice":
      return { ...n, [champ]: source };
    case "appel": {
      if (champ === "apres") {
        const { apres: _a, ...reste } = n;
        return source ? { ...reste, apres: source } : reste;
      }
      const s = SIGNATURES_SCHEMA[n.fonction];
      const entrees = [...n.entrees];
      // Délier une entrée facultative la retire avec les suivantes, comme la fiche du nœud.
      if (!source && s.entrees[i]?.facultatif) entrees.splice(i);
      else entrees[i] = source;
      return { ...n, entrees };
    }
    default:
      return null;
  }
}

const remplacer = (s: SchemaParametrique, n: NoeudSchema): SchemaParametrique => ({ ...s, noeuds: s.noeuds.map((x) => (x.id === n.id ? n : x)) });

/** Délie un port : il redevient « à relier ». */
export function delierSchema(s: SchemaParametrique, cible: string, cle: string): SchemaParametrique {
  const n = s.noeuds.find((x) => x.id === cible);
  const m = n && ecrirePortSchema(n, cle, "");
  return m ? remplacer(s, m) : s;
}

/**
 * M1-r1 : un pas de Défaire / Rétablir porte sur des ports, jamais sur le schéma entier ; ce qui a été saisi depuis
 * (valeur, nom, nœud ajouté) reste. Un changement : nœud, port, ancienne et nouvelle source.
 */
export interface ChangementPortSchema {
  readonly noeud: string;
  readonly cle: string;
  readonly avant: string;
  readonly apres: string;
}
const ordreCle = (a: string, b: string) => {
  const [ca, ra] = a.split(".");
  const [cb, rb] = b.split(".");
  return ca === cb ? Number(ra ?? -1) - Number(rb ?? -1) : ca! < cb! ? -1 : 1;
};
/** Ports changés entre deux états d'un schéma (nœuds présents des deux côtés), dans l'ordre des clés. */
export function changementsPortsSchema(avant: SchemaParametrique, apres: SchemaParametrique): ChangementPortSchema[] {
  const ancien = new Map(avant.noeuds.map((n) => [n.id, n]));
  const r: ChangementPortSchema[] = [];
  for (const n of apres.noeuds) {
    const m = ancien.get(n.id);
    if (!m) continue;
    const va = new Map(portsEntreeSchema(m).map((x) => [x.cle, x.valeur]));
    const vb = new Map(portsEntreeSchema(n).map((x) => [x.cle, x.valeur]));
    for (const cle of [...new Set([...va.keys(), ...vb.keys()])].sort(ordreCle)) {
      const x = va.get(cle) ?? "", y = vb.get(cle) ?? "";
      if (x !== y) r.push({ noeud: n.id, cle, avant: x, apres: y });
    }
  }
  return r;
}
/** Remet les ports d'un pas dans le schéma actuel (`avant` pour Défaire, `apres` pour Rétablir) ; un nœud retiré depuis est ignoré. */
export function appliquerPortsSchema(s: SchemaParametrique, pas: readonly ChangementPortSchema[], sens: "avant" | "apres"): SchemaParametrique {
  let r = s;
  for (const c of pas) {
    const n = r.noeuds.find((x) => x.id === c.noeud);
    const m = n && ecrirePortSchema(n, c.cle, c[sens]);
    if (m) r = remplacer(r, m);
  }
  return r;
}

/** Ancêtres d'un nœud (lui compris) : tout ce qu'il lit, de proche en proche. */
function amont(s: SchemaParametrique, depart: string): Set<string> {
  const table = new Map(s.noeuds.map((n) => [n.id, n]));
  const vus = new Set<string>();
  const pile = [depart];
  while (pile.length) {
    const id = pile.pop()!;
    if (vus.has(id)) continue;
    const n = table.get(id);
    if (!n) continue;
    vus.add(id);
    for (const r of refsSchema(n)) if (r) pile.push(r);
  }
  return vus;
}

/** Un port obligatoire (ou une entrée facultative déjà écrite) reste vide : le nœud n'est pas encore compilable. */
function manque(n: NoeudSchema): boolean {
  const ecrites = n.type === "appel" ? n.entrees.length : Infinity;
  return portsEntreeSchema(n).some((p, i) => !p.valeur && p.cle !== "apres" && (!p.facultatif || i < ecrites));
}
/** Type de sortie connu sans compiler l'amont (nœud dont la sortie ne dépend pas de ses entrées). */
function typeStatique(n: NoeudSchema): string | null {
  switch (n.type) {
    case "parametre":
    case "lecture":
      return "nombre";
    case "serie":
      return "serie";
    case "geometrie":
      return "rien";
    case "texte":
      return "texte";
    case "point":
      return "point";
    case "appel":
      return SIGNATURES_SCHEMA[n.fonction].sortie;
    default:
      return null;
  }
}
/** Ce qu'attend un port, quand le nœud source a un type connu (contrôle statique d'un brouillon incomplet). */
function typeAttendu(n: NoeudSchema, cle: string): ((t: string) => boolean) | null {
  const [champ, rang] = cle.split(".") as [string, string | undefined];
  switch (n.type) {
    case "calcul":
    case "geometrie":
      return (t) => t === "nombre" || t === "serie";
    case "serie":
    case "point":
      return (t) => t === "nombre";
    case "indice":
      return champ === "indice" ? (t) => t === "nombre" : (t) => t === "points" || t === "entites" || t === "serie";
    case "appel": {
      if (champ === "apres") return null;
      const port = SIGNATURES_SCHEMA[n.fonction].entrees[Number(rang)];
      return port ? (t) => t !== "serie" && portSchemaCompatible(port.type, t as never) : null;
    }
    default:
      return null;
  }
}

/**
 * Sous-schéma d'un nœud et de ses ancêtres, validé par la compilation. Un témoin géométrique est ajouté s'il n'y en a
 * pas (la compilation exige une géométrie, qui n'est pas l'objet du contrôle). `null` si un port amont est vide.
 */
function validerAmont(s: SchemaParametrique, id: string): ReturnType<typeof validerSchema> | null {
  const ids = amont(s, id);
  const noeuds = s.noeuds.filter((n) => ids.has(n.id));
  if (noeuds.some((n) => manque(n) || refsSchema(n).some((r) => !r || !ids.has(r)))) return null;
  let k = 0;
  const libre = (base: string) => {
    while (s.noeuds.some((n) => n.id === `${base}${k || ""}`)) k++;
    return `${base}${k || ""}`;
  };
  const zero = libre("zz-temoin-zero");
  const geo = libre("zz-temoin-geometrie");
  const temoin: NoeudSchema[] = [
    { id: zero, type: "parametre", valeur: 0 },
    { id: geo, type: "geometrie", forme: "boite", origine: [zero, zero, zero], mesure: [zero, zero, zero] },
  ];
  const controles = Object.fromEntries(Object.entries(s.controles ?? {}).filter(([k2]) => ids.has(k2)));
  return validerSchema({ version: 2, id: s.id, nom: s.nom.trim() || "schema", noeuds: [...noeuds, ...temoin], ...(Object.keys(controles).length ? { controles } : {}) });
}

/** Type de sortie d'un nœud : compilé quand tout son amont est relié, sinon connu par sa nature ; `null` : non évalué. */
export function typeSortieSchema(s: SchemaParametrique, id: string): string | null {
  const v = validerAmont(s, id);
  if (v?.ok) return v.types.get(id) ?? null;
  const n = s.noeuds.find((x) => x.id === id);
  return n ? typeStatique(n) : null;
}

/**
 * Contrôle d'un lien `source` → port `cle` de `cible`, avant de le poser : `null` s'il est accepté, sinon son motif.
 * Boucle d'abord (exacte), puis la compilation du nœud relié et de son amont ; si cet amont n'est pas encore entièrement
 * relié, seul le type connu de la source est comparé à ce que le port attend.
 */
export function controleLienSchema(s: SchemaParametrique, cible: string, cle: string, source: string): MotifLienSchema | null {
  if (source === cible) return "soi";
  const n = s.noeuds.find((x) => x.id === cible);
  if (!n || !s.noeuds.some((x) => x.id === source)) return "port";
  const m = ecrirePortSchema(n, cle, source);
  if (!m) return "port";
  if (amont(s, source).has(cible)) return "cycle";
  const relie = remplacer(s, m);
  const v = validerAmont(relie, cible);
  // Une erreur portée par un autre nœud de l'amont existait avant ce lien : la compilation la montre déjà.
  if (v) return !v.ok && v.noeud === cible && (v.raison === "type" || v.raison === "unite") ? v.raison : null;
  const type = typeSortieSchema(s, source);
  const attendu = typeAttendu(n, cle);
  return type && attendu && !attendu(type) ? "type" : null;
}

/** Relie `source` au port `cle` de `cible` (remplace l'ancien lien : un port n'a qu'une source). */
export function relierSchema(s: SchemaParametrique, cible: string, cle: string, source: string): { readonly ok: true; readonly schema: SchemaParametrique } | { readonly ok: false; readonly motif: MotifLienSchema } {
  const motif = controleLienSchema(s, cible, cle, source);
  if (motif) return { ok: false, motif };
  const n = s.noeuds.find((x) => x.id === cible)!;
  return { ok: true, schema: remplacer(s, ecrirePortSchema(n, cle, source)!) };
}

/** Ports compatibles d'une source : ceux qui s'allument pendant un lien. */
export function portsCompatiblesSchema(s: SchemaParametrique, source: string): readonly { readonly noeud: string; readonly cle: string }[] {
  const r: { noeud: string; cle: string }[] = [];
  for (const n of s.noeuds) for (const p of portsEntreeSchema(n)) if (!controleLienSchema(s, n.id, p.cle, source)) r.push({ noeud: n.id, cle: p.cle });
  return r;
}

/**
 * M1-r1 (P2) : ce qui reste après une tentative de lien. Le lien en cours s'arrête toujours (relié ou refusé) ; un refus
 * garde son motif à l'écran, un lien posé l'efface.
 */
export function issueLienSchema(s: SchemaParametrique, cible: string, cle: string, source: string): { readonly schema: SchemaParametrique | null; readonly motif: MotifLienSchema | null; readonly enCours: null } {
  const r = relierSchema(s, cible, cle, source);
  return r.ok ? { schema: r.schema, motif: null, enCours: null } : { schema: null, motif: r.motif, enCours: null };
}
