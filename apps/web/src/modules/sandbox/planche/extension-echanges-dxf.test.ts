/**
 * Extension « Échanges DXF » (catalogue des extensions, cas 3, lot 1 ; maquettes validées le 27 novembre 2026) : le
 * paquet livré dans `apps/web/extensions/echanges-dxf/` passe l'import de l'administrateur, puis tourne dans le vrai
 * exécutant, servi par les vrais services de la Planche sur un vrai modèle (protocole 1.1).
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MAX_SEGMENTS_APPEL, ajouterCourbeControlee, ajouterRectangle, ajouterSegment, appliquer, composer, contexte, creerExecutantExtension, jugerImportPaquet, modeleVide, modifierAnnotations, valeurCote, v3, type AccesPlanche, type AvisExtension, type ExecutantExtension, type Id, type Matrice4, type Modele, type PaquetExtension, type ValeursSaisie } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type WorkerExtension } from "./hote-extensions";

const DOSSIER = "../../../../extensions/echanges-dxf/";
const lire = (chemin: string) => readFileSync(fileURLToPath(new URL(DOSSIER + chemin, import.meta.url)), "utf8");
const PAQUET = JSON.parse(lire("echanges-dxf.fadi-addon.json")) as PaquetExtension;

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

function planche(modele: Modele = modeleVide()) {
  const etat = { modele, selection: [] as Id[], dans: undefined as Id | undefined, pas: [] as string[], avis: [] as AvisExtension[], fichiers: [] as { nom: string; texte: string }[] };
  let reponses: (ValeursSaisie | null)[] = [];
  let aOuvrir: { nom: string; texte: string } | null = null;
  const saisies: { titre: string; champs: unknown }[] = [];
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => etat.selection,
    dans: () => etat.dans,
    appliquer: (travail, nom) => {
      etat.modele = travail;
      etat.pas.push(nom);
      return true;
    },
    selectionner: (ids) => void (etat.selection = [...ids]),
  };
  const h = creerHoteExtension(PAQUET, {
    creer: creerFaux,
    acces,
    surAvis: (a) => void etat.avis.push(a),
    saisir: (d) => {
      saisies.push({ titre: d.titre, champs: d.champs });
      return { reponse: Promise.resolve(reponses.shift() ?? null), fermer: () => {} };
    },
    fichiers: {
      ouvrir: () => ({ reponse: Promise.resolve(aOuvrir), fermer: () => {} }),
      enregistrer: (d) => {
        etat.fichiers.push({ nom: d.nom, texte: d.texte });
        return { reponse: Promise.resolve(true), fermer: () => {} };
      },
    },
  });
  const commande = async (id: string, r: ValeursSaisie | null, langue = "fr") => {
    reponses = [r];
    const issue = await h.appeler("demande", `commande.${id}`, { langue });
    if (issue.genre !== "fini") throw new Error(`commande ${id} : ${JSON.stringify(issue)}`);
    return issue.resultat;
  };
  return {
    etat,
    saisies,
    commande,
    fichier: (texte: string, nom = "plan.dxf") => void (aOuvrir = { nom, texte }),
    textes: () => etat.avis.map((a) => a.texte),
  };
}

/** DXF texte minimal à partir de paires (code, valeur). */
const dxf = (...sections: (string | number)[][]) => [...sections.flat(), 0, "EOF"].join("\n") + "\n";
const entete = (unite: number) => [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, unite, 0, "ENDSEC"];
const entites = (...e: (string | number)[][]) => [0, "SECTION", 2, "ENTITIES", ...e.flat(), 0, "ENDSEC"];
const ligne = (calque: string, a: [number, number], b: [number, number]) => [0, "LINE", 8, calque, 10, a[0], 20, a[1], 11, b[0], 21, b[1]];
const rect = (calque: string, x0: number, y0: number, x1: number, y1: number) => [0, "LWPOLYLINE", 8, calque, 90, 4, 70, 1, 10, x0, 20, y0, 10, x1, 20, y0, 10, x1, 20, y1, 10, x0, 20, y1];
const IMPORT6 = { unite: "6", espace: "objet", pose: "sol", balises: true, blocs: true } as ValeursSaisie;
const IMPORT = { unite: "4", espace: "objet", pose: "sol", balises: true, blocs: true } as ValeursSaisie;

const occurrences = (m: Modele) => Object.values(contexte(m, undefined).occurrences);
const balises = (m: Modele) => Object.values(m.annotations?.balises ?? {}).map((b) => b.nom).sort();
/** Sommets du modèle entier, en coordonnées du modèle (transformations des occurrences composées). */
const sommets = (m: Modele): number[][] => {
  const r: number[][] = [];
  const parcourir = (c: ReturnType<typeof contexte>, M: Matrice4 | null) => {
    for (const s of Object.values(c.sommets)) {
      const q = M ? appliquer(M, s.position) : s.position;
      r.push([q.x, q.y, q.z]);
    }
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (d) parcourir(d.contenu, M ? composer(M, o.transformation) : o.transformation);
    }
  };
  parcourir(m.racine, null);
  return r;
};

describe("extension « Échanges DXF » — paquet", () => {
  it("le paquet versionné est exactement l'assemblage de ses sources", () => {
    expect(PAQUET).toEqual(assembler());
  });

  it("passe l'import de l'administrateur en protocole 1.16 : une icône et un raccourci par commande (règle d'or)", () => {
    expect(jugerImportPaquet(PAQUET)).toMatchObject({ ok: true });
    expect(PAQUET.fiche.protocole).toBe("1.16");
    const icones = PAQUET.fiche.commandes.map((c) => c.icone);
    expect(icones.every((i) => typeof i === "string" && PAQUET.pages[i!]?.startsWith("<svg"))).toBe(true);
    expect(new Set(icones).size).toBe(icones.length);
    expect(PAQUET.fiche.commandes.map((c) => [c.id, c.raccourci])).toEqual([
      ["importer", "Ctrl+Alt+Maj+I"],
      ["exporter", "Ctrl+Alt+Maj+X"],
      ["figure-fond", "Ctrl+Alt+Maj+M"],
    ]);
  });

  it("aucun nom de produit tiers dans le paquet", () => {
    expect(JSON.stringify(PAQUET)).not.toMatch(/sketchup|autocad|autodesk/i);
  });
});

describe("extension « Échanges DXF » — importer", () => {
  it("(1.2, F03 lot 3) SPLINE de degré ≤ 3 reprise en courbe libre ; rationnelle, par points de passage, de degré 5 ou non serrée : refusée avec son motif", async () => {
    const sp = (deg: number, noeuds: number[], pts: [number, number][], extra: (string | number)[] = []): (string | number)[] => [0, "SPLINE", 8, "COURBES", 100, "AcDbSpline", 70, 8, 71, deg, 72, noeuds.length, 73, pts.length, ...extra, ...noeuds.flatMap((k) => [40, k]), ...pts.flatMap(([x, y]) => [10, x, 20, y, 30, 0])];
    const p = planche();
    p.fichier(dxf(entete(6), entites(
      sp(2, [0, 0, 0, 0.5, 1, 1, 1], [[0, 0], [1, 2], [3, 2], [4, 0]]),
      sp(3, [0, 0, 0, 0, 1, 1, 1, 1], [[10, 0], [11, 2], [13, 2], [14, 0]], [41, 1, 41, 2, 41, 2, 41, 1]),
      [0, "SPLINE", 8, "COURBES", 70, 8, 71, 3, 74, 3, 11, 0, 21, 0, 11, 1, 21, 1, 11, 2, 21, 0],
      sp(5, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], [[0, 0], [1, 1], [2, 0], [3, 1], [4, 0], [5, 1]]),
      sp(3, [0, 1, 2, 3, 4, 5, 6, 7], [[0, 5], [1, 6], [2, 5], [3, 6]]),
    )));
    await p.commande("importer", IMPORT6);
    expect(p.textes()).toContain("1 spline(s) reprise(s) en courbes libres exactes.");
    const refus = p.textes().find((x) => x.startsWith("Splines non reprises : "))!;
    expect(refus).toMatch(/1 \(rationnelle \(poids\)\)/);
    expect(refus).toMatch(/1 \(points de passage seuls\)/);
    expect(refus).toMatch(/1 \(degré supérieur à 3\)/);
    expect(refus).toMatch(/1 \(Spline au vecteur nodal non serré ou incohérent : non lue\)/);
    const d = p.etat.modele.definitions[occurrences(p.etat.modele)[0]!.definition]!;
    const libres = Object.values(d.contenu.courbes).filter((c) => c.genre === "libre");
    expect(libres).toHaveLength(1);
    // Degré 2 élevé au degré 3, coupé au nœud 0,5 : trois points, extrémités gardées.
    expect(libres[0]!.controle?.type === "bezier" && libres[0]!.controle.ancres.map((a) => a.point.x)).toEqual([0, expect.any(Number), 4]);
  });

  it("reprend lignes et polylignes à l'échelle de l'unité lue, un groupe balisé par calque, en un seul pas", async () => {
    const p = planche();
    p.fichier(dxf(entete(4), entites(rect("MURS", 0, 0, 12000, 9000), ligne("CLOISONS", [5000, 0], [5000, 9000]), [0, "TEXT", 8, "TEXTES", 10, 0, 20, 0, 1, "Séjour"])));
    await p.commande("importer", IMPORT);
    // L'unité lue est proposée et désignée comme telle.
    const champs = p.saisies[0]!.champs as { id: string; valeur: unknown; choix?: { libelle: string }[]; libelle: string }[];
    expect(champs.find((c) => c.id === "unite")).toMatchObject({ valeur: "4" });
    expect(champs.find((c) => c.id === "unite")!.choix![0]!.libelle).toBe("Millimètres (lue dans le fichier)");
    expect(champs.find((c) => c.id === "balises")!.libelle).toBe("Calques en balises (3)");
    expect(p.etat.pas).toEqual(["Importer plan.dxf"]);
    expect(balises(p.etat.modele)).toEqual(["CLOISONS", "MURS"]);
    expect(occurrences(p.etat.modele)).toHaveLength(2);
    const xs = sommets(p.etat.modele).map((s) => s[0]!);
    expect(Math.max(...xs)).toBeCloseTo(12, 9);
    expect(p.textes()).toContain("Plan repris : 2 traits, 0 arcs et cercles, 0 blocs, 2 calques en balises.");
    // Case « Textes » décochée : rien n'est perdu en silence.
    expect(p.textes()).toContain("Non repris : 1 TEXT.");
    expect(p.textes().join(" ")).not.toMatch(/à venir/);
  });

  it("une unité absente du fichier est dite « non indiquée » et choisie par l'utilisateur", async () => {
    const p = planche();
    p.fichier(dxf(entites(ligne("0", [0, 0], [3, 0]))));
    await p.commande("importer", { ...IMPORT, unite: "6" });
    const champ = (p.saisies[0]!.champs as { id: string; libelle: string }[]).find((c) => c.id === "unite")!;
    expect(champ.libelle).toMatch(/non indiquée dans le fichier/);
    expect(Math.max(...sommets(p.etat.modele).map((s) => s[0]!))).toBeCloseTo(3, 9);
  });

  it("arcs, cercles et polylignes bombées deviennent de vraies courbes", async () => {
    const p = planche();
    const bombee = [0, "LWPOLYLINE", 8, "A", 90, 2, 70, 0, 10, 0, 20, 0, 42, 1, 10, 2, 20, 0];
    p.fichier(dxf(entete(6), entites([0, "CIRCLE", 8, "A", 10, 10, 20, 0, 40, 1], [0, "ARC", 8, "A", 10, 20, 20, 0, 40, 2, 50, 0, 51, 90], bombee)));
    await p.commande("importer", IMPORT6);
    const d = p.etat.modele.definitions[occurrences(p.etat.modele)[0]!.definition]!;
    const genres = Object.values(d.contenu.courbes).map((c) => c.genre).sort();
    expect(genres).toEqual(["arc", "arc", "cercle"]);
    // La bombe positive tourne dans le sens trigonométrique : le demi-cercle de (0,0) à (2,0) passe par (1,-1).
    const ys = Object.values(d.contenu.sommets).filter((s) => s.position.x < 3).map((s) => s.position.y);
    expect(Math.min(...ys)).toBeCloseTo(-1, 6);
    expect(p.textes()[0]).toMatch(/3 arcs et cercles/);
  });

  it("blocs en composants : une définition, une occurrence par insertion, tournée ; une échelle ≠ 1 est posée éclatée et signalée", async () => {
    const p = planche();
    const blocs = [0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "FENETRE", 10, 0, 20, 0, 0, "LINE", 8, "0", 10, 0, 20, 0, 11, 1000, 21, 0, 0, "ENDBLK", 0, "ENDSEC"];
    const ins = (x: number, rot: number, ech = 1) => [0, "INSERT", 8, "FENETRES", 2, "FENETRE", 10, x, 20, 0, 41, ech, 42, ech, 50, rot];
    p.fichier(dxf(entete(4), blocs, entites(ins(0, 0), ins(5000, 90), ins(9000, 0, 2))));
    await p.commande("importer", IMPORT);
    const m = p.etat.modele;
    const composants = Object.values(m.definitions).filter((d) => d.nom === "FENETRE");
    expect(composants).toHaveLength(1);
    const groupe = occurrences(m)[0]!;
    const dedans = Object.values(m.definitions[groupe.definition]!.contenu.occurrences).filter((o) => o.definition === composants[0]!.id);
    expect(dedans).toHaveLength(2);
    expect(p.textes()).toContain("1 bloc(s) inséré(s) à une échelle autre que 1 : posé(s) éclaté(s).");
    expect(p.textes().filter((x) => x.startsWith("Non repris"))).toEqual([]);
    // La copie tournée de 90° s'élève de 1 m le long de Y à partir de (5 ; 0).
    const ys = sommets(m).filter((s) => Math.abs(s[0]! - 5) < 1e-6).map((s) => s[1]!);
    expect(Math.max(...ys)).toBeCloseTo(1, 6);
    // L'insertion à l'échelle 2 est dessinée éclatée : 2 m de long à partir de 9 m.
    expect(Math.max(...sommets(m).map((s) => s[0]!))).toBeCloseTo(11, 6);
  });

  it("présentation : seules les entités de son espace papier sont reprises", async () => {
    const p = planche();
    const tables = [0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "BLOCK_RECORD", 0, "BLOCK_RECORD", 5, "1F", 2, "*Paper_Space0", 0, "ENDTAB", 0, "ENDSEC"];
    const blocs = [0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "*Paper_Space0", 330, "1F", 10, 0, 20, 0, 0, "LINE", 8, "CARTOUCHE", 10, 0, 20, 0, 11, 420, 21, 0, 0, "ENDBLK", 0, "ENDSEC"];
    const objets = [0, "SECTION", 2, "OBJECTS", 0, "LAYOUT", 1, "A3 - Détails", 330, "1F", 0, "ENDSEC"];
    p.fichier(dxf(entete(4), tables, blocs, entites(ligne("MURS", [0, 0], [12000, 0])), objets));
    await p.commande("importer", { ...IMPORT, espace: "A3 - Détails" });
    const espace = (p.saisies[0]!.champs as { id: string; choix: { libelle: string }[] }[]).find((c) => c.id === "espace")!;
    expect(espace.choix.map((c) => c.libelle)).toEqual(["Espace objet (le dessin)", "Présentation « A3 - Détails »"]);
    expect(balises(p.etat.modele)).toEqual(["CARTOUCHE"]);
    expect(Math.max(...sommets(p.etat.modele).map((s) => s[0]!))).toBeCloseTo(0.42, 9);
  });

  it("pose debout sur l'arête sélectionnée : X le long de l'arête, Y vertical ; sans arête, refus expliqué", async () => {
    const depart = ajouterSegment(modeleVide(), v3(0, 0, 0), v3(0, 10, 0));
    const arete = Object.keys(depart.modele.racine.aretes)[0]!;
    const p = planche(depart.modele);
    p.fichier(dxf(entete(6), entites(rect("FACADE", 0, 0, 4, 3))));
    expect(await p.commande("importer", { ...IMPORT6, pose: "vertical" })).toBeNull();
    expect(p.textes().at(-1)).toMatch(/sélectionnez une seule arête/);
    p.etat.selection = [arete];
    await p.commande("importer", { ...IMPORT6, pose: "vertical" });
    const s = sommets(p.etat.modele);
    expect(Math.max(...s.map((q) => q[2]!))).toBeCloseTo(3, 9);
    expect(Math.max(...s.map((q) => q[1]!))).toBeCloseTo(10, 9);
    expect(Math.max(...s.map((q) => Math.abs(q[0]!)))).toBeCloseTo(0, 9);
  });

  it("polyligne ancienne (POLYLINE / VERTEX) : le point factice de l'en-tête n'est pas un sommet", async () => {
    const p = planche();
    const v = (x: number, y: number) => [0, "VERTEX", 8, "A", 10, x, 20, y];
    p.fichier(dxf(entete(6), entites([0, "POLYLINE", 8, "A", 66, 1, 70, 1, 10, 0, 20, 0], v(10, 10), v(20, 10), v(20, 20), [0, "SEQEND", 8, "A"])));
    await p.commande("importer", IMPORT6);
    const s = sommets(p.etat.modele);
    expect(s).toHaveLength(3);
    expect(Math.min(...s.map((q) => q[0]!))).toBeCloseTo(10, 9);
  });

  it("bloc déformé (échelles X et Y différentes) : ses courbes sont posées en segments, pas en faux cercles", async () => {
    const p = planche();
    const blocs = [0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "ROND", 10, 0, 20, 0, 0, "CIRCLE", 8, "0", 10, 0, 20, 0, 40, 1, 0, "ENDBLK", 0, "ENDSEC"];
    p.fichier(dxf(entete(6), blocs, entites([0, "INSERT", 8, "A", 2, "ROND", 10, 0, 20, 0, 41, 2, 42, 1])));
    await p.commande("importer", IMPORT6);
    const s = sommets(p.etat.modele);
    expect(Math.max(...s.map((q) => q[0]!))).toBeCloseTo(2, 9);
    expect(Math.max(...s.map((q) => q[1]!))).toBeCloseTo(1, 9);
    const d = p.etat.modele.definitions[occurrences(p.etat.modele)[0]!.definition]!;
    expect(Object.values(d.contenu.courbes).filter((c) => c.genre === "cercle")).toEqual([]);
    expect(p.textes()).toContain("1 courbe(s) de blocs déformés (échelles X et Y différentes) : posée(s) en segments.");
  });

  it("les segments sont envoyés par lots à la borne du protocole", () => {
    expect(PAQUET.code).toContain(`const LOT_SEGMENTS = ${MAX_SEGMENTS_APPEL};`);
    expect(PAQUET.code).toMatch(/for \(let i = 0; i < x\.segs\.length; i \+= LOT_SEGMENTS\) await planche\.modele\.lignes\(x\.segs\.slice\(i, i \+ LOT_SEGMENTS\)\)/);
  });

  it("annuler la saisie ne touche pas au modèle", async () => {
    const p = planche();
    p.fichier(dxf(entete(4), entites(ligne("0", [0, 0], [1, 0]))));
    expect(await p.commande("importer", null)).toBeNull();
    expect(p.etat.pas).toEqual([]);
  });
});

describe("extension « Échanges DXF » — exporter et plan masse", () => {
  /** Importe puis rend la Planche, pour exporter un modèle connu. */
  async function importe(...e: (string | number)[][]) {
    const p = planche();
    p.fichier(dxf(entete(6), entites(...e)));
    await p.commande("importer", IMPORT6);
    return p;
  }
  const paires = (texte: string) => {
    const l = texte.trim().split("\n");
    const r: [number, string][] = [];
    for (let i = 0; i + 1 < l.length; i += 2) r.push([Number(l[i]), l[i + 1]!]);
    return r;
  };
  const types = (texte: string) => paires(texte).filter(([c, v]) => c === 0 && ["LINE", "ARC", "CIRCLE"].includes(v)).map(([, v]) => v);

  it("écrit un DXF relisible : unité déclarée, un calque par balise, vrais arcs et cercles", async () => {
    const p = await importe(rect("MURS", 0, 0, 4, 3), [0, "CIRCLE", 8, "POTEAUX", 10, 2, 20, 1, 40, 0.2], [0, "ARC", 8, "PORTES", 10, 0, 20, 0, 40, 0.9, 50, 0, 51, 90]);
    await p.commande("exporter", { contenu: "modele", unite: "4", calques: true, arcs: true, nom: "plan.dxf" });
    const f = p.etat.fichiers.at(-1)!;
    expect(f.nom).toBe("plan.dxf");
    const v = paires(f.texte);
    expect(v.findIndex(([c, x]) => c === 9 && x === "$INSUNITS")).toBeGreaterThan(-1);
    expect(v[v.findIndex(([c, x]) => c === 9 && x === "$INSUNITS") + 1]).toEqual([70, "4"]);
    const calques = v.filter(([c], i) => c === 2 && v[i - 1]?.[1] === "LAYER").map(([, x]) => x);
    expect(calques.sort()).toEqual(["0", "MURS", "PORTES", "POTEAUX"]);
    expect(types(f.texte).sort()).toEqual(["ARC", "CIRCLE", "LINE", "LINE", "LINE", "LINE"]);
    // Millimètres : le cercle garde son rayon de 0,2 m = 200 mm, l'arc va de 0° à 90°.
    const i = v.findIndex(([c, x]) => c === 0 && x === "CIRCLE");
    expect(Number(v.slice(i).find(([c]) => c === 40)![1])).toBeCloseTo(200, 6);
    const a = v.findIndex(([c, x]) => c === 0 && x === "ARC");
    const bout = v.slice(a);
    expect(Number(bout.find(([c]) => c === 50)![1])).toBeCloseTo(0, 6);
    expect(Number(bout.find(([c]) => c === 51)![1])).toBeCloseTo(90, 6);
    expect(p.textes().at(-1)).toBe("DXF écrit : 4 traits, 2 arcs et cercles, 0 textes, 0 cotes, 4 calques.");
    // Relu par la commande d'import : même plan, même échelle.
    const q = planche();
    q.fichier(f.texte);
    await q.commande("importer", IMPORT);
    expect(q.textes()[0]).toBe("Plan repris : 4 traits, 2 arcs et cercles, 0 blocs, 3 calques en balises.");
    expect(Math.max(...sommets(q.etat.modele).map((s) => s[0]!))).toBeCloseTo(4, 6);
  });

  it("(1.2, F03 lot 3) courbe libre écrite en SPLINE exacte de degré 3, relue en courbe libre ; case décochée ou sélection partielle : traits", async () => {
    const bez = { type: "bezier" as const, fermee: false, ancres: [{ point: v3(0, 0, 0), sortie: v3(1, 2, 0) }, { point: v3(3, 2, 0), entree: v3(2, 2, 0), sortie: v3(4, 2, 0) }, { point: v3(6, 0, 0) }] };
    const m = ajouterCourbeControlee(modeleVide(), bez, 24).modele;
    const p = planche(m);
    await p.commande("exporter", { contenu: "modele", unite: "6", calques: true, arcs: true, nom: "courbe.dxf" });
    const f = p.etat.fichiers.at(-1)!;
    const v = paires(f.texte);
    const i = v.findIndex(([c, x]) => c === 0 && x === "SPLINE");
    expect(i).toBeGreaterThan(-1);
    const e = v.slice(i + 1, v.findIndex(([c], k) => k > i && c === 0));
    expect(e.filter(([c]) => c === 100).map(([, x]) => x)).toEqual(["AcDbEntity", "AcDbSpline"]);
    expect(e.find(([c]) => c === 71)![1]).toBe("3");
    expect(e.find(([c]) => c === 70)![1]).toBe("8");
    expect(e.filter(([c]) => c === 40).map(([, x]) => Number(x))).toEqual([0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2]);
    expect(e.filter(([c]) => c === 10).map(([, x]) => Number(x))).toEqual([0, 1, 2, 3, 4, 6, 6]);
    expect(types(f.texte)).toEqual([]);
    expect(p.textes().at(-1)).toBe("DXF écrit : 0 traits, 0 arcs et cercles, 1 courbes libres (SPLINE), 0 textes, 0 cotes, 1 calques.");
    // Relu par la commande d'import : une courbe libre exacte, même définition.
    const q = planche();
    q.fichier(f.texte);
    await q.commande("importer", IMPORT6);
    expect(q.textes()).toContain("1 spline(s) reprise(s) en courbes libres exactes.");
    const d = q.etat.modele.definitions[occurrences(q.etat.modele)[0]!.definition]!;
    const k = Object.values(d.contenu.courbes).find((c) => c.genre === "libre")!;
    expect(k.controle?.type === "bezier" && k.controle.ancres.map((a) => [a.point.x, a.point.y])).toEqual([[0, 0], [3, 2], [6, 0]]);
    // Case décochée : traits.
    await p.commande("exporter", { contenu: "modele", unite: "6", calques: true, arcs: false, nom: "traits.dxf" });
    expect(types(p.etat.fichiers.at(-1)!.texte)).toHaveLength(24);
    // Une partie seulement de la courbe sélectionnée : ses arêtes en traits, jamais une courbe entière.
    p.etat.selection = Object.keys(contexte(p.etat.modele, undefined).aretes).slice(0, 3);
    await p.commande("exporter", { contenu: "selection", unite: "6", calques: true, arcs: true, nom: "partie.dxf" });
    expect(types(p.etat.fichiers.at(-1)!.texte)).toEqual(["LINE", "LINE", "LINE"]);
  });

  it("sélection faite dans un groupe ouvert : l'arête choisie est écrite, seule", async () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const p = planche(m);
    p.fichier(dxf(entete(6), entites(ligne("MURS", [10, 0], [14, 0]), ligne("MURS", [10, 1], [14, 1]))));
    await p.commande("importer", IMPORT6);
    m = p.etat.modele;
    const g = occurrences(m).find((o) => m.definitions[o.definition]!.nom === "MURS")!;
    const dedans = Object.keys(m.definitions[g.definition]!.contenu.aretes);
    p.etat.dans = g.id;
    p.etat.selection = [dedans[0]!];
    await p.commande("exporter", { contenu: "selection", unite: "6", calques: true, arcs: true, nom: "un.dxf" });
    expect(types(p.etat.fichiers.at(-1)!.texte)).toEqual(["LINE"]);
  });

  it("sans vrais arcs, les courbes sont écrites en segments ; sans balises, tout va au calque 0", async () => {
    const p = await importe([0, "CIRCLE", 8, "POTEAUX", 10, 0, 20, 0, 40, 1]);
    await p.commande("exporter", { contenu: "modele", unite: "6", calques: false, arcs: false, nom: "brut" });
    const f = p.etat.fichiers.at(-1)!;
    expect(f.nom).toBe("brut.dxf");
    expect(types(f.texte).every((x) => x === "LINE")).toBe(true);
    expect(types(f.texte).length).toBeGreaterThan(8);
    expect(f.texte).not.toMatch(/\n8\nPOTEAUX\n/);
  });

  it("figure-fond SVG : bâti en noir plein, voirie en trait, parcelles en trait fin", async () => {
    const p = await importe(rect("MURS", 0, 0, 12, 9), rect("PARCELLES", -6, -6, 18, 16), ligne("VOIRIE", [-10, -8], [44, -8]));
    const id = (nom: string) => Object.values(p.etat.modele.annotations!.balises).find((b) => b.nom === nom)!.id;
    await p.commande("figure-fond", { bati: id("MURS"), voirie: id("VOIRIE"), parcelles: id("PARCELLES"), format: "svg" });
    const f = p.etat.fichiers.at(-1)!;
    expect(f.nom).toBe("plan-masse.svg");
    expect(f.texte.match(/<polygon fill="#000"/g)).toHaveLength(1);
    expect(f.texte.match(/stroke-width="0.6"/g)).toHaveLength(1);
    expect(f.texte.match(/stroke-width="0.15"/g)).toHaveLength(4);
    expect(f.texte).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 /);
  });

  it("figure-fond DXF : un bâti en L (concave) est rempli exactement, sans déborder", async () => {
    const enL = [0, "LWPOLYLINE", 8, "MURS", 90, 6, 70, 1, 10, 0, 20, 0, 10, 10, 20, 0, 10, 10, 20, 4, 10, 4, 20, 4, 10, 4, 20, 10, 10, 0, 20, 10];
    const p = await importe(enL);
    const id = Object.values(p.etat.modele.annotations!.balises).find((b) => b.nom === "MURS")!.id;
    await p.commande("figure-fond", { bati: id, voirie: "-", parcelles: "-", format: "dxf" });
    const v = paires(p.etat.fichiers.at(-1)!.texte);
    let aire = 0;
    v.forEach(([c, x], i) => {
      if (c !== 0 || x !== "SOLID") return;
      const n = (code: number) => Number(v.slice(i).find(([k]) => k === code)![1]);
      aire += Math.abs((n(11) - n(10)) * (n(22) - n(20)) - (n(12) - n(10)) * (n(21) - n(20))) / 2;
    });
    expect(aire).toBeCloseTo(10 * 4 + 4 * 6, 6);
  });

  it("figure-fond DXF : calques BATI, VOIRIE, PARCELLES ; rien sous les balises choisies → alerte, aucun fichier", async () => {
    const p = await importe(rect("MURS", 0, 0, 12, 9), ligne("VOIRIE", [-10, -8], [44, -8]));
    const id = (nom: string) => Object.values(p.etat.modele.annotations!.balises).find((b) => b.nom === nom)!.id;
    await p.commande("figure-fond", { bati: id("MURS"), voirie: id("VOIRIE"), parcelles: "-", format: "dxf" });
    const f = p.etat.fichiers.at(-1)!;
    expect(f.nom).toBe("plan-masse.dxf");
    // Le rectangle bâti est rempli de deux triangles.
    expect(f.texte.match(/\n0\nSOLID\n8\nBATI\n/g)).toHaveLength(2);
    expect(f.texte).toMatch(/\n0\nLINE\n8\nVOIRIE\n/);
    const n = p.etat.fichiers.length;
    expect(await p.commande("figure-fond", { bati: id("VOIRIE"), voirie: "-", parcelles: "-", format: "svg" })).toBeNull();
    expect(p.etat.fichiers).toHaveLength(n);
    expect(p.textes().at(-1)).toMatch(/Rien à dessiner/);
  });
});

describe("extension « Échanges DXF » 1.1 — textes, cotes et hachures", () => {
  const ANNOT = { ...IMPORT, textes: true, cotes: true, hachures: true } as ValeursSaisie;
  const texte = (calque: string, x: number, y: number, t: string) => [0, "TEXT", 8, calque, 10, x, 20, y, 40, 250, 1, t];
  const mtexte = (calque: string, x: number, y: number, t: string) => [0, "MTEXT", 8, calque, 10, x, 20, y, 1, t];
  const cote = (calque: string, genre: number, a: [number, number], b: [number, number], pos: [number, number], angle = 0) => [0, "DIMENSION", 8, calque, 70, genre, 10, pos[0], 20, pos[1], 13, a[0], 23, a[1], 14, b[0], 24, b[1], 50, angle];
  const contour = (x0: number, y0: number, x1: number, y1: number) => [91, 1, 92, 2, 72, 0, 73, 1, 93, 4, 10, x0, 20, y0, 10, x1, 20, y0, 10, x1, 20, y1, 10, x0, 20, y1, 97, 0];
  const aplat = (calque: string, x0: number, y0: number, x1: number, y1: number) => [0, "HATCH", 8, calque, 2, "SOLID", 70, 1, ...contour(x0, y0, x1, y1)];
  // ANSI31 : une famille à 45°, pas de 3,175 unités du dessin, décalage donné dans le repère du dessin.
  const ansi31 = (calque: string, x0: number, y0: number, x1: number, y1: number) => [0, "HATCH", 8, calque, 2, "ANSI31", 70, 0, ...contour(x0, y0, x1, y1), 75, 0, 76, 1, 52, 0, 41, 1, 77, 0, 78, 1, 53, 45, 43, 0, 44, 0, 45, -2.245064, 46, 2.245064, 79, 0];
  const paires = (texte: string) => {
    const l = texte.trim().split("\n");
    const r: [number, string][] = [];
    for (let i = 0; i + 1 < l.length; i += 2) r.push([Number(l[i]), l[i + 1]!]);
    return r;
  };
  const types = (texte: string) => paires(texte).filter(([c, v]) => c === 0 && v !== "SECTION" && v !== "ENDSEC" && v !== "EOF").map(([, v]) => v);
  const faces = (m: Modele) => (JSON.stringify(m.definitions).match(/"materiauRecto":"[^"]+"/g) ?? []).length;
  const PLAN = () =>
    dxf(
      entete(4),
      entites(
        rect("MURS", 0, 0, 12000, 9000),
        texte("TEXTES", 2000, 3000, "Poteau %%c30"),
        mtexte("TEXTES", 8000, 3000, "{\\fArial|b1;Chambre}\\PNord"),
        cote("COTES", 0, [0, 0], [12000, 0], [0, -1500]),
        cote("COTES", 1, [0, 0], [12000, 9000], [-1000, 1000]),
        cote("COTES", 2, [0, 0], [12000, 0], [0, -1500]),
        aplat("MURS", 0, 0, 12000, 9000),
      ),
    );

  it("propose les cases Textes, Cotes et Hachures avec leurs comptes", async () => {
    const p = planche();
    p.fichier(PLAN());
    await p.commande("importer", ANNOT);
    const champs = p.saisies[0]!.champs as { id: string; libelle: string }[];
    const libelle = (id: string) => champs.find((c) => c.id === id)?.libelle;
    expect(libelle("textes")).toBe("Textes (TEXT, MTEXT) : 2");
    expect(libelle("cotes")).toBe("Cotes linéaires (DIMENSION) : 3");
    expect(libelle("hachures")).toBe("Hachures en faces avec matière (HATCH) : 1");
    // Aplat plein seulement : pas d'échelle demandée.
    expect(libelle("echelle")).toBeUndefined();
  });

  it("reprend textes et cotes linéaires comme annotations balisées par calque, dit ce qui ne l'est pas", async () => {
    const p = planche();
    p.fichier(PLAN());
    await p.commande("importer", ANNOT);
    expect(p.etat.pas).toEqual(["Importer plan.dxf"]);
    const an = p.etat.modele.annotations!;
    const nomBalise = (id?: string) => (id ? an.balises[id]?.nom : undefined);
    const tx = Object.values(an.textes).filter((t) => t.genre === "repere");
    expect(tx.map((t) => t.texte)).toEqual(["Poteau Ø30", "Chambre Nord"]);
    expect(tx.every((t) => nomBalise(t.balise) === "TEXTES")).toBe(true);
    expect(tx[0]).toMatchObject({ ancre: { x: 2, y: 3, z: 0 }, position: { x: 2, y: 3, z: 0 } });
    const co = Object.values(an.cotes).filter((c) => c.genre === "lineaire");
    expect(co).toHaveLength(2);
    expect(co[0]).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 12, y: 0 }, position: { x: 0, y: -1.5 }, direction: "axe-x" });
    expect(co[1]!.direction).toBeUndefined();
    expect(co.every((c) => nomBalise(c.balise) === "COTES")).toBe(true);
    expect(p.textes()).toContain("Annotations reprises : 2 textes, 2 cotes, 1 hachures (faces avec matière).");
    expect(p.textes()).toContain("Textes posés sans leur hauteur ni leur rotation (la Planche ne les porte pas).");
    expect(p.textes()).toContain("1 cote(s) non reprise(s) : 1 angulaire(s), de rayon, de diamètre ou d'ordonnée.");
    // L'aplat plein devient une matière posée sur la face qu'il couvre.
    expect(Object.values(an.materiaux).map((x) => x.nom)).toEqual(["Aplat plein (DXF)"]);
    expect(faces(p.etat.modele)).toBeGreaterThan(0);
  });

  it("cases décochées : rien n'est repris, tout est compté", async () => {
    const p = planche();
    p.fichier(PLAN());
    await p.commande("importer", IMPORT);
    const an = p.etat.modele.annotations!;
    expect(Object.keys(an.textes)).toHaveLength(0);
    expect(Object.keys(an.cotes)).toHaveLength(0);
    expect(faces(p.etat.modele)).toBe(0);
    expect(p.textes().join(" ")).toMatch(/Non repris : .*2 TEXT|Non repris : .*TEXT/);
  });

  it("une hachure à motif demande l'échelle de tracé et crée son motif en mm papier", async () => {
    const p = planche();
    p.fichier(dxf(entete(4), entites(rect("MURS", 0, 0, 4000, 3000), ansi31("MURS", 0, 0, 4000, 3000))));
    await p.commande("importer", { ...ANNOT, echelle: 50 } as ValeursSaisie);
    const champs = p.saisies[0]!.champs as { id: string; valeur: unknown }[];
    expect(champs.find((c) => c.id === "echelle")).toMatchObject({ valeur: 50 });
    const an = p.etat.modele.annotations!;
    const motifs = Object.values(an.motifs ?? {});
    expect(motifs).toHaveLength(1);
    expect(motifs[0]!.familles[0]!.angle).toBe(45);
    // 3,175 mm du dessin au 1:50 = 0,0635 mm papier.
    expect(Math.abs(motifs[0]!.familles[0]!.dy)).toBeCloseTo(0.0635, 4);
    const mat = Object.values(an.materiaux);
    expect(mat.map((x) => x.nom)).toEqual(["Hachure ANSI31 (DXF)"]);
    expect(mat[0]!.motif).toBe(motifs[0]!.id);
    expect(faces(p.etat.modele)).toBeGreaterThan(0);
  });

  it("hachure à deux contours (mur autour d'une pièce) : la bande est hachurée, la pièce reste vide", async () => {
    const p = planche();
    const mur = [0, "HATCH", 8, "MURS", 2, "ANSI31", 70, 0, 91, 2, ...contour(0, 0, 12000, 9000).slice(2), ...contour(200, 200, 11800, 8800).slice(2), 75, 0, 76, 1, 52, 0, 41, 1, 77, 0, 78, 1, 53, 45, 43, 0, 44, 0, 45, -2.245064, 46, 2.245064, 79, 0];
    p.fichier(dxf(entete(4), entites(rect("MURS", 0, 0, 12000, 9000), rect("MURS", 200, 200, 11800, 8800), mur)));
    await p.commande("importer", { ...ANNOT, echelle: 50 } as ValeursSaisie);
    const an = p.etat.modele.annotations!;
    expect(Object.values(an.materiaux).map((x) => x.nom)).toEqual(["Hachure ANSI31 (DXF)"]);
    // Une seule face porte la matière : la bande du mur, pas la pièce.
    expect(faces(p.etat.modele)).toBe(1);
  });

  it("bloc portant un texte : posé éclaté pour le garder, à chaque insertion, et c'est dit", async () => {
    const p = planche();
    const blocs = [0, "SECTION", 2, "BLOCKS", 0, "BLOCK", 8, "0", 2, "REPERE", 10, 0, 20, 0, 0, "LINE", 8, "0", 10, 0, 20, 0, 11, 1000, 21, 0, ...texte("0", 0, 500, "P1"), 0, "ENDBLK", 0, "ENDSEC"];
    const ins = (x: number) => [0, "INSERT", 8, "REPERES", 2, "REPERE", 10, x, 20, 0];
    p.fichier(dxf(entete(4), blocs, entites(ins(0), ins(5000))));
    await p.commande("importer", ANNOT);
    const an = p.etat.modele.annotations!;
    expect(Object.values(an.textes).map((t) => [t.texte, t.genre === "repere" ? t.ancre.x : null])).toEqual([["P1", 0], ["P1", 5]]);
    expect(Object.values(p.etat.modele.definitions).some((d) => d.nom === "REPERE")).toBe(false);
    expect(p.textes()).toContain("2 insertion(s) de blocs portant textes, cotes ou hachures : posée(s) éclatée(s) pour les garder.");
  });

  it("une hachure ne repeint que les faces de son plan de pose", async () => {
    // Face existante de même emprise, 10 m plus haut : elle garde sa matière (aucune).
    const haut = ajouterRectangle(modeleVide(), v3(0, 0, 10), v3(4, 0, 10), v3(0, 3, 10)).modele;
    const p = planche(haut);
    p.fichier(dxf(entete(4), entites(rect("MURS", 0, 0, 4000, 3000), aplat("MURS", 0, 0, 4000, 3000))));
    await p.commande("importer", ANNOT);
    expect(faces(p.etat.modele)).toBe(1);
    const z = JSON.stringify(p.etat.modele.definitions);
    expect(z).toMatch(/"materiauRecto"/);
  });

  it("un modèle qui n'a que des textes et cotes s'exporte", async () => {
    const p = planche();
    p.fichier(dxf(entete(4), entites(texte("TEXTES", 1000, 1000, "Note"), cote("COTES", 0, [0, 0], [4000, 0], [0, -500]))));
    await p.commande("importer", ANNOT);
    await p.commande("exporter", { contenu: "modele", unite: "4", calques: true, arcs: true, annotations: true, hauteur: 0.25, nom: "notes.dxf" });
    expect(p.textes().at(-1)).toBe("DXF écrit : 0 traits, 0 arcs et cercles, 1 textes, 1 cotes, 3 calques.");
    expect(types(p.etat.fichiers.at(-1)!.texte)).toEqual(expect.arrayContaining(["TEXT", "DIMENSION"]));
  });

  it("le texte saisi d'une cote sort tel quel, jamais remplacé par la valeur mesurée (X-101)", async () => {
    const p = planche();
    p.fichier(dxf(entete(4), entites(cote("COTES", 0, [0, 0], [4000, 0], [0, -500]), cote("COTES", 0, [0, 0], [3000, 0], [0, -900]))));
    await p.commande("importer", ANNOT);
    const [id] = Object.values(p.etat.modele.annotations!.cotes).filter((c) => c.genre === "lineaire" && c.b.x - c.a.x === 4).map((c) => c.id);
    p.etat.modele = modifierAnnotations(p.etat.modele, (an) => { an.cotes[id!] = { ...an.cotes[id!]!, texteForce: "4,00 à vérifier" }; }).modele;
    await p.commande("exporter", { contenu: "modele", unite: "4", calques: true, arcs: true, annotations: true, hauteur: 0.25, nom: "force.dxf" });
    const v = paires(p.etat.fichiers.at(-1)!.texte), textes = (type: string) => v.flatMap(([c, x], i) => (c === 0 && x === type ? [v.slice(i + 1).find(([d]) => d === 1)![1]] : []));
    const ecrit = "4,00 \\U+00E0 v\\U+00E9rifier";
    expect(textes("DIMENSION").sort()).toEqual(["", ecrit]);
    expect(textes("TEXT")).toContain(ecrit);
    expect(textes("TEXT").filter((x) => /^4/.test(x as string))).toEqual([ecrit]);
    expect(textes("TEXT").some((x) => /^3/.test(x as string))).toBe(true);
  });

  it("le texte saisi d'une cote est gardé à la lecture, la mesure aussi ; un nombre qui n'est pas la mesure est dit", async () => {
    const p = planche(), saisie = (x: number, t: string) => [...cote("COTES", 0, [0, 0], [x, 0], [0, -x / 10]), 1, t];
    p.fichier(dxf(entete(4), entites(saisie(4000, "4,00 \\U+00E0 v\\U+00E9rifier"), saisie(3000, "<>"), saisie(2500, "<> env."), saisie(2000, "2,00"), saisie(1500, "1500"), saisie(1200, " "), saisie(4300, "4,50"), saisie(1000, "{\\fArial|b0;100}"), saisie(900, "95 cm"))));
    await p.commande("importer", ANNOT);
    const lues = Object.values(p.etat.modele.annotations!.cotes).flatMap((c) => (c.genre === "lineaire" ? [[Math.round(c.b.x * 1000), c.texteForce ?? null]] : []));
    expect(lues).toEqual([[4000, "4,00 à vérifier"], [3000, null], [2500, "2500 env."], [2000, "2,00"], [1500, "1500"], [1200, null], [4300, "4,50"], [1000, "100"], [900, "95 cm"]]);
    const c = Object.values(p.etat.modele.annotations!.cotes).find((x) => x.texteForce === "4,50")!;
    expect(valeurCote(p.etat.modele, c)).toBeCloseTo(4.3, 9);
    expect(p.textes()).toContain("7 cote(s) gardent le texte saisi dans le DXF ; leur longueur mesurée se lit dans Info entité. 2 cote(s) annoncent un autre nombre que leur longueur : « 4,50 » pour 4,300 m, « 95 cm » pour 0,900 m.");
    // Écrit puis relu : les mêmes textes.
    await p.commande("exporter", { contenu: "modele", unite: "4", calques: true, arcs: true, annotations: true, hauteur: 0.25, nom: "force.dxf" });
    const q = planche();
    q.fichier(p.etat.fichiers.at(-1)!.texte);
    await q.commande("importer", ANNOT);
    expect(Object.values(q.etat.modele.annotations!.cotes).map((x) => x.texteForce ?? null).sort()).toEqual(lues.map(([, t]) => t).sort());
  });

  it("exporte textes (calque TEXTES) et cotes (calque COTES, bloc de cote) relus à l'import", async () => {
    const p = planche();
    p.fichier(PLAN());
    await p.commande("importer", ANNOT);
    await p.commande("exporter", { contenu: "modele", unite: "4", calques: true, arcs: true, annotations: true, hauteur: 0.25, nom: "plan.dxf" });
    const f = p.etat.fichiers.at(-1)!;
    expect(p.textes().at(-1)).toMatch(/^DXF écrit : \d+ traits, 0 arcs et cercles, 2 textes, 2 cotes, \d+ calques\.$/);
    const v = paires(f.texte);
    const calques = v.filter(([c], i) => c === 2 && v[i - 1]?.[1] === "LAYER").map(([, x]) => x);
    expect(calques).toEqual(expect.arrayContaining(["TEXTES", "COTES"]));
    expect(types(f.texte).filter((t) => t === "DIMENSION")).toHaveLength(2);
    expect(f.texte).toMatch(/\*D1/);
    // Relu : mêmes textes et deux cotes linéaires.
    const q = planche();
    q.fichier(f.texte);
    await q.commande("importer", ANNOT);
    const an = q.etat.modele.annotations!;
    expect(Object.values(an.textes).map((t) => t.texte).sort()).toEqual(["Chambre Nord", "Poteau Ø30"]);
    expect(Object.values(an.cotes)).toHaveLength(2);
  });
});
