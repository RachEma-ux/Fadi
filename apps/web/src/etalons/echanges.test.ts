/**
 * Étalons d'échange (X-109) : les DXF de `analyses/etalons/echange/` passent dans l'import de Studio et dans l'extension
 * « Échanges DXF » de la Planche, servie par son vrai exécutant et par les vrais services.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, commandesImportDxf, lireDxfStudio, modeleVide as atelierVide } from "@parcours/atelier-model";
import { creerExecutantExtension, modeleVide, type AccesPlanche, type AvisExtension, type ExecutantExtension, type Id, type PaquetExtension, type ValeursSaisie } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type WorkerExtension } from "../modules/sandbox/planche/hote-extensions";
import { lire, tableau } from "./lecture-etalons";

const PAQUET = JSON.parse(readFileSync(fileURLToPath(new URL("../../extensions/echanges-dxf/echanges-dxf.fadi-addon.json", import.meta.url)), "utf8")) as PaquetExtension;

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
        if (!brut.demarrer) return void x?.recevoir(brut);
        x = creerExecutantExtension(brut.demarrer, rendre);
        const erreur = x.demarrer();
        rendre({ demarre: erreur === null, erreur });
      }, 0);
    },
  };
  return w;
}

interface Champ { readonly id: string; readonly valeur?: unknown; readonly choix?: readonly { valeur: string; libelle: string }[] }
function planche() {
  const etat = { modele: modeleVide(), selection: [] as Id[], avis: [] as AvisExtension[], fichiers: [] as string[], champs: [] as Champ[] };
  let [texte, valeurs] = ["", {} as ValeursSaisie];
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => etat.selection,
    dans: () => undefined,
    appliquer: (travail) => { etat.modele = travail; return true; },
    selectionner: (ids) => void (etat.selection = [...ids]),
  };
  const h = creerHoteExtension(PAQUET, {
    creer: creerFaux,
    acces,
    surAvis: (a) => void etat.avis.push(a),
    saisir: (d) => { etat.champs = d.champs as unknown as Champ[]; return { reponse: Promise.resolve(valeurs), fermer: () => {} }; },
    fichiers: {
      ouvrir: () => ({ reponse: Promise.resolve({ nom: "etalon.dxf", texte }), fermer: () => {} }),
      enregistrer: (d) => { etat.fichiers.push(d.texte); return { reponse: Promise.resolve(true), fermer: () => {} }; },
    },
  });
  const jouer = async (commande: string, v: ValeursSaisie, fichier = "") => {
    [texte, valeurs] = [fichier, v];
    const issue = await h.appeler("demande", `commande.${commande}`, { langue: "fr" });
    if (issue.genre !== "fini") throw new Error(JSON.stringify(issue));
  };
  return { etat, jouer };
}
const IMPORT = (unite: string) => ({ unite, espace: "objet", pose: "sol", balises: true, blocs: true, textes: true, cotes: true, hachures: true }) as ValeursSaisie;
const EXPORT = { contenu: "modele", unite: "4", calques: true, arcs: true, annotations: true, hauteur: 0.25, nom: "etalon.dxf" } as ValeursSaisie;
const paires = (dxf: string) => { const l = dxf.trimEnd().split(/\r?\n/); return Array.from({ length: l.length >> 1 }, (_, i) => [Number(l[2 * i]), l[2 * i + 1]!] as const); };
const textesDe = (p: ReturnType<typeof planche>) => Object.values(p.etat.modele.annotations?.textes ?? {}).map((t) => t.texte);

describe("ET-A-08 : fond de géomètre loin de l'origine", () => {
  const FOND = "echange/ET-A-08-fond-geometre.dxf";

  it("ET-A-08 : Studio lit l'unité du fichier, compte chaque entité et garde les longueurs à 0,1 mm", () => {
    const r = lireDxfStudio(lire(FOND));
    expect(r.statut).toBe("pret");
    expect(r.rapport.unite).toEqual({ code: 6, valeur: "m", origine: "fichier" });
    // Le fichier contient 10 entités : 8 reprises, 2 textes listés comme non repris.
    expect(r.rapport.entites.total + r.rapport.nonPris.reduce((s, x) => s + x.nombre, 0)).toBe(10);
    expect(r.rapport.nonPris).toEqual([{ type: "MTEXT", nombre: 1 }, { type: "TEXT", nombre: 1 }]);
    const objets = r.commandes.map((c) => c.params as Record<string, any>);
    const parcelle = objets.find((o) => o["type"] === "rectangle")!;
    expect(Math.abs(parcelle["width"] - 40)).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(parcelle["height"] - 25)).toBeLessThanOrEqual(1e-4);
    expect(parcelle["origin"]).toEqual({ x: 700000, y: 6600000 });
    const bati = objets.find((o) => o["type"] === "polyline")!;
    expect(bati["bulges"]).toEqual([0, 0, 1, 0]);
    for (const l of objets.filter((o) => o["type"] === "line")) expect(Math.abs(Math.hypot(l["end"].x - l["start"].x, l["end"].y - l["start"].y) - 50)).toBeLessThanOrEqual(1e-4);
    expect(objets.find((o) => o["type"] === "circle")!["radius"]).toBeCloseTo(1.25, 6);
  });

  it("ET-A-08 : sans unité déclarée, Studio ne devine rien et l'extension de la Planche demande l'unité", async () => {
    const texte = lire("echange/ET-A-08-sans-unite.dxf");
    const r = lireDxfStudio(texte);
    expect([r.statut, r.rapport.unite.valeur, r.commandes.length]).toEqual(["unite-inconnue", null, 0]);
    expect(lireDxfStudio(texte, { unite: "m" }).rapport.unite.origine).toBe("choix");
    const p = planche();
    await p.jouer("importer", IMPORT("6"), texte);
    const choix = p.etat.champs.find((c) => c.id === "unite")!.choix!;
    expect(choix.length).toBeGreaterThan(1);
    expect(choix.some((c) => /lue dans le fichier/.test(c.libelle))).toBe(false);
    const q = planche();
    await q.jouer("importer", IMPORT("6"), lire(FOND));
    expect(q.etat.champs.find((c) => c.id === "unite")!.choix!.filter((c) => /lue dans le fichier/.test(c.libelle)).map((c) => c.valeur)).toEqual(["6"]);
  });

  it("ET-A-08 : la Planche reprend les textes, accents compris", async () => {
    const p = planche();
    await p.jouer("importer", IMPORT("6"), lire(FOND));
    expect(textesDe(p).sort()).toEqual(["101.25", "Pièce d'eau"]);
  });

  // Produit ici plutôt que déposé : 50 000 lignes de 1 m, même en-tête que l'étalon.
  const grandFond = () => {
    const corps: (string | number)[] = [];
    for (let i = 0; i < 50_000; i++) {
      const [x, y] = [700000 + (i % 250) * 2, 6600000 + Math.floor(i / 250)];
      corps.push(0, "LINE", 8, "PARCELLE", 10, x, 20, y, 11, x + 1, 21, y);
    }
    return [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES", ...corps, 0, "ENDSEC", 0, "EOF"].join("\n");
  };

  it("ET-A-08 : l'Atelier lit un fond de 50 000 entités en entier, en moins de 10 s", () => {
    const etat = appliquerLot(atelierVide(), { requestId: "n", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "n", commands: [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } }] }).etat;
    const texte = grandFond();
    const t0 = performance.now();
    const r = commandesImportDxf(etat, texte, { source: "etalon.dxf", niveauId: "rdc", repere: "local", uniteSiAbsente: "m" });
    expect(performance.now() - t0).toBeLessThan(10_000);
    expect(r.rapport.entites).toEqual([{ type: "LINE", lues: 50_000, importees: 50_000, remarque: null }]);
  }, 30_000);

  // Écart déclaré : Studio refuse au-delà de 20 000 objets par document (refus dit, rien de tronqué).
  it.fails("ET-A-08 (écart) : Studio lit un fond de 50 000 entités", () => {
    expect(lireDxfStudio(grandFond()).rapport.entites.lignes).toBe(50_000);
  }, 30_000);
});

describe("ET-A-07, ET-A-09 : aller-retour DXF", () => {
  it("ET-A-09 : aucun caractère perdu à l'import, à l'export et au réimport", async () => {
    const attendus = tableau("echange/ET-A-09-textes.csv").map((l) => l["texte"]!).sort();
    const p = planche();
    await p.jouer("importer", IMPORT("4"), lire("echange/ET-A-09-textes.dxf"));
    expect(textesDe(p).sort()).toEqual(attendus);
    await p.jouer("exporter", EXPORT);
    const q = planche();
    await q.jouer("importer", IMPORT("4"), p.etat.fichiers.at(-1)!);
    expect(textesDe(q).sort()).toEqual(attendus);
  });

  const lignes = (texte: string) => {
    const r: { calque: string; x: number[] }[] = [];
    let courante: { calque: string; x: number[] } | null = null;
    for (const [c, v] of paires(texte)) {
      if (c === 0) { courante = v === "LINE" ? { calque: "", x: [] } : null; if (courante) r.push(courante); }
      else if (courante && c === 8) courante.calque = v.replace(/\\U\+([0-9A-F]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      else if (courante && [10, 20, 11, 21].includes(c)) courante.x.push(Number(v));
    }
    return r;
  };
  const allerRetour = async () => {
    const p = planche();
    await p.jouer("importer", IMPORT("4"), lire("echange/ET-A-07-calques.dxf"));
    await p.jouer("exporter", EXPORT);
    return { avant: lignes(lire("echange/ET-A-07-calques.dxf")), apres: lignes(p.etat.fichiers.at(-1)!) };
  };

  it("ET-A-07 : aucun calque renommé, accents compris, aucun trait perdu, écart nul à 1e-6 m après l'aller-retour", async () => {
    const { avant, apres } = await allerRetour();
    expect(apres.map((l) => l.calque).sort()).toEqual(avant.map((l) => l.calque).sort());
    for (const a of avant) {
      const b = apres.find((l) => l.calque === a.calque)!;
      const bouts = (x: number[]) => [[x[0]!, x[1]!], [x[2]!, x[3]!]].sort((s, t) => s[0]! - t[0]!).flat();
      bouts(a.x).forEach((v, i) => expect(Math.abs(v - bouts(b.x)[i]!) / 1000, a.calque).toBeLessThanOrEqual(1e-6));
    }
  });

  it("ET-A-07 : le DXF écrit reste en ASCII, et l'Atelier y lit les mêmes noms de calques", async () => {
    const p = planche();
    await p.jouer("importer", IMPORT("4"), lire("echange/ET-A-07-calques.dxf"));
    await p.jouer("exporter", EXPORT);
    const sortie = p.etat.fichiers.at(-1)!;
    expect(sortie).toMatch(/^[\n -~]*$/);
    const etat = appliquerLot(atelierVide(), { requestId: "n", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "n", commands: [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } }] }).etat;
    const { calques } = commandesImportDxf(etat, sortie, { source: "etalon.dxf", niveauId: "rdc", repere: "local", uniteSiAbsente: "m" }).rapport;
    expect(calques).toEqual(expect.arrayContaining(tableau("echange/ET-A-07-calques.csv").map((l) => l["nom"]!)));
  });
});
