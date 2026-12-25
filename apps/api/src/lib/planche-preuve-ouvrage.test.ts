/**
 * Dans un dessin qui a contenu un site, la preuve « ouvrage du bâtiment » est par objet et par faces (IP-1b) : chaque
 * famille d'ouvrage, chaque commande qui change un objet. Un talus fictif, posé loin de la maison, ne part jamais d'office.
 */
import { describe, expect, it } from "vitest";
import * as P from "@parcours/sandbox-planche-model";
import type { Id, Modele, Vec3 } from "@parcours/sandbox-planche-model";
import { convertirPlanche } from "./planche-vers-studio.js";

const { v3 } = P;
const oui = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
/** Tout ce qui est au-delà de cette abscisse vient du talus. */
const LOIN = 40;
const boite = (x: number, l: number): Vec3[][][] => {
  const q = (a: number, b: number, c: number) => v3(x + a * l, b * l, c * l);
  return [[[q(0, 0, 0), q(0, 1, 0), q(1, 1, 0), q(1, 0, 0)]], [[q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)]], [[q(0, 0, 0), q(1, 0, 0), q(1, 0, 1), q(0, 0, 1)]],
    [[q(1, 1, 0), q(0, 1, 0), q(0, 1, 1), q(1, 1, 1)]], [[q(0, 1, 0), q(0, 0, 0), q(0, 0, 1), q(0, 1, 1)]], [[q(1, 0, 0), q(1, 1, 0), q(1, 1, 1), q(1, 0, 1)]]];
};
const MUR = { epaisseur: 0.2, hauteur: 3, reference: "axe" } as const;
const CARRE = [v3(0, 0, 0), v3(8, 0, 0), v3(8, 6, 0), v3(0, 6, 0)];

function niveaux() {
  const a = oui(P.ajouterNiveau(P.modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })), b = oui(P.ajouterNiveau(a.modele, { nom: "Étage", altitude: 3, hauteur: 3 }));
  const m = oui(P.modifierSolFini(oui(P.modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  return { m: P.marquerSiteImporte(m), depart: a.id, arrivee: b.id };
}
const V2 = { type: "helicoidal", hauteurM: 3, contremarches: 16, gironM: 0.27, largeurM: 0.9, epaisseurM: 0.12, materiau: "beton", contexte: "interieur", rayonInterieurM: 0.4, sens: "gauche", fouleeM: 0.45, degagementEntreToursM: 2.1 } as const;
const BAIE = { genre: "fenetre", distance: 2, largeur: 1.2, hauteur: 1.2, allege: 0.9, vantaux: 2, main: "gauche", cote: "gauche" } as const;
const MENUISERIE = { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024, seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 } as const;

type Pose = { modele: Modele; occurrence: Id };
/** Une pose par famille d'ouvrage, dans un dessin marqué. */
const OUVRAGES: Record<string, () => Pose> = {
  mur: () => { const r = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], MUR)); return { modele: r.modele, occurrence: r.modele.annotations!.murs![r.ids[0]!]!.occurrence }; },
  "mur en couches": () => { const r = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], { ...MUR, couches: [{ nom: "Béton", epaisseur: 0.12 }, { nom: "Laine", epaisseur: 0.08 }] } as never)); return { modele: r.modele, occurrence: r.modele.annotations!.murs![r.ids[0]!]!.occurrence }; },
  dalle: () => { const r = oui(P.poserDalle(niveaux().m, CARRE, [], { epaisseur: 0.25, usage: null, decalage: 0 }, null)); return { modele: r.modele, occurrence: r.modele.annotations!.dalles![r.id]!.occurrence }; },
  toiture: () => { const r = oui(P.poserToiture(niveaux().m, CARRE, { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 3 }, null)); return { modele: r.modele, occurrence: r.modele.annotations!.toitures![r.id]!.occurrence }; },
  escalier: () => { const n = niveaux(), r = oui(P.poserEscalier(n.m, v3(0, 0, 0), v3(4.2, 0, 0), { depart: n.depart, arrivee: n.arrivee, largeur: 1, contremarches: 16, paillasse: 0.18 })); return { modele: r.modele, occurrence: r.modele.annotations!.escaliers![r.id]!.occurrence }; },
  "escalier hélicoïdal": () => { const n = niveaux(), r = oui(P.poserObjetEscalierV2(n.m, V2, { depart: n.depart, arrivee: n.arrivee, xM: 3, yM: 2, angleRad: 0.4 }, 2)); return { modele: r.modele, occurrence: r.occurrence }; },
  "garde-corps": () => { const r = oui(P.poserGardeCorps(niveaux().m, { genre: "trace", points: [v3(0, 0, 0), v3(4, 0, 0)], ferme: false } as never, { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 })); return { modele: r.modele, occurrence: Object.values(r.modele.annotations!.gardeCorps!)[0]!.occurrence }; },
  menuiserie: () => {
    const r = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], MUR)), b = oui(P.poserBaie(r.modele, r.ids[0]!, BAIE)), g = oui(P.poserMenuiserie(b.modele, r.ids[0]!, b.id, MENUISERIE));
    return { modele: g.modele, occurrence: g.modele.annotations!.menuiseriesGenerees![g.id]!.occurrence };
  },
  "toiture à lucarne": () => {
    const r = oui(P.poserToiture(niveaux().m, CARRE, { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 3 }, null)), l = oui(P.poserLucarne(r.modele, r.id, { type: "jacobine", pan: 0, centre: { x: 4, y: 1.5 }, largeur: 1, profondeur: 1, hauteur: 1 }));
    return { modele: l.modele, occurrence: l.modele.annotations!.toitures![r.id]!.lucarnes![0]!.occurrence };
  },
  rampe: () => {
    const a = oui(P.ajouterNiveau(P.modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })), b = oui(P.ajouterNiveau(a.modele, { nom: "Entrée", altitude: 0.6, hauteur: 3 }));
    const m = P.marquerSiteImporte(oui(P.modifierSolFini(oui(P.modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele);
    const r = oui(P.poserRampe(m, [v3(0, 0.6, 0), v3(6, 0.6, 0), v3(6.8, 5, 0)], { depart: a.id, arrivee: b.id, largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 }));
    return { modele: r.modele, occurrence: r.modele.annotations!.rampes![r.id]!.occurrence };
  },
  "sol fini et plinthes": () => {
    const r = P.ajouterRectangle(niveaux().m, v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele, l = oui(P.creerLocal(r, Object.keys(r.racine.faces)[0]!, { numero: "01", nom: "Séjour" } as never)).modele;
    const s = oui(P.poserSolPlinthes(l, Object.keys(l.annotations!.locaux!)[0]!, { sol: 0.08, hauteur: 0.08, epaisseur: 0.012 }));
    return { modele: s.modele, occurrence: s.modele.annotations!.solsPlinthes![s.id]!.occurrenceSol! };
  },
  "poteau classé": () => {
    const g = P.creerGroupeDepuisFaces(niveaux().m, boite(1, 0.4), { nom: "Poteau" });
    return { modele: oui(P.classerObjetIfc(g.modele, g.occurrence, "IfcColumn", "")).modele, occurrence: g.occurrence };
  },
};

const lire = (m: Modele) => {
  const r = convertirPlanche(P.lireModelePlanche(JSON.parse(JSON.stringify(m)))!, "pl-a");
  if (r.statut !== "pret") throw new Error(r.motif);
  const loin = (v: unknown): boolean => Array.isArray(v) ? v.some(loin) : !!v && typeof v === "object" ? Object.entries(v).some(([k, x]) => k === "x" && typeof x === "number" ? x > LOIN : loin(x)) : false;
  return { office: r.commandes.length, fuite: r.commandes.some((c) => loin(c.params)), aVerifier: r.aVerifier?.nombre ?? 0, volumes: (r.aVerifier?.commandes ?? []).filter((c) => /^studio\.(subdivision|architecture|structure)\./.test(c.toolId)).length, refusees: r.bilan.absent.find((x) => x.code === "formes-refusees")?.nombre ?? 0 };
};
const talus = (m: Modele): Pose => { const g = P.creerGroupeDepuisFaces(m, boite(60, 5), { nom: "Talus" }); return { modele: g.modele, occurrence: g.occurrence }; };
const interieurs = (m: Modele, occ: Id) => P.contexte(m, occ);
/** Le contexte le plus profond sous un objet, en suivant ses pièces. */
const fond = (m: Modele, occ: Id): Id => { const e = Object.keys(interieurs(m, occ).occurrences)[0]; return e ? fond(m, e) : occ; };

/** Commandes qui changent un objet : toutes tentent d'y faire entrer le talus. `null` : commande sans objet ici. */
const COMMANDES: Record<string, (p: Pose) => Modele | null> = {
  "Ranger": ({ modele, occurrence }) => { const t = talus(modele), r = P.rangerObjets(t.modele, { source: [], cible: [occurrence], ids: [t.occurrence] }); return r.ok ? r.modele : null; },
  "Ranger, puis éclater dedans": ({ modele, occurrence }) => {
    const t = talus(modele), avant = new Set(Object.keys(interieurs(modele, occurrence).occurrences)), m = P.deplacerVersContexte(t.modele, [t.occurrence], occurrence, {}).modele;
    return P.eclater(m, Object.keys(interieurs(m, occurrence).occurrences).find((k) => !avant.has(k))!, { dans: occurrence }).modele;
  },
  "Ranger dans la pièce la plus profonde": ({ modele, occurrence }) => { const t = talus(modele), b = fond(modele, occurrence); return b === occurrence ? null : P.deplacerVersContexte(t.modele, [t.occurrence], b, {}).modele; },
  "Ranger au fond de groupes emboîtés": ({ modele, occurrence }) => {
    let m = modele, dans = occurrence;
    for (let i = 0; i < 6; i++) { const v = P.grouperVide(m, { nom: `N${i}`, dans } as never); m = v.modele; const o = Object.keys(interieurs(m, dans).occurrences).at(-1)!; dans = o; }
    const t = talus(m);
    return P.deplacerVersContexte(t.modele, [t.occurrence], dans, {}).modele;
  },
  "Coller dedans": ({ modele, occurrence }) => {
    const t = talus(modele), source = P.deplacerVersContexte(t.modele, [t.occurrence], occurrence, {}).modele, copie = Object.keys(interieurs(source, occurrence).occurrences).filter((k) => !interieurs(modele, occurrence).occurrences[k]);
    return P.collerDepuisInstantane(modele, source, copie, v3(0, 0, 0), { dans: occurrence }).modele;
  },
  "Coller des faces dedans": ({ modele, occurrence }) => {
    const source = COMMANDES["Ranger, puis éclater dedans"]!({ modele, occurrence })!, c = interieurs(source, occurrence);
    return P.collerDepuisInstantane(modele, source, Object.keys(c.faces).filter((k) => c.faces[k]!.exterieur.every((x) => c.sommets[x]!.position.x > LOIN)), v3(0, 0, 0), { dans: occurrence }).modele;
  },
  "Remplacer par le talus": ({ modele, occurrence }) => { const t = talus(modele); return P.effacerEntites(P.remplacerOccurrences(t.modele, [occurrence], t.modele.racine.occurrences[t.occurrence]!.definition).modele, [t.occurrence]).modele; },
  "Fusionner": ({ modele, occurrence }) => { const t = talus(modele); try { return P.fusionnerVolumes(t.modele, [occurrence, t.occurrence]).modele; } catch { return null; } },
  "Regrouper": ({ modele, occurrence }) => { const t = talus(modele); return P.grouper(t.modele, [occurrence, t.occurrence], { nom: "Tout" }).modele; },
  "Regrouper, éclater, regrouper": ({ modele, occurrence }) => {
    const t = talus(modele), g = P.grouper(t.modele, [occurrence, t.occurrence], { nom: "Tout" }), e = P.eclater(g.modele, g.occurrence).modele, o = Object.keys(e.racine.occurrences).filter((k) => !modele.racine.occurrences[k] || k === occurrence);
    return P.grouper(e, o, { nom: "Encore" }).modele;
  },
  "Tout éclater, puis regrouper": ({ modele, occurrence }) => {
    const t = talus(modele), m = P.eclater(P.eclater(t.modele, t.occurrence).modele, occurrence).modele;
    return P.grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes), ...Object.keys(m.racine.occurrences).filter((k) => !modele.racine.occurrences[k])], { nom: "Tout" }).modele;
  },
  "Pousser une face": ({ modele, occurrence }) => {
    const dans = fond(modele, occurrence), c = interieurs(modele, dans);
    const f = Object.keys(c.faces).find((k) => { const { exterieur } = P.positionsFace(c, c.faces[k]!); return exterieur.every((p) => Math.abs(p.x - exterieur[0]!.x) < 1e-9); });
    if (!f) return null;
    for (const d of [60, -60]) try { const m = P.pousserTirer(modele, f, d, { dans } as never).modele; if (lire(m).office >= 0) return m; } catch { /* sens impossible */ }
    return null;
  },
  "Dessiner des faces dedans": ({ modele, occurrence }) => P.remplacerFaces(modele, [], boite(60, 5).map((r) => ({ boucles: r, normale: P.newell(r[0]!) })) as never, [], { dans: occurrence }).modele,
};
/** Refus de la Planche ou commande sans objet (un mur simple n'a pas de pièce) : seuls couples sans rien à contrôler. */
const SANS_EFFET = new Set([
  ...["mur", "dalle", "toiture", "escalier", "garde-corps", "menuiserie", "toiture à lucarne", "rampe", "sol fini et plinthes", "poteau classé"].map((f) => `${f} · Ranger dans la pièce la plus profonde`),
  ...["mur en couches", "escalier hélicoïdal", "menuiserie", "toiture à lucarne"].map((f) => `${f} · Fusionner`),
  "menuiserie · Coller des faces dedans",
]);
/** Formes à vérifier après deux copies : un sol et ses plinthes suivent les murs d'une pièce, leur fiche ne se recopie pas. */
const COPIES_A_VERIFIER = new Map([["sol fini et plinthes", 4]]);
/** Suites qui écrivent la fiche à nouveau : elles ne doivent pas refaire l'empreinte d'un objet changé à la main. */
const SUITES: Record<string, (m: Modele) => Modele> = {
  "rien": (m) => m,
  "variante": (m) => { const r = P.creerVariante(m, "B"); return r.ok ? r.modele : m; },
  "murs suivis": (m) => P.suivreMursDeplaces(P.transformer(m, Object.keys(m.racine.occurrences), P.translation(v3(0, 1, 0))).modele),
  // Une copie reçoit sa fiche seulement si ses faces sont celles d'un ouvrage intact : le talus rangé dedans se copie sans elle.
  "copié": (m) => P.suivreCopiesEtMurs(m, P.copier(m, Object.keys(m.racine.occurrences), v3(0, 20, 0), { copies: 2 }).modele).modele,
};

describe("preuve d'un ouvrage, par objet et par faces", () => {
  describe.each(Object.entries(OUVRAGES))("%s", (famille, poser) => {
    it("dessiné par la Planche, il part d'office ; peint, verrouillé, déplacé ou mis en variante, aussi", () => {
      const p = poser(), seul = lire(p.modele);
      expect(seul.volumes, "rien du bâtiment à vérifier").toBe(0);
      expect([seul.fuite, seul.office > 0]).toEqual([false, true]);
      for (const [quoi, m] of Object.entries({ verrouillé: P.verrouillerOccurrences(p.modele, [p.occurrence], true).modele, variante: SUITES["variante"]!(p.modele), déplacé: SUITES["murs suivis"]!(p.modele), groupé: P.grouper(p.modele, [p.occurrence], { nom: "G" }).modele }))
        expect(lire(m).volumes, quoi).toBe(0);
      // La copie d'un ouvrage est prouvée à son tour.
      const copie = lire(SUITES["copié"]!(p.modele));
      expect(copie.fuite).toBe(false);
      expect(copie.volumes, "copies sans fiche").toBe(COPIES_A_VERIFIER.get(famille) ?? 0);
    });
    it.each(Object.entries(COMMANDES))("%s : le talus ne part jamais d'office", (nom, commande) => {
      const p = poser(), change = commande(p);
      // Une commande qui ne change rien est écrite ici : l'essai ne passe jamais à vide sans le dire.
      expect(!change || change === p.modele, "commande sans effet").toBe(SANS_EFFET.has(`${famille} · ${nom}`));
      if (!change || change === p.modele) return;
      for (const [suite, faire] of Object.entries(SUITES)) {
        const r = lire(faire(change));
        expect(r.fuite, suite).toBe(false);
        expect(r.volumes + r.refusees, `${suite} : compté`).toBeGreaterThan(0);
      }
    });
  });

  it("reprendre l'ouvrage après coup ne prouve pas ce qui y a été rangé", () => {
    const ranger = COMMANDES["Ranger, puis éclater dedans"]!;
    const mur = ranger(OUVRAGES["mur"]!())!, toit = ranger(OUVRAGES["toiture"]!())!, dalle = ranger(OUVRAGES["dalle"]!())!;
    const idDe = (t: object | undefined) => Object.keys(t!)[0]!;
    const suites = [
      P.poserBaie(mur, idDe(mur.annotations!.murs), BAIE), P.scinderMur(mur, idDe(mur.annotations!.murs), 4), P.modifierToiture(toit, idDe(toit.annotations!.toitures), { pente: 35 }),
      P.modifierDalle(dalle, idDe(dalle.annotations!.dalles), { epaisseur: 0.3 }), { ok: true, modele: P.regenererVoisins(mur, []).modele } as const,
    ];
    for (const r of suites) if (r.ok) expect(lire(r.modele).fuite).toBe(false);
  });

  it("une ancienne Planche sans empreinte suit la même voie : comptée, jamais bloquée", () => {
    const p = OUVRAGES["poteau classé"]!(), m = OUVRAGES["mur"]!().modele, w = Object.values(m.annotations!.murs!)[0]!;
    const definition = p.modele.racine.occurrences[p.occurrence]!.definition;
    const ancien = P.modifierDefinition(p.modele, definition, { classeIfc: { classe: "IfcColumn" } } as never).modele;
    expect([lire(p.modele).volumes, lire(ancien).volumes, lire(P.lireModelePlanche(ancien)!).office]).toEqual([0, 1, lire(ancien).office]);
    expect(lire({ ...m, annotations: { ...m.annotations!, murs: { [w.id]: { ...w, signature: "" } } } }).volumes).toBe(1);
    // La personne repose la classe : ses faces d'aujourd'hui sont prouvées, talus compris si elle l'a classé ainsi.
    expect(lire(oui(P.classerObjetIfc(ancien, p.occurrence, "IfcColumn", "")).modele).volumes).toBe(0);
  });

  it("sans site non plus, l'axe d'un mur ne se tire pas d'un corps plus épais ou plus haut que sa fiche", () => {
    const r = oui(P.poserMurs(P.modeleVide(), [[v3(0, 0, 0), v3(8, 0, 0)]], MUR)), occurrence = Object.values(r.modele.annotations!.murs!)[0]!.occurrence;
    const outils = (m: Modele) => { const c = convertirPlanche(m, "pl-a"); if (c.statut !== "pret") throw new Error(c.motif); return c.commandes.map((x) => x.toolId); };
    expect(outils(r.modele)).toEqual(["studio.architecture.mur"]);
    expect(outils(COMMANDES["Ranger, puis éclater dedans"]!({ modele: r.modele, occurrence })!)).toEqual(["studio.subdivision.creer"]);
  });
});
