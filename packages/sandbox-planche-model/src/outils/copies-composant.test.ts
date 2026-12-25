/** Un composant ouvert, posé plusieurs fois : un outil ne lit que ce qui est choisi dans la copie ouverte, pas dans les autres. */
import { describe, expect, it } from "vitest";
import { type Id, ajouterRectangle, contexte, copier, grouper, matriceChemin, modeleVide, appliquer, rotation, transformer } from "../geometrie-libre.js";
import { type Vec3, dist, v3 } from "../vecteur.js";
import { boite, clicVers, touche, toutSelectionner } from "./essais-modification.js";
import type { ContexteOutil, EvenementOutil, MachineOutil } from "./machine.js";
import { machineDeplacer } from "./deplacer.js";
import { machineRetourner } from "./retourner.js";
import { machineSuivezMoi } from "./suivez-moi.js";

const jouer = <E>(o: MachineOutil<E>, ctx: ContexteOutil, evs: readonly EvenementOutil[]) => {
  let etat = o.initial(), modele = ctx.modele;
  for (const ev of evs) {
    const t = o.traiter(etat, ev, { ...ctx, modele });
    etat = t.etat;
    modele = t.modele ?? modele;
  }
  return { etat, modele };
};
/** Boîte 4 × 3 × 2 en composant, posée en 0 et en (20 ; 10 ; 5), la seconde tournée de 90°. */
function scene() {
  const b = boite(4, 3, 2), g = grouper(b, toutSelectionner(b), { genre: "composant", nom: "Pièce" }), a = g.occurrence;
  let m = copier(g.modele, [a], v3(20, 10, 5), { copies: 1 }).modele;
  const c = Object.keys(m.racine.occurrences).find((x) => x !== a)!;
  m = transformer(m, [c], rotation(v3(20, 10, 5), v3(0, 0, 1), Math.PI / 2)).modele;
  const d = m.definitions[m.racine.occurrences[a]!.definition]!.contenu;
  return { m, a, c, ids: [...Object.keys(d.aretes), ...Object.keys(d.faces)] };
}
const coins = (m: ReturnType<typeof scene>["m"], id: Id): Vec3[] => {
  const M = matriceChemin(m, [id])!, d = m.definitions[m.racine.occurrences[id]!.definition]!;
  return Object.values(d.contenu.sommets).map((s) => appliquer(M, s.position));
};
const memes = (x: readonly Vec3[], y: readonly Vec3[]) => x.length === y.length && x.every((p) => y.some((q) => dist(p, q) < 1e-7));

describe("composant ouvert posé deux fois", () => {
  it("Retourner : les plans passent par le centre de la copie ouverte, la pièce symétrique ne bouge pas", () => {
    const s = scene();
    for (const id of [s.a, s.c]) {
      const ctx: ContexteOutil = { modele: s.m, selection: s.ids, separateurDecimal: ".", dans: id, chemin: [id] };
      for (const t of ["FlecheDroite", "FlecheGauche", "FlecheHaut"] as const) expect(memes(coins(jouer(machineRetourner, ctx, [touche(t)]).modele, id), coins(s.m, id))).toBe(true);
    }
  });

  it("Déplacer : les poignées de rotation entourent l'objet de la copie ouverte", () => {
    const s = scene(), g = grouper(s.m, s.ids, { dans: s.a }), copies = [s.a, s.c];
    for (const id of copies) {
      const ctx: ContexteOutil = { modele: g.modele, selection: [g.occurrence], separateurDecimal: ".", dans: id, chemin: [id] };
      const pts = machineDeplacer.vue(machineDeplacer.initial(), ctx).apercu.lignes.flat(), c = coins(s.m, id);
      expect(pts.length).toBeGreaterThan(0);
      for (const k of ["x", "y", "z"] as const) {
        expect(Math.min(...pts.map((p) => p[k]))).toBeGreaterThan(Math.min(...c.map((p) => p[k])) - 0.5);
        expect(Math.max(...pts.map((p) => p[k]))).toBeLessThan(Math.max(...c.map((p) => p[k])) + 0.5);
      }
    }
  });

  it("Suivez-moi : l'axe de révolution gardé après le profil consommé est celui de la copie ouverte", () => {
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele, g = grouper(r, toutSelectionner(r), { genre: "composant", nom: "Profil" }), a = g.occurrence;
    const m = copier(g.modele, [a], v3(20, 10, 5), { copies: 1 }).modele;
    for (const id of Object.keys(m.racine.occurrences)) {
      const M = matriceChemin(m, [id])!, c = contexte(m, id);
      const bord = Object.values(c.aretes).find((e) => [e.a, e.b].every((s) => Math.abs(c.sommets[s]!.position.x) < 1e-9))!;
      const ctx: ContexteOutil = { modele: m, selection: [bord.id], separateurDecimal: ".", dans: id, chemin: [id] };
      const depart = machineSuivezMoi.configurer!(machineSuivezMoi.initial(), "methode", "revolution", ctx).etat;
      const { etat } = machineSuivezMoi.traiter(depart, clicVers(appliquer(M, v3(2, 1.5, 0))), ctx);
      expect(etat.erreur).toBeNull();
      expect(etat.axeClique?.b).toBeTruthy();
      expect(memes([etat.axeClique!.a, etat.axeClique!.b!], [bord.a, bord.b].map((s) => appliquer(M, c.sommets[s]!.position)))).toBe(true);
    }
  });
});
