/**
 * Étalons de précision (X-109) : les fichiers de `analyses/etalons/` passent dans les fonctions de la Planche, et la valeur
 * obtenue est comparée à celle du fichier. Les mesures se font sur le fichier produit (PDF, traits), jamais à l'écran.
 */
import { describe, expect, it } from "vitest";
import {
  REGLAGES_CONTROLE_DEFAUT, ajouterFenetre, ajouterNiveau, ajouterRectangle, ajouterSegment, aire, analyserSaisie, calculRampe, calculEscalier, changerReglagesControle, champsIso13567, composerFeuille,
  controlerCotes, creerFeuille, creerLocal, epaisseurDxf, formaterLongueurCote, importerMaillages, lireObj, modeleVide, modifierAnnotations, modifierFeuille, modifierSolFini, pdfFeuilles, poserEscalier,
  poserHabillageFeuille, projeterPlan, releverDefauts, repereVue, sectionsDeCoupe, svgFeuille, tableauLocaux, v3,
  type Cote, type Id, type Modele, type PlanDeCoupe, type Vec3,
} from "@parcours/sandbox-planche-model";
import { lire, tableau } from "./lecture-etalons";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };
const texteDe = (o: Uint8Array) => Array.from(o, (c) => String.fromCharCode(c)).join("");
/** Segments écrits dans le flux du PDF, en millimètres de papier : matrice de page 72 / 25,4 relue, pas supposée. */
function segmentsPdf(pdf: string): { a: [number, number]; b: [number, number]; plume: number }[] {
  const mm = Number(/q ([0-9.]+) 0 0 -[0-9.]+ 0 [0-9.]+ cm/.exec(pdf)![1]) * (25.4 / 72);
  return [...pdf.matchAll(/([0-9.]+) w \[[^\]]*\] 0 d (-?[0-9.]+) (-?[0-9.]+) m (-?[0-9.]+) (-?[0-9.]+) l S/g)].map((x) => ({ plume: Number(x[1]) * mm, a: [Number(x[2]) * mm, Number(x[3]) * mm], b: [Number(x[4]) * mm, Number(x[5]) * mm] }));
}
const importer = (chemin: string): Modele => importerMaillages(modeleVide(), lireObj(lire(chemin)), 1).modele;
/** Rectangle posé au sol ; rend sa face. */
function rectangle(m: Modele, x: number, y: number, l: number, h: number, z = 0): { m: Modele; face: Id } {
  const r = ajouterRectangle(m, v3(x, y, z), v3(l, 0, 0), v3(0, h, 0)).modele;
  return { m: r, face: Object.keys(r.racine.faces).find((f) => !m.racine.faces[f])! };
}

describe("ET-A-02, ET-A-10, ET-A-14 : papier", () => {
  it.each([[100], [50]])("ET-A-02 : la mire au 1:%i a ses longueurs justes à 0,1 mm dans le PDF, sans image tramée", (echelle) => {
    const lignes = tableau("precision/ET-A-02-mire.csv");
    let m = modeleVide();
    for (const l of lignes) m = ajouterSegment(m, v3(Number(l["x1"]), Number(l["y1"]), 0), v3(Number(l["x2"]), Number(l["y2"]), 0)).modele;
    const f = ok(creerFeuille(m, { numero: "M1", nom: "Mire" }));
    const w = ok(ajouterFenetre(f.modele, f.id, { scene: null, echelle, coupe: null, x: 40, y: 30 }));
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    const pdf = texteDe(pdfFeuilles([c], "Mire"));
    expect(pdf).not.toMatch(/\/Subtype \/Image/);
    const longueurs = segmentsPdf(pdf).map((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]));
    for (const l of lignes) {
      const papier = (Number(l["longueur_m"]) * 1000) / echelle;
      expect(Math.min(...longueurs.map((x) => Math.abs(x - papier))), l["nom"]).toBeLessThanOrEqual(papier < 1 ? 0.005 : 0.1);
    }
    expect(svgFeuille(c)).toContain(`viewBox="0 0 420 297"`);
    expect(pdf).toContain(`(1:${echelle})`);
  });

  it("ET-A-10 : chaque épaisseur de la série est écrite dans le PDF à 0,02 mm près, et dans le DXF par son code 370", () => {
    const f = ok(creerFeuille(modeleVide(), { numero: "T1", nom: "Traits" }));
    let m = f.modele;
    const lignes = tableau("precision/ET-A-10-traits.csv");
    lignes.forEach((l, i) => { m = ok(poserHabillageFeuille(m, f.id, { genre: "ligne", points: [{ x: 50, y: 40 + i * 10 }, { x: 150, y: 40 + i * 10 }], plume: Number(l["epaisseur_mm"]) })).modele; });
    const segments = segmentsPdf(texteDe(pdfFeuilles([composerFeuille(m, m.annotations!.feuilles![f.id]!, L)], "Traits")));
    lignes.forEach((l, i) => {
      const s = segments.find((x) => Math.abs(x.a[1] - (40 + i * 10)) < 0.01 && Math.abs(Math.abs(x.b[0] - x.a[0]) - 100) < 0.01)!;
      expect(Math.abs(s.plume - Number(l["epaisseur_mm"])), l["epaisseur_mm"]).toBeLessThanOrEqual(0.02);
      expect(epaisseurDxf(Number(l["epaisseur_mm"]))).toBe(Number(l["code_370"]));
    });
  });

  it("ET-A-14 : le format de page du PDF est celui de la série A, à 0,01 point", () => {
    for (const l of tableau("precision/ET-A-14-formats.csv")) {
      const f = ok(creerFeuille(modeleVide(), { numero: "F1", nom: l["format"]! }));
      const m = ok(modifierFeuille(f.modele, f.id, { format: Number(l["format"]!.slice(1)) as 0 | 1 | 2 | 3 | 4, sens: "portrait" })).modele;
      const boite = /\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]/.exec(texteDe(pdfFeuilles([composerFeuille(m, m.annotations!.feuilles![f.id]!, L)], "F")))!;
      expect(Math.abs(Number(boite[1]) - Number(l["largeur_pt"])), l["format"]).toBeLessThanOrEqual(0.0101);
      expect(Math.abs(Number(boite[2]) - Number(l["hauteur_pt"])), l["format"]).toBeLessThanOrEqual(0.0101);
    }
  });
});

describe("ET-A-03, ET-A-04, ET-A-07 : saisie, arrondi, nommage", () => {
  it("ET-A-03 : cinquante saisies dans six unités, justes à 1e-9 m, point ou virgule", () => {
    const lignes = tableau("precision/ET-A-03-saisies.csv");
    expect(lignes).toHaveLength(50);
    for (const l of lignes)
      for (const sep of [".", ","] as const) {
        const texte = sep === "," ? l["saisie"]!.replaceAll(".", ",") : l["saisie"]!;
        const r = analyserSaisie(texte, { attendu: "longueur", uniteModele: l["unite_projet"] as "mm", separateurDecimal: sep });
        expect(r.genre, `${texte} (${l["unite_projet"]})`).toBe("longueur");
        if (r.genre === "longueur") expect(Math.abs(r.valeur - Number(l["valeur_m"])), texte).toBeLessThanOrEqual(1e-9);
      }
  });

  it("ET-A-04 : une valeur arrondie porte le signe ≈, une valeur exacte ne le porte pas", () => {
    for (const l of tableau("precision/ET-A-04-cotes.csv")) {
      const r = formaterLongueurCote(Number(l["valeur_m"]), "metres", Number(l["decimales"]), ",");
      expect(r.texte.startsWith("≈"), `${l["valeur_m"]} à ${l["decimales"]} décimales : ${r.texte}`).toBe(l["exacte"] === "non");
    }
  });

  it("ET-A-04 : façade de douze baies de 0,8334 m, la chaîne dont la somme affichée diffère du total est signalée", () => {
    const baies = tableau("precision/ET-A-04-facade.csv");
    const cote = (id: string, x0: number, x1: number, ligne = -1): Cote => ({ id, genre: "lineaire", a: v3(x0, 0, 0), b: v3(x1, 0, 0), position: v3(x0, ligne, 0) }) as Cote;
    const m = modifierAnnotations(modeleVide(), (a) => {
      for (const b of baies) a.cotes[`q${b["baie"]}`] = cote(`q${b["baie"]}`, Number(b["debut_m"]), Number(b["fin_m"]));
      a.cotes["q99"] = cote("q99", 0, Number(baies.at(-1)!["fin_m"]), -2);
    }).modele;
    const signalees = controlerCotes(m, 2).chaines;
    expect(signalees).toHaveLength(1);
    expect(signalees[0]).toMatchObject({ total: "q99" });
    // Au dixième de millimètre, tout est exact : rien à signaler.
    expect(controlerCotes(m, 4).chaines).toHaveLength(0);
  });

  it("ET-A-07 : dix noms au gabarit ISO 13567, dix noms hors gabarit reconnus", () => {
    const lignes = tableau("echange/ET-A-07-calques.csv");
    expect(lignes).toHaveLength(20);
    for (const l of lignes) expect(champsIso13567(l["nom"]!) !== null, l["nom"]).toBe(l["gabarit"] === "conforme");
  });
});

describe("ET-A-05, ET-A-06, ET-A-11, ET-A-13 : coupe, contrôle, lignes cachées", () => {
  const coupe: PlanDeCoupe = { id: "c1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0), demiU: 20, demiW: 20, actif: true, inverse: false, nom: "Coupe" };
  const aireDe = (b: readonly Vec3[]) => Math.abs(b.reduce((s, p, i) => s + p.x * b[(i + 1) % b.length]!.y - b[(i + 1) % b.length]!.x * p.y, 0)) / 2;

  it("ET-A-05 : le mur à trois couches donne trois sections fermées, aux aires justes", () => {
    const ouvertes: Vec3[][] = [];
    const s = sectionsDeCoupe(importer("precision/ET-A-05-mur-multicouche.obj"), coupe, undefined, null, ouvertes);
    expect(ouvertes).toHaveLength(0);
    const aires = s.flatMap((x) => x.boucles.map(aireDe)).sort((a, b) => b - a);
    [5 * 0.2, 5 * 0.1, 5 * 0.013].forEach((a, i) => expect(aires[i]).toBeCloseTo(a, 6));
    expect(aires).toHaveLength(3);
  });

  it("ET-A-06 : le maillage ouvert est signalé, jamais rempli", () => {
    const ouvertes: Vec3[][] = [];
    const s = sectionsDeCoupe(importer("precision/ET-A-06-maillage-ouvert.obj"), coupe, undefined, null, ouvertes);
    expect(s.flatMap((x) => x.boucles)).toHaveLength(0);
    expect(ouvertes).toHaveLength(1);
  });

  it("ET-A-11 : quinze quasi-coïncidences signalées, aucun faux positif", () => {
    const cas = JSON.parse(lire("precision/ET-A-11-quasi-coincidences.json")) as { nom: string; defaut: string; traces: [number, number][][] }[];
    let m = changerReglagesControle(modeleVide(), { ...REGLAGES_CONTROLE_DEFAUT, confondus: 0.0005, angleDroit: 0.2 }).modele;
    for (const { defaut, traces } of cas)
      for (const t of traces) t.forEach((p, i) => { const q = t[i + 1] ?? (defaut === "confondus" ? null : t[0]!); if (q) m = ajouterSegment(m, v3(p[0], p[1], 0), v3(q[0], q[1], 0)).modele; });
    const d = releverDefauts(m).filter((x) => x.genre === "confondus" || x.genre === "angle-droit");
    // Case de la grille de 10 m où se trouve le défaut.
    const ou = (p: Vec3) => cas[Math.floor((p.x + 1) / 10) + 5 * Math.floor((p.y + 1) / 10)]!;
    expect(new Set(d.map((x) => ou(x.position).nom))).toEqual(new Set(cas.filter((c) => c.defaut !== "sain").map((c) => c.nom)));
    expect(d.filter((x) => x.genre === "confondus")).toHaveLength(10);
    expect(d.every((x) => ou(x.position).defaut === (x.genre === "confondus" ? "confondus" : "angle"))).toBe(true);
  });

  const VUES = [v3(-1, 2, -0.8), v3(-1, -2, -0.8), v3(1, -1.5, -0.6), v3(0, 1, 0), v3(0, -1, 0), v3(0, 0, -1)];

  it("ET-A-13 : aucune arête cachée n'est tracée comme vue, sous six directions", () => {
    const boites = tableau("precision/ET-A-13-batiment-en-l.csv").map((l) => ["x", "y", "z", "dx", "dy", "dz"].map((k) => Number(l[k])));
    const m = importer("precision/ET-A-13-batiment-en-l.obj");
    for (const direction of VUES) {
      const R = repereVue({ direction });
      const vus = projeterPlan(m, { direction }, { plan: null }).traits.filter((t) => t.classe === "vu");
      expect(vus.length).toBeGreaterThan(0);
      // Oracle indépendant : points pris tous les 1/200 des arêtes des boîtes ; un point est caché si le rayon vers l'œil entre dans une boîte.
      const oeil = [-R.z.x, -R.z.y, -R.z.z];
      const cache = (q: number[]) => boites.some((b) => {
        let [t0, t1] = [1e-6, Infinity];
        for (let k = 0; k < 3; k++) {
          const [lo, hi] = [b[k]! + 1e-6, b[k]! + b[k + 3]! - 1e-6];
          if (Math.abs(oeil[k]!) < 1e-12) { if (q[k]! <= lo || q[k]! >= hi) return false; continue; }
          const [a, z] = [(lo - q[k]!) / oeil[k]!, (hi - q[k]!) / oeil[k]!];
          [t0, t1] = [Math.max(t0, Math.min(a, z)), Math.min(t1, Math.max(a, z))];
        }
        return t1 - t0 > 1e-5;
      });
      const points: (readonly [number, number])[] = [];
      for (const b of boites)
        for (let k = 0; k < 3; k++)
          for (const s of [0, 1, 2, 3]) {
            const o = b.slice(0, 3);
            const [i, j] = [(k + 1) % 3, (k + 2) % 3];
            if (s & 1) o[i] = o[i]! + b[i + 3]!;
            if (s & 2) o[j] = o[j]! + b[j + 3]!;
            for (let e = 0; e <= 200; e++) {
              const q = [...o];
              q[k] = q[k]! + (b[k + 3]! * e) / 200;
              if (!cache(q)) points.push([q[0]! * R.x.x + q[1]! * R.x.y + q[2]! * R.x.z, q[0]! * R.y.x + q[1]! * R.y.y + q[2]! * R.y.z]);
            }
          }
      for (const t of vus)
        for (const f of [0.25, 0.5, 0.75]) {
          const p = [t.a.x + f * (t.b.x - t.a.x), t.a.y + f * (t.b.y - t.a.y)];
          expect(Math.min(...points.map((q) => Math.hypot(q[0] - p[0]!, q[1] - p[1]!))), `trait vu en ${p.map((v) => v.toFixed(3)).join(" ; ")}`).toBeLessThan(0.03);
        }
    }
  });

  // Écart déclaré : en vue de face ou de dessus, l'arête avant et l'arête arrière sont écrites toutes les deux.
  it.fails("ET-A-13 (écart) : aucun trait superposé à un autre", () => {
    const m = importer("precision/ET-A-13-batiment-en-l.obj");
    const doubles = VUES.flatMap((direction) => {
      const vus = projeterPlan(m, { direction }, { plan: null }).traits.filter((t) => t.classe === "vu");
      return vus.flatMap((s, i) => vus.slice(i + 1).filter((t) => {
        const [ux, uy, l] = [t.b.x - t.a.x, t.b.y - t.a.y, Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y)];
        const ecart = (q: { x: number; y: number }) => Math.abs(((q.x - t.a.x) * uy - (q.y - t.a.y) * ux) / l);
        if (l < 1e-6 || ecart(s.a) > 1e-6 || ecart(s.b) > 1e-6) return false;
        const ab = [s.a, s.b].map((q) => ((q.x - t.a.x) * ux + (q.y - t.a.y) * uy) / l);
        return Math.min(l, Math.max(...ab)) - Math.max(0, Math.min(...ab)) > 1e-6;
      }));
    });
    expect(doubles).toHaveLength(0);
  });
});

describe("ET-A-15 et ER : surfaces, escaliers, rampes", () => {
  it.each([["ET-A-15", "precision/ET-A-15-surfaces.csv"], ["ER-25", "reglementaire/ER-25-arrondis.csv"]])("%s : le total du tableau est la somme des valeurs internes", (_id, chemin) => {
    const lignes = tableau(chemin).filter((l) => l["local"] !== "Total");
    let m = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.5 })).modele;
    lignes.forEach((l, i) => {
      const r = rectangle(m, i * 10, 0, Number(l["largeur_m"]), Number(l["longueur_m"]));
      m = ok(creerLocal(r.m, r.face, { numero: String(i + 1), nom: l["local"]!, usage: "Essai" })).modele;
    });
    const t = tableauLocaux(m);
    for (const l of lignes) expect(Math.abs(t.lignes.find((x) => x.local.nom === l["local"])!.surface! - Number(l["surface_m2"])), l["local"]).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(t.total - lignes.reduce((s, l) => s + Number(l["surface_m2"]), 0))).toBeLessThanOrEqual(1e-8);
  });

  it("ER-01, ER-02, ER-03, ER-04, ER-05, ER-06, ER-23, ER-24 : les surfaces de référence sont retrouvées au centième sur les faces dessinées", () => {
    const cas = JSON.parse(lire("reglementaire/ER-surfaces.json")) as { id: string; surface_m2: number; rectangles: { signe: number; largeur: number; longueur: number }[] }[];
    for (const c of cas) {
      const total = c.rectangles.reduce((s, r) => { const x = rectangle(modeleVide(), 0, 0, r.largeur, r.longueur); return s + r.signe * aire(x.m, x.face); }, 0);
      expect(Math.abs(total - c.surface_m2), c.id).toBeLessThanOrEqual(1e-6);
    }
  });

  it("ER-07 et E-FAB-15 : hauteur de marche, giron et 2 h + g calculés depuis les niveaux et la foulée", () => {
    for (const l of tableau("reglementaire/ER-07-escaliers.csv")) {
      const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 0, hauteur: 2.5 }));
      const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: Number(l["hauteur_m"]), hauteur: 2.5 }));
      const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
      const r = ok(poserEscalier(m, v3(0, 0, 0), v3(Number(l["foulee_m"]), 0, 0), { depart: a.id, arrivee: b.id, largeur: 1, contremarches: Number(l["contremarches"]), paillasse: 0.12 }));
      const c = calculEscalier(r.modele, r.modele.annotations!.escaliers![r.id]!)!;
      expect(c.contremarche, l["cas"]).toBeCloseTo(Number(l["hauteur_marche_m"]), 9);
      expect(c.giron, l["cas"]).toBeCloseTo(Number(l["giron_m"]), 9);
      expect(2 * c.contremarche + c.giron, l["cas"]).toBeCloseTo(Number(l["blondel_m"]), 9);
    }
  });

  it("ER-09 et E-FAB-16 : à la pente de l'étalon, la rampe a sa longueur au centimètre", () => {
    for (const l of tableau("reglementaire/ER-09-rampes.csv")) {
      const r = ok(calculRampe([v3(0, 0, 0), v3(Number(l["longueur_m"]), 0, 0)], { largeur: 1.2, pente: Number(l["pente"]), palier: 1.4, epaisseur: 0.15 }, 0, Number(l["hauteur_m"])));
      expect(Math.abs(r.calcul.longueurPlan - Number(l["longueur_m"])), l["cas"]).toBeLessThanOrEqual(0.01);
    }
  });
});
