/**
 * Cas 4 du catalogue, étape 3 : locaux (D9-F10-016). Surface, périmètre, niveau, hauteur et volume calculés depuis la
 * géométrie et recalculés quand elle bouge ; contour ouvert signalé, jamais une surface fausse.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { type Modele, ajouterRectangle, boiteOccurrence, deplacer, effacerEntites, grouper, masquerEntites, modeleVide, pousserTirer, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { creerLocal, epaisseurDalle, estLocal, lireFauxPlafond, lireSaisieLocal, modifierFauxPlafond, localDeLaFace, mesurerLocal, modifierLocal, numeroSuivant, supprimerLocal, tableauLocaux, tableauLocauxGarde } from "./locaux.js";
import { analyserEtages, modeleEtagesEclates } from "./etages-eclates.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.faces).filter((f) => !avant.racine.faces[f]);
/** Sol 5 × 4 à z, et sa face. */
function sol(m: Modele, z: number, x = 0, l = 5, p = 4): { modele: Modele; face: string } {
  const r = ajouterRectangle(m, v3(x, 0, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  return { modele: r, face: nouvelles(m, r)[0]! };
}

describe("locaux", () => {
  it("crée un local sur une face de sol : surface, périmètre, niveau, centre", () => {
    let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.5 })).modele;
    const s = sol(m, 0);
    m = ok(creerLocal(s.modele, s.face, { numero: "101", nom: "Séjour", usage: "Séjour" })).modele;
    const [l] = tableauLocaux(m).lignes;
    expect(l!.etat).toBe("ferme");
    expect(l!.surface).toBeCloseTo(20, 9);
    expect(l!.perimetre).toBeCloseTo(18, 9);
    expect(l!.niveau?.nom).toBe("RDC");
    expect(l!.centre).toEqual({ x: 2.5, y: 2, z: 0 });
    expect(l!.hauteur).toBeNull();
    expect(l!.volume).toBeNull();
    expect(localDeLaFace(m, s.face)?.nom).toBe("Séjour");
  });

  it("tableau gardé : calculé une fois par dessin, juste après une modification, une annulation et dans la vue éclatée", () => {
    const rdc = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
    const haut = ok(ajouterNiveau(rdc.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
    const s0 = sol(haut.modele, 0);
    const s1 = sol(ok(creerLocal(s0.modele, s0.face, { numero: "1", nom: "A" })).modele, 3);
    const m = ok(creerLocal(s1.modele, s1.face, { numero: "2", nom: "B" })).modele;
    const garde = tableauLocauxGarde(m);
    expect(tableauLocauxGarde(m)).toBe(garde);
    const change = ok(modifierLocal(m, Object.keys(m.annotations!.locaux!)[0]!, { numero: "9", nom: "C" })).modele;
    expect(tableauLocauxGarde(change)).toEqual(tableauLocaux(change));
    expect(tableauLocauxGarde(change).lignes.some((l) => l.local.numero === "9")).toBe(true);
    // Annuler rend le dessin d'avant : son tableau est toujours juste.
    expect(tableauLocauxGarde(m)).toEqual(tableauLocaux(m));
    const vu = modeleEtagesEclates(m, analyserEtages(m), { ecart: 4, deplacements: {}, traversants: "avec" }).modele;
    expect(tableauLocauxGarde(vu).lignes.map((l) => l.centre?.z)).toEqual([0, 7]);
    expect(tableauLocauxGarde(m).lignes.map((l) => l.centre?.z)).toEqual([0, 3]);
  });

  it("refus nommés : face inconnue ou déjà prise, numéro pris, hauteur non positive", () => {
    const s = sol(modeleVide(), 0);
    const m = ok(creerLocal(s.modele, s.face, { numero: "1", nom: "A" })).modele;
    expect(creerLocal(m, "f999", { numero: "2", nom: "B" })).toEqual({ ok: false, erreur: "face" });
    expect(creerLocal(m, s.face, { numero: "2", nom: "B" })).toEqual({ ok: false, erreur: "face-prise" });
    const s2 = sol(m, 0, 10);
    expect(creerLocal(s2.modele, s2.face, { numero: " 1 ", nom: "B" })).toEqual({ ok: false, erreur: "numero-pris" });
    expect(creerLocal(s2.modele, s2.face, { numero: "2", nom: "B", hauteur: 0 })).toEqual({ ok: false, erreur: "hauteur" });
    expect(numeroSuivant(m)).toBe("2");
  });

  it("hauteur sous plafond mesurée jusqu'à la face au-dessus, ou déclarée ; volume", () => {
    const s = sol(modeleVide(), 0);
    const plafond = sol(s.modele, 2.5, -1, 7, 6);
    let m = ok(creerLocal(plafond.modele, s.face, { numero: "1", nom: "Séjour" })).modele;
    let l = tableauLocaux(m).lignes[0]!;
    expect(l.hauteur).toBeCloseTo(2.5, 9);
    expect(l.origineHauteur).toBe("mesuree");
    expect(l.volume).toBeCloseTo(50, 9);
    // Masquer le plafond (pour voir le plan) ne change ni la hauteur ni le volume (relecture de la PR #483).
    const masque = tableauLocaux(masquerEntites(m, [plafond.face]).modele).lignes[0]!;
    expect([masque.hauteur, masque.volume]).toEqual([l.hauteur, l.volume]);
    m = ok(modifierLocal(m, l.local.id, { numero: "1", nom: "Séjour", hauteur: 2.4 })).modele;
    l = tableauLocaux(m).lignes[0]!;
    expect(l.origineHauteur).toBe("declaree");
    expect(l.volume).toBeCloseTo(48, 9);
  });

  it("recalcul exact quand une paroi bouge de 0,20 m ; contour ouvert si la face disparaît", () => {
    const s = sol(modeleVide(), 0);
    let m = ok(creerLocal(s.modele, s.face, { numero: "1", nom: "Séjour" })).modele;
    const f = m.racine.faces[s.face]!;
    const droite = new Set(f.exterieur.filter((v) => Math.abs(m.racine.sommets[v]!.position.x - 5) < 1e-9));
    const arete = Object.values(m.racine.aretes).find((a) => droite.has(a.a) && droite.has(a.b))!;
    m = deplacer(m, [arete.id], v3(0.2, 0, 0)).modele;
    expect(tableauLocaux(m).lignes[0]!.surface).toBeCloseTo(20.8, 9);
    m = effacerEntites(m, [s.face]).modele;
    const l = tableauLocaux(m);
    expect(l.lignes[0]!.etat).toBe("contour-ouvert");
    expect(l.lignes[0]!.surface).toBeNull();
    expect(l.total).toBe(0);
    expect(l.evalues).toBe(0);
  });

  it("saisie lue sans correction silencieuse ; suppression ; persistance validée", () => {
    expect(lireSaisieLocal({ numero: " 101 ", nom: "Séjour", usage: "", hauteur: "2,50" })).toEqual({ valeurs: { numero: "101", nom: "Séjour", hauteur: 2.5 } });
    expect(lireSaisieLocal({ numero: "", nom: "A", usage: "", hauteur: "" })).toEqual({ erreur: "numero" });
    expect(lireSaisieLocal({ numero: "1", nom: "A", usage: "", hauteur: "-1" })).toEqual({ erreur: "hauteur" });
    const s = sol(modeleVide(), 0);
    const r = ok(creerLocal(s.modele, s.face, { numero: "1", nom: "A" }));
    const d = differencePlanche(s.modele, r.modele);
    expect(d && estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(s.modele, d!))).toBe(empreintePlanche(r.modele));
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
    const faux = JSON.parse(JSON.stringify(r.modele));
    faux.annotations.locaux[r.id].nom = "";
    expect(lireModelePlanche(faux)).toBeNull();
    expect(estLocal("l1", { id: "l1", numero: "1", nom: "A", face: "f1", hauteur: -2 })).toBe(false);
    const sup = ok(supprimerLocal(r.modele, r.id)).modele;
    expect(sup.annotations?.locaux).toBeUndefined();
    expect(mesurerLocal(r.modele, r.modele.annotations!.locaux![r.id]!).etat).toBe("ferme");
  });
});

/** Dalle de `ep` m dont le dessus est à z, groupée, d'emprise x ∈ [-1, 6], y ∈ [-1, 5]. */
function dalle(m: Modele, z: number, ep: number): { modele: Modele; occ: string } {
  const r = ajouterRectangle(m, v3(-1, -1, z), v3(7, 0, 0), v3(0, 6, 0)).modele;
  const f = nouvelles(m, r)[0]!;
  let p = pousserTirer(r, f, ep).modele;
  // Le sens de la poussée suit la normale de la face : on ramène le dessus à z.
  const toutes = Object.keys(p.racine.faces).filter((x) => !m.racine.faces[x]);
  const g = grouper(p, toutes);
  p = g.modele;
  const b = boiteOccurrence(p, g.occurrence)!;
  p = deplacer(p, [g.occurrence], { x: 0, y: 0, z: z - b.max.z }).modele;
  return { modele: p, occ: g.occurrence };
}

describe("hauteur libre (lot C1, étape 1b, D4-F5-041)", () => {
  /** RDC brut ±0,00 et R+1 brut +2,85, dalle de 0,25 rattachée à R+1, local « Séjour » au RDC. */
  function maison(): { m: Modele; rdc: string; r1: string; local: string; dalle: string } {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 2.85, hauteur: 2.85 }));
    const s = sol(b.modele, 0);
    const d = dalle(s.modele, 2.85, 0.25);
    const m = rattacherOccurrencesNiveau(d.modele, [d.occ], b.id).modele;
    const l = ok(creerLocal(m, s.face, { numero: "1", nom: "Séjour" }));
    return { m: l.modele, rdc: a.id, r1: b.id, local: l.id, dalle: d.occ };
  }

  it("brut au-dessus − dalle lue sur l'objet − faux plafond − sol fini (maquette : 2,30 m)", () => {
    const x = maison();
    let m = ok(modifierSolFini(x.m, x.rdc, 0.08)).modele;
    m = ok(modifierFauxPlafond(m, x.local, 0.22)).modele;
    const l = tableauLocaux(m).lignes[0]!;
    expect(l.dalle).toBeCloseTo(0.25, 9);
    expect(l.hauteurLibre).toBeCloseTo(2.3, 9);
    // Faux plafond nul : saisi, donc évalué.
    expect(tableauLocaux(ok(modifierFauxPlafond(m, x.local, 0)).modele).lignes[0]!.hauteurLibre).toBeCloseTo(2.52, 9);
  });

  it("une donnée absente : « non évaluée », jamais supposée", () => {
    const x = maison();
    const avecTout = ok(modifierFauxPlafond(ok(modifierSolFini(x.m, x.rdc, 0.08)).modele, x.local, 0.22)).modele;
    // Sans faux plafond saisi.
    expect(tableauLocaux(ok(modifierSolFini(x.m, x.rdc, 0.08)).modele).lignes[0]!.hauteurLibre).toBeNull();
    // Sans sol fini saisi.
    expect(tableauLocaux(ok(modifierFauxPlafond(x.m, x.local, 0.22)).modele).lignes[0]!.hauteurLibre).toBeNull();
    // Sans dalle rattachée au niveau au-dessus.
    const detache = rattacherOccurrencesNiveau(avecTout, [x.dalle], null).modele;
    expect(tableauLocaux(detache).lignes[0]!.dalle).toBeNull();
    expect(tableauLocaux(detache).lignes[0]!.hauteurLibre).toBeNull();
    // Dalle qui ne couvre pas le local.
    const loin = deplacer(avecTout, [x.dalle], { x: 20, y: 0, z: 0 }).modele;
    expect(tableauLocaux(loin).lignes[0]!.hauteurLibre).toBeNull();
    // Pas de niveau au-dessus : R+1 n'a rien au-dessus de lui.
    expect(epaisseurDalle(avecTout, avecTout.annotations!.niveaux![x.rdc]!, { x: 2, y: 2 })).toBeNull();
  });

  it("les lectures de dalle gardées pour un dessin donnent le tableau d'un calcul de zéro, avant et après un déplacement", () => {
    const x = maison();
    const m = ok(modifierFauxPlafond(ok(modifierSolFini(x.m, x.rdc, 0.08)).modele, x.local, 0.22)).modele;
    // Une copie sans aucun objet partagé : rien ne peut venir de ce qui a été gardé.
    const neuf = (d: Modele): Modele => structuredClone(d) as Modele;
    expect(tableauLocaux(m)).toEqual(tableauLocaux(neuf(m)));
    for (const v of [{ x: 0.5, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }, { x: 0, y: 0, z: 0.1 }]) {
      const b = deplacer(m, [x.dalle], v).modele;
      expect(tableauLocaux(b)).toEqual(tableauLocaux(neuf(b)));
    }
    expect(tableauLocaux(deplacer(m, [x.dalle], { x: 20, y: 0, z: 0 }).modele).lignes[0]!.dalle).toBeNull();
    expect(tableauLocaux(m).lignes[0]!.dalle).toBeCloseTo(0.25, 9);
  });

  it("la dalle doit couvrir réellement le point : deux morceaux groupés, le vide entre eux n'a pas de dalle", () => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 2.85, hauteur: 2.85 }));
    let m = a.modele;
    const avant = m;
    for (const x0 of [-3, 2]) {
      const r = ajouterRectangle(m, v3(x0, -1, 2.6), v3(1, 0, 0), v3(0, 2, 0)).modele;
      m = pousserTirer(r, nouvelles(m, r)[0]!, 0.25).modele;
    }
    const g = grouper(m, Object.keys(m.racine.faces).filter((f) => !avant.racine.faces[f]));
    m = g.modele;
    const b = boiteOccurrence(m, g.occurrence)!;
    m = deplacer(m, [g.occurrence], { x: 0, y: 0, z: 2.85 - b.max.z }).modele;
    m = rattacherOccurrencesNiveau(m, [g.occurrence], a.id).modele;
    const n = m.annotations!.niveaux![a.id]!;
    expect(epaisseurDalle(m, n, { x: 0, y: 0 })).toBeNull();
    expect(epaisseurDalle(m, n, { x: 2.5, y: 0 })).toBeCloseTo(0.25, 9);
    expect(epaisseurDalle(m, n, { x: -2.5, y: 0.5 })).toBeCloseTo(0.25, 9);
  });

  it("le faux plafond suit le local : modifier le local le garde, saisie à la virgule, refus nommé", () => {
    const x = maison();
    const m = ok(modifierFauxPlafond(x.m, x.local, 0.22)).modele;
    const r = ok(modifierLocal(m, x.local, { numero: "1", nom: "Salon" })).modele;
    expect(r.annotations?.locaux?.[x.local]?.fauxPlafond).toBe(0.22);
    expect(lireFauxPlafond(" 0,22 ")).toEqual({ fauxPlafond: 0.22 });
    expect(lireFauxPlafond("")).toEqual({ fauxPlafond: null });
    expect(lireFauxPlafond("-1")).toEqual({ erreur: "faux-plafond" });
    expect(modifierFauxPlafond(m, x.local, -0.1)).toEqual({ ok: false, erreur: "faux-plafond" });
    expect(modifierFauxPlafond(m, "l999", 0.1)).toEqual({ ok: false, erreur: "absent" });
    expect(ok(modifierFauxPlafond(m, x.local, null)).modele.annotations?.locaux?.[x.local]?.fauxPlafond).toBeUndefined();
    expect(estLocal(x.local, { ...m.annotations!.locaux![x.local]!, fauxPlafond: -1 })).toBe(false);
    expect(estLocal(x.local, m.annotations!.locaux![x.local]!)).toBe(true);
  });
});

