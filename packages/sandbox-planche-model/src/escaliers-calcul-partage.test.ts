import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { evaluer, marchesHistoriques, marchesRadiales, repartirTrajetEscalier } from "./escaliers-calcul-partage.js";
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

// F07.4 P5 : empreintes de concevoirEscalierV2 relevées avant le déplacement des marches radiales
// dans la librairie commune ; le résultat doit rester identique au bit près.
const r = { ...base, largeurM: .9 } as const;
const RADIAUX: readonly [string, ParametresTypologieEscalierV2, string][] = [
  ["hélicoïdal gauche", { ...r, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", degagementEntreToursM: 2.1 }, "2a409c4c9b12fff4"],
  ["hélicoïdal droite, foulée déclarée", { ...r, type: "helicoidal", rayonInterieurM: .35, sens: "droite", fouleeM: .5, degagementEntreToursM: 2.1 }, "5932ed94f5d397c4"],
  ["hélicoïdal sur plus d’un tour", { ...r, hauteurM: 5.6, contremarches: 30, gironM: .25, largeurM: .8, type: "helicoidal", rayonInterieurM: .3, sens: "gauche", degagementEntreToursM: 2.1 }, "5c97b95c0bbbcb6d"],
  ["hélicoïdal avec garde-corps", { ...r, type: "helicoidal", rayonInterieurM: .4, sens: "droite", degagementEntreToursM: 2.1, gardeCorps: { cote: "deux", hauteurM: 1 } }, "0e54cbadf55cff64"],
  ["courbe par rayon gauche", { ...r, contremarches: 10, gironM: .28, largeurM: 1, type: "courbe", rayonInterieurM: 1.2, sens: "gauche" }, "f85abd72ac68dcc3"],
  ["courbe par rayon droite, garde-corps intérieur", { ...r, contremarches: 10, gironM: .28, largeurM: 1, type: "courbe", rayonInterieurM: 1.2, sens: "droite", fouleeM: .4, gardeCorps: { cote: "droite", hauteurM: .9 } }, "8d57bee456a2eaca"],
];
const REFUS: readonly [string, ParametresTypologieEscalierV2, string][] = [
  ["courbe au-delà d’un demi-tour", { ...r, type: "courbe", rayonInterieurM: .4, sens: "gauche" }, "rotation"],
  ["dégagement entre tours insuffisant", { ...r, hauteurM: 5.6, contremarches: 30, gironM: .25, largeurM: .8, type: "helicoidal", rayonInterieurM: .3, sens: "gauche", degagementEntreToursM: 3.5 }, "degagement"],
  ["foulée hors largeur", { ...r, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", fouleeM: 1, degagementEntreToursM: 2.1 }, "rayon"],
  ["rayon nul", { ...r, type: "helicoidal", rayonInterieurM: 0, sens: "gauche", degagementEntreToursM: 2.1 }, "rayon"],
  ["hélicoïdal sous un demi-tour", { ...r, contremarches: 6, type: "helicoidal", rayonInterieurM: .4, sens: "gauche", degagementEntreToursM: 2.1 }, "rotation"],
];
const empreinte = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

describe("F07.4 P5 : marches radiales communes à Planche et au paquet", () => {
  it.each(RADIAUX)("%s : conception inchangée au bit près", (_nom, p, attendue) => {
    expect(empreinte(concevoirEscalierV2(p))).toBe(attendue);
  });
  it.each(REFUS)("refus %s : même motif", (_nom, p, erreur) => {
    expect(concevoirEscalierV2(p)).toEqual({ ok: false, erreur });
  });
  it.each(RADIAUX)("%s : les surfaces de Planche sont les marches de la librairie commune", (_nom, p) => {
    if ((p.type !== "courbe" && p.type !== "helicoidal") || !("rayonInterieurM" in p)) throw Error("cas radial attendu");
    const a = concevoirEscalierV2(p), m = marchesRadiales({
      type: p.type, n: p.contremarches, H: p.hauteurM, g: p.gironM, w: p.largeurM, epaisseur: p.epaisseurM,
      rayonInterieur: p.rayonInterieurM, sens: p.sens, ...(p.fouleeM === undefined ? {} : { foulee: p.fouleeM }),
      ...(p.type === "helicoidal" ? { degagementEntreTours: p.degagementEntreToursM } : {}),
    });
    if (!a.ok || !m.ok) throw Error("conception attendue");
    expect(a.conception.surfaces.map(s => ({ contour: s.contourM, dessus: s.dessusM }))).toEqual(m.marches);
    expect(a.conception.ligneFouleeM).toEqual(m.ligneFoulee);
    expect(a.conception.arriveesM).toEqual([{ x: m.arrivee[0], y: m.arrivee[1], z: p.hauteurM }]);
    expect(a.conception.gironFouleeM).toBe(m.gironFoulee);
    expect(m.angles).toHaveLength((p.contremarches - 1) * m.subdivisions + 1);
    expect(m.rives.interieure).toHaveLength(m.angles.length);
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
