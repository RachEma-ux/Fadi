import {describe,expect,it} from "vitest";
import {arrondirPasObjet, epaisseurPasObjet, lireTransformationObjet, poserPositionObjet, reinitialiserTransformationObjet} from "./transformations-objet.js";
import {lireModelePlanche, matriceChemin} from "./index.js";
import {dist, TOL, v3} from "./vecteur.js";
const ident=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const parent=[0,-2,0,5,3,0,0,-1,0,0,4,2,0,0,0,1];
const c=()=>({sommets:{},aretes:{},faces:{},courbes:{},occurrences:{} as Record<string,unknown>});
function fixture(partage=false) {
  const racine=c(),contenu=c();
  racine.occurrences.o1={id:"o1",nom:"Parent",definition:"d1",transformation:parent};
  if(partage)racine.occurrences.o2={id:"o2",nom:"Frère",definition:"d1",transformation:ident};
  contenu.occurrences.o3={id:"o3",nom:"Enfant",definition:"d2",transformation:[1,.5,0,1,0,2,0,2,0,0,3,3,0,0,0,1]};
  racine.occurrences.o4={id:"o4",nom:"Verrouillé",definition:"d2",transformation:ident,verrouille:true};
  racine.occurrences.o5={id:"o5",nom:"Miroir",definition:"d2",transformation:[-1,0,0,1,0,2,0,2,0,0,3,3,0,0,0,1]};
  racine.occurrences.o6={id:"o6",nom:"Panneau",definition:"d3",transformation:ident};
  const m=lireModelePlanche({racine,definitions:{
    d1:{id:"d1",nom:"Parent",genre:"composant",contenu},
    d2:{id:"d2",nom:"Enfant",genre:"groupe",contenu:c()},
    d3:{id:"d3",nom:"Panneau",genre:"groupe",contenu:c(),panneau:{longueur:1,largeur:.6,epaisseur:.018,fil:"longueur",filVerrouille:true,chants:{}}},
  },prochainId:20});
  if(!m)throw Error("fixture");return m;
}
describe("F05.4 · repères et transformations",()=>{
  it("convertit la cible monde dans le parent tourné et anisotrope sans modifier la partie linéaire",()=>{
    const m=fixture(); const ancien=matriceChemin(m,["o1","o3"])!;
    expect(lireTransformationObjet(m,"o3",["o1"],"modele")?.position).toEqual(v3(1,2,14));
    const r=poserPositionObjet(m,"o3",["o1"],"modele",v3(-1,8,18));if(!r.ok)throw Error(r.motif);
    const suivante=matriceChemin(r.modele,["o1","o3"])!;
    expect(lireTransformationObjet(r.modele,"o3",["o1"],"parent")?.position).toEqual(v3(3,3,4));
    for(const k of [0,1,2,4,5,6,8,9,10])expect(suivante[k]).toBeCloseTo(ancien[k]!);
    expect(matriceChemin(m,["o1","o3"])).toEqual(ancien);
  });
  it("accepte les XYZ directement dans le repère parent",()=>{
    const r=poserPositionObjet(fixture(),"o3",["o1"],"parent",v3(3,3,4));if(!r.ok)throw Error(r.motif);
    expect(lireTransformationObjet(r.modele,"o3",["o1"],"modele")?.position).toEqual(v3(-1,8,18));
  });
  it("corrige l’arrondi de la pose dans un parent cisaillé aux grandes coordonnées", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o1!, {
      transformation: [1,1,0,2600000,0,1e-6,0,1200000,0,0,1,512,0,0,0,1],
    });
    const avant = structuredClone(m);
    const cible = v3(2600000.02, 1200000.007, 512);
    const r = poserPositionObjet(m, "o3", ["o1"], "modele", cible);
    if (!r.ok) throw Error(r.motif);
    const rouvert = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    const obtenue = lireTransformationObjet(rouvert, "o3", ["o1"], "modele")!.position;
    expect(dist(obtenue, cible)).toBeLessThan(TOL);
    expect(m).toEqual(avant);
  });
  it("pose un déplacement mesurable sous un parent à l’échelle 1 000", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o1!, {
      transformation: [1000,0,0,2600000,0,1000,0,1200000,0,0,1000,512,0,0,0,1],
    });
    const avant = lireTransformationObjet(m, "o3", ["o1"], "modele")!.position;
    const cible = v3(avant.x + 5e-6, avant.y, avant.z);
    const r = poserPositionObjet(m, "o3", ["o1"], "modele", cible);
    if (!r.ok) throw Error(r.motif);
    const obtenue = lireTransformationObjet(r.modele, "o3", ["o1"], "modele")!.position;
    expect(dist(obtenue, cible)).toBeLessThan(TOL);
    expect(dist(obtenue, avant)).toBeGreaterThan(TOL);
  });
  it("pose un objet à la racine dans le repère demandé", () => {
    const cible = v3(2600000.02, 1200000.007, 512);
    for (const repere of ["modele", "parent"] as const) {
      const r = poserPositionObjet(fixture(), "o5", [], repere, cible);
      if (!r.ok) throw Error(r.motif);
      expect(dist(lireTransformationObjet(r.modele, "o5", [], repere)!.position, cible)).toBeLessThan(TOL);
    }
  });
  it("refuse sans mutation quand la correction laisse la pose hors du seuil", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o1!, {
      transformation: [1,1,0,2600000,0,2e-8,0,1200000,0,0,1,512,0,0,0,1],
    });
    const avant = structuredClone(m);
    expect(poserPositionObjet(m, "o3", ["o1"], "modele", v3(2600000.02, 1201000, 512)))
      .toEqual({ ok: false, motif: "singulier" });
    expect(m).toEqual(avant);
  });
  it("refuse parent partagé, occurrence verrouillée, coordonnées invalides et chemin faux",()=>{
    const m=fixture(true);
    expect(poserPositionObjet(m,"o3",["o1"],"modele",v3(-1,8,18))).toEqual({ok:false,motif:"partage"});
    expect(poserPositionObjet(m,"o4",[],"modele",v3(3,3,4))).toEqual({ok:false,motif:"verrouille"});
    expect(poserPositionObjet(m,"o5",[],"modele",v3(Infinity,3,4))).toEqual({ok:false,motif:"singulier"});
    expect(poserPositionObjet(m,"o3",["o4"],"modele",v3(3,3,4))).toEqual({ok:false,motif:"absent"});
  });
  it("retire l'inclinaison sans retirer échelle ou origine",()=>{
    const m=fixture(); const r=reinitialiserTransformationObjet(m,"o3",["o1"],"inclinaison");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o3",["o1"],"parent")!;
    expect(s.position).toEqual(v3(1,2,3));expect(s.echelle).toEqual(v3(1,2,3));expect(s.reinitialiserInclinaison).toBe(false);
    expect(reinitialiserTransformationObjet(r.modele,"o3",["o1"],"inclinaison")).toEqual({ok:false,motif:"inchange"});
  });
  it("retire l'échelle en gardant origine, orientation et signe du miroir",()=>{
    const r=reinitialiserTransformationObjet(fixture(),"o5",[],"echelle");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o5",[],"modele")!;
    expect(s.echelle).toEqual(v3(1,1,-1));expect(s.position).toEqual(v3(1,2,3));expect(s.reinitialiserEchelle).toBe(false);
  });
  it("ne mélange pas échelle et cisaillement",()=>{
    const r=reinitialiserTransformationObjet(fixture(),"o3",["o1"],"echelle");if(!r.ok)throw Error(r.motif);
    const s=lireTransformationObjet(r.modele,"o3",["o1"],"parent")!;
    expect(s.echelle).toEqual(v3(1,1,1));expect(s.reinitialiserInclinaison).toBe(true);
  });
  it("distingue une petite échelle d'un axe nul ou dépendant", () => {
    const m = structuredClone(fixture());
    const parent = m.racine.occurrences.o1!;
    Object.assign(parent, { transformation: [1e-10,0,0,0,0,1e-10,0,0,0,0,1e-10,0,0,0,0,1] });
    expect(lireTransformationObjet(m, "o1", [], "parent")).toMatchObject({
      echelle: v3(1e-10, 1e-10, 1e-10), editable: true, reinitialiserEchelle: true,
    });
    const r = poserPositionObjet(m, "o3", ["o1"], "modele", v3(2e-10, 3e-10, 4e-10));
    if (!r.ok) throw Error(r.motif);
    const position = lireTransformationObjet(r.modele, "o3", ["o1"], "parent")?.position;
    expect(position?.x).toBeCloseTo(2);
    expect(position?.y).toBeCloseTo(3);
    expect(position?.z).toBeCloseTo(4);
    const reset = reinitialiserTransformationObjet(m, "o1", [], "echelle");
    if (!reset.ok) throw Error(reset.motif);
    expect(lireTransformationObjet(reset.modele, "o1", [], "parent")?.echelle).toEqual(v3(1, 1, 1));
    for (const axe of [[0, 0, 0], [1e-10, 0, 0]]) {
      Object.assign(parent, { transformation: [1e-10,axe[0],0,0,0,axe[1],0,0,0,axe[2],1e-10,0,0,0,0,1] });
      expect(lireTransformationObjet(m, "o3", ["o1"], "modele")).toMatchObject({ editable: false, motif: "singulier" });
    }
  });
  it("refuse les débordements de la cible locale et du déplacement", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o1!, { transformation: [.5,0,0,0,0,.5,0,0,0,0,.5,0,0,0,0,1] });
    Object.assign(m.racine.occurrences.o5!, { transformation: [1,0,0,-Number.MAX_VALUE,0,1,0,0,0,0,1,0,0,0,0,1] });
    const avant = structuredClone(m);
    expect(poserPositionObjet(m, "o3", ["o1"], "modele", v3(Number.MAX_VALUE, 0, 0))).toEqual({ ok: false, motif: "singulier" });
    expect(poserPositionObjet(m, "o5", [], "parent", v3(Number.MAX_VALUE, 0, 0))).toEqual({ ok: false, motif: "singulier" });
    expect(m).toEqual(avant);
  });
  it("ne déplace pas une grande origine en réinitialisant une petite échelle", () => {
    const m = structuredClone(fixture());
    const occurrence = m.racine.occurrences.o1!;
    const placer = (p: ReturnType<typeof v3>) => {
      Object.assign(occurrence, { transformation: [1e-10,0,0,p.x,0,1e-10,0,p.y,0,0,1e-10,p.z,0,0,0,1] });
    };
    const representable = v3(2600000, 1200000, 512);
    placer(representable);
    const r = reinitialiserTransformationObjet(m, "o1", [], "echelle");
    if (!r.ok) throw Error(r.motif);
    expect(lireTransformationObjet(r.modele, "o1", [], "parent")).toMatchObject({
      position: representable, echelle: v3(1, 1, 1),
    });
    placer(v3(2600001, 1200003, 500));
    const avant = structuredClone(m);
    expect(reinitialiserTransformationObjet(m, "o1", [], "echelle")).toEqual({ ok: false, motif: "singulier" });
    expect(m).toEqual(avant);
  });
  it("réinitialise une petite échelle fractionnaire malgré l'arrondi du pivot", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o6!, { transformation: [.1,0,0,.1,0,.1,0,.1,0,0,.1,.1,0,0,0,1] });
    const r = reinitialiserTransformationObjet(m, "o6", [], "echelle");
    if (!r.ok) throw Error(r.motif);
    const lu = lireTransformationObjet(r.modele, "o6", [], "parent")!;
    for (const k of ["x", "y", "z"] as const) {
      expect(lu.position[k]).toBeCloseTo(.1, 12);
      expect(lu.echelle?.[k]).toBeCloseTo(1, 12);
    }
  });
  it("origine décimale lointaine : pivot conservé à 1 µm près ou refus sans rien modifier", () => {
    for (const [s, p] of [[1e-10, v3(2600000.02, 1200000, 512)], [1e-9, v3(2600000.025, 1200000, 512)]] as const) {
      const m = structuredClone(fixture());
      Object.assign(m.racine.occurrences.o1!, { transformation: [s,0,0,p.x,0,s,0,p.y,0,0,s,p.z,0,0,0,1] });
      const avant = structuredClone(m);
      const r = reinitialiserTransformationObjet(m, "o1", [], "echelle");
      expect(m).toEqual(avant);
      if (!r.ok) { expect(r.motif).toBe("singulier"); continue; }
      const rouvert = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
      for (const modele of [r.modele, rouvert!]) {
        const lu = lireTransformationObjet(modele, "o1", [], "parent")!;
        for (const k of ["x", "y", "z"] as const) expect(Math.abs(lu.position[k] - p[k])).toBeLessThanOrEqual(1e-6);
      }
    }
  });
  it("le pivot conservé survit à l'enregistrement et à la réouverture", () => {
    const m = structuredClone(fixture());
    Object.assign(m.racine.occurrences.o6!, { transformation: [.1,0,0,.1,0,.1,0,.1,0,0,.1,.1,0,0,0,1] });
    const r = reinitialiserTransformationObjet(m, "o6", [], "echelle");
    if (!r.ok) throw Error(r.motif);
    const rouvert = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
    if (!rouvert) throw Error("réouverture");
    const lu = lireTransformationObjet(rouvert, "o6", [], "parent")!;
    for (const k of ["x", "y", "z"] as const) {
      expect(Math.abs(lu.position[k] - .1)).toBeLessThanOrEqual(1e-6);
      expect(lu.echelle?.[k]).toBeCloseTo(1, 12);
    }
    expect(reinitialiserTransformationObjet(rouvert, "o6", [], "echelle")).toEqual({ ok: false, motif: "inchange" });
  });
  it("écart diagonal : la distance au pivot, pas chaque axe, reste sous 1 µm", () => {
    const m = structuredClone(fixture());
    const p = v3(2600000.0000009, 1200000.0000009, 512);
    Object.assign(m.racine.occurrences.o1!, { transformation: [1e-4,0,0,p.x,0,1e-4,0,p.y,0,0,1e-4,p.z,0,0,0,1] });
    const avant = structuredClone(m);
    const r = reinitialiserTransformationObjet(m, "o1", [], "echelle");
    expect(m).toEqual(avant);
    if (!r.ok) { expect(r.motif).toBe("singulier"); return; }
    for (const modele of [r.modele, lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!]) {
      expect(dist(lireTransformationObjet(modele, "o1", [], "parent")!.position, p)).toBeLessThanOrEqual(1e-6);
    }
  });
  it("sous un parent, le pivot est tenu dans le repère parent et dans le repère modèle", () => {
    const parents = [parent, [1000,0,0,0,0,1000,0,0,0,0,1000,0,0,0,0,1]];
    for (const tp of parents) {
      const m = structuredClone(fixture());
      Object.assign(m.racine.occurrences.o1!, { transformation: tp });
      const o3 = m.definitions.d1!.contenu.occurrences.o3!;
      Object.assign(o3, { transformation: [1e-10,0,0,2600.0000005,0,1e-10,0,1200,0,0,1e-10,.5,0,0,0,1] });
      const local = lireTransformationObjet(m, "o3", ["o1"], "parent")!.position;
      const monde = lireTransformationObjet(m, "o3", ["o1"], "modele")!.position;
      const avant = structuredClone(m);
      const r = reinitialiserTransformationObjet(m, "o3", ["o1"], "echelle");
      expect(m).toEqual(avant);
      if (!r.ok) { expect(r.motif).toBe("singulier"); continue; }
      for (const modele of [r.modele, lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!]) {
        expect(dist(lireTransformationObjet(modele, "o3", ["o1"], "parent")!.position, local)).toBeLessThanOrEqual(1e-6);
        expect(dist(lireTransformationObjet(modele, "o3", ["o1"], "modele")!.position, monde)).toBeLessThanOrEqual(1e-6);
      }
    }
  });
  it("arrondit la longueur sans changer la direction, et lit la vraie épaisseur",()=>{
    const m=fixture();
    expect(epaisseurPasObjet(m,undefined,["o6"])).toBe(.018);
    expect(epaisseurPasObjet(m,undefined,["o6","o5"])).toBeNull();
    expect(arrondirPasObjet(v3(.11,0,0),.1).x).toBeCloseTo(.1);
    expect(arrondirPasObjet(v3(-.053,0,0),.032).x).toBeCloseTo(-.064);
    const q=arrondirPasObjet(v3(.11,.11,0),.1);
    expect(q.x/q.y).toBeCloseTo(1);expect(Math.hypot(q.x,q.y)).toBeCloseTo(.2);
    expect(arrondirPasObjet(v3(.03,0,0),null)).toEqual(v3(.03,0,0));
  });
});

describe("F05.4 : mêmes gardes pour la lecture, XYZ et les deux réinitialisations", () => {
  for (const niveau of ["parent", "enfant"]) {
    for (const [cas, motif] of [
      ["masqué", "masque"], ["balise masquée", "masque"], ["balise absente", "balise-absente"],
      ["balise verrouillée", "verrouille"], ["verrouillé", "verrouille"], ["singulier", "singulier"],
    ] as const) {
      it(niveau + " " + cas + " : motif explicite sans pas", () => {
        const m = structuredClone(fixture());
        const cible = niveau === "parent" ? m.racine.occurrences.o1! : m.definitions.d1!.contenu.occurrences.o3!;
        if (cas === "singulier") Object.assign(cible, { transformation: ident.map((v,i) => i === 10 ? 0 : v) });
        if (cas === "masqué") Object.assign(cible, { masquee: true });
        if (cas === "verrouillé") Object.assign(cible, { verrouille: true });
        if (cas.startsWith("balise")) {
          Object.assign(cible, { balise: "b1" });
          const b1 = { id: "b1", nom: "Test", couleur: "#008800", visible: cas !== "balise masquée", verrouillee: cas === "balise verrouillée" };
          Object.assign(m, { annotations: { ...m.annotations, balises: cas === "balise absente" ? {} : { b1 } } });
        }
        const avant = structuredClone(m);
        for (const repere of ["parent","modele"] as const) {
          expect(lireTransformationObjet(m,"o3",["o1"],repere)).toMatchObject({
            editable: false, motif, reinitialiserEchelle: false, reinitialiserInclinaison: false,
          });
          expect(poserPositionObjet(m,"o3",["o1"],repere,v3(4,5,6))).toEqual({ok:false,motif});
        }
        for (const action of ["echelle","inclinaison"] as const)
          expect(reinitialiserTransformationObjet(m,"o3",["o1"],action)).toEqual({ok:false,motif});
        expect(m).toEqual(avant);
      });
    }
  }
});
