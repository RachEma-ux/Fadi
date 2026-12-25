import { describe, expect, it } from "vitest";
import { copieSansPosition, coupleEcritPresDe, texteDuSite, texteSitue } from "./copie-sans-position.js";
import { ajouterRectangle, eclater, effacerEntites, grouper, modeleVide, modifierAnnotations, verrouillerOccurrences, type Modele } from "./geometrie-libre.js";
import { construireTerrainSite, planTerrainSite, poserGrilleCotesTerrain, poserTerrainSite } from "./terrain-site.js";
import { v3 } from "./vecteur.js";

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const p = (x: number, y: number, z = 0) => ({ x, y, z });
const contenu = (k: string, d = 0) => ({
  ...modeleVide().racine,
  sommets: { [`${k}1`]: { id: `${k}1`, position: p(d, 0) }, [`${k}2`]: { id: `${k}2`, position: p(d + 4, 0) } },
  aretes: { [`${k}a`]: { id: `${k}a`, a: `${k}1`, b: `${k}2` } },
});
const occ = (id: string, definition: string, plus: object = {}) => ({ id, definition, transformation: I, ...plus });
const EMPLACEMENT = { latitude: 33.7654321, longitude: -7.1234567, altitude: 42.84, nord: 1.054, lieu: "Lieu-Secret" };

/** Planche avec une position à chaque endroit connu qui la porte. */
const situee = () => ({
  racine: { ...contenu("r"), occurrences: { mur: occ("mur", "dMur", { nom: "Mur nord", donnees: { note: "Donnee-Privee" } }), terrain: occ("terrain", "dTerrain", { nom: "Relief-Secret", donnees: { terrainGeodata: "x" } }), site: occ("site", "dTerrain", { nom: "Parcelle-Secrete", ifc: { globalId: "0123456789012345678901", classe: "IfcSite" } }) } },
  definitions: { dMur: { id: "dMur", nom: "Mur", genre: "groupe", contenu: contenu("m") }, dTerrain: { id: "dTerrain", nom: "Terrain-Secret", genre: "groupe", contenu: contenu("t", 77.125) } },
  prochainId: 50,
  annotations: {
    guides: {}, plansDeCoupe: {}, materiaux: {}, scenes: {},
    balises: { b: { id: "b", nom: "Murs", visible: true, couleur: "#112233" } },
    cotes: { n: { id: "n", genre: "niveau", point: p(0, 0, 3), reference: "ngf", systeme: "Systeme-Secret" } },
    textes: { t: { id: "t", genre: "ecran", texte: "Séjour", ecran: { x: 0.5, y: 0.5 } } },
    photosSituees: { ph: { id: "ph", latitude: 33.7654321 } },
    champFutur: { inconnu: "Valeur-Future-Privee" },
    reglages: { emplacement: EMPLACEMENT, pointDeBase: { e: 318765.43, n: 345678.91, systeme: "EPSG:26191", rotation: 1.054 } },
  },
});
const avecTexte = (texte: string) => { const m = situee(); m.annotations.textes.t.texte = texte; return m; };
const avecImage = (image: string) => {
  const m = situee(), e = "a".repeat(64);
  return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, mur: { ...m.racine.occurrences.mur, materiau: "k" } } }, annotations: { ...m.annotations, textures: { [`tx-${e}`]: { id: `tx-${e}`, empreinte: e, image } }, materiaux: { k: { id: "k", nom: "Bois", couleur: "#445566", opacite: 1, texture: { empreinte: e, largeur: 1, hauteur: 1, licence: "Recette", largeurPx: 1, hauteurPx: 1, type: "image/jpeg" } } } } };
};
const octets = (...o: (number | string)[]) => Buffer.concat(o.map((x) => (typeof x === "string" ? Buffer.from(x, "latin1") : Buffer.from([x]))));

describe("copie d'une Planche sans position", () => {
  it("garde le dessin, les cotes et les textes ; aucune position ni donnée non nommée ne sort", () => {
    const r = copieSansPosition(situee(), "P.118 bis");
    if (!r.ok) throw new Error(r.motif);
    const texte = JSON.stringify(r.modele);
    for (const x of ["33.7654321", "7.1234567", "42.84", "1.054", "Secret", "318765", "345678", "26191", "77.125", "Donnee-Privee", "Valeur-Future", "emplacement", "pointDeBase", "photosSituees", "champFutur"]) expect(texte, x).not.toContain(x);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual(["mur"]);
    expect(Object.keys(r.modele.definitions)).toEqual(["dMur"]);
    expect(r.modele.annotations?.cotes?.["n"]).toMatchObject({ genre: "niveau", reference: "projet" });
    expect(texte).toContain("Séjour");
  });

  it("refuse un dessin projeté, un texte ou un nom qui porte des coordonnées, un modèle illisible", () => {
    const m = situee();
    expect(copieSansPosition({ ...m, racine: contenu("r", 318_765) })).toEqual({ ok: false, motif: "geometrie-projetee" });
    expect(copieSansPosition(avecTexte("Borne 33.76543, -7.12345"))).toEqual({ ok: false, motif: "texte-coordonnees", objets: [{ genre: "texte", texte: "Borne …, -…" }] });
    expect(copieSansPosition(situee(), "Relevé EPSG:26191")).toEqual({ ok: false, motif: "texte-coordonnees", objets: [{ genre: "planche", texte: "Relevé EPSG:…" }] });
    const nomme = { ...m, racine: { ...m.racine, occurrences: { mur: occ("mur", "dMur", { nom: "Angle B1 X 318765.43 Y 345678.91" }) } } };
    expect(copieSansPosition(nomme)).toMatchObject({ motif: "texte-coordonnees", objets: [{ genre: "objet", texte: "Angle B1 X … Y …" }] });
    expect(copieSansPosition({})).toEqual({ ok: false, motif: "illisible" });
  });

  it("refuse un dessin en degrés, une texture calée en coordonnées projetées ; garde un petit bâtiment", () => {
    const degres = { ...modeleVide().racine, sommets: { a: { id: "a", position: p(-7.1234, 33.7654) }, b: { id: "b", position: p(-7.1231, 33.7657, 12) } }, aretes: { ab: { id: "ab", a: "a", b: "b" } } };
    expect(copieSansPosition({ ...situee(), racine: degres })).toEqual({ ok: false, motif: "geometrie-projetee" });
    expect(copieSansPosition({ ...situee(), racine: contenu("r", 50) }).ok).toBe(true);
  });

  it("retire la grille de cotes d'un terrain chargé", () => {
    const m = situee();
    Object.assign(m.racine.occurrences.terrain, { donnees: { "terrain-site": { cotes: ["n"], pas: 5, zero: 42.84 } } });
    const r = copieSansPosition(m);
    expect(r.ok && r.modele.annotations?.cotes).toEqual({});
  });

  it.each(["CH999988887777", "EGRID CH 999988887777", "28RCS1234512345", "28R CS 12345 12345", "///fictif.mer.vague", "geohash eyk0k5q3", "x 111111.25", "30d45m55sN 20d07m24sW"])(
    "reconnaît l'identifiant de lieu « %s »", (t) => expect(texteSitue(t)).toBe(true));
  it.each(["CHF 999988", "CH-2026-0118", "Béton C30/37 XC4", "12BA13", "Mur 3D 20 cm", "../../../plan.pdf", "x 12.5", "2d 3 modules"])(
    "laisse « %s »", (t) => expect(texteSitue(t)).toBe(false));

  it("les cotes lues sur le terrain partent avec lui, éclaté, regroupé, copié ou effacé, même posées par une version ancienne", () => {
    const e = { latitude: 10, longitude: 20, altitude: 40, nord: 0, lieu: "Fictif" };
    const plan = planTerrainSite(e, { largeur: 20, profondeur: 20, pas: 5, produit: "MNT" });
    if (!plan.ok) throw new Error(plan.erreur);
    const rangs = plan.lignes.map(([d, f]) => Array.from({ length: plan.nx }, (_, k) => ({ lon: d[0] + ((f[0] - d[0]) * k) / (plan.nx - 1), lat: d[1] + ((f[1] - d[1]) * k) / (plan.nx - 1), altitude: 40 + k, source: "s" })));
    const lu = construireTerrainSite(e, rangs, 40);
    if (!lu.ok) throw new Error(lu.erreur);
    const mur = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
    const avec = poserTerrainSite(grouper(mur, Object.keys(mur.racine.faces), { nom: "Mur" }).modele, lu.faces, { produit: "MNT", largeur: 20, profondeur: 20, pas: 5, zero: 40, referenceVerticale: "V", sources: [], points: 25, lacunes: 0, triangles: 32, charge: "2026-01-01T00:00:00.000Z" }, "Relief");
    const grille = poserGrilleCotesTerrain(avec.modele, 5);
    if (!grille.ok) throw new Error(grille.erreur);
    const main = modifierAnnotations(grille.modele, (a, id) => { const c = id("c"); a.cotes[c] = { id: c, genre: "niveau", point: p(0, 0, 3), reference: "projet", position: p(1, 1, 3) }; return c; });
    const ancienne = modifierAnnotations(main.modele, (a) => { for (const [k, c] of Object.entries(a.cotes)) if (c.genre === "niveau") { const { altitudeZero: _z, ...reste } = c; a.cotes[k] = reste; } }).modele;
    expect(grille.cotes).toBe(25);
    for (const [quoi, m] of Object.entries({ neuve: main.modele, ancienne })) {
      const libre = verrouillerOccurrences(m, [avec.occurrence], false).modele;
      const eclate = eclater(libre, avec.occurrence).modele;
      const range = grouper(libre, [avec.occurrence], { nom: "Dossier" }).modele;
      const copies = modifierAnnotations(eclate, (a, id) => { for (const c of Object.values(a.cotes)) if (c.id !== main.extra) { const n = id("c"); a.cotes[n] = { ...c, id: n }; } }).modele;
      const cas = { pose: m, eclate, regroupe: grouper(eclate, Object.keys(eclate.racine.faces), { nom: "Forme" }).modele, range, copies, efface: effacerEntites(libre, [avec.occurrence]).modele };
      for (const [nom, x] of Object.entries(cas)) {
        const r = copieSansPosition(x);
        if (!r.ok) throw new Error(`${quoi} ${nom} : ${r.motif}`);
        expect(Object.keys(r.modele.annotations?.cotes ?? {}), `${quoi} ${nom}`).toEqual([main.extra]);
      }
    }
  });

  it("le terrain éclaté, regroupé, ou marqué sur sa définition, reste chez son auteur ; le bâtiment sort", () => {
    const carre = (d: number) => ajouterRectangle(modeleVide(), v3(d, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele.racine;
    const base = {
      ...modeleVide(), prochainId: 500, racine: { ...modeleVide().racine, occurrences: { m: occ("m", "dm"), t: occ("t", "dt", { donnees: { "terrain-site": {} } }) } },
      definitions: { dm: { id: "dm", nom: "Mur", genre: "groupe", contenu: carre(1) }, dt: { id: "dt", nom: "Relief", genre: "groupe", contenu: carre(77.125) } },
    } as unknown as Modele;
    const eclate = eclater(base, "t").modele, regroupe = grouper(eclate, Object.keys(eclate.racine.faces), { nom: "Forme" }).modele;
    const surDefinition = { ...base, racine: { ...base.racine, occurrences: { m: base.racine.occurrences["m"]!, t: occ("t", "dt") } }, definitions: { ...base.definitions, dt: { ...base.definitions["dt"]!, donnees: { "limite-cadastrale": {} } } } } as Modele;
    expect(Object.keys(eclate.racine.faces)).toHaveLength(1);
    expect(Object.keys(regroupe.racine.occurrences)).toHaveLength(2);
    for (const [cas, m] of Object.entries({ base, eclate, regroupe, surDefinition })) {
      expect(JSON.stringify(m), cas).toContain("77.125");
      const r = copieSansPosition(m);
      if (!r.ok) throw new Error(r.motif);
      expect(JSON.stringify(r.modele), cas).not.toContain("77.125");
      expect(Object.keys(r.modele.racine.occurrences), cas).toEqual(["m"]);
      expect(r.facesRetirees, cas).toBe(cas === "eclate" ? 1 : 0);
    }
    const voisin = ajouterRectangle(eclate, v3(20, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
    expect(copieSansPosition(voisin)).toMatchObject({ ok: true, facesRetirees: 2 });
  });

  it("reconnaît les coordonnées sans prendre les textes ordinaires pour telles", () => {
    for (const t of ["33°45'55\" N", "X 318765.43 Y 345678.91", "lat: 33.7", "altitude 42,84 NGF", "33.76 N, 7.12 W", "2'600'000 / 1'200'000", "X = 318765.43", "8CFGJV2G+5X", "https://maps.google.com/x"]) expect(texteSitue(t), t).toBe(true);
    for (const t of ["Séjour 24,50 m²", "+3,20", "Escalier 17 x 28", "21.12.2026", "Angle 90°", "3.20, 4.50", "Budget 1'200'000 DH", "N 12", "Classe C25/30", "Lot 118"]) expect(texteSitue(t), t).toBe(false);
  });

  it("un texte court se compare au lieu connu, quel que soit l'écart ; sans lieu connu, deux nombres sans unité se refusent", () => {
    const m = modeleVide(), lieu = [[-12.34, 45.67]] as const;
    const longs = `45.67 ${"mot ".repeat(40)}-12.34`;
    for (const t of ["Site 45.67, 12.34", "Site 45,67 et 12,34", "45.670 / 12.340", "45.67 nord 12.34 ouest", "45.67 ; 12.34", "45.67,12.34", "45,67,12,34", "45.67.12.34", "45.670,12.340,5", longs]) {
      expect(texteDuSite(m, lieu)(t), t).toBe(true);
      expect(texteDuSite(m, null)(t), t).toBe(true);
    }
    for (const t of ["Séjour 24,50 m²", "Porte 0,90 x 2,10", "Lot 118", "Niveau +3,20", "Le 12.03.2026", "Total 1.234.567,89 DH"]) expect(texteDuSite(m, null)(t), t).toBe(false);
    expect(texteDuSite(m, lieu)("Tablettes 24,50 et 31,20")).toBe(false);
    expect(texteDuSite(m, lieu)("Repère 3,45.67,12.34")).toBe(true);
    expect(texteDuSite(m, lieu)("Hauteur 45.67")).toBe(false);
    expect(texteDuSite(m, lieu)("Total 1.234.567,89 DH, le 12.03.2026")).toBe(false);
    expect(texteDuSite(m, [[20.5, 20.5]])("Hauteur 20.5")).toBe(false);
  });

  it("reconnaît une coordonnée écrite par milliers, par axe, en degrés, et un titre foncier", () => {
    const M = [" ", "\u00a0", "\u202f", "'", "’"];
    for (const m of M) for (const t of [`111${m}111,25 / 222${m}222,75`, `111${m}111,25 222${m}222,75`, `E 111${m}111,25 N 222${m}222,75`, `X = 1${m}111${m}111`, `B1 : 111${m}111.25 m ; 222${m}222.75 m`, `111${m}111 / 222${m}222`]) expect(texteSitue(t), t).toBe(true);
    for (const t of ["111.111,25 222.222,75", "Est 111111 Nord 222222", "est : 111 111 nord : 222 222", "x=111111,25", "y: 222222", "Abscisse 111 111", "N30 45.918 W20 7.4", "30.7654N20.1234W", "30 45 55 N 20 7 24 W",
      "30°45.918' N", "30 degrés 45 minutes", "TF 12345/45", "T.F. n° 12 345 / C", "Titre foncier n° 118/45", "réquisition 4567/12"]) expect(texteSitue(t), t).toBe(true);
  });

  it("laisse les surfaces, les prix, les dimensions, les dates et les téléphones", () => {
    for (const t of ["Surface 1 345,55 m²", "111 111,25 m² / 222 222,75 m²", "Entre 111 111,25 et 222 222,75 DH", "250 000 / 300 000 DH", "250000 / 300000 MAD", "1 200 000 DH, 1 500 000 DH", "Total 1 234 567,89 €", "Prix : 850 000", "Budget 1.200.000 DH",
      "Trame 120 240 360 480", "Poutre 200 x 500", "Dalle 0,20 ; 24,50 ; 118,75", "Longueurs 12,345 24,567", "Coupe N 12", "Façade Nord 24,50 m", "Façade Est : 3 niveaux", "Le 22.12.2026 à 10:30", "10:30 / 12:45", "06 12 34 56 78", "+212 522 123 456 / 522 123 457",
      "Réf. 2026-000118", "120 000 kg / 150 000 kg", "Étude 118", "Tf 12", "Angle 45°"]) expect(texteSitue(t), t).toBe(false);
  });

  it.each(["111111.25 E, 222222.75 N", "111111E 222222N", "111111 m E / 222222 m N", "111111.25 et 222222.75", "111111,25 m et 222222,75 m", "111 111,25 E et 222 222,75 N", "111,111.25 / 222,222.75", "1,111,111.25 2,222,222.75", "X 111,111.25"])(
    "reconnaît la coordonnée « %s »", (t) => expect(texteSitue(t)).toBe(true));
  it.each(["E = 210 000 MPa", "E = 210000 N/mm²", "E = 210,000.5 MPa", "Effort normal N = 120 000 daN", "N = 1 200 000 kN", "entre 111 111,25 et 222 222,75 DH", "de 111 111 et 222 222", "111 111,25 m² et 222 222,75 m²", "Module 210 000 MPa / 200 000 MPa", "Cuve X 100 000 l"])(
    "laisse la quantité « %s »", (t) => expect(texteSitue(t)).toBe(false));

  it("un long blanc dans un texte ne ralentit pas la lecture, et ne cache pas une coordonnée", () => {
    const blanc = " \t\n".repeat(40_000);
    for (const t of [`1.23456${blanc}x`, `123456${blanc}x`, `lat${blanc}x`, `12${blanc}x`, "1 23".repeat(50_000), "TF ".repeat(50_000), `N 12 ${"x".repeat(100_000)}`]) expect(texteSitue(t)).toBe(false);
    expect(texteSitue(`33.76540${blanc}-7.12340`)).toBe(true);
    expect(texteSitue(`lat${blanc}33`)).toBe(true);
  }, 2_000);
  it("une valeur imbriquée à l'excès se refuse ; beaucoup de textes se lisent", () => {
    let creux: unknown = 1;
    for (let k = 0; k < 100_000; k += 1) creux = [creux];
    const m = situee();
    Object.assign(m.annotations.textes.t, { position: creux });
    expect(copieSansPosition(m)).toEqual({ ok: false, motif: "illisible" });
    const n = situee();
    n.annotations.textes = Object.fromEntries(Array.from({ length: 150_000 }, (_, k) => [`t${k}`, { ...n.annotations.textes.t, id: `t${k}` }])) as unknown as typeof n.annotations.textes;
    expect(copieSansPosition(n).ok).toBe(true);
  });
  it("une image coupée ou aux longueurs piégées se refuse", () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (const [type, o] of [["jpeg", [0xff, 0xd8]], ["jpeg", [0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0]], ["jpeg", [0xff, 0xd8, 0xff, 0xff, 0xff, 0xff, 0xff]], ["jpeg", [0xff, 0xd8, 0xff, 0xda, 0, 3, 1, 9]],
      ["png", png], ["png", [...png, 0xff, 0xff, 0xff, 0xff, 0x49, 0x44, 0x41, 0x54, 0, 0, 0, 0]], ["png", [...png, 0, 0, 0, 0, 0x74, 0x45, 0x58, 0x74, 0, 0, 0, 0]], ["png", [1]]] as const) {
      expect(copieSansPosition(avecImage(`data:image/${type};base64,${Buffer.from(o).toString("base64")}`))).toEqual({ ok: false, motif: "image-illisible" });
    }
  });
  it("la matière d'un objet retiré part avec lui, image comprise ; celle du bâtiment reste", () => {
    const mur = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele.racine, f = Object.keys(mur.faces)[0]!, e = "b".repeat(64);
    const m = {
      ...modeleVide(), prochainId: 500,
      racine: { ...mur, faces: { [f]: { ...mur.faces[f]!, materiauRecto: "bois" } }, occurrences: { t: occ("t", "dt", { materiau: "vue", donnees: { "terrain-site": {} } }), p: occ("p", "dp", { materiau: "brique" }) } },
      definitions: { dt: { id: "dt", nom: "Relief", genre: "groupe", contenu: contenu("t") }, dp: { id: "dp", nom: "Pile", genre: "groupe", contenu: contenu("p") } },
      annotations: {
        guides: {}, plansDeCoupe: {}, balises: {}, cotes: {}, textes: {}, textures: { [`tx-${e}`]: { id: `tx-${e}`, empreinte: e, image: "data:image/jpeg;base64,AAAA" } },
        materiaux: { bois: { id: "bois", nom: "Bois", couleur: "#445566", opacite: 1 }, brique: { id: "brique", nom: "Brique", couleur: "#aa5566", opacite: 1 }, vue: { id: "vue", nom: "Vue-Secrete", couleur: "#445566", opacite: 1, texture: { empreinte: e, largeur: 1, hauteur: 1, licence: "Recette", largeurPx: 1, hauteurPx: 1, type: "image/jpeg" } } },
      },
    };
    const r = copieSansPosition(m);
    if (!r.ok) throw new Error(r.motif);
    expect(Object.keys(r.modele.annotations!.materiaux)).toEqual(["bois", "brique"]);
    expect(JSON.stringify(r.modele)).not.toMatch(/Secrete|tx-b/);
  });

  it("reconnaît deux nombres suivis de leur axe, et Easting ou Northing", () => {
    for (const t of ["111111 E et 222222 N", "Easting 111111.25 Northing 222222.75", "111111,25 (E) 222222,75 (N)", "111111 E - 222222 N", "111,111 E, 222,222 N", "222222 N, 111111 E", "111 111 E et 222 222 N", "EASTING: 111111"]) expect(texteSitue(t), t).toBe(true);
    for (const t of ["Lot 12 E et 14 N", "Surface 120 000 et 140 000", "Façade E 12,50 et N 8,20", "Northing Street 12"]) expect(texteSitue(t), t).toBe(false);
  });

  it("retire les métadonnées des images et refuse celles qu'il ne sait pas lire", () => {
    const jpeg = octets(0xff, 0xd8, 0xff, 0xe1, 0, 12, "GPS-SECRET", 0xff, 0xda, 0, 3, 1, 9, 9, 0xff, 0xd9, "SUITE-SECRETE");
    const r = copieSansPosition(avecImage(`data:image/jpeg;base64,${jpeg.toString("base64")}`));
    if (!r.ok) throw new Error(r.motif);
    const image = Object.values(r.modele.annotations?.textures ?? {})[0]!.image;
    expect(Buffer.from(image.split(",")[1]!, "base64")).toEqual(octets(0xff, 0xd8, 0xff, 0xda, 0, 3, 1, 9, 9, 0xff, 0xd9));
    expect(copieSansPosition(avecImage(`data:image/jpeg;base64,${Buffer.from("illisible").toString("base64")}`))).toEqual({ ok: false, motif: "image-illisible" });
  });

  it("relit une très longue liste de nombres sans la comparer à elle-même", () => {
    // Valeurs fictives. Deux colonnes de 40 000 nombres proches chacune d'un seul axe, loin l'une de l'autre.
    const colonnes = `${"1,2345 ; ".repeat(40_000)}${"fin ".repeat(100)}${"2,3456 ; ".repeat(40_000)}`;
    const debut = performance.now();
    expect(coupleEcritPresDe(colonnes, [[1.2345, 2.3456]])).toBe(false);
    expect(performance.now() - debut).toBeLessThan(3_000);
    expect(coupleEcritPresDe(`${colonnes} 1,2345 ; 2,3456`, [[1.2345, 2.3456]])).toBe(true);
  });
});
