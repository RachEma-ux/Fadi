import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { lirePoliceTrueType } from "@parcours/core-geometry/police-pdf";
import { describe, expect, it } from "vitest";
import {
  centreVue, completerPdfFeuille, composerFeuilleCarte, ecartFeuille, echelleVue, echellesProches, empriseFeuille, lignesImagesFeuille, mesurerFeuille, miseEnPageCarte, pdfFeuilleCarte, svgFeuilleCarte, texteCentimetre, texteEcart, texteEchelle,
  type DemandeFeuilleCarte, type EmpriseFeuille,
} from "./export-carte.js";
import type { CalqueExport } from "./export-diagramme.js";
import { distanceEllipsoide, type LonLat } from "./geodesie.js";

const POLICE = lirePoliceTrueType(new Uint8Array(readFileSync(new URL("../../../apps/web/public/polices/LiberationSans-Regular.ttf", import.meta.url))))!;
const VUE: EmpriseFeuille = [6.1, 46.18, 6.13, 46.2];
/** Deux sommets d'un même objet, éloignés l'un de l'autre, dont la distance se mesure sur le fichier. */
const A: LonLat = [6.105, 46.184], B: LonLat = [6.126, 46.197];
const calque = (objets: CalqueExport["objets"], legende: CalqueExport["legende"] = [{ libelle: "Voirie", couleur: "#c02020" }]): CalqueExport =>
  ({ coucheId: "c1", versionId: "v1", titre: "Voirie de l’essai", opacite: 0.5, objets, legende, attribution: "© Essai", licence: "Licence d'essai" });
const demande = (d: Partial<DemandeFeuilleCarte> = {}): DemandeFeuilleCarte => ({
  carte: { id: "gdc1", revision: 4, nom: "Quartier d’essai — cœur (≈ 2 €)" }, papier: "A4", orientation: "paysage", centre: centreVue(VUE), echelle: 12_500, langue: "fr",
  calques: [calque([{ code: "a", couleur: "#c02020", geometrie: { type: "LineString", coordinates: [A, B] } }])], zones: [], filtre: false, colorgram: false, etiquettes: false, decisionExportId: "gdexp1", ...d,
});
const feuille = (d: Partial<DemandeFeuilleCarte> = {}) => { const r = composerFeuilleCarte(demande(d)); if (!r.ok) throw new Error(r.motif); return r.feuille; };
const latin = (o: Uint8Array) => Buffer.from(o).toString("latin1");

describe("GEO-107 et GEO-108 · carte entière sur une feuille", () => {
  it("le papier est celui demandé, en millimètres, dans le SVG et dans le PDF", () => {
    for (const [papier, orientation, l, h] of [["A4", "portrait", 210, 297], ["A4", "paysage", 297, 210], ["A3", "portrait", 297, 420], ["A3", "paysage", 420, 297]] as const) {
      const f = feuille({ papier, orientation });
      expect(svgFeuilleCarte(f)).toContain(`width="${l}mm" height="${h}mm" viewBox="0 0 ${l} ${h}"`);
      const boite = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(latin(pdfFeuilleCarte(f, POLICE)))!;
      expect((Number(boite[1]) * 25.4) / 72).toBeCloseTo(l, 3);
      expect((Number(boite[2]) * 25.4) / 72).toBeCloseTo(h, 3);
    }
  });

  it("une longueur mesurée sur le dessin, multipliée par l'échelle, est la distance du terrain (moins de 0,01 %)", () => {
    const vraie = distanceEllipsoide(A, B)!;
    const ecart = (mm: number) => Math.abs(((mm / 1000) * 12_500) / vraie - 1);
    const s = svgFeuilleCarte(feuille());
    const p = /data-couche="c1"[^>]*>.*?<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)"/s.exec(s)!.slice(1).map(Number);
    expect(ecart(Math.hypot(p[2]! - p[0]!, p[3]! - p[1]!))).toBeLessThan(1e-4);
    const pdf = latin(pdfFeuilleCarte(feuille(), POLICE));
    const cm = Number(/q ([\d.]+) 0 0 -/.exec(pdf)![1]);
    const q = /RG 0\.4 w ([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/.exec(pdf)!.slice(1).map(Number);
    expect(ecart((Math.hypot(q[2]! - q[0]!, q[3]! - q[1]!) * cm * 25.4) / 72)).toBeLessThan(1e-4);
  });

  it("le fichier relu rend ses dimensions et son écart ; un fichier déformé le montre", () => {
    const f = feuille(), c = demande();
    for (const [format, octets] of [["svg", new TextEncoder().encode(svgFeuilleCarte(f))], ["pdf", pdfFeuilleCarte(f, POLICE)]] as const) {
      const m = mesurerFeuille(octets, format, c)!;
      expect([m.largeurMm, m.hauteurMm]).toEqual([297, 210]);
      expect(m.ecart).toBeLessThan(1e-4);
    }
    const etire = new TextEncoder().encode(svgFeuilleCarte(f).replace('width="297mm"', 'width="300mm"'));
    expect(mesurerFeuille(etire, "svg", c)!.ecart).toBeGreaterThan(0.005);
    expect(mesurerFeuille(new TextEncoder().encode("<svg/>"), "svg", c)).toBeNull();
  });

  it("« vue entière » : toute la vue tient dans le plan, à la plus petite échelle ronde possible", () => {
    for (const vue of [VUE, [-13.2, 27.6, -1, 36], [6.1, 46.18, 6.1005, 46.1802], [170, -46, 176, -40]] as EmpriseFeuille[]) for (const orientation of ["portrait", "paysage"] as const) {
      const n = echelleVue({ papier: "A4", orientation }, vue)!;
      const e = empriseFeuille({ papier: "A4", orientation, centre: centreVue(vue), echelle: n })!;
      expect(e[0]).toBeLessThanOrEqual(vue[0]); expect(e[1]).toBeLessThanOrEqual(vue[1]);
      expect(e[2]).toBeGreaterThanOrEqual(vue[2]); expect(e[3]).toBeGreaterThanOrEqual(vue[3]);
      expect(String(n)).toMatch(/^(1|125|15|2|25|3|4|5|75)0*$/);
      for (const p of echellesProches(n)) expect(p).toBeLessThan(n);
    }
    expect(echelleVue({ papier: "A4", orientation: "paysage" }, [-170, -80, 170, 80])).toBeNull();
    expect(echellesProches(12_500)).toEqual([10_000, 5000, 2500, 2000, 1000]);
  });

  it("l'écart croît avec l'étendue et n'est jamais écrit zéro", () => {
    const quartier = ecartFeuille({ papier: "A4", orientation: "paysage", centre: [6.115, 46.19], echelle: 12_500 });
    const pays = ecartFeuille({ papier: "A4", orientation: "portrait", centre: [-7, 31.8], echelle: 7_500_000 });
    expect(quartier).toBeLessThan(1e-5);
    expect(pays).toBeGreaterThan(1e-3);
    expect(pays).toBeLessThan(0.02);
    expect(texteEcart(quartier, "fr")).toBe("moins de 0,01\u00a0%");
    expect(texteEcart(0.00123, "fr")).toBe("0,13\u00a0%");
    expect(texteEcart(0.00123, "en")).toBe("0.13%");
  });

  it("police incorporée dans le PDF : sous-ensemble, chasses et texte retrouvable, sans police du lecteur", () => {
    const pdf = latin(pdfFeuilleCarte(feuille(), POLICE));
    expect(pdf).toMatch(/\/FontFile2 \d+ 0 R/);
    expect(pdf).toContain("/Subtype /CIDFontType2 /BaseFont /FADIGD+LiberationSans");
    expect(pdf).toContain("/ToUnicode");
    expect(pdf).not.toMatch(/\/Subtype \/Type1|\/BaseFont \/Helvetica/);
    // « œ », « ≈ » et « € » du titre sont dans la table des caractères : rien n'est remplacé par « ? ».
    for (const c of ["œ", "≈", "€", "’"]) expect(pdf).toContain(`<${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}>`);
    expect(pdf.length).toBeLessThan(120_000);
  });

  it("un texte que la police ne sait pas écrire garde sa place pour une image, jamais de carrés", () => {
    const f = feuille({ carte: { id: "c", revision: 1, nom: "خريطة المدينة" }, calques: [{ ...calque([]), titre: "Routes ⌀", attribution: "Import : طرق.geojson" }] });
    const lignes = lignesImagesFeuille(f, POLICE);
    expect(lignes.map((l) => l.texte)).toEqual(["خريطة المدينة", expect.stringContaining("طرق.geojson")]);
    expect(lignes[0]).toMatchObject({ tailleMm: 5, largeurMm: 70 });
    const pdf = pdfFeuilleCarte(f, POLICE);
    // Glyphe 0 = carré vide : aucun texte ne l'emploie.
    for (const [, codes] of latin(pdf).matchAll(/<([0-9A-F]+)> Tj/g)) expect(codes!.match(/.{4}/g)).not.toContain("0000");
    expect(latin(pdf)).not.toContain("/Subtype /Image");
    const image = { largeur: 16, hauteur: 10, base: 8, pointsParMm: 2, donnees: new Uint8Array(deflateSync(new Uint8Array(20))) };
    expect(completerPdfFeuille(pdf, [image])).toBeNull();
    const complet = completerPdfFeuille(pdf, [image, { ...image, largeur: 24, donnees: new Uint8Array(deflateSync(new Uint8Array(30))) }])!;
    const s = latin(complet);
    expect(s.match(/\/Subtype \/Image \/ImageMask true/g)).toHaveLength(2);
    expect(s).toContain("/BBox [0 -4 8 1]");
    expect(s).toContain("8 0 0 -5 0 1 cm /I Do");
    // Chaque adresse de la table mène à son objet.
    const table = [...s.slice(Number(/startxref\n(\d+)/.exec(s)![1])).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    table.forEach((d, i) => expect(s.slice(d, d + 12)).toContain(`${i + 1} 0 obj`));
    expect(mesurerFeuille(complet, "pdf", demande())).toEqual(mesurerFeuille(pdf, "pdf", demande()));
    // Une feuille sans ces textes ne change pas.
    expect(lignesImagesFeuille(feuille(), POLICE)).toEqual([]);
    expect(completerPdfFeuille(pdfFeuilleCarte(feuille(), POLICE), [])).toEqual(pdfFeuilleCarte(feuille(), POLICE));
  });

  it("la feuille dit l'échelle, un centimètre, l'écart, le fond absent et toutes les attributions, dans une seule langue", () => {
    const textes = (langue: "fr" | "en") => feuille({ langue, etiquettes: true }).textes.map((t) => t.texte).join(" ").replace(/\u00a0/g, " ");
    expect(textes("fr")).toContain("Échelle 1:12 500");
    expect(textes("fr")).toContain("1 cm sur le papier vaut 125 m sur le terrain");
    expect(textes("fr")).toContain("Fond non inclus");
    expect(textes("fr")).toContain("Étiquettes non incluses");
    expect(textes("fr")).toContain("moins de 0,01 %");
    expect(textes("fr")).toContain("© Essai · Licence d'essai");
    expect(textes("en")).toContain("Scale 1:12,500 1 cm on paper is 125 m on the ground");
    expect(textes("en")).not.toMatch(/Fond|Échelle|Étiquettes|Révision/);
    expect(texteCentimetre(750_000, "fr")).toBe("7,5\u00a0km");
    expect(texteEchelle(12_500, "fr")).toBe("1:12\u00a0500");
  });

  it("le centre de la vue n'est écrit nulle part dans les métadonnées", () => {
    const f = feuille({});
    expect(f.metadonnees["projection"]).toEqual({ nom: "azimutale équidistante", crs: "OGC:CRS84" });
    expect(JSON.stringify(f.metadonnees)).not.toContain("centre");
  });

  it("la barre d'échelle dessinée vaut la longueur écrite", () => {
    for (const echelle of [100, 750, 12_500, 3_000_000]) {
      const f = feuille({ echelle });
      const m = (f.metadonnees["echelle"] as { barreMetres: number }).barreMetres;
      expect(Math.abs(((f.barre.longueur / 1000) * echelle) / m - 1)).toBeLessThan(1e-5);
      expect(f.barre.longueur).toBeLessThanOrEqual(40);
    }
  });

  it("tout reste sur le papier ; une légende trop longue refuse la feuille, rien n'est coupé", () => {
    const longue = (n: number) => [calque([], Array.from({ length: n }, (_, i) => ({ libelle: `Catégorie numéro ${i} au libellé assez long pour passer à la ligne`, couleur: "#123456" })))];
    for (const papier of ["A4", "A3"] as const) for (const orientation of ["portrait", "paysage"] as const) {
      const f = feuille({ papier, orientation, calques: longue(8) }), t = miseEnPageCarte({ papier, orientation }).textes;
      for (const x of f.textes) { expect(x.x).toBeGreaterThanOrEqual(t.x); expect(x.y).toBeGreaterThanOrEqual(t.y); expect(x.y).toBeLessThanOrEqual(t.y + t.hauteur + 1e-6); }
    }
    expect(composerFeuilleCarte(demande({ calques: longue(80) }))).toEqual({ ok: false, motif: "legende" });
  });

  it("mêmes entrées, mêmes octets ; une entrée invalide est refusée", () => {
    expect(svgFeuilleCarte(feuille())).toBe(svgFeuilleCarte(feuille()));
    expect(pdfFeuilleCarte(feuille(), POLICE)).toEqual(pdfFeuilleCarte(feuille(), POLICE));
    expect(composerFeuilleCarte(demande({ echelle: 0 }))).toEqual({ ok: false, motif: "entree" });
    expect(composerFeuilleCarte(demande({ calques: [calque([], [{ libelle: "x", couleur: "rouge" }])] }))).toEqual({ ok: false, motif: "entree" });
    expect(composerFeuilleCarte(demande({ centre: [179.9, 0], echelle: 5_000_000 }))).toEqual({ ok: false, motif: "emprise" });
    const s = svgFeuilleCarte(feuille({ carte: { id: "c", revision: 1, nom: '<script>"&' } }));
    expect(s).not.toContain("<script>");
  });

  it("comme à l'écran : opacité sur le remplissage seul, contour opaque, zone en tirets, contour blanc d'une couche colorée", () => {
    const carre: CalqueExport["objets"] = [{ code: "a", couleur: "#c02020", geometrie: { type: "Polygon", coordinates: [[A, [B[0], A[1]], B, A]] } }];
    const zones: DemandeFeuilleCarte["zones"] = [{ id: "z1", nature: "annotation", nom: "Accès", geometrie: carre[0]!.geometrie }];
    const s = svgFeuilleCarte(feuille({ calques: [{ ...calque(carre), contour: "#ffffff" }], zones, colorgram: true }));
    expect(s).toMatch(/fill="#c02020" fill-opacity="0.5" fill-rule="evenodd" stroke="#ffffff" stroke-width="0.25"\/>/);
    expect(s).toMatch(/fill="#c77b35" fill-opacity="0.15" fill-rule="evenodd" stroke="#c77b35" stroke-width="0.6" stroke-dasharray="1.2 0.6"/);
    expect(s).toContain("Annotation : Accès");
    expect(s).toContain("Palette Colorgram non appliquée");
  });
});
