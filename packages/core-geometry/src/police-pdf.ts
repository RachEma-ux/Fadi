/**
 * Police TrueType incorporée aux PDF (feuilles de la Planche, C2, volet D, D2a : D7-F11-077 ; exports de GeoData,
 * GEO-108). Pur : ni React, ni DOM.
 *
 * - Lecture d'un fichier TrueType (tables head, hhea, hmtx, maxp, cmap formats 4 et 12, loca, glyf, post, OS/2) : chasse
 *   réelle de chaque caractère, glyphe de chaque point de code.
 * - Sous-ensemble : seuls les glyphes employés (et les composants des glyphes composés) gardent leur dessin ; les
 *   numéros de glyphe ne changent pas (CIDToGIDMap Identity). Les tables d'interprétation (cvt, fpgm, prep) sont gardées.
 * - Le fichier de police n'est jamais dans le code : l'interface le charge à la demande (police libre, licence SIL OFL
 *   livrée avec lui).
 */

export interface PoliceTrueType {
  /** Nom PostScript (table name, sinon « Police »). */
  readonly nom: string;
  readonly unitesParEm: number;
  readonly ascendante: number;
  readonly descendante: number;
  readonly hauteurCapitales: number;
  readonly angleItalique: number;
  readonly graisse: number;
  readonly cadre: readonly [number, number, number, number];
  readonly nombreGlyphes: number;
  /** Glyphe d'un point de code (0 = absent). */
  glyphe(code: number): number;
  /** Chasse d'un glyphe (unités de la police). */
  chasse(glyphe: number): number;
  readonly octets: Uint8Array;
  readonly tables: ReadonlyMap<string, { readonly debut: number; readonly longueur: number }>;
}

const u16 = (o: Uint8Array, i: number) => (o[i]! << 8) | o[i + 1]!;
const i16 = (o: Uint8Array, i: number) => {
  const v = u16(o, i);
  return v & 0x8000 ? v - 0x10000 : v;
};
const u32 = (o: Uint8Array, i: number) => ((o[i]! << 24) >>> 0) + (o[i + 1]! << 16) + (o[i + 2]! << 8) + o[i + 3]!;

/** Lit un fichier TrueType (sfnt 0x00010000 ou « true ») ; `null` s'il est illisible ou incomplet. */
export function lirePoliceTrueType(octets: Uint8Array): PoliceTrueType | null {
  try {
    if (octets.length < 12) return null;
    const version = u32(octets, 0);
    if (version !== 0x00010000 && version !== 0x74727565) return null;
    const n = u16(octets, 4);
    const tables = new Map<string, { debut: number; longueur: number }>();
    for (let k = 0; k < n; k++) {
      const e = 12 + 16 * k;
      const tag = String.fromCharCode(octets[e]!, octets[e + 1]!, octets[e + 2]!, octets[e + 3]!);
      const debut = u32(octets, e + 8);
      const longueur = u32(octets, e + 12);
      if (debut + longueur > octets.length) return null;
      tables.set(tag, { debut, longueur });
    }
    for (const t of ["head", "hhea", "hmtx", "maxp", "cmap", "loca", "glyf"]) if (!tables.has(t)) return null;
    const head = tables.get("head")!.debut;
    const hhea = tables.get("hhea")!.debut;
    const hmtx = tables.get("hmtx")!.debut;
    const maxp = tables.get("maxp")!.debut;
    const unitesParEm = u16(octets, head + 18);
    const cadre = [i16(octets, head + 36), i16(octets, head + 38), i16(octets, head + 40), i16(octets, head + 42)] as const;
    const nombreGlyphes = u16(octets, maxp + 4);
    const nMetriques = u16(octets, hhea + 34);
    const chasse = (g: number) => (g < nMetriques ? u16(octets, hmtx + 4 * g) : u16(octets, hmtx + 4 * (nMetriques - 1)));
    const glyphe = lireCmap(octets, tables.get("cmap")!.debut);
    if (!glyphe) return null;
    const post = tables.get("post");
    const os2 = tables.get("OS/2");
    const angleItalique = post ? i16(octets, post.debut + 4) + u16(octets, post.debut + 6) / 65536 : 0;
    const graisse = os2 ? u16(octets, os2.debut + 4) : 400;
    const hauteurCapitales = os2 && u16(octets, os2.debut) >= 2 && os2.longueur >= 90 ? i16(octets, os2.debut + 88) : Math.round(i16(octets, hhea + 4) * 0.7);
    return { nom: nomPostScript(octets, tables.get("name")) ?? "Police", unitesParEm, ascendante: i16(octets, hhea + 4), descendante: i16(octets, hhea + 6), hauteurCapitales, angleItalique, graisse, cadre, nombreGlyphes, glyphe, chasse, octets, tables };
  } catch {
    return null;
  }
}

function lireCmap(o: Uint8Array, cmap: number): ((code: number) => number) | null {
  const n = u16(o, cmap + 2);
  let f4 = -1;
  let f12 = -1;
  for (let k = 0; k < n; k++) {
    const e = cmap + 4 + 8 * k;
    const plateforme = u16(o, e);
    const codage = u16(o, e + 2);
    const sous = cmap + u32(o, e + 4);
    const format = u16(o, sous);
    if (format === 12 && (plateforme === 3 || plateforme === 0) && (codage === 10 || codage === 4 || codage === 6)) f12 = sous;
    if (format === 4 && (plateforme === 3 || plateforme === 0) && (codage === 1 || codage <= 3)) f4 = sous;
  }
  if (f12 >= 0) {
    const groupes = u32(o, f12 + 12);
    return (code) => {
      let bas = 0;
      let haut = groupes - 1;
      while (bas <= haut) {
        const m = (bas + haut) >> 1;
        const g = f12 + 16 + 12 * m;
        const debut = u32(o, g);
        const fin = u32(o, g + 4);
        if (code < debut) haut = m - 1;
        else if (code > fin) bas = m + 1;
        else return u32(o, g + 8) + (code - debut);
      }
      return 0;
    };
  }
  if (f4 < 0) return null;
  const segX2 = u16(o, f4 + 6);
  const fins = f4 + 14;
  const debuts = fins + segX2 + 2;
  const deltas = debuts + segX2;
  const decalages = deltas + segX2;
  return (code) => {
    if (code > 0xffff) return 0;
    for (let s = 0; s < segX2; s += 2) {
      if (code > u16(o, fins + s)) continue;
      const debut = u16(o, debuts + s);
      if (code < debut) return 0;
      const delta = u16(o, deltas + s);
      const decalage = u16(o, decalages + s);
      if (decalage === 0) return (code + delta) & 0xffff;
      const g = u16(o, decalages + s + decalage + 2 * (code - debut));
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
    return 0;
  };
}

function nomPostScript(o: Uint8Array, t: { debut: number; longueur: number } | undefined): string | null {
  if (!t) return null;
  const n = u16(o, t.debut + 2);
  const chaines = t.debut + u16(o, t.debut + 4);
  for (let k = 0; k < n; k++) {
    const e = t.debut + 6 + 12 * k;
    if (u16(o, e + 6) !== 6) continue;
    const plateforme = u16(o, e);
    const lg = u16(o, e + 8);
    const deb = chaines + u16(o, e + 10);
    let s = "";
    if (plateforme === 3 || plateforme === 0) for (let i = 0; i < lg; i += 2) s += String.fromCharCode(u16(o, deb + i));
    else for (let i = 0; i < lg; i++) s += String.fromCharCode(o[deb + i]!);
    const propre = s.replace(/[^A-Za-z0-9-]/g, "");
    if (propre) return propre;
  }
  return null;
}

/** Bornes d'un glyphe dans la table glyf. */
function bornesGlyphe(p: PoliceTrueType, g: number): { debut: number; fin: number } {
  const head = p.tables.get("head")!.debut;
  const loca = p.tables.get("loca")!.debut;
  const glyf = p.tables.get("glyf")!.debut;
  const long = i16(p.octets, head + 50) === 1;
  const a = long ? u32(p.octets, loca + 4 * g) : u16(p.octets, loca + 2 * g) * 2;
  const b = long ? u32(p.octets, loca + 4 * g + 4) : u16(p.octets, loca + 2 * g + 2) * 2;
  return { debut: glyf + a, fin: glyf + b };
}

/** Composants d'un glyphe composé (vide pour un glyphe simple). */
function composants(p: PoliceTrueType, g: number): number[] {
  const { debut, fin } = bornesGlyphe(p, g);
  if (fin - debut < 10 || i16(p.octets, debut) >= 0) return [];
  const r: number[] = [];
  let i = debut + 10;
  for (;;) {
    const drapeaux = u16(p.octets, i);
    r.push(u16(p.octets, i + 2));
    i += 4 + (drapeaux & 0x0001 ? 4 : 2);
    if (drapeaux & 0x0008) i += 2;
    else if (drapeaux & 0x0040) i += 4;
    else if (drapeaux & 0x0080) i += 8;
    if (!(drapeaux & 0x0020)) break;
  }
  return r;
}

const TABLES_SOUS_ENSEMBLE = ["cvt ", "fpgm", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "prep"] as const;

/**
 * Sous-ensemble TrueType : les glyphes demandés (et le glyphe 0, et les composants) gardent leur dessin, les autres sont
 * vidés ; mêmes numéros de glyphe. Renvoie un fichier sfnt complet (sommes de contrôle recalculées).
 */
export function sousEnsembleTrueType(p: PoliceTrueType, glyphes: Iterable<number>): Uint8Array {
  const garder = new Set<number>([0]);
  const pile = [...glyphes].filter((g) => g >= 0 && g < p.nombreGlyphes);
  while (pile.length) {
    const g = pile.pop()!;
    if (garder.has(g) && g !== 0) continue;
    garder.add(g);
    for (const c of composants(p, g)) if (!garder.has(c) && c < p.nombreGlyphes) pile.push(c);
  }
  // glyf et loca (format long) reconstruits.
  const morceaux: Uint8Array[] = [];
  const loca = new Uint8Array(4 * (p.nombreGlyphes + 1));
  let position = 0;
  for (let g = 0; g < p.nombreGlyphes; g++) {
    ecrire32(loca, 4 * g, position);
    if (!garder.has(g)) continue;
    const { debut, fin } = bornesGlyphe(p, g);
    let lg = fin - debut;
    const bloc = new Uint8Array(lg + ((4 - (lg % 4)) % 4));
    bloc.set(p.octets.subarray(debut, fin));
    lg = bloc.length;
    morceaux.push(bloc);
    position += lg;
  }
  ecrire32(loca, 4 * p.nombreGlyphes, position);
  const glyf = new Uint8Array(position);
  let k = 0;
  for (const m of morceaux) {
    glyf.set(m, k);
    k += m.length;
  }
  const copie = (tag: string) => {
    const t = p.tables.get(tag);
    return t ? p.octets.slice(t.debut, t.debut + t.longueur) : null;
  };
  const head = copie("head")!;
  ecrire32(head, 8, 0);
  head[50] = 0;
  head[51] = 1;
  const contenus = new Map<string, Uint8Array>();
  for (const tag of TABLES_SOUS_ENSEMBLE) {
    const c = tag === "glyf" ? glyf : tag === "loca" ? loca : tag === "head" ? head : copie(tag);
    if (c) contenus.set(tag, c);
  }
  const tags = [...contenus.keys()].sort();
  const n = tags.length;
  let entete = 12 + 16 * n;
  const total = tags.reduce((s, t) => s + contenus.get(t)!.length + ((4 - (contenus.get(t)!.length % 4)) % 4), entete);
  const sortie = new Uint8Array(total);
  ecrire32(sortie, 0, 0x00010000);
  const puissance = 2 ** Math.floor(Math.log2(n));
  ecrire16(sortie, 4, n);
  ecrire16(sortie, 6, puissance * 16);
  ecrire16(sortie, 8, Math.log2(puissance));
  ecrire16(sortie, 10, n * 16 - puissance * 16);
  tags.forEach((tag, i) => {
    const c = contenus.get(tag)!;
    const e = 12 + 16 * i;
    for (let j = 0; j < 4; j++) sortie[e + j] = tag.charCodeAt(j);
    ecrire32(sortie, e + 4, sommeControle(c));
    ecrire32(sortie, e + 8, entete);
    ecrire32(sortie, e + 12, c.length);
    sortie.set(c, entete);
    entete += c.length + ((4 - (c.length % 4)) % 4);
  });
  // Ajustement de la somme de contrôle globale (head, octet 8).
  const debutHead = u32(sortie, 12 + 16 * tags.indexOf("head") + 8);
  ecrire32(sortie, debutHead + 8, (0xb1b0afba - sommeControle(sortie)) >>> 0);
  return sortie;
}

function ecrire32(o: Uint8Array, i: number, v: number) {
  o[i] = (v >>> 24) & 0xff;
  o[i + 1] = (v >>> 16) & 0xff;
  o[i + 2] = (v >>> 8) & 0xff;
  o[i + 3] = v & 0xff;
}
function ecrire16(o: Uint8Array, i: number, v: number) {
  o[i] = (v >>> 8) & 0xff;
  o[i + 1] = v & 0xff;
}
function sommeControle(o: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < o.length; i += 4) s = (s + (((o[i] ?? 0) << 24) >>> 0) + ((o[i + 1] ?? 0) << 16) + ((o[i + 2] ?? 0) << 8) + (o[i + 3] ?? 0)) >>> 0;
  return s;
}

/** Points de code d'un texte que la police ne couvre pas (sans doublon, dans l'ordre). */
export function caracteresManquants(p: PoliceTrueType, textes: Iterable<string>): string[] {
  const vus = new Set<string>();
  for (const t of textes) for (const ch of t) if (ch.trim() && p.glyphe(ch.codePointAt(0)!) === 0) vus.add(ch);
  return [...vus];
}

const n4 = (v: number): string => (Math.round(v * 10000) / 10000).toString();
/** Objets PDF d'une police incorporée (CIDFontType2, Identity-H) à partir du numéro `n` : police descendante, descripteur, fichier, ToUnicode. */
export function objetsPolice(police: PoliceTrueType, glyphes: ReadonlyMap<number, string>, n: number, etiquette: string): { readonly type0: string; readonly objets: readonly string[] } {
  const nom = `${etiquette}+${police.nom}`;
  const k = 1000 / police.unitesParEm;
  const ids = [...glyphes.keys()].sort((a, b) => a - b);
  const w = ids.map((g) => `${g} [${Math.round(police.chasse(g) * k)}]`).join(" ");
  const fichier = sousEnsembleTrueType(police, ids);
  let binaire = "";
  for (let i = 0; i < fichier.length; i++) binaire += String.fromCharCode(fichier[i]!);
  const utf16 = (t: string) => {
    let h = "";
    for (let i = 0; i < t.length; i++) h += t.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
    return h;
  };
  const lignes = ids.filter((g) => g !== 0).map((g) => `<${g.toString(16).toUpperCase().padStart(4, "0")}> <${utf16(glyphes.get(g)!)}>`);
  let blocs = "";
  for (let i = 0; i < lignes.length; i += 100) {
    const b = lignes.slice(i, i + 100);
    blocs += `${b.length} beginbfchar\n${b.join("\n")}\nendbfchar\n`;
  }
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocs}endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n`;
  const b = police.cadre.map((v) => Math.round(v * k)).join(" ");
  const drapeaux = 32 + (police.angleItalique !== 0 ? 64 : 0);
  return {
    type0: `<< /Type /Font /Subtype /Type0 /BaseFont /${nom} /Encoding /Identity-H /DescendantFonts [${n} 0 R] /ToUnicode ${n + 3} 0 R >>`,
    objets: [
      `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${nom} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${n + 1} 0 R /DW ${Math.round(police.chasse(0) * k)} /W [${w}] /CIDToGIDMap /Identity >>`,
      `<< /Type /FontDescriptor /FontName /${nom} /Flags ${drapeaux} /FontBBox [${b}] /ItalicAngle ${n4(police.angleItalique)} /Ascent ${Math.round(police.ascendante * k)} /Descent ${Math.round(police.descendante * k)} /CapHeight ${Math.round(police.hauteurCapitales * k)} /StemV ${police.graisse >= 600 ? 120 : 80} /FontFile2 ${n + 2} 0 R >>`,
      `<< /Length ${binaire.length} /Length1 ${binaire.length} >>\nstream\n${binaire}\nendstream`,
      `<< /Length ${cmap.length} >>\nstream\n${cmap}endstream`,
    ],
  };
}

/** Caractère absent de la police remplacé par un équivalent typographique. */
export const SUBSTITUTIONS_POLICE: Readonly<Record<string, string>> = { "⌀": "Ø" };

/** Glyphes d'un texte dans une police, avec substitution ; glyphe 0 si le caractère reste absent. */
export function glyphesPolice(police: PoliceTrueType, texte: string): { readonly gid: number; readonly texte: string }[] {
  return [...texte].map((ch) => {
    const g = police.glyphe(ch.codePointAt(0)!);
    if (g || !SUBSTITUTIONS_POLICE[ch]) return { gid: g, texte: ch };
    return { gid: police.glyphe(SUBSTITUTIONS_POLICE[ch]!.codePointAt(0)!), texte: ch };
  });
}
