import { describe, expect, it } from "vitest";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { poserEscalier } from "./escaliers.js";
import { projeterEscalierF10 } from "./escaliers-f10.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { contexte, masquerEntites, boiteOccurrence, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { lireEscalierNatifParOccurrence, modifierObjetEscalierV2, poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}
const base = { hauteurM: 3.2, contremarches: 16, gironM: .30, largeurM: 1, epaisseurM: .10, materiau: "bois", contexte: "interieur" } as const;
const l = { ...base, type: "l", sens: "gauche" } as const;
const cas: ParametresTypologieEscalierV2[] = [
  l, { ...l, type: "u" }, { ...l, type: "palier" }, { ...l, type: "balance" },
  { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" },
  { ...base, type: "courbe", trajetM: [[0,0],[3,0],[3,2]], fouleeM: .5, sens: "gauche" },
  { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 },
  { ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24, gironM: .32, rayonInterieurM: .35, sens: "droite", degagementEntreToursM: 2 },
];
function jeu(h: number) {
  const a = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 1, hauteur: h }));
  const b = ok(ajouterNiveau(a.modele,{ nom: "Haut", altitude: 1+h, hauteur: 3 }));
  const sol = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  const m = modifierAnnotations(sol, an => {
    const coupe = { id: "section", origine: v3(0,0,1.15), normale: v3(0,0,1), u: v3(1,0,0), w: v3(0,1,0),
      actif: false, inverse: false, demiU: 20, demiW: 20, nom: "A" };
    an.plansDeCoupe.section = coupe;
    an.plansDeCoupe.vide = { ...coupe, id: "vide", actif: true, origine: v3(0,0,-10) };
    an.plansDeCoupe.long = { ...coupe, id: "long", normale: v3(0,-1,0), w: v3(0,0,1) };
  }).modele;
  return { m, pose: { depart: a.id, arrivee: b.id, xM: 10, yM: -4, angleRad: Math.PI/2 } };
}

describe("F10 · Projections des occurrences natives", () => {
  it.each(cas)("isole les pièces solides de $type et garde le repère monde", p => {
    const { m, pose } = jeu(p.hauteurM);
    const version = p.type === "divergent" || (p.type === "courbe" && !p.trajetM) ? 1 : 2;
    const r = ok(poserObjetEscalierV2(m,p,pose,version));
    const avant = empreintePlanche(r.modele);
    const vue = ok(projeterEscalierF10(r.modele,r.occurrence,"section"));
    expect(vue.escalier).toBe(r.id);
    expect(vue.solides.length).toBeGreaterThanOrEqual(p.contremarches-1);
    expect(vue.coupe.poches.length).toBeGreaterThan(0);
    const boite = boiteOccurrence(r.modele,r.occurrence)!;
    expect(vue.plan.cadre!.min.x).toBeCloseTo(boite.min.x);
    expect(vue.plan.cadre!.max.y).toBeCloseTo(boite.max.y);
    expect(empreintePlanche(r.modele)).toBe(avant);
  });

  it("coupe la volée droite à l'exclusion de son voisin et refuse une coupe absente ou vide", () => {
    const { m, pose } = jeu(3.2);
    const p = { depart: pose.depart, arrivee: pose.arrivee, contremarches: 16, largeur: 1, paillasse: .18 };
    const a = ok(poserEscalier(m,v3(0,0,0),v3(4.2,0,0),p));
    const b = ok(poserEscalier(a.modele,v3(30,0,0),v3(34.2,0,0),p));
    const id = a.modele.annotations!.escaliers![a.id]!.occurrence;
    const vue = ok(projeterEscalierF10(b.modele,id,"long"));
    expect(vue.solides).toEqual([id]);
    expect(vue.plan.cadre!.max.x).toBeCloseTo(4.2);
    expect(vue.coupe.poches).toHaveLength(1);
    for (const plan of ["vide","absent"]) expect(projeterEscalierF10(b.modele,id,plan).ok).toBe(false);
  });

  it("conserve un appui déclaré dans la coupe sans matérialiser les axes", () => {
    const { m, pose } = jeu(3.2);
    const r = ok(poserObjetEscalierV2(m,{ ...l, contremarchesAvantPalier: 8 },pose,2,undefined,{
      repere: "local-escalier-m",
      source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
        volees: [{ id: "X", revision: "r1", contremarches: 8 }, { id: "Y", revision: "r1", contremarches: 8 }] },
      volees: [{ id: "bas", source: "X", rangs: [1,2,3,4,5,6,7,8] }, { id: "haut", source: "Y", rangs: [9,10,11,12,13,14,15] }],
      supports: [{ id: "appui", role: "appui", cible: { palier: 8 },
        profilM: [v3(2.2,0,0),v3(2.4,0,0),v3(2.4,.2,0),v3(2.2,.2,0)], extrusionM: v3(0,0,1.5) }],
    }));
    const vue = ok(projeterEscalierF10(r.modele,r.occurrence,"section"));
    const lien = r.modele.annotations!.escaliersV2![r.id]!.liaison!;
    expect(new Set(vue.solides)).toEqual(new Set([...lien.pieces,...lien.surfaces].map(p => p.occurrence)));
    expect(vue.coupe.poches.flatMap(p => p.boucles)).toHaveLength(2);
    const casse = JSON.parse(JSON.stringify(r.modele));
    casse.annotations.escaliersV2[r.id].liaison.pieces[0].occurrence = "absente";
    expect(projeterEscalierF10(casse,r.occurrence,"section").ok).toBe(false);
  });

  it("relit les pièces après réédition à identité constante", () => {
    const { m, pose } = jeu(3.2);
    const r = ok(poserObjetEscalierV2(m,l,pose,2));
    const a = ok(projeterEscalierF10(r.modele,r.occurrence,"section"));
    const edite = ok(modifierObjetEscalierV2(r.modele,r.id,{ ...l, largeurM: 1.2 },a.signature));
    const b = ok(projeterEscalierF10(edite.modele,r.occurrence,"section"));
    expect(b.escalier).toBe(a.escalier);
    expect(b.signature).not.toBe(a.signature);
    expect(b.plan.cadre).not.toEqual(a.plan.cadre);
    expect(b.solides.every(id => !a.solides.includes(id))).toBe(true);
  });

  it("rend un motif pour les données de coupe et de balise invalides après relecture", () => {
    const { m, pose } = jeu(3.2);
    const r = ok(poserObjetEscalierV2(m,l,pose,2));
    for (const cle of ["plansDeCoupe","origine","normale","u","w","inverse","profondeur","balises"]) {
      const json = JSON.parse(JSON.stringify(r.modele));
      const an = json.annotations;
      if (cle === "plansDeCoupe") delete an.plansDeCoupe;
      else if (cle === "balises") {
        json.racine.occurrences[r.occurrence].balise = "b1";
        delete an.balises;
      } else if (cle === "profondeur") an.plansDeCoupe.section.profondeur = -.5;
      else delete an.plansDeCoupe.section[cle];
      const relu = lireModelePlanche(json)!;
      expect(!!relu).toBe(true);
      expect(projeterEscalierF10(relu,r.occurrence,"section")).toMatchObject({
        ok: false, erreur: "non-evaluee", motif: expect.any(String),
      });
    }
  });

  it("ignore un axe indicatif masqué de la courbe V1, sans modifier les dessins", () => {
    const { m, pose } = jeu(3.2);
    const r = ok(poserObjetEscalierV2(m,{ ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche",
      gardeCorps: { cote: "deux", hauteurM: 1 } },pose,1));
    const vue = ok(projeterEscalierF10(r.modele,r.occurrence,"section"));
    const axe = Object.values(contexte(r.modele,r.occurrence).occurrences).find(o => !vue.solides.includes(o.id))!;
    const masque = masquerEntites(r.modele,[axe.id],{ dans: r.occurrence }).modele;
    expect(contexte(masque,r.occurrence).occurrences[axe.id]!.masquee).toBe(true);
    expect(projeterEscalierF10(masque,r.occurrence,"section")).toEqual(vue);
  });

  it("ignore uniquement la visibilité des axes libres en hélicoïdal V2", () => {
    const { m, pose } = jeu(4.8);
    const r = ok(poserObjetEscalierV2(m,{ ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24,
      gironM: .32, rayonInterieurM: .35, sens: "droite", degagementEntreToursM: 2,
      gardeCorps: { cote: "deux", hauteurM: 1 } },pose,2));
    const vue = ok(projeterEscalierF10(r.modele,r.occurrence,"section"));
    const axe = Object.values(contexte(r.modele,r.occurrence).occurrences).find(o => !vue.solides.includes(o.id))!;
    const masque = masquerEntites(r.modele,[axe.id],{ dans: r.occurrence }).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(masque)))!;
    expect(lireEscalierNatifParOccurrence(relu,r.occurrence)?.geometrie).toBe("intacte");
    expect(projeterEscalierF10(relu,r.occurrence,"section")).toEqual(vue);
    const ids = Object.keys(contexte(r.modele,axe.id).aretes);
    expect(ids.length).toBe(115);
    const interne = masquerEntites(r.modele,ids,{ dans: axe.id }).modele;
    const recharge = lireModelePlanche(JSON.parse(JSON.stringify(interne)))!;
    expect(ids.every(id => contexte(recharge,axe.id).aretes[id]?.masquee)).toBe(true);
    expect(lireEscalierNatifParOccurrence(recharge,r.occurrence)?.geometrie).toBe("intacte");
    expect(projeterEscalierF10(recharge,r.occurrence,"section")).toEqual(vue);
    const piece = vue.solides[0]!;
    const physique = masquerEntites(recharge,Object.keys(contexte(recharge,piece).aretes),{ dans: piece }).modele;
    expect(lireEscalierNatifParOccurrence(physique,r.occurrence)?.geometrie).toBe("modifiee");
    const cache = masquerEntites(relu,[vue.solides[0]!],{ dans: r.occurrence }).modele;
    expect(projeterEscalierF10(cache,r.occurrence,"section").ok).toBe(false);
    const json = JSON.parse(JSON.stringify(relu));
    const c = json.definitions[axe.definition].contenu;
    delete c.aretes[Object.keys(c.aretes)[0]!];
    expect(lireEscalierNatifParOccurrence(json,r.occurrence)?.geometrie).toBe("modifiee");
  });

  it.each(["profondeur","plan","escalier"])("refuse la valeur relue invalide de %s", cle => {
    const { m, pose } = jeu(3.2);
    const r = ok(poserObjetEscalierV2(m,l,pose,2));
    const json = JSON.parse(JSON.stringify(r.modele));
    const plan = json.annotations.plansDeCoupe.section;
    if (cle === "profondeur") plan.profondeur = 0;
    else {
      (cle === "plan" ? plan : json.racine.occurrences[r.occurrence]).balise = "b1";
      json.annotations.balises = { b1: { id: "b1", nom: "B", visible: "false" } };
    }
    const relu = lireModelePlanche(json)!;
    expect(projeterEscalierF10(relu,r.occurrence,"section")).toMatchObject({
      ok: false, erreur: "non-evaluee", motif: expect.any(String),
    });
  });
});
