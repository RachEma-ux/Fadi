import { describe, expect, it } from "vitest";
import { ajusterFileursNiche, planifierLineaire } from "./lineaire-caissons.js";
const ref=(id:string)=>({ id,version:1,source:"Fiche de recette" });
const refs=[{largeur:0.62,ref:ref("large")},{largeur:0.48,ref:ref("moyenne")},{largeur:0.3,ref:ref("petite")}];
describe("linéaire et niche",()=>{
  it("cherche une combinaison et ne comble pas par un module de largeur inventée",()=>{
    const r=planifierLineaire({longueur:0.98,jeu:0.02,seuilFileur:0.01},refs);
    if(!r.ok) throw Error(r.motif);
    expect(r.modules.map(m=>m.ref.id)).toEqual(["moyenne","moyenne"]);
    expect(r.droite).toBe(0);
  });
  it("conserve le jeu et alerte quand le reste est inférieur au seuil saisi",()=>{
    const r=planifierLineaire({longueur:1,jeu:0.014,seuilFileur:0.02},refs);
    if(!r.ok) throw Error(r.motif);
    expect(r.modules[1]!.debut-r.modules[0]!.fin).toBeCloseTo(0.014);
    expect(r.gauche).toBeCloseTo(0.013);
    expect(r.alerteSeuil).toBe(true);
  });
  it("laisse l'implantation orthogonale et calcule deux fileurs asymétriques",()=>{
    const r=ajusterFileursNiche({largeurAvant:2.2,largeurArriere:2.05,deportGaucheArriere:0.06},{debut:0.15,fin:2.03});
    expect(r?.gauche.arriere).toBeCloseTo(0.09);
    expect(r?.droite.arriere).toBeCloseTo(0.08);
    expect(ajusterFileursNiche({largeurAvant:2,largeurArriere:2,deportGaucheArriere:0.06},{debut:0.01,fin:1.8})).toBeNull();
  });
  it("refuse une liste non sourcée et l'emprise insuffisante",()=>{
    expect(planifierLineaire({longueur:1,jeu:0,seuilFileur:0},[])).toEqual({ok:false,motif:"catalogue"});
    expect(planifierLineaire({longueur:0.1,jeu:0,seuilFileur:0},refs)).toEqual({ok:false,motif:"emprise"});
  });
});
