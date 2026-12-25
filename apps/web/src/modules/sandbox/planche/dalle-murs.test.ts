/** F2-021 : outil Dalle, option « Murs », entre des murs séparés, avec l'union plane réelle de manifold-3d. */
import { beforeAll, describe, expect, it } from "vitest";
import { activerVariante, ajouterNiveau, creerVariante, dallesDuModele, deplacer, masquerEntites, modeleVide, modifierAnnotations, mursDuModele, machineParId, poserMurs, rattacherAuNiveau, suivreVariante, surfaceDalle, type AdaptateurBooleens, type ContexteOutil, type Modele } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { annuler, enregistrer, historiqueInitial } from "./historique";
import { OUTILS_BOOLEENS } from "./outils-planche";

type Point = readonly [number, number];
let booleens: AdaptateurBooleens;
beforeAll(async () => { booleens = await chargerBooleens(); });

const v3 = (x: number, y: number, z: number) => ({ x, y, z });
function murs(m: Modele, traces: readonly (readonly Point[])[], z = 0, epaisseur = 0.2, niveau?: string): Modele {
  const r = poserMurs(m, traces.map((t) => t.map(([x, y]) => v3(x, y, z))), { epaisseur, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw new Error(r.erreur);
  if (!niveau) return r.modele;
  const relie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), niveau);
  if ("erreur" in relie) throw new Error(relie.erreur);
  return relie.modele;
}
/** Un tracé séparé par côté. */
const cotes = (...p: Point[]): Point[][] => p.map((a, i) => [a, p[(i + 1) % p.length]!]);
const CARRE = cotes([0, 0], [5, 0], [5, 4], [0, 4]);

function cliquer(m: Modele, x: number, y: number, plus: Partial<ContexteOutil> = {}) {
  const machine = machineParId("dalle")!;
  const ctx: ContexteOutil = { modele: m, selection: [], separateurDecimal: ",", booleens, parametresDalle: { epaisseur: 0.2, usage: "plancher", decalage: 0 }, ...plus };
  const etat = machine.configurer!(machine.initial(), "contour", "murs", ctx).etat;
  const t = machine.traiter(etat, { genre: "clic", rayon: { origine: v3(x, y, 50), direction: v3(0, 0, -1) }, tolerance: 0.01 }, ctx);
  const d = t.modele ? dallesDuModele(t.modele) : [];
  return { modele: t.modele, operation: t.operation, dalle: d[d.length - 1], erreur: machine.vue(t.etat, ctx).erreur ?? null };
}

describe("dalle entre des murs séparés (F2-021)", () => {
  it("le choix de l'outil charge le moteur", () => expect(OUTILS_BOOLEENS.has("dalle")).toBe(true));

  it("quatre murs séparés : nu intérieur exact, un seul pas, annulable", () => {
    const m = murs(modeleVide(), CARRE), avant = JSON.stringify(m);
    const r = cliquer(m, 2, 2);
    expect(r.erreur).toBeNull();
    expect(r.operation).toBe("Dalle");
    expect(surfaceDalle(r.dalle!)).toBeCloseTo(4.8 * 3.8, 9);
    expect(r.dalle!.contour).toHaveLength(4);
    expect(r.dalle!.contour.every((p) => p.z === 0)).toBe(true);
    expect(JSON.stringify(m)).toBe(avant);
    const h = enregistrer(historiqueInitial(m), r.modele!, r.operation!);
    expect(h.passe).toHaveLength(1);
    expect(annuler(h)?.present.modele).toBe(m);
  });

  it("même contour que le mur fermé d'un seul tenant", () => {
    const ferme = murs(modeleVide(), [[[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]]]);
    const points = (r: ReturnType<typeof cliquer>) => r.dalle!.contour.map((p) => `${p.x.toFixed(9)};${p.y.toFixed(9)}`).sort();
    expect(points(cliquer(murs(modeleVide(), CARRE), 2, 2))).toEqual(points(cliquer(ferme, 2, 2)));
    // Le mur fermé est lu sans moteur, comme avant.
    expect(cliquer(ferme, 2, 2, { booleens: undefined } as never).dalle).toEqual(cliquer(ferme, 2, 2).dalle);
  });

  it("pièce en L", () => {
    const m = murs(modeleVide(), cotes([0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]));
    const r = cliquer(m, 1, 5);
    expect(r.dalle!.contour).toHaveLength(6);
    expect(surfaceDalle(r.dalle!)).toBeCloseTo(5.8 * 2.8 + 2.8 * 3, 9);
  });

  it("cloison en T : chaque pièce a sa dalle", () => {
    const m = murs(modeleVide(), [...CARRE, [[2, 0], [2, 4]]]);
    expect(surfaceDalle(cliquer(m, 1, 2).dalle!)).toBeCloseTo(1.8 * 3.8, 9);
    expect(surfaceDalle(cliquer(m, 4, 2).dalle!)).toBeCloseTo(2.8 * 3.8, 9);
  });

  it("écart de 1 cm entre deux murs : refus, rien n'est refermé", () => {
    const m = murs(modeleVide(), [[[0, 0], [5, 0]], [[5, 0], [5, 4]], [[5, 4], [0, 4]], [[0, 4], [0, 0.11]]]);
    const r = cliquer(m, 2, 2);
    expect(r.modele).toBeUndefined();
    expect(r.erreur).toContain("les murs doivent se toucher, sans écart");
  });

  it("mur isolé dans la pièce : pas de trémie", () => {
    const m = murs(modeleVide(), [...CARRE, [[2, 1], [3, 1]]]);
    const r = cliquer(m, 1, 3);
    expect(r.dalle!.tremies).toEqual([]);
    expect(surfaceDalle(r.dalle!)).toBeCloseTo(4.8 * 3.8, 9);
  });

  it("deux étages superposés : refus sans étage actif, sinon le bon étage", () => {
    const a = ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 });
    if (!a.ok) throw new Error("niveau");
    const b = ajouterNiveau(a.modele, { nom: "R+1", altitude: 3, hauteur: 3 });
    if (!b.ok) throw new Error("niveau");
    const m = murs(murs(b.modele, CARRE, 0, 0.2, a.id), CARRE, 3, 0.3, b.id);
    const r = cliquer(m, 2, 2);
    expect(r.modele).toBeUndefined();
    expect(r.erreur).toContain("plusieurs altitudes");
    const haut = cliquer(m, 2, 2, { etage: b.id }).dalle!, bas = cliquer(m, 2, 2, { etage: a.id }).dalle!;
    expect([haut.contour[0]!.z, bas.contour[0]!.z]).toEqual([3, 0]);
    expect(surfaceDalle(haut)).toBeCloseTo(4.7 * 3.7, 9);
    expect(surfaceDalle(bas)).toBeCloseTo(4.8 * 3.8, 9);
  });

  it("mur modifié à la main : refus s'il borde la pièce ou s'y trouve, pas s'il est ailleurs", () => {
    const m = murs(modeleVide(), [...CARRE, [[20, 20], [22, 20]]]);
    const occ = (k: number) => mursDuModele(m)[k]!.occurrence;
    const bord = cliquer(deplacer(m, [occ(0)], v3(0, 0.5, 0)).modele, 2, 2);
    expect(bord.modele).toBeUndefined();
    expect(bord.erreur).toContain("modifié à la main");
    expect(cliquer(deplacer(m, [occ(4)], v3(1, 0, 0)).modele, 2, 2).erreur).toBeNull();
    expect(cliquer(deplacer(m, [occ(4)], v3(-19, -18, 0)).modele, 2, 2).erreur).toContain("modifié à la main");
  });

  it("un mur que l'écran ne montre pas ne change pas la dalle", () => {
    const base = murs(modeleVide(), CARRE), cloison: Point[][] = [[[2, 0], [2, 4]]];
    const aire = (m: Modele) => surfaceDalle(cliquer(m, 4, 2).dalle!);
    // Cloison dessinée seulement dans la variante A, puis base affichée.
    const v = creerVariante(base, "A");
    if (!v.ok) throw new Error(v.erreur);
    const active = activerVariante(v.modele, v.id);
    if (!active.ok) throw new Error(active.erreur);
    const enA = suivreVariante(active.modele, murs(active.modele, cloison));
    expect(aire(enA)).toBeCloseTo(2.8 * 3.8, 6);
    const enBase = activerVariante(enA, null);
    if (!enBase.ok) throw new Error(enBase.erreur);
    expect(aire(enBase.modele)).toBeCloseTo(4.8 * 3.8, 6);
    // Cloison masquée, ou sur une balise masquée.
    const tout = murs(base, cloison), occ = mursDuModele(tout)[4]!.occurrence;
    expect(aire(tout)).toBeCloseTo(2.8 * 3.8, 6);
    expect(aire(masquerEntites(tout, [occ]).modele)).toBeCloseTo(4.8 * 3.8, 6);
    const baliser = (visible: boolean): Modele => {
      const m = modifierAnnotations(tout, (a) => { a.balises["b1"] = { id: "b1", nom: "Cloisons", couleur: "#888888", visible } as never; }).modele;
      return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ]: { ...m.racine.occurrences[occ]!, balise: "b1" } } } };
    };
    expect(aire(baliser(false))).toBeCloseTo(4.8 * 3.8, 6);
    expect(aire(baliser(true))).toBeCloseTo(2.8 * 3.8, 6);
    // Un mur du contour masqué ouvre la pièce ; un mur fermé masqué n'est pas lu non plus.
    expect(cliquer(masquerEntites(base, [mursDuModele(base)[0]!.occurrence]).modele, 2, 2).erreur).toContain("sans écart");
    const ferme = murs(base, [[[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]);
    expect(aire(masquerEntites(ferme, [mursDuModele(ferme)[4]!.occurrence]).modele)).toBeCloseTo(4.8 * 3.8, 6);
  });

  it("jonction de trois murs sans paire alignée : refus avec son motif", () => {
    const m = murs(modeleVide(), [...cotes([0, 0], [6, 0], [3, 5]), [[3, 5], [5, 9]], [[3, 5], [1, 9]]]);
    const r = cliquer(m, 3, 2);
    expect(r.modele).toBeUndefined();
    expect(r.erreur).toContain("jonction");
  });

  it("murs en biais, près et loin de l'origine : la cloison sépare toujours les deux pièces", () => {
    for (const [ox, oy] of [[0, 0], [2600, 1200]] as const) for (const angle of [0.1, 0.4, 0.7, 1.1, 2.3]) {
      const c = Math.cos(angle), s = Math.sin(angle);
      const t = ([x, y]: Point): Point => [ox + x * c - y * s, oy + x * s + y * c];
      const m = murs(modeleVide(), [...CARRE, [[2, 0], [2, 4]] as Point[]].map((w) => w.map(t)));
      for (const [vise, surface] of [[[1, 2], 1.8 * 3.8], [[4, 2], 2.8 * 3.8]] as const) {
        const r = cliquer(m, ...t(vise));
        expect(r.erreur).toBeNull();
        expect(surfaceDalle(r.dalle!)).toBeCloseTo(surface, 6);
      }
    }
  });
});
