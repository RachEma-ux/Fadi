/** F10, lot 1 : mesure survolée du Mètre (point 30 validé le 29.11.2026). */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, grouper, rotation, transformer } from "../geometrie-libre.js";
import { v3 } from "../vecteur.js";
import { boite, clicVers, echap, partie, survolVers, touche } from "./essais-modification.js";
import { machineMetre } from "./metre.js";
import { dessinHorsTout, horsTout } from "./mesure-survol.js";

/** Bureau 1,20 × 0,60 × 0,75 groupé, posé à l'origine ; tourné de 30° autour de z si demandé. */
function bureau(tourne = false): { m: Modele; occ: Id } {
  const b = boite(1.2, 0.6, 0.75);
  const ids = [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)];
  const g = grouper(b, ids, { nom: "Bureau" });
  const m = tourne ? transformer(g.modele, [g.occurrence], rotation(v3(0, 0, 0), v3(0, 0, 1), Math.PI / 6)).modele : g.modele;
  return { m, occ: g.occurrence };
}
const enMesure = (m: Modele) => partie(machineMetre, m).jouer(touche("Ctrl"), touche("Ctrl"));

describe("Mètre, mesure survolée (F10, lot 1)", () => {
  it("survol d'un objet en mode Mesure : « Hors-tout » 1,20 × 0,60 × 0,75 m, boîte bleue, trois étiquettes, rien de créé", () => {
    const { m } = bureau();
    const p = enMesure(m).jouer(survolVers(v3(0.6, 0.3, 0.75)));
    expect(p.etat.mode).toBe("mesure");
    expect(p.vue().mesures).toMatchObject({ libelle: "Hors-tout", valeur: "1.20 × 0.60 × 0.75 m" });
    const a = p.vue().apercu;
    expect(a.teinte).toBe("#2563eb");
    expect(a.lignes.length + (a.pointilles?.length ?? 0)).toBe(12);
    expect(a.pointilles).toHaveLength(3);
    expect((a.etiquettes ?? []).map((e) => e.texte).sort()).toEqual(["0.60 m", "0.75 m", "1.20 m"]);
    expect(p.operations).toEqual([]);
    expect(p.modele).toBe(m);
  });

  it("hors du mode Mesure, le survol garde l'aire de la face (comportement existant)", () => {
    const { m } = bureau();
    const p = partie(machineMetre, m).jouer(survolVers(v3(0.6, 0.3, 0.75)));
    expect(p.vue().mesures?.libelle).toBe("Aire");
    expect(p.vue().options).toBeUndefined();
  });

  it("survol d'une arête libre : « Longueur », en rouge", () => {
    const m = boite(1.2, 0.6, 0.75);
    const p = enMesure(m).jouer(survolVers(v3(0.6, 0, 0.75), v3(0, -1, 1)));
    expect(p.vue().mesures).toMatchObject({ libelle: "Longueur", valeur: "1.20 m" });
    expect(p.vue().apercu.teinte).toBe("#e0262b");
  });

  it("objet posé de biais : axes du modèle = emprise 1,34 × 1,12 ; axes de l'objet = 1,20 × 0,60 (option, sans raccourci)", () => {
    const { m } = bureau(true);
    const p = enMesure(m);
    expect(p.vue().options).toEqual([{ id: "axes", valeur: "modele", valeurs: [{ id: "modele", disponible: true }, { id: "objet", disponible: true }] }]);
    const dessus = v3(0.3, 0.45, 0.75);
    p.jouer(survolVers(dessus));
    const c30 = Math.cos(Math.PI / 6);
    const s30 = Math.sin(Math.PI / 6);
    const ex = (1.2 * c30 + 0.6 * s30).toFixed(2);
    const ey = (1.2 * s30 + 0.6 * c30).toFixed(2);
    expect(p.vue().mesures?.valeur).toBe(`${ex} × ${ey} × 0.75 m`);
    p.configurer("axes", "objet").jouer(survolVers(dessus));
    expect(p.vue().mesures?.valeur).toBe("1.20 × 0.60 × 0.75 m");
  });

  it("clic sur l'objet : la mesure reste affichée en survolant le vide ; Échap l'efface ; un clic sur un sommet lance la mesure point à point", () => {
    const { m } = bureau();
    const p = enMesure(m).jouer(survolVers(v3(0.6, 0.3, 0.75)), clicVers(v3(0.6, 0.3, 0.75)));
    expect(p.etat.etape).toBe(1);
    p.jouer(survolVers(v3(5, 5, 0)));
    expect(p.vue().mesures).toMatchObject({ libelle: "Hors-tout", valeur: "1.20 × 0.60 × 0.75 m" });
    p.jouer(echap);
    expect(p.vue().mesures?.libelle).toBe("Mesures");
    expect(p.vue().apercu.lignes).toHaveLength(0);
    p.jouer(survolVers(v3(0, 0, 0)), clicVers(v3(0, 0, 0)));
    expect(p.etat.etape).toBe(2);
  });

  it("horsTout et dessinHorsTout : coins, dimensions, arêtes cachées issues du coin le plus éloigné", () => {
    const { m, occ } = bureau();
    const h = horsTout(m, [occ], "modele")!;
    expect(h.dimensions.map((d) => +d.toFixed(6))).toEqual([1.2, 0.6, 0.75]);
    const d = dessinHorsTout(h, v3(-1, -1, -1));
    expect(d.vues).toHaveLength(9);
    for (const [a, b] of d.cachees) expect([a, b].some((q) => q.x === 0 && q.y === 0 && q.z === 0)).toBe(true);
    expect(d.etiquettes.map((e) => e.axe).sort()).toEqual([0, 1, 2]);
    expect(horsTout(m, ["inconnu"], "modele")).toBeNull();
  });
});
