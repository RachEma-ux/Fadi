import { couleurPixel, octetsRecit, originalColorgramPalette, PALETTES_RASTER, RECIT_OCTETS_MAX, type PaletteV1 } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import {
  affichageChamp, bornesLegende, brouillonDepuis, coinsGrille, contenuRecit, deplacerEtape, erreurBrouillon, etapeBornee, etapeVide, fondRampe, grilleDuPas, imageGrille, indexPasPourInstant, instantsPossibles,
  libelleEchantillon, libelleInstant, libellePeriode, libelleReference, LIBELLES_MOTIF_RECIT, LIBELLES_NIVEAU, lireCoordonnee, mentionChamp, paletteChamp, projetableSurCarte, RAMPE_NATIVE, rampeDuChamp, rampeSource,
  couleurRampe, referencePerimee, valeurAuPointTouche,
} from "./champs-ops";
import type { GrilleServie, PasServi } from "./client";

const PRESENTATION = { legende: { unite: "mm", min: 0, max: 20, sousMin: false, surMax: false, pas: 1 } } as const;
const EAU = rampeSource({ origines: [{ palette: "eau" }] as never }), PLUIE = rampeSource({ origines: [{ palette: "precipitations" }] as never });
const g = (values: (number | null)[] | null, w = 2, h = 2): GrilleServie => ({ width: w, height: h, x0: -7, y0: 33, dx: 0.5, dy: 0.25, values });

describe("champs et récits (SU-6c) : logique du volet", () => {
  it("repère : seule une grille géographique va sur la carte (aucune conversion implicite)", () => {
    expect(projetableSurCarte("EPSG:4326")).toBe(true);
    expect(projetableSurCarte("ogc:crs84")).toBe(true);
    expect(projetableSurCarte("EPSG:26191")).toBe(false);
    expect(affichageChamp({ ...PRESENTATION, niveau: "E3", crs: "EPSG:26191", pas: [{ instant: "2026-01-01T00:00:00Z", grille: g([1, 2, 3, 4]) }] }, 0)).toBeNull();
  });

  it("emprise : coins des nœuds (NO, NE, SE, SO), sans débord au-delà du dernier nœud", () => {
    expect(coinsGrille(g(null))).toEqual([[-7, 33.25], [-6.5, 33.25], [-6.5, 33], [-7, 33]]);
    expect(coinsGrille({ ...g(null), dx: 0 })).toBeNull();
  });

  it("E0 : emprise seule, aucune image ; E1+ : image, ligne 0 au nord, lacune transparente (jamais un zéro)", () => {
    const pas: PasServi[] = [{ instant: "2026-01-01T00:00:00Z", grille: g([0, 10, null, 20]) }];
    const e0 = affichageChamp({ ...PRESENTATION, niveau: "E0", crs: "EPSG:4326", pas: [{ instant: "2026-01-01T00:00:00Z", grille: g(null) }] }, 0);
    expect(e0?.image).toBeNull();
    expect(e0?.coins).toHaveLength(4);
    const e1 = affichageChamp({ ...PRESENTATION, niveau: "E1", crs: "EPSG:4326", pas }, 0, PLUIE)!;
    const img = e1.image!;
    expect([img.largeur, img.hauteur]).toEqual([2, 2]);
    // Ligne sud de la grille (0, 10) en bas de l'image ; ligne nord (null, 20) en haut : la lacune est transparente.
    expect(img.rgba[3]).toBe(0);
    expect(img.rgba[7]).toBe(255);
    expect(img.rgba[11]).toBe(255);
    // La valeur 0 est une vraie valeur (colorée), distincte de la lacune.
    expect(Array.from(img.rgba.slice(8, 11))).toEqual([255, 255, 204]);
  });

  it("GWS-520 : la palette appliquée colore la grille du clair au foncé ; palette d'origine ou trop peu contrastée : rampe native", () => {
    const pal = (...hex: string[]): PaletteV1 => ({ ...originalColorgramPalette(), colors: hex.map((h, i) => ({ id: `c${i}`, hex: h as never, locked: false })), bindings: { ground: "c0", vegetation: null, roads: null, buildings: null, studyBoundary: null, water: null } });
    expect(rampeDuChamp(null).origine).toBe("native");
    expect(rampeDuChamp(originalColorgramPalette())).toEqual({ rampe: RAMPE_NATIVE, origine: "native" });
    expect(rampeDuChamp(pal("#808080", "#888888"))).toEqual({ rampe: RAMPE_NATIVE, origine: "trop-proche" });
    const r = rampeDuChamp(pal("#101040", "#FFF0D0", "#C06030", "#C06030"));
    expect(r).toEqual({ origine: "colorgram", rampe: [[255, 240, 208], [192, 96, 48], [16, 16, 64]] });
    const img = affichageChamp({ ...PRESENTATION, niveau: "E1", crs: "EPSG:4326", pas: [{ instant: "2026-01-01T00:00:00Z", grille: g([0, 10, null, 20]) }] }, 0, r.rampe)!.image!;
    expect(Array.from(img.rgba.slice(8, 16))).toEqual([255, 240, 208, 255, 192, 96, 48, 255]);
    expect(Array.from(img.rgba.slice(4, 8))).toEqual([16, 16, 64, 255]);
    expect(img.rgba[3]).toBe(0);
    expect(fondRampe(RAMPE_NATIVE)).toBe("linear-gradient(90deg,rgb(247 244 214),rgb(94 168 160),rgb(32 64 120))");
    // E0 : aucune valeur, donc aucune couleur, quelle que soit la palette.
    expect(affichageChamp({ ...PRESENTATION, niveau: "E0", crs: "EPSG:4326", pas: [{ instant: "2026-01-01T00:00:00Z", grille: g(null) }] }, 0, r.rampe)?.image).toBeNull();
  });

  it("GWS-520 : du vert au bleu, chaque pixel s'assombrit et reprend la couleur de la légende", () => {
    const rampe = [[0, 255, 0], [0, 0, 255]] as const;
    const valeurs = Array.from({ length: 1_001 }, (_, i) => i);
    const image = imageGrille(g([...valeurs, ...valeurs], valeurs.length, 2), { min: 0, max: 1_000 }, rampe)!;
    const bandes = [...fondRampe(rampe).matchAll(/rgb\((\d+) (\d+) (\d+)\) ([\d.]+)% ([\d.]+)%/g)].map((m) => ({
      couleur: m.slice(1, 4).map(Number), debut: Number(m[4]), fin: Number(m[5]),
    }));
    expect(bandes.length).toBeGreaterThan(2);
    expect(bandes[0]?.debut).toBe(0);
    expect(bandes.at(-1)?.fin).toBe(100);
    const luminance = (c: number[]): number => c.reduce((somme, v, i) => {
      const s = v / 255;
      return somme + [0.2126, 0.7152, 0.0722][i]! * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
    }, 0);
    expect(Array.from(image.rgba.slice(0, 3))).toEqual([0, 255, 0]);
    expect(Array.from(image.rgba.slice(-4, -1))).toEqual([0, 0, 255]);
    let precedente = Infinity;
    for (const i of valeurs) {
      const pixel = i === 0 ? 0 : 2 * i - 1; // premier pixel du nœud i
      const rgb = Array.from(image.rgba.slice(pixel * 4, pixel * 4 + 3));
      const p = i / 10;
      expect(rgb).toEqual(bandes.find((b) => p >= b.debut && (p < b.fin || p === 100 && b.fin === 100))?.couleur);
      const actuelle = luminance(rgb);
      expect(actuelle).toBeLessThanOrEqual(precedente);
      precedente = actuelle;
    }
  });

  it("projection de la carte : une ligne de l'image tombe à sa latitude, sans glisser au milieu d'un pays", () => {
    // 21 lignes de 20° à 40° N, seule celle de 30° porte une valeur ; la carte étire l'image en Web Mercator.
    const values = Array.from({ length: 42 }, (_, k) => (Math.floor(k / 2) === 10 ? 1 : null));
    const img = imageGrille({ width: 2, height: 21, x0: 0, y0: 20, dx: 1, dy: 1, values }, { min: 0, max: 1 }, EAU)!;
    const lignes = Array.from({ length: img.hauteur }, (_, r) => r).filter((r) => img.rgba[r * img.largeur * 4 + 3]! > 0);
    const m = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const attendu = ((m(40) - m(30)) / (m(40) - m(20))) * img.hauteur;
    expect(lignes.length).toBeGreaterThan(0);
    for (const r of lignes) expect(Math.abs(r + 0.5 - attendu)).toBeLessThanOrEqual(1.1);
    // Étirée sans projection, la ligne serait au milieu exact de l'image : plus d'une demi-maille plus haut ou plus bas.
    expect(Math.abs(attendu - img.hauteur / 2)).toBeGreaterThan(1);
  });

  it("sans légende (aucune valeur) : emprise seule ; bornes dépassées écrites", () => {
    expect(affichageChamp({ ...PRESENTATION, legende: null, niveau: "E1", crs: "EPSG:4326", pas: [{ instant: "a", grille: g([1, 2, 3, 4]) }] }, 0)?.image).toBeNull();
    expect(imageGrille(g(null), { min: 0, max: 1 }, EAU)).toBeNull();
    expect(bornesLegende({ ...PRESENTATION.legende, min: 0.0914, max: 116.245, sousMin: true, surMax: true })).toEqual({ min: "≤ 0,0914", max: "≥ 116" });
    expect(bornesLegende(PRESENTATION.legende)).toEqual({ min: "0", max: "20" });
  });

  it("période lue : mois entier, année, plusieurs années, sinon les deux jours ; sans période, l'instant", () => {
    const p = (debut: string, fin: string) => libellePeriode({ instant: `${debut}T00:00:00Z`, periode: { debut, fin } });
    expect(p("2025-02-01", "2025-02-28")).toEqual({ mois: "Février", texte: "2025" });
    expect(p("2024-02-01", "2024-02-28")).toEqual({ mois: null, texte: "01.02.2024 – 28.02.2024" });
    expect(p("2024-01-01", "2024-12-31")).toEqual({ mois: null, texte: "2024" });
    expect(p("2008-01-01", "2017-12-31")).toEqual({ mois: null, texte: "2008–2017" });
    expect(libellePeriode({ instant: "2026-01-01T00:00:00Z" }).texte).toBe(libelleInstant("2026-01-01T00:00:00Z"));
  });

  it("point touché : valeur du pas, « null » hors couverture ou sur une lacune, un vrai zéro reste zéro", () => {
    const pas: PasServi = { instant: "a", grille: g([0, 10, null, 20]) };
    expect(valeurAuPointTouche(pas, -7, 33)).toBe(0);
    expect(valeurAuPointTouche(pas, -7, 33.25)).toBeNull();
    expect(valeurAuPointTouche(pas, 0, 0)).toBeNull();
    expect(valeurAuPointTouche({ instant: "a", grille: g(null) }, -7, 33)).toBeNull();
  });

  it("mention : la nature quand le niveau la suit, le niveau seul si la preuve le ramène plus bas ; palette de la fiche", () => {
    expect(mentionChamp({ niveau: "E1", nature: "estimated" })).toBe("estimation (E1)");
    expect(mentionChamp({ niveau: "E0", nature: "estimated" })).toBe(LIBELLES_NIVEAU.E0);
    expect(paletteChamp({ origines: [] })).toBe("viridis");
  });

  it("couleurs de la source : la carte, sa légende et Studio 05 donnent la même couleur à la même valeur", () => {
    for (const palette of Object.keys(PALETTES_RASTER) as (keyof typeof PALETTES_RASTER)[]) {
      const rampe = rampeSource({ origines: [{ palette }] as never });
      for (const t of [0, 0.13, 0.5, 0.77, 1]) expect(couleurRampe(t, rampe)).toEqual(couleurPixel(t, { palette, min: 0, max: 1, classes: null }).slice(0, 3));
      expect(rampeDuChamp(null, rampe)).toEqual({ rampe, origine: "native" });
    }
  });

  it("vectoriel : vitesse par nœud, null dès qu'une composante manque", () => {
    const p: PasServi = { instant: "a", u: g([3, null, 0, 1]), v: g([4, 1, 0, null]) };
    expect(grilleDuPas(p).values).toEqual([5, null, 0, null]);
    expect(grilleDuPas({ instant: "a", u: g(null), v: g(null) }).values).toBeNull();
  });

  it("valeur lue : jamais « 0 » pour une absence ; motif illustratif dit", () => {
    expect(libelleEchantillon({ valeur: null, unite: "°C", motif: "niveau-illustratif" })).toMatch(/illustratif/);
    expect(libelleEchantillon({ valeur: null, unite: "°C", motif: "non-evaluee" })).toMatch(/^Non évaluée/);
    expect(libelleEchantillon({ valeur: 0, unite: "°C" })).toBe("0 °C");
    expect(libelleEchantillon({ valeur: 12.3456, unite: "°C" })).toBe("12,35 °C");
    expect(libelleEchantillon({ valeur: { u: 3, v: 4, vitesse: 5 }, unite: "m/s" })).toBe("5 m/s (est 3, nord 4)");
  });

  it("saisie de coordonnée : virgule admise, texte refusé ; étape bornée", () => {
    expect(lireCoordonnee(" -7,5 ")).toBe(-7.5);
    expect(lireCoordonnee("abc")).toBeNull();
    expect(lireCoordonnee("")).toBeNull();
    expect(etapeBornee(5, 3)).toBe(2);
    expect(etapeBornee(-1, 3)).toBe(0);
    expect(etapeBornee(0, 0)).toBe(0);
  });

  it("instant d'une étape : pas exact par valeur temporelle, sinon aucun pas (jamais le premier à sa place)", () => {
    const pas = [{ instant: "2026-01-01T00:00:00Z" }, { instant: "2026-01-01T06:00:00Z" }];
    expect(indexPasPourInstant(pas, "2026-01-01T07:00:00+01:00")).toBe(1);
    expect(indexPasPourInstant(pas, "2026-01-01T03:00:00Z")).toBeNull();
    expect(indexPasPourInstant(pas, "pas une date")).toBeNull();
  });

  it("libellés : chaque niveau et chaque motif de récit est nommé", () => {
    expect(Object.keys(LIBELLES_NIVEAU)).toEqual(["E0", "E1", "E2", "E3"]);
    expect(Object.values(LIBELLES_MOTIF_RECIT).every((x) => x.length > 0)).toBe(true);
  });
});

describe("Mes récits — brouillon (GWS-521)", () => {
  const champs = [{ id: "c1", revision: "2", instants: ["2026-07-01T13:00:00Z", "2026-07-01T12:00:00Z"] }];
  const ref = (id: string, revision: string) => ({ sorte: "champ" as const, id, revision });

  it("contenu envoyé : titres nettoyés, champs retirés absents ; un titre manquant est nommé", () => {
    const b = { titre: " Récit ", etapes: [{ ...etapeVide("e1"), titre: " Un ", texte: " t ", instant: undefined, vue: undefined }] };
    expect(contenuRecit(b)).toStrictEqual({ titre: "Récit", etapes: [{ id: "e1", titre: "Un", texte: " t ", references: [] }] });
    expect(erreurBrouillon(b)).toBeNull();
    expect(erreurBrouillon({ ...b, titre: " " })).toBe("Donnez un titre au récit.");
    expect(erreurBrouillon({ ...b, etapes: [...b.etapes, etapeVide("e2")] })).toBe("Donnez un titre à l'étape 2.");
  });

  it("la borne totale d'un récit est dite avant l'envoi ; juste en dessous, il part", () => {
    const etapes = (n: number, texte: string) => Array.from({ length: n }, (_, i) => ({ ...etapeVide(`e${i}`), titre: "Titre", texte }));
    const plein = { titre: "Récit", etapes: etapes(100, "a".repeat(1900)) };
    expect(octetsRecit(contenuRecit(plein))).toBeLessThan(RECIT_OCTETS_MAX);
    expect(erreurBrouillon(plein)).toBeNull();
    // Un accent pèse deux octets : le même nombre de signes dépasse.
    expect(erreurBrouillon({ ...plein, etapes: etapes(100, "é".repeat(1900)) })).toBe("Récit trop long : 200 ko au plus en tout. Raccourcissez des textes ou faites-en deux récits.");
  });

  it("ouvrir puis renvoyer un récit sans y toucher rend le même contenu, vue et instant compris", () => {
    const etapes = [{ id: "e1", titre: "A", texte: "", references: [ref("c1", "2")], instant: "2026-07-01T12:30:00Z", vue: { centre: [10, 10] as const, zoom: 9, cap: 5 } }];
    expect(contenuRecit(brouillonDepuis({ id: "r", revision: "1", titre: "R", etapes }))).toStrictEqual({ titre: "R", etapes });
  });

  it("ordre des étapes : échange avec la voisine, sans effet au bord", () => {
    expect(deplacerEtape(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(deplacerEtape(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(deplacerEtape(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(deplacerEtape(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });

  it("instants : ceux des couches servies dans la révision citée ; l'instant gardé reste ; révision remplacée signalée", () => {
    expect(instantsPossibles({ references: [ref("c1", "2")], instant: "2026-07-01T12:30:00Z" }, champs)).toEqual(["2026-07-01T12:00:00Z", "2026-07-01T12:30:00Z", "2026-07-01T13:00:00Z"]);
    expect(instantsPossibles({ references: [ref("c1", "1")] }, champs)).toEqual([]);
    expect(referencePerimee(ref("c1", "1"), champs)).toBe(true);
    expect(referencePerimee(ref("c1", "2"), champs)).toBe(false);
  });

  it("instant en heure suisse, décalage compris : deux instants d'une nuit de changement d'heure restent distincts", () => {
    expect(libelleInstant("2026-07-01T12:00:00Z")).toBe("01.07.2026 14:00 (heure suisse, UTC+2)");
    expect(libelleInstant("2026-10-25T00:30:00Z")).toBe("25.10.2026 02:30 (heure suisse, UTC+2)");
    expect(libelleInstant("2026-10-25T01:30:00Z")).toBe("25.10.2026 02:30 (heure suisse, UTC+1)");
    expect(libelleInstant("illisible")).toBe("illisible");
  });

  it("couche citée : « r1 » se lit « révision 1 », une autre écriture reste telle quelle", () => {
    expect(libelleReference({ id: "temperature", revision: "r1" })).toBe("temperature · révision 1");
    expect(libelleReference({ id: "temperature", revision: "2026.07" })).toBe("temperature · révision 2026.07");
  });
});
