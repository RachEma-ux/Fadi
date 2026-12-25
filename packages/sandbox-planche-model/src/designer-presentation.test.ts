/**
 * A16a · designer de présentation : ajouter une scène de « Mes scènes », monter, descendre, retirer ; refus qualifiés,
 * orphelins signalés, export de la scène préparée et validation inchangée du plan de vol.
 */
import { describe, expect, it } from "vitest";
import type { Scene } from "./annotations.js";
import { ajouterScenePlan, champSceneDifferent, deplacerPlan, lignesAjoutScenes, plansConcus, retirerPlan } from "./designer-presentation.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { lireSceneLecteur } from "./lecteur-presentation.js";
import { preparerScenePresentation } from "./scene-presentation.js";
import { accepterPlanDeVol, estPlanDeVol, plansOrphelins, type PlanDeVol } from "./plan-de-vol.js";
import { cleDuPlan } from "./presentation.js";
import { v3 } from "./vecteur.js";

const scene = (id: string, nom: string, o: Partial<Scene> = {}): Scene => ({ id, nom, position: v3(10, -4, 1.6), cible: v3(2, 3, 1.2), champDeVision: 50, projection: "perspective", ...o });

function temoin(): Modele {
  return modifierAnnotations(modeleVide(), (a) => {
    a.scenes = {
      s1: scene("s1", "Terrasse au couchant", { champDeVision: 35, dossier: "d1", ordre: 0 }),
      s2: scene("s2", "Façade rue", { dossier: "d1", ordre: 1 }),
      s3: scene("s3", "Plan masse 1:200", { projection: "parallele", echelle: 200, ordre: 2 }),
      s4: scene("s4", "Hall", { ordre: 0 }),
    };
    a.reglages = { ...(a.reglages ?? {}), dossiersScenes: [{ id: "d1", nom: "Extérieurs", ordre: 1 }] } as NonNullable<typeof a.reglages>;
  }).modele;
}
const vol = (): PlanDeVol => ({
  champDeVision: 50,
  plans: [
    { nature: "arrivee", position: v3(-20, -20, 15), cible: v3(0, 0, 0), duree: 1 },
    { nature: "ensemble", position: v3(20, -20, 15), cible: v3(0, 0, 0), duree: 2 },
  ],
});

describe("A16a · designer de présentation", () => {
  it("ajouter une scène : après le plan courant, caméra copiée de la scène, durée moyenne, nature « scene »", () => {
    const m = temoin();
    const r = ajouterScenePlan(m, vol(), "s2", 0);
    if (!r.ok) throw new Error(r.motif);
    expect(r.index).toBe(1);
    expect(r.plan.plans.map((p) => p.nature)).toEqual(["arrivee", "scene", "ensemble"]);
    expect(r.plan.plans[1]).toEqual({ nature: "scene", ref: "s2", position: v3(10, -4, 1.6), cible: v3(2, 3, 1.2), duree: 1.5 });
    expect(estPlanDeVol(r.plan)).toBe(true);
    expect(cleDuPlan(r.plan.plans[1]!)).toBe("scene:s2");
    expect(plansConcus(r.plan)).toBe(1);
    const tete = ajouterScenePlan(m, vol(), "s4", null);
    expect(tete.ok && tete.index).toBe(0);
    const vide = ajouterScenePlan(m, { champDeVision: 50, plans: [] }, "s4", null);
    expect(vide.ok && vide.plan.plans[0]!.duree).toBe(1);
  });

  it("refus qualifiés : scène parallèle, scène déjà présente, scène absente ; rien ne change", () => {
    const m = temoin();
    expect(ajouterScenePlan(m, vol(), "s3", 0)).toEqual({ ok: false, motif: "projection-parallele" });
    expect(ajouterScenePlan(m, vol(), "inconnue", 0)).toEqual({ ok: false, motif: "scene-absente" });
    const r = ajouterScenePlan(m, vol(), "s2", 0);
    if (!r.ok) throw new Error(r.motif);
    expect(ajouterScenePlan(m, r.plan, "s2", 2)).toEqual({ ok: false, motif: "deja-present" });
  });

  it("liste d'ajout : ordre de « Mes scènes », en-tête de dossier, état de chaque scène", () => {
    const m = temoin();
    const r = ajouterScenePlan(m, vol(), "s1", 0);
    if (!r.ok) throw new Error(r.motif);
    const l = lignesAjoutScenes(m, r.plan);
    expect(l.map((x) => (x.genre === "dossier" ? `dossier:${x.nom}` : `${x.scene.nom}:${x.dans.etat}`))).toEqual([
      "Hall:ajoutable",
      "dossier:Extérieurs",
      "Terrasse au couchant:deja-present",
      "Façade rue:ajoutable",
      "Plan masse 1:200:projection-parallele",
    ]);
    expect(l.find((x) => x.genre === "scene" && x.scene.id === "s1")).toMatchObject({ dans: { etat: "deja-present", plan: 1 } });
  });

  it("monter, descendre, retirer : un plan garde sa durée ; bornes sans effet ; retirer le dernier vide le parcours", () => {
    const p = vol();
    expect(deplacerPlan(p, 1, -1)).toEqual({ plan: { ...p, plans: [p.plans[1], p.plans[0]] }, index: 0 });
    expect(deplacerPlan(p, 0, -1)).toEqual({ plan: p, index: 0 });
    expect(deplacerPlan(p, 1, 1)).toEqual({ plan: p, index: 1 });
    expect(retirerPlan(p, 0).plans).toEqual([p.plans[1]]);
    expect(retirerPlan(p, 5)).toBe(p);
    expect(retirerPlan(retirerPlan(p, 0), 0).plans).toEqual([]);
    expect(accepterPlanDeVol(accepterPlanDeVol(temoin(), p), retirerPlan(retirerPlan(p, 0), 0)).annotations?.planDeVol).toBeUndefined();
  });

  it("champ de la scène différent du vol : signalé, jamais corrigé ; scène supprimée : plan orphelin", () => {
    const m = temoin();
    const r = ajouterScenePlan(m, vol(), "s1", 0);
    if (!r.ok) throw new Error(r.motif);
    expect(champSceneDifferent(m, r.plan, 1)).toBe(35);
    expect(champSceneDifferent(m, r.plan, 0)).toBeNull();
    expect(r.plan.champDeVision).toBe(50);
    const sans = modifierAnnotations(m, (a) => { delete a.scenes!.s1; }).modele;
    expect(plansOrphelins(sans, r.plan)).toEqual([1]);
    expect(plansOrphelins(m, r.plan)).toEqual([]);
  });

  it("scène préparée : le plan de scène part avec sa nature, sa référence et le nom de la scène ; le lecteur le relit", () => {
    const m0 = ajouterRectangle(temoin(), v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;
    const r = ajouterScenePlan(m0, vol(), "s2", 0);
    if (!r.ok) throw new Error(r.motif);
    const m = accepterPlanDeVol(m0, r.plan);
    const extras = preparerScenePresentation(m, { nom: "Témoin A16a" }).complete.json["scenes"][0]["extras"]["fadi"];
    expect(extras.plans.map((p: { nature: string }) => p.nature)).toEqual(["arrivee", "scene", "ensemble"]);
    expect(extras.plans[1]).toMatchObject({ nature: "scene", ref: "s2", nom: "Façade rue", position: v3(10, -4, 1.6), cible: v3(2, 3, 1.2) });
    const lu = lireSceneLecteur(preparerScenePresentation(m).complete.json);
    expect(lu?.plans.map((p) => p.nature)).toEqual(["arrivee", "scene", "ensemble"]);
  });
});
