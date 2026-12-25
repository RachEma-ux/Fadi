import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { airePolygone, compterSommetsWkb, lireLignesWkb, lirePolygonesWkb, SOMMETS_PAR_OBJET, sommetsDesPolygones, triangulerPolygone, triangulerWkb, type Polygone } from "./triangulation-wkb.js";
import { calculerTriangulations } from "./triangulation-calques.js";
import { DELAI_TRIANGULATION_MS, triangulerIsole } from "./triangulation-isolee.js";

type P = [number, number];
const ferme = (a: P[]): P[] => [...a, a[0]!];
/** WKB d'un Polygon ou MultiPolygon 2D (ordre NDR par défaut). */
function wkb(polygones: P[][][], { le = true, multi = polygones.length > 1, type }: { le?: boolean; multi?: boolean; type?: number } = {}): string {
  const parties: Buffer[] = [];
  const u32 = (n: number) => { const b = Buffer.alloc(4); le ? b.writeUInt32LE(n) : b.writeUInt32BE(n); return b; };
  const f64 = (n: number) => { const b = Buffer.alloc(8); le ? b.writeDoubleLE(n) : b.writeDoubleBE(n); return b; };
  const polygone = (anneaux: P[][]) => {
    parties.push(Buffer.from([le ? 1 : 0]), u32(type ?? 3), u32(anneaux.length));
    for (const a of anneaux) { parties.push(u32(a.length)); for (const [x, y] of a) parties.push(f64(x), f64(y)); }
  };
  if (multi) { parties.push(Buffer.from([le ? 1 : 0]), u32(6), u32(polygones.length)); polygones.forEach(polygone); }
  else polygone(polygones[0]!);
  return Buffer.concat(parties).toString("hex");
}

/** Aire totale des triangles d'une surface. */
function aireTriangles(s: { positions: number[]; triangles: number[] }): number {
  let a = 0;
  for (let i = 0; i < s.triangles.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map(k => s.triangles[i + k]! * 2).map(j => [s.positions[j]!, s.positions[j + 1]!] as const);
    a += Math.abs((q![0] - p![0]) * (r![1] - p![1]) - (r![0] - p![0]) * (q![1] - p![1])) / 2;
  }
  return a;
}

const carre: P[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
const enL: P[] = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
const trou: P[] = [[3, 3], [3, 7], [7, 7], [7, 3]];

describe("GDE-L11 · triangulation des surfaces L02 sans GEOS (règle 7)", () => {
  it("lit un Polygon NDR et XDR, et refuse la 3D, un autre type et un WKB tronqué", () => {
    for (const le of [true, false]) assert.deepEqual(lirePolygonesWkb(wkb([[ferme(carre)]], { le })), [{ exterieur: ferme(carre), trous: [] }]);
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 1003 })), null, "Polygon Z (ISO)");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 0x80000003 })), null, "Polygon Z (EWKB)");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 2 })), null, "LineString");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]]).slice(0, -2)), null, "tronqué");
  });

  it("garde l'aire d'un carré, d'une forme concave, d'un polygone troué et d'un MultiPolygon", () => {
    const cas: [string, P[][][], number][] = [
      ["carré", [[ferme(carre)]], 100],
      ["en L (concave)", [[ferme(enL)]], 500],
      ["troué", [[ferme(carre), ferme(trou)]], 84],
      ["deux parties", [[ferme(carre)], [ferme(enL.map(([x, y]) => [x + 100, y] as P))]], 600],
    ];
    for (const [nom, polygones, aire] of cas) {
      const s = triangulerWkb(wkb(polygones));
      assert.ok(s, nom);
      assert.ok(Math.abs(aireTriangles(s) - aire) < 1e-9, `${nom} : ${aireTriangles(s)} ≠ ${aire}`);
      assert.equal(s.triangles.length % 3, 0);
      assert.ok(s.triangles.every(i => i >= 0 && i < s.positions.length / 2), `${nom} : indices`);
    }
  });

  it("ne pose aucun triangle dans un trou ni hors du contour (centres vérifiés par le test)", () => {
    const p: Polygone = { exterieur: ferme(carre), trous: [ferme(trou)] };
    const s = triangulerPolygone(p)!;
    for (let i = 0; i < s.triangles.length; i += 3) {
      const pts = [0, 1, 2].map(k => [s.positions[s.triangles[i + k]! * 2]!, s.positions[s.triangles[i + k]! * 2 + 1]!]);
      const g = [(pts[0]![0]! + pts[1]![0]! + pts[2]![0]!) / 3, (pts[0]![1]! + pts[1]![1]! + pts[2]![1]!) / 3];
      assert.ok(g[0]! > 0 && g[0]! < 10 && g[1]! > 0 && g[1]! < 10, "dans le contour");
      assert.ok(!(g[0]! > 3 && g[0]! < 7 && g[1]! > 3 && g[1]! < 7), "hors du trou");
    }
    assert.equal(airePolygone(p), 84);
  });

  it("refuse un contour croisé (nœud papillon) et un contour dégénéré", () => {
    assert.equal(triangulerPolygone({ exterieur: ferme([[0, 0], [10, 10], [10, 0], [0, 10]]), trous: [] }), null);
    assert.equal(triangulerPolygone({ exterieur: ferme([[0, 0], [5, 0], [10, 0]]), trous: [] }), null);
  });

  // Relecture E-27 de 10983732, P2-2 : formes valides pour PostGIS (ST_IsValid vrai), rendues null par le découpage
  // précédent. Rouges sur 10983732, vertes avec earcut ; le contrôle d'aire reste en place.
  it("triangule un trou qui touche un coin du contour, un sommet d'un côté, ou un autre trou", () => {
    const grand: P[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const cas: [string, Polygone, number][] = [
      ["trou sur un coin du contour", { exterieur: ferme(grand), trous: [ferme([[0, 0], [4, 2], [2, 4]])] }, 100 - 6],
      ["trou sur un sommet présent dans un côté",
        { exterieur: ferme([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]), trous: [ferme([[5, 0], [7, 3], [3, 3]])] }, 100 - 6],
      ["trou dont un sommet touche le côté d'un autre trou",
        { exterieur: ferme(grand), trous: [ferme([[2, 2], [5, 2], [5, 5], [2, 5]]), ferme([[5, 3], [8, 2], [8, 6]])] }, 100 - 9 - 6],
    ];
    for (const [nom, p, aire] of cas) {
      for (const sens of [false, true]) {
        const q: Polygone = sens ? { exterieur: [...p.exterieur].reverse(), trous: p.trous.map(t => [...t].reverse()) } : p;
        const s = triangulerPolygone(q);
        assert.ok(s, `${nom}${sens ? " (sens inverse)" : ""}`);
        assert.ok(Math.abs(aireTriangles(s) - aire) < 1e-9, `${nom} : ${aireTriangles(s)} ≠ ${aire}`);
      }
    }
  });

  it("compte les sommets avant tout calcul (anneaux ouverts)", () => {
    assert.equal(sommetsDesPolygones(lirePolygonesWkb(wkb([[ferme(carre), ferme(trou)]]))!), 8);
  });

  it("comptage sur les en-têtes : même réponse que la lecture entière, WKB abîmés compris", () => {
    const lent = (hex: string) => { const p = lirePolygonesWkb(hex); return p?.length ? sommetsDesPolygones(p) : null; };
    const sources = [[[ferme(carre), ferme(trou)]], [[ferme(carre)], [ferme(trou), carre]], [[carre]], [[[[0, 0]] as P[]]], [[[]]], [[]]] as P[][][][];
    const bons = [...sources.flatMap(q => [wkb(q), wkb(q, { le: false }), wkb(q, { multi: true })]), wkb([], { multi: true }), wkb([[carre]], { type: 1003 }), wkb([[carre]], { type: 2 }), "", "zz", "0", "01"];
    let graine = 11;
    const hasard = (n: number) => (graine = (graine * 1103515245 + 12345) % 2147483648) % n;
    let lisibles = 0;
    for (const hex of bons) {
      assert.equal(compterSommetsWkb(hex), lent(hex), hex);
      if (hex.length < 20) continue;
      for (let i = 0; i < 400; i++) {
        const o = Buffer.from(hex, "hex");
        o[hasard(Math.min(o.length, 40))] = [0, 1, 2, 3, 6, 32, 128, 255][hasard(8)]!;
        const abime = o.subarray(0, i % 3 ? o.length : hasard(o.length) + 1).toString("hex");
        const attendu = lent(abime);
        if (attendu !== null) lisibles++;
        assert.equal(compterSommetsWkb(abime), attendu, abime);
      }
    }
    assert.ok(lisibles > 500);
  });

  it("calcule hors du fil des requêtes ; une étoile au plafond de sommets passe sous la seconde", async () => {
    // Contour en étoile de SOMMETS_PAR_OBJET sommets, tous alternés : cas défavorable d'earcut, au plafond de la borne.
    const n = SOMMETS_PAR_OBJET;
    const etoile: P[] = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n, r = i % 2 ? 1000 : 900;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    const hex = wkb([[ferme(etoile)]]);
    const debut = performance.now();
    const surface = triangulerWkb(hex);
    const duree = performance.now() - debut;
    assert.ok(surface && surface.triangles.length / 3 === n - 2, "triangles");
    assert.ok(duree < 1000, `plafond calculé en ${Math.round(duree)} ms`);
    // Le travailleur rend le même découpage ; un délai trop court est dit « délai », jamais « découpage ».
    const isole = await triangulerIsole({ wkb: [hex], limiteTriangles: n });
    assert.ok(isole.ok && isole.triangles === n - 2);
    const court = await triangulerIsole({ wkb: [hex], limiteTriangles: n }, 50);
    assert.deepEqual(court, { ok: false, cause: "delai" });
    assert.deepEqual(await triangulerIsole({ wkb: [hex], limiteTriangles: 10 }), { ok: false, cause: "limite" });
    assert.deepEqual(await triangulerIsole({ wkb: [wkb([[ferme([[0, 0], [10, 10], [10, 0], [0, 10]])]])], limiteTriangles: 10 }), { ok: false, cause: "triangulation" });
  }, 60_000);

  // Relecture E-27 de e0905982 (P2) : spirale serrée de 20 000 sommets (43 s avec earcut seul), dix lectures ensemble.
  it("spirale de 20 000 sommets, dix demandes : un seul calcul, échéance tenue, boucle libre, refus gardé", async () => {
    const k = SOMMETS_PAR_OBJET / 2, tours = 200, dehors: P[] = [], dedans: P[] = [];
    for (let i = 0; i < k; i++) {
      const t = (i / k) * tours * 2 * Math.PI, r = 1 + t / (2 * Math.PI);
      dehors.push([r * Math.cos(t), r * Math.sin(t)]);
      dedans.push([(r - 0.5) * Math.cos(t), (r - 0.5) * Math.sin(t)]);
    }
    const hex = wkb([[ferme([...dehors, ...dedans.reverse()])]]);
    // La boucle d'événements reste libre (une autre route répondrait) : retard maximal d'un minuteur de 20 ms.
    let retard = 0, avant = performance.now();
    const sonde = setInterval(() => { const n = performance.now(); retard = Math.max(retard, n - avant - 20); avant = n; }, 20);
    const debut = performance.now();
    const issues = await Promise.all(Array.from({ length: 10 }, () => calculerTriangulations([{ cle: "spirale|calque", wkb: [hex] }])));
    const duree = performance.now() - debut;
    clearInterval(sonde);
    assert.ok(issues.every(m => m.get("spirale|calque") === "delai"), "délai dépassé, dit « délai »");
    assert.ok(duree < DELAI_TRIANGULATION_MS + 1500, `dix demandes regroupées : ${Math.round(duree)} ms`);
    assert.ok(retard < 200, `boucle d'événements libre : retard ${Math.round(retard)} ms`);
    // Refus gardé : la même demande ne recalcule pas.
    const t0 = performance.now();
    assert.equal((await calculerTriangulations([{ cle: "spirale|calque", wkb: [hex] }])).get("spirale|calque"), "delai");
    assert.ok(performance.now() - t0 < 50, "refus relu sans calcul");
    // Une seconde clé derrière un calcul long : rendue à son échéance, « indisponible » (rien calculé), jamais gardée.
    const [longue, attente] = await Promise.all([
      triangulerIsole({ wkb: [hex], limiteTriangles: SOMMETS_PAR_OBJET }),
      new Promise(r => setTimeout(r, 10)).then(() => triangulerIsole({ wkb: [hex], limiteTriangles: SOMMETS_PAR_OBJET }, 500)),
    ]);
    assert.deepEqual(longue, { ok: false, cause: "delai" });
    assert.deepEqual(attente, { ok: false, cause: "indisponible" });
  }, 60_000);

  // Relecture E-27 de 662ed7c1 (P2) : un calque sain demandé juste après un calcul long n'a que la fin du délai ; il est
  // rendu « indisponible », non gardé, puis calculé une fois l'API au calme.
  it("un calque sain derrière une spirale n'est pas refusé « délai » ni gardé", async () => {
    const k = SOMMETS_PAR_OBJET / 2, dehors: P[] = [], dedans: P[] = [];
    for (let i = 0; i < k; i++) {
      const t = (i / k) * 200 * 2 * Math.PI, r = 1 + t / (2 * Math.PI);
      dehors.push([r * Math.cos(t), r * Math.sin(t)]);
      dedans.push([(r - 0.5) * Math.cos(t), (r - 0.5) * Math.sin(t)]);
    }
    const spirale = wkb([[ferme([...dehors, ...dedans.reverse()])]]);
    const n = SOMMETS_PAR_OBJET;
    const etoile = wkb([[ferme(Array.from({ length: n }, (_, i): P => {
      const a = (2 * Math.PI * i) / n, r = i % 2 ? 1000 : 900;
      return [r * Math.cos(a), r * Math.sin(a)];
    }))]]);
    // Calque sain d'environ une seconde : quatre étoiles au plafond de sommets.
    const sain = [etoile, etoile, etoile, etoile];
    const issue = (m: Map<string, unknown>, cle: string) => { const v = m.get(cle); return typeof v === "string" ? v : v ? "calcule" : "absent"; };
    const [lente, saine] = await Promise.all([
      calculerTriangulations([{ cle: "spirale-2|calque", wkb: [spirale] }]),
      new Promise(r => setTimeout(r, 200)).then(() => calculerTriangulations([{ cle: "etoiles|calque", wkb: sain }])),
    ]);
    assert.equal(issue(lente, "spirale-2|calque"), "delai", "la spirale a eu le délai entier");
    assert.equal(issue(saine, "etoiles|calque"), "indisponible", "le calque sain n'a eu que la fin du délai");
    const calme = (await calculerTriangulations([{ cle: "etoiles|calque", wkb: sain }])).get("etoiles|calque");
    assert.ok(calme && typeof calme !== "string" && calme.triangles === 4 * (n - 2), "au calme, le calque est calculé (rien de gardé)");
  }, 60_000);
});

describe("voies et cours d'eau coupés par la zone (GEO-110)", () => {
  // Coupes rendues par PostGIS 3.4 (ST_Intersection par une zone de 10 m) : LINESTRING(0 5,10 5), MULTILINESTRING((0 5,5 5,5 10),(8 10,8 5)), GEOMETRYCOLLECTION(LINESTRING(2 2,8 2,10 2),POINT(10 6)).
  const tronçon = "0102000000020000000000000000000000000000000000144000000000000024400000000000001440";
  const deux = "0105000000020000000102000000030000000000000000000000000000000000144000000000000014400000000000001440000000000000144000000000000024400102000000020000000000000000002040000000000000244000000000000020400000000000001440";
  const touche = "010700000002000000010200000003000000000000000000004000000000000000400000000000002040000000000000004000000000000024400000000000000040010100000000000000000024400000000000001840";
  it("relie les sommets de chaque tronçon, jamais deux tronçons entre eux, dans les deux ordres d'octets", () => {
    assert.deepEqual(lireLignesWkb(tronçon), { positions: [0, 5, 10, 5], triangles: [], segments: [0, 1] });
    const lu = lireLignesWkb(deux)!;
    assert.equal(lu.segments.length / 2, lu.positions.length / 2 - 2);
    assert.deepEqual(lireLignesWkb("0000000005000000020000000002000000030000000000000000401400000000000040140000000000004014000000000000401400000000000040240000000000000000000002000000024020000000000000402400000000000040200000000000004014000000000000"), lu);
  });
  it("laisse le point où la voie touche seulement le bord : il n'a aucune longueur", () => {
    const lu = lireLignesWkb(touche)!;
    assert.deepEqual(lu.segments.length, 2 * (lu.positions.length / 2 - 1));
  });
  it("refuse une surface, un WKB tronqué ou un point seul", () => {
    for (const hex of [wkb([[ferme([[0, 0], [1, 0], [1, 1]])]]), tronçon.slice(0, -2), tronçon + "00", "0101000000" + "00".repeat(16), "zz", ""]) assert.equal(lireLignesWkb(hex), null, hex);
  });
});
