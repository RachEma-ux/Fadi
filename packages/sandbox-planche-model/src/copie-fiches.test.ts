/** Copier un ouvrage garde sa fiche, si et seulement si ses faces sont prouvées identiques ; la copie a sa propre identité. */
import { describe, expect, it } from "vitest";
import * as P from "./index.js";
import type { Id, Modele } from "./index.js";
import { memesFaces, Voisinage } from "./copie-fiches.js";
import { empreinteMur } from "./murs.js";

const { v3 } = P;
const oui = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const MUR = { epaisseur: 0.2, hauteur: 3, reference: "axe" } as const;
const CARRE = [v3(0, 0, 0), v3(8, 0, 0), v3(8, 6, 0), v3(0, 6, 0)];
const BAIE = { genre: "fenetre", distance: 2, largeur: 1.2, hauteur: 1.2, allege: 0.9, vantaux: 2, main: "gauche", cote: "gauche" } as const;
const MENUISERIE = { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024, seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 } as const;
const V2 = { type: "helicoidal", hauteurM: 3, contremarches: 16, gironM: 0.27, largeurM: 0.9, epaisseurM: 0.12, materiau: "beton", contexte: "interieur", rayonInterieurM: 0.4, sens: "gauche", fouleeM: 0.45, degagementEntreToursM: 2.1 } as const;

function niveaux(arrivee = 3) {
  const a = oui(P.ajouterNiveau(P.modeleVide(), { nom: "Rez", altitude: 0, hauteur: 3 })), b = oui(P.ajouterNiveau(a.modele, { nom: "Étage", altitude: arrivee, hauteur: 3 }));
  return { m: oui(P.modifierSolFini(oui(P.modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele, depart: a.id, arrivee: b.id };
}
type Famille = "murs" | "dalles" | "toitures" | "escaliers" | "escaliersV2" | "gardeCorps" | "rampes";
type Fiche = { id: Id; occurrence: Id; signature: string };
const fiches = (m: Modele, f: Famille) => Object.values((m.annotations?.[f] ?? {}) as unknown as Record<Id, Fiche>);
type Pose = { modele: Modele; famille: Famille; objets: Id[] };
const pose = (modele: Modele, famille: Famille): Pose => ({ modele, famille, objets: Object.keys(modele.racine.occurrences) });
const OUVRAGES: Record<string, () => Pose> = {
  mur: () => pose(oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], MUR)).modele, "murs"),
  "mur en couches": () => pose(oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], { ...MUR, couches: [{ nom: "Béton", epaisseur: 0.12 }, { nom: "Laine", epaisseur: 0.08 }] } as never)).modele, "murs"),
  dalle: () => { const n = niveaux(); return pose(oui(P.poserDalle(n.m, CARRE, [[v3(2, 2, 0), v3(3, 2, 0), v3(3, 4, 0), v3(2, 4, 0)]], { epaisseur: 0.25, usage: null, decalage: 0 }, n.m.annotations!.niveaux![n.depart]!)).modele, "dalles"); },
  toiture: () => pose(oui(P.poserToiture(niveaux().m, CARRE, { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 3 }, null)).modele, "toitures"),
  "toiture à lucarne": () => { const r = oui(P.poserToiture(niveaux().m, CARRE, { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 3 }, null)); return pose(oui(P.poserLucarne(r.modele, r.id, { type: "jacobine", pan: 0, centre: { x: 4, y: 1.5 }, largeur: 1, profondeur: 1, hauteur: 1 })).modele, "toitures"); },
  escalier: () => { const n = niveaux(); return pose(oui(P.poserEscalier(n.m, v3(0, 0, 0), v3(4.2, 0, 0), { depart: n.depart, arrivee: n.arrivee, largeur: 1, contremarches: 16, paillasse: 0.18 })).modele, "escaliers"); },
  "escalier hélicoïdal": () => { const n = niveaux(); return pose(oui(P.poserObjetEscalierV2(n.m, V2, { depart: n.depart, arrivee: n.arrivee, xM: 3, yM: 2, angleRad: 0.4 }, 2)).modele, "escaliersV2"); },
  "garde-corps": () => pose(oui(P.poserGardeCorps(niveaux().m, { genre: "trace", points: [v3(0, 0, 0), v3(4, 0, 0)] }, { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 })).modele, "gardeCorps"),
  rampe: () => { const n = niveaux(0.6); return pose(oui(P.poserRampe(n.m, [v3(0, 0.6, 0), v3(6, 0.6, 0), v3(6.8, 5, 0)], { depart: n.depart, arrivee: n.arrivee, largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 })).modele, "rampes"); },
};
const TOUS = Object.entries(OUVRAGES);
const ouvrages = (m: Modele): Id[] => { const f = P.objetsDesFiches(m); return Object.values(m.racine.occurrences).filter((o) => P.prouveOuvrage(m, o, f)).map((o) => o.id); };
const suivre = P.suivreCopiesEtMurs;
const LOIN = v3(0, 20, 0);
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.occurrences).filter((o) => !avant.racine.occurrences[o]);
const change = (m: Modele, id: Id, c: object): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...m.racine.occurrences[id]!, ...c } } } });
const peindre = (m: Modele, occ: Id): Modele => P.peindreFaces(m, [Object.keys(P.contexte(m, occ).faces)[0]!], "ma1", { dans: occ }).modele;

describe("copier un ouvrage garde sa fiche", () => {
  it.each(TOUS)("%s : copie, réseau et collage après coupe", (_nom, faire) => {
    const { modele, famille, objets } = faire();
    const brute = P.copier(modele, objets, LOIN, { copies: 3 }).modele, r = suivre(modele, brute);
    expect(fiches(r.modele, famille)).toHaveLength(4);
    expect(ouvrages(r.modele)).toHaveLength(objets.length * 4);
    expect(memesFaces(brute, Object.keys(brute.racine.occurrences), r.modele, Object.keys(r.modele.racine.occurrences))).toBe(true);
    // Identités toutes différentes ; l'original n'a pas bougé ; l'enregistrement les relit.
    expect(new Set(fiches(r.modele, famille).flatMap((f) => [f.id, f.occurrence])).size).toBe(8);
    expect((r.modele.annotations![famille] as unknown as Record<Id, Fiche>)[fiches(modele, famille)[0]!.id]).toEqual(fiches(modele, famille)[0]);
    expect(fiches(P.lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!, famille)).toEqual(fiches(r.modele, famille));
    // La sélection suit les objets reconstruits.
    for (const o of nouvelles(modele, brute)) expect(r.modele.racine.occurrences[r.occurrences[o] ?? o]).toBeDefined();

    const vide = P.effacerEntites(modele, objets).modele;
    expect(fiches(vide, famille).filter((f) => vide.racine.occurrences[f.occurrence])).toHaveLength(0);
    const collee = P.collerDepuisInstantane(vide, modele, objets, LOIN).modele, c = suivre(vide, collee, modele).modele;
    expect(ouvrages(c)).toHaveLength(objets.length);
    expect(memesFaces(collee, Object.keys(collee.racine.occurrences), c, Object.keys(c.racine.occurrences))).toBe(true);
  });

  it.each(TOUS)("%s : une copie de copie tournée dans le plan reste un ouvrage", (_nom, faire) => {
    const { modele, objets } = faire(), T = P.composer(P.translation(v3(30, 5, 0)), P.rotation(v3(0, 0, 0), v3(0, 0, 1), 0.7));
    let m = P.copier(modele, objets, LOIN).modele;
    for (const o of nouvelles(modele, m)) m = change(m, o, { transformation: P.composer(T, m.racine.occurrences[o]!.transformation) });
    const r = suivre(modele, m).modele;
    expect(ouvrages(r)).toHaveLength(objets.length * 2);
    const copies = nouvelles(modele, r), s = suivre(r, P.copier(r, copies, v3(0, 25, 0)).modele).modele;
    expect(ouvrages(s)).toHaveLength(objets.length * 3);
  });

  it.each(TOUS)("%s : au moindre doute, la copie reste une forme sans fiche", (_nom, faire) => {
    const { modele, famille, objets } = faire(), occ = fiches(modele, famille)[0]!.occurrence;
    const sansFiche = (apres: Modele, avant = modele) => { const r = suivre(avant, apres); expect(fiches(r.modele, famille)).toHaveLength(1); return r.modele; };
    sansFiche(P.copier(modele, objets, v3(0, 20, 3)).modele);
    const copie = P.copier(modele, objets, LOIN).modele, c = nouvelles(modele, copie);
    const transformer = (T: P.Matrice4) => c.reduce((m, o) => change(m, o, { transformation: P.composer(T, m.racine.occurrences[o]!.transformation) }), copie);
    sansFiche(transformer(P.echelle(v3(0, 0, 0), v3(1.5, 1, 1))));
    sansFiche(transformer(P.echelle(v3(0, 0, 0), v3(-1, 1, 1))));
    sansFiche(transformer(P.rotation(v3(0, 0, 0), v3(1, 0, 0), 0.2)));
    sansFiche(c.reduce((m, o) => change(m, o, { niveau: "autre" }), copie));
    // Original repris à la main : une pièce étrangère rangée dedans.
    const g = P.creerGroupeDepuisFaces(modele, [[[v3(50, 0, 0), v3(51, 0, 0), v3(51, 1, 0)]]], { nom: "Talus" }), range = oui(P.rangerObjets(g.modele, { source: [], cible: [occ], ids: [g.occurrence] })).modele;
    sansFiche(P.copier(range, Object.keys(range.racine.occurrences), LOIN).modele, range);
  });

  it.each(TOUS)("%s sous une balise verrouillée : la copie est un vrai ouvrage, l'original et la balise ne changent pas", (_nom, faire) => {
    const { modele, famille, objets } = faire();
    let b = "";
    const avec = P.modifierAnnotations(modele, (a, id) => { b = id("b"); a.balises[b] = { id: b, nom: "Existant", couleur: "#000000", visible: true }; }).modele;
    const m = P.modifierBalise(P.baliserOccurrences(avec, objets, b).modele, b, { verrouillee: true }).modele;
    const r = suivre(m, P.copier(m, objets, LOIN).modele).modele;
    expect(ouvrages(r)).toHaveLength(objets.length * 2);
    expect(r.annotations!.balises).toEqual(m.annotations!.balises);
    expect((r.annotations![famille] as unknown as Record<Id, Fiche>)[fiches(m, famille)[0]!.id]).toEqual(fiches(m, famille)[0]);
    for (const o of objets) expect(r.racine.occurrences[o]).toEqual(m.racine.occurrences[o]);
    for (const o of nouvelles(m, r)) expect(r.racine.occurrences[o]!.balise).toBe(b);
  });

  it("identité neuve : ni étage lié, ni identité IFC, ni repère ; la matière et le nom restent", () => {
    const { modele } = OUVRAGES["dalle"]!(), o = Object.keys(modele.racine.occurrences)[0]!;
    const m = change(modele, o, { copieDe: "o999", repere: "A1", ifc: { classe: "IfcSlab", globalId: "0".repeat(22) }, nom: "Plancher estimé", materiau: "ma1" });
    const r = suivre(m, P.copier(m, [o], LOIN).modele).modele, c = r.racine.occurrences[nouvelles(m, r)[0]!]!;
    expect(c).toMatchObject({ nom: "Plancher estimé", materiau: "ma1" });
    expect([c.copieDe, c.repere, c.ifc]).toEqual([undefined, undefined, undefined]);
    expect(r.racine.occurrences[o]).toEqual(m.racine.occurrences[o]);
  });

  it("mur percé : baies au numéro suivant, sans repère recopié ; la menuiserie copiée avec lui est à lui", () => {
    const p = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], MUR)), b = oui(P.poserBaie(p.modele, p.ids[0]!, BAIE)), rep = oui(P.repererBaie(b.modele, p.ids[0]!, b.id, "F-12"));
    const g = oui(P.poserMenuiserie(rep.modele, p.ids[0]!, b.id, MENUISERIE)).modele, tout = Object.keys(g.racine.occurrences);
    const r = suivre(g, P.copier(g, tout, LOIN, { copies: 2 }).modele).modele;
    const baies = Object.values(r.annotations!.murs!).flatMap((w) => w.baies ?? []);
    expect(baies.map((x) => x.id).sort()).toEqual(["F1", "F2", "F3"]);
    expect(baies.map((x) => x.repere).filter(Boolean)).toEqual(["F-12"]);
    expect(new Set(baies.map((x) => x.menuiserie)).size).toBe(3);
    expect(P.menuiseriesDuModele(r)).toHaveLength(3);
    expect(P.suivreMenuiseries(r)).toBe(r);
    expect(ouvrages(r)).toHaveLength(6);
    // Le mur seul : sa baie n'a pas de menuiserie.
    const seul = suivre(g, P.copier(g, [g.annotations!.murs![p.ids[0]!]!.occurrence], LOIN).modele).modele;
    expect(P.menuiseriesDuModele(seul)).toHaveLength(1);
    expect(Object.values(seul.annotations!.murs!).flatMap((w) => w.baies ?? []).filter((x) => x.menuiserie)).toHaveLength(1);
  });

  it("un mur copié contre un autre s'y raccorde comme un mur déplacé", () => {
    const p = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)], [v3(20, 0, 0), v3(20, 6, 0)]], MUR)), w = p.modele.annotations!.murs![p.ids[1]!]!;
    const r = suivre(p.modele, P.copier(p.modele, [w.occurrence], v3(-12, 0, 0)).modele).modele;
    const direct = oui(P.poserMurs(p.modele, [[v3(8, 0, 0), v3(8, 6, 0)]], MUR)).modele;
    expect(memesFaces(direct, Object.keys(direct.racine.occurrences), r, Object.keys(r.racine.occurrences))).toBe(true);
  });

  it("un ouvrage peint se copie peint, et n'est pas reconstruit", () => {
    for (const [nom, f] of TOUS.filter(([n]) => ["mur", "dalle", "toiture", "escalier", "garde-corps", "rampe"].includes(n))) {
      const { modele, famille, objets } = f(), m = peindre(modele, objets[0]!), brute = P.copier(m, objets, LOIN).modele, r = suivre(m, brute);
      expect(fiches(r.modele, famille), nom).toHaveLength(2);
      expect(ouvrages(r.modele), nom).toHaveLength(2);
      const c = nouvelles(m, brute)[0]!;
      expect(r.occurrences, nom).toEqual({});
      expect(Object.values(P.contexte(r.modele, c).faces).some((x) => x.materiauRecto === "ma1"), nom).toBe(true);
      expect(P.signatureGroupe(r.modele, c), nom).not.toBe(fiches(r.modele, famille).find((x) => x.occurrence === c)!.signature);
    }
  });

  it("la trémie d'un escalier ne se recopie pas ; un garde-corps lié à un escalier reste une forme", () => {
    const { modele } = OUVRAGES["dalle"]!(), d = Object.values(modele.annotations!.dalles!)[0]!;
    const lie = P.modifierAnnotations(modele, (a) => { a.dalles[d.id] = { ...d, escaliersTremies: ["e1"] }; }).modele;
    const r = suivre(lie, P.copier(lie, [d.occurrence], LOIN).modele).modele;
    expect(Object.values(r.annotations!.dalles!).map((x) => x.escaliersTremies)).toEqual([["e1"], undefined]);
    const e = OUVRAGES["escalier"]!().modele, id = Object.keys(e.annotations!.escaliers!)[0]!;
    const g = oui(P.poserGardeCorps(e, { genre: "escalier", escalier: id, cote: "gauche" }, { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 })).modele;
    const suivi = suivre(g, P.copier(g, Object.keys(g.racine.occurrences), LOIN).modele), s = suivi.modele;
    expect(suivi.sansFiche).toBe(1);
    expect([fiches(s, "escaliers").length, fiches(s, "gardeCorps").length]).toEqual([2, 1]);
  });

  it("sans copie, le dessin est rendu tel quel ; une variante garde les fiches qu'elle vient d'écrire", () => {
    const { modele } = OUVRAGES["mur"]!();
    const t = P.creerGroupeDepuisFaces(modele, [[[v3(50, 0, 0), v3(51, 0, 0), v3(51, 1, 0)]]], { nom: "Forme" }).modele;
    expect(suivre(modele, t).modele).toBe(t);
  });

  it.each(TOUS)("%s : la copie garde l'origine suivie de l'objet, avec ou sans fiche", (_nom, faire) => {
    const { modele, objets, famille } = faire();
    for (const origine of [{ site: true }, { classes: ["IfcWall"], parents: ["IfcBuildingStorey"], batiment: true }]) {
      const venu = objets.reduce((m, id) => change(m, id, { donnees: { [P.CLE_ORIGINE_OBJETS]: { objet: [origine] } } }), modele);
      const brute = P.copier(venu, objets, LOIN, { copies: 2 }).modele;
      const etire = P.transformer(brute, nouvelles(venu, brute), [1.1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele;
      expect(fiches(suivre(venu, etire).modele, famille)).toHaveLength(1);
      for (const m of [suivre(venu, brute).modele, suivre(venu, etire).modele]) for (const o of Object.values(m.racine.occurrences))
        expect(P.originesObjet(o, m.definitions[o.definition], P.objetsDuSiteDesignes(m))).toContainEqual(origine);
    }
  });

  it("les voisins d'un mur suffisent : mêmes raccords qu'en lisant tout le dessin", () => {
    // Suite pseudo-aléatoire fixe ; des points sur une grille large, pour des angles, des T, des croix et des nœuds.
    let g = 7;
    const n = (max: number) => (g = (g * 48271) % 2147483647) % max, p = () => v3(n(12) * 3, n(12) * 3, 0);
    const murs = Array.from({ length: 160 }, (_, i): P.Mur => ({ id: `w${i}`, occurrence: `o${i}`, signature: "", axe: n(3) ? [p(), p()] : [p(), p(), p()], ferme: false, epaisseur: 0.1 + n(3) / 10, hauteur: 3, reference: (["axe", "interieur", "exterieur"] as const)[n(3)]! } as unknown as P.Mur))
      .filter((w) => w.axe.every((q, i) => !i || q.x !== w.axe[i - 1]!.x || q.y !== w.axe[i - 1]!.y));
    const proches = new Voisinage(murs);
    let raccords = 0, lus = 0;
    for (const w of murs) {
      const e = empreinteMur(w, murs), voisins = proches.de(w);
      expect(empreinteMur(w, voisins)).toEqual(e);
      raccords += e.jonctions.length; lus += voisins.length;
    }
    expect(raccords).toBeGreaterThan(300);
    expect(lus).toBeLessThan(murs.length * (murs.length - 1));
  });

  const volumes = (m: Modele, ids: readonly Id[]) => ids.map((o) => P.volume(m, o)!.toFixed(3));
  const parId = (m: Modele) => fiches(m, "murs").sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true })).map((w) => w.occurrence);

  it("mur porteur et cloison croisés : la copie garde le mur qui passe, volume par volume", () => {
    let m = oui(P.poserMurs(niveaux().m, [[v3(0, 0, 0), v3(8, 0, 0)]], { ...MUR, epaisseur: 0.3 })).modele;
    m = oui(P.poserMurs(m, [[v3(4, -3, 0), v3(4, 3, 0)]], { ...MUR, epaisseur: 0.1 })).modele;
    m = oui(P.poserMurs(m, [[v3(8, 0, 0), v3(8, 6, 0)]], { ...MUR, epaisseur: 0.3 })).modele;
    const avant = parId(m), brute = P.copier(m, Object.keys(m.racine.occurrences), LOIN, { copies: 2 }).modele, r = suivre(m, brute).modele, apres = parId(r);
    expect(apres).toHaveLength(9);
    const v = volumes(m, avant), rendus = volumes(r, apres);
    expect(rendus).toEqual([...v, v[0], v[0], v[1], v[1], v[2], v[2]]);
    expect(memesFaces(brute, Object.keys(brute.racine.occurrences), r, Object.keys(r.racine.occurrences))).toBe(true);
    // Le porteur peint : la cloison copiée s'arrête encore contre lui.
    const p = peindre(m, avant[0]!), rp = suivre(p, P.copier(p, Object.keys(p.racine.occurrences), LOIN).modele).modele;
    expect(volumes(rp, parId(rp))).toEqual([v[0], v[1], v[2], v[0], v[1], v[2]]);
  });

  it("mur peint, copié, dépeint puis déplacé : il suit une seule fois", () => {
    for (const nom of ["mur", "mur en couches"]) {
      const { modele, objets } = OUVRAGES[nom]!(), o = objets[0]!, couche = Object.keys(P.contexte(modele, o).occurrences)[0];
      const peint = (m: Modele, occ: Id, matiere: Id | null) => {
        const c = P.contexte(m, occ).occurrences[couche ? Object.keys(P.contexte(m, occ).occurrences)[0]! : ""], faces = c ? m.definitions[c.definition]!.contenu.faces : P.contexte(m, occ).faces;
        if (!c) return P.peindreFaces(m, Object.keys(faces), matiere, { dans: occ }).modele;
        const d = m.definitions[c.definition]!;
        return { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...d.contenu, faces: Object.fromEntries(Object.entries(faces).map(([k, { materiauRecto: _r, ...f }]) => [k, matiere ? { ...f, materiauRecto: matiere } : f])) } } } };
      };
      const m = peint(modele, o, "ma1"), r = suivre(m, P.copier(m, [o], LOIN).modele).modele, c = nouvelles(m, r)[0]!, fiche = () => fiches(r, "murs").find((w) => w.occurrence === c)!;
      expect(P.signatureGroupe(r, c), nom).not.toBe(fiche().signature);
      const nu = peint(r, c, null);
      expect(P.signatureGroupe(nu, c), nom).toBe(fiche().signature);
      if (!couche) expect(P.signatureGroupe(nu, o), nom).toBe(P.signatureGroupe(m, o));
      const fini = suivre(nu, P.transformer(nu, [c], P.translation(v3(0, 1, 0))).modele).modele, w = fini.annotations!.murs![fiche().id]!;
      expect(w.axe.map((q) => q.y), nom).toEqual([21, 21]);
      expect(Object.values(P.contexte(fini, w.occurrence).sommets).every((q) => q.position.y > 20.8 && q.position.y < 21.2), nom).toBe(true);
    }
  });

  it("ouvrage peint coupé puis collé : aucune définition abandonnée dans le dessin", () => {
    const { modele, objets } = OUVRAGES["dalle"]!(), m = peindre(modele, objets[0]!), vide = P.effacerEntites(m, objets).modele;
    const r = suivre(vide, P.collerDepuisInstantane(vide, m, objets, LOIN).modele, m).modele;
    expect(ouvrages(r)).toHaveLength(1);
    expect(Object.keys(r.definitions)).toEqual(Object.values(r.racine.occurrences).map((o) => o.definition));
  });

  it("une fiche qui ne dit pas vrai ne se copie pas, ouvrage peint compris", () => {
    const n = niveaux(), pose0 = oui(P.poserMurs(n.m, [[v3(0, 0, 0), v3(8, 0, 0)]], MUR));
    const rattache = P.rattacherOccurrencesNiveau(pose0.modele, Object.keys(pose0.modele.racine.occurrences), n.depart).modele;
    const perce = oui(P.poserBaie(rattache, pose0.ids[0]!, BAIE)).modele, w = () => perce.annotations!.murs![pose0.ids[0]!]!;
    const copiees = (m: Modele, f: Famille = "murs") => {
      const s = suivre(m, P.copier(m, Object.keys(m.racine.occurrences), LOIN).modele), n = fiches(s.modele, f).length - 1;
      // Une copie sans fiche est toujours dite, une copie avec sa fiche jamais.
      expect(s.sansFiche ?? 0).toBe(1 - n);
      return n;
    };
    const retouche = (c: object) => ({ ...perce, annotations: { ...perce.annotations!, murs: { [w().id]: { ...w(), ...c } } } }) as Modele;
    expect(copiees(perce)).toBe(1);
    for (const c of [{ epaisseur: 0.35 }, { hauteur: 2.5 }, { baies: w().baies!.map((b) => ({ ...b, largeur: 2 })) }]) for (const m of [retouche(c), peindre(retouche(c), w().occurrence)]) expect(copiees(m), JSON.stringify(c)).toBe(0);
    // Sol fini relevé après la pose : la fenêtre en place ne suit pas la fiche, la copie non plus.
    const releve = oui(P.modifierSolFini(perce, n.depart, 0.15)).modele;
    expect(copiees(releve)).toBe(0);
    const vide = oui(P.modifierSolFini(P.effacerEntites(perce, [w().occurrence]).modele, n.depart, 0.15)).modele;
    expect(ouvrages(suivre(vide, P.collerDepuisInstantane(vide, perce, [w().occurrence], LOIN).modele, perce).modele)).toHaveLength(0);
    const d = OUVRAGES["dalle"]!().modele, fiche = Object.values(d.annotations!.dalles!)[0]!, fausse = { ...d, annotations: { ...d.annotations!, dalles: { [fiche.id]: { ...fiche, epaisseur: 0.4 } } } } as Modele;
    expect(copiees(d, "dalles")).toBe(1);
    expect(copiees(fausse, "dalles")).toBe(0);
    expect(copiees(peindre(fausse, fiche.occurrence), "dalles")).toBe(0);
  });

  it("trop lourd pour s'enregistrer : annoncé avant, et toutes les copies restent des formes", () => {
    const { modele, famille, objets } = OUVRAGES["mur"]!();
    const trois = P.copier(modele, objets, LOIN, { copies: 3 }).modele, plein = { ...modele.annotations!, materiaux: { mx: { id: "mx", nom: "x".repeat(6_960_000), couleur: "#ffffff" } } } as unknown as Modele["annotations"];
    expect(P.copiesTropLourdes(modele, trois)).toBeNull();
    const lourd = { ...modele, annotations: plein! } as Modele, cent = P.copier(lourd, objets, LOIN, { copies: 200 }).modele;
    const dit = P.copiesTropLourdes(lourd, cent)!;
    expect(dit.copies).toBe(200);
    expect(dit.possibles).toBeGreaterThan(0);
    expect(dit.possibles).toBeLessThan(200);
    // « x200 » d'un mur et « x200 » de trois murs : 200 copies, et trois fois moins de copies possibles.
    const troisMurs = oui(P.poserMurs(lourd, [[v3(0, 30, 0), v3(8, 30, 0)], [v3(0, 40, 0), v3(8, 40, 0)]], MUR)).modele, ds = P.copiesTropLourdes(troisMurs, P.copier(troisMurs, Object.keys(troisMurs.racine.occurrences), LOIN, { copies: 200 }).modele)!;
    expect(ds.copies).toBe(200);
    expect(ds.possibles).toBeGreaterThan(dit.possibles / 3 - 3);
    expect(ds.possibles).toBeLessThan(dit.possibles / 3 + 3);
    const r = suivre(lourd, cent);
    expect(r.tropLourd).toEqual(dit);
    expect(fiches(r.modele, famille)).toHaveLength(1);
    expect(r.modele).toBe(cent);
    // Le nombre annoncé tient : ces copies-là ont toutes leur fiche, et le dessin s'enregistre.
    const juste = suivre(lourd, P.copier(lourd, objets, LOIN, { copies: dit.possibles }).modele);
    expect(juste.tropLourd).toBeUndefined();
    expect(fiches(juste.modele, famille)).toHaveLength(dit.possibles + 1);
    expect(JSON.stringify(juste.modele).length).toBeLessThan(P.POIDS_MAX_COPIES);
  }, 20_000);
});
