/** PL1-183 : l'Échelle suit les axes propres d'un groupe ou d'un composant tourné, retourné ou déjà étiré. */
import { describe, expect, it } from "vitest";
import { type Id, type Matrice4, type Modele, ERREUR_AXES_OBJET, IDENTITE, appliquer, composer, copier, echelle, grouper, miroir, rotation, transformer, translation } from "../geometrie-libre.js";
import { lireGesteScript, rejouerGesteScript } from "../rejouer-geste-script.js";
import { type Vec3, dist, dot, normalize, sub, v3 } from "../vecteur.js";
import { machineEchelle } from "./echelle.js";
import { boite, clicVers, partie, saisie, survolVers, toutSelectionner } from "./essais-modification.js";
import type { ContexteOutil, EvenementOutil } from "./machine.js";
import { horsTout } from "./mesure-survol.js";

const Z = v3(0, 0, 1), DEPUIS = v3(1, 1, 1);
const rad = (d: number) => (d * Math.PI) / 180;
const tourne = (d: number, v: Vec3 = v3(1, 2, 0.5)) => composer(translation(v), rotation(v3(0, 0, 0), Z, rad(d)));
/** Boîte 4 × 3 × 2 en composant, posée par `M`. */
function objet(M: Matrice4 = IDENTITE): { m: Modele; id: Id } {
  const b = boite(4, 3, 2), g = grouper(b, toutSelectionner(b), { genre: "composant", nom: "Boîte" });
  return { m: transformer(g.modele, [g.occurrence], M).modele, id: g.occurrence };
}
const matrice = (m: Modele, id: Id) => m.racine.occurrences[id]!.transformation;
const coin = (m: Modele, id: Id, i: number, j: number, k: number) => appliquer(matrice(m, id), v3(4 * i, 3 * j, 2 * k));
const cotes = (m: Modele, id: Id) => horsTout(m, [id], "objet")!.dimensions;
const attendre = (m: Modele, id: Id, d: readonly number[]) => cotes(m, id).forEach((x, k) => expect(x).toBeCloseTo(d[k]!, 9));
/** Angles droits gardés : l'objet n'est pas devenu oblique. */
const droit = (m: Modele, id: Id) => {
  const o = coin(m, id, 0, 0, 0), a = [coin(m, id, 1, 0, 0), coin(m, id, 0, 1, 0), coin(m, id, 0, 0, 1)].map((p) => normalize(sub(p, o))) as [Vec3, Vec3, Vec3];
  for (const [x, y] of [[0, 1], [0, 2], [1, 2]] as const) expect(Math.abs(dot(a[x], a[y]))).toBeLessThan(1e-9);
};
/** Centre de la face x = 4 de l'objet, et une visée qui y arrive sans passer par une autre poignée. */
const faceX = (m: Modele, id: Id) => coin(m, id, 1, 0.5, 0.5);
const visee = (m: Modele, id: Id) => sub(faceX(m, id), coin(m, id, 0.1, 0.35, 0.2));

describe("Échelle sur les axes de l'objet (PL1-183)", () => {
  it.each([
    ["droit", IDENTITE],
    ["tourné de 30°", tourne(30)],
    ["tourné de 30° puis basculé", composer(rotation(v3(0, 0, 0), normalize(v3(1, 1, 0)), rad(40)), tourne(30))],
    ["en miroir", composer(tourne(30), miroir(v3(0, 0, 0), v3(1, 0, 0)))],
  ])("objet %s : « 6m » sur la face x donne 6 × 3 × 2, la face opposée ne bouge pas", (_, M) => {
    const { m, id } = objet(M), p = partie(machineEchelle, m, [id]);
    expect(p.vue().options?.[0]?.valeur).toBe("objet");
    p.jouer(clicVers(faceX(m, id), visee(m, id)));
    expect(p.etat.etape).toBe(2);
    p.jouer(saisie("6m"));
    attendre(p.modele, id, [6, 3, 2]);
    droit(p.modele, id);
    for (const [j, k] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) expect(dist(coin(p.modele, id, 0, j, k), coin(m, id, 0, j, k))).toBeLessThan(1e-9);
    // Le côté tiré part dans le bon sens, de 2 m le long de l'axe de l'objet.
    const u = normalize(sub(coin(m, id, 1, 0, 0), coin(m, id, 0, 0, 0)));
    expect(dot(sub(coin(p.modele, id, 1, 0, 0), coin(m, id, 1, 0, 0)), u)).toBeCloseTo(2, 9);
    expect(p.historique).toHaveLength(2);
  });

  it("objet déjà étiré de façon inégale : la mesure tapée est la longueur vraie, les autres côtés restent", () => {
    const { m, id } = objet(composer(tourne(30), echelle(v3(0, 0, 0), v3(1.5, 0.5, 2))));
    attendre(m, id, [6, 1.5, 4]);
    const p = partie(machineEchelle, m, [id]).jouer(clicVers(faceX(m, id), visee(m, id)), saisie("5m"));
    attendre(p.modele, id, [5, 1.5, 4]);
    droit(p.modele, id);
  });

  it("composant posé trois fois avec des rotations différentes : seule la copie choisie change", () => {
    const { m, id } = objet(tourne(30));
    let r = copier(m, [id], v3(20, 0, 0), { copies: 2 }).modele;
    const [b, c] = Object.keys(r.racine.occurrences).filter((x) => x !== id) as [Id, Id];
    r = transformer(r, [b], rotation(coin(r, b, 0, 0, 0), Z, rad(45))).modele;
    r = transformer(r, [c], rotation(coin(r, c, 0, 0, 0), Z, rad(-100))).modele;
    for (const x of [id, b, c]) {
      const p = partie(machineEchelle, r, [x]).jouer(clicVers(faceX(r, x), visee(r, x)), saisie("6m"));
      attendre(p.modele, x, [6, 3, 2]);
      for (const y of [id, b, c]) if (y !== x) expect(matrice(p.modele, y)).toEqual(matrice(r, y));
      expect(p.modele.definitions).toEqual(r.definitions);
    }
  });

  it("au curseur : la poignée suit l'axe de l'objet ; l'aperçu montre la boîte tournée", () => {
    const { m, id } = objet(tourne(30)), p = partie(machineEchelle, m, [id]);
    const lignes = p.vue().apercu.lignes;
    for (const q of [coin(m, id, 0, 0, 0), coin(m, id, 1, 1, 1)]) expect(lignes.flat().some((x) => dist(x, q) < 1e-9)).toBe(true);
    const u = normalize(sub(coin(m, id, 1, 0, 0), coin(m, id, 0, 0, 0))), f = faceX(m, id), but = v3(f.x + 2 * u.x, f.y + 2 * u.y, f.z);
    p.jouer(clicVers(f, visee(m, id)), survolVers(but, Z));
    expect(p.vue().mesures?.valeur).toBe("1.50");
    p.jouer(clicVers(but, Z));
    attendre(p.modele, id, [6, 3, 2]);
    // Correction après coup, sur le même axe.
    p.jouer(saisie("2"));
    attendre(p.modele, id, [8, 3, 2]);
    droit(p.modele, id);
    expect(p.historique).toHaveLength(2);
  });

  it("Alt passe au repère Monde, la consigne le dit ; une nouvelle sélection retrouve Objet", () => {
    const { m, id } = objet(tourne(30)), r = copier(m, [id], v3(20, 0, 0), { copies: 1 }).modele;
    const autre = Object.keys(r.racine.occurrences).find((x) => x !== id)!;
    const p = partie(machineEchelle, r, [id]);
    expect(p.vue().consigne).toContain("Alt = Repère : objet. | Ctrl");
    expect(p.vue().consigne).toContain("Maj = Échelle uniforme.");
    p.seule("Alt");
    expect(p.vue().consigne).toContain("Alt = Repère : monde.");
    expect(p.vue().bascule).toEqual({ active: true, texte: "Repère : monde." });
    p.selection = [autre];
    expect(p.vue().consigne).toContain("Alt = Repère : objet.");
    expect(p.vue().options?.[0]?.valeur).toBe("objet");
    p.selection = [id, autre];
    expect(p.vue().options?.[0]).toMatchObject({ valeur: "monde", valeurs: [{ id: "objet", disponible: false }, { id: "monde" }, { id: "piece" }] });
    expect(p.vue().consigne).not.toContain("Alt =");
    expect(p.vue().bascule).toBeUndefined();
    p.seule("Alt");
    expect(p.vue().erreur).toBe(ERREUR_AXES_OBJET);
  });

  it("plusieurs objets : boîte du modèle, comme avant", () => {
    const { m, id } = objet(tourne(30)), r = copier(m, [id], v3(0, 20, 0), { copies: 1 }).modele, ids = Object.keys(r.racine.occurrences);
    const p = partie(machineEchelle, r, ids), pts = p.vue().apercu.lignes.flat(), xs = pts.map((q) => q.x), h = horsTout(r, [id], "modele")!;
    // Croix des poignées : 3 % de la plus grande dimension au-delà de la boîte.
    expect(Math.min(...xs)).toBeGreaterThan(Math.min(...h.coins.map((q) => q.x)) - 1);
    p.jouer(clicVers(v3(Math.max(...h.coins.map((q) => q.x)), Math.max(...h.coins.map((q) => q.y)) + 20, h.coins[7]!.z), DEPUIS), saisie("2"));
    for (const x of ids) attendre(p.modele, x, [8, 6, 4]);
  });

  it("une poignée tenue est lâchée quand le repère change, sans rien modifier", () => {
    const { m, id } = objet(tourne(30)), p = partie(machineEchelle, m, [id]).jouer(clicVers(faceX(m, id), visee(m, id)));
    p.seule("Alt");
    expect(p.etat.etape).toBe(1);
    expect(p.modele).toBe(m);
  });

  it("geste rejoué sur une copie tournée autrement : même agrandissement, même ancrage", () => {
    const { m, id } = objet(tourne(30)), p0 = partie(machineEchelle, m, [id]).jouer(clicVers(faceX(m, id), visee(m, id)));
    const t = machineEchelle.traiter(p0.etat, saisie("6m"), p0.ctx());
    expect(t.operationRejouable).toMatchObject({ genre: "echelle", axes: "objet" });
    const geste = lireGesteScript(JSON.parse(JSON.stringify(t.operationRejouable)), 100)!;
    const r = copier(m, [id], v3(20, 0, 0), { copies: 1 }).modele, b = Object.keys(r.racine.occurrences).find((x) => x !== id)!;
    const q = transformer(r, [b], rotation(coin(r, b, 0, 0, 0), Z, rad(77))).modele, fait = rejouerGesteScript(q, geste, [b], undefined, undefined);
    if (!fait.ok) throw new Error("rejeu refusé");
    attendre(fait.resultat.modele, b, [6, 3, 2]);
    expect(dist(coin(fait.resultat.modele, b, 0, 1, 1), coin(q, b, 0, 1, 1))).toBeLessThan(1e-9);
  });
});

describe("Échelle dans un groupe ouvert et tourné (PL1-183)", () => {
  // Groupe tourné de 30° et étiré : 6 × 3 × 2 dans ses axes.
  const ouvert = () => {
    const { m, id } = objet(composer(tourne(30), echelle(v3(0, 0, 0), v3(1.5, 1, 1)))), contenu = m.definitions[m.racine.occurrences[id]!.definition]!.contenu;
    return { m, id, ids: [...Object.keys(contenu.aretes), ...Object.keys(contenu.faces)] };
  };
  const jouer = (ctx: ContexteOutil, evs: readonly EvenementOutil[]) => {
    let etat = machineEchelle.initial(), modele = ctx.modele;
    for (const ev of evs) {
      const t = machineEchelle.traiter(etat, ev, { ...ctx, modele });
      etat = t.etat;
      modele = t.modele ?? modele;
    }
    return { etat, modele };
  };

  it("la boîte suit les axes du groupe et « 9m » agit sur l'axe montré, en longueur vraie", () => {
    const { m, id, ids } = ouvert(), ctx: ContexteOutil = { modele: m, selection: ids, separateurDecimal: ".", dans: id, chemin: [id] };
    const v = machineEchelle.vue(machineEchelle.initial(), ctx);
    for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) expect(v.apercu.lignes.flat().some((q) => dist(q, coin(m, id, i, j, k)) < 1e-9)).toBe(true);
    // Une autre copie du composant, aux mêmes identifiants, n'agrandit pas la boîte.
    const deux = copier(m, [id], v3(50, 0, 0), { copies: 1 }).modele;
    expect(machineEchelle.vue(machineEchelle.initial(), { ...ctx, modele: deux }).apercu.lignes).toEqual(v.apercu.lignes);
    expect(v.options?.[0]).toMatchObject({ valeur: "groupe", valeurs: [{ id: "objet", disponible: false }, { id: "groupe" }, { id: "piece" }] });
    const r = jouer(ctx, [clicVers(faceX(m, id), visee(m, id)), saisie("9m")]);
    attendre(r.modele, id, [9, 3, 2]);
    // L'origine du groupe et la face opposée ne bougent pas.
    expect(matrice(r.modele, id)).toEqual(matrice(m, id));
    expect(horsTout(r.modele, [id], "objet")!.coins[0]).toEqual(horsTout(m, [id], "objet")!.coins[0]);
  });

  it("au curseur, la poignée suit l'axe du groupe", () => {
    const { m, id, ids } = ouvert(), ctx: ContexteOutil = { modele: m, selection: ids, separateurDecimal: ".", dans: id, chemin: [id] };
    const f = faceX(m, id), u = normalize(sub(coin(m, id, 1, 0, 0), coin(m, id, 0, 0, 0))), but = v3(f.x + 3 * u.x, f.y + 3 * u.y, f.z);
    attendre(jouer(ctx, [clicVers(f, visee(m, id)), clicVers(but, Z)]).modele, id, [9, 3, 2]);
  });
});
