/**
 * Façade P.118 : provenance des murs de façade, poteaux et baies du corpus. Murs et poteaux : tracé corrigé de 1 cm
 * (`p118-murs-poteaux.json`, extrait de « P. 118 Fadi 21.12.2026 », statut « estimé · choix de conception (non
 * vérifié) »). Baies : projet retenu par le maître d’ouvrage, proposition 2 « Peau flottante », révision 1 (portes 11 et 12
 * hors de la rampe du sous-sol, une baie nouvelle) (`p118-retenu-peau-flottante.json`, statut « estimé, non vérifié »).
 * Valeurs copiées sans calcul ; tout le reste du corpus est celui d'avant la reprise.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { convertirExempleP118, lireFacadeRetenueP118, SEUIL_RAMPE_P118, TOLERANCE_ALTITUDE_RAMPE_P118, VERSION_CONVERSION_P118, type ControleRampeP118 } from "./p118.js";

type Pt = [number, number];
interface Objet { id: string; [k: string]: unknown }
interface Niveau { walls: Objet[]; columns: Objet[]; doors: Objet[]; windows: Objet[]; [k: string]: unknown }
interface MursPoteaux { statut: string; emprise: Record<string, unknown>; murs: { id: string; a: Pt; b: Pt; epaisseur: number }[]; poteaux: { id: string; p: Pt }[] }
interface Retenu {
  extrait: string;
  proposition: string;
  statut: string;
  revision: number;
  elements: Record<string, unknown>[];
  socle: string;
  couronnement: Record<string, string>;
  ouvertures: { id: string; niveau: string; mur: string; mur0: string; t: number; t_ancien: number | null; largeur: number; hauteur: number; allege: number; centre_s: number; role: string; statut: string }[];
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
 * donc aucun autre champ, aucun autre objet n'a changé (repères des baies compris). Relevée de nouveau le 25.12.2026 : seuls le nom de la
 * pièce, la commune, les noms de bornes et la position de la parcelle ont changé.
 */
const EMPREINTE_HORS_REPRISE = "ae93906e573adb44";
/** Révision 1 du retenu (22.12.2026) : les cinq baies qu'elle change, dont une nouvelle. */
const STATUT_REVISION_1 = "révision 1 du 22.12.2026, visa du coordinateur (accès au sous-sol) · estimé, non vérifié";
const REVISION_1 = ["EX118-rdc-doors-11", "EX118-rdc-doors-12", "EX118-rdc-windows-12", "EX118-rdc-windows-22", "EX118-rdc-windows-6"];
const NIVEAU: Record<string, string> = { SS: "ss", RDC: "rdc", Mezzanine: "mezz", "R+1": "r1", "R+2": "r2", "R+3": "r3" };

const unique = (famille: (keyof Niveau)[], id: string) => {
  const r = Object.entries(niveaux).flatMap(([nv, L]) => famille.flatMap((f) => (L[f] as Objet[]).filter((o) => o.id === id).map((o) => ({ nv, o }))));
  expect(r, id).toHaveLength(1);
  return r[0]!;
};

const etats = (c: ReturnType<typeof convertirExempleP118>) =>
  Object.fromEntries(c.niveaux.flatMap((n) => n.rapport.facade ? [[n.niveauId, n.rapport.facade.rampe.etat as ControleRampeP118["etat"]]] : []));

describe("Façade P.118 : reprise du projet retenu « Peau flottante »", () => {
  it("les sources versées : statut estimé, aucune position de parcelle", () => {
    expect(mursPoteaux.statut).toBe("estimé · choix de conception (non vérifié)");
    expect(retenu.statut).toBe("estimé, non vérifié ; choix entre les 3 propositions laissé au maître d’ouvrage");
    // Dépôt public : extrait déclaré (nom de personne remplacé), aucune autre valeur changée.
    expect(retenu.extrait).toMatch(/^Projet retenu « Peau flottante » \(21\.12\.2026\), révision 1 du 22\.12\.2026 .*, versée telle quelle sauf le nom de la personne/);
    expect(retenu.proposition).toBe("P.118 — Veil / Peau flottante");
    expect(retenu.revision).toBe(1);
    expect(retenu.ouvertures.filter((o) => o.statut === STATUT_REVISION_1).map((o) => o.id).sort()).toEqual(REVISION_1);
    for (const o of retenu.ouvertures.filter((x) => !REVISION_1.includes(x.id))) expect(o.statut).toBe("proposition 2 « Peau flottante » RETENUE par le maître d’ouvrage le 21.12.2026 · estimé, non vérifié");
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

  it("les 132 baies portent les valeurs du projet retenu, sur un mur hôte du même niveau, t sur le tracé corrigé", () => {
    expect(retenu.ouvertures).toHaveLength(132);
    expect(new Set(retenu.ouvertures.map((b) => b.id)).size).toBe(132);
    // Une seule baie nouvelle (révision 1), une fenêtre, marquée « estimé » par son statut copié dans le corpus.
    expect(retenu.ouvertures.filter((b) => b.t_ancien === null).map((b) => b.id)).toEqual(["EX118-rdc-windows-22"]);
    expect(unique(["windows"], "EX118-rdc-windows-22").o).toMatchObject({ kind: "window", layer: "Ouvertures", statut: STATUT_REVISION_1 });
    expect(unique(["windows"], "EX118-rdc-windows-22").o).not.toHaveProperty("mark");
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
    // Deux changements de mur, les deux portes du RDC (le retenu fait foi) ; une porte reste une porte, une fenêtre une fenêtre.
    expect(retenu.ouvertures.filter((b) => b.mur !== b.mur0).map((b) => [b.id, b.mur0, b.mur, b.t])).toEqual([
      ["EX118-rdc-doors-11", "EX118-rdc-EXT-1", "EX118-rdc-EXT-2", 0.1544],
      ["EX118-rdc-doors-12", "EX118-rdc-EXT-0", "EX118-rdc-EXT-1", 0.254431],
    ]);
  });

  it("rien d'autre ne change : empreinte du corpus privé des champs repris, identique à celle d'avant la reprise", () => {
    const copie = JSON.parse(JSON.stringify(corpus)) as typeof corpus;
    const L = copie.domains.floorDesign.levels;
    const murs = new Set(mursPoteaux.murs.map((m) => m.id));
    const poteaux = new Set(mursPoteaux.poteaux.map((p) => p.id));
    const baies = new Set(retenu.ouvertures.map((b) => b.id));
    // La baie nouvelle de la révision n'existait pas avant : retirée en entier.
    const nouvelles = new Set(retenu.ouvertures.filter((b) => b.t_ancien === null).map((b) => b.id));
    for (const n of Object.values(L)) {
      n.windows = n.windows.filter((o) => !nouvelles.has(o.id));
      n.doors = n.doors.filter((o) => !nouvelles.has(o.id));
      for (const w of n.walls) if (murs.has(w.id)) { delete w["a"]; delete w["b"]; }
      for (const c of n.columns) if (poteaux.has(c.id)) delete c["p"];
      for (const o of [...n.doors, ...n.windows]) if (baies.has(o.id)) for (const k of CHAMPS_BAIE) delete o[k];
    }
    const texte = JSON.stringify(copie);
    expect(texte.split(JSON.stringify(H01)).length).toBe(2);
    const empreinte = createHash("sha256").update(texte.replace(JSON.stringify(H01), '"H01"')).digest("hex").slice(0, 16);
    expect(empreinte).toBe(EMPREINTE_HORS_REPRISE);
  });

  it("source, statut et éléments non représentés : lus dans le fichier retenu versé, textes de la source tels quels", () => {
    const lue = lireFacadeRetenueP118(retenu)!;
    expect(lue).toMatchObject({ proposition: retenu.proposition, revision: retenu.revision, statut: retenu.statut });
    // Une entrée par élément de la source, puis le socle et le couronnement : rien n'est écrit dans le convertisseur.
    expect(lue.nonRepresentes).toHaveLength(retenu.elements.length + 2);
    // Chaque élément garde ses clés et ses valeurs telles que la source les écrit (nombres et listes compris).
    retenu.elements.forEach((e, i) => {
      const { type, ...reste } = e;
      expect(lue.nonRepresentes[i]).toEqual({ rubrique: "element", type, champs: Object.entries(reste).map(([cle, valeur]) => ({ cle, valeur })), nonLus: 0 });
    });
    expect(lue.nonRepresentes.at(-2)).toEqual({ rubrique: "socle", type: "socle", champs: [{ cle: "texte", valeur: retenu.socle }], nonLus: 0 });
    expect(lue.nonRepresentes.at(-1)).toEqual({ rubrique: "couronnement", type: "couronnement", champs: Object.entries(retenu.couronnement).map(([cle, valeur]) => ({ cle, valeur })), nonLus: 0 });
    // Source changée : le rapport suit le fichier, sans texte de repli ; une valeur illisible n'est pas gardée.
    const autre = lireFacadeRetenueP118({ ...retenu, proposition: "autre", elements: [{ type: "essai", matiere: "verre", vide: "", objet: { a: 1 } }, { hauteur: 2 }], socle: "", couronnement: undefined })!;
    expect(autre).toMatchObject({ proposition: "autre", nonRepresentes: [
      { rubrique: "element", type: "essai", champs: [{ cle: "matiere", valeur: "verre" }], nonLus: 2 },
      { rubrique: "element", type: null, champs: [{ cle: "hauteur", valeur: 2 }], nonLus: 0 },
      // socle "" : rubrique déclarée mais vide, comptée ; couronnement absent : rien.
      { rubrique: "socle", type: "socle", champs: [], nonLus: 1 },
    ] });
    // Toute donnée écartée à la lecture est comptée, cas par cas ; aucune entrée n'est retirée de la liste.
    const cas = (elements: unknown, extra: Record<string, unknown> = {}) => lireFacadeRetenueP118({ ...retenu, elements, socle: undefined, couronnement: undefined, ...extra })!.nonRepresentes;
    expect(cas([{ type: "essai", ajoure: true }])).toEqual([{ rubrique: "element", type: "essai", champs: [], nonLus: 1 }]);
    expect(cas([{ type: "essai", fixation: { vis: 4 } }])[0]!.nonLus).toBe(1);
    expect(cas([{ type: "essai", vide: null, blanc: "  ", infini: Number.POSITIVE_INFINITY }])[0]!.nonLus).toBe(3);
    expect(cas([{ type: "essai", facades: ["N", { x: 1 }, true] }])).toEqual([{ rubrique: "element", type: "essai", champs: [{ cle: "facades", valeur: ["N"] }], nonLus: 2 }]);
    expect(cas([{ type: "essai", facades: [] }])[0]!.nonLus).toBe(1);
    expect(cas([{ type: 3, h: 1 }])).toEqual([{ rubrique: "element", type: null, champs: [{ cle: "h", valeur: 1 }], nonLus: 1 }]);
    expect(cas([{ ajoure: true }])).toEqual([{ rubrique: "element", type: null, champs: [], nonLus: 1 }]);
    expect(cas([{ type: "essai" }, "texte", 5, null])).toEqual([
      { rubrique: "element", type: "essai", champs: [], nonLus: 0 },
      { rubrique: "element", type: null, champs: [], nonLus: 1 }, { rubrique: "element", type: null, champs: [], nonLus: 1 }, { rubrique: "element", type: null, champs: [], nonLus: 1 },
    ]);
    expect(cas({ type: "seul" })).toEqual([{ rubrique: "element", type: null, champs: [], nonLus: 1 }]);
    expect(cas([], { couronnement: true })).toEqual([{ rubrique: "couronnement", type: "couronnement", champs: [], nonLus: 1 }]);
    expect(cas([], { couronnement: { principe: { texte: "x" } } })).toEqual([{ rubrique: "couronnement", type: "couronnement", champs: [], nonLus: 1 }]);
    // Sans proposition ou sans statut : non lue.
    expect(lireFacadeRetenueP118({ ...retenu, statut: "" })).toBeNull();
    expect(lireFacadeRetenueP118({ ...retenu, proposition: undefined })).toBeNull();
    expect(lireFacadeRetenueP118(null)).toBeNull();
    // Non passée au convertisseur : source, statut et non-représentés sont non évalués (null), jamais remplis.
    const sansSource = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: corpus.domains.floorDesign });
    for (const n of sansSource.niveaux) if (n.rapport.facade) expect(n.rapport.facade).toMatchObject({ source: null, statut: null, nonRepresentes: null });
  });

  it("conversion v6 : source et statut rappelés, 8 motifs écrits, 11 baies croisées listées sans correction, éléments non représentés déclarés, aucune baie refusée", () => {
    expect(VERSION_CONVERSION_P118).toBe(6);
    const lue = lireFacadeRetenueP118(retenu)!;
    const conversion = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: corpus.domains.floorDesign }, { facadeRetenue: lue });
    expect(conversion.niveauxRefuses).toEqual([]);
    const facades = Object.fromEntries(conversion.niveaux.map((n) => [n.niveauId, n.rapport.facade]));
    expect(Object.keys(facades).filter((k) => facades[k])).toHaveLength(6);
    for (const f of Object.values(facades)) {
      expect(f).toMatchObject({ source: { proposition: retenu.proposition, revision: retenu.revision }, statut: retenu.statut, nonRepresentes: lue.nonRepresentes });
    }
    expect(lue.nonRepresentes).toHaveLength(10);
    for (const n of conversion.niveaux) expect(n.rapport.refus.filter((r) => r.famille === "doors" || r.famille === "windows")).toEqual([]);
    // Motifs : ceux écrits par le retenu (champ role non vide), baie par baie.
    const roles = Object.values(facades).flatMap((f) => f!.roles).map((r) => r.baieId).sort();
    expect(roles).toEqual(retenu.ouvertures.filter((b) => b.role !== "").map((b) => b.id).sort());
    expect(roles).toEqual(["EX118-RAMP-PORTAL", "EX118-rdc-doors-10", "EX118-rdc-doors-11", "EX118-rdc-doors-12", "EX118-rdc-doors-9", "EX118-rdc-windows-12", "EX118-rdc-windows-22", "EX118-rdc-windows-6"]);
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
    // Nom et type du mur croisant, tels que la source les écrit (désignation lisible à l'écran).
    const par = Object.values(facades).flatMap((f) => f!.croisements.map((c) => `${c.par.type} · ${c.par.nom}`));
    expect([...new Set(par)].sort()).toEqual(["cloison · Cloison formation", "cloison · Direction", "cloison · Formation", "cloison · Support", "mur · Garde-corps · nouvelle rive mezzanine"]);
    // Clé role : déclarée absente avec sa raison (portes et fenêtres).
    const absents = conversion.niveaux.find((n) => n.niveauId === "rdc")!.rapport.absents.map((a) => a.famille);
    expect(absents).toContain("windows · role");
    expect(absents).toContain("doors · role");
  });

  it("contrôle rampe : aucune porte n'ouvre sur la trémie après la révision 1 ; la porte 12, près de la fosse, en information", () => {
    const conversion = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: corpus.domains.floorDesign });
    const facades = conversion.niveaux.flatMap((n) => n.rapport.facade ? [n.rapport.facade] : []);
    const lignes = (l: { baieId: string; murHoteId: string; rampeId: string; distanceBord: number }[]) => l.map((c) => `${c.baieId} · ${c.murHoteId} · ${c.rampeId} · ${c.distanceBord}`);
    expect(SEUIL_RAMPE_P118).toBe(1);
    // Contrôlé au rez (cote de départ 0), sans objet ailleurs : l'absence de conflit vient d'un contrôle fait.
    expect(etats(conversion)).toEqual({ ss: "autre-niveau", rdc: "controle", mezz: "autre-niveau", r1: "autre-niveau", r2: "autre-niveau", r3: "autre-niveau" });
    expect(facades.flatMap((f) => f.conflitsRampe ?? [])).toEqual([]);
    expect(facades.filter((f) => f.rampe.etat === "controle").map((f) => f.conflitsRampe)).toEqual([[]]);
    expect(facades.filter((f) => f.rampe.etat !== "controle").every((f) => f.conflitsRampe === null && f.prochesFosse === null)).toBe(true);
    // Distincte du conflit : n'ouvre pas sur la trémie (rien devant elle), mais à 0,54 m du coin de la fosse (palier bas).
    expect(lignes(facades.flatMap((f) => f.prochesFosse ?? []))).toEqual(["EX118-rdc-doors-12 · EX118-rdc-EXT-1 · EX118-RAMP · 0.539"]);
    // Les positions de la révision 1 sont copiées telles quelles (aucune correction dans ce lot).
    const portes = (fd: unknown) => (fd as { levels: { rdc: { doors: { id: string; hostWallId: string; t: number }[]; windows: { id: string; hostWallId: string; t: number }[] } } }).levels.rdc;
    for (const id of ["EX118-rdc-doors-11", "EX118-rdc-doors-12"]) {
      const b = retenu.ouvertures.find((x) => x.id === id)!;
      expect(portes(corpus.domains.floorDesign).doors.find((d) => d.id === id)).toMatchObject({ hostWallId: b.mur, t: b.t });
    }
    // Garde le contrôle : la porte 12 et le vitrage fixe 6 échangés (retour aux places d'avant la révision), le conflit revient.
    const copie = structuredClone(corpus.domains.floorDesign);
    const p12 = portes(copie).doors.find((d) => d.id === "EX118-rdc-doors-12")!, f6 = portes(copie).windows.find((d) => d.id === "EX118-rdc-windows-6")!;
    [p12.t, f6.t] = [f6.t, p12.t];
    const avant = convertirExempleP118({ levels: corpus.domains.levels, floorDesign: copie }).niveaux.flatMap((n) => n.rapport.facade?.conflitsRampe ?? []);
    expect(lignes(avant)).toEqual(["EX118-rdc-doors-12 · EX118-rdc-EXT-1 · EX118-RAMP · 0.355"]);
  });

  it("contrôle rampe non fait : « non évalué » avec son motif, jamais « aucun conflit »", () => {
    const avec = (change: (acces: Record<string, unknown>, meta: Record<string, unknown>) => void) => {
      const fd = structuredClone(corpus.domains.floorDesign) as unknown as { meta: Record<string, unknown> };
      change(fd.meta["basementAccess"] as Record<string, unknown>, fd.meta);
      return convertirExempleP118({ levels: corpus.domains.levels, floorDesign: fd });
    };
    const nonEvalue = (motif: string) => ({ etat: "non-evalue", motif });
    const cas: [string, (a: Record<string, unknown>, m: Record<string, unknown>) => void][] = [
      ["acces-sous-sol-absent", (_a, m) => { delete m["basementAccess"]; }],
      ["identifiant-absent", (a) => { delete a["id"]; }],
      ["cote-depart-absente", (a) => { delete a["startLevelM"]; }],
      ["tremie-absente", (a) => { delete a["excavationNative"]; }],
      ["tremie-illisible", (a) => { a["excavationNative"] = [[0, 0], [1, 0]]; }],
    ];
    for (const [motif, change] of cas) {
      const conversion = avec(change);
      for (const n of conversion.niveaux) {
        const f = n.rapport.facade;
        if (!f) continue;
        expect(f.rampe, `${motif} · ${n.niveauId}`).toEqual(nonEvalue(motif));
        expect(f.conflitsRampe).toBeNull();
        expect(f.prochesFosse).toBeNull();
      }
    }
  });

  it("contrôle rampe : altitude de départ comparée avec une tolérance déclarée (1 cm)", () => {
    expect(TOLERANCE_ALTITUDE_RAMPE_P118).toBe(0.01);
    const avec = (startLevelM: number, echange = false) => {
      const fd = structuredClone(corpus.domains.floorDesign) as unknown as { meta: Record<string, Record<string, unknown>>; levels: { rdc: { doors: { id: string; t: number }[]; windows: { id: string; t: number }[] } } };
      fd.meta["basementAccess"]!["startLevelM"] = startLevelM;
      if (echange) {
        const p12 = fd.levels.rdc.doors.find((d) => d.id === "EX118-rdc-doors-12")!, f6 = fd.levels.rdc.windows.find((d) => d.id === "EX118-rdc-windows-6")!;
        [p12.t, f6.t] = [f6.t, p12.t];
      }
      return convertirExempleP118({ levels: corpus.domains.levels, floorDesign: fd });
    };
    // Cote arrondie (écart de 1e-9 m, puis de 9 mm) : le rez reste le niveau de départ, le conflit reste vu.
    for (const ecart of [1e-9, -1e-9, 0.009]) {
      const c = avec(ecart, true);
      expect(etats(c)["rdc"], String(ecart)).toBe("controle");
      expect(c.niveaux.flatMap((n) => n.rapport.facade?.conflitsRampe ?? []).map((x) => x.baieId)).toEqual(["EX118-rdc-doors-12"]);
    }
    // Cote sans niveau correspondant (au-delà de la tolérance) : aucun niveau contrôlé, rien n'est affirmé.
    for (const ecart of [0.011, 1]) {
      const c = avec(ecart, true);
      expect(Object.values(etats(c)).every((e) => e === "autre-niveau"), String(ecart)).toBe(true);
      expect(c.niveaux.every((n) => !n.rapport.facade || (n.rapport.facade.conflitsRampe === null && n.rapport.facade.prochesFosse === null))).toBe(true);
    }
  });

  it("extrait de la note de projet versé au dépôt : le 1 cm, le projet retenu et sa révision 1, sans donnée de site ni nom de personne", () => {
    const extrait = readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-note-de-projet-extrait.md", import.meta.url), "utf8");
    // Section 2 : le 1 cm ne déplace pas les baies ; section 9 : les positions sont celles du projet retenu.
    expect(extrait).toContain("Les baies gardent\n> leur position physique : seul leur `t` est recalculé sur le tracé corrigé.");
    expect(extrait).toContain("> Le maître d’ouvrage a retenu la proposition moderne 2");
    // L'entrée citée est bien celle du fichier retenu versé.
    expect(extrait).toContain("t = 0,482049");
    expect(retenu.ouvertures.find((b) => b.id === "EX118-rdc-doors-9")!.t.toFixed(6)).toBe("0.482049");
    // Révision 1 : chaque t cité est celui du fichier retenu versé.
    for (const id of ["EX118-rdc-doors-11", "EX118-rdc-doors-12", "EX118-rdc-windows-6", "EX118-rdc-windows-12", "EX118-rdc-windows-22"]) {
      expect(extrait).toContain(`\`${id}\``);
      expect(extrait).toContain(`t ${retenu.ouvertures.find((b) => b.id === id)!.t.toFixed(6).replace(".", ",")}`);
    }
    // Dépôt public : ni coordonnée (aucune partie entière de cinq chiffres ou plus), ni système de référence, ni latitude ou
    // longitude, ni degré hors orientation de façade, ni chemin de fichier.
    expect(extrait).not.toMatch(/(?<![,.\d])\d{5,}|EPSG|latitude|longitude|\/(home|srv|mnt)\//i);
    expect(extrait.match(/°/g) ?? []).toEqual(["°"]);
  });
});
