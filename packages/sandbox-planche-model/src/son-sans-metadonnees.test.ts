import { describe, expect, it } from "vitest";
import { TAILLE_SON_MAX } from "./presentation.js";
import { sonSansMetadonnees } from "./son-sans-metadonnees.js";

// Trois sons de synthèse (0,15 s de la 440 Hz, ffmpeg), avec un titre et un commentaire qui portent la marque « LIEU ».
const MP3 = "SUQzBAAAAAAAXFRJVDIAAAAXAAADTElFVSszMy43NjU0LTAwNy4xMjM0AFRYWFgAAAAOAAADY29tbWVudABMSUVVAFRTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA/+NAwAAAAAAAAAAAAEluZm8AAAAPAAAABQAAAdUAjY2N" +
  "jY2NjY2NjY2NjY2NjY2Njaqqqqqqqqqqqqqqqqqqqqqqqqqqx8fHx8fHx8fHx8fHx8fHx8fHx8fj4+Pj4+Pj4+Pj4+Pj4+Pj4+Pj4///////////////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCigAAAAAAAAHVnw4E" +
  "oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/jEMQABlAG3blBAAP/8hy4AAYeHh78AAAcZ4AAOfHHj//AR/5j1SSGG8OUO3wuoE19fRv/4xLEDQw4spgBjdAAcQBnrGTCb1B2BGirDwJ9nef6r/////0sprU1N8FQ" +
  "kDX4lOg0MHYCI//jEMQECaCWQAGA8ABbkpgyuAigYI6ZTkn5iph2mECIUZ/EGBjhhAXZV/6gXn6gevFgj+X/4xDEBAmIzqwBh6AABK7BIAGeAkiDsEaAQpFxihQKjAUF/5PlBE9/5ugHD/1kBtXFLImt/+MQxAQJMJaACckwALVQodjHyash" +
  "FMyEMkuS1VDpEAhJHKJEpER4qGsis7OwaUxBTUVVVVRBR0xJRVUrMzMuNzY1NC0wMDcuMTIzNAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABMSUVVAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/";
const VORBIS = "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" +
  "Q1YCAHkAAIAxSjknJaVGKcYgpBRboxRjEFJqrWIMQkqtxVgxBiGl1mLsIKTUWoy1dhBSai3GWkNKrcVYa84hpdZirDXX1FqMtebce2otxlpzzrkAANwFBwCwAxtFNicYCSo0ZCUAkAcAQCCkFGOMOYeUYowx55xDSjHGmHPOKcYYc8455xRj" +
  "jDnnnHOMMeecc845xphzzjnnnHPOOeegg5A555xz0EHonHPOOQghdM455xyEEAoAACpwAAAIsFFkc4KRoEJDVgIA4QAAgDGUUkoppZRSSqijlFJKKaWUUgIhpZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkop" +
  "pZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoplVJKKaWUUkoppZRSSimlACDfCgcA/wcbZ1hJOiscDS40ZCUAEA4AABjDGISMOSclpYYxCKV0TkpJJTWMQSilcxJSSimD0FpqpaTS" +
  "UkoZhJRiCyGVlFoKpbRWaymptZRSKCnFGktKqaXWMuckpJJaS622mDkHpaTWWmqtxRBCSrG11lJrsXVSUkmttdZabS2klFprLcbWYmwlpZZaa6nF1lpMqbUWW0stxtZiS63F2GKLMcYaCwDgbnAAgEiwcYaVpLPC0eBCQ1YCACEBAAQySjnn" +
  "nIMQQgghUoox56CDEEIIIURKMeacgxBCCCGEjDHnIIQQQgihlJAx5hyEEEIIIYRSOucghFBKCaWUUkrnHIQQQgillFJKCSGEEEIopZRSSikhhBBKKaWUUkopJYQQQiillFJKKaWEEEIopZRSSimllBBCKKWUUkoppZQSQgihlFJKKaWUUkII" +
  "pZRSSimllFJKKCGEUkoppZRSSgkllFJKKaWUUkopIZRSSimllFJKKaUAAIADBwCAACPoJKPKImw04cIDEAAAAAIAAkwAgQGCglEIAoQRCAAAAAAACAD4AABICoCIiGjmDA4QEhQWGBocHiAiJAAAAAAAAAAAAAAAAARPZ2dTAASwBAAAAAAA" +
  "AOjz5YkCAAAAu2jy8wYdEBARER2amZmR6w3sKwCoAKKihmmYxsZzwTRN77qu636eAqaZmbOTVwCwBQAAAACIcAmimZl15RUAKAAAAACAsFIAppmZs5NXANAFAAAAAMjmnQKmmZlzJ68A4AoAAABgghwwF5aVmTeOVwBwSwCoAIAjQ8TTeY9A" +
  "22J5UfSeRh89";
const OPUS = "T2dnUwACAAAAAAAAAAB66xrsAAAAAFhvh40BE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAHrrGuwBAAAAfmr6pwFxT3B1c1RhZ3MNAAAATGF2ZjYwLjE2LjEwMAMAAAAdAAAAZW5jb2Rlcj1MYXZjNjAuMzEuMTAyIGxpYm9w" +
  "dXMbAAAAdGl0bGU9TElFVSszMy43NjU0LTAwNy4xMjM0EAAAAERFU0NSSVBUSU9OPUxJRVVPZ2dTAARYHQAAAAAAAHrrGuwCAAAAdji5KggXFRATEBIREgiC4jRFRViat+CJQ2RKCDDjIyAQCU7OCKNBHn7A96fz4E07oSv1m5GvN3ceCJ1f" +
  "sHcyqmb2g5s6VKjvIAidX7B3L0eJH5ij+UXSiPkCt7AInV+wdzKqXlK6fM40AvVQCJ1zoD3q5pmM9RD+IynmocBgCJ1fsHcyqlvwvA8dg/KfR4AIna6gmC1S003t2kgFKmIjFPY=";
const octets = (b: string) => new Uint8Array(Buffer.from(b, "base64"));
const texte = (o: Uint8Array | null) => Buffer.from(o ?? []).toString("latin1");
const coller = (...m: Uint8Array[]) => new Uint8Array(Buffer.concat(m));
const mot = (t: string) => new Uint8Array(Buffer.from(t, "latin1"));
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return new Uint8Array(b); };
const bloc = (nom: string, c: Uint8Array) => coller(mot(nom), u32(c.length), c, new Uint8Array(c.length % 2));
const FMT = new Uint8Array([1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0]);
const riff = (...b: Uint8Array[]) => { const c = coller(...b); return coller(mot("RIFF"), u32(4 + c.length), mot("WAVE"), c); };

describe("son sans métadonnées", () => {
  it.each([["audio/mpeg", MP3], ["audio/ogg", VORBIS], ["audio/ogg", OPUS]] as const)("%s : étiquettes retirées, flux gardé, nettoyage stable", (type, son) => {
    const avant = octets(son), apres = sonSansMetadonnees(type, avant);
    expect(texte(avant)).toContain("LIEU");
    expect(texte(apres)).not.toMatch(/LIEU|33\.76|Lavf|TAG|ID3/);
    expect(apres!.length).toBeGreaterThan(200);
    expect(sonSansMetadonnees(type, apres!)).toEqual(apres);
  });

  it("Ogg : les pages audio gardent leurs octets et sont renumérotées avec une somme de contrôle juste", () => {
    const pages = (o: Uint8Array) => texte(o).split(/(?=OggS\0)/);
    const corps = (p: string) => p.slice(27 + p.charCodeAt(26));
    const avant = pages(octets(VORBIS)), apres = pages(sonSansMetadonnees("audio/ogg", octets(VORBIS))!);
    expect(corps(apres.at(-1)!)).toBe(corps(avant.at(-1)!));
    expect(apres.map((p) => p.charCodeAt(18))).toEqual(apres.map((_, i) => i));
    // La première page n'a changé en rien : sa somme recalculée est celle de l'encodeur.
    expect(apres[0]).toBe(avant[0]);
  });

  it("WAV : seuls le format et les échantillons restent, quel que soit l'encodage des étiquettes", () => {
    const son = new Uint8Array([1, 2, 3, 4]);
    const net = sonSansMetadonnees("audio/wav", riff(bloc("LIST", mot("INFOLIEU")), bloc("fmt ", FMT), bloc("id3 ", new Uint8Array(Buffer.from("LIEU 33", "utf16le"))), bloc("data", son), bloc("bext", mot("LIEU"))));
    expect(net).toEqual(riff(bloc("fmt ", FMT), bloc("data", son)));
  });

  it("MP3 : une dernière trame coupée est retirée, et l'étiquette qui la suit ne part jamais avec le son", () => {
    const trames = sonSansMetadonnees("audio/mpeg", octets(MP3))!;
    // Dernier en-tête de trame : le même que le premier, au remplissage près.
    let derniere = trames.length - 4;
    while (!(trames[derniere] === 0xff && trames[derniere + 1] === trames[1] && trames[derniere + 3] === trames[3])) derniere -= 1;
    const id3v1 = coller(mot("TAG"), mot("LIEU+33.7654".padEnd(125, "\0")));
    const valeur = mot("LIEU+33.7654".padEnd(40, " ")), champ = coller(u32(valeur.length), u32(0), mot("Title\0"), valeur);
    const bord = (tete: number) => coller(mot("APETAGEX"), u32(2000), u32(champ.length + 32), u32(1), u32(tete), new Uint8Array(8));
    const ape = coller(bord(0xa0000000), champ, bord(0x80000000)), apeSansTete = coller(champ, bord(0));
    const id3v2 = coller(mot("ID3"), new Uint8Array([4, 0, 0, 0, 0, 2, 0]), mot("LIEU+33.7654".padEnd(256, "\0")));
    const entieres = trames.subarray(0, derniere);
    for (const fin of [id3v1, ape, apeSansTete, id3v2, coller(ape, id3v1), coller(apeSansTete, id3v1), coller(id3v2, id3v1)]) {
      expect(sonSansMetadonnees("audio/mpeg", coller(trames, fin))).toEqual(trames);
      for (let coupe = derniere + 1; coupe < trames.length; coupe += 1) {
        expect(sonSansMetadonnees("audio/mpeg", coller(trames.subarray(0, coupe), fin))).toEqual(entieres);
      }
    }
  });

  it("MP3 piégé, tronqué, vide ou trop lourd : la lecture se termine, et refuse ce qu'elle ne sait pas lire", () => {
    const trames = sonSansMetadonnees("audio/mpeg", octets(MP3))!;
    const id3v1 = coller(mot("TAG"), new Uint8Array(125)), ape = (taille: number, drapeaux: number) => coller(mot("APETAGEX"), u32(2000), u32(taille), u32(0), u32(drapeaux), new Uint8Array(8));
    const lyrics = (taille: string) => mot(`${taille}LYRICS200`);
    // Taille négative : la fin reculait, retrouvait l'étiquette qui la suit, et recommençait sans fin.
    for (const taille of ["-00143", "-00015", "-99999", "1e0005", " 00000", "+00012", "999999"]) {
      for (const fin of [coller(lyrics(taille), id3v1), coller(id3v1, lyrics(taille)), lyrics(taille)]) expect(sonSansMetadonnees("audio/mpeg", coller(trames, fin)), taille).toBeNull();
    }
    for (const fin of [ape(0, 0), ape(0xffffffff, 0), ape(0xffffffff, 0x80000000)]) expect(sonSansMetadonnees("audio/mpeg", coller(trames, fin, id3v1))).toBeNull();
    expect(sonSansMetadonnees("audio/mpeg", coller(trames, coller(...Array.from({ length: 12 }, () => id3v1))))).toBeNull();
    expect(sonSansMetadonnees("audio/mpeg", coller(trames, mot("LYRICSBEGIN"), lyrics("000011"), id3v1))).toEqual(trames);
    for (const type of ["audio/mpeg", "audio/wav", "audio/ogg"] as const) {
      expect(sonSansMetadonnees(type, new Uint8Array(0))).toBeNull();
      expect(sonSansMetadonnees(type, new Uint8Array(TAILLE_SON_MAX + 1))).toBeNull();
    }
    // Coupé à chaque octet, un son se lit jusqu'au bout ou se refuse ; il ne sort jamais plus long qu'il n'est entré.
    for (const [type, son] of [["audio/mpeg", MP3], ["audio/ogg", VORBIS], ["audio/ogg", OPUS]] as const) {
      const o = octets(son);
      for (let n = 0; n < o.length; n += 7) expect(sonSansMetadonnees(type, o.subarray(0, n))?.length ?? 0).toBeLessThanOrEqual(n);
    }
  });
  it("WAV étendu : l'extension est récrite, aucun octet libre ne passe", () => {
    const son = new Uint8Array([1, 2, 3, 4]), base = FMT.subarray(2, 16), etendu = (suite: Uint8Array) => coller(new Uint8Array([0xfe, 0xff]), base, suite);
    const net = sonSansMetadonnees("audio/wav", riff(bloc("fmt ", etendu(coller(new Uint8Array([99, 9, 16, 0, 4, 0, 0, 0, 1, 0]), mot("LIEU+33.765400")))), bloc("data", son)));
    expect(texte(net)).not.toContain("LIEU");
    expect(net!.length).toBe(12 + 48 + 12);
    expect(texte(sonSansMetadonnees("audio/wav", riff(bloc("fmt ", coller(FMT, mot("LIEU+33.7654".padEnd(24)))), bloc("data", son))))).not.toContain("LIEU");
  });

  it("ce qui n'est pas reconnu de bout en bout n'est pas nettoyé", () => {
    expect(sonSansMetadonnees("audio/ogg", coller(octets(VORBIS), mot("LIEU")))).toBeNull();
    expect(sonSansMetadonnees("audio/ogg", coller(octets(VORBIS), octets(OPUS)))).toBeNull();
    expect(sonSansMetadonnees("audio/ogg", octets(MP3))).toBeNull();
    expect(sonSansMetadonnees("audio/mpeg", mot("LIEU".repeat(100)))).toBeNull();
    const trames = sonSansMetadonnees("audio/mpeg", octets(MP3))!;
    expect(sonSansMetadonnees("audio/mpeg", coller(trames, mot("LIEU au milieu"), trames))).toBeNull();
    expect(sonSansMetadonnees("audio/wav", riff(bloc("fmt ", FMT)))).toBeNull();
    expect(sonSansMetadonnees("audio/wav", riff(bloc("fmt ", new Uint8Array([85, 0, ...FMT.subarray(2)])), bloc("data", FMT)))).toBeNull();
  });
});
