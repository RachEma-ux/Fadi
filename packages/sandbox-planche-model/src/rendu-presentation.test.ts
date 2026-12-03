/**
 * Cas 4, lot C2, volet P, étape 7 : rendus lourds par Blender (point 63). Réglages contrôlés, commande tirée du plan de
 * vol accepté (caméras des plans, images de la vidéo, sons, soleil), temps restant mesuré seulement, provenance.
 */
import { describe, expect, it } from "vitest";
import { type Modele, ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { accepterPlanDeVol, cameraALaProgression, planDeVolDe, proposerPlanDeVol } from "./plan-de-vol.js";
import { cleDuPlan, deposerSon, reglerAmbiance } from "./presentation.js";
import { IMAGES_PAR_SECONDE, REGLAGES_RENDU_DEFAUT, avancementRendu, commandeRendu, controlerReglagesRendu, estProvenanceRendu, imagesDeLaVideo, tempsRestant } from "./rendu-presentation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
function maison(): Modele {
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  const r = ajouterRectangle(m, v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele;
  m = ok(creerLocal(r, Object.keys(r.racine.faces).filter((f) => !m.racine.faces[f])[0]!, { numero: "0.01", nom: "Séjour" })).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}
const son = { nom: "vent.ogg", type: "audio/ogg" as const, donnees: `data:audio/ogg;base64,${Buffer.alloc(30, 7).toString("base64")}`, taille: 30, origine: "fichiers" as const };

describe("rendus Blender : réglages et commande", () => {
  it("contrôle les réglages et exige un plan de vol accepté", () => {
    const m = maison();
    expect(controlerReglagesRendu(m, REGLAGES_RENDU_DEFAUT)).toEqual([]);
    expect(controlerReglagesRendu(modeleVide(), REGLAGES_RENDU_DEFAUT)).toEqual(["plan-absent"]);
    expect(controlerReglagesRendu(m, { ...REGLAGES_RENDU_DEFAUT, images: false })).toEqual(["sortie"]);
    expect(controlerReglagesRendu(m, { ...REGLAGES_RENDU_DEFAUT, echantillons: 0, image: { largeur: 100, hauteur: 2160 } })).toEqual(["echantillons", "image"]);
    expect(controlerReglagesRendu(m, { ...REGLAGES_RENDU_DEFAUT, video: true, dureeVideo: 0 })).toEqual(["video-duree"]);
    expect(commandeRendu(modeleVide(), REGLAGES_RENDU_DEFAUT, null)).toBeNull();
  });
  it("images : une caméra par plan accepté, soleil passé tel quel ou absent", () => {
    const m = maison();
    const pv = planDeVolDe(m)!;
    const c = commandeRendu(m, REGLAGES_RENDU_DEFAUT, null)!;
    expect(c.images!.cameras.map((x) => x.cle)).toEqual(pv.plans.map((p) => cleDuPlan(p)));
    expect(c.images!.cameras[0]!.position).toEqual(pv.plans[0]!.position);
    expect(c.video).toBeNull();
    expect(c.soleil).toBeNull();
    expect(c.champDeVision).toBe(pv.champDeVision);
    expect(commandeRendu(m, REGLAGES_RENDU_DEFAUT, { x: 0.3, y: -0.5, z: 0.8 })!.soleil).toEqual({ x: 0.3, y: -0.5, z: 0.8 });
  });
  it("vidéo : images sur la trajectoire lissée, débuts des plans selon leurs durées, sons si l'interrupteur est allumé", () => {
    let m = maison();
    const pv = planDeVolDe(m)!;
    const cle = cleDuPlan(pv.plans[0]!);
    m = ok(deposerSon(m, cle, son)).modele;
    const r = { ...REGLAGES_RENDU_DEFAUT, images: false, video: true, dureeVideo: 10 };
    const c = commandeRendu(m, r, null)!;
    expect(c.images).toBeNull();
    expect(c.video!.cameras).toHaveLength(10 * IMAGES_PAR_SECONDE);
    expect(c.video!.cameras[0]).toEqual({ position: cameraALaProgression(pv, 0)!.position, cible: cameraALaProgression(pv, 0)!.cible });
    expect(c.video!.cameras.at(-1)!.position).toEqual(cameraALaProgression(pv, 1)!.position);
    expect(c.video!.plans[0]).toEqual({ plan: 0, debut: 0, son: cle });
    const total = pv.plans.reduce((s, p) => s + p.duree, 0);
    expect(c.video!.plans[1]!.debut).toBeCloseTo((pv.plans[0]!.duree / total) * 10, 3);
    expect(commandeRendu(reglerAmbiance(m, "son", false), r, null)!.video!.plans[0]!.son).toBeNull();
    expect(imagesDeLaVideo(0.01)).toBe(2);
  });
});

describe("rendus Blender : temps et provenance", () => {
  it("temps restant mesuré seulement, jamais estimé d'avance", () => {
    expect(tempsRestant([], 5)).toBeNull();
    expect(tempsRestant([110, 112, 113], 5)).toBeCloseTo(558.33, 1);
    expect(avancementRendu({ total: 8, faites: [111, 112, 113] })).toEqual({ faites: 3, restantes: 5, part: 3 / 8, reste: 560 });
    expect(avancementRendu({ total: 8, faites: [] }).reste).toBeNull();
  });
  it("provenance : contrôlée, toujours non contractuelle", () => {
    const p = { source: "blender", version: "4.2.3", moteur: "cycles", echantillons: 256, largeur: 3840, hauteur: 2160, duree: 112, plan: { index: 3, cle: "local:l1" }, scene: "2026-11-30T00:20:00Z", rendLe: "2026-11-30T00:41:12Z", nonContractuel: true };
    expect(estProvenanceRendu(p)).toBe(true);
    expect(estProvenanceRendu({ ...p, plan: null })).toBe(true);
    expect(estProvenanceRendu({ ...p, nonContractuel: false })).toBe(false);
    expect(estProvenanceRendu({ ...p, source: "autre" })).toBe(false);
    expect(estProvenanceRendu({ ...p, largeur: 99999 })).toBe(false);
    expect(estProvenanceRendu({ ...p, rendLe: "hier" })).toBe(false);
  });
});
