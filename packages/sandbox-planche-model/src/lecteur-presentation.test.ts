/**
 * Cas 4, lot C2, volet P, étape 3 : lecteur de présentation (point 59 du 29.11.2026). Le lecteur ne lit que la scène
 * préparée : plan de vol, plan courant, coupe du passage d'étage, chiffres d'arrivée, clavier, version.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, cameraALaProgression, planDeVolDe, proposerPlanDeVol } from "./plan-de-vol.js";
import { chiffresLecteur, cameraLecteur, cameraLecteurSansTransition, coupeLecteur, defilerLecteur, lireSceneLecteur, planCourantLecteur, progressionAfficheeLecteur, progressionDuPlan, toucheLecteur, versRepereGltf, versionLecteur } from "./lecteur-presentation.js";
import { preparerCalquesC2 } from "./presentation-calques.js";
import { cleDuPlan } from "./presentation.js";
import { preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (avant: Modele, apres: Modele) => Object.keys(apres.racine.faces).filter((f) => !avant.racine.faces[f]);
function local(m: Modele, numero: string, nom: string, x: number, y: number, l: number, p: number, z: number): Modele {
  const r = ajouterRectangle(m, v3(x, y, z), v3(l, 0, 0), v3(0, p, 0)).modele;
  return ok(creerLocal(r, nouvelles(m, r)[0]!, { numero, nom })).modele;
}
const porte: SaisieBaie = { genre: "porte", distance: 1, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };

/** RDC (Entrée 15 m², Séjour 45 m²), R+1 (Chambre 30 m²), une porte ; plan de vol accepté. */
function maison(): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  m = ok(ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 })).modele;
  m = local(m, "0.02", "Séjour", 3, 0, 9, 5, 0);
  m = local(m, "0.01", "Entrée", 0, 0, 3, 5, 0);
  m = local(m, "1.01", "Chambre", 0, 0, 6, 5, 3);
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(12, 0, 0)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  m = ok(poserBaie(w.modele, w.ids[0]!, porte)).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}

describe("lecteur de présentation", () => {
  const m = maison();
  const s = lireSceneLecteur(preparerScenePresentation(m, { nom: "Maison" }).complete.json)!;

  it("lit la scène : nom, version, plans avec noms et coupe, plan de vol rejoué à l'identique", () => {
    expect(s.nom).toBe("Maison");
    expect(s.version).toBe("complete");
    expect(s.plans.map((p) => p.nom ?? p.nature)).toEqual(["arrivee", "entree", "Entrée", "Séjour", "R+1", "Chambre", "ensemble"]);
    expect(s.plans[4]!.coupe).toBe(6);
    const vol = planDeVolDe(m)!;
    for (const t of [0, 0.13, 0.5, 0.77, 1]) expect(cameraLecteur(s, t)).toEqual(cameraALaProgression(vol, t));
  });

  it("mouvement réduit : stations fixes, saut de cadrage, aucun plan fantôme", () => {
    const t4 = progressionDuPlan(s, 4);
    expect(cameraLecteurSansTransition(s, t4)).toEqual({ position: s.plans[4]!.position, cible: s.plans[4]!.cible, plan: 4 });
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const plan = planCourantLecteur(s, t);
      expect(cameraLecteurSansTransition(s, t)).toEqual({ position: s.plans[plan]!.position, cible: s.plans[plan]!.cible, plan });
    }
    expect(cameraLecteurSansTransition({ ...s, plans: [] }, 0.5)).toBeNull();
  });

  it("pas une scène de présentation : null", () => {
    expect(lireSceneLecteur({ scenes: [{}] })).toBeNull();
  });

  it("plan courant, progression d'un plan, coupe du passage d'étage seulement", () => {
    const t4 = progressionDuPlan(s, 4);
    expect(planCourantLecteur(s, t4)).toBe(4);
    expect(coupeLecteur(s, t4)).toBe(6);
    expect(coupeLecteur(s, progressionDuPlan(s, 3))).toBeNull();
    expect(progressionDuPlan(s, 0)).toBe(0);
    expect(progressionDuPlan(s, 6)).toBe(1);
  });

  it("clavier : suivant, précédent, début, fin ; autre touche ignorée", () => {
    const t3 = progressionDuPlan(s, 3);
    expect(toucheLecteur(s, t3, "ArrowRight")).toBe(progressionDuPlan(s, 4));
    expect(toucheLecteur(s, t3, " ")).toBe(progressionDuPlan(s, 4));
    expect(toucheLecteur(s, t3, "PageUp")).toBe(progressionDuPlan(s, 2));
    expect(toucheLecteur(s, t3, "Home")).toBe(0);
    expect(toucheLecteur(s, t3, "End")).toBe(1);
    expect(toucheLecteur(s, t3, "a")).toBeNull();
    expect(defilerLecteur(0.99, 100, 0.001)).toBe(1);
    expect(defilerLecteur(0.5, -100, 0.001)).toBeCloseTo(0.4, 12);
  });

  it("réduction de mouvement : le défilement reste réversible, chaque image est une station avec sa coupe", () => {
    const stations = new Set(s.plans.map((_, i) => progressionDuPlan(s, i)));
    const parcours=Array.from({length:101},(_,i)=>i/100);
    const positions=parcours.map(t=>progressionAfficheeLecteur(s, -1, t, .016, true));
    expect(new Set(positions)).toEqual(stations);
    const retour=[...parcours].reverse().map(t=>progressionAfficheeLecteur(s, 1, t, .1, true));
    expect(retour).toEqual([...positions].reverse());
    for(const [i,t] of parcours.entries()) {
      expect(planCourantLecteur(s, positions[i]!)).toBe(planCourantLecteur(s,t));
      expect(coupeLecteur(s,positions[i]!)).toBe(coupeLecteur(s,t));
    }
  });

  it("clavier identique et préférence modifiée en cours de lecture sans perdre le plan", () => {
    const t3=progressionDuPlan(s,3);
    const t4=toucheLecteur(s,t3,"ArrowRight")!;
    const lisse=progressionAfficheeLecteur(s,t3,t4,.016,false);
    expect(lisse).toBeGreaterThan(t3);
    expect(lisse).toBeLessThan(t4);
    expect(progressionAfficheeLecteur(s,lisse,t4,.016,true)).toBe(t4);
    expect(progressionAfficheeLecteur(s,t4,t4,.016,false)).toBe(t4);
    expect(progressionAfficheeLecteur(s,t4,toucheLecteur(s,t4,"Home")!,0,true)).toBe(0);
    const vide={...s,plans:[],vol:{...s.vol,plans:[]}};
    expect(progressionAfficheeLecteur(vide,0,.7,.016,true)).toBe(0);
  });

  it("couche C2 : déplacement visuel déterministe et réversible, sans muter la scène", () => {
    const avant=JSON.stringify(s);
    const p=s.plans[4]!, etape={calqueId:"terrain",visible:true,decalageDebutM:0,decalageFinM:18};
    const poses=preparerCalquesC2(s,new Set(["terrain"]),[{clePlan:cleDuPlan(p),calques:[etape]}])!;
    etape.decalageFinM=99;
    const t=progressionDuPlan(s,4);
    expect(poses(t,false)[0]?.decalageM).toBeCloseTo(9,10);
    expect(poses(t,true)).toEqual([{calqueId:"terrain",visible:true,decalageM:18}]);
    expect(poses(progressionDuPlan(s,5),false)).toEqual([]);
    expect(poses(t,false)[0]?.decalageM).toBeCloseTo(9,10);
    expect(poses(NaN,false)).toEqual([]);
    expect(JSON.stringify(s)).toBe(avant);
  });

  it("couche C2 : références et poses incohérentes refusées, pas de substitution", () => {
    const p=s.plans[4]!, cles=new Set(["terrain"]);
    const etape={calqueId:"terrain",visible:true,decalageDebutM:0,decalageFinM:18};
    const chapitre={clePlan:cleDuPlan(p),calques:[etape]};
    expect(preparerCalquesC2(s,cles,[{...chapitre,clePlan:"niveau:absent"}])).toBeNull();
    expect(preparerCalquesC2(s,new Set(),[chapitre])).toBeNull();
    expect(preparerCalquesC2(s,cles,[chapitre,chapitre])).toBeNull();
    expect(preparerCalquesC2(s,cles,[{...chapitre,calques:[etape,etape]}])).toBeNull();
    expect(preparerCalquesC2(s,cles,[{...chapitre,calques:[{...etape,decalageFinM:Infinity}]}])).toBeNull();
    expect(preparerCalquesC2({...s,plans:[p,p],vol:{...s.vol,plans:[s.vol.plans[4]!,s.vol.plans[4]!]}},cles,[chapitre])).toBeNull();
  });

  it("chiffres d'arrivée tirés des étiquettes ; une surface absente rend le total non évalué", () => {
    expect(chiffresLecteur(s)).toEqual({ niveaux: 2, locaux: 3, surface: expect.closeTo(90, 9) });
    const sans = { ...s, etiquettes: [...s.etiquettes, { local: "x", numero: "0.09", nom: "Réduit", surface: null, niveau: "RDC" }] };
    expect(chiffresLecteur(sans).surface).toBeNull();
  });

  it("version : allégée sur téléphone, tactile ou sous 30 i/s ; complète sinon", () => {
    expect(versionLecteur({ largeur: 1440, tactile: false })).toBe("complete");
    expect(versionLecteur({ largeur: 390, tactile: true })).toBe("allegee");
    expect(versionLecteur({ largeur: 1440, tactile: true })).toBe("allegee");
    expect(versionLecteur({ largeur: 1440, tactile: false, imagesParSeconde: 22 })).toBe("allegee");
    expect(versionLecteur({ largeur: 1440, tactile: false, imagesParSeconde: 60 })).toBe("complete");
  });

  it("repère de la Planche → repère glTF (Y vers le haut)", () => {
    expect(versRepereGltf(v3(1, 2, 3))).toEqual([1, 3, -2]);
  });
});
