import { describe, expect, it } from "vitest";
import { evaluer, marchesHistoriques, repartirTrajetEscalier } from "./escaliers-calcul-partage.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";

const base = { hauteurM: 3, contremarches: 16, gironM: .27, largeurM: 1, epaisseurM: .12, materiau: "beton", contexte: "interieur" } as const;
describe("F07.4 : calcul pur partagé", () => {
  it.each(["palier", "l", "u", "balance"] as const)("conserve les contours historiques utiles et les hauteurs %s", type => {
    const h = marchesHistoriques({ type, n: 16, H: 3, g: .27, w: 1, rangPalier:7, sens:"droite", profondeurPalier:1.2, videCentral:.24 });
    const a = concevoirEscalierV2({ ...base, type, contremarchesAvantPalier:7, sens:"droite", profondeurPalierM:1.2, videCentralM:.24 });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const s = a.conception.surfaces;
    expect(s).toHaveLength(15);
    expect(s.map(x=>x.contourM)).toEqual(h.map(x=>x.contour.map(([a,b])=>[a,b+.5])));
    expect(s[14]?.dessusM).toBe(15*3/16);
    expect(s.filter(x=>x.role==="palier")).toHaveLength(type==="balance"?0:1);
    expect(a.conception.arriveesM[0]?.z).toBe(3);
  });

  it("répartit les nez sur la longueur de la foulée d’un tracé non circulaire, indépendamment des stations redondantes", () => {
    const p = { largeurM:1, fouleeM:.5, contremarches:6, coteInterieur:"gauche" } as const;
    const q = repartirTrajetEscalier({ ...p, pointsM:[[0,0],[3,0],[3,2]] });
    const bis = repartirTrajetEscalier({ ...p, pointsM:[[0,0],[1.5,0],[3,0],[3,2]] });
    expect(q).not.toBeNull();
    expect(q?.contours).toHaveLength(5);
    expect(q?.gironM).toBeCloseTo(6/5);
    expect(q?.gironM).toEqual(bis?.gironM);
    expect(q?.arriveeM).toEqual([3.5,2]);
    const trace: ParametresTypologieEscalierV2 = { ...base, type:"courbe", sens:"gauche", fouleeM:.5, trajetM:[[0,0],[3,0],[3,2]] };
    const a=concevoirEscalierV2(trace);
    expect(a.ok && a.conception.gironFouleeM).toBeCloseTo(6/15);
  });

  it("refuse le tracé croisé, fermé ou replié et les règles sans provenance évaluable",()=>{
    const p = { largeurM:1, fouleeM:.5, contremarches:6, coteInterieur:"gauche" } as const;
    expect(repartirTrajetEscalier({...p,pointsM:[[0,0],[2,2],[0,2],[2,0]]})).toBeNull();
    expect(repartirTrajetEscalier({...p,pointsM:[[0,0],[2,0],[2,2],[0,0]]})).toBeNull();
    expect(repartirTrajetEscalier({...p,pointsM:[[0,0],[2,0],[.1,.01]]})).toBeNull();
    expect(evaluer({h:.19,g:.28},null)).toEqual({etat:null,relu:true,criteres:[]});
    expect(evaluer({g:.28},{marge:0,regles:{giron:{min:.30,max:null,source:"Témoin synthétique",relu:false}}})).toMatchObject({etat:"hors",relu:false});
  });
});

describe("contrat natif versionné",()=>{
  it("pose et réédite un L, conserve identité et pose et refuse une empreinte obsolète", async()=>{
    const { ajouterNiveau, modifierSolFini } = await import("./niveaux.js");
    const { modeleVide, peindreOccurrences, modifierAnnotations } = await import("./geometrie-libre.js");
    const { poserObjetEscalierV2, modifierObjetEscalierV2, ouvrirObjetEscalierV2 } = await import("./objet-escalier-v2.js");
    const { lireModelePlanche } = await import("./delta.js");
    const p={ ...base, type:"l", sens:"gauche" } as const;
    const ok=<T extends {ok:boolean}>(x:T)=>{ if(!x.ok) throw Error(JSON.stringify(x));return x as Extract<T,{ok:true}>; };
    const a=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
    const b=ok(ajouterNiveau(a.modele,{nom:"R+1",altitude:3,hauteur:3}));
    const m=ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
    const pose={depart:a.id,arrivee:b.id,xM:2,yM:4,angleRad:.18};
    expect(poserObjetEscalierV2(m,p,pose).ok).toBe(false);
    const premier=ok(poserObjetEscalierV2(m,p,pose,2));
    const relu=lireModelePlanche(JSON.parse(JSON.stringify(premier.modele)))!;
    const occ=relu.racine.occurrences[premier.occurrence]!;
    const obj=relu.annotations?.escaliersV2?.[premier.id]!;
    expect(obj.version).toBe(2);
    expect(modifierObjetEscalierV2(relu,obj.id,{...p,largeurM:1.08},"obsolète").ok).toBe(false);
    const couleur=modifierAnnotations(relu,(an)=>{an.materiaux["m-essai"]={id:"m-essai",nom:"Témoin",couleur:"#4835c0"};}).modele;
    const peint=peindreOccurrences(couleur,[premier.occurrence],"m-essai").modele;
    const r=ok(modifierObjetEscalierV2(peint,obj.id,{...p,largeurM:1.08},obj.signature));
    expect([r.id,r.occurrence]).toEqual([premier.id,premier.occurrence]);
    expect(r.modele.racine.occurrences[r.occurrence]).toEqual({...occ,materiau:"m-essai"});
    expect(r.modele.annotations?.escaliersV2?.[r.id]?.parametres.largeurM).toBe(1.08);
    const reapres=lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    expect(ouvrirObjetEscalierV2(reapres,r.occurrence)?.geometrie).toBe("intacte");
    expect(relu.annotations?.escaliersV2?.[r.id]?.parametres.largeurM).toBe(1);
  });
});
