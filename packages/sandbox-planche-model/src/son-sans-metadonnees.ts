/**
 * Flux audio seul d'un son déposé dans une présentation : étiquettes, pochette et tout autre bloc retirés, sans chercher à
 * deviner ce qu'ils contiennent. Le fichier est relu selon son format et recomposé de ses seules trames audio ; ce qui
 * n'est pas reconnu de bout en bout n'est pas nettoyé (`null`), donc pas montré.
 *
 * - WAV : blocs `fmt `, `fact` et `data`.
 * - MP3 : trames MPEG Layer III qui se suivent ; la trame d'information (Xing, Info, VBRI) part avec les étiquettes.
 * - Ogg : un seul flux Vorbis ou Opus ; le paquet de commentaires est remplacé par un paquet vide.
 */
import type { TypeSon } from "./presentation.js";

const ascii = (o: Uint8Array, i: number, n: number) => String.fromCharCode(...o.subarray(i, i + n));
const vue = (o: Uint8Array) => new DataView(o.buffer, o.byteOffset, o.byteLength);
function joindre(morceaux: readonly Uint8Array[]): Uint8Array {
  const o = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
  let i = 0;
  for (const m of morceaux) {
    o.set(m, i);
    i += m.length;
  }
  return o;
}

function wav(o: Uint8Array): Uint8Array | null {
  if (o.length < 12 || ascii(o, 0, 4) !== "RIFF" || ascii(o, 8, 4) !== "WAVE") return null;
  const v = vue(o), gardes = new Map<string, Uint8Array>();
  for (let i = 12; i + 8 <= o.length; ) {
    const nom = ascii(o, i, 4), taille = v.getUint32(i + 4, true), fin = i + 8 + taille;
    if (fin > o.length) return null;
    if (nom === "fmt " || nom === "fact" || nom === "data") {
      if (gardes.has(nom)) return null;
      gardes.set(nom, o.subarray(i + 8, fin));
    }
    i = fin + (taille % 2);
  }
  const fmt = gardes.get("fmt "), data = gardes.get("data"), fact = gardes.get("fact");
  if (!fmt || !data || fmt.length < 16 || fmt.length > 40 || (fact && fact.length !== 4)) return null;
  // PCM entier, flottant, ou l'un des deux déclaré par son sous-format : seuls formats sans bloc propre au codeur.
  const code = (b: Uint8Array) => vue(b).getUint16(0, true);
  const format = code(fmt) === 0xfffe && fmt.length === 40 ? code(fmt.subarray(24)) : code(fmt);
  if (format !== 1 && format !== 3) return null;
  const bloc = (nom: string, c: Uint8Array) => {
    const b = new Uint8Array(8 + c.length + (c.length % 2));
    for (let i = 0; i < 4; i += 1) b[i] = nom.charCodeAt(i);
    vue(b).setUint32(4, c.length, true);
    b.set(c, 8);
    return b;
  };
  const corps = joindre([bloc("fmt ", fmt.length === 40 ? fmt : fmt.subarray(0, 16)), ...(fact ? [bloc("fact", fact)] : []), bloc("data", data)]);
  const tete = o.slice(0, 12);
  vue(tete).setUint32(4, 4 + corps.length, true);
  return joindre([tete, corps]);
}

const DEBITS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const DEBITS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const FREQUENCES = [44100, 48000, 32000];
interface Trame { readonly taille: number; readonly suite: string; readonly information: boolean }

/** Trame MPEG Layer III à cet endroit ; `null` sinon. */
function trame(o: Uint8Array, i: number): Trame | null {
  if (i + 4 > o.length || o[i] !== 0xff || (o[i + 1]! & 0xe0) !== 0xe0) return null;
  const version = (o[i + 1]! >> 3) & 3, couche = (o[i + 1]! >> 1) & 3, debit = o[i + 2]! >> 4, f = (o[i + 2]! >> 2) & 3;
  if (version === 1 || couche !== 1 || debit === 0 || debit === 15 || f === 3) return null;
  const mpeg1 = version === 3, frequence = FREQUENCES[f]! / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const taille = Math.floor(((mpeg1 ? 144_000 : 72_000) * (mpeg1 ? DEBITS_1 : DEBITS_2)[debit]!) / frequence) + ((o[i + 2]! >> 1) & 1);
  if (i + taille > o.length) return null;
  const mono = o[i + 3]! >> 6 === 3;
  const apres = i + 4 + (mpeg1 ? (mono ? 17 : 32) : mono ? 9 : 17);
  return { taille, suite: `${version}|${f}|${mono}`, information: ["Xing", "Info"].includes(ascii(o, apres, 4)) || ascii(o, i + 36, 4) === "VBRI" };
}

function mp3(o: Uint8Array): Uint8Array | null {
  let i = 0;
  while (i + 10 <= o.length && ascii(o, i, 3) === "ID3") {
    const t = o.subarray(i + 6, i + 10);
    if (t.some((x) => x > 127)) return null;
    i += 10 + ((t[0]! << 21) | (t[1]! << 14) | (t[2]! << 7) | t[3]!) + (o[i + 5]! & 0x10 ? 10 : 0);
  }
  while (i < o.length && o[i] === 0) i += 1;
  const trames: Uint8Array[] = [];
  let suite: string | null = null;
  for (let t = trame(o, i); t && (suite === null || t.suite === suite); t = trame(o, i)) {
    suite = t.suite;
    if (!t.information) trames.push(o.subarray(i, i + t.taille));
    i += t.taille;
  }
  // Après la dernière trame : rien, une trame coupée, ou une étiquette connue. Toute autre suite est un flux non reconnu.
  const reste = o.subarray(i);
  const connu = reste.every((x) => x === 0) || ["TAG", "APE", "LYR", "ID3"].includes(ascii(reste, 0, 3)) || (reste[0] === 0xff && (reste[1]! & 0xe0) === 0xe0 && reste.length < 1500);
  return trames.length >= 3 && connu ? joindre(trames) : null;
}

const CRC_OGG = Uint32Array.from({ length: 256 }, (_, n) => {
  let r = n << 24;
  for (let k = 0; k < 8; k += 1) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
interface Page { readonly drapeaux: number; readonly granule: Uint8Array; readonly segments: Uint8Array; readonly corps: Uint8Array }

function pagesOgg(o: Uint8Array): { serie: Uint8Array; pages: Page[] } | null {
  const pages: Page[] = [];
  let serie: Uint8Array | null = null;
  for (let i = 0; i < o.length; ) {
    if (i + 27 > o.length || ascii(o, i, 4) !== "OggS" || o[i + 4] !== 0) return null;
    const segments = o.subarray(i + 27, i + 27 + o[i + 26]!);
    const debut = i + 27 + segments.length, fin = debut + segments.reduce((n, x) => n + x, 0);
    if (segments.length !== o[i + 26] || fin > o.length) return null;
    const s = o.subarray(i + 14, i + 18);
    if (serie && s.some((x, k) => x !== serie![k])) return null;
    serie ??= s;
    pages.push({ drapeaux: o[i + 5]!, granule: o.subarray(i + 6, i + 14), segments, corps: o.subarray(debut, fin) });
    i = fin;
  }
  return serie && { serie, pages };
}
function ecrirePage(p: Page, serie: Uint8Array, numero: number): Uint8Array {
  const tete = new Uint8Array(27 + p.segments.length);
  tete.set([0x4f, 0x67, 0x67, 0x53, 0, p.drapeaux]);
  tete.set(p.granule, 6);
  tete.set(serie, 14);
  vue(tete).setUint32(18, numero, true);
  tete[26] = p.segments.length;
  tete.set(p.segments, 27);
  const page = joindre([tete, p.corps]);
  let crc = 0;
  for (const x of page) crc = ((crc << 8) ^ CRC_OGG[((crc >>> 24) ^ x) & 255]!) >>> 0;
  vue(page).setUint32(22, crc, true);
  return page;
}
/** Paquets rangés dans des pages neuves ; une page porte 255 segments de 255 octets au plus. */
function paginer(paquets: readonly Uint8Array[]): Page[] {
  const segments = paquets.flatMap((q) => [...Array<number>(Math.floor(q.length / 255)).fill(255), q.length % 255]);
  const corps = joindre(paquets), pages: Page[] = [];
  let i = 0;
  for (let k = 0; k < segments.length; k += 255) {
    const s = Uint8Array.from(segments.slice(k, k + 255)), n = s.reduce((a, x) => a + x, 0);
    const finit = s.some((x) => x < 255);
    pages.push({ drapeaux: k > 0 && segments[k - 1] === 255 ? 1 : 0, granule: finit ? new Uint8Array(8) : new Uint8Array(8).fill(255), segments: s, corps: corps.subarray(i, i + n) });
    i += n;
  }
  return pages;
}

const VORBIS_VIDE = Uint8Array.from([3, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
const OPUS_VIDE = Uint8Array.from([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73, 0, 0, 0, 0, 0, 0, 0, 0]);

function ogg(o: Uint8Array): Uint8Array | null {
  const lu = pagesOgg(o);
  const premiere = lu?.pages[0];
  if (!lu || !premiere || premiere.drapeaux !== 2 || premiere.segments.length !== 1 || lu.pages.slice(1).some((p) => p.drapeaux & 2)) return null;
  const tete = premiere.corps, vorbis = tete.length === 30 && ascii(tete, 0, 7) === "\x01vorbis", opus = tete.length >= 19 && tete.length <= 276 && ascii(tete, 0, 8) === "OpusHead";
  if (!vorbis && !(opus && tete.length === (tete[18] === 0 ? 19 : 21 + tete[9]!))) return null;

  // En-têtes : ils finissent avec une page, l'audio commence à la suivante.
  const attendus = vorbis ? 2 : 1, paquets: Uint8Array[] = [];
  let cours: Uint8Array[] = [], n = 1;
  for (; n < lu.pages.length && paquets.length < attendus; n += 1) {
    const p = lu.pages[n]!;
    let i = 0;
    for (const s of p.segments) {
      cours.push(p.corps.subarray(i, i + s));
      i += s;
      if (s < 255) {
        paquets.push(joindre(cours));
        cours = [];
      }
    }
  }
  if (paquets.length !== attendus || cours.length) return null;
  if (vorbis ? ascii(paquets[0]!, 0, 7) !== "\x03vorbis" || ascii(paquets[1]!, 0, 7) !== "\x05vorbis" : ascii(paquets[0]!, 0, 8) !== "OpusTags") return null;

  const audio = lu.pages.slice(n);
  if (!audio.length || audio[0]!.drapeaux & 1) return null;
  if (vorbis) {
    // Un paquet Vorbis dont le premier bit est à 1 n'est pas de l'audio.
    let suite = false;
    for (const p of audio) {
      let i = 0;
      for (const s of p.segments) {
        if (!suite && s > 0 && p.corps[i]! & 1) return null;
        i += s;
        suite = s === 255;
      }
    }
  }
  const pages = [premiere, ...paginer(vorbis ? [VORBIS_VIDE, paquets[1]!] : [OPUS_VIDE]), ...audio];
  return joindre(pages.map((p, k) => ecrirePage(p, lu.serie, k)));
}

/** Le son sans aucune métadonnée, ou `null` si son format n'est pas reconnu de bout en bout. */
export function sonSansMetadonnees(type: TypeSon, octets: Uint8Array): Uint8Array | null {
  return type === "audio/wav" ? wav(octets) : type === "audio/mpeg" ? mp3(octets) : ogg(octets);
}
