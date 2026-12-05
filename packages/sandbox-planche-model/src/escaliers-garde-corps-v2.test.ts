import { describe, expect, it } from "vitest";
import { poserDalle } from "./dalles.js";
import { previsualiserGardeEscalierV2, type RiveGardeEscalierV2 } from "./escaliers-garde-corps-v2.js";
import type { ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { contexte, creerGroupeDepuisFaces, deplacer, effacerEntites, modeleVide } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { v3 } from "./vecteur.js";

function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok:true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok:true }>;
}

const base = { hauteurM:3.2, contremarches:16, gironM:.30, largeurM:1, epaisseurM:.10, materiau:"bois", contexte:"interieur" } as const;
const courbe = { ...base, type:"courbe", rayonInterieurM:1.5, sens:"gauche" } as const;
const helicoidal = { ...base, type:"helicoidal", hauteurM:4.8, contremarches:24, gironM:.32, rayonInterieurM:.35, sens:"droite", degagementEntreToursM:2 } as const;
const divergent = { ...base, type:"divergent", contremarchesAvantPalier:8, profondeurPalierM:1.25 } as const;
const garde = { hauteurM:1, retraitM:.10, sectionM:.04 } as const;

function fixture(p: ParametresTypologieEscalierV2, rive: RiveGardeEscalierV2, angleRad = Math.PI/2) {
  const d = ok(ajouterNiveau(modeleVide(), { nom:"Rez", altitude:1.2, hauteur:p.hauteurM }));
  const a = ok(ajouterNiveau(d.modele, { nom:"Haut", altitude:1.2+p.hauteurM, hauteur:3 }));
  const fins = ok(modifierSolFini(ok(modifierSolFini(a.modele,d.id,.08)).modele,a.id,.08)).modele;
  const dalle = ok(poserDalle(fins, [v3(-10,-10,0),v3(20,-10,0),v3(20,20,0),v3(-10,20,0)], [],
    { epaisseur:.20, usage:"plancher", decalage:0 }, fins.annotations!.niveaux![a.id]!));
  const p1 = ok(poserObjetEscalierV2(dalle.modele,p, { xM:10,yM:-4,angleRad,depart:d.id,arrivee:a.id }));
  return { m:p1.modele, source:{ escalier:p1.id, occurrence:p1.occurrence, rive }, dalle:dalle.id };
}

describe("Étude V2 - appui sur de vraies marches et géométrie du garde réutilisée de F07", () => {
  it.each([courbe,helicoidal,divergent])("bâtit avec F07 un parcours en pente de $type et un appui vérifié par poteau", p => {
    const { m, source } = fixture(p,{ volee:"principale", cote:"gauche" });
    const avant = JSON.stringify(m);
    const r = ok(previsualiserGardeEscalierV2(m,source,garde));
    expect(r.source).toEqual(source);
    expect(r.statut).toBe("etude-sans-remplissage-ni-validation");
    expect(r.chemin.profil).toBe("pente");
    expect(r.chemin.longueur).toBeGreaterThan(r.chemin.longueurPlan);
    expect(r.appuis).toHaveLength(p.type === "divergent" ? p.contremarchesAvantPalier-1 : p.contremarches-1);
    expect(r.appuis.map(a => a.piedMondeM)).toEqual(r.chemin.points);
    for (const a of r.appuis) {
      expect(contexte(m,a.occurrence).faces[a.face]).toBeDefined();
      expect(a.piedMondeM.z).toBeCloseTo(1.28+a.rang*p.hauteurM/p.contremarches);
    }
    const native = creerGroupeDepuisFaces(m,r.faces,{ nom:"Main courante d’étude, sans validation" });
    expect(r.faces).toHaveLength(r.appuis.length*6 + (r.appuis.length-1)*4 + 2);
    expect(Object.keys(contexte(native.modele,native.occurrence).faces)).toHaveLength(r.faces.length);
    expect(JSON.stringify(m)).toBe(avant);
    expect(native.modele.annotations?.dalles).toEqual(m.annotations?.dalles);
    expect(native.modele.annotations?.gardeCorps).toBeUndefined();
    const z = r.faces.flat(2).map(q => q.z);
    expect(Math.max(...z)).toBeCloseTo(r.appuis.at(-1)!.piedMondeM.z+garde.hauteurM);
  });

  it("le divergent a deux parcours latéraux indépendants et un arrière de palier horizontal", () => {
    const { m, source } = fixture(divergent,{ volee:"gauche", cote:"gauche" },0);
    const g = ok(previsualiserGardeEscalierV2(m,source,garde));
    const d = ok(previsualiserGardeEscalierV2(m,{ ...source,rive:{ volee:"droite",cote:"droite" } },garde));
    const p = ok(previsualiserGardeEscalierV2(m,{ ...source,rive:{ volee:"palier-arriere" } },garde));
    expect(g.appuis.map(a => a.rang)).toEqual([9,10,11,12,13,14,15]);
    expect(d.appuis.map(a => a.rang)).toEqual(g.appuis.map(a => a.rang));
    expect(g.chemin.points.every(q => q.y > -4 + divergent.largeurM/2)).toBe(true);
    expect(d.chemin.points.every(q => q.y < -4 - divergent.largeurM/2)).toBe(true);
    expect(p.chemin.profil).toBe("horizontal");
    expect(p.appuis).toHaveLength(2);
    expect(p.appuis[0]!.face).toBe(p.appuis[1]!.face);
    const xArriere = 10 + (divergent.contremarchesAvantPalier-1)*divergent.gironM + divergent.profondeurPalierM;
    expect(p.chemin.points.every(q => Math.abs(q.x-(xArriere-garde.retraitM)) < 1e-6)).toBe(true);
    expect(p.chemin.points.every(q => Math.abs(q.y+4) < divergent.largeurM/2)).toBe(true);
  });

  it("ne s'appuie pas sur une volée inexistante, un faux objet, ou un modèle modifié", () => {
    const { m, source } = fixture(courbe,{ volee:"principale", cote:"gauche" });
    expect(previsualiserGardeEscalierV2(m,{ ...source,rive:{ volee:"palier-arriere" } },garde)).toEqual({ ok:false,erreur:"rive" });
    expect(previsualiserGardeEscalierV2(m,{ ...source,escalier:"autre" },garde)).toEqual({ ok:false,erreur:"absent" });
    const deplace = deplacer(m,[source.occurrence],v3(1,0,0)).modele;
    expect(previsualiserGardeEscalierV2(deplace,source,garde)).toEqual({ ok:false,erreur:"modifie" });
  });

  it("ne confond pas une empreinte paramétrique avec l'appui réel si la face est retirée", () => {
    const { m, source } = fixture(courbe,{ volee:"principale", cote:"droite" });
    const r = ok(previsualiserGardeEscalierV2(m,source,garde));
    const a = r.appuis[0]!;
    const priveDeFace = effacerEntites(m,[a.face],{ dans:a.occurrence }).modele;
    expect(contexte(priveDeFace,a.occurrence).faces[a.face]).toBeUndefined();
    expect(previsualiserGardeEscalierV2(priveDeFace,source,garde)).toEqual({ ok:false,erreur:"appui" });
  });

  it("refuse les dimensions dégénérées, une section trop grande pour la marche et l'interférence sous un autre tour", () => {
    const f = fixture(courbe,{ volee:"principale", cote:"gauche" });
    expect(previsualiserGardeEscalierV2(f.m,f.source,{ ...garde,sectionM:NaN })).toEqual({ ok:false,erreur:"dimensions" });
    expect(previsualiserGardeEscalierV2(f.m,f.source,{ ...garde,retraitM:.01 })).toEqual({ ok:false,erreur:"dimensions" });
    expect(previsualiserGardeEscalierV2(f.m,f.source,{ hauteurM:1,retraitM:.30,sectionM:.30 })).toEqual({ ok:false,erreur:"appui" });
    const h = fixture(helicoidal,{ volee:"principale", cote:"droite" });
    expect(previsualiserGardeEscalierV2(h.m,h.source,{ ...garde,hauteurM:4 })).toEqual({ ok:false,erreur:"degagement" });
  });
});
