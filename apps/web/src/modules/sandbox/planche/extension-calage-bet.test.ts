/**
 * Extension « Coordination et structure », calage partagé avec le BET (suite du cas 3, n° 16, D4-F22-017 ; protocole
 * 1.10) : export du fichier de calage (origine, rotation du point de base, niveaux, axes de trame, hypothèses saisies) et
 * import d'un fichier du BET comparé au modèle en millimètres, rien n'est recalé. Le paquet livré tourne dans le vrai
 * exécutant, servi par les vrais services de la Planche. Niveaux, trame et point de base sont des données d'essai.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANNOTATIONS_VIDES, REGLAGES_DEFAUT, ajouterNiveau, baliserOccurrences, creerExecutantExtension, creerFonctionsPlanche, modeleVide, modifierAnnotations, v3, type AccesPlanche, type AvisExtension, type ExecutantExtension, type Id, type Modele, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type WorkerExtension } from "./hote-extensions";

const PAQUET = JSON.parse(readFileSync(fileURLToPath(new URL("../../../../extensions/coordination-structure/coordination-structure.fadi-addon.json", import.meta.url)), "utf8")) as PaquetExtension;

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

/**
 * Trame 1 · 2 · 3 (files verticales x = 0 ; 5,40 ; 10,80) et A · B · C (files horizontales y = 0 ; 5,40 ; 10,80), bulles
 * à 0,4 m du bout de chaque file, dans un groupe balisé « Trame » ; niveaux RDC, R+1, R+2 ; point de base tourné de 12,5°.
 */
function projet(avecPointDeBase = true): Modele {
  const f = creerFonctionsPlanche(modeleVide());
  const avant = new Set(Object.keys(f.modele().racine.aretes));
  for (const x of [0, 5.4, 10.8]) f.api.ligne([x, -1.5, 0], [x, 12.3, 0]);
  for (const y of [0, 5.4, 10.8]) f.api.ligne([-1.5, y, 0], [12.3, y, 0]);
  const files = Object.keys(f.modele().racine.aretes).filter((id) => !avant.has(id));
  // Les files se croisent : leurs faces fermées ne sont pas des traits de trame.
  const faces = Object.keys(f.modele().racine.faces);
  const groupe = f.api.grouper([...files, ...faces], "Trame 1–3 / A–C") as Id;
  let m = f.modele();
  const an = m.annotations ?? ANNOTATIONS_VIDES;
  m = { ...m, annotations: { ...an, balises: { ...an.balises, "b-tr": { id: "b-tr", nom: "Trame", couleur: "#c0392b", visible: true } } } };
  m = baliserOccurrences(m, [groupe], "b-tr").modele;
  m = modifierAnnotations(m, (a) => {
    const bulle = (id: string, x: number, y: number, texte: string) => void (a.textes[id] = { id, genre: "repere", ancre: v3(x, y, 0), position: v3(x, y, 0), texte });
    [["1", 0], ["2", 5.4], ["3", 10.8]].forEach(([t, x]) => bulle(`t-${t}`, x as number, -1.9, t as string));
    [["A", 0], ["B", 5.4], ["C", 10.8]].forEach(([t, y]) => bulle(`t-${t}`, -1.9, y as number, t as string));
    // Un texte qui n'est pas une bulle (loin du bout des files) n'est jamais pris pour un nom d'axe.
    bulle("t-note", 5.4, 30, "Note");
    if (avecPointDeBase) a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: { e: 2600000, n: 1200000, systeme: "EPSG:2056", rotation: 12.5 } };
  }).modele;
  for (const [nom, altitude] of [["RDC", 0], ["R+1", 2.93], ["R+2", 5.86]] as const) {
    const r = ajouterNiveau(m, { nom, altitude, hauteur: 2.93 });
    if (!r.ok) throw new Error(r.erreur);
    m = r.modele;
  }
  return m;
}

type Ligne = { cellules: string[]; ton?: string };
type Export = { vue: "envoi"; origine: string; rotation: string; niveaux: string[][]; axes: string[][]; hypotheses: string; noteRotation: string | null };
type Import = { vue: "reception"; fichier: string | null; lignes: Ligne[]; resume: string | null; vide: string | null; note: string };

function planche(modele: Modele) {
  const etat = { modele, pas: [] as string[], avis: [] as AvisExtension[], envois: [] as unknown[], ouverts: [] as string[], enregistres: [] as { nom: string; texte: string }[] };
  let aOuvrir: { nom: string; texte: string } | null = null;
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
  };
  const h = creerHoteExtension(PAQUET, {
    creer: creerFaux,
    acces,
    surAvis: (a) => void etat.avis.push(a),
    panneau: { envoyer: (p, d) => (p === "calage" && etat.envois.push(d), true), ouvrir: (p) => (etat.ouverts.push(p), true) },
    fichiers: {
      ouvrir: () => ({ reponse: Promise.resolve(aOuvrir), fermer: () => {} }),
      enregistrer: (d) => (etat.enregistres.push(d as unknown as { nom: string; texte: string }), { reponse: Promise.resolve(true), fermer: () => {} }),
      archiver: async () => ({ ok: true, archive: { id: "archive-essai", empreinte: "a".repeat(64), ajouteLe: "2026-11-28T22:00:00.000Z" } }),
    },
  });
  const commande = async (id: string) => {
    const issue = await h.appeler("demande", `commande.${id}`, { langue: "fr" });
    if (issue.genre !== "fini") throw new Error(`commande ${id} : ${JSON.stringify(issue)}`);
    return etat.envois.at(-1);
  };
  const action = async (nom: string, donnees: Record<string, unknown> = {}) => {
    const issue = await h.appeler("demande", `panneau.calage.${nom}`, { langue: "fr", ...donnees });
    if (issue.genre !== "fini") throw new Error(`action ${nom} : ${JSON.stringify(issue)}`);
    return issue.resultat;
  };
  return { etat, commande, action, fichier: (texte: string, nom: string) => void (aOuvrir = { nom, texte }), textes: () => etat.avis.map((a) => a.texte) };
}

const BET = ["# Calage pour le BET — Fadi 1", "date = 2026-11-28", "origine = 0 ; 0 ; 0", "rotation = 12.5", "niveau = R+1 ; 2.930", "niveau = R+2 ; 5.872", "axe = 2 ; 90 ; 5.402", "hypothese = charges d'exploitation à confirmer"].join("\n");

describe("extension « Coordination et structure » — calage partagé avec le BET", () => {
  it("export : origine locale, rotation du point de base, niveaux, axes nommés par leurs bulles", async () => {
    const p = planche(projet());
    const e = (await p.commande("exporter-calage")) as Export;
    expect(p.etat.ouverts).toEqual(["calage"]);
    expect(e).toMatchObject({ vue: "envoi", origine: "x 0,000 · y 0,000 · z ±0,00", rotation: "12,50°", noteRotation: null, hypotheses: "" });
    expect(e.niveaux).toEqual([["RDC", "±0,00"], ["R+1", "+2,93"], ["R+2", "+5,86"]]);
    // Files horizontales (direction 0°) puis verticales (90°) ; « Note », loin du bout des files, n'est pas un axe.
    expect(e.axes).toEqual([["A · B · C", "0,00 · 5,40 · 10,80"], ["1 · 2 · 3", "0,00 · 5,40 · 10,80"]]);
  });

  it("le fichier exporté est daté, lisible, et porte les hypothèses saisies (gardées en un pas)", async () => {
    const p = planche(projet());
    await p.commande("exporter-calage");
    await p.action("exporter", { hypotheses: "Saisies par l'architecte, texte libre" });
    expect(p.etat.pas).toHaveLength(1);
    const f = p.etat.enregistres.at(-1)!;
    expect(f.nom).toBe("calage-bet.txt");
    const l = f.texte.trim().split("\n");
    expect(l[0]).toBe("# Calage pour le BET — Fadi 1");
    expect(l[1]).toMatch(/^date = \d{4}-\d{2}-\d{2}$/);
    expect(l.slice(2)).toEqual(["origine = 0 ; 0 ; 0", "rotation = 12.5000", "niveau = RDC ; 0.0000", "niveau = R+1 ; 2.9300", "niveau = R+2 ; 5.8600", "axe = A ; 0.0000 ; 0.0000", "axe = B ; 0.0000 ; 5.4000", "axe = C ; 0.0000 ; 10.8000", "axe = 1 ; 90.0000 ; 0.0000", "axe = 2 ; 90.0000 ; 5.4000", "axe = 3 ; 90.0000 ; 10.8000", "hypothese = Saisies par l'architecte, texte libre"]);
    // Le même texte réexporté n'ajoute pas de pas d'annulation.
    await p.action("exporter", { hypotheses: "Saisies par l'architecte, texte libre" });
    expect(p.etat.pas).toHaveLength(1);
  });

  it("sans point de base, la rotation est « non évaluée », jamais zéro", async () => {
    const p = planche(projet(false));
    const e = (await p.commande("exporter-calage")) as Export;
    expect(e.rotation).toBe("non évaluée");
    expect(e.noteRotation).toMatch(/point de base/);
    await p.action("exporter");
    expect(p.etat.enregistres.at(-1)!.texte).toMatch(/\nrotation = non évaluée\n/);
  });

  it("import : écarts en mm, hors tolérance et absents marqués, rien n'est recalé ; fichier archivé", async () => {
    const m = projet();
    const p = planche(m);
    p.fichier(BET, "calage-bet.txt");
    let e = (await p.commande("importer-calage")) as Import;
    expect(e).toMatchObject({ vue: "reception", fichier: "calage-bet.txt (archivé)", resume: "Tolérance non saisie : les écarts sont donnés sans marque." });
    e = (await p.action("etat", { tolerance: "5" })) as Import;
    const r = Object.fromEntries(e.lignes.map((l) => [l.cellules[0], l]));
    expect(r["Rotation"]!.cellules).toEqual(["Rotation", "12,50°", "12,50°", "0"]);
    expect(r["Niveau R+1"]).toEqual({ cellules: ["Niveau R+1", "+2,930", "+2,930", "0 mm"], ton: "" });
    expect(r["Niveau R+2"]).toEqual({ cellules: ["Niveau R+2", "+5,860", "+5,872", "12 mm"], ton: "alerte" });
    expect(r["Niveau RDC"]).toEqual({ cellules: ["Niveau RDC", "±0,000", "absent", "non évalué"], ton: "alerte" });
    expect(r["Axe 2"]).toEqual({ cellules: ["Axe 2", "5,400", "5,402", "2 mm"], ton: "" });
    expect(r["Axe C"]).toEqual({ cellules: ["Axe C", "10,800", "absent", "non évalué"], ton: "alerte" });
    // R+2, RDC et les cinq axes absents du fichier.
    expect(e.resume).toBe("7 éléments hors tolérance.");
    expect(e.note).toMatch(/^Rien n'est recalé/);
    // Seul l'import est gardé (un pas) ; les niveaux du modèle n'ont pas bougé.
    expect(p.etat.pas).toHaveLength(1);
    expect(Object.values(p.etat.modele.annotations?.niveaux ?? {}).map((n) => n.altitude).sort()).toEqual([0, 2.93, 5.86]);
  });

  it("un fichier mal formé est refusé avec son motif, rien n'est gardé", async () => {
    const p = planche(projet());
    p.fichier("niveau = R+1 ; 2.93", "x.txt");
    await p.commande("importer-calage");
    expect(p.textes().at(-1)).toMatch(/^Fichier refusé : la première ligne/);
    p.fichier(BET.replace("5.872", "cinq"), "x.txt");
    await p.commande("importer-calage");
    expect(p.textes().at(-1)).toMatch(/ligne 6 : valeur illisible/);
    expect(p.etat.pas).toHaveLength(0);
  });

  it("revue de #562 : un axe de même nom mais d'une autre direction est signalé, sa position n'est pas comparée", async () => {
    const p = planche(projet());
    p.fichier(BET.replace("axe = 2 ; 90 ; 5.402", "axe = 2 ; 0 ; 5.400"), "calage-bet.txt");
    await p.commande("importer-calage");
    const e = (await p.action("etat", { tolerance: "5" })) as Import;
    const r = Object.fromEntries(e.lignes.map((l) => [l.cellules[0], l]));
    expect(r["Axe 2"]).toEqual({ cellules: ["Axe 2", "5,400", "5,400", "direction différente (90,00° / 0,00°)"], ton: "alerte" });
  });
});

