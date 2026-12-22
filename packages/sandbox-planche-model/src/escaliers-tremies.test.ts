import { describe, expect, it } from "vitest";
import { modifierDalle, poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { poserEscalier } from "./escaliers.js";
import { appliquerTremiesEscalier, percerTremieLiee, previsualiserTremiesEscalier, type CibleTremie } from "./escaliers-tremies.js";
import { proposerTremieEscalierBim, proposerTremieFormeEscalier } from "./escaliers-bim-v2.js";
import { pointsCote, positionSommet } from "./cotes.js";
import { contexte, effacerEntites, estSolide, modifierAnnotations, modeleVide, verrouillerOccurrences, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}
const rectangle = (x: number,y: number,w: number,h: number,z: number) =>
  [v3(x,y,z),v3(x+w,y,z),v3(x+w,y+h,z),v3(x,y+h,z)];
const percer = (dalle: string): CibleTremie => ({ dalle, action: "percer", trace: "empreinte" });
const dalle = (m: Modele, id: string) => m.annotations!.dalles![id]!;

function fixture() {
  const bas = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 0, hauteur: 3 }));
  const haut = ok(ajouterNiveau(bas.modele,{ nom: "Haut", altitude: 3, hauteur: 3 }));
  const milieu = ok(ajouterNiveau(haut.modele,{ nom: "Intermédiaire", altitude: 1.5, hauteur: 1.5 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(milieu.modele,bas.id,.08)).modele,haut.id,.08)).modele;
  const sol = (modele: Modele, niveau: string, decalage: number) =>
    ok(poserDalle(modele,rectangle(-2,-3,10,8,0),[rectangle(6,2,1,1,0)],
      { epaisseur: .2, usage: "plancher", decalage },m.annotations!.niveaux![niveau]!));
  const a = sol(m,milieu.id,.1);
  const b = sol(a.modele,haut.id,0);
  const liaison = { depart: bas.id, arrivee: haut.id };
  const e = ok(poserEscalier(b.modele,v3(0,0,0),v3(4.2,0,0),{ ...liaison, largeur: 1, paillasse: .18, contremarches: 16 }));
  const occurrence = e.modele.annotations!.escaliers![e.id]!.occurrence;
  return { m: e.modele, occurrence, a: a.id, b: b.id, liaison, sans: b.modele, sol };
}

describe("LOD-1 · Trémies confirmées", () => {
  it("prévisualise deux niveaux sans écrire, confirme et annule les deux en un pas", () => {
    const { m, occurrence, a, b } = fixture();
    const avant = empreintePlanche(m);
    const demande = { occurrence, cibles: [percer(a),percer(b)] };
    const r = ok(previsualiserTremiesEscalier(m,demande));
    expect("modele" in r).toBe(false);
    const { apercu } = r;
    expect(apercu.ouvertures.map(o => o.contour[0]!.z)).toEqual([1.6,3]);
    expect(proposerTremieEscalierBim(m,occurrence)).toMatchObject({ etat: "a-confirmer", contour: apercu.ouvertures[1]!.contour });
    expect(appliquerTremiesEscalier(m,apercu,false).ok).toBe(false);
    expect(empreintePlanche(m)).toBe(avant);
    const pose = ok(appliquerTremiesEscalier(m,apercu,true));
    expect(estDeltaPlanche(pose.delta) && estDeltaPlanche(pose.annulation)).toBe(true);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(pose.modele)))!;
    for (const o of apercu.ouvertures) {
      expect(dalle(relu,o.dalle).tremies).toEqual([...dalle(m,o.dalle).tremies,o.contour]);
    }
    expect(previsualiserTremiesEscalier(relu,demande).ok).toBe(false);
    expect(appliquerTremiesEscalier(relu,apercu,true).ok).toBe(false);
    expect(empreintePlanche(appliquerDeltaPlanche(relu,pose.annulation))).toBe(avant);
    expect(empreintePlanche(appliquerDeltaPlanche(m,pose.delta))).toBe(empreintePlanche(relu));
    expect(empreintePlanche(m)).toBe(avant);
  });

  it("réédite uniquement l'ouverture désignée par rang et ancien contour", () => {
    const { m, occurrence, a, b } = fixture();
    const ancien = rectangle(0,-.5,4,1,1.6);
    const autre = dalle(m,a).tremies[0]!;
    const initial = modifierAnnotations(ok(modifierDalle(m,a,{ tremies: [autre,ancien] })).modele,
      an => { an.dalles[a] = { ...an.dalles[a]!, escaliersTremies: [null,occurrence] }; }).modele;
    const contour = rectangle(-.1,-.6,4.4,1.2,1.6);
    const choix = { dalle: a, action: "reediter", rang: 1, ancien: [...ancien].reverse(), trace: "declare", contour } as const;
    const essai = (c: CibleTremie) => previsualiserTremiesEscalier(initial,{ occurrence, cibles: [c] });
    expect(essai({ ...choix, rang: 0 }).ok).toBe(false);
    expect(essai({ ...choix, rang: 0, ancien: autre }).ok).toBe(false);
    expect(essai({ ...choix, contour: rectangle(5,0,1,1,1.6) }).ok).toBe(false);
    expect(essai({ ...choix, contour: ancien }).ok).toBe(false);
    expect(essai({ ...choix, contour: autre }).ok).toBe(false);
    const { apercu } = ok(essai(choix));
    const edit = ok(appliquerTremiesEscalier(initial,apercu,true));
    expect(dalle(edit.modele,a).tremies).toEqual([autre,contour]);
    expect(dalle(edit.modele,b)).toEqual(dalle(initial,b));
    expect(empreintePlanche(appliquerDeltaPlanche(edit.modele,edit.annulation))).toBe(empreintePlanche(initial));
  });

  it("Percer (carte F07.4) lie la trémie à son escalier ; sans escalier désigné, aucune ouverture", () => {
    const { m, occurrence, a } = fixture();
    const contour = rectangle(0,-.5,4,1,1.6);
    const r = ok(percerTremieLiee(m,a,contour,occurrence));
    expect(dalle(r.modele,a).tremies).toHaveLength(dalle(m,a).tremies.length + 1);
    expect(dalle(r.modele,a).escaliersTremies).toEqual([null,occurrence]);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    expect(dalle(relu,a).escaliersTremies).toEqual([null,occurrence]);
    expect(percerTremieLiee(m,a,contour,"").ok).toBe(false);
    expect(percerTremieLiee(m,a,contour,"absente").ok).toBe(false);
  });

  it("la réédition refuse une ouverture déjà liée à un autre escalier", () => {
    const { m, occurrence, a } = fixture();
    const ancien = rectangle(0,-.5,4,1,1.6);
    const autre = dalle(m,a).tremies[0]!;
    const perce = ok(modifierDalle(m,a,{ tremies: [autre,ancien] })).modele;
    const lier = (qui: string) => modifierAnnotations(perce,an => { an.dalles[a] = { ...an.dalles[a]!, escaliersTremies: [null,qui] }; }).modele;
    const choix = { dalle: a, action: "reediter", rang: 1, ancien, trace: "declare", contour: rectangle(-.1,-.6,4.4,1.2,1.6) } as const;
    expect(previsualiserTremiesEscalier(lier("autre-escalier"),{ occurrence, cibles: [choix] })).toMatchObject({ ok: false, motif: "ouverture liée à un autre escalier" });
    expect(previsualiserTremiesEscalier(lier(occurrence),{ occurrence, cibles: [choix] }).ok).toBe(true);
  });

  it("la réédition refuse un ancien trou sans escalier lié : il n'est ni repris ni attribué (LOD-1)", () => {
    const { m, occurrence, a } = fixture();
    const ancien = rectangle(0,-.5,4,1,1.6);
    const autre = dalle(m,a).tremies[0]!;
    const perce = ok(modifierDalle(m,a,{ tremies: [autre,ancien] })).modele;
    const choix = { dalle: a, action: "reediter", rang: 1, ancien, trace: "declare", contour: rectangle(-.1,-.6,4.4,1.2,1.6) } as const;
    const avant = empreintePlanche(perce);
    expect(previsualiserTremiesEscalier(perce,{ occurrence, cibles: [choix] })).toMatchObject({ ok: false, motif: "ouverture sans escalier lié" });
    const lienNul = modifierAnnotations(perce,an => { an.dalles[a] = { ...an.dalles[a]!, escaliersTremies: [null,null] }; }).modele;
    expect(previsualiserTremiesEscalier(lienNul,{ occurrence, cibles: [choix] })).toMatchObject({ ok: false, motif: "ouverture sans escalier lié" });
    expect(empreintePlanche(perce)).toBe(avant);
    expect(dalle(perce,a).escaliersTremies?.[1] ?? null).toBeNull();
  });

  it("refuse les données absentes, doublons, verrous et échecs tardifs sans résultat partiel", () => {
    const { m, occurrence, a, b, sol, liaison } = fixture();
    const base = empreintePlanche(m);
    const invalide = (modele: Modele, cibles: CibleTremie[]) => {
      const avant = empreintePlanche(modele);
      const r = previsualiserTremiesEscalier(modele,{ occurrence, cibles });
      expect(r).toMatchObject({ ok: false, erreur: "non-evaluee", motif: expect.any(String) });
      expect("modele" in r || "apercu" in r).toBe(false);
      expect(empreintePlanche(modele)).toBe(avant);
    };
    invalide(m,[]);
    invalide(m,[percer(a),percer(a)]);
    invalide(m,[percer(a),percer("inconnue")]);
    for (const contour of [rectangle(1,1,1,1,0),rectangle(6.5,2,1,1,3),rectangle(7,1,2,1,3),[]])
      invalide(m,[percer(a),{ dalle: b, action: "percer", trace: "declare", contour }]);
    const depart = sol(m,liaison.depart,0);
    invalide(depart.modele,[percer(depart.id)]);
    for (const id of [occurrence,dalle(m,b).occurrence])
      invalide(verrouillerOccurrences(m,[id],true).modele,[percer(a),percer(b)]);
    const change = ok(modifierSolFini(m,liaison.arrivee,.2)).modele;
    invalide(change,[percer(a)]);
    const brut = JSON.parse(JSON.stringify(m));
    delete brut.annotations.niveaux[liaison.depart].solFini;
    invalide(brut,[percer(b)]);
    expect(empreintePlanche(m)).toBe(base);
  });

  it("réutilise l'union de F07.4 pour les deux dalles et refuse un aperçu altéré", () => {
    const { sans, liaison, a, b } = fixture();
    const { modele, occurrence } = ok(poserObjetEscalierV2(sans,{ type: "l", sens: "gauche", contremarchesAvantPalier: 6,
      hauteurM: 3, largeurM: 1, contremarches: 14, gironM: .25, epaisseurM: .1, contexte: "interieur", materiau: "autre" },
      { ...liaison, xM: .6, yM: .6, angleRad: 0 },2));
    const demande = { occurrence, cibles: [percer(a),percer(b)] };
    // Contour d'essai dans le repère recentré de l'adaptateur.
    const plans = { union: () => [{ trous: [], exterieur: [[0,0],[2.25,0],[2.25,2.75],[1.25,2.75],[1.25,1],[0,1]] as [number,number][] }] };
    expect(previsualiserTremiesEscalier(modele,demande).ok).toBe(false);
    expect(previsualiserTremiesEscalier(modele,demande,{ union: () => [] }).ok).toBe(false);
    const { apercu } = ok(previsualiserTremiesEscalier(modele,demande,plans));
    expect(proposerTremieFormeEscalier(modele,occurrence,plans)).toMatchObject({ etat: "a-confirmer", contour: apercu.ouvertures[1]!.contour });
    const faux = JSON.parse(JSON.stringify(apercu));
    faux.ouvertures[0].contour[0].x += 1;
    expect(appliquerTremiesEscalier(modele,faux,true,plans).ok).toBe(false);
    expect(appliquerTremiesEscalier(modele,apercu,true,plans).ok).toBe(true);
  });

  it("refuse une face latérale supprimée malgré les mêmes sommets, y compris au rejeu", () => {
    const { m, occurrence, a } = fixture();
    const demande = { occurrence, cibles: [percer(a)] };
    const { apercu } = ok(previsualiserTremiesEscalier(m,demande));
    const dans = dalle(m,a).occurrence;
    const c = contexte(m,dans);
    const face = Object.values(c.faces).find(f => Math.abs(f.normale.z) < 1e-6)!;
    const modifie = effacerEntites(m,[face.id],{ dans }).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(modifie)))!;
    expect(contexte(relu,dans).sommets).toEqual(c.sommets);
    expect(estSolide(relu,dans)).toBe(false);
    const avant = empreintePlanche(relu);
    expect(previsualiserTremiesEscalier(relu,demande)).toMatchObject({ ok: false, motif: expect.stringContaining("topologie") });
    expect(appliquerTremiesEscalier(relu,apercu,true).ok).toBe(false);
    expect(appliquerTremiesEscalier(relu,{ ...apercu, avant },true)).toMatchObject({ ok: false, motif: expect.stringContaining("topologie") });
    expect(empreintePlanche(relu)).toBe(avant);
  });

  // Revue de A sur #890 (P2, trémies) : la carte passe par la préparation transactionnelle. Une dalle portant une cote
  // associée est refusée dès la proposition, avec le motif, au lieu de laisser la cote orpheline après le percement.
  it("carte : la proposition refuse le percement d'une dalle à cote associée, motif gardé", () => {
    const r1 = ok(ajouterNiveau(modeleVide(), { nom: "R+1", altitude: 2.9, hauteur: 3 }));
    const r2 = ok(ajouterNiveau(r1.modele, { nom: "R+2", altitude: 5.9, hauteur: 3 }));
    const b = ok(modifierSolFini(ok(modifierSolFini(r2.modele, r1.id, 0.03)).modele, r2.id, 0.03)).modele;
    const dl = ok(poserDalle(b, [v3(-2, -3, 0), v3(8, -3, 0), v3(8, 3, 0), v3(-2, 3, 0)], [],
      { epaisseur: 0.2, usage: "plancher", decalage: 0 }, b.annotations!.niveaux![r2.id]!));
    const e = ok(poserEscalier(dl.modele, v3(0, 0, 0), v3(4.2, 0, 0), { depart: r1.id, arrivee: r2.id, largeur: 1, contremarches: 16, paillasse: 0.18 }));
    const occurrence = e.modele.annotations!.escaliers![e.id]!.occurrence;
    const prop = proposerTremieEscalierBim(e.modele, occurrence);
    if (prop.etat !== "a-confirmer") throw Error(JSON.stringify(prop));
    // Chemin de la carte sans cote : aperçu puis application transactionnels, trémie liée, puis « déjà percée ».
    const { apercu } = ok(previsualiserTremiesEscalier(e.modele, { occurrence, cibles: [{ dalle: dl.id, action: "percer", trace: "declare", contour: prop.contour }] }));
    const perce = ok(appliquerTremiesEscalier(e.modele, apercu, true)).modele;
    expect(perce.annotations!.dalles![dl.id]!.escaliersTremies).toEqual([occurrence]);
    expect(proposerTremieEscalierBim(perce, occurrence)).toEqual({ etat: "deja-percee", dalle: dl.id });
    const d = e.modele.annotations!.dalles![dl.id]!;
    const c = contexte(e.modele, d.occurrence);
    const [x, y] = d.contour;
    const sommet = (q: typeof x) => Object.values(c.sommets).find(s =>
      s.position.x === q!.x && s.position.y === q!.y && s.position.z === q!.z)!.id;
    const cote = { genre: "lineaire", id: "k1", a: x!, b: y!, position: v3(3, -4, 5.9),
      chemin: [d.occurrence], sommets: [sommet(x), sommet(y)] } as const;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(modifierAnnotations(e.modele, an => { an.cotes.k1 = cote; }).modele)))!;
    expect(pointsCote(relu, cote).association).toBe("associee");
    expect(proposerTremieEscalierBim(relu, occurrence)).toMatchObject({ etat: "indisponible", raison: "tremie-refusee",
      motif: expect.stringContaining("cote associée") });
  });

  it("protège la cote associée à la trémie voisine au lieu de perdre son chemin", () => {
    const { m, occurrence, a, b } = fixture();
    const d = dalle(m,a);
    const c = contexte(m,d.occurrence);
    const [x,y] = d.tremies[0]!;
    const sommet = (q: typeof x) => Object.values(c.sommets).find(s =>
      s.position.x === q!.x && s.position.y === q!.y && s.position.z === q!.z)!.id;
    const cote = { genre: "lineaire", id: "k1", a: x!, b: y!, position: v3(6,1,1.6),
      chemin: [d.occurrence], sommets: [sommet(x),sommet(y)] } as const;
    const modele = modifierAnnotations(m,an => { an.cotes.k1 = cote; }).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(modele)))!;
    expect(pointsCote(relu,cote).association).toBe("associee");
    const avant = empreintePlanche(relu);
    expect(previsualiserTremiesEscalier(relu,{ occurrence, cibles: [percer(b),percer(a)] }))
      .toMatchObject({ ok: false, motif: expect.stringContaining("cote associée") });
    expect(empreintePlanche(relu)).toBe(avant);
    const { apercu } = ok(previsualiserTremiesEscalier(relu,{ occurrence, cibles: [percer(b)] }));
    expect(pointsCote(ok(appliquerTremiesEscalier(relu,apercu,true)).modele,cote).association).toBe("associee");
  });

  it("protège le repère de l’ouverture voisine après relecture et au rejeu", () => {
    const { m, occurrence, a, b } = fixture();
    const d = dalle(m,a);
    const ancre = d.tremies[0]![0]!;
    const entite = Object.values(contexte(m,d.occurrence).sommets).find(s =>
      s.position.x === ancre.x && s.position.y === ancre.y && s.position.z === ancre.z)!.id;
    const chemin = [d.occurrence];
    const demande = { occurrence, cibles: [percer(b),percer(a)] };
    const avant = ok(previsualiserTremiesEscalier(m,demande)).apercu;
    const modele = modifierAnnotations(m,an => {
      an.textes.t1 = { id: "t1", genre: "repere", chemin, entite, ancre, position: v3(6,1,1.6), texte: "Ouverture" };
    }).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(modele)))!;
    const empreinte = empreintePlanche(relu);
    expect(previsualiserTremiesEscalier(relu,demande)).toMatchObject({ ok: false, motif: expect.stringContaining("texte à repère") });
    expect(appliquerTremiesEscalier(relu,avant,true).ok).toBe(false);
    expect(empreintePlanche(relu)).toBe(empreinte);
    const { apercu } = ok(previsualiserTremiesEscalier(relu,{ occurrence, cibles: [percer(b)] }));
    const autre = ok(appliquerTremiesEscalier(relu,apercu,true)).modele;
    expect(positionSommet(lireModelePlanche(JSON.parse(JSON.stringify(autre)))!,chemin,entite)).toEqual(ancre);
  });
});
