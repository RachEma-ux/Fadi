/** Télémètre laser (cas 4, lot C1, étape 3 : D1-F19-028) : profils reçus, décodage des trames, provenance des arêtes. */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { ajouterSegments, deplacer, modeleVide } from "./geometrie-libre.js";
import { FORMATS_TRAME, ORIGINES_PROFIL, chercherLectures, choisirLecture, decoderTir, departager, estProfilTelemetre, marquerAretesMesurees, provenanceArete, type ProfilTelemetre } from "./telemetre.js";
import { v3 } from "./vecteur.js";

// Profil d'essai (valeurs de test, aucun appareil réel).
const profil: ProfilTelemetre = {
  id: "essai",
  fabricant: "Essai",
  modele: "T1",
  prefixeNom: "ESSAI",
  service: "0000aaaa-0000-1000-8000-00805f9b34fb",
  caracteristique: "0000bbbb-0000-1000-8000-00805f9b34fb",
  format: "float32-le",
  decalage: 0,
  unite: "m",
  source: "Documentation d'essai",
};
const f32 = (v: number, decalage = 0) => {
  const b = new Uint8Array(decalage + 4);
  new DataView(b.buffer).setFloat32(decalage, v, true);
  return b;
};

describe("télémètre : profils", () => {
  it("profil complet accepté ; sans source, UUID illisible ou format inconnu : écarté", () => {
    expect(estProfilTelemetre(profil)).toBe(true);
    expect(estProfilTelemetre({ ...profil, source: " " })).toBe(false);
    expect(estProfilTelemetre({ ...profil, service: "abc" })).toBe(false);
    expect(estProfilTelemetre({ ...profil, format: "autre" })).toBe(false);
    expect(estProfilTelemetre({ ...profil, unite: "toString" })).toBe(false);
    expect(estProfilTelemetre(null)).toBe(false);
  });
});

describe("télémètre : décodage", () => {
  it("flottant 32 bits, avec décalage et unité du profil", () => {
    const r = decoderTir(profil, f32(3.482));
    expect(r.ok && r.metres).toBeCloseTo(3.482, 5);
    const mm = decoderTir({ ...profil, decalage: 2, unite: "mm" }, f32(3482, 2));
    expect(mm.ok && mm.metres).toBeCloseTo(3.482, 9);
    expect(decoderTir({ ...profil, decalage: 2 }, f32(1))).toEqual({ ok: false, motif: "trame-courte" });
  });

  it("texte : nombre à virgule ou à point, unité de la trame prioritaire", () => {
    const t = { ...profil, format: "texte" as const, unite: "m" as const };
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(decoderTir(t, enc("3,482"))).toEqual({ ok: true, metres: 3.482 });
    const r = decoderTir({ ...t, decalage: 2 }, enc("D 3482 mm\r\n"));
    expect(r.ok && r.metres).toBeCloseTo(3.482, 9);
    expect(decoderTir(t, enc("ERR"))).toEqual({ ok: false, motif: "trame-illisible" });
  });

  it("texte : une trame qui n'est pas une valeur entière est refusée, jamais lue en partie", () => {
    const t = { ...profil, format: "texte" as const, unite: "m" as const };
    const enc = (s: string) => new TextEncoder().encode(s);
    for (const trame of ["ERR 201", "3,", ".5 m", "D 3482 mm", "3.482 m 2", "3.482 km"])
      expect(decoderTir(t, enc(trame))).toEqual({ ok: false, motif: "trame-illisible" });
    expect(decoderTir(t, enc("3.482 m\0\0"))).toEqual({ ok: true, metres: 3.482 });
    expect(decoderTir(t, enc("0"))).toEqual({ ok: false, motif: "valeur-invalide" });
  });
});

describe("télémètre : provenance", () => {
  const ligne = (m = modeleVide()) => ajouterSegments(m, [[v3(0, 0, 0), v3(3.482, 0, 0)]]).modele;
  it("l'arête créée à la longueur du tir est mesurée ; retouchée, elle redevient saisie", () => {
    const avant = modeleVide();
    const apres = marquerAretesMesurees(avant, ligne(avant), 3.482);
    const id = Object.keys(apres.racine.aretes)[0]!;
    expect(provenanceArete(apres.racine, id)).toBe("telemetre");
    const s = Object.values(apres.racine.sommets).find((x) => x.position.x > 1)!;
    const bouge = deplacer(apres, [s.id], v3(0.1, 0, 0)).modele;
    const a2 = Object.values(bouge.racine.aretes).find((a) => a.mesureeTelemetre !== undefined)!;
    expect(provenanceArete(bouge.racine, a2.id)).toBe("saisie");
  });

  it("arêtes existantes ou d'une autre longueur : jamais marquées ; jamais relevée : null", () => {
    const m0 = ligne();
    const m1 = ajouterSegments(m0, [[v3(0, 1, 0), v3(2, 1, 0)]]).modele;
    const r = marquerAretesMesurees(m0, m1, 3.482);
    expect(r).toBe(m1);
    expect(provenanceArete(r.racine, Object.keys(r.racine.aretes)[0]!)).toBeNull();
  });

  it("le document relu garde la longueur relevée ; une valeur invalide est refusée", () => {
    const avant = modeleVide();
    const m = marquerAretesMesurees(avant, ligne(avant), 3.482);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu && Object.values(relu.racine.aretes)[0]!.mesureeTelemetre).toBe(3.482);
    const brut = JSON.parse(JSON.stringify(m));
    (Object.values(brut.racine.aretes)[0] as { mesureeTelemetre: number }).mesureeTelemetre = -1;
    expect(lireModelePlanche(brut)).toBeNull();
    expect(appliquerDeltaPlanche(avant, differencePlanche(avant, m)!)).toEqual(m);
  });
});

describe("télémètre de toute marque : apprentissage sur deux tirs", () => {
  const binaire = (n: number, octets: number, ecrire: (v: DataView) => void) => {
    const t = new Uint8Array(n);
    ecrire(new DataView(t.buffer));
    return t.subarray(0, octets);
  };
  it("entier 32 bits en mm à l'octet 2 : trouvé au premier tir, confirmé au second ; une autre lecture est écartée", () => {
    const tir = (mm: number) => binaire(8, 8, (v) => { v.setUint8(0, 0xa5); v.setUint8(1, 0x01); v.setUint32(2, mm, true); });
    const l1 = chercherLectures(tir(3482), 3.482);
    expect(l1).toContainEqual({ format: "uint32-le", decalage: 2, unite: "mm" });
    const l2 = departager(l1, tir(2915), 2.915);
    // Aux mêmes octets, l'entier 16 bits redonne aussi ces valeurs : le plus large est retenu.
    expect(l2).toEqual(expect.arrayContaining([{ format: "uint32-le", decalage: 2, unite: "mm" }]));
    expect(l2.every((l) => l.unite === "mm" && l.decalage === 2)).toBe(true);
    const retenue = choisirLecture(l2)!;
    expect(retenue).toEqual({ format: "uint32-le", decalage: 2, unite: "mm" });
    expect(choisirLecture([])).toBeNull();
    // Le profil appris décode les tirs suivants.
    const r = decoderTir({ ...profil, ...retenue }, tir(1234));
    expect(r.ok && r.metres).toBeCloseTo(1.234, 9);
  });
  it("flottant gros-boutiste en mètres, entier 16 bits en cm, texte avec unité : chacun reconnu", () => {
    expect(chercherLectures(binaire(4, 4, (v) => v.setFloat32(0, 3.482, false)), 3.482)).toContainEqual({ format: "float32-be", decalage: 0, unite: "m" });
    expect(chercherLectures(binaire(2, 2, (v) => v.setUint16(0, 348, true)), 3.48)).toContainEqual({ format: "uint16-le", decalage: 0, unite: "cm" });
    const t = chercherLectures(new TextEncoder().encode("3482 mm\r\n"), 3.482).filter((l) => l.format === "texte");
    expect(t).toHaveLength(1);
  });
  it("aucune lecture ne redonne la valeur : format non reconnu ; valeur tapée invalide : rien", () => {
    expect(chercherLectures(new TextEncoder().encode("ERR 201"), 3.482)).toEqual([]);
    expect(chercherLectures(new Uint8Array([1, 2, 3]), Number.NaN)).toEqual([]);
  });
  it("le profil appris ou saisi est un profil comme un autre : formats binaires acceptés", () => {
    for (const format of FORMATS_TRAME) expect(estProfilTelemetre({ ...profil, format })).toBe(true);
    expect(ORIGINES_PROFIL).toEqual(["fabricant", "appris", "saisi"]);
  });
});
