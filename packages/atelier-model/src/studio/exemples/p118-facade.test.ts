/**
 * Façade P.118 : provenance des murs de façade, poteaux et baies du corpus. Murs et poteaux : tracé corrigé de 1 cm
 * (`p118-murs-poteaux.json`, extrait de « P. 118 Fadi 21.12.2026 », statut « estimé · choix de conception (non
 * vérifié) »). Baies : projet retenu par le maître d’ouvrage, proposition 2 « Peau flottante » (`p118-retenu-peau-flottante.json`,
 * statut « estimé, non vérifié »). Valeurs copiées sans calcul ; tout le reste du corpus est celui d'avant la reprise.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { convertirExempleP118, NON_REPRESENTES_FACADE_P118, SEUIL_RAMPE_P118, SOURCE_FACADE_P118, STATUT_FACADE_P118, VERSION_CONVERSION_P118 } from "./p118.js";

type Pt = [number, number];
interface Objet { id: string; [k: string]: unknown }
interface Niveau { walls: Objet[]; columns: Objet[]; doors: Objet[]; windows: Objet[]; [k: string]: unknown }
interface MursPoteaux { statut: string; emprise: Record<string, unknown>; murs: { id: string; a: Pt; b: Pt; epaisseur: number }[]; poteaux: { id: string; p: Pt }[] }
interface Retenu {
  extrait: string;
  proposition: string;
  statut: string;
  ouvertures: { id: string; niveau: string; mur: string; mur0: string; t: number; t_ancien: number; largeur: number; hauteur: number; allege: number; centre_s: number; role: string; statut: string }[];
}

const lire = <T>(nom: string): T => JSON.parse(readFileSync(new URL(`../../../../../apps/api/src/data/examples/${nom}`, import.meta.url), "utf8")) as T;
const corpus = lire<{ domains: { levels: unknown; floorDesign: { levels: Record<string, Niveau> } } & Record<string, unknown> }>("p118-native-model.json");
const mursPoteaux = lire<MursPoteaux>("p118-murs-poteaux.json");
const retenu = lire<Retenu>("p118-retenu-peau-flottante.json");
const niveaux = corpus.domains.floorDesign.levels;

/** Champs de baie repris du projet retenu ; le repère (`mark`) et les autres restent ceux du corpus d'avant. */
const CHAMPS_BAIE = ["hostWallId", "t", "width", "height", "sill", "role"] as const;
const H01 = "Parcelle S01 inchangée. Emprise 671,908 m² obtenue par décalage parallèle intérieur à 5,15774 m (murs de façade rentrés de 0,010 m, source P118-baies-et-murs.json du 21.12.2026, statut estimé, non vérifié) ; enveloppe de recul 5 m distincte : 689,233 m².";
/**
 * Empreinte du corpus privé des champs repris (et du texte H01) : la même avant la reprise (corpus 160c8566) et après,
 * donc aucun autre champ, aucun autre objet n'a changé (repères des baies compris).
 */
const EMPREINTE_HORS_REPRISE = "c3159c498a16cfb3";
const NIVEAU: Record<string, string> = { SS: "ss", RDC: "rdc", Mezzanine: "mezz", "R+1": "r1", "R+2": "r2", "R+3": "r3" };

const unique = (famille: (keyof Niveau)[], id: string) => {
  const r = Object.entries(niveaux).flatMap(([nv, L]) => famille.flatMap((f) => (L[f] as Objet[]).filter((o) => o.id === id).map((o) => ({ nv, o }))));
  expect(r, id).toHaveLength(1);
  return r[0]!;
};

describe("Façade P.118 : reprise du projet retenu « Peau flottante »", () => {
  it("les sources versées : statut estimé, aucune position de parcelle", () => {
    expect(mursPoteaux.statut).toBe("estimé · choix de conception (non vérifié)");
    expect(retenu.statut).toBe("estimé, non vérifié ; choix entre les 3 propositions laissé au maître d’ouvrage");
    // Dépôt public : extrait déclaré (nom de personne remplacé), aucune autre valeur changée.
    expect(retenu.extrait).toMatch(/^Projet retenu « Peau flottante » \(21\.12\.2026\), versé tel quel sauf le nom de la personne/);
    expect(retenu.proposition).toBe("P.118 — Veil / Peau flottante");
    for (const o of retenu.ouvertures) expect(o.statut).toBe("proposition 2 « Peau flottante » RETENUE par le maître d’ouvrage le 21.12.2026 · estimé, non vérifié");
    expect(mursPoteaux.emprise).not.toHaveProperty("buildingFootprint");
    for (const nom of ["p118-murs-poteaux.json", "p118-retenu-peau-flottante.json"]) {
      const texte = readFileSync(new URL(`../../../../../apps/api/src/data/examples/${nom}`, import.meta.url), "utf8");
      // Repère local du modèle seulement : aucune coordonnée projetée (6 chiffres avant la virgule), ni système de
      // référence, ni latitude ou longitude, ni titre, ni chemin de fichier d'un serveur.
      expect(texte, nom).not.toMatch(/-?\d{6,}\.\d|EPSG|latitude|longitude|titre foncier|\/(home|srv|mnt)\//i);
    }
  });

  it("les 24 murs de façade ont l'axe corrigé ; épaisseur et le reste inchangés, pas de lineRef inventé", () => {
    expect(mursPoteaux.murs).toHaveLength(24);
    for (const m of mursPoteaux.murs) {
      const { o } = unique(["walls"], m.id);
      expect(o["a"]).toEqual(m.a);
      expect(o["b"]).toEqual(m.b);
      expect(o["thickness"]).toBe(m.epaisseur);
      expect(o).not.toHaveProperty("lineRef");
    }
  });

  it("les 120 poteaux périphériques ont la position corrigée", () => {
    expect(mursPoteaux.poteaux).toHaveLength(120);
    for (const p of mursPoteaux.poteaux) expect(unique(["columns"], p.id).o["p"]).toEqual(p.p);
  });

  it("les 131 baies portent les valeurs du projet retenu, sur un mur hôte du même niveau, t sur le tracé corrigé", () => {
    expect(retenu.ouvertures).toHaveLength(131);
    expect(new Set(retenu.ouvertures.map((b) => b.id)).size).toBe(131);
    const murs = new Map(mursPoteaux.murs.map((m) => [m.id, m]));
    for (const b of retenu.ouvertures) {
      const { nv, o } = unique(["doors", "windows"], b.id);
      expect(nv, b.id).toBe(NIVEAU[b.niveau]);
      expect([o["hostWallId"], o["t"], o["width"], o["height"], o["sill"], o["role"]], b.id).toEqual([b.mur, b.t, b.largeur, b.hauteur, b.allege, b.role]);
      expect(niveaux[nv]!.walls.some((w) => w.id === b.mur)).toBe(true);
      // t se rapporte au tracé corrigé : t × longueur corrigée = abscisse du centre écrite par la source (0,5 mm près).
      const m = murs.get(b.mur)!;
      expect(Math.abs(b.t * Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) - b.centre_s), b.id).toBeLessThan(5e-4);
    }
    // Un seul changement de mur : la sortie des ateliers (le retenu fait foi).
    expect(retenu.ouvertures.filter((b) => b.mur !== b.mur0).map((b) => [b.id, b.mur0, b.mur, b.t])).toEqual([["EX118-rdc-doors-12", "EX118-rdc-EXT-0", "EX118-rdc-EXT-1", 0.530998]]);
  });

  it("rien d'autre ne change : empreinte du corpus privé des champs repris, identique à celle d'avant la reprise", () => {
    const copie = JSON.parse(JSON.stringify(corpus)) as typeof corpus;
    const L = copie.domains.floorDesign.levels;
    const murs = new Set(mursPoteaux.murs.map((m) => m.id));
    const poteaux = new Set(mursPoteaux.poteaux.map((p) => p.id));
    const baies = new Set(retenu.ouvertures.map((b) => b.id));
    for (const n of Object.values(L)) {
      for (const w of n.walls) if (murs.has(w.id)) { delete w["a"]; delete w["b"]; }
      for (const c of n.columns) if (poteaux.has(c.id)) delete c["p"];
      for (const o of [...n.doors, ...n.windows]) if (baies.has(o.id)) for (const k of CHAMPS_BAIE) delete o[k];
    }
    const texte = JSON.stringify(copie);
    expect(texte.split(JSON.stringify(H01)).length).toBe(2);
    const empreinte = createHash("sha256").update(texte.replace(JSON.stringify(H01), '"H01"')).digest("hex").slice(0, 16);
    expect(empreinte).toBe(EMPREINTE_HORS_REPRISE);
  });

  it("conversion v6 : source et statut rappelés, 5 motifs écrits, 11 baies croisées listées sans correction, éléments non représentés déclarés, aucune baie refusée", () => {
    expect(VERSION_CONVERSION_P118).toBe(6);
    expect(STATUT_FACADE_P118).toBe("estimé, non vérifié");
    const conversion = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: corpus.domains.floorDesign });
    expect(conversion.niveauxRefuses).toEqual([]);
    const facades = Object.fromEntries(conversion.niveaux.map((n) => [n.niveauId, n.rapport.facade]));
    expect(Object.keys(facades).filter((k) => facades[k])).toHaveLength(6);
    for (const f of Object.values(facades)) expect(f).toMatchObject({ source: SOURCE_FACADE_P118, statut: STATUT_FACADE_P118, nonRepresentes: [...NON_REPRESENTES_FACADE_P118] });
    expect(NON_REPRESENTES_FACADE_P118).toHaveLength(7);
    expect(NON_REPRESENTES_FACADE_P118[0]).toMatch(/^seconde peau /);
    for (const n of conversion.niveaux) expect(n.rapport.refus.filter((r) => r.famille === "doors" || r.famille === "windows")).toEqual([]);
    // Motifs : ceux écrits par le retenu (champ role non vide), baie par baie.
    const roles = Object.values(facades).flatMap((f) => f!.roles).map((r) => r.baieId).sort();
    expect(roles).toEqual(retenu.ouvertures.filter((b) => b.role !== "").map((b) => b.id).sort());
    expect(roles).toEqual(["EX118-RAMP-PORTAL", "EX118-rdc-doors-10", "EX118-rdc-doors-11", "EX118-rdc-doors-12", "EX118-rdc-doors-9"]);
    // Liste exacte : un douzième croisement serait vu. Signalés, jamais corrigés dans ce lot.
    const croisements = Object.values(facades).flatMap((f) => f!.croisements.map((c) => `${c.baieId} · ${c.par.famille} ${c.par.id} · ${c.distanceCentre}`));
    expect(croisements).toEqual([
      "EX118-mezz-windows-12 · walls EX118-mezz-V819-GARDE-FRONT · 1.026",
      "EX118-mezz-windows-21 · walls EX118-mezz-V819-GARDE-VIDE-TRANS · -1.209",
      "EX118-r1-windows-16 · walls EX118-r1-W-020 · 0.584",
      "EX118-r1-windows-20 · walls EX118-r1-W-018 · 0.673",
      "EX118-r1-windows-22 · walls EX118-r1-W-019 · 0.179",
      "EX118-r1-windows-24 · walls EX118-r1-W-021 · 0.745",
      "EX118-r2-windows-24 · walls EX118-r2-W-018 · 0.745",
      "EX118-r3-windows-16 · walls EX118-r3-W-020 · 0.584",
      "EX118-r3-windows-20 · walls EX118-r3-W-018 · 0.673",
      "EX118-r3-windows-22 · walls EX118-r3-W-019 · 0.179",
      "EX118-r3-windows-24 · walls EX118-r3-W-021 · 0.745",
    ]);
    expect(croisements.some((c) => c.includes("-doors-") || c.includes("PORTAL"))).toBe(false);
    // Clé role : déclarée absente avec sa raison (portes et fenêtres).
    const absents = conversion.niveaux.find((n) => n.niveauId === "rdc")!.rapport.absents.map((a) => a.famille);
    expect(absents).toContain("windows · role");
    expect(absents).toContain("doors · role");
  });

  it("portes qui ouvriraient sur la trémie de la rampe du sous-sol : signalées à côté des croisements, jamais déplacées, recalculées quand la source change", () => {
    const conversion = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: corpus.domains.floorDesign });
    const portes = (fd: unknown) => (fd as { levels: { rdc: { doors: { id: string; hostWallId: string; t: number }[] } } }).levels.rdc.doors;
    const conflits = (c: typeof conversion) => c.niveaux.flatMap((n) => n.rapport.facade?.conflitsRampe ?? []);
    // Liste exacte, au seuil de signalement d'un mètre : les deux portes de la façade EXT-1 du RDC, à 35 cm du bord.
    expect(SEUIL_RAMPE_P118).toBe(1);
    expect(conflits(conversion).map((c) => `${c.baieId} · ${c.murHoteId} · ${c.rampeId} · ${c.distanceBord}`)).toEqual([
      "EX118-rdc-doors-11 · EX118-rdc-EXT-1 · EX118-RAMP · 0.354",
      "EX118-rdc-doors-12 · EX118-rdc-EXT-1 · EX118-RAMP · 0.355",
    ]);
    // Les deux portes restent aux valeurs retenues (aucune correction dans ce lot).
    const rdc = conversion.niveaux.find((n) => n.niveauId === "rdc")!;
    const t = (id: string) => retenu.ouvertures.find((b) => b.id === id)!.t;
    for (const id of ["EX118-rdc-doors-11", "EX118-rdc-doors-12"]) {
      expect(rdc.commandes.some((c) => c.toolId === "studio.architecture.ouverture" && (c.params as { id: string }).id === id)).toBe(true);
      expect(portes(corpus.domains.floorDesign).find((d) => d.id === id)!.t).toBe(t(id));
    }
    // Faciles à changer : une porte déplacée dans la source (t, mur hôte) sort de la liste sans autre modification.
    const copie = structuredClone(corpus.domains.floorDesign);
    const porte = portes(copie).find((d) => d.id === "EX118-rdc-doors-12")!;
    porte.hostWallId = "EX118-rdc-EXT-3";
    porte.t = 0.6;
    expect(conflits(convertirExempleP118({ levels: corpus.domains.levels, floorDesign: copie })).map((c) => c.baieId)).toEqual(["EX118-rdc-doors-11"]);
    // Sans rampe déclarée, aucun conflit et aucun calcul.
    const sansRampe = structuredClone(corpus.domains.floorDesign) as unknown as { meta: Record<string, unknown> };
    delete sansRampe.meta["basementAccess"];
    expect(conflits(convertirExempleP118({ levels: corpus.domains.levels, floorDesign: sansRampe }))).toEqual([]);
  });

  it("extrait de la note de projet versé au dépôt : le 1 cm et le projet retenu, sans donnée de site ni nom de personne", () => {
    const extrait = readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-note-de-projet-extrait.md", import.meta.url), "utf8");
    // Section 2 : le 1 cm ne déplace pas les baies ; section 9 : les positions sont celles du projet retenu.
    expect(extrait).toContain("Les baies gardent\n> leur position physique : seul leur `t` est recalculé sur le tracé corrigé.");
    expect(extrait).toContain("> Le maître d’ouvrage a retenu la proposition moderne 2");
    // L'entrée citée est bien celle du fichier retenu versé.
    expect(extrait).toContain("t = 0,482049");
    expect(retenu.ouvertures.find((b) => b.id === "EX118-rdc-doors-9")!.t.toFixed(6)).toBe("0.482049");
    // Dépôt public : ni coordonnée (aucune partie entière de cinq chiffres ou plus), ni système de référence, ni latitude ou
    // longitude, ni degré hors orientation de façade, ni chemin de fichier.
    expect(extrait).not.toMatch(/(?<![,.\d])\d{5,}|EPSG|latitude|longitude|\/(home|srv|mnt)\//i);
    expect(extrait.match(/°/g) ?? []).toEqual(["°"]);
  });
});
