/**
 * Extension « Site et terrain » (catalogue des extensions, cas 1 de la feuille de route, extension n° 7 ; maquette validée
 * le 27 novembre 2026) : le paquet livré dans `apps/web/extensions/site/` passe l'import de l'administrateur, puis
 * tourne dans le vrai exécutant, servi par les vrais services de la Planche sur un vrai modèle.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ajouterNiveau, ajouterRectangle, ajouterSegment, ajouterSegments, ANNOTATIONS_VIDES, appliquer, baliserOccurrences, contexte, creerExecutantExtension, creerFonctionsPlanche, creerGroupeDepuisFaces, definirDonneesOccurrence, deplacer, grouper, jugerImportPaquet, lireDonneesExtension, lireModelePlanche, modeleVide, modifierAnnotations, peindreFaces, resumerChangement, v3, type AccesPlanche, type AdaptateurBooleens, type AvisExtension, type ExecutantExtension, type Id, type Maillage, type Modele, type PaquetExtension, type PolygonePlan, type ValeursSaisie } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type WorkerExtension } from "./hote-extensions";

const DOSSIER = "../../../../extensions/site/";
const lire = (chemin: string) => readFileSync(fileURLToPath(new URL(DOSSIER + chemin, import.meta.url)), "utf8");
const PAQUET = JSON.parse(lire("site.fadi-addon.json")) as PaquetExtension;

/** Le même assemblage que `assembler.mjs`, refait ici à partir des sources. */
function assembler(): PaquetExtension {
  const pages: Record<string, string> = {};
  for (const nom of readdirSync(fileURLToPath(new URL(DOSSIER + "pages/", import.meta.url))).sort()) pages[nom] = lire(`pages/${nom}`);
  return { format: "fadi-addon/1", fiche: JSON.parse(lire("fiche.json")), code: lire("code.js"), pages } as PaquetExtension;
}

/** Worker de remplacement : le vrai exécutant, dans le même fil, avec des messages différés comme entre deux fils. */
function creerFaux(): WorkerExtension {
  let x: ExecutantExtension | null = null;
  const w: WorkerExtension = {
    onmessage: null,
    onerror: null,
    terminate: () => {},
    postMessage: (m) => {
      const brut = JSON.parse(JSON.stringify(m)) as { demarrer?: { fiche: { id: string; version: string }; code: string } };
      setTimeout(() => {
        const rendre = (r: unknown) => setTimeout(() => w.onmessage?.({ data: JSON.parse(JSON.stringify(r)) }), 0);
        if (brut.demarrer) {
          x = creerExecutantExtension(brut.demarrer, rendre);
          const erreur = x.demarrer();
          rendre({ demarre: erreur === null, erreur });
          return;
        }
        x?.recevoir(brut);
      }, 0);
    },
  };
  return w;
}


interface Ligne {
  genre: string;
  id?: string;
  choisi?: boolean;
  ton?: string;
  /** Pastille de légende (analyse du terrain). */
  couleur?: string;
  cellules: string[];
}
interface Etat {
  onglet: string;
  regle: string;
  note: string;
  formulaire: { id: string; libelle: string; valeur: string }[];
  resultats: { libelle: string; valeur: string; ton?: string }[];
  encart: string | null;
  colonnes: string[];
  lignes: Ligne[];
  choisie: string | null;
  pied: string[] | null;
  vide: string | null;
  page: number;
  pages: number;
}

/** Moteur plan simulé (ratios d'urbanisme, lot 4) : chaque solide vaut son rectangle englobant. */
const boiteXY = (m: Maillage) => {
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3) xs.push(m.positions[i]!), ys.push(m.positions[i + 1]!), zs.push(m.positions[i + 2]!);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: Math.min(...zs), z1: Math.max(...zs) };
};
const rectXY = (b: ReturnType<typeof boiteXY>): PolygonePlan => ({ exterieur: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], trous: [] });
const MOTEUR: AdaptateurBooleens = {
  union: (a) => a,
  difference: (a) => a,
  intersection: (a) => a,
  plans: {
    coupe: (ms, h) => ms.map(boiteXY).filter((b) => b.z0 < h && h < b.z1).map(rectXY),
    projection: (ms) => ms.map(boiteXY).map(rectXY),
    union: (ps) => [...ps],
  },
};

/** Planche de remplacement : modèle, sélection, pas d'annulation, avis, saisies, fichiers et panneau. */
function planche(modele: Modele, dans?: Id, paquet: PaquetExtension = PAQUET) {
  const etat = { modele, selection: [] as Id[], pas: [] as string[], avis: [] as AvisExtension[], fichiers: [] as { nom: string; texte: string }[], envois: [] as unknown[], ouverts: [] as string[] };
  let reponses: (ValeursSaisie | null)[] = [];
  let aOuvrir: { nom: string; texte: string } | null = null;
  const titres: string[] = [];
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => etat.selection,
    dans: () => dans,
    appliquer: (travail, nom) => {
      etat.modele = travail;
      etat.pas.push(nom);
      return true;
    },
    selectionner: (ids) => void (etat.selection = [...ids]),
    booleens: () => MOTEUR,
  };
  const h = creerHoteExtension(paquet, {
    creer: creerFaux,
    acces,
    surAvis: (a) => void etat.avis.push(a),
    saisir: (d) => {
      titres.push(d.titre);
      return { reponse: Promise.resolve(reponses.shift() ?? null), fermer: () => {} };
    },
    fichiers: {
      ouvrir: () => ({ reponse: Promise.resolve(aOuvrir), fermer: () => {} }),
      enregistrer: (d) => {
        etat.fichiers.push({ nom: d.nom, texte: d.texte });
        return { reponse: Promise.resolve(true), fermer: () => {} };
      },
      archiver: async () => ({ ok: true, archive: { id: "archive-essai", empreinte: "a".repeat(64), ajouteLe: "2026-11-30T19:00:00.000Z" } }),
    },
    panneau: { envoyer: (_p, d) => (etat.envois.push(d), true), ouvrir: (p) => (etat.ouverts.push(p), true) },
  });
  const action = async (nom: string, donnees: Record<string, unknown> = {}): Promise<Etat> => {
    const r = await h.appeler("demande", `panneau.site.${nom}`, { langue: "fr", ...donnees });
    if (r.genre !== "fini") throw new Error(`action ${nom} : ${JSON.stringify(r)}`);
    return r.resultat as Etat;
  };
  return {
    etat,
    h,
    action,
    titres,
    repondre: (r: (ValeursSaisie | null)[]) => void (reponses = r),
    fichierAOuvrir: (f: { nom: string; texte: string } | null) => void (aOuvrir = f),
    derniereAlerte: () => etat.avis.filter((a) => a.genre === "alerte").at(-1)?.texte ?? "",
  };
}

const occurrences = (m: Modele) => Object.values(contexte(m, undefined).occurrences);
const nomDefinition = (m: Modele, occ: Id) => m.definitions[contexte(m, undefined).occurrences[occ]!.definition]!.nom;
const composer4 = (a: readonly number[], b: readonly number[]) => {
  const r: number[] = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[i * 4 + k]! * b[k * 4 + j]!; r.push(s); }
  return r;
};
/** Faces et arêtes d'une occurrence, en coordonnées du dessin. */
function monde(m: Modele, occ: Id) {
  const faces: [number, number, number][][] = [];
  const aretes: [number, number, number][][] = [];
  const visiter = (o: { definition: Id; transformation: readonly number[] }, M: readonly number[]) => {
    const c = m.definitions[o.definition]!.contenu;
    const pt = (s: Id) => { const p = appliquer(M, c.sommets[s]!.position); return [p.x, p.y, p.z] as [number, number, number]; };
    for (const f of Object.values(c.faces)) faces.push(f.exterieur.map(pt));
    for (const a of Object.values(c.aretes)) aretes.push([pt(a.a), pt(a.b)]);
    for (const sous of Object.values(c.occurrences)) visiter(sous, composer4(M, sous.transformation));
  };
  const o = contexte(m, undefined).occurrences[occ]!;
  visiter(o, o.transformation);
  return { faces, aretes };
}
const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;

/** Rectangles horizontaux séparés ; rend le modèle et l'identifiant de chaque face. */
function rectangles(l: [number, number, number, number][]): { modele: Modele; faces: Id[] } {
  let m = modeleVide();
  const faces: Id[] = [];
  for (const [x, y, a, b] of l) {
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, v3(x, y, 0), v3(a, 0, 0), v3(0, b, 0)).modele;
    faces.push(Object.keys(m.racine.faces).find((k) => !avant.has(k))!);
  }
  return { modele: m, faces };
}

describe("extension « Site et terrain » — paquet", () => {
  it("le paquet versionné est exactement l'assemblage de ses sources", () => {
    expect(PAQUET).toEqual(assembler());
  });

  it("passe l'import de l'administrateur : forme, une icône et un raccourci par commande (règle d'or)", () => {
    expect(jugerImportPaquet(PAQUET)).toMatchObject({ ok: true });
    const icones = [...PAQUET.fiche.commandes.map((c) => c.icone), ...PAQUET.fiche.panneaux.map((p) => p.icone)];
    expect(icones.every((i) => typeof i === "string" && PAQUET.pages[i!]?.startsWith("<svg"))).toBe(true);
    expect(new Set(icones).size).toBe(icones.length);
    // (F09 lot 0, point 35) Sous la porte « Site » (Maj+T) ; les anciens raccourcis restent en second raccourci.
    // (F09 lot 1, point 77) P, Z, Maj+C, Q pour l'analyse du terrain ; L pour l'outil « Lire le terrain ». R pour draper le tracé (lot 2a) ; Maj+P, Maj+R (lot 2) ; K, W ; I ; Maj+M ; H, V, Maj+V (E et Maj+E sont à l'étude solaire, F17) ; O pour disperser (lot 7) ; Maj+G pour la giration (lot 8).
    expect(PAQUET.fiche.commandes.map((c) => c.raccourci)).toEqual(["Maj+T", "T", "C", "U", "B", "X", "Maj+F", "P", "Z", "Maj+C", "Q", "R", "Maj+P", "Maj+R", "K", "W", "I", "Maj+M", "H", "V", "Maj+V", "O", "Maj+G"].map((k) => `Ctrl+Maj+Espace, Maj+T, ${k}`));
    expect(PAQUET.fiche.commandes.map((c) => c.raccourciSecond)).toEqual(["Ctrl+Alt+G", "Ctrl+Maj+F10", "Ctrl+Alt+Maj+E", "Ctrl+Alt+Maj+J", "Ctrl+Alt+Maj+K", "Ctrl+Alt+Maj+Y", undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it("aucun nom de produit tiers, aucun coefficient ni hauteur dans le code ; chaque bouton a son action", () => {
    expect(JSON.stringify(PAQUET)).not.toMatch(/sketchup/i);
    expect(PAQUET.code).not.toMatch(/coefficients\s*=\s*\{\s*[^}]/);
    const actions = [...PAQUET.pages["panneau.js"]!.matchAll(/action: "([a-z-]+)"/g)].map((m) => m[1]);
    expect(new Set(actions).size).toBe(42);
    const historiques = [
      "ajouter-exclusion", "basculer-dispersion", "calculer-volumes", "charger-dxf", "charger-regles-urbanisme",
      "charger-releve", "charger-vehicules", "colorer-terrain", "cote-equilibre", "courbes-terrain",
      "declarer-hauteurs", "declarer-parcelle", "disperser", "draper-trace", "exporter-ratios",
      "extruder", "grille-coordonnees", "imposer-rupture", "modele-regles-urbanisme", "modele-vehicules",
      "nouveau-tirage", "poser-arbres", "poser-courbes", "poser-plateforme", "poser-selection",
      "prendre-composants", "prendre-obstacles", "prendre-trace", "prendre-zone", "profil-voirie",
      "retirer-analyse", "retirer-parcelle", "reunir-parcelles", "rogner-perimetre", "saisir-coefficients",
      "terrain-fini", "tracer-giration", "tracer-terrain", "vider-exclusions", "vider-obstacles",
    ];
    expect([...new Set(actions)].sort()).toEqual([...historiques, "pinceau-annuler", "pinceau-appliquer"].sort());
    for (const a of actions) expect(PAQUET.code).toContain(`action("${a}"`);
  });
});

describe("extension « Site et terrain » — terrain depuis des points (n° 8)", () => {
  it("relevé triangulé : la ligne de rupture est respectée, le terrain est posé à ses cotes dans un groupe", async () => {
    const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;4;-1;11,5", "3;8;0;10", "4;4;1;11,5", "# ruptures", "1;3"].join("\n");
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    let e = await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    expect(e.resultats).toEqual([
      { libelle: "Fichier", valeur: "releve.csv" }, { libelle: "Points", valeur: "4" }, { libelle: "Lignes de rupture", valeur: "1" },
      { libelle: "Contour", valeur: "aucun" }, { libelle: "Altitudes", valeur: "10,00 – 11,50 m" },
    ]);
    e = await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    expect(p.derniereAlerte()).toBe("");
    expect(p.etat.pas.at(-1)).toBe("Tracer le terrain");
    expect(e.resultats.slice(5)).toEqual([
      { libelle: "Triangles", valeur: "2" },
      { libelle: "Lignes de rupture respectées", valeur: "1 / 1", ton: "ok" },
      { libelle: "Aire en plan", valeur: "8,0 m²" },
    ]);
    const [g] = occurrences(p.etat.modele);
    expect(nomDefinition(p.etat.modele, g!.id)).toBe("Terrain naturel");
    const w = monde(p.etat.modele, g!.id);
    expect(w.faces).toHaveLength(2);
    // La rupture 1–3 (z = 10) est une arête : la diagonale courte 2–4 n'y est plus.
    const cles = w.aretes.map((a) => a.map((q) => q.map(arrondi).join(",")).sort().join(" "));
    expect(cles).toContain("0,0,10 8,0,10");
    expect(cles).not.toContain("4,-1,11.5 4,1,11.5");
  });

  it("sans la rupture, la diagonale courte ; contour : les triangles hors contour sont retirés ; recalage noté", async () => {
    const pts = ["# points", "0 0 0", "10 0 0", "10 10 0", "0 10 0", "5 5 2", "20 5 0"];
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "semis.txt", texte: [...pts, "# contour", "1;2;3;4"].join("\n") });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    let e = await p.action("tracer-terrain", { onglet: "terrain" });
    expect(e.resultats.find((r) => r.libelle === "Triangles")!.valeur).toBe("4");
    expect(e.resultats.find((r) => r.libelle === "Aire en plan")!.valeur).toBe("100,0 m²");
    const q = planche(modeleVide());
    q.fichierAOuvrir({ nom: "loin.txt", texte: ["2600000 1200000 400", "2600010 1200000 401", "2600005 1200008 402", "x y z", "2600005 1200008 405"].join("\n") });
    e = await q.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "oui" } });
    expect(e.resultats.at(-1)).toEqual({ libelle: "Décalage appliqué", valeur: "x −2 600 000,00 · y −1 200 000,00 m" });
    expect(e.lignes.map((l) => l.cellules)).toEqual([["4", "ligne illisible"], ["5", "point confondu en plan avec un autre"]]);
    await q.action("tracer-terrain", { onglet: "terrain" });
    const w = monde(q.etat.modele, occurrences(q.etat.modele)[0]!.id);
    expect(w.faces[0]!.map((r) => r.map(arrondi)).sort()).toEqual([[0, 0, 400], [10, 0, 401], [5, 8, 402]]);
    const r = planche(modeleVide());
    r.fichierAOuvrir({ nom: "deux.txt", texte: "0 0 0\n1 0 0" });
    await r.action("charger-releve", { onglet: "terrain" });
    expect(r.derniereAlerte()).toBe("Relevé refusé : Moins de trois points lus : rien à trianguler.");
  });
});

describe("extension « Site et terrain » — semis plus dense", () => {
  it("semis de 144 points : une face par triangle, aucune face de plus ; plus de 1 000 points : refusé", async () => {
    const l: string[] = [];
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) l.push(`${i * 3 + r()} ${j * 3 + r()} ${100 + Math.sin(i / 3) * 2 + r() * 0.3}`);
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "semis.txt", texte: [...l, "# ruptures", "1;144"].join("\n") });
    await p.action("charger-releve", { onglet: "terrain" });
    const e = await p.action("tracer-terrain", { onglet: "terrain" });
    const n = Number(e.resultats.find((x) => x.libelle === "Triangles")!.valeur);
    expect(n).toBeGreaterThan(240);
    expect(e.resultats.find((x) => x.libelle === "Lignes de rupture respectées")).toEqual({ libelle: "Lignes de rupture respectées", valeur: "1 / 1", ton: "ok" });
    expect(monde(p.etat.modele, occurrences(p.etat.modele)[0]!.id).faces).toHaveLength(n);
    const q = planche(modeleVide());
    q.fichierAOuvrir({ nom: "gros.txt", texte: Array.from({ length: 1001 }, (_, i) => `${i % 40} ${Math.floor(i / 40)} 0`).join("\n") });
    await q.action("charger-releve", { onglet: "terrain" });
    expect(q.derniereAlerte()).toBe("Relevé refusé : Plus de 1000 points : réduisez le semis (le tracé resterait trop lourd).");
  });
});

/** DXF à la manière de l'export GeoData : polylignes 3D, deux calques, métadonnées en commentaires. */
function dxfCourbes(): string {
  const l: (string | number)[] = [999, "Repere horizontal : EPSG:2056", 999, "Reference verticale : LN02", 999, "Source : Fixture", 999, "Equidistance : 1 m", 0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"];
  const poly = (calque: string, z: number, pts: [number, number][], ferme = false) => {
    l.push(0, "POLYLINE", 8, calque, 66, 1, 10, 0, 20, 0, 30, z, 70, 8 | (ferme ? 1 : 0));
    for (const [x, y] of pts) l.push(0, "VERTEX", 8, calque, 10, x, 20, y, 30, z, 70, 32);
    l.push(0, "SEQEND");
  };
  poly("COURBES_MAITRESSES", 500, [[2600000, 1200000], [2600010, 1200002], [2600020, 1200000]]);
  poly("COURBES_INTERMEDIAIRES", 501, [[2600000, 1200005], [2600010, 1200007], [2600020, 1200005]]);
  poly("COURBES_INTERMEDIAIRES", 502, [[2600008, 1200010], [2600012, 1200010], [2600012, 1200014], [2600008, 1200014]], true);
  l.push(0, "ARC", 8, "0", 10, 0, 20, 0, 40, 1, 50, 0, 51, 90, 0, "ENDSEC", 0, "EOF");
  return l.join("\r\n") + "\r\n";
}

describe("extension « Site et terrain » — courbes de niveau DXF (n° 26)", () => {
  it("chaque polyligne posée à sa cote, recalée à l'origine, dans un groupe sans face ; repère rappelé, jamais converti", async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "courbes.dxf", texte: dxfCourbes() });
    let e = await p.action("charger-dxf", { onglet: "courbes", valeurs: { recaler: "oui" } });
    expect(p.etat.avis.map((a) => a.texte)).toEqual(["DXF chargé : 3 polylignes.", "Ignorés : 1 ARC."]);
    expect(e.lignes.map((l) => l.cellules)).toEqual([["COURBES_INTERMEDIAIRES", "2", "501,00 – 502,00 m"], ["COURBES_MAITRESSES", "1", "500,00 m"]]);
    expect(e.resultats).toEqual([
      { libelle: "Fichier", valeur: "courbes.dxf" }, { libelle: "Polylignes", valeur: "3" }, { libelle: "Segments", valeur: "8" },
      { libelle: "Repère horizontal", valeur: "EPSG:2056" }, { libelle: "Référence verticale", valeur: "LN02" }, { libelle: "Source", valeur: "Fixture" },
      { libelle: "Équidistance", valeur: "1 m" }, { libelle: "Décalage appliqué", valeur: "x −2 600 000,00 · y −1 200 000,00 m" },
    ]);
    e = await p.action("choisir", { onglet: "courbes", id: "calque:COURBES_INTERMEDIAIRES" });
    expect(e.formulaire[0]).toMatchObject({ id: "calque", valeur: "COURBES_INTERMEDIAIRES" });
    expect(e.resultats[1]).toEqual({ libelle: "Polylignes", valeur: "2" });
    await p.action("poser-courbes", { onglet: "courbes" });
    expect(p.etat.pas.at(-1)).toBe("Poser les courbes de niveau");
    const [g] = occurrences(p.etat.modele);
    expect(nomDefinition(p.etat.modele, g!.id)).toBe("Courbes de niveau — COURBES_INTERMEDIAIRES");
    const w = monde(p.etat.modele, g!.id);
    expect(w.faces).toHaveLength(0);
    expect(w.aretes).toHaveLength(6);
    expect([...new Set(w.aretes.flatMap((a) => a.map((q) => arrondi(q[2]))))].sort()).toEqual([501, 502]);
    const xs = w.aretes.flatMap((a) => a.map((q) => arrondi(q[0])));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 20]);
  });

  it("unité : déclarée (mm) convertie en mètres, altitudes comprises ; non déclarée, un choix explicite est exigé", async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "mm.dxf", texte: dxfCourbes().replace("$INSUNITS\r\n70\r\n6", "$INSUNITS\r\n70\r\n4") });
    const e = await p.action("charger-dxf", { onglet: "courbes" });
    expect(p.etat.avis.map((a) => a.texte)).toContain("Coordonnées converties en mètres depuis l'unité déclarée par le fichier : millimètre.");
    expect(e.lignes.map((l) => l.cellules[2])).toEqual(["0,50 – 0,50 m", "0,50 m"]);
    const q = planche(modeleVide());
    const sans = dxfCourbes().replace("0\r\nSECTION\r\n2\r\nHEADER\r\n9\r\n$INSUNITS\r\n70\r\n6\r\n0\r\nENDSEC\r\n", "");
    expect(sans).not.toContain("HEADER");
    q.fichierAOuvrir({ nom: "sans.dxf", texte: sans });
    q.repondre([null]);
    await q.action("charger-dxf", { onglet: "courbes" });
    expect(q.titres).toEqual(["Unité du fichier DXF"]);
    expect(q.derniereAlerte()).toBe("DXF refusé : l'unité des coordonnées n'est pas déclarée et n'a pas été choisie");
    q.repondre([{ unite: "m" }]);
    const f = await q.action("charger-dxf", { onglet: "courbes" });
    expect(q.etat.avis.at(-1)!.texte).toBe("Ignorés : 1 ARC.");
    expect(q.etat.avis.map((a) => a.texte)).toContain("Coordonnées converties en mètres depuis l'unité choisie : mètre.");
    expect(f.lignes.map((l) => l.cellules[2])).toEqual(["501,00 – 502,00 m", "500,00 m"]);
  });

  it("un fichier qui n'est pas un DXF texte est refusé et nommé", async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "faux.dxf", texte: "bonjour\nceci n'est pas un dxf\nni ceci\nni cela" });
    await p.action("charger-dxf", { onglet: "courbes" });
    expect(p.derniereAlerte()).toBe("DXF refusé : le fichier n'est pas un DXF texte (ASCII) lisible");
  });
});

describe("extension « Site et terrain » — unité foncière (n° 23) et biotope (n° 12)", () => {
  it("parcelles déclarées : surface mesurée et contenance à part, écart ; réunies ; retirer", async () => {
    const { modele, faces } = rectangles([[0, 0, 20, 12], [30, 0, 10, 23.17]]);
    const p = planche(modele);
    p.repondre([{ reference: "123", contenance: "238" }, { reference: "124", contenance: "230" }, { nom: "Parcelles 123 et 124 réunies" }]);
    for (const f of faces) {
      p.etat.selection = [f];
      await p.action("declarer-parcelle", { onglet: "unite" });
    }
    let e = await p.action("reunir-parcelles", { onglet: "unite" });
    expect(p.titres).toEqual(["Déclarer la parcelle", "Déclarer la parcelle", "Réunir en unité foncière"]);
    expect(e.colonnes).toEqual(["Parcelle", "Surface mesurée", "Contenance", "Écart"]);
    expect(e.lignes.map((l) => l.cellules)).toEqual([["123", "240,0 m²", "238 m²", "+2,0 m² (+0,8 %)"], ["124", "231,7 m²", "230 m²", "+1,7 m² (+0,7 %)"]]);
    expect(e.pied).toEqual(["Unité foncière", "471,7 m²", "468 m²", "+3,7 m² (+0,8 %)"]);
    expect(e.resultats).toEqual([
      { libelle: "Unité foncière", valeur: "Parcelles 123 et 124 réunies" },
      { libelle: "Surface mesurée cumulée", valeur: "471,7 m²" },
      { libelle: "Contenance cadastrale cumulée", valeur: "468 m²" },
    ]);
    p.etat.selection = [];
    e = await p.action("choisir", { onglet: "unite", id: faces[1] });
    expect(p.etat.selection).toEqual([faces[1]]);
    expect(e.lignes[1]!.choisi).toBe(true);
    e = await p.action("retirer-parcelle", { onglet: "unite", id: faces[1] });
    expect(e.lignes.map((l) => l.cellules[0])).toEqual(["123"]);
    expect(e.pied![0]).toBe("Total");
    p.etat.selection = [faces[0]!, faces[1]!];
    await p.action("declarer-parcelle", { onglet: "unite" });
    expect(p.derniereAlerte()).toBe("Sélectionnez une seule face horizontale.");
  });

  it("biotope : surfaces par revêtement, coefficients saisis avec l'article, seuil et marge ; un clic sélectionne le revêtement", async () => {
    const base = rectangles([[0, 0, 14, 13], [20, 0, 15.85, 10], [40, 0, 16.4, 8]]);
    const r = modifierAnnotations(base.modele, (a, id) => {
      const ids = ["Pleine terre", "Dalle végétalisée", "Bâti"].map((nom, i) => { const m = id("m"); a.materiaux[m] = { id: m, nom, couleur: ["#cde5c8", "#e4efd2", "#d9d9d9"][i]! }; return m; });
      return ids;
    });
    let m = r.modele;
    base.faces.forEach((f, i) => { m = peindreFaces(m, [f], r.extra[i]!).modele; });
    const p = planche(m);
    let e = await p.action("etat", { onglet: "biotope" });
    expect(e.lignes.map((l) => l.cellules)).toEqual([["Pleine terre", "182,0 m²", "–", "non évaluée"], ["Dalle végétalisée", "158,5 m²", "–", "non évaluée"], ["Bâti", "131,2 m²", "–", "non évaluée"]]);
    expect(e.resultats).toEqual([{ libelle: "Pleine terre", valeur: "non évaluée" }, { libelle: "Coefficient de biotope", valeur: "non évalué" }]);
    p.repondre([{ c0: "1", c1: "0,5", c2: "0", pleine: r.extra[0]!, article: "PLU, art. 13", seuil: "0,40" }]);
    e = await p.action("saisir-coefficients", { onglet: "biotope" });
    expect(p.derniereAlerte()).toBe("");
    expect(p.titres).toEqual(["Coefficients de biotope"]);
    expect(e.colonnes).toEqual(["Revêtement", "Surface", "Coefficient", "Pondérée"]);
    expect(e.lignes.map((l) => l.cellules)).toEqual([["Pleine terre", "182,0 m²", "1,0", "182,0"], ["Dalle végétalisée", "158,5 m²", "0,5", "79,3"], ["Bâti", "131,2 m²", "0,0", "0,0"]]);
    expect(e.pied).toEqual(["Total", "471,7 m²", "", "261,3"]);
    expect(e.resultats).toEqual([
      { libelle: "Pleine terre", valeur: "38,6 %" },
      { libelle: "Coefficient de biotope", valeur: "0,55" },
      { libelle: "Seuil saisi (PLU, art. 13)", valeur: "0,40 · marge 0,15", ton: "ok" },
    ]);
    expect(e.encart).toBe("Les coefficients sont saisis depuis le règlement local, avec la référence de l'article ; rien n'est fourni par défaut.");
    await p.action("choisir", { onglet: "biotope", id: `mat:${r.extra[1]}` });
    expect(p.etat.selection).toEqual([base.faces[1]]);
    p.repondre([{ c0: "2" }]);
    await p.action("saisir-coefficients", { onglet: "biotope" });
    expect(p.derniereAlerte()).toBe("Coefficient de « Pleine terre » : nombre de 0 à 1, ou vide.");
  });
});

describe("extension « Site et terrain » — volumes du contexte (n° 25)", () => {
  it("chaque emprise extrudée à sa hauteur (attribut, niveaux, saisie) ; sans hauteur : signalée, non extrudée", async () => {
    const { modele, faces } = rectangles([[0, 0, 10, 8], [20, 0, 6, 6]]);
    const p = planche(modele);
    p.etat.selection = [faces[0]!];
    p.repondre([{ hauteur: "9", niveaux: "3" }]);
    await p.action("declarer-hauteurs", { onglet: "volumes" });
    p.etat.selection = [...faces];
    let e = await p.action("etat", { onglet: "volumes" });
    expect(e.lignes.map((l) => l.cellules)).toEqual([["Emprise 1", "80,0 m²", "attribut", "9,00 m"], ["Emprise 2", "36,0 m²", "–", "non évaluée (attribut absent)"]]);
    expect(e.resultats).toEqual([{ libelle: "Emprises", valeur: "2" }, { libelle: "Extrudables", valeur: "1" }, { libelle: "Non extrudables", valeur: "1", ton: "alerte" }]);
    await p.action("extruder", { onglet: "volumes" });
    expect(p.etat.pas.at(-1)).toBe("Extruder le contexte");
    expect(p.derniereAlerte()).toBe("");
    expect(p.etat.avis.at(-1)!.texte).toBe("1 volume posé ; 1 non extrudée.");
    const [v] = occurrences(p.etat.modele);
    expect(nomDefinition(p.etat.modele, v!.id)).toBe("Volume — 9,00 m");
    const w = monde(p.etat.modele, v!.id);
    expect(w.faces).toHaveLength(6);
    const pts = w.faces.flat();
    expect([0, 1, 2].map((k) => [Math.min(...pts.map((q) => arrondi(q[k]!))), Math.max(...pts.map((q) => arrondi(q[k]!)))])).toEqual([[0, 10], [0, 8], [0, 9]]);
    // L'emprise reste dans le dessin, intacte.
    expect(Object.keys(p.etat.modele.racine.faces)).toEqual(expect.arrayContaining([...faces]));
    p.etat.selection = [...faces];
    e = await p.action("etat", { onglet: "volumes", valeurs: { source: "niveaux", etage: "3,2" } });
    expect(e.formulaire.map((c) => c.id)).toEqual(["source", "etage"]);
    expect(e.lignes[0]!.cellules.slice(2)).toEqual(["3 niveaux", "9,60 m"]);
    e = await p.action("etat", { onglet: "volumes", valeurs: { source: "unique", hauteur: "12" } });
    expect(e.lignes.map((l) => l.cellules[3])).toEqual(["12,00 m", "12,00 m"]);
  });
});

describe("extension « Site et terrain » — retours de relecture", () => {
  it("deux ruptures qui se croisent sans point commun : la défaite est signalée, contrôlée sur la triangulation finale", async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "croix.txt", texte: ["0 0 0", "10 0 0", "10 10 0", "0 10 0", "# ruptures", "1;3", "2;4"].join("\n") });
    await p.action("charger-releve", { onglet: "terrain" });
    const e = await p.action("tracer-terrain", { onglet: "terrain" });
    expect(e.resultats.find((r) => r.libelle === "Lignes de rupture respectées")).toEqual({ libelle: "Lignes de rupture respectées", valeur: "1 / 2", ton: "alerte" });
  });

  it("au-delà de 200 lignes de rupture : chacune est listée, non prise en compte", async () => {
    const p = planche(modeleVide());
    const ruptures = Array.from({ length: 202 }, () => "1;2");
    p.fichierAOuvrir({ nom: "r.txt", texte: ["0 0 0", "10 0 0", "10 10 0", "# ruptures", ...ruptures].join("\n") });
    const e = await p.action("charger-releve", { onglet: "terrain" });
    expect(e.lignes.map((l) => l.cellules)).toEqual([["205", "au-delà de 200 lignes de rupture : non prise en compte"], ["206", "au-delà de 200 lignes de rupture : non prise en compte"]]);
  });

  it("une emprise avec une ouverture n'est pas extrudée ; une hauteur déclarée dans un groupe reste quand on en déclare ailleurs", async () => {
    let { modele, faces } = rectangles([[0, 0, 10, 8], [20, 0, 6, 6]]);
    modele = ajouterRectangle(modele, v3(3, 3, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const p = planche(modele);
    p.etat.selection = [faces[0]!];
    p.repondre([{ hauteur: "9", niveaux: "" }]);
    await p.action("declarer-hauteurs", { onglet: "volumes" });
    let e = await p.action("etat", { onglet: "volumes" });
    expect(e.lignes[0]!.cellules[3]).toBe("non extrudée (emprise avec une ouverture)");
    await p.action("extruder", { onglet: "volumes" });
    expect(p.derniereAlerte()).toMatch(/^Aucune emprise extrudable/);
    expect(occurrences(p.etat.modele)).toHaveLength(0);
    // La face 2 passe dans un groupe : sa hauteur déclarée reste quand on en déclare une à la racine.
    p.etat.selection = [faces[1]!];
    p.repondre([{ hauteur: "4", niveaux: "" }]);
    await p.action("declarer-hauteurs", { onglet: "volumes" });
    const f = creerFonctionsPlanche(p.etat.modele);
    f.api.grouper([faces[1]!], "Contexte");
    p.etat.modele = f.modele();
    p.etat.selection = [faces[0]!];
    p.repondre([{ hauteur: "12", niveaux: "" }]);
    await p.action("declarer-hauteurs", { onglet: "volumes" });
    expect(JSON.stringify(p.etat.modele)).toContain(`"${faces[1]}":{"hauteur":4`);
  });
});

describe("extension « Site et terrain » — commandes et langue", () => {
  it("Ctrl+Alt+G ouvre le panneau ; chaque commande ouvre son onglet ; textes en anglais", async () => {
    const p = planche(modeleVide());
    await p.h.appeler("demande", "commande.ouvrir-panneau", { langue: "fr" });
    expect(p.etat.ouverts).toEqual(["site"]);
    for (const [c, o] of [["terrain", "terrain"], ["courbes", "courbes"], ["unite-fonciere", "unite"], ["volumes", "volumes"], ["biotope", "biotope"]] as const) {
      await p.h.appeler("demande", `commande.${c}`, { langue: "en" });
      expect(p.etat.envois.at(-1)).toMatchObject({ onglet: o });
    }
    expect(p.etat.envois.at(-1)).toMatchObject({ colonnes: ["Surface type", "Area", "Factor", "Weighted"], vide: "No horizontal surface painted with a material in this context." });
  });
});

describe("extension « Site et terrain » — terrain fini (famille F09, lot 0)", () => {
  const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;4;-1;11,5", "3;8;0;10", "4;4;1;11,5", "# ruptures", "1;3"].join("\n");
  const tracer = async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };

  it("sans terrain naturel : refus motivé, bouton grisé, rien n'est modifié", async () => {
    const p = planche(modeleVide());
    const e = (await p.action("terrain-fini", { onglet: "terrain" })) as Etat & { inactifs: Record<string, string | null> };
    expect(p.derniereAlerte()).toBe("Aucun terrain naturel : tracez d'abord le terrain depuis les points.");
    expect(p.etat.pas).toEqual([]);
    expect(e.inactifs["terrain-fini"]).toBe("Aucun terrain naturel : tracez d'abord le terrain depuis les points.");
  });

  it("copie séparée en un pas : même géométrie, balise « Terrain fini » ; terrain naturel verrouillé, balise masquée", async () => {
    const p = await tracer();
    const avant = p.etat.pas.length;
    const naturel = occurrences(p.etat.modele)[0]!;
    const geoNaturel = monde(p.etat.modele, naturel.id);
    const r = await p.h.appeler("demande", "commande.terrain-fini", { langue: "fr" });
    expect(r.genre).toBe("fini");
    expect(p.derniereAlerte()).toBe("");
    expect(p.etat.avis.at(-1)?.texte).toBe("Terrain fini créé : copie du terrain naturel (2 triangles). Le terrain naturel est verrouillé et sa balise masquée ; les outils de terrassement agiront sur le terrain fini.");
    expect(p.etat.pas.slice(avant)).toEqual(["Créer le terrain fini"]);
    expect(p.etat.ouverts.at(-1)).toBe("site");
    const m = p.etat.modele;
    const occs = occurrences(m);
    expect(occs).toHaveLength(2);
    const fini = occs.find((o) => o.id !== naturel.id)!;
    expect(nomDefinition(m, fini.id)).toBe("Terrain fini");
    // Deux définitions distinctes : modifier le terrain fini ne touche jamais le terrain naturel.
    expect(fini.definition).not.toBe(naturel.definition);
    const cle = (f: [number, number, number][]) => f.map((q) => q.map(arrondi).join(",")).sort().join("|");
    expect(monde(m, fini.id).faces.map(cle).sort()).toEqual(geoNaturel.faces.map(cle).sort());
    const balises = Object.values(m.annotations?.balises ?? {});
    const bn = balises.find((b) => b.nom === "Terrain naturel")!;
    const bf = balises.find((b) => b.nom === "Terrain fini")!;
    expect(bn.visible).toBe(false);
    expect(bf.visible).toBe(true);
    const placeN = contexte(m, undefined).occurrences[naturel.id]!;
    const placeF = contexte(m, undefined).occurrences[fini.id]!;
    expect(placeN).toMatchObject({ balise: bn.id, verrouille: true });
    expect(placeF.balise).toBe(bf.id);
    expect(placeF.verrouille).not.toBe(true);
    // Résultats du panneau et bouton grisé (maquette b).
    const e = p.etat.envois.at(-1) as Etat & { inactifs: Record<string, string | null> };
    expect(e.resultats.slice(-2)).toEqual([
      { libelle: "Terrain naturel", valeur: "verrouillé, balise « Terrain naturel » masquée" },
      { libelle: "Terrain fini", valeur: "2 triangles, balise « Terrain fini »" },
    ]);
    expect(e.inactifs["terrain-fini"]).toBe("Le terrain fini existe déjà.");
  });

  it("groupe ouvert en édition : refus motivé, bouton grisé, rien n'est modifié (relecture Codex)", async () => {
    const t = await tracer();
    const naturel = occurrences(t.etat.modele)[0]!;
    const p = planche(t.etat.modele, naturel.id);
    const e = (await p.action("terrain-fini", { onglet: "terrain" })) as Etat & { inactifs: Record<string, string | null> };
    const motif = "Fermez le groupe ouvert en édition : le terrain fini se crée à la racine du dessin.";
    expect(p.derniereAlerte()).toBe(motif);
    expect(p.etat.pas).toEqual([]);
    expect(e.inactifs["terrain-fini"]).toBe(motif);
    expect(occurrences(p.etat.modele)).toHaveLength(1);
  });

  it("une seconde demande est refusée ; un seul pas d'annulation par création", async () => {
    const p = await tracer();
    await p.action("terrain-fini", { onglet: "terrain" });
    const n = p.etat.pas.length;
    await p.action("terrain-fini", { onglet: "terrain" });
    expect(p.derniereAlerte()).toBe("Le terrain fini existe déjà.");
    expect(p.etat.pas.length).toBe(n);
    expect(occurrences(p.etat.modele)).toHaveLength(2);
  });
});

describe("extension « Site et terrain » — analyse du terrain (famille F09, lot 1)", () => {
  const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;4;-1;11,5", "3;8;0;10", "4;4;1;11,5", "# ruptures", "1;3"].join("\n");
  const tracer = async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };
  type EtatA = Etat & { inactifs: Record<string, string | null> };
  const noms = (m: Modele) => occurrences(m).map((o) => nomDefinition(m, o.id)).sort();
  const balises = (m: Modele) => Object.fromEntries(Object.values(m.annotations?.balises ?? {}).map((b) => [b.nom, b.visible]));
  const textes = (m: Modele) => Object.values(m.annotations?.textes ?? {}).map((t) => (t as { texte: string }).texte);
  const avis = (p: Awaited<ReturnType<typeof tracer>>) => p.etat.avis.at(-1)?.texte;

  it("pente : classes saisies, légende avec pastille, surface et part ; copie colorée, terrain intact et masqué, un pas", async () => {
    const p = await tracer();
    const naturel = occurrences(p.etat.modele)[0]!;
    const geo = monde(p.etat.modele, naturel.id);
    const e = (await p.action("colorer-terrain", { onglet: "analyse", valeurs: { analyse: "pente", classes: "5 ; 10 ; 20" } })) as EtatA;
    expect(avis(p)).toBe("Terrain coloré selon la pente : 4 classes, légende dans le panneau. Le terrain analysé est masqué le temps de l'analyse.");
    expect(e.lignes.map((l) => [l.couleur, ...l.cellules])).toEqual([
      ["#440154", "1", "moins de 5 %", "0,0 m²", "0,0 %"],
      ["#32678b", "2", "5 % – 10 %", "0,0 m²", "0,0 %"],
      ["#4ab670", "3", "10 % – 20 %", "0,0 m²", "0,0 %"],
      ["#fde725", "4", "20 % et plus", "8,0 m²", "100,0 %"],
    ]);
    expect(e.resultats).toEqual([{ libelle: "Terrain analysé", valeur: "terrain naturel" }, { libelle: "Analyse affichée", valeur: "la pente" }]);
    expect(p.etat.pas).toEqual(["Tracer le terrain", "Colorer le terrain"]);
    expect(noms(p.etat.modele)).toEqual(["Analyse du terrain — la pente", "Terrain naturel"]);
    expect(balises(p.etat.modele)).toEqual({ "Terrain naturel": false, "Analyse du terrain": true });
    expect(monde(p.etat.modele, naturel.id)).toEqual(geo);
  });

  it("altitude : tranches de hauteur saisie ; remplace l'analyse précédente ; « Retirer » rend la balise visible", async () => {
    const p = await tracer();
    await p.action("colorer-terrain", { onglet: "analyse", valeurs: { analyse: "pente", classes: "5 ; 10 ; 20" } });
    let e = (await p.action("colorer-terrain", { onglet: "analyse", valeurs: { analyse: "altitude", tranche: "0,5" } })) as EtatA;
    expect(p.derniereAlerte()).toBe("");
    expect(e.lignes.map((l) => [l.couleur, ...l.cellules])).toEqual([
      ["#440154", "1", "10 m – 10,50 m", "4,4 m²", "55,6 %"],
      ["#21918c", "2", "10,50 m – 11 m", "2,7 m²", "33,3 %"],
      ["#fde725", "3", "11 m – 11,50 m", "0,9 m²", "11,1 %"],
    ]);
    // Une seule analyse à la fois ; le terrain reste masqué (sa visibilité d'origine est gardée).
    expect(noms(p.etat.modele)).toEqual(["Analyse du terrain — l'altitude", "Terrain naturel"]);
    expect(balises(p.etat.modele)["Terrain naturel"]).toBe(false);
    e = (await p.action("retirer-analyse", { onglet: "analyse" })) as EtatA;
    expect(avis(p)).toBe("Analyse retirée : le terrain analysé est de nouveau visible.");
    expect(noms(p.etat.modele)).toEqual(["Terrain naturel"]);
    expect(balises(p.etat.modele)["Terrain naturel"]).toBe(true);
    expect(e.resultats.at(-1)).toEqual({ libelle: "Analyse affichée", valeur: "aucune" });
    expect(e.inactifs["retirer-analyse"]).toBe("Aucune analyse du terrain à retirer.");
  });

  it("cote de tranche à un cheveu d'un sommet : aucun éclat d'aire nulle n'est envoyé à la Planche", async () => {
    // Sommets à 430,3, 430,6, 430,9 : en virgule flottante, la cote 4 303 × 0,1 tombe à un cheveu du sommet.
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: ["# points", "n;x;y;z", "1;0;0;430", "2;4;-1;430,3", "3;8;0;430,6", "4;4;1;430,9"].join("\n") });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("colorer-terrain", { onglet: "analyse", valeurs: { analyse: "altitude", tranche: "0,1" } });
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toMatch(/^Terrain coloré selon l'altitude : 9 classes/);
  });

  it("refus motivés, rien n'est modifié : sans terrain, classes vides ou invalides, tranche ou pas invalide, groupe ouvert", async () => {
    const vide = planche(modeleVide());
    const e0 = (await vide.action("colorer-terrain", { onglet: "analyse", valeurs: { classes: "5" } })) as EtatA;
    expect(vide.derniereAlerte()).toBe("Aucun terrain : tracez d'abord le terrain depuis les points.");
    expect(e0.inactifs["colorer-terrain"]).toBe(vide.derniereAlerte());
    const p = await tracer();
    const n = p.etat.pas.length;
    for (const [valeurs, motif] of [
      [{ analyse: "pente", classes: "" }, /classe/i],
      [{ analyse: "pente", classes: "5 ; abc" }, /classe/i],
      [{ analyse: "altitude", tranche: "0" }, /tranche/i],
      [{ analyse: "altitude", tranche: "0,01" }, /12/],
    ] as const) {
      await p.action("colorer-terrain", { onglet: "analyse", valeurs });
      expect(p.derniereAlerte()).toMatch(motif);
    }
    await p.action("courbes-terrain", { onglet: "analyse", valeurs: { equidistance: "" } });
    expect(p.derniereAlerte()).toMatch(/équidistance/i);
    await p.action("grille-coordonnees", { onglet: "analyse", valeurs: { pasGrille: "-2" } });
    expect(p.derniereAlerte()).toMatch(/pas/i);
    expect(p.etat.pas.length).toBe(n);
    const dans = planche(p.etat.modele, occurrences(p.etat.modele)[0]!.id);
    const e = (await dans.action("colorer-terrain", { onglet: "analyse", valeurs: { classes: "5" } })) as EtatA;
    expect(dans.derniereAlerte()).toBe("Fermez le groupe ouvert en édition : l'analyse du terrain se dessine à la racine du dessin.");
    expect(e.inactifs["courbes-terrain"]).toBe(dans.derniereAlerte());
    expect(dans.etat.pas).toEqual([]);
  });

  it("courbes de niveau calculées depuis le terrain triangulé, à l'équidistance saisie ; un second tracé remplace le premier", async () => {
    const p = await tracer();
    let e = await p.action("courbes-terrain", { onglet: "analyse", valeurs: { equidistance: "0,5" } });
    expect(avis(p)).toBe("2 courbes tracées depuis le terrain, équidistance 0,50 m.");
    expect(e.resultats.at(-1)).toEqual({ libelle: "Courbes du terrain", valeur: "2 courbes, équidistance 0,50 m" });
    const g = occurrences(p.etat.modele).find((o) => nomDefinition(p.etat.modele, o.id).startsWith("Courbes"))!;
    const { faces, aretes } = monde(p.etat.modele, g.id);
    expect(faces).toEqual([]);
    // Cotes 10,5 et 11 : chaque segment est horizontal, à sa cote, sur le terrain (z = 10 + 1,5 |y|).
    const z = new Set(aretes.flatMap((a) => a.map((q) => arrondi(q[2]))));
    expect([...z].sort()).toEqual([10.5, 11]);
    for (const a of aretes) for (const q of a) expect(arrondi(10 + 1.5 * Math.abs(q[1]))).toBe(arrondi(q[2]));
    e = await p.action("courbes-terrain", { onglet: "analyse", valeurs: { equidistance: "0,25" } });
    expect(occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id).startsWith("Courbes"))).toHaveLength(1);
    expect(balises(p.etat.modele)["Courbes du terrain"]).toBe(true);
  });

  it("grille : axes locaux dits tels quels sans point de base ; E/N dans le système déclaré sinon, les anciennes étiquettes effacées", async () => {
    const p = await tracer();
    let e = await p.action("grille-coordonnees", { onglet: "analyse", valeurs: { pasGrille: "2" } });
    expect(avis(p)).toBe("Grille tracée : 8 lignes, axes locaux du dessin (système du projet non déclaré).");
    expect(e.resultats.at(-1)).toEqual({ libelle: "Grille de coordonnées", valeur: "2,00 m · x / y" });
    expect(textes(p.etat.modele)).toEqual(["x 0", "x 2", "x 4", "x 6", "x 8", "y -2", "y 0", "y 2"]);
    p.etat.modele = modifierAnnotations(p.etat.modele, (a) => void (a.reglages = { ...a.reglages!, pointDeBase: { e: 2600000, n: 1200000, systeme: "EPSG:2056", rotation: 0 } })).modele;
    e = await p.action("grille-coordonnees", { onglet: "analyse", valeurs: { pasGrille: "2" } });
    expect(avis(p)).toBe("Grille tracée : 8 lignes, coordonnées du système du projet.");
    expect(e.resultats.at(-1)).toEqual({ libelle: "Grille de coordonnées", valeur: "2,00 m · E / N EPSG:2056" });
    expect(textes(p.etat.modele)).toEqual(["E 2 600 000", "E 2 600 002", "E 2 600 004", "E 2 600 006", "E 2 600 008", "N 1 199 998", "N 1 200 000", "N 1 200 002"]);
    expect(occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id).startsWith("Grille"))).toHaveLength(1);
  });

  it("outil « Lire le terrain » : altitude, pente et orientation au survol ; dénivelé entre deux clics ; sans nord, orientation non évaluée", async () => {
    const p = await tracer();
    const outil = async (ev: string, point?: number[]) => {
      const r = await p.h.appeler("demande", `outil.lire-terrain.${ev}`, { langue: "fr", ...(point ? { point } : {}) });
      expect(r.genre).toBe("fini");
      return (r as { resultat: { apercu: { textes: { texte: string }[]; segments: unknown[] }; etat: string } }).resultat;
    };
    expect((await outil("activation")).etat).toBe("Survolez le terrain : altitude, pente et orientation. Cliquez deux points pour le dénivelé ; Échap recommence.");
    expect((await outil("deplacement", [4, -0.5, 0])).apercu.textes.map((t) => t.texte)).toEqual(["z 10,75 m · pente 150,0 % · orientation non évaluée"]);
    p.etat.modele = modifierAnnotations(p.etat.modele, (a) => void (a.reglages = { ...a.reglages!, emplacement: { latitude: 46.2, longitude: 6.1, nord: 0 } })).modele;
    await outil("activation");
    expect((await outil("deplacement", [4, -0.5, 0])).apercu.textes.map((t) => t.texte)).toEqual(["z 10,75 m · pente 150,0 % · orientée nord (0°)"]);
    // Premier clic : aucun dénivelé tant que le second point est confondu avec le premier.
    const un = await outil("clic", [4, -0.5, 0]);
    expect(un.apercu.segments).toEqual([]);
    expect(un.apercu.textes.map((t) => t.texte)).toEqual(["z 10,75 m · pente 150,0 % · orientée nord (0°)"]);
    const deux = await outil("clic", [2, 0.2, 0]);
    expect(deux.apercu.textes.map((t) => t.texte)).toEqual(["z 10,30 m · pente 150,0 % · orientée sud (180°)", "dénivelé −0,45 m · distance 2,12 m · pente 21,2 %"]);
    // Hors du terrain : seul le dénivelé mesuré reste ; Échap recommence.
    expect((await outil("deplacement", [40, 0, 0])).apercu.textes).toHaveLength(1);
    expect((await outil("annulation")).apercu.segments).toEqual([]);
  });
});

describe("extension « Site et terrain » — draper une copie (F09, lot 2a)", () => {
  // Deux pentes se raccordent à x=5 ; le tracé passe aussi par les diagonales de triangulation.
  function fixture(trace: [number, number][], trou = false) {
    const cote = (x: number) => x <= 5 ? 10 + x * 0.2 : 11 + (x - 5) * 0.6;
    const bande = (a: number, b: number) => {
      const p = v3(a, 0, cote(a)), q = v3(b, 0, cote(b)), r = v3(b, 10, cote(b)), s = v3(a, 10, cote(a));
      return [[[p, q, r]], [[p, r, s]]];
    };
    const surface = creerGroupeDepuisFaces(modeleVide(), [...bande(0, trou ? 4 : 5), ...bande(trou ? 6 : 5, 10)], { nom: "Terrain naturel" });
    const terrain = surface.occurrence;
    const m = definirDonneesOccurrence(surface.modele, terrain, { site: { terrain: { fichier: "essai" } } }).modele;
    const pts = trace.map(([x, y]) => v3(x, y, 20));
    const dessin = ajouterSegments(m, pts.slice(1).map((p, i) => [pts[i]!, p] as const)).modele;
    const ids = Object.keys(dessin.racine.aretes);
    return { dessin, terrain, ids };
  }

  it("la commande du manifeste drape la sélection par le même traitement et affiche l’analyse", async () => {
    const { dessin, ids } = fixture([[2, 4], [8, 4]]);
    const p = planche(dessin);
    const lancer = () => p.h.appeler("demande", "commande.draper-trace", { langue: "fr" });
    expect(await lancer()).toMatchObject({ genre: "fini" });
    expect(p.derniereAlerte()).toMatch(/Sélectionnez un tracé continu/);
    expect(p.etat.pas).toEqual([]);
    expect(p.etat.modele).toEqual(dessin);
    p.etat.selection = ids;
    expect(await lancer()).toMatchObject({ genre: "fini" });
    expect(p.etat.pas).toEqual(["Draper une copie sur le terrain"]);
    expect(p.etat.modele.racine.aretes).toEqual(dessin.racine.aretes);
    expect(nomDefinition(p.etat.modele, p.etat.selection[0]!)).toBe("Tracé drapé");
    expect(p.etat.ouverts.at(-1)).toBe("site");
    expect(p.etat.envois.at(-1)).toMatchObject({ onglet: "analyse" });
  });

  it("suit les deux pentes sans raccourci à la crête, conserve l’original et le terrain, réouvre la copie", async () => {
    const { dessin, terrain, ids } = fixture([[2, 4], [8, 4]]);
    const p = planche(dessin);
    p.etat.selection = ids;
    await p.action("draper-trace", { onglet: "analyse" });
    expect(p.derniereAlerte()).toBe("");
    expect(p.etat.pas).toEqual(["Draper une copie sur le terrain"]);
    expect(p.etat.modele.racine.aretes).toEqual(dessin.racine.aretes);
    expect(p.etat.modele.racine.sommets).toEqual(dessin.racine.sommets);
    expect(monde(p.etat.modele, terrain)).toEqual(monde(dessin, terrain));
    const [copie] = p.etat.selection;
    expect(copie).toBeDefined();
    expect(nomDefinition(p.etat.modele, copie!)).toBe("Tracé drapé");
    const geom = monde(p.etat.modele, copie!);
    expect(geom.faces).toEqual([]);
    const noeuds = geom.aretes.flat().map((q) => q.map(arrondi).join(","));
    expect(noeuds).toEqual(expect.arrayContaining(["2,4,10.4", "5,4,11", "8,4,12.8"]));
    const rouvert = lireModelePlanche(JSON.parse(JSON.stringify(p.etat.modele)));
    expect(rouvert).not.toBeNull();
    expect(monde(rouvert!, copie!)).toEqual(geom);
    const q = planche(rouvert!);
    q.etat.selection = ids;
    await q.action("draper-trace", { onglet: "analyse" });
    expect(q.etat.pas).toEqual(["Draper une copie sur le terrain"]);
    expect(occurrences(q.etat.modele)).toHaveLength(3);
  });

  it("projette une vraie polyligne, y compris un tronçon sur le bord du terrain", async () => {
    const { dessin, ids } = fixture([[0, 3], [0, 6], [9, 6]]);
    const p = planche(dessin);
    p.etat.selection = ids;
    await p.action("draper-trace", { onglet: "analyse" });
    expect(p.derniereAlerte()).toBe("");
    const pts = monde(p.etat.modele, p.etat.selection[0]!).aretes.flat().map((q) => q.map(arrondi).join(","));
    expect(pts).toEqual(expect.arrayContaining(["0,3,10", "0,6,10", "5,6,11", "9,6,13.4"]));
  });

  it("utilise le terrain fini s’il est choisi dans le panneau", async () => {
    const { dessin, terrain, ids } = fixture([[2, 4], [8, 4]]);
    const a = v3(0, 0, 15), b = v3(10, 0, 15), c = v3(10, 10, 15), d = v3(0, 10, 15);
    const fini = creerGroupeDepuisFaces(dessin, [[[a, b, c]], [[a, c, d]]], { nom: "Terrain fini" });
    const p = planche(definirDonneesOccurrence(fini.modele, fini.occurrence, { site: { "terrain-fini": { source: terrain } } }).modele);
    p.etat.selection = ids;
    await p.action("draper-trace", { onglet: "analyse", valeurs: { terrainAnalyse: "fini" } });
    expect(p.derniereAlerte()).toBe("");
    const z = monde(p.etat.modele, p.etat.selection[0]!).aretes.flat().map((q) => arrondi(q[2]));
    expect(z.length).toBeGreaterThan(0);
    expect([...new Set(z)]).toEqual([15]);
  });

  it.each([
    { cas: "trou entre deux extrémités couvertes", trace: [[2, 4], [8, 4]], trou: true, choisir: true, motif: /traverse une lacune/ },
    { cas: "extrémité extérieure", trace: [[1, 4], [11, 4]], trou: false, choisir: true, motif: /sort du terrain actif/ },
    { cas: "absence de sélection", trace: [[2, 4], [8, 4]], trou: false, choisir: false, motif: /Sélectionnez un tracé continu/ },
  ])("refuse sans écriture ni historique : $cas", async ({ trace, trou, choisir, motif }) => {
    const { dessin, ids } = fixture(trace as [number, number][], trou);
    const p = planche(dessin);
    if (choisir) p.etat.selection = ids;
    await p.action("draper-trace", { onglet: "analyse" });
    expect(p.derniereAlerte()).toMatch(motif);
    expect(p.etat.modele).toBe(dessin);
    expect(p.etat.pas).toEqual([]);
    expect(p.etat.selection).toEqual(choisir ? ids : []);
  });
});

describe("extension « Site et terrain » — poser et voirie (famille F09, lot 2)", () => {
  // Terrain de 20 m × 20 m, bosselé au centre (13 m) : 8 triangles non coplanaires.
  const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;10;0;11", "3;20;0;12", "4;0;10;11", "5;10;10;13", "6;20;10;12", "7;0;20;10", "8;10;20;11", "9;20;20;12"].join("\n");
  const tracer = async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  type EtatD = Etat & { inactifs: Record<string, string | null> };
  const avis = (p: P) => p.etat.avis.at(-1)?.texte;
  const occ = (p: P, debut: string) => occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id).startsWith(debut));
  /** Cote du terrain naturel à la verticale de (x, y), depuis ses faces en coordonnées du dessin. */
  const zTerrain = (p: P, x: number, y: number): number | null => {
    const t = occ(p, "Terrain naturel")[0]!;
    for (const f of monde(p.etat.modele, t.id).faces) {
      for (let k = 1; k + 1 < f.length; k++) {
        const [a, b, c] = [f[0]!, f[k]!, f[k + 1]!];
        const d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(d) < 1e-12) continue;
        const l1 = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / d;
        const l2 = ((a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0])) / d;
        const l3 = 1 - l1 - l2;
        if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return l1 * a[2] + l2 * b[2] + l3 * c[2];
      }
    }
    return null;
  };
  const segment = (p: P, a: [number, number, number], b: [number, number, number]) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.aretes));
    p.etat.modele = ajouterSegment(p.etat.modele, v3(...a), v3(...b)).modele;
    return Object.keys(p.etat.modele.racine.aretes).find((k) => !avant.has(k))!;
  };
  const boite = (p: P, x: number, y: number, z: number, nom: string) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(x, y, z), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const f = Object.keys(p.etat.modele.racine.faces).find((k) => !avant.has(k))!;
    const r = grouper(p.etat.modele, [f], { nom });
    p.etat.modele = r.modele;
    return r.occurrence;
  };

  it("poser : chaque objet descend (ou monte) jusqu'au relief sous son point d'insertion ; hors du terrain, il reste en place", async () => {
    const p = await tracer();
    const dedans = boite(p, 4, 4, 20, "Kiosque");
    const dehors = boite(p, 40, 4, 20, "Abri");
    p.etat.selection = [dedans, dehors, occ(p, "Terrain naturel")[0]!.id];
    const n = p.etat.pas.length;
    await p.action("poser-selection", { onglet: "draper" });
    expect(avis(p)).toBe("1 objet posé sur le terrain ; 1 hors du terrain, laissé en place.");
    expect(p.etat.pas.slice(n)).toEqual(["Poser sur le terrain"]);
    const bas = (o: Id) => Math.min(...monde(p.etat.modele, o).faces.flat().map((q) => q[2]));
    expect(arrondi(bas(dedans))).toBe(arrondi(zTerrain(p, 5, 5)!));
    expect(bas(dehors)).toBe(20);
    // Déjà posé : rien à faire, dit tel quel.
    p.etat.selection = [dedans];
    await p.action("poser-selection", { onglet: "draper" });
    expect(p.derniereAlerte()).toBe("Les objets choisis sont déjà posés sur le terrain.");
  });

  it("profil de voirie : balayé le long de l'axe drapé (chaussée en toit, bordures, trottoirs), groupe à part, terrain intact", async () => {
    const p = await tracer();
    const t = occ(p, "Terrain naturel")[0]!;
    const geo = monde(p.etat.modele, t.id);
    p.etat.selection = [segment(p, [2, 5, 0], [10, 8, 0]), segment(p, [10, 8, 0], [18, 6, 0])];
    const e = (await p.action("profil-voirie", { onglet: "draper", valeurs: { chaussee: "6", trottoir: "1,5", bordure: "0,15", devers: "2,5" } })) as EtatD;
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toMatch(/^Profil de voirie balayé sur \d+,\d\d m le long de l'axe drapé ; pente en long jusqu'à \d+,\d %\. Le terrain n'est pas modifié\.$/);
    expect(p.etat.pas.at(-1)).toBe("Profil de voirie");
    const [g] = occ(p, "Voirie — chaussée 6 m");
    const pts = monde(p.etat.modele, g!.id).faces.flat();
    expect(pts.length).toBeGreaterThan(0);
    // Largeur totale en plan : 6 + 2 × 1,5 = 9 m (au départ, perpendiculaire au premier segment).
    const nrm = [-3 / Math.hypot(8, 3), 8 / Math.hypot(8, 3)];
    const depart = pts.filter((q) => Math.abs((q[0] - 2) * 8 / Math.hypot(8, 3) + (q[1] - 5) * 3 / Math.hypot(8, 3)) < 1e-6);
    const s = depart.map((q) => (q[0] - 2) * nrm[0]! + (q[1] - 5) * nrm[1]!);
    expect(arrondi(Math.max(...s) - Math.min(...s))).toBe(9);
    // Axe au terrain ; bord de chaussée 3 m × 2,5 % plus bas ; trottoir 0,15 m au-dessus du bord.
    const z0 = zTerrain(p, 2, 5)!;
    const zs = [...new Set(depart.map((q) => arrondi(q[2])))].sort((a, b) => a - b);
    expect(zs).toEqual([arrondi(z0 - 0.075), arrondi(z0), arrondi(z0 + 0.075)]);
    expect(monde(p.etat.modele, t.id)).toEqual(geo);
    expect(e.resultats.at(-1)?.libelle).toBe("Dernière voirie");
    // Deux pans teintés pour l'affichage : chaussée et trottoirs (bordures comprises), dans la voie.
    const m = p.etat.modele;
    const voie = m.definitions[g!.definition]!;
    expect(Object.values(voie.contenu.occurrences).map((o) => m.definitions[o.definition]!.nom).sort()).toEqual(["Chaussée", "Trottoirs et bordures"]);
    expect(Object.values(m.annotations?.balises ?? {}).map((b) => b.nom)).toContain("Voirie");
  });

  it("refus motivés, rien n'est modifié : sans sélection, cotes du profil, axe en plusieurs morceaux ou hors du terrain, groupe ouvert", async () => {
    const p = await tracer();
    const n = p.etat.pas.length;
    let e = (await p.action("profil-voirie", { onglet: "draper" })) as EtatD;
    expect(e.inactifs["profil-voirie"]).toBe("Choisissez d'abord la ligne de l'axe de la voie (une suite de lignes bout à bout).");
    await p.action("poser-selection", { onglet: "draper" });
    expect(p.derniereAlerte()).toMatch(/^Choisissez d'abord des groupes ou des composants/);
    p.etat.selection = [segment(p, [2, 5, 0], [8, 5, 0]), segment(p, [12, 5, 0], [18, 5, 0])];
    for (const [valeurs, motif] of [
      [{ chaussee: "", trottoir: "1", bordure: "0", devers: "2" }, /largeur de la chaussée/],
      [{ chaussee: "6", trottoir: "", bordure: "0", devers: "2" }, /largeur de chaque trottoir/],
      [{ chaussee: "6", trottoir: "0", bordure: "-1", devers: "2" }, /hauteur de bordure/],
      [{ chaussee: "6", trottoir: "0", bordure: "0", devers: "12" }, /dévers/],
      [{ chaussee: "6", trottoir: "0", bordure: "0", devers: "2" }, /une seule suite de lignes bout à bout/],
    ] as const) {
      await p.action("profil-voirie", { onglet: "draper", valeurs });
      expect(p.derniereAlerte()).toMatch(motif);
    }
    p.etat.selection = [segment(p, [15, 15, 0], [25, 15, 0])];
    await p.action("profil-voirie", { onglet: "draper" });
    expect(p.derniereAlerte()).toBe("L'axe de la voie sort du terrain : choisissez un axe entièrement au-dessus du terrain.");
    expect(p.etat.pas.length).toBe(n);
    const dans = planche(p.etat.modele, occ(p, "Terrain naturel")[0]!.id);
    e = (await dans.action("poser-selection", { onglet: "draper" })) as EtatD;
    expect(dans.derniereAlerte()).toBe("Fermez le groupe ouvert en édition : le drapé et la pose se font à la racine du dessin.");
    expect(e.inactifs["profil-voirie"]).toBe(dans.derniereAlerte());
  });
});

describe("extension « Site et terrain » — périmètre et arbres (famille F09, lot 3)", () => {
  const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;10;0;11", "3;20;0;12", "4;0;10;11", "5;10;10;13", "6;20;10;12", "7;0;20;10", "8;10;20;11", "9;20;20;12"].join("\n");
  const tracer = async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  const avis = (p: P) => p.etat.avis.at(-1)?.texte;
  const occ = (p: P, nom: string) => occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id) === nom);
  const boite = (p: P, x: number, y: number, nom: string) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(x, y, 20), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const f = Object.keys(p.etat.modele.racine.faces).find((k) => !avant.has(k))!;
    const r = grouper(p.etat.modele, [f], { nom });
    p.etat.modele = r.modele;
    return r.occurrence;
  };
  const perimetre = (p: P) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(5, 5, 0), v3(10, 0, 0), v3(0, 10, 0)).modele;
    return Object.keys(p.etat.modele.racine.faces).find((k) => !avant.has(k))!;
  };

  it("rogner avec un terrain fini : le terrain naturel verrouillé est coupé aussi, et reste verrouillé", async () => {
    const p = await tracer();
    await p.action("terrain-fini", { onglet: "terrain" });
    const [t0] = occ(p, "Terrain naturel");
    expect(contexte(p.etat.modele, undefined).occurrences[t0!.id]!.verrouille).toBe(true);
    p.etat.selection = [perimetre(p)];
    await p.action("rogner-perimetre", { onglet: "perimetre", valeurs: { horsPerimetre: "masquer" } });
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toMatch(/^Périmètre appliqué : 2 terrains coupés/);
    const [t] = occ(p, "Terrain naturel");
    expect(t!.id).not.toBe(t0!.id);
    expect(contexte(p.etat.modele, undefined).occurrences[t!.id]!.verrouille).toBe(true);
    expect(occ(p, "Terrain fini")).toHaveLength(1);
  });

  it("une face trouée est refusée comme contour : rien n'est modifié", async () => {
    const p = await tracer();
    const f = perimetre(p);
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(8, 8, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    expect(contexte(p.etat.modele, undefined).faces[f]!.trous.length).toBe(1);
    p.etat.selection = [f];
    const n = p.etat.pas.length;
    await p.action("rogner-perimetre", { onglet: "perimetre" });
    expect(p.derniereAlerte()).toBe("Choisissez d'abord le contour du périmètre : une face sans trou, ou des lignes formant une seule boucle fermée.");
    expect(p.etat.pas.length).toBe(n);
  });

  it("rogner (masquer) : terrain coupé au contour en un pas, part hors périmètre et objets dehors sur une balise masquée", async () => {
    const p = await tracer();
    boite(p, 8, 8, "Dedans");
    const dehors = boite(p, 40, 4, "Dehors");
    boite(p, 14, 14, "A cheval");
    p.etat.selection = [perimetre(p)];
    const n = p.etat.pas.length;
    await p.action("rogner-perimetre", { onglet: "perimetre", valeurs: { horsPerimetre: "masquer" } });
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toBe("Périmètre appliqué : 1 terrain coupé, 1 objet hors du périmètre masqué (balise « Hors périmètre ») ; 1 à cheval, gardé.");
    expect(p.etat.pas.slice(n)).toEqual(["Rogner selon un périmètre"]);
    const m = p.etat.modele;
    const [t] = occ(p, "Terrain naturel");
    const pts = monde(m, t!.id).faces.flat();
    expect(Math.min(...pts.map((q) => q[0]))).toBeCloseTo(5, 9);
    expect(Math.max(...pts.map((q) => q[1]))).toBeCloseTo(15, 9);
    // Surface en plan gardée : 10 × 10 m dedans, le reste (400 − 100) hors du périmètre.
    const surf = (o: Id) => monde(m, o).faces.reduce((s, f) => { let a = 0; for (let i = 0; i < f.length; i++) a += f[i]![0] * f[(i + 1) % f.length]![1] - f[(i + 1) % f.length]![0] * f[i]![1]; return s + Math.abs(a) / 2; }, 0);
    expect(arrondi(surf(t!.id))).toBe(100);
    const [h] = occ(p, "Terrain naturel — hors périmètre");
    expect(arrondi(surf(h!.id))).toBe(300);
    const hors = Object.values(m.annotations?.balises ?? {}).find((b) => b.nom === "Hors périmètre")!;
    expect(hors.visible).toBe(false);
    const place = contexte(m, undefined).occurrences;
    expect(place[h!.id]!.balise).toBe(hors.id);
    expect(place[dehors]!.balise).toBe(hors.id);
    // Le terrain refait reste reconnu (ses données sont gardées) : l'analyse le colore.
    await p.action("colorer-terrain", { onglet: "analyse", valeurs: { analyse: "altitude", tranche: "1" } });
    expect(p.derniereAlerte()).toBe("");
    const l: (string | number)[] = [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES", 0, "CIRCLE", 8, "ARBRES", 10, 10, 20, 10, 30, 0, 40, 2, 0, "ENDSEC", 0, "EOF"];
    p.fichierAOuvrir({ nom: "a.dxf", texte: l.join("\r\n") + "\r\n" });
    await p.action("charger-dxf", { onglet: "courbes" });
    await p.action("poser-arbres", { onglet: "perimetre", valeurs: { calqueArbres: "ARBRES" } });
    expect(avis(p)).toBe("Aucun arbre dimensionné ; 1 non dimensionné (texte à leur place).");
  });

  it("rogner (effacer) : objets dehors effacés, aucune part hors périmètre gardée ; sans contour, refus motivé", async () => {
    const p = await tracer();
    const dehors = boite(p, 40, 4, "Dehors");
    await p.action("rogner-perimetre", { onglet: "perimetre" });
    expect(p.derniereAlerte()).toBe("Choisissez d'abord le contour du périmètre : une face sans trou, ou des lignes formant une seule boucle fermée.");
    p.etat.selection = [perimetre(p)];
    await p.action("rogner-perimetre", { onglet: "perimetre", valeurs: { horsPerimetre: "effacer" } });
    expect(avis(p)).toBe("Périmètre appliqué : 1 terrain coupé, 1 objet hors du périmètre effacé.");
    expect(contexte(p.etat.modele, undefined).occurrences[dehors]).toBeUndefined();
    expect(occ(p, "Terrain naturel — hors périmètre")).toEqual([]);
  });

  it("arbres du relevé : taille lue dans les attributs (ou le cercle), posés à la cote du terrain ; non dimensionnés marqués d'un texte", async () => {
    const p = await tracer();
    const l: (string | number)[] = [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"];
    l.push(0, "INSERT", 8, "ARBRES", 66, 1, 2, "ARBRE", 10, 5, 20, 5, 30, 0);
    l.push(0, "ATTRIB", 8, "ARBRES", 2, "HOUPPIER", 1, "4", 0, "ATTRIB", 8, "ARBRES", 2, "Hauteur", 1, "8", 0, "ATTRIB", 8, "ARBRES", 2, "TRONC", 1, "0,3", 0, "SEQEND");
    l.push(0, "CIRCLE", 8, "ARBRES", 10, 15, 20, 15, 30, 0, 40, 2);
    l.push(0, "POINT", 8, "ARBRES", 10, 50, 20, 50, 30, 0);
    l.push(0, "LINE", 8, "LIMITE", 10, 0, 20, 0, 30, 0, 11, 20, 21, 0, 31, 0, 0, "ENDSEC", 0, "EOF");
    p.fichierAOuvrir({ nom: "arbres.dxf", texte: l.join("\r\n") + "\r\n" });
    await p.action("charger-dxf", { onglet: "courbes", valeurs: { recaler: "non" } });
    expect(p.etat.avis.at(-1)?.texte).toBe("DXF chargé : 1 polylignes, 3 points, cercles ou blocs.");
    const e = await p.action("etat", { onglet: "perimetre", valeurs: { calqueArbres: "ARBRES", recaler: "non" } });
    expect(e.lignes.map((k) => k.cellules)).toEqual([["1", "4,00 m", "8,00 m", "0,30 m"], ["2", "4,00 m", "non évalué", "non évalué"], ["3", "non évalué", "non évalué", "non évalué"]]);
    const n = p.etat.pas.length;
    await p.action("poser-arbres", { onglet: "perimetre", valeurs: { calqueArbres: "ARBRES", recaler: "non" } });
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toBe("1 arbre posé à la cote du terrain ; 1 non dimensionné (texte à leur place) ; 1 hors du terrain, non posé.");
    expect(p.etat.pas.slice(n)).toEqual(["Arbres existants"]);
    const m = p.etat.modele;
    const [a] = occurrences(m).filter((o) => nomDefinition(m, o.id) === "Arbres existants");
    const pts = monde(m, a!.id).faces.flat();
    // Sol au pied de l'arbre (5 ; 5) : 11,25 m sur ce terrain ; cime à 8 m au-dessus.
    const sol = Math.min(...pts.map((q) => q[2]));
    expect(arrondi(Math.max(...pts.map((q) => q[2])) - sol)).toBe(8);
    expect(Object.values(m.annotations?.textes ?? {}).map((t) => (t as { texte: string }).texte)).toEqual(["Arbre non dimensionné"]);
  });
});

describe("extension « Site et terrain » — ratios d'urbanisme (famille F09, lot 4)", () => {
  const SOURCE = "Essai, pas un texte réglementaire";
  /** Parcelle 20 × 15 m, pleine terre 10 × 9 m peinte à part, bâtiment 10 × 10 × 6 m balisé « Projet » (posé à part pour ne pas découper la parcelle), deux niveaux. */
  function projet() {
    const base = rectangles([[0, 0, 20, 15], [40, 0, 10, 9]]);
    const r = modifierAnnotations(base.modele, (a, id) => { const m = id("m"); a.materiaux[m] = { id: m, nom: "Pleine terre", couleur: "#cde5c8" }; return m; });
    let m = peindreFaces(r.modele, [base.faces[1]!], r.extra).modele;
    const f = creerFonctionsPlanche(m);
    const g = f.api.grouper(f.api.boite([60, 0, 0], 10, 10, 6) as Id[], "Bâtiment") as Id;
    m = f.modele();
    const an = m.annotations ?? ANNOTATIONS_VIDES;
    m = { ...m, annotations: { ...an, balises: { ...an.balises, bp: { id: "bp", nom: "Projet", couleur: "#888888", visible: true } } } };
    m = baliserOccurrences(m, [g], "bp").modele;
    for (const [nom, altitude] of [["RDC", 0], ["R+1", 3]] as const) {
      const n = ajouterNiveau(m, { nom, altitude, hauteur: 3 });
      if (!n.ok) throw new Error(n.erreur);
      m = n.modele;
    }
    return { modele: m, parcelle: base.faces[0]!, pleine: r.extra };
  }
  const TABLE = {
    format: "fadi-regles-urbanisme/1", commune: "Essai", zone: "UA", version: "2", date: "2026-11-30",
    regles: { emprise: { valeur: 30, source: SOURCE, relu: true }, densite: { valeur: 1, source: SOURCE, relu: true }, pleineTerre: { valeur: 20, source: SOURCE }, hauteurCoupe: { valeur: 1, source: SOURCE, relu: true } },
  };

  it("sans unité foncière, sans table : rien n'est évalué, c'est dit ; la commande Maj+T, I ouvre l'onglet", async () => {
    const p = planche(projet().modele);
    const r = await p.h.appeler("demande", "commande.ratios-urbanisme", { langue: "fr" });
    expect(r.genre).toBe("fini");
    const e = p.etat.envois.at(-1) as Etat;
    expect(e.onglet).toBe("ratios");
    expect(e.vide).toBe("Déclarez d'abord l'unité foncière (onglet « Unité foncière »).");
    expect(e.resultats.map((x) => x.valeur)).toEqual(["non évaluée", "non évaluée (choisissez la balise des volumes du projet)", "non évaluée (choisissez la balise des volumes du projet)", "non évaluée (revêtement de pleine terre non désigné (onglet « Pleine terre et biotope »))", "aucune chargée"]);
  });

  it("table sourcée : chaque ratio comparé à sa règle, badge conforme / hors règle, export CSV avec les sources", async () => {
    const pr = projet();
    const p = planche(pr.modele);
    p.repondre([{ reference: "123", contenance: "300" }, { c0: "1", pleine: pr.pleine, article: "", seuil: "" }]);
    p.etat.selection = [pr.parcelle];
    await p.action("declarer-parcelle", { onglet: "unite" });
    await p.action("saisir-coefficients", { onglet: "biotope" });
    let e = await p.action("etat", { onglet: "ratios", valeurs: { baliseProjet: "bp" } });
    expect(e.colonnes).toEqual(["Ratio", "Projet", "Règle", "État"]);
    // Sans table : la surface coupée attend la hauteur de coupe ; aucun badge.
    expect(e.lignes.map((l) => l.cellules)).toEqual([["Emprise au sol / terrain", "33,3 %", "–", "Non évalué"], ["Surface coupée des niveaux / terrain", "non évalué", "–", "Non évalué"], ["Pleine terre / terrain", "30,0 %", "–", "Non évalué"]]);
    p.fichierAOuvrir({ nom: "regles.json", texte: JSON.stringify(TABLE) });
    e = await p.action("charger-regles-urbanisme", { onglet: "ratios" });
    expect(p.derniereAlerte()).toBe("");
    expect(e.lignes.map((l) => [...l.cellules, l.ton])).toEqual([
      ["Emprise au sol / terrain", "33,3 %", "≤ 30,0 %", "Hors règle", "alerte"],
      ["Surface coupée des niveaux / terrain", "0,67", "≤ 1,00", "Conforme", "ok"],
      ["Pleine terre / terrain", "30,0 %", "≥ 20,0 % · non relue", "Conforme", "ok"],
    ]);
    expect(e.resultats.map((x) => x.valeur)).toEqual(["300,0 m²", "100,0 m²", "200,0 m²", "90,0 m²", "Essai · UA · v2 · 2026-11-30"]);
    await p.action("exporter-ratios", { onglet: "ratios" });
    const csv = p.etat.fichiers.at(-1)!;
    expect(csv.nom).toBe("ratios-urbanisme.csv");
    expect(csv.texte.split("\n").slice(0, 4)).toEqual([
      "Ratio;Projet;Règle;Source;Relue;État",
      `Emprise au sol / terrain;33,3 %;≤ 30,0 %;${SOURCE};oui;Hors règle`,
      `Surface coupée des niveaux / terrain;0,67;≤ 1,00;${SOURCE};oui;Conforme`,
      `Pleine terre / terrain;30,0 %;≥ 20,0 %;${SOURCE};non;Conforme`,
    ]);
    expect(csv.texte).toContain("Terrain (unité foncière mesurée) (m²);300,00");
  });

  it("table refusée : format, règle sans source, pourcentage au-delà de 100 ; le modèle ne contient aucune valeur", async () => {
    const p = planche(projet().modele);
    const essais: [unknown, string][] = [
      [{ ...TABLE, format: "autre" }, "le format attendu est « fadi-regles-urbanisme/1 »."],
      [{ ...TABLE, regles: { emprise: { valeur: 30, source: "" } } }, "la règle « emprise » doit avoir une valeur (nombre positif, au plus 100 pour un pourcentage) et une source."],
      [{ ...TABLE, regles: { pleineTerre: { valeur: 120, source: SOURCE } } }, "la règle « pleineTerre » doit avoir une valeur (nombre positif, au plus 100 pour un pourcentage) et une source."],
      [{ ...TABLE, date: "30.11.2026" }, "commune, version et date (AAAA-MM-JJ) sont obligatoires."],
    ];
    for (const [t, motif] of essais) {
      p.fichierAOuvrir({ nom: "r.json", texte: JSON.stringify(t) });
      await p.action("charger-regles-urbanisme", { onglet: "ratios" });
      expect(p.derniereAlerte()).toBe(`Table de règles refusée : ${motif}`);
    }
    await p.action("modele-regles-urbanisme", { onglet: "ratios" });
    const modele = JSON.parse(p.etat.fichiers.at(-1)!.texte);
    expect(modele.format).toBe("fadi-regles-urbanisme/1");
    expect(Object.values(modele.regles).every((r) => (r as { valeur: unknown }).valeur === null)).toBe(true);
    // Le modèle vide rechargé tel quel : aucune règle n'a de valeur.
    p.fichierAOuvrir({ nom: "m.json", texte: JSON.stringify({ ...modele, commune: "Essai" }) });
    await p.action("charger-regles-urbanisme", { onglet: "ratios" });
    expect(p.derniereAlerte()).toBe("Table de règles refusée : aucune règle n'a de valeur.");
  });
});

describe("extension « Site et terrain » — retouches du terrain (famille F09, lot 5)", () => {
  // Terrain de 20 m × 20 m, bosselé au centre (13 m).
  const releve = ["# points", "n;x;y;z", "1;0;0;10", "2;10;0;11", "3;20;0;12", "4;0;10;11", "5;10;10;13", "6;20;10;12", "7;0;20;10", "8;10;20;11", "9;20;20;12"].join("\n");
  const tracer = async (fini = true) => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    if (fini) await p.action("terrain-fini", { onglet: "terrain" });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  type EtatR = Etat & { inactifs: Record<string, string | null> };
  type Apercu = { apercu: { textes: { texte: string }[]; segments: unknown[]; points: unknown[] }; etat: string };
  const avis = (p: P) => p.etat.avis.at(-1)?.texte;
  const occ = (p: P, nom: string) => occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id) === nom);
  const sommets = (p: P, nom: string) => {
    const vus = new Map<string, number[]>();
    for (const f of monde(p.etat.modele, occ(p, nom)[0]!.id).faces) for (const q of f) vus.set(`${arrondi(q[0])},${arrondi(q[1])}`, q.map(arrondi));
    return vus;
  };
  const outil = async (p: P, ev: string, point?: number[]) => {
    const r = await p.h.appeler("demande", `outil.retoucher-terrain.${ev}`, { langue: "fr", ...(point ? { point } : {}) });
    expect(r.genre).toBe("fini");
    return (r as { resultat: Apercu }).resultat;
  };
  const segment = (p: P, a: [number, number, number], b: [number, number, number]) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.aretes));
    p.etat.modele = ajouterSegment(p.etat.modele, v3(...a), v3(...b)).modele;
    return Object.keys(p.etat.modele.racine.aretes).find((k) => !avant.has(k))!;
  };
  /** Cote d'une surface triangulée à la verticale de (x, y). */
  const zSous = (p: P, nom: string, x: number, y: number) => {
    for (const [a, b, c] of monde(p.etat.modele, occ(p, nom)[0]!.id).faces as [number, number, number][][]) {
      const d = (b![0] - a![0]) * (c![1] - a![1]) - (b![1] - a![1]) * (c![0] - a![0]);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((c![0] - b![0]) * (y - b![1]) - (c![1] - b![1]) * (x - b![0])) / d;
      const l2 = ((a![0] - c![0]) * (y - c![1]) - (a![1] - c![1]) * (x - c![0])) / d;
      if (l1 >= -1e-9 && l2 >= -1e-9 && 1 - l1 - l2 >= -1e-9) return l1 * a![2] + l2 * b![2] + (1 - l1 - l2) * c![2];
    }
    return null;
  };

  it("sans terrain fini : refus motivés, boutons grisés ; le terrain naturel n'est jamais retouché", async () => {
    const vide = planche(modeleVide());
    let e = (await vide.action("imposer-rupture", { onglet: "retouches" })) as EtatR;
    expect(vide.derniereAlerte()).toBe("Aucun terrain : tracez d'abord le terrain depuis les points.");
    const p = await tracer(false);
    const n = p.etat.pas.length;
    e = (await p.action("imposer-rupture", { onglet: "retouches" })) as EtatR;
    const motif = "Créez d'abord le terrain fini (Maj+T, Maj+F) : le terrain naturel n'est jamais retouché.";
    expect(p.derniereAlerte()).toBe(motif);
    expect(e.inactifs["imposer-rupture"]).toBe(motif);
    expect(e.vide).toBe(motif);
    expect((await outil(p, "activation")).etat).toBe("Aucun terrain fini à retoucher.");
    expect(p.etat.pas.length).toBe(n);
  });

  const gestePinceau = async (p: P, ev: string, point?: readonly number[], appuye = false) => {
    const r = await p.h.appeler("demande", `outil.pinceau-terrain.${ev}`, { langue: "fr", ...(point ? { point } : {}), appuye });
    expect(r.genre, JSON.stringify(r)).toBe("fini");
    return (r as { resultat: Apercu & { apercu: { contours: unknown[] } } }).resultat;
  };
  const regler = (p: P, rayon = "3", delta = "+0,30") => p.action("etat", { onglet: "retouches", valeurs: { pinceauRayon: rayon, pinceauDelta: delta } });

  it("pinceau : survol libre, puis un aperçu unique, même trajet avec ou sans points intermédiaires", async () => {
    const traces = [];
    for (const etapes of [[], [[9, 10, 0], [10, 10, 0], [11, 10, 0]]]) {
      const p = await tracer();
      const fini = occ(p, "Terrain fini")[0]!.id;
      const naturel = monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id);
      await regler(p);
      await gestePinceau(p, "activation");
      const avant = p.etat.modele, n = p.etat.pas.length, survol = await gestePinceau(p, "deplacement", [10, 10, 0]);
      expect(survol.apercu.contours).toHaveLength(1);
      expect(survol.apercu.points).toHaveLength(1);
      await gestePinceau(p, "appui", [8, 10, 0]);
      for (const point of etapes) await gestePinceau(p, "deplacement", point, true);
      await gestePinceau(p, "relachement", [12, 10, 0]);
      expect(p.etat.modele).toBe(avant);
      const e = (await p.action("pinceau-appliquer")) as EtatR;
      expect(e.inactifs["pinceau-appliquer"]).toBeTruthy();
      expect(p.etat.pas.slice(n)).toEqual(["Retoucher le terrain au pinceau"]);
      expect(occ(p, "Terrain fini")[0]!.id).toBe(fini);
      expect(sommets(p, "Terrain fini").get("10,10")).toEqual([10, 10, 13.3]);
      expect(monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id)).toEqual(naturel);
      traces.push(monde(p.etat.modele, fini));
    }
    expect(traces[0]).toEqual(traces[1]);
  });

  it("pinceau : clic, témoins à influence pondérée ; Échap, réglage vide et trajectoire hors emprise n'écrivent rien", async () => {
    const p = await tracer();
    const avant = p.etat.modele;
    await regler(p, "", "-0,5");
    expect((await gestePinceau(p, "activation")).etat).toMatch(/rayon positif/);
    await gestePinceau(p, "appui", [10, 10, 0]);
    await gestePinceau(p, "relachement", [10, 10, 0]);
    expect(p.etat.modele).toBe(avant);
    await regler(p, "5", "-0,5");
    await gestePinceau(p, "appui", [12.5, 10, 0]);
    await gestePinceau(p, "relachement", [12.5, 10, 0]);
    await gestePinceau(p, "annulation");
    await p.action("pinceau-appliquer");
    expect(p.etat.modele).toBe(avant);
    await gestePinceau(p, "appui", [10, 10, 0]);
    await gestePinceau(p, "deplacement", [40, 10, 0], true);
    await gestePinceau(p, "relachement", [11, 10, 0]);
    expect(p.derniereAlerte()).toMatch(/sans traverser/);
    await p.action("pinceau-appliquer");
    expect(p.etat.modele).toBe(avant);
    await gestePinceau(p, "appui", [12.5, 10, 0]);
    await gestePinceau(p, "relachement", [12.5, 10, 0]);
    await p.action("pinceau-appliquer");
    expect(sommets(p, "Terrain fini").get("10,10")).toEqual([10, 10, 12.71875]);
    expect(sommets(p, "Terrain fini").get("20,10")).toEqual([20, 10, 12]);
  });

  it("pinceau : la variation affichée est celle appliquée, jamais arrondie à zéro (revue F2 #866)", async () => {
    const p = await tracer();
    await regler(p, "3", "+0,004");
    await gestePinceau(p, "activation");
    await gestePinceau(p, "appui", [10, 10, 0]);
    await gestePinceau(p, "relachement", [10, 10, 0]);
    const e = (await p.action("etat", { onglet: "retouches", valeurs: { pinceauRayon: "3", pinceauDelta: "+0,004" } })) as EtatR;
    expect(e.resultats.map((r) => r.valeur).join(" | ")).toMatch(/\+0,004 m/);
    const avant = p.etat.modele;
    await regler(p, "3", "+0,0000001");
    await gestePinceau(p, "appui", [10, 10, 0]);
    await gestePinceau(p, "relachement", [10, 10, 0]);
    await p.action("pinceau-appliquer");
    expect(p.etat.modele).toBe(avant);
  });

  it("pinceau : même avec des extrémités valides, le geste ne traverse pas un trou entre deux événements", async () => {
    const p = await tracer(false);
    const s = occ(p, "Terrain naturel")[0]!.id;
    const a = [v3(0, 0, 10), v3(20, 0, 10), v3(20, 20, 10), v3(0, 20, 10)];
    const b = [v3(9.9, 9, 10), v3(9.9, 11, 10), v3(10.1, 11, 10), v3(10.1, 9, 10)];
    const fini = creerGroupeDepuisFaces(p.etat.modele, [[a, b]], { nom: "Terrain avec trou" });
    p.etat.modele = definirDonneesOccurrence(fini.modele, fini.occurrence, { site: { "terrain-fini": { source: s } } }).modele;
    await regler(p, "4", "+1");
    await gestePinceau(p, "activation");
    const avant = p.etat.modele;
    await gestePinceau(p, "appui", [8, 10, 0]);
    await gestePinceau(p, "relachement", [12, 10, 0]);
    expect(p.derniereAlerte()).toMatch(/sans traverser/);
    await p.action("pinceau-appliquer");
    expect(p.etat.modele).toBe(avant);
  });

  it("cote d'un sommet au pointage : aperçu de la cote, saisie, groupe refait en un pas ; terrain naturel intact", async () => {
    const p = await tracer();
    const naturel = monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id);
    const balise = contexte(p.etat.modele, undefined).occurrences[occ(p, "Terrain fini")[0]!.id]!.balise;
    expect((await outil(p, "activation")).etat).toBe("Cliquez un sommet du terrain fini pour saisir sa cote.");
    expect((await outil(p, "deplacement", [9.2, 9.5, 0])).apercu.textes.map((t) => t.texte)).toEqual(["sommet · z 13,00 m"]);
    expect((await outil(p, "deplacement", [40, 0, 0])).etat).toBe("Survolez le terrain fini.");
    const n = p.etat.pas.length;
    p.repondre([{ cote: "14,5" }]);
    await outil(p, "clic", [9.2, 9.5, 0]);
    expect(p.titres.at(-1)).toBe("Cote du sommet");
    expect(avis(p)).toBe("Sommet porté de 13,00 m à 14,50 m.");
    expect(p.etat.pas.slice(n)).toEqual(["Cote d'un sommet du terrain"]);
    expect(sommets(p, "Terrain fini").get("10,10")).toEqual([10, 10, 14.5]);
    expect(occ(p, "Terrain fini")).toHaveLength(1);
    expect(contexte(p.etat.modele, undefined).occurrences[occ(p, "Terrain fini")[0]!.id]!.balise).toBe(balise);
    expect(monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id)).toEqual(naturel);
    // Saisie invalide ou abandonnée : rien ne change.
    p.repondre([{ cote: "haut" }]);
    await outil(p, "clic", [9.2, 9.5, 0]);
    expect(p.derniereAlerte()).toBe("Saisissez la cote du sommet : un nombre de mètres.");
    p.repondre([null]);
    await outil(p, "clic", [9.2, 9.5, 0]);
    expect(p.etat.pas.length).toBe(n + 1);
  });

  it("retourner une arête : arête intérieure retournée en un pas ; arête du bord refusée", async () => {
    const p = await tracer();
    await p.action("etat", { onglet: "retouches", valeurs: { retouche: "arete" } });
    expect((await outil(p, "activation")).etat).toBe("Cliquez une arête du terrain fini pour la retourner.");
    const bord = await outil(p, "deplacement", [5, 0.2, 0]);
    expect(bord.apercu.textes.map((t) => t.texte)).toEqual(["Arête du bord du terrain : elle ne se retourne pas."]);
    const n = p.etat.pas.length;
    await outil(p, "clic", [5, 0.2, 0]);
    expect(p.derniereAlerte()).toBe("Arête du bord du terrain : elle ne se retourne pas.");
    expect(p.etat.pas.length).toBe(n);
    // La diagonale du carré au sud-ouest, visée en son milieu.
    const cle = (f: [number, number, number][]) => f.map((q) => q.map(arrondi).join(",")).sort().join("|");
    const avant = monde(p.etat.modele, occ(p, "Terrain fini")[0]!.id).faces.map(cle).sort();
    expect((await outil(p, "deplacement", [5, 5, 0])).apercu.textes.map((t) => t.texte)).toEqual(["retourner cette arête"]);
    await outil(p, "clic", [5, 5, 0]);
    expect(avis(p)).toBe("Arête retournée.");
    expect(p.etat.pas.slice(n)).toEqual(["Retourner une arête du terrain"]);
    const apres = monde(p.etat.modele, occ(p, "Terrain fini")[0]!.id).faces.map(cle).sort();
    // Les deux triangles retournés deviennent coplanaires ici : la Planche les réunit en une face.
    expect(apres).not.toEqual(avant);
  });

  it("rupture imposée à la cote des lignes, en un pas ; refusée si elle sort du terrain", async () => {
    const p = await tracer();
    p.etat.selection = [segment(p, [2, 5, 12], [18, 5, 12])];
    let e = (await p.action("imposer-rupture", { onglet: "retouches", })) as EtatR;
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toBe("Segment de rupture imposé, à la cote des lignes.");
    expect(p.etat.pas.at(-1)).toBe("Imposer une rupture");
    const s = sommets(p, "Terrain fini");
    expect(s.get("2,5")).toEqual([2, 5, 12]);
    // Vers x = 20, le terrain est à 12 m lui aussi : les faces coplanaires sont réunies, le sommet (18, 5) s'efface.
    // La rupture est une suite d'arêtes du terrain : la cote suit la droite entre ses extrémités.
    for (const x of [2, 4, 8, 12, 16, 18]) expect(zSous(p, "Terrain fini", x, 5)).toBeCloseTo(12, 6);
    expect(e.resultats[0]).toEqual({ libelle: "Terrain retouché", valeur: "Terrain fini" });
    const q = await tracer();
    // Hors du terrain : refus, rien ne change.
    const n = q.etat.pas.length;
    q.etat.selection = [segment(q, [5, 5, 0], [30, 5, 0])];
    e = (await q.action("imposer-rupture", { onglet: "retouches" })) as EtatR;
    expect(q.derniereAlerte()).toBe("Une extrémité des lignes choisies est hors du terrain fini : une rupture reste sur le terrain.");
    expect(q.etat.pas.length).toBe(n);
    q.etat.selection = [];
    e = (await q.action("etat", { onglet: "retouches" })) as EtatR;
    expect(e.inactifs["imposer-rupture"]).toBe("Choisissez d'abord les lignes de la rupture dans le dessin.");
  });
});

describe("extension « Site et terrain » — terrassement (famille F09, lot 6)", () => {
  const bosse = ["# points", "n;x;y;z", "1;0;0;10", "2;10;0;11", "3;20;0;12", "4;0;10;11", "5;10;10;13", "6;20;10;12", "7;0;20;10", "8;10;20;11", "9;20;20;12"].join("\n");
  const plat = ["# points", "n;x;y;z", "1;0;0;10", "2;40;0;10", "3;40;40;10", "4;0;40;10"].join("\n");
  const tracer = async (releve: string) => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: releve });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("terrain-fini", { onglet: "terrain" });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  type EtatT = Etat & { inactifs: Record<string, string | null> };
  const avis = (p: P) => p.etat.avis.at(-1)?.texte;
  const occ = (p: P, nom: string) => occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id) === nom);
  const emprise = (p: P, x: number, y: number, a: number, b: number) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(x, y, 0), v3(a, 0, 0), v3(0, b, 0)).modele;
    p.etat.selection = [Object.keys(p.etat.modele.racine.faces).find((k) => !avant.has(k))!];
  };
  // Les faces coplanaires sont fusionnées par la Planche : un polygone plan (non convexe au besoin) ; sa cote se lit
  // sur son plan, au point s'il est dedans (en plan).
  const zSous = (p: P, nom: string, x: number, y: number) => {
    for (const f of monde(p.etat.modele, occ(p, nom)[0]!.id).faces as [number, number, number][][]) {
      let dedans = false;
      for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
        const [xi, yi] = f[i]!, [xj, yj] = f[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
      }
      const sur = f.some((q, i) => {
        const r = f[(i + 1) % f.length]!;
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]);
        return l > 0 && Math.abs((r[0] - q[0]) * (y - q[1]) - (r[1] - q[1]) * (x - q[0])) / l < 1e-9 && (x - q[0]) * (x - r[0]) + (y - q[1]) * (y - r[1]) <= 1e-12;
      });
      if (!dedans && !sur) continue;
      const n: [number, number, number] = [0, 0, 0];
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length]!;
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
      });
      if (Math.abs(n[2]!) < 1e-12) continue;
      const c = f.reduce((s, q) => [s[0]! + q[0] / f.length, s[1]! + q[1] / f.length, s[2]! + q[2] / f.length], [0, 0, 0]);
      return c[2]! - (n[0]! * (x - c[0]!) + n[1]! * (y - c[1]!)) / n[2]!;
    }
    return null;
  };
  const volumes = (e: EtatT) => Object.fromEntries(e.lignes.map((l) => [l.cellules[0], Number(l.cellules[1]!.replace(/\s|\u202f|\u00a0/g, "").replace(",", "."))]));

  it("refus motivés : sans emprise, talus ou cote ; emprise hors du terrain ; rien n'est modifié", async () => {
    const p = await tracer(bosse);
    const n = p.etat.pas.length;
    let e = (await p.action("poser-plateforme", { onglet: "terrassement" })) as EtatT;
    expect(p.derniereAlerte()).toBe("Choisissez d'abord l'emprise de la plateforme : une face sans trou, ou des lignes en boucle.");
    emprise(p, 6, 6, 8, 8);
    e = (await p.action("poser-plateforme", { onglet: "terrassement", valeurs: { cotePlateforme: "12", talusDeblai: "", talusRemblai: "2" } })) as EtatT;
    expect(p.derniereAlerte()).toBe("Saisissez la base des talus en déblai et en remblai pour 1 m de haut : des nombres plus grands que zéro.");
    e = (await p.action("poser-plateforme", { onglet: "terrassement", valeurs: { cotePlateforme: "", talusDeblai: "1,5", talusRemblai: "2" } })) as EtatT;
    expect(p.derniereAlerte()).toBe("Saisissez la cote de la plateforme, ou faites proposer la cote d'équilibre.");
    expect(e.inactifs["poser-plateforme"]).toBe("Saisissez la cote de la plateforme, ou faites proposer la cote d'équilibre.");
    expect(e.inactifs["cote-equilibre"]).toBeNull();
    emprise(p, 15, 15, 10, 10);
    await p.action("poser-plateforme", { onglet: "terrassement", valeurs: { cotePlateforme: "12" } });
    expect(p.derniereAlerte()).toBe("L'emprise sort du terrain fini : une plateforme se pose sur le terrain.");
    expect(p.etat.pas.length).toBe(n);
  });

  it("plateforme : emprise à la cote, talus raccordés au terrain ; terrain naturel intact ; un pas ; volumes affichés", async () => {
    const p = await tracer(bosse);
    const naturel = monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id);
    emprise(p, 6, 6, 8, 8);
    const n = p.etat.pas.length;
    const avantPlateforme = p.etat.modele;
    const e = (await p.action("poser-plateforme", { onglet: "terrassement", valeurs: { cotePlateforme: "12", talusDeblai: "1,5", talusRemblai: "2" } })) as EtatT;
    expect(p.derniereAlerte()).toBe("");
    expect(p.etat.avis.map((a) => a.texte)).toContain("Plateforme posée à 12,00 m (64,0 m²), talus raccordés au terrain fini.");
    expect(p.etat.pas.slice(n)).toEqual(["Poser une plateforme"]);
    for (const [x, y] of [[6, 6], [10, 10], [14, 7], [8, 13.5]] as [number, number][]) expect(zSous(p, "Terrain fini", x, y)).toBeCloseTo(12, 6);
    // Chaque sommet du terrain fini hors de l'emprise suit le talus ou reste sur le terrain naturel.
    const fini = monde(p.etat.modele, occ(p, "Terrain fini")[0]!.id);
    const dist = (x: number, y: number) => Math.hypot(Math.max(6 - x, 0, x - 14), Math.max(6 - y, 0, y - 14));
    for (const q of fini.faces.flat()) {
      const d = dist(q[0], q[1]);
      if (d < 1e-6) continue;
      const z = zSous(p, "Terrain naturel", q[0], q[1])!;
      const attendu = z < 12 ? Math.max(z, 12 - d / 2) : Math.min(z, 12 + d / 1.5);
      expect(q[2]).toBeCloseTo(attendu, 6);
    }
    expect(zSous(p, "Terrain fini", 0.5, 19.5)).toBeCloseTo(zSous(p, "Terrain naturel", 0.5, 19.5)!, 6);
    expect(monde(p.etat.modele, occ(p, "Terrain naturel")[0]!.id)).toEqual(naturel);
    expect(e.resultats).toEqual([{ libelle: "Dernière plateforme", valeur: "12,00 m · 64,0 m²" }, { libelle: "Talus déblai / remblai", valeur: "1,50 / 2,00" }]);
    const v = volumes(e);
    expect(v["Déblai"]).toBeGreaterThan(0);
    expect(v["Remblai"]).toBeGreaterThan(0);
    // Le terrain fini change (ici, le dessin d'avant la plateforme revient, comme après une annulation) : les résultats
    // d'avant ne sont plus affichés.
    p.etat.modele = avantPlateforme;
    const apres = (await p.action("etat", { onglet: "terrassement" })) as EtatT;
    expect(apres.lignes).toEqual([]);
    expect(apres.resultats).toEqual([]);
    expect(apres.vide).toBe("Volumes non calculés : lancez le calcul.");
  });

  it("terrassement : déplacement du terrain fini à ID identique et annulation invalident les volumes", async () => {
    const p = await tracer(plat);
    const id = occ(p, "Terrain fini")[0]!.id;
    const avant = p.etat.modele;
    const mouvement = deplacer(avant, [id], v3(0, 0, 1));
    expect(mouvement.modele.racine.occurrences[id]).toBeDefined();
    const calculer = async () => volumes((await p.action("calculer-volumes", { onglet: "terrassement" })) as EtatT);
    expect((await calculer())["Remblai"]).toBe(0);
    for (const [modele, origine, attendu] of [[mouvement.modele, "utilisateur", 1600], [avant, "annulation", 0]] as const) {
      const changement = resumerChangement(p.etat.modele, modele, origine);
      expect(changement?.modifies).toContain(id);
      p.etat.modele = modele;
      const issue = await p.h.appeler("evenement", "modele.change", changement);
      expect(issue.genre).toBe("fini");
      const e = (await p.action("etat", { onglet: "terrassement" })) as EtatT;
      expect(e.lignes).toEqual([]);
      expect(e.vide).toBe("Volumes non calculés : lancez le calcul.");
      expect((await calculer())["Remblai"]).toBeCloseTo(attendu, 1);
    }
  });

  it("volumes exacts : plateforme d'1 m sur un terrain plat, talus de 2 pour 1 (tronc de pyramide aux angles arrondis)", async () => {
    const p = await tracer(plat);
    emprise(p, 15, 15, 10, 10);
    const e = (await p.action("poser-plateforme", { onglet: "terrassement", valeurs: { cotePlateforme: "11", talusDeblai: "2", talusRemblai: "2" } })) as EtatT;
    // 100 m³ sous la plateforme, 4 × 10 m³ de talus droits, un cône de rayon 2 m et de hauteur 1 m aux angles.
    const exact = 100 + 40 + (Math.PI * 4) / 3;
    const v = volumes(e);
    expect(v["Déblai"]).toBe(0);
    expect(Math.abs(v["Remblai"]! - exact)).toBeLessThan(0.1);
    expect(e.lignes.at(-1)!.cellules[0]).toBe("Solde (remblai − déblai)");
  }, 30000);

  it("cote d'équilibre : proposée au centimètre et placée dans le champ ; posée, déblais et remblais s'égalisent", async () => {
    const p = await tracer(bosse);
    emprise(p, 6, 6, 8, 8);
    let e = (await p.action("cote-equilibre", { onglet: "terrassement", valeurs: { cotePlateforme: "", talusDeblai: "1,5", talusRemblai: "2" } })) as EtatT;
    expect(p.derniereAlerte()).toBe("");
    expect(avis(p)).toMatch(/^Cote d'équilibre proposée : 1[0-3],\d\d m\. Elle est placée dans le champ ; posez la plateforme pour l'appliquer\.$/);
    const cote = e.formulaire.find((c) => c.id === "cotePlateforme")!.valeur;
    expect(avis(p)).toContain(cote);
    e = (await p.action("poser-plateforme", { onglet: "terrassement" })) as EtatT;
    const v = volumes(e);
    // Au centimètre près : 64 m² d'emprise × 1 cm, talus compris, reste sous 1 m³.
    expect(Math.abs(v["Remblai"]! - v["Déblai"]!)).toBeLessThan(1);
   }, 30000);
});

describe("extension « Site et terrain » — disperser des composants (famille F09, lot 7)", () => {
  // Terrain plat de 40 m × 40 m à la cote 10 ; composant « Arbre » (carré de 1 m, origine du dessin) posé hors du terrain.
  const plat = ["# points", "n;x;y;z", "1;0;0;10", "2;40;0;10", "3;40;40;10", "4;0;40;10"].join("\n");
  const tracer = async (paquet: PaquetExtension = PAQUET) => {
    const p = planche(modeleVide(), undefined, paquet);
    p.fichierAOuvrir({ nom: "releve.csv", texte: plat });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  type EtatX = Etat & { inactifs: Record<string, string | null> };
  const avis = (p: P) => p.etat.avis.at(-1)?.texte;
  const nouvelleFace = (p: P, x: number, y: number, a: number, b: number, z = 0) => {
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(x, y, z), v3(a, 0, 0), v3(0, b, 0)).modele;
    return Object.keys(p.etat.modele.racine.faces).find((k) => !avant.has(k))!;
  };
  const composant = (p: P, nom: string, x: number) => {
    const f = nouvelleFace(p, x, 100, 1, 1);
    const r = grouper(p.etat.modele, [f], { genre: "composant", nom });
    p.etat.modele = r.modele;
    return r.occurrence;
  };
  /** Places (translation de la transformation au monde) des occurrences d'une définition, à tous les niveaux. */
  const instances = (p: P, def: Id) => {
    const l: { x: number; y: number; z: number }[] = [];
    const parcourir = (occs: Record<Id, { definition: Id; transformation: readonly number[] }>, M: readonly number[]) => {
      for (const o of Object.values(occs)) {
        const T = composer4(M, o.transformation);
        if (o.definition === def) {
          // Centre du bas de la boîte de la définition, porté au monde.
          const ps = Object.values(p.etat.modele.definitions[def]!.contenu.sommets).map((k) => k.position);
          const c = v3((Math.min(...ps.map((q) => q.x)) + Math.max(...ps.map((q) => q.x))) / 2, (Math.min(...ps.map((q) => q.y)) + Math.max(...ps.map((q) => q.y))) / 2, Math.min(...ps.map((q) => q.z)));
          const w = appliquer(T, c);
          l.push({ x: arrondi(w.x), y: arrondi(w.y), z: arrondi(w.z) });
        }
        else parcourir(p.etat.modele.definitions[o.definition]!.contenu.occurrences, T);
      }
    };
    parcourir(contexte(p.etat.modele, undefined).occurrences, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    return l;
  };
  const reglages = { densite: "10", distanceMin: "0", rotationMax: "360", echelleMin: "0,8", echelleMax: "1,2", proportions: "", graine: "1" };
  const preparer = async () => {
    const p = await tracer();
    const arbre = composant(p, "Arbre", 100);
    p.etat.selection = [arbre];
    await p.action("prendre-composants", { onglet: "disperser" });
    p.etat.selection = [nouvelleFace(p, 5, 5, 20, 20)];
    await p.action("prendre-zone", { onglet: "disperser" });
    const def = contexte(p.etat.modele, undefined).occurrences[arbre]!.definition;
    return { p, arbre, def };
  };

  it("F18.2 : la boucle commune et le repli historique donnent toutes les poses F09 bit à bit et dans l’ordre", async () => {
    const garde = 'typeof planche.geometrie.tirerSurfaceSite === "function"';
    expect(PAQUET.code).toContain(garde);
    const ancien = { ...PAQUET, code: PAQUET.code.replace(garde, "false") };
    const jouer = async (paquet: PaquetExtension, manque: boolean, graine: string) => {
      const p = await tracer(paquet);
      const a = composant(p, "Parité A", 100), b = composant(p, "Parité B", 103);
      const defs = new Set([p.etat.modele.racine.occurrences[a]!.definition, p.etat.modele.racine.occurrences[b]!.definition]);
      p.etat.selection = [a, b];
      await p.action("prendre-composants", { onglet: "disperser" });
      p.etat.selection = [nouvelleFace(p, manque ? -10 : 4, 3, 20, 20)];
      await p.action("prendre-zone", { onglet: "disperser" });
      p.etat.selection = [nouvelleFace(p, 9, 9, 3, 4, 5)];
      await p.action("ajouter-exclusion", { onglet: "disperser" });
      const pas = p.etat.pas.length;
      await p.action("disperser", { onglet: "disperser", valeurs: { ...reglages, graine, densite: "17", distanceMin: "0,8", proportions: "2;1", rotationMax: "80" } });
      expect(p.etat.pas.length).toBe(pas + 1);
      const poses: { definition: string; bits: string }[] = [];
      const parcourir = (c: typeof p.etat.modele.racine) => {
        for (const o of Object.values(c.occurrences)) {
          if (o.id === a || o.id === b) continue;
          if (defs.has(o.definition)) {
            const bits = Buffer.alloc(o.transformation.length * 8);
            o.transformation.forEach((x, i) => bits.writeDoubleBE(x, 8 * i));
            poses.push({ definition: o.definition, bits: bits.toString("hex") });
          } else parcourir(p.etat.modele.definitions[o.definition]!.contenu);
        }
      };
      parcourir(p.etat.modele.racine);
      expect(poses.length).toBeGreaterThan(8);
      expect(new Set(poses.map((x) => x.definition)).size).toBe(2);
      return poses;
    };
    for (const [manque, graine] of [[false, "1"], [true, "782473"]] as const) {
      expect(await jouer(PAQUET, manque, graine)).toEqual(await jouer(ancien, manque, graine));
    }
  }, 30000);

  it("disperse sur la zone à la densité saisie : instances du même composant, à la cote du terrain, en un pas, reproductibles", async () => {
    const { p, def } = await preparer();
    const pas = p.etat.pas.length;
    const e = (await p.action("disperser", { onglet: "disperser", valeurs: reglages })) as EtatX;
    expect(avis(p)).toBe("40 instances posées.");
    expect(p.etat.pas.length).toBe(pas + 1);
    const l = instances(p, def);
    // L'original plus 40 instances, toutes dans la zone et à la cote 10 du terrain.
    expect(l).toHaveLength(41);
    const posees = l.filter((q) => q.x < 50);
    expect(posees).toHaveLength(40);
    expect(posees.every((q) => q.x >= 5 && q.x <= 25 && q.y >= 5 && q.y <= 25 && Math.abs(q.z - 10) < 1e-9)).toBe(true);
    expect(e.resultats).toContainEqual({ libelle: "Dernière dispersion", valeur: "40 instances · graine 1" });
    expect(e.lignes).toEqual([{ genre: "ligne", cellules: ["Arbre", "100 %", "40"] }]);
    // Même graine, mêmes réglages : la même dispersion (nouveau tirage à graine fixée puis retour à la graine 1).
    const avant = posees.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).sort();
    await p.action("nouveau-tirage", { onglet: "disperser", valeurs: { ...reglages, graine: "0" } });
    expect(instances(p, def).filter((q) => q.x < 50)).toHaveLength(40);
    expect(occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id).startsWith("Dispersion"))).toHaveLength(1);
    const apres = instances(p, def).filter((q) => q.x < 50).map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).sort();
    expect(apres).toEqual(avant);
    // A14.2 (CG v1.0, CG-5 et décision D3) : la variante garde sa graine et la version de l'algorithme qui l'a tirée.
    const groupe = occurrences(p.etat.modele).find((o) => nomDefinition(p.etat.modele, o.id).startsWith("Dispersion"))!;
    const donnee = lireDonneesExtension(p.etat.modele, "site", { genre: "objet", id: groupe.id });
    expect(donnee.ok && donnee.valeur.dispersion).toMatchObject({ versionAlgorithme: `dispersion@${PAQUET.fiche.version}`, graine: 1 });
    await p.action("nouveau-tirage", { onglet: "disperser", valeurs: { ...reglages, graine: "1" } });
    const autre = instances(p, def).filter((q) => q.x < 50).map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).sort();
    expect(autre).not.toEqual(avant);
  }, 30000);

  it("exclusions et distance minimale : aucune instance dans une exclusion, ni plus près que la distance saisie", async () => {
    const { p, def } = await preparer();
    p.etat.selection = [nouvelleFace(p, 10, 10, 10, 10, 0.5)];
    await p.action("ajouter-exclusion", { onglet: "disperser" });
    const e = (await p.action("disperser", { onglet: "disperser", valeurs: { ...reglages, densite: "20", distanceMin: "1" } })) as EtatX;
    const l = instances(p, def).filter((q) => q.x < 50);
    expect(l.length).toBeGreaterThan(10);
    expect(l.some((q) => q.x > 10 && q.x < 20 && q.y > 10 && q.y < 20)).toBe(false);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) expect(Math.hypot(l[i]!.x - l[j]!.x, l[i]!.y - l[j]!.y)).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(e.resultats).toContainEqual({ libelle: "Exclusions", valeur: "1 · 100,0 m²" });
  }, 30000);

  it("le long d'une courbe : une instance à l'espacement saisi depuis le début de la courbe ; mélange selon les proportions", async () => {
    const p = await tracer();
    const a = composant(p, "Arbre", 100), b = composant(p, "Lampadaire", 110);
    p.etat.selection = [a, b];
    await p.action("prendre-composants", { onglet: "disperser" });
    const segs: Id[] = [];
    for (const [u, v] of [[[0, 5, 0], [20, 5, 0]], [[20, 5, 0], [20, 15, 0]]] as const) {
      const avant = new Set(Object.keys(p.etat.modele.racine.aretes));
      p.etat.modele = ajouterSegment(p.etat.modele, v3(u[0], u[1], u[2]), v3(v[0], v[1], v[2])).modele;
      segs.push(Object.keys(p.etat.modele.racine.aretes).find((k) => !avant.has(k))!);
    }
    p.etat.selection = segs;
    await p.action("prendre-zone", { onglet: "disperser" });
    const e = (await p.action("disperser", { onglet: "disperser", valeurs: { ...reglages, espacement: "5", proportions: "1 ; 1", rotationMax: "0", echelleMin: "1", echelleMax: "1" } })) as EtatX;
    expect(avis(p)).toBe("7 instances posées.");
    const da = contexte(p.etat.modele, undefined).occurrences[a]!.definition, db = contexte(p.etat.modele, undefined).occurrences[b]!.definition;
    const toutes = [...instances(p, da), ...instances(p, db)].filter((q) => q.x < 50).map((q) => `${q.x},${q.y},${q.z}`).sort();
    expect(toutes).toEqual(["0,5,10", "10,5,10", "15,5,10", "20,10,10", "20,15,10", "20,5,10", "5,5,10"]);
    expect(e.lignes.map((l) => l.cellules[1])).toEqual(["50 %", "50 %"]);
  }, 30000);

  it("le long d'une courbe : un espacement minuscule est refusé avant tout échantillonnage (plafond de 2000)", async () => {
    const p = await tracer();
    p.etat.selection = [composant(p, "Arbre", 100)];
    await p.action("prendre-composants", { onglet: "disperser" });
    const avant = new Set(Object.keys(p.etat.modele.racine.aretes));
    p.etat.modele = ajouterSegment(p.etat.modele, v3(0, 5, 0), v3(100, 5, 0)).modele;
    p.etat.selection = Object.keys(p.etat.modele.racine.aretes).filter((k) => !avant.has(k));
    await p.action("prendre-zone", { onglet: "disperser" });
    const pas = p.etat.pas.length;
    await p.action("disperser", { onglet: "disperser", valeurs: { ...reglages, espacement: "0,000001" } });
    expect(avis(p)).toMatch(/dépasseraient le plafond de 2000 par dispersion/);
    expect(p.etat.pas.length).toBe(pas);
  }, 30000);

  it("refus nommés : un groupe n'est pas un composant ; densité absente ; trop d'instances ; masquer la dispersion", async () => {
    const p = await tracer();
    const f = nouvelleFace(p, 100, 100, 1, 1);
    const g = grouper(p.etat.modele, [f], { nom: "Bloc" });
    p.etat.modele = g.modele;
    p.etat.selection = [g.occurrence];
    await p.action("prendre-composants", { onglet: "disperser" });
    expect(avis(p)).toMatch(/^Seuls des composants se dispersent/);
    const { p: q } = await preparer();
    const e = (await q.action("etat", { onglet: "disperser", valeurs: { ...reglages, densite: "" } })) as EtatX;
    expect(e.inactifs["disperser"]).toBe("Saisissez la densité : un nombre d'instances pour 100 m², plus grand que zéro.");
    await q.action("disperser", { onglet: "disperser", valeurs: { ...reglages, densite: "1000" } });
    expect(avis(q)).toMatch(/dépasseraient le plafond de 2000 par dispersion/);
    await q.action("disperser", { onglet: "disperser", valeurs: reglages });
    const b = Object.values(q.etat.modele.annotations?.balises ?? {}).find((k) => k.nom === "Dispersion")!;
    expect(b.visible).toBe(true);
    await q.action("basculer-dispersion", { onglet: "disperser", valeurs: reglages });
    expect(q.etat.modele.annotations?.balises[b.id]?.visible).toBe(false);
    expect(avis(q)).toBe("Dispersion masquée (balise « Dispersion »).");
  }, 30000);
});

describe("extension « Site et terrain » — giration de véhicules (famille F09, lot 8)", () => {
  const plat = ["# points", "n;x;y;z", "1;-20;-20;10", "2;60;-20;10", "3;60;60;10", "4;-20;60;10"].join("\n");
  // Véhicule d'essai : valeurs de la recette, pas une donnée de projet (la Planche n'en fournit aucune).
  const table = { format: "fadi-vehicules/1", source: "Table d'essai de la recette", date: "2026-12-04", vehicules: [{ nom: "Essai", empattement: 4, porteAFauxAvant: 1, porteAFauxArriere: 2, largeur: 2.5, voie: 2, braquage: 40 }, { nom: "Sans voie", empattement: 4, porteAFauxAvant: 1, porteAFauxArriere: 2, largeur: 2.5, braquage: 40 }] };
  const tracer = async () => {
    const p = planche(modeleVide());
    p.fichierAOuvrir({ nom: "releve.csv", texte: plat });
    await p.action("charger-releve", { onglet: "terrain", valeurs: { recaler: "non" } });
    await p.action("tracer-terrain", { onglet: "terrain", valeurs: { recaler: "non" } });
    return p;
  };
  type P = Awaited<ReturnType<typeof tracer>>;
  type EtatG = Etat & { inactifs: Record<string, string | null> };
  const avis = (p: P) => p.etat.avis.map((a) => a.texte);
  const lignes = (p: P, pts: [number, number][]) => {
    const ids: Id[] = [];
    for (let i = 1; i < pts.length; i++) {
      const avant = new Set(Object.keys(p.etat.modele.racine.aretes));
      p.etat.modele = ajouterSegment(p.etat.modele, v3(pts[i - 1]![0], pts[i - 1]![1], 10), v3(pts[i]![0], pts[i]![1], 10)).modele;
      ids.push(...Object.keys(p.etat.modele.racine.aretes).filter((k) => !avant.has(k)));
    }
    return ids;
  };
  const charger = async (p: P, t: unknown = table) => {
    p.fichierAOuvrir({ nom: "vehicules.json", texte: JSON.stringify(t) });
    return (await p.action("charger-vehicules", { onglet: "giration" })) as EtatG;
  };

  it("aucun véhicule fourni : sans table, refus motivé ; la table sourcée est contrôlée, archivée et gardée au projet", async () => {
    const p = await tracer();
    let e = (await p.action("etat", { onglet: "giration" })) as EtatG;
    expect(e.inactifs["tracer-giration"]).toBe("Chargez d'abord une table de véhicules sourcée : aucun véhicule n'est fourni.");
    await charger(p, { ...table, source: "" });
    expect(avis(p).at(-1)).toMatch(/^Table de véhicules refusée : il faut la source/);
    await charger(p, { ...table, vehicules: [{ ...table.vehicules[0], braquage: 95 }] });
    expect(avis(p).at(-1)).toMatch(/véhicule 1 : « braquage »/);
    e = await charger(p);
    expect(avis(p).at(-1)).toBe("2 véhicules chargés.");
    expect(e.resultats).toContainEqual({ libelle: "Source", valeur: "Table d'essai de la recette" });
    expect(e.formulaire.find((c) => c.id === "vehicule")?.valeur).toBe("Essai");
    expect(e.inactifs["tracer-giration"]).toBe("Prenez d'abord le tracé.");
    await p.action("modele-vehicules", { onglet: "giration" });
    const modele = JSON.parse(p.etat.fichiers.at(-1)!.texte);
    expect(modele.vehicules[0].empattement).toBeNull();
  });

  it("obstacle pris sur une face trouée : refus nommé, aucune ouverture comptée comme obstacle", async () => {
    const p = await tracer();
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(0, 0, 10.5), v3(10, 0, 0), v3(0, 10, 0)).modele;
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(3, 3, 10.5), v3(4, 0, 0), v3(0, 4, 0)).modele;
    p.etat.selection = Object.keys(p.etat.modele.racine.faces).filter((k) => !avant.has(k));
    await p.action("prendre-obstacles", { onglet: "giration" });
    expect(avis(p).at(-1)).toMatch(/^Une face d'obstacle est trouée/);
    const e = (await p.action("etat", { onglet: "giration" })) as EtatG;
    expect(e.inactifs["vider-obstacles"]).not.toBeNull();
  });

  it("ligne droite : l'arrière suit dans l'axe, enveloppe de la largeur du véhicule, aucun empiètement ; un groupe en un pas", async () => {
    const p = await tracer();
    await charger(p);
    p.etat.selection = lignes(p, [[0, 0], [30, 0]]);
    await p.action("prendre-trace", { onglet: "giration" });
    const pas = p.etat.pas.length;
    const e = (await p.action("tracer-giration", { onglet: "giration", valeurs: { vehicule: "Essai" } })) as EtatG;
    expect(p.etat.pas.length).toBe(pas + 1);
    expect(avis(p).at(-1)).toBe("Giration tracée pour « Essai ».");
    const v = Object.fromEntries(e.lignes.map((l) => [l.cellules[0], l.cellules[1]]));
    expect(v["Braquage requis / permis"]).toBe("0,0° / 40,0°");
    expect(v["Largeur balayée maximale"]).toBe("2,50 m");
    expect(v["Empiètement"]).toBe("aucun");
    expect(occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id) === "Giration — Essai")).toHaveLength(1);
  }, 30000);

  it("virage serré : braquage requis signalé au-delà du permis ; obstacle à l'intérieur du virage : empiètement signalé", async () => {
    const p = await tracer();
    await charger(p);
    // Quart de cercle de rayon 4,5 m (braquage stable asin(4 / 4,5) ≈ 63°), 12 segments, après 10 m de droite.
    const arc: [number, number][] = [[0, 0], [10, 0]];
    for (let k = 1; k <= 12; k++) { const a = (k / 12) * (Math.PI / 2); arc.push([10 + 4.5 * Math.sin(a), 4.5 - 4.5 * Math.cos(a)]); }
    arc.push([14.5, 20]);
    p.etat.selection = lignes(p, arc);
    await p.action("prendre-trace", { onglet: "giration" });
    // Obstacle : carré de 2 m au coin intérieur du virage, là où l'arrière coupe la courbe.
    const avant = new Set(Object.keys(p.etat.modele.racine.faces));
    p.etat.modele = ajouterRectangle(p.etat.modele, v3(10, 2.5, 10.5), v3(2, 0, 0), v3(0, 2, 0)).modele;
    p.etat.selection = Object.keys(p.etat.modele.racine.faces).filter((k) => !avant.has(k));
    await p.action("prendre-obstacles", { onglet: "giration" });
    const e = (await p.action("tracer-giration", { onglet: "giration", valeurs: { vehicule: "Essai" } })) as EtatG;
    const v = Object.fromEntries(e.lignes.map((l) => [l.cellules[0], l]));
    expect(v["Braquage requis / permis"]!.ton).toBe("alerte");
    expect(v["Empiètement"]!.ton).toBe("alerte");
    expect(avis(p).some((t) => /^Tracé trop serré : braquage requis/.test(t))).toBe(true);
    expect(avis(p).some((t) => /^Empiètement sur 1 obstacle, de /.test(t))).toBe(true);
    expect(Number(v["Largeur balayée maximale"]!.cellules[1]!.replace(",", ".").replace(" m", ""))).toBeGreaterThan(2.5);
    // Sans voie dans la table : traces de roues non évaluées, rien d'inventé ; retracer remplace la giration.
    await p.action("tracer-giration", { onglet: "giration", valeurs: { vehicule: "Sans voie" } });
    const e2 = (await p.action("etat", { onglet: "giration" })) as EtatG;
    expect(e2.lignes.at(-1)!.cellules).toEqual(["Traces de roues", "non évaluées (voie absente de la table)"]);
    expect(occurrences(p.etat.modele).filter((o) => nomDefinition(p.etat.modele, o.id).startsWith("Giration"))).toHaveLength(1);
  }, 30000);
});
