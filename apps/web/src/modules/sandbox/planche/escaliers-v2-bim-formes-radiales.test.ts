/** F07.4 P2 : carte BIM des formes natives courbe sur tracé et hélicoïdale (bloc Forme, projection, réédition). */
import { describe, expect, it } from "vitest";
import {
  ajouterNiveau, concevoirEscalierV2, modeleVide, modifierSolFini, poserObjetEscalierV2, type ParametresTypologieEscalierV2,
} from "@parcours/sandbox-planche-model";
import { lireFormeRadiale } from "./carte-escalier-bim-hote";
import { preparerActionsBimEscalier, type CapacitesBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives } from "./escaliers-v2-bim-hote";

const ok = <T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const base = { hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" } as const;
const helicoidal: ParametresTypologieEscalierV2 = { ...base, hauteurM: 4.8, contremarches: 24, gironM: 0.32, type: "helicoidal", rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 };
const trace: ParametresTypologieEscalierV2 = { ...base, type: "courbe", trajetM: [[0, 0], [3, 0], [3, 2]], fouleeM: 0.5, sens: "gauche" };
const rayon: ParametresTypologieEscalierV2 = { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" };
const l: ParametresTypologieEscalierV2 = { ...base, type: "l", sens: "gauche" };

function poser(p: ParametresTypologieEscalierV2, version: 1 | 2) {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: p.hauteurM }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 1 + p.hauteurM, hauteur: 3 }));
  const m = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0)).modele, b.id, 0)).modele;
  const r = ok(poserObjetEscalierV2(m, p, { depart: a.id, arrivee: b.id, xM: 10, yM: -4, angleRad: Math.PI / 2 }, version));
  return { modele: r.modele, occurrence: r.occurrence, revision: 7, planche: "P1", lecture: false, objetV2Identifie: true } satisfies CibleBimEscalier;
}
const actions = (c: CibleBimEscalier, extra: Partial<CapacitesBimEscalier> = {}) =>
  preparerActionsBimEscalier(c, () => c, { ...capacitesLectureBimNatives(c.modele, c.occurrence), ...extra })!;
const commande = (a: ReturnType<typeof actions>, id: string) => a.carte.commandes.find((x) => x.id === id);

describe("F07.4 P2 · bloc Forme", () => {
  it("hélicoïdal : giron sur foulée du calcul seulement si la distance de foulée est déclarée", () => {
    const commun = { type: "helicoidal", largeurM: 1, contremarches: 24, hauteurM: 4.8, sens: "droite", rayonInterieurM: 0.35, degagementEntreToursM: 2, gironDeclareM: 0.32 };
    const c = poser(helicoidal, 2);
    expect(lireFormeRadiale(c.modele, c.occurrence)).toEqual({ ...commun, fouleeM: null, gironFouleeM: null });
    const declare = { ...helicoidal, fouleeM: 0.4 } as ParametresTypologieEscalierV2, d = poser(declare, 2);
    expect(lireFormeRadiale(d.modele, d.occurrence)).toEqual({ ...commun, fouleeM: 0.4, gironFouleeM: ok(concevoirEscalierV2(declare)).conception.gironFouleeM });
  });
  it("courbe sur tracé : instantané du tracé, sans lien vivant", () => {
    const c = poser(trace, 2);
    expect(lireFormeRadiale(c.modele, c.occurrence)).toMatchObject({ type: "courbe", pointsTrace: 3, fouleeM: 0.5, sens: "gauche", contremarches: 16 });
  });
  it("aucun bloc pour une étude de version 1 ni pour une forme historique", () => {
    for (const [p, v] of [[rayon, 1], [helicoidal, 1], [l, 2]] as const) {
      const c = poser(p, v);
      expect(lireFormeRadiale(c.modele, c.occurrence)).toBeNull();
    }
  });
});

describe("F07.4 P2 · projection et réédition", () => {
  it.each([["hélicoïdal", helicoidal], ["courbe sur tracé", trace]] as const)("%s : plan F10, coupe non évaluée avec son motif, aucune coupe calculable", (_, p) => {
    const a = actions(poser(p, 2));
    expect(commande(a, "plans-coupes")).toMatchObject({ action: "bim-plans-coupes" });
    expect(a.executer("bim-plans-coupes")).toMatchObject({ etat: "plans-coupes", donnees: { genre: "plan-f10", ok: true,
      coupeNonEvaluee: "coupe des formes courbe et hélicoïdale non qualifiée" } });
    expect(a.couper("section")).toEqual({ etat: "refusee", raison: "indisponible" });
  });
  it("forme historique L : plan F10 disponible, aucune réédition dans la carte", () => {
    const a = actions(poser(l, 2), { modifierFormeNative: async () => true });
    expect(a.executer("bim-plans-coupes")).toMatchObject({ etat: "plans-coupes", donnees: { genre: "plan-f10", ok: true, coupes: [], foulee: { ok: true } } });
    expect(commande(a, "modifier-forme")).toBeUndefined();
    expect(a.carte.commandes.map((x) => x.id)).toEqual(["modele-3d", "plans-coupes", "quantitatifs", "tremies", "ifc-json", "controles"]);
  });
  it("« Modifier la forme » : septième commande, appelle la réédition native de l’objet de la carte", async () => {
    const c = poser(helicoidal, 2);
    const appels: CibleBimEscalier[] = [];
    const a = actions(c, { modifierFormeNative: async (x) => { appels.push(x); return true; } });
    expect(a.carte.commandes.at(-1)).toEqual({ id: "modifier-forme", libelle: "Modifier la forme", action: "modifier-forme" });
    expect(a.executer("modifier-forme")).toEqual({ etat: "refusee", raison: "indisponible" });
    await expect(a.modifierForme()).resolves.toEqual({ etat: "effectuee" });
    expect(appels).toEqual([c]);
    const annule = actions(c, { modifierFormeNative: async () => false });
    await expect(annule.modifierForme()).resolves.toEqual({ etat: "refusee", raison: "non-confirmee" });
  });
  it("lecture seule ou réédition absente : commande désactivée avec son motif, rien n’est appelé", async () => {
    const c = poser(trace, 2);
    let appele = false;
    const lecture = actions({ ...c, lecture: true }, { modifierFormeNative: async () => (appele = true) });
    expect(commande(lecture, "modifier-forme")).toEqual({ id: "modifier-forme", libelle: "Modifier la forme", motif: "Planche en lecture seule." });
    await expect(lecture.modifierForme()).resolves.toEqual({ etat: "refusee", raison: "lecture-seule" });
    expect(appele).toBe(false);
    expect(commande(actions(c), "modifier-forme")).toEqual({ id: "modifier-forme", libelle: "Modifier la forme", motif: "Réédition indisponible." });
  });
  it("cible périmée : aucune réédition", async () => {
    const c = poser(helicoidal, 2);
    let appele = false;
    const a = preparerActionsBimEscalier(c, () => ({ ...c, revision: 8 }), { ...capacitesLectureBimNatives(c.modele, c.occurrence), modifierFormeNative: async () => (appele = true) })!;
    await expect(a.modifierForme()).resolves.toEqual({ etat: "refusee", raison: "perimee" });
    expect(appele).toBe(false);
  });
});
