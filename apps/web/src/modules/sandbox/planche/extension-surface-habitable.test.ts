/**
 * Extension « Surfaces réglementaires », onglet Surface habitable (suite du cas 3, n° 4, D9-F15e-002 ; protocole 1.9) :
 * logements, rattachement des locaux, déductions, parties sous le seuil (bande de la ligne de hauteur), annexes, export.
 * Le paquet livré tourne dans le vrai exécutant, servi par les vrais services ; le moteur plan simulé travaille sur des
 * rectangles alignés (union exacte par découpage en cellules). Règles, locaux et programme sont des données d'essai,
 * pas des valeurs réglementaires.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANNOTATIONS_VIDES, ajouterNiveau, baliserOccurrences, creerExecutantExtension, creerFonctionsPlanche, creerLocal, modeleVide, type AccesPlanche, type AdaptateurBooleens, type AvisExtension, type ExecutantExtension, type Id, type Maillage, type Modele, type PaquetExtension, type PolygonePlan } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type WorkerExtension } from "./hote-extensions";

const PAQUET = JSON.parse(readFileSync(fileURLToPath(new URL("../../../../extensions/surfaces-reglementaires/surfaces-reglementaires.fadi-addon.json", import.meta.url)), "utf8")) as PaquetExtension;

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

type Boite = { x0: number; x1: number; y0: number; y1: number };
const boite = (pts: readonly (readonly number[])[]): Boite => ({ x0: Math.min(...pts.map((p) => p[0]!)), x1: Math.max(...pts.map((p) => p[0]!)), y0: Math.min(...pts.map((p) => p[1]!)), y1: Math.max(...pts.map((p) => p[1]!)) });
const rect = (b: Boite): PolygonePlan => ({ exterieur: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], trous: [] });
const boiteMaillage = (m: Maillage) => {
  const pts: number[][] = [];
  for (let i = 0; i < m.positions.length; i += 3) pts.push([m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!]);
  return { ...boite(pts), z0: Math.min(...pts.map((p) => p[2]!)), z1: Math.max(...pts.map((p) => p[2]!)) };
};
/** Union exacte de rectangles alignés : cellules couvertes de la grille des abscisses et ordonnées. */
function unionRectangles(ps: readonly PolygonePlan[]): PolygonePlan[] {
  const bs = ps.map((p) => boite(p.exterieur));
  const xs = [...new Set(bs.flatMap((b) => [b.x0, b.x1]))].sort((a, b) => a - b);
  const ys = [...new Set(bs.flatMap((b) => [b.y0, b.y1]))].sort((a, b) => a - b);
  const sortie: PolygonePlan[] = [];
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++) {
      const cx = (xs[i]! + xs[i + 1]!) / 2;
      const cy = (ys[j]! + ys[j + 1]!) / 2;
      if (bs.some((b) => b.x0 < cx && cx < b.x1 && b.y0 < cy && cy < b.y1)) sortie.push(rect({ x0: xs[i]!, x1: xs[i + 1]!, y0: ys[j]!, y1: ys[j + 1]! }));
    }
  return sortie;
}
const MOTEUR: AdaptateurBooleens = {
  union: (a) => a,
  difference: (a) => a,
  intersection: (a) => a,
  plans: {
    coupe: (ms, h) => unionRectangles(ms.map(boiteMaillage).filter((b) => b.z0 < h && h < b.z1).map(rect)),
    projection: (ms) => unionRectangles(ms.map(boiteMaillage).map(rect)),
    union: (ps) => unionRectangles(ps),
  },
};

/**
 * Étage R+1 (altitude 0) : Séjour 6 × 5 avec une gaine 0,5 × 0,5 balisée « Gaine », Chambre 4 × 3, Combles 4 × 4 dont une
 * bande 4 × 1,5 sous la ligne de hauteur 1,80 m, Bains 2 × 3 sans hauteur, Balcon 2 × 2, Cave 3 × 2.
 */
function etage(): { modele: Modele; locaux: Record<string, Id> } {
  const f = creerFonctionsPlanche(modeleVide());
  const gaine = f.api.grouper(f.api.boite([1, 1, 0], 0.5, 0.5, 3) as Id[], "Gaine") as Id;
  const avant = new Set([...Object.keys(f.modele().racine.faces), ...Object.keys(f.modele().racine.aretes)]);
  f.api.rectangle([0, -4, 0], [4, 0, 0], [0, 1.5, 0]);
  const bande = [...Object.keys(f.modele().racine.faces), ...Object.keys(f.modele().racine.aretes)].filter((id) => !avant.has(id));
  f.api.grouper(bande, "Comble sous 1,80 m — 6,00 m²");
  const pieces: [string, number[], number[], number[], number | undefined, string | undefined][] = [
    ["Séjour", [0, 0, 0], [6, 0, 0], [0, 5, 0], 2.5, undefined],
    ["Chambre 1", [6, 0, 0], [4, 0, 0], [0, 3, 0], 2.5, undefined],
    ["Combles", [0, -4, 0], [4, 0, 0], [0, 4, 0], 2.5, undefined],
    ["Bains", [6, 3, 0], [2, 0, 0], [0, 2, 0], undefined, undefined],
    ["Balcon", [10, 0, 0], [2, 0, 0], [0, 2, 0], 2.5, "extérieur"],
    ["Cave", [20, 0, 0], [3, 0, 0], [0, 2, 0], 2.2, undefined],
  ];
  const faces = pieces.map(([, coin, a, b]) => f.api.rectangle(coin, a, b) as Id);
  let m = f.modele();
  const an = m.annotations ?? ANNOTATIONS_VIDES;
  m = { ...m, annotations: { ...an, balises: { ...an.balises, "b-ga": { id: "b-ga", nom: "Gaine", couleur: "#888888", visible: true } } } };
  m = baliserOccurrences(m, [gaine], "b-ga").modele;
  const n = ajouterNiveau(m, { nom: "R+1", altitude: 0, hauteur: 3 });
  if (!n.ok) throw new Error(n.erreur);
  m = n.modele;
  const locaux: Record<string, Id> = {};
  pieces.forEach(([nom, , , , hauteur, usage], i) => {
    const r = creerLocal(m, faces[i]!, { numero: String(i + 1).padStart(3, "0"), nom, ...(hauteur ? { hauteur } : {}), ...(usage ? { usage } : {}) });
    if (!r.ok) throw new Error(`${nom} : ${r.erreur}`);
    m = r.modele;
    locaux[nom] = r.id;
  });
  return { modele: m, locaux };
}

const REGLES = {
  format: "fadi-regles-surfaces/1",
  jeux: [{ id: "essai", libelle: "Jeu d'essai", version: "1", date: "2026-11-28", regles: {
    shab: { seuilHauteur: 1.8, hauteurCoupe: 1, deductions: [{ balise: "Gaine", motif: "essai" }], annexes: [{ genre: "balcon", motif: "essai" }], source: "Essai, pas un texte réglementaire", relu: false },
  } }],
};

type Cellule = string | { genre: string; champ: string; valeur: unknown; choix?: { valeur: string; libelle: string }[] };
type Etat = { onglet: string; sousVue: string | null; colonnes: string[]; lignes: { genre: string; id?: string; cle?: string; cellules: Cellule[]; ton?: string }[]; resultats: { libelle: string; valeur: string; ton?: string }[]; vide: string | null; encart: string | null };

function planche(modele: Modele) {
  const etat = { modele, pas: [] as string[], avis: [] as AvisExtension[], envois: [] as unknown[], enregistres: [] as { nom: string; texte: string }[], saisies: [] as string[] };
  let aOuvrir: { nom: string; texte: string } | null = null;
  let reponseSaisie: Record<string, string> | null = null;
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => [],
    dans: () => undefined,
    appliquer: (travail, nom) => {
      etat.modele = travail;
      etat.pas.push(nom);
      return true;
    },
    selectionner: () => {},
    separateur: () => ",",
    booleens: () => MOTEUR,
    referenceNGF: () => null,
  };
  const h = creerHoteExtension(PAQUET, {
    creer: creerFaux,
    acces,
    surAvis: (a) => void etat.avis.push(a),
    saisir: (d) => (etat.saisies.push(JSON.stringify(d)), { reponse: Promise.resolve(reponseSaisie), fermer: () => {} }),
    panneau: { envoyer: (_p, d) => (etat.envois.push(d), true), ouvrir: () => true },
    fichiers: {
      ouvrir: () => ({ reponse: Promise.resolve(aOuvrir), fermer: () => {} }),
      enregistrer: (d) => (etat.enregistres.push(d as unknown as { nom: string; texte: string }), { reponse: Promise.resolve(true), fermer: () => {} }),
      archiver: async () => ({ ok: true, archive: { id: "archive-essai", empreinte: "a".repeat(64), ajouteLe: "2026-11-28T11:00:00.000Z" } }),
    },
  });
  const commande = async (id: string) => {
    const issue = await h.appeler("demande", `commande.${id}`, { langue: "fr" });
    if (issue.genre !== "fini") throw new Error(`commande ${id} : ${JSON.stringify(issue)}`);
    return etat.envois.at(-1) as Etat;
  };
  const action = async (nom: string, donnees: Record<string, unknown> = {}) => {
    const issue = await h.appeler("demande", `panneau.surfaces.${nom}`, { langue: "fr", onglet: "habitable", ...donnees });
    if (issue.genre !== "fini") throw new Error(`action ${nom} : ${JSON.stringify(issue)}`);
    return issue.resultat as Etat;
  };
  return { etat, commande, action, fichier: (texte: string, nom: string) => void (aOuvrir = { nom, texte }), repondre: (r: Record<string, string> | null) => void (reponseSaisie = r), textes: () => etat.avis.map((a) => a.texte) };
}

/** Logements A et B ; A : Séjour, Chambre 1, Combles, Balcon (annexe) ; B : Bains ; Cave annexe sans logement. */
async function rattache(p: ReturnType<typeof planche>, locaux: Record<string, Id>) {
  p.repondre({ nom: "Logement A" });
  await p.action("nouveau-logement");
  p.repondre({ nom: "Logement B" });
  await p.action("nouveau-logement");
  for (const n of ["Séjour", "Chambre 1", "Combles", "Balcon"]) await p.action("rattacher", { id: locaux[n], logement: "lg1" });
  await p.action("rattacher", { id: locaux["Bains"], logement: "lg2" });
  await p.action("rattacher", { id: locaux["Balcon"], annexe: true });
  return p.action("rattacher", { id: locaux["Cave"], annexe: true });
}

describe("extension « Surfaces réglementaires » — surface habitable", () => {
  it("commande Ctrl+Maj+Espace, Maj+B, Maj+H avec son icône ; protocole 1.9", () => {
    const c = PAQUET.fiche.commandes.find((x) => x.id === "surface-habitable");
    expect(c).toMatchObject({ raccourci: "Ctrl+Maj+Espace, Maj+B, Maj+H", icone: "habitable.svg" });
    expect(PAQUET.pages["habitable.svg"]).toMatch(/^<svg/);
    expect(PAQUET.fiche.protocole).toBe("1.9");
    // Aucun seuil ni hauteur de coupe codés : ils viennent de la table chargée.
    expect(PAQUET.code).not.toMatch(/seuilHauteur\s*[:=]\s*\d/);
  });

  it("sans logement, la commande ouvre le rattachement ; logements nommés et locaux rattachés, un pas d'annulation chacun", async () => {
    const { modele, locaux } = etage();
    const p = planche(modele);
    const e0 = await p.commande("surface-habitable");
    expect(e0).toMatchObject({ onglet: "habitable", sousVue: "logements" });
    expect(e0.colonnes).toEqual(["Local", "Niveau", "Logement", "Annexe"]);
    expect(e0.lignes).toHaveLength(6);
    const e = await rattache(p, locaux);
    expect(p.etat.saisies[0]).toMatch(/Logement A/);
    expect(p.etat.pas).toHaveLength(9);
    const sejour = e.lignes.find((l) => l.cle === locaux["Séjour"])!;
    expect(sejour.cellules[1]).toBe("R+1");
    expect(sejour.cellules[2]).toMatchObject({ genre: "choix", valeur: "lg1" });
    expect((sejour.cellules[2] as { choix: { libelle: string }[] }).choix.map((c) => c.libelle)).toEqual(["aucun", "Logement A", "Logement B"]);
    expect(e.lignes.find((l) => l.cle === locaux["Cave"])!.cellules.slice(2)).toEqual([expect.objectContaining({ valeur: "" }), expect.objectContaining({ genre: "case", valeur: true })]);
    // Un nom déjà pris est refusé, sans pas d'annulation.
    p.repondre({ nom: "logement a" });
    await p.action("nouveau-logement");
    expect(p.textes().at(-1)).toMatch(/déjà ce nom/);
    expect(p.etat.pas).toHaveLength(9);
  });

  it("sans règle : le sol est mesuré, déductions, seuil et SHAB « non évaluée »", async () => {
    const { modele, locaux } = etage();
    const p = planche(modele);
    await p.commande("surface-habitable");
    await rattache(p, locaux);
    const e = await p.action("retour");
    expect(e.sousVue).toBeNull();
    expect(e.colonnes).toEqual(["Logement · local", "Sol", "Déductions", "Sous le seuil", "SHAB"]);
    expect(e.lignes[0]!.cellules).toEqual(["Séjour", "30,00 m²", "non évaluée", "non évaluée", "non évaluée"]);
    expect(e.encart).toMatch(/^Aucune table de règles/);
  });

  it("avec la règle : gaine déduite, bande sous 1,80 m, local sans hauteur non évalué, annexe listée, écart au programme", async () => {
    const { modele, locaux } = etage();
    const p = planche(modele);
    await p.commande("surface-habitable");
    p.fichier(JSON.stringify(REGLES), "regles.json");
    await p.action("charger-regles", { onglet: "regles" });
    await rattache(p, locaux);
    p.fichier("logement;surface\nLogement A;60\n", "programme.csv");
    await p.action("charger-programme", { onglet: "programme" });
    const e = await p.action("etat", { onglet: "habitable" });
    expect(e.sousVue).toBeNull();
    expect(e.colonnes).toEqual(["Logement · local", "Sol", "Déductions", "≤ 1,80 m", "SHAB"]);
    expect(e.lignes.map((l) => [l.genre, ...l.cellules])).toEqual([
      ["ligne", "Séjour", "30,00 m²", "0,25 m²", "0,00 m²", "29,75 m²"],
      ["ligne", "Chambre 1", "12,00 m²", "0,00 m²", "0,00 m²", "12,00 m²"],
      ["ligne", "Combles", "16,00 m²", "0,00 m²", "6,00 m²", "10,00 m²"],
      ["total", "Logement A", "58,00 m²", "0,25 m²", "6,00 m²", "51,75 m²"],
      ["ligne", "Bains", "4,00 m²", "0,00 m²", "non évaluée", "non évaluée"],
      ["total", "Logement B", "4,00 m²", "0,00 m²", "non évaluée", "non évaluée"],
    ]);
    const r = Object.fromEntries(e.resultats.map((x) => [x.libelle, x]));
    expect(r["Annexes exclues · Logement A"]!.valeur).toBe("Balcon 4,00 m² (annexe listée)");
    // Combles a une partie sous le seuil : le volume habitable n'est pas évalué.
    expect(r["Volume habitable · Logement A"]!.valeur).toBe("non évalué");
    expect(r["Écart au programme (60,00 m²) · Logement A"]).toMatchObject({ valeur: "−8,25 m²", ton: "alerte" });
    expect(r["Écart au programme · Logement B"]!.valeur).toBe("non évalué");
    // Toucher une ligne ouvre le rattachement ; toucher l'onglet revient au calcul.
    expect((await p.action("choisir", { id: e.lignes[0]!.id })).sousVue).toBe("logements");
    expect((await p.action("retour")).sousVue).toBeNull();
    expect(JSON.stringify(e)).not.toMatch(/NaN/);
  });

  it("volume habitable quand chaque local a sa hauteur et aucune partie sous le seuil ; export local par local", async () => {
    const { modele, locaux } = etage();
    const p = planche(modele);
    await p.commande("surface-habitable");
    p.fichier(JSON.stringify(REGLES), "regles.json");
    await p.action("charger-regles", { onglet: "regles" });
    await rattache(p, locaux);
    await p.action("rattacher", { id: locaux["Combles"], logement: "" });
    // Toucher l'onglet revient au calcul.
    const e = await p.action("retour");
    // (29,75 + 12) × 2,5.
    expect(e.resultats.find((x) => x.libelle === "Volume habitable · Logement A")!.valeur).toBe("104,38 m³");
    await p.action("exporter-shab");
    const csv = p.etat.enregistres.at(-1)!;
    expect(csv.nom).toBe("surface-habitable.csv");
    const lignes = csv.texte.replace(/^﻿/, "").trim().split("\r\n");
    expect(lignes[0]).toBe("Logement;Local;Niveau;Sol (m²);Déductions (m²);Sous le seuil (m²);SHAB (m²);Exclusion");
    expect(lignes).toContain("Logement A;Séjour;R+1;30,00;0,25;0,00;29,75;déduit : Gaine (essai)");
    expect(lignes).toContain("Logement A;Balcon;R+1;4,00;0,00;0,00;0;annexe exclue : essai");
    expect(lignes).toContain("Logement B;Bains;R+1;4,00;0,00;non évaluée;non évaluée;hauteur inconnue");
    expect(lignes.some((l) => l.includes("Cave"))).toBe(false);
  });

  it("revue de #560 : logement créé sans local, le rattachement reste ouvert ; liste trop longue refusée sans pas", async () => {
    const { modele } = etage();
    const p = planche(modele);
    await p.commande("surface-habitable");
    p.repondre({ nom: "Logement A" });
    await p.action("nouveau-logement");
    expect((await p.action("retour")).sousVue).toBe("logements");
    const pas = p.etat.pas.length;
    let i = 0;
    while (p.etat.pas.length === pas + i && i < 60) {
      p.repondre({ nom: `${String(i).padStart(3, "0")} ${"x".repeat(56)}` });
      await p.action("nouveau-logement");
      i++;
    }
    // Les noms longs remplissent la valeur avant 60 logements : le suivant est refusé, rien n'est écrit.
    expect(i).toBeLessThan(60);
    expect(p.textes().at(-1)).toMatch(/trop longue/);
    expect(p.etat.pas).toHaveLength(pas + i - 1);
  });

  it("revue de #560 : un objet à déduire non fermé laisse les déductions « non évaluées », signalé et exporté", async () => {
    const { modele, locaux } = etage();
    const f = creerFonctionsPlanche(modele);
    const plat = f.api.grouper([f.api.rectangle([3, 3, 0.5], [0.5, 0, 0], [0, 0.5, 0]) as Id], "Plaque") as Id;
    const m = baliserOccurrences(f.modele(), [plat], "b-ga").modele;
    const p = planche(m);
    await p.commande("surface-habitable");
    p.fichier(JSON.stringify(REGLES), "regles.json");
    await p.action("charger-regles", { onglet: "regles" });
    await rattache(p, locaux);
    const e = await p.action("retour");
    expect(e.lignes[0]!.cellules).toEqual(["Séjour", "30,00 m²", "non évaluée", "non évaluée", "non évaluée"]);
    expect(e.resultats.find((x) => x.ton === "alerte" && x.valeur.includes("non fermés"))).toBeTruthy();
    await p.action("exporter-shab");
    expect(p.etat.enregistres.at(-1)!.texte).toMatch(/Séjour;R\+1;30,00;non évaluée;non évaluée;non évaluée;"?objets à déduire non fermés : déductions non évaluées"?\r\n/);
  });
});
