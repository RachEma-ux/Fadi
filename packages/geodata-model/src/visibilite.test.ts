import { describe, expect, it } from "vitest";
import { csvHorizon, fractionCielVisible, isovisteHorizontale, ligneDeVisee, ligneHorizon, type LectureVisibilite, type PositionG14, type SceneG14, type VolumeG14 } from "./visibilite.js";

const p = (x: number, y: number, z = 0) => ({ repere: "local" as const, x, y, z });
const boite = (id: string, x: number, y: number, X: number, Y: number, bas = -1, haut = 1): VolumeG14 =>
  ({ id, contour: [p(x, y), p(X, y), p(X, Y), p(x, Y)], bas, haut });
const scene = (...volumes: VolumeG14[]): SceneG14 =>
  ({ revision: "essai", observateur: p(0, 0), rayonCouvertM: 20, volumes });
const ecran = boite("mur", 3, -1, 4, 1);
const lacune = { ...ecran, haut: null };

describe("G14 · segment ouvert", () => {
  it("garde la première entrée 3D indépendamment de l’ordre", () => {
    const loin = boite("loin", 6, -1, 7, 1);
    for (const s of [scene(loin, ecran), scene(ecran, loin)]) {
      expect(ligneDeVisee(s, p(9, 0)).valeur).toEqual({ libre: false, obstacle: "mur", distanceM: 3 });
    }
    expect(ligneDeVisee(scene({ ...ecran, haut: 8 }), p(6, 0, 8)).valeur?.distanceM).toBeCloseTo(5);
  });
  it("exclut le contact aux extrémités, le hors axe et l’arrière de la cible", () => {
    for (const cible of [p(3, 0), p(1, 0), p(9, 9), p(9, 0, 9)])
      expect(ligneDeVisee(scene(ecran), cible).valeur?.libre).toBe(true);
    expect(ligneDeVisee(scene(boite("dos", -2, -1, 0, 1)), p(2, 0)).valeur?.libre).toBe(true);
  });
  it("distingue tangence, hauteur inconnue et lacune sans effet", () => {
    expect(ligneDeVisee(scene(boite("bord", 1, 0, 2, 1)), p(5, 0)).valeur).toBeNull();
    expect(ligneDeVisee(scene(lacune), p(5, 0)).valeur).toBeNull();
    expect(ligneDeVisee(scene(lacune), p(0, 5)).valeur?.libre).toBe(true);
    expect(ligneDeVisee(scene(lacune, boite("proche", 1, -1, 2, 1)), p(5, 0)).valeur?.obstacle).toBe("proche");
  });
  it("refuse le hors couverture, le segment nul et les premiers obstacles ex æquo", () => {
    expect(ligneDeVisee(scene(), p(21, 0)).valeur).toBeNull();
    expect(ligneDeVisee(scene(), p(0, 0)).valeur).toBeNull();
    expect(ligneDeVisee(scene(ecran, { ...ecran, id: "bis" }), p(6, 0)).valeur).toBeNull();
  });
  it("traite une verticale et préserve une distance nulle", () => {
    expect(ligneDeVisee(scene(boite("toit", -1, -1, 1, 1, 2, 3)), p(0, 0, 4)).valeur?.distanceM).toBe(2);
    expect(ligneDeVisee(scene(boite("départ", 0, -1, 1, 1)), p(3, 0)).valeur?.distanceM).toBe(0);
  });
});

describe("G14 · isoviste horizontale", () => {
  const murs = [boite("N", -3, 2, 3, 3), boite("S", -3, -3, 3, -2),
    boite("E", 2, -3, 3, 3), boite("O", -3, -3, -2, 3)];
  it("retrouve les 16 m² du carré même après rotation, translation et inversion des contours", () => {
    const tourner = ({ x, y }: { x: number; y: number }) => p(100 + 0.6*x - 0.8*y, 200 + 0.8*x + 0.6*y);
    const deplaces = murs.map(v => ({ ...v, contour: v.contour.map(tourner).reverse() }));
    for (const s of [scene(...murs), { ...scene(...deplaces), observateur: p(100, 200) }]) {
      const lecture = isovisteHorizontale(s, 10, 36);
      expect(lecture.valeur?.aireM2).toBeCloseTo(16, 5);
      expect(lecture.valeur?.contour.every(q => q.repere === "local" && q.z === 0)).toBe(true);
    }
  });
  it("borne le disque, coupe un écran et ignore un toit surélevé", () => {
    const aire = (v: VolumeG14[]) => isovisteHorizontale(scene(...v), 5, 720).valeur!.aireM2;
    expect(aire([])).toBeCloseTo(25 * Math.PI, 2);
    expect(aire([ecran])).toBeLessThan(75);
    expect(aire([{ ...ecran, bas: 1, haut: 2 }])).toBeCloseTo(aire([]), 2);
    expect(aire([boite("demi", 0, -10, 10, 10)])).toBeCloseTo(12.5 * Math.PI, 2);
  });
  it("ne ferme pas un secteur inconnu, même entre deux rayons", () => {
    const v = { ...boite("fin", 3, 0.2, 3.01, 0.21), haut: null };
    expect(isovisteHorizontale(scene(v), 5, 8).valeur).toBeNull();
    expect(isovisteHorizontale(scene(v), 1, 8).valeur).not.toBeNull();
    expect(isovisteHorizontale(scene(), 30, 32).valeur).toBeNull();
  });
});

describe("G14 · ciel visible par angle solide", () => {
  const toit = boite("toit", -2, -2, 2, 2, 0, 1);
  const demi = boite("demi", 0, -2, 2, 2, 0, 1);
  it("distingue ciel libre, masque total et demi-ciel", () => {
    expect(fractionCielVisible(scene(), 10, 16).valeur?.fraction).toBe(1);
    expect(fractionCielVisible(scene(toit), 10, 16).valeur?.fraction).toBe(0);
    expect(fractionCielVisible(scene(demi), 10, 16).valeur?.steradians).toBeCloseTo(Math.PI, 10);
  });
  it("retrouve l’angle solide analytique d’un carré surélevé et converge", () => {
    // Carré de demi-côté 2 à distance verticale 2 : Ω = 4 atan(1 / √3).
    const carre = { ...toit, bas: 2, haut: 3 };
    const mesure = (n: number) => fractionCielVisible(scene(carre), 10, n).valeur!;
    expect(mesure(720).fraction).toBeCloseTo(2 / 3, 5);
    expect(mesure(720).ecartConvergence).toBeLessThan(mesure(16).ecartConvergence);
    expect(fractionCielVisible(scene(carre, { ...carre, id: "bis" }), 10, 720).valeur).toEqual(mesure(720));
  });
  it("refuse les lacunes, la résolution invalide et la géométrie dégénérée", () => {
    expect(fractionCielVisible(scene(lacune), 10, 32).valeur).toBeNull();
    expect(fractionCielVisible({ ...scene(), rayonCouvertM: null }, 10, 32).valeur).toBeNull();
    expect(fractionCielVisible(scene(), 10, 0).valeur).toBeNull();
    expect(fractionCielVisible(scene(boite("nul", 0, 0, 0, 1)), 10, 32).valeur).toBeNull();
  });
});

describe("G14 · cohérence des mesures", () => {
  it("conserve révision, repère et cote de coupe, sans modifier les entrées", () => {
    const s = { ...scene(ecran), observateur: p(0, 0, 3) };
    const avant = JSON.stringify(s);
    expect(ligneDeVisee(s, p(5, 0, 3))).toMatchObject({ revision: s.revision, valeur: { libre: true } });
    expect(isovisteHorizontale(s, 5, 64).valeur?.contour.every(q => q.z === 3)).toBe(true);
    expect(fractionCielVisible(s, 5, 64)).toMatchObject({ revision: s.revision, valeur: { fraction: 1 } });
    expect(JSON.stringify(s)).toBe(avant);
  });
  it("refuse les repères mélangés, hauteurs incohérentes et contours croisés", () => {
    const croise = [p(1, 1), p(2, 2), p(1, 2), p(2, 1)];
    for (const s of [scene({ ...ecran, contour: croise }), scene({ ...ecran, bas: 2 }),
      { ...scene(), observateur: { ...p(0, 0), repere: "geographic" } as unknown as SceneG14["observateur"] }]) {
      for (const r of [ligneDeVisee(s, p(5, 0)), isovisteHorizontale(s, 5, 32), fractionCielVisible(s, 5, 32)])
        expect(r).toMatchObject({ etat: "non évalué", valeur: null, motif: expect.any(String) });
    }
  });
  it("refuse la tangence horizontale, écarte une cible au contact et conserve un z nul", () => {
    expect(isovisteHorizontale(scene({ ...ecran, haut: 0 }), 5, 32).valeur).toBeNull();
    expect(ligneDeVisee(scene(ecran), p(3, 1)).valeur?.libre).toBe(true);
    expect(ligneDeVisee(scene({ ...ecran, haut: 0 }), p(5, 0)).valeur).toBeNull();
  });
});

describe("G14 · frontières et preuves partielles", () => {
  it.each([9 * Math.PI / 100, Math.PI / 100])("conserve les contacts après rotation de %s rad", a => {
    const tourner = ({ x, y }: PositionG14) => p(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));
    const mur = { ...ecran, contour: ecran.contour.map(tourner) };
    expect(ligneDeVisee(scene(mur), tourner(p(3, 0))).valeur?.libre).toBe(true);
    expect(ligneDeVisee(scene(), tourner(p(20, 0))).valeur?.libre).toBe(true);
    const bord = tourner(p(20, 0));
    const translatee = { ...scene(), observateur: p(10000, 20000) };
    expect(ligneDeVisee(translatee, p(10000 + bord.x, 20000 + bord.y)).valeur?.libre).toBe(true);
    expect(ligneDeVisee(scene(), tourner(p(20.000001, 0))).valeur).toBeNull();
    expect(ligneDeVisee(scene(mur), tourner(p(3.000001, 0))).valeur?.obstacle).toBe("mur");
    expect(ligneDeVisee(scene(mur), tourner(p(6, 2))).valeur).toBeNull();
  });

  it("écarte la lacune au-dessus ou au-dessous du rayon et de la coupe", () => {
    for (const v of [{ ...lacune, bas: 2 }, { ...ecran, haut: -2, bas: null }]) {
      expect(ligneDeVisee(scene(v), p(5, 0)).valeur?.libre).toBe(true);
      expect(isovisteHorizontale(scene(v), 5, 8)).toEqual(isovisteHorizontale(scene(), 5, 8));
    }
    expect(fractionCielVisible(scene({ ...ecran, bas: null, haut: -2 }), 5, 8).valeur?.fraction).toBe(1);
    expect(fractionCielVisible(scene({ ...lacune, bas: 2 }), 5, 8).valeur).toBeNull();
  });

  it("compare la première entrée possible à l’obstacle prouvé en montée et en descente", () => {
    const large = boite("incertain", 1, -1, 6, 1);
    const mur = { ...ecran, bas: -6, haut: 6 };
    for (const signe of [1, -1]) {
      const incertain = (z: number) => signe > 0 ? { ...large, bas: z, haut: null } : { ...large, bas: null, haut: -z };
      const cible = p(7, 0, signe * 7);
      expect(ligneDeVisee(scene(incertain(4), mur), cible).valeur?.obstacle).toBe("mur");
      expect(ligneDeVisee(scene(incertain(3), mur), cible).valeur).toBeNull();
      expect(ligneDeVisee(scene(incertain(2), mur), cible).valeur).toBeNull();
    }
  });

  it("ne subdivise pas le balayage pour des empreintes sans effet", () => {
    const loin = boite("loin", 6, -1, 7, 1);
    const toit = boite("toit", 1, -2, 2, 1, 2, 3);
    const dessous = boite("dessous", 1, -2, 2, 1, -3, -2);
    for (const v of [loin, toit, dessous])
      expect(isovisteHorizontale(scene(v), 5, 8)).toEqual(isovisteHorizontale(scene(), 5, 8));
    for (const v of [loin, dessous])
      expect(fractionCielVisible(scene(ecran, v), 5, 8)).toEqual(fractionCielVisible(scene(ecran), 5, 8));
  });
});

describe("G14 · contacts ponctuels", () => {
  it("exclut la cible sur la face même après rotation et translation", () => {
    for (const a of [0, 3 * Math.PI / 100]) for (const t of [0, 10000]) {
      const q = ({ x, y }: PositionG14) => p(t + x * Math.cos(a) - y * Math.sin(a), t + x * Math.sin(a) + y * Math.cos(a));
      const s = { ...scene({ ...ecran, contour: ecran.contour.map(q) }), observateur: q(p(0, 0)) };
      expect(ligneDeVisee(s, q(p(3, 0.123))).valeur?.libre).toBe(true);
      expect(ligneDeVisee(s, q(p(3.000001, 0.123))).valeur?.obstacle).toBe("mur");
      expect(ligneDeVisee(s, q(p(6, 2))).valeur).toBeNull();
    }
  });

  it.each([0, 5e-10, -5e-10, 1e-6])("ignore un bloc dans la bande ou hors du disque à %s m même sans hauteur", ecart => {
    const bloc = boite("bord", 5 + ecart, -1, 6 + ecart, 1);
    for (const v of [bloc, { ...bloc, haut: null }]) {
      expect(isovisteHorizontale(scene(v), 5, 8)).toEqual(isovisteHorizontale(scene(), 5, 8));
      expect(fractionCielVisible(scene(ecran, v), 5, 8)).toEqual(fractionCielVisible(scene(ecran), 5, 8));
    }
  });

  it("garde une lacune pénétrant au-delà de la bande dans le disque", () => {
    const v = { ...boite("bord", 5 - 1e-8, -1, 6, 1), haut: null };
    expect(isovisteHorizontale(scene(v), 5, 8).valeur).toBeNull();
    expect(fractionCielVisible(scene(v), 5, 8).valeur).toBeNull();
  });
});

describe("G14 · tolérance locale commune", () => {
  it.each([0, 10000, 300000, 1500000])("stabilise les contacts rasants et les longues faces à l’origine %s", t => {
    for (const a of [2 * Math.PI / 100, 798 * Math.PI / 5000, ...Array.from({ length: 72 }, (_, i) => i * Math.PI / 36)]) {
      const q = (x: number, y: number) => p(t + x * Math.cos(a) - y * Math.sin(a), t + x * Math.sin(a) + y * Math.cos(a));
      const rotation = (v: VolumeG14) => ({ ...v, contour: v.contour.map(({ x, y }) => q(x, y)) });
      const s = (...vs: VolumeG14[]) => ({ ...scene(...vs.map(rotation)), observateur: q(0, 0) });
      const mur = s(boite("rasant", 0.1, 4, 1.1, 6));
      expect(ligneDeVisee(mur, q(0.1, 5)).valeur?.libre).toBe(true);
      expect(ligneDeVisee(mur, q(0.1 - 1e-6, 5)).valeur?.libre).toBe(true);
      expect(ligneDeVisee(mur, q(0.1 + 1e-6, 5)).valeur?.obstacle).toBe("rasant");
      const bloc = boite("long", 5, -100, 6, 150);
      const bord = { ...bloc, haut: null };
      for (const v of [bloc, bord]) {
        expect(isovisteHorizontale(s(v), 5, 8)).toEqual(isovisteHorizontale(s(), 5, 8));
        expect(fractionCielVisible(s(ecran, v), 5, 8)).toEqual(fractionCielVisible(s(ecran), 5, 8));
      }
      const interieur = { ...boite("long", 5 - 1e-6, -100, 6, 150), haut: null };
      expect(isovisteHorizontale(s(interieur), 5, 8).valeur).toBeNull();
      expect(fractionCielVisible(s(interieur), 5, 8).valeur).toBeNull();
    }
  });
});

it("déclare la même tolérance métrique pour une même longueur", () => {
  for (const r of [ligneDeVisee(scene(), p(3, 4)), isovisteHorizontale(scene(), 5, 8), fractionCielVisible(scene(), 5, 8)])
    expect(r).toMatchObject({ provenance: { epsilonM: 5e-9 } });
});

describe("GEO-082 · ligne d’horizon", () => {
  const vers = (s: SceneG14, azimut: number, nord = 0) => ligneHorizon(s, 10, 360, nord).valeur!.points
    .reduce((m, q) => (Math.abs(q.azimutDeg - azimut) < Math.abs(m.azimutDeg - azimut) ? q : m));
  const bas = boite("bas", 3, -1, 4, 1, -1, 1), tour = boite("tour", 6, -1, 7, 1, -1, 6);
  it("lit un volume haut derrière un volume bas, quel que soit l’ordre", () => {
    for (const s of [scene(bas, tour), scene(tour, bas)]) {
      expect(vers(s, 90)).toMatchObject({ obstacle: "tour", elevationDeg: expect.closeTo(45, 2) });
      expect(ligneHorizon(s, 10, 360, 0).valeur?.sommet?.obstacle).toBe("tour");
    }
    expect(vers(scene(bas, { ...tour, haut: 1.5 }), 90)).toMatchObject({ obstacle: "bas", elevationDeg: expect.closeTo(18.435, 2) });
  });
  it("donne l’azimut depuis le nord vrai, nord du repère compris", () => {
    expect(vers(scene(bas), 90).obstacle).toBe("bas");
    expect(vers(scene(bas), 0)).toMatchObject({ obstacle: null, elevationDeg: 0 });
    expect(vers(scene(bas), 60, 30).obstacle).toBe("bas");
    expect(vers(scene(bas), 120, 30).obstacle).toBeNull();
  });
  it("s’accorde avec le ciel visible et la part dégagée", () => {
    const s = scene(bas, tour), { points, partDegagee } = ligneHorizon(s, 10, 2048, 0).valeur!;
    let ciel = 0;
    for (let i = 1; i < points.length; i++) {
      const sin = (Math.sin(points[i]!.elevationDeg * Math.PI / 180) + Math.sin(points[i - 1]!.elevationDeg * Math.PI / 180)) / 2;
      ciel += (points[i]!.azimutDeg - points[i - 1]!.azimutDeg) / 360 * (1 - sin);
    }
    expect(ciel).toBeCloseTo(fractionCielVisible(s, 10, 2048).valeur!.fraction, 3);
    expect(partDegagee).toBeCloseTo(1 - 2 * Math.atan(1 / 3) / (2 * Math.PI), 6);
    expect(ligneHorizon(scene(), 10, 64, 0).valeur).toMatchObject({ sommet: null, partDegagee: 1 });
  });
  it("refuse une cote inconnue, une orientation absente et un disque non couvert", () => {
    expect(ligneHorizon(scene(lacune), 10, 64, 0).valeur).toBeNull();
    expect(ligneHorizon(scene(bas), 10, 64, NaN).valeur).toBeNull();
    expect(ligneHorizon(scene(bas), 30, 64, 0).valeur).toBeNull();
  });
  it("s’exporte direction par direction, avec sa provenance, et dit « non évaluée » sans jamais écrire zéro", () => {
    const lecture = (volumes: VolumeG14[]) => ({ horizon: ligneHorizon(scene(...volumes), 10, 360, 0), revision: "r1", reference: { lon: 1, lat: 2, versionId: "t" },
      provenance: { porteeM: 10, verticale: "Repère témoin", attribution: "Producteur ; témoin", licence: "Licence témoin" } }) as unknown as LectureVisibilite;
    const evalue = csvHorizon(lecture([bas, tour]), "Terrain témoin").split("\r\n");
    // Est : tour de 6 m à 6 m de l'œil, derrière un volume de 1 m à 3 m. Atan(6 / 6) = 45° l'emporte sur atan(1 / 3).
    expect(evalue.some(l => /^(89\.|90(\.|;))/.test(l) && /;4[45](\.\d+)?;tour$/.test(l))).toBe(true);
    expect(evalue.some(l => /^0(\.\d+)?;0;aucun volume attesté$/.test(l))).toBe(true);
    expect(evalue).toContain('"Relevé : Producteur ; témoin (Licence témoin)"');
    const absent = csvHorizon(lecture([lacune]), "Terrain témoin").split("\r\n");
    expect(absent[1]).toMatch(/^;non évaluée;.+/);
    expect(absent.some(l => /;0(;|$)/.test(l))).toBe(false);
  });
});
