/** Calques animés déclarés dans la Planche : une balise, des objets, une scène ; rien n'est ajouté sans déclaration. */
import { describe, expect, it } from "vitest";
import { type Modele, ajouterRectangle, baliserOccurrences, creerGroupeDepuisFaces, effacerEntites, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { accepterPlanDeVol, planDeVolDe } from "./plan-de-vol.js";
import { calquesDuModele, preparerCalquesC2 } from "./presentation-calques.js";
import { cleDuPlan, estReglagesPresentation, reglagesPresentationDe, reglerCalquesAnimes } from "./presentation.js";
import { presentationSansPosition } from "./presentation-sans-position.js";
import { lireSceneLecteur } from "./lecteur-presentation.js";
import { decomposerGlb, glbDeScene, lireAccesseurs, preparerScenePresentation } from "./scene-presentation.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { v3 } from "./vecteur.js";

const plans = [
  { nature: "arrivee" as const, position: v3(9, 2, 4), cible: v3(0, 0, 0), duree: 1 },
  { nature: "entree" as const, position: v3(1, 9, 3), cible: v3(0, 0, 0), duree: 1 },
  { nature: "ensemble" as const, position: v3(9, 9, 5), cible: v3(0, 0, 0), duree: 1 },
];
const ajouterBalise = (m: Modele, { nom }: { nom: string }) => {
  const balise = `b-${nom.split(" ")[0]}`;
  return { modele: modifierAnnotations(m, (a) => { a.balises[balise] = { id: balise, nom, couleur: "#888888", visible: true }; }).modele, balise };
};
const [arrivee, entree] = plans.map(cleDuPlan) as [string, string];
/** Deux objets de balise « Étage », un de balise « Toiture », un sans balise ; trois plans acceptés. */
function maison() {
  let m: Modele = modeleVide();
  const objets = [0, 3, 6, 9].map((x) => {
    const g = creerGroupeDepuisFaces(m, [[[v3(x, 0, 0), v3(x + 1, 0, 0), v3(x + 1, 1, 0), v3(x, 1, 0)]]], { nom: `Objet ${x}`, tolerance: 1e-6 });
    m = g.modele;
    return g.occurrence;
  });
  const balise = (nom: string, liste: string[]) => {
    const b = ajouterBalise(m, { nom });
    m = baliserOccurrences(b.modele, liste, b.balise).modele;
    return b.balise;
  };
  const etage = balise("Étage secret", objets.slice(0, 2)), toiture = balise("Toiture", [objets[2]!]);
  return { m: accepterPlanDeVol(m, { plans, champDeVision: 50 }), objets, etage, toiture };
}
const calque = (balise: string, fin = 3, montree = true) => ({ balise, montree, debut: 0, fin });

describe("calques animés de la présentation", () => {
  it("se règlent par plan, dans l'ordre, et refusent balise absente, doublon ou décalage hors bornes", () => {
    const { m, etage, toiture } = maison();
    const r = reglerCalquesAnimes(m, entree, [calque(etage), calque(toiture, 0, false)])!;
    expect(reglagesPresentationDe(r).calques).toEqual({ [entree]: [calque(etage), calque(toiture, 0, false)] });
    expect(planDeVolDe(r)).toEqual(planDeVolDe(m));
    expect(r.racine).toEqual(m.racine);
    expect(reglerCalquesAnimes(m, entree, [calque("absente")])).toBeNull();
    // Purgée après son réglage : les autres se changent encore, mais elle ne s'ajoute pas à un autre plan.
    const purge = { ...r, annotations: { ...r.annotations!, balises: Object.fromEntries(Object.entries(r.annotations!.balises!).filter(([id]) => id !== toiture)) } };
    expect(reglerCalquesAnimes(purge, entree, [calque(etage, 3), calque(toiture, 0, false)])).not.toBeNull();
    expect(reglerCalquesAnimes(purge, "ensemble", [calque(toiture)])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage), calque(etage)])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage, 10001)])).toBeNull();
    expect(reglerCalquesAnimes(m, entree, [calque(etage, NaN)])).toBeNull();
    expect(reglerCalquesAnimes(r, entree, [])!.annotations?.presentation).toBeUndefined();
    expect(estReglagesPresentation({ calques: { a: [calque("b1")] } })).toBe(true);
    expect(estReglagesPresentation({ calques: { a: [{ balise: "b1" }] } })).toBe(false);
  });

  it("ne lisent que la base et la variante active : un objet retiré par la variante ne porte plus de calque", () => {
    const { m, objets, etage, toiture } = maison();
    const r = reglerCalquesAnimes(m, entree, [calque(etage), calque(toiture)])!;
    const a = creerVariante(r, "A");
    if (!a.ok) throw new Error("variante");
    const enA = suivreVariante(a.modele, effacerEntites(a.modele, [objets[0]!, objets[2]!]).modele);
    expect([...calquesDuModele(enA)!.occurrences]).toEqual([[objets[1], "c1"]]);
    const base = activerVariante(enA, null);
    if (!base.ok) throw new Error("base");
    expect([...calquesDuModele(base.modele)!.occurrences.keys()].sort()).toEqual([...objets.slice(0, 3)].sort());
  });

  it("donnent à la scène des identifiants neutres : tous les objets de la balise, sans son nom", () => {
    const { m, objets, etage, toiture } = maison();
    const r = reglerCalquesAnimes(m, entree, [calque(etage), calque(toiture, 5, false)])!;
    expect(calquesDuModele(r)).toEqual({
      animation: { calques: [{ id: "c1", locaux: [] }, { id: "c2", locaux: [] }], chapitres: [{ clePlan: entree, calques: [
        { calqueId: "c1", visible: true, decalageDebutM: 0, decalageFinM: 3 },
        // Cachée : ses décalages ne sortent pas.
        { calqueId: "c2", visible: false, decalageDebutM: 0, decalageFinM: 0 },
      ] }] },
      occurrences: new Map([[objets[0], "c1"], [objets[1], "c1"], [objets[2], "c2"]]),
    });
    const s = preparerScenePresentation(r);
    for (const v of [s.complete, s.allegee]) {
      expect(lireSceneLecteur(v.json)?.animationCalquesC2).toEqual(calquesDuModele(r)!.animation);
      expect(JSON.stringify(v.json)).not.toMatch(/secret/);
      expect(JSON.stringify(v.json).match(/"calquePresentation":"c1"/g)).toMatchObject({ length: 2 });
    }
  });

  it("sans calque jouable, la scène ne change pas d'un octet", () => {
    const { m, etage } = maison();
    const avant = glbDeScene(preparerScenePresentation(m).complete);
    const retires = reglerCalquesAnimes(reglerCalquesAnimes(m, arrivee, [calque(etage)])!, arrivee, [])!;
    const autrePlan = reglerCalquesAnimes(m, "local:absent", [calque(etage)])!;
    const { modele: sansObjet, balise } = ajouterBalise(m, { nom: "Vide" });
    for (const x of [retires, autrePlan, reglerCalquesAnimes(sansObjet, arrivee, [calque(balise)])!]) expect(glbDeScene(preparerScenePresentation(x).complete)).toEqual(avant);
  });

  it("restent dans la copie sans position, avec leurs seuls décalages ; un identifiant inconnu est retiré", () => {
    const { m, etage } = maison();
    const s = preparerScenePresentation(reglerCalquesAnimes(m, entree, [calque(etage)])!);
    const publie = (complete: Uint8Array) => presentationSansPosition({ nom: "Essai", scenes: { complete, allegee: glbDeScene(s.allegee) }, ambiance: {}, sons: {} } as never);
    const copie = publie(glbDeScene(s.complete));
    if (!copie.ok) throw new Error(copie.motif);
    const texte = new TextDecoder().decode(copie.scenes.complete);
    expect(texte).toMatch(/"calquePresentation":"c1"/);
    expect(texte).toMatch(/"decalageFinM":3/);
    const force = structuredClone(s.complete);
    (force.json as { nodes: { extras?: { fadi?: { calquePresentation?: string } } }[] }).nodes.forEach((n) => { if (n.extras?.fadi?.calquePresentation) n.extras.fadi.calquePresentation = "texte libre"; });
    const net = publie(glbDeScene(force));
    if (!net.ok) throw new Error(net.motif);
    expect(new TextDecoder().decode(net.scenes.complete)).not.toMatch(/texte libre|animationCalquesC2/);
  });

  it("deux plans de même clé jouent le même chapitre", () => {
    const { m, etage } = maison();
    const double = accepterPlanDeVol(m, { plans: [...plans, plans[2]!], champDeVision: 50 });
    const s = lireSceneLecteur(preparerScenePresentation(reglerCalquesAnimes(double, cleDuPlan(plans[2]!), [calque(etage)])!).complete.json)!;
    const poses = preparerCalquesC2(s, new Set(["c1"]), s.animationCalquesC2!.chapitres)!;
    expect(s.plans.map((p) => poses((p.debut + p.fin) / 2, true))).toEqual([[], [], ...[0, 1].map(() => [{ calqueId: "c1", visible: true, decalageM: 3 }])]);
  });

  it("un objet levé ou caché laisse voir les faces qu'il touchait ; sans calque, elles restent retirées", () => {
    const { m: pile, etage } = empilee();
    const r = reglerCalquesAnimes(pile, entree, [calque(etage)])!;
    const z = (m: Modele, objet: string) => horizontales(m, objet).sort((a, b) => a - b);
    // Au repos, le contact à 3 m n'est vu de personne.
    expect([z(pile, "Rez"), z(pile, "Étage")]).toEqual([[0], [6]]);
    expect([z(r, "Rez"), z(r, "Étage")]).toEqual([[0, 3], [3, 6]]);
    // Rez et étage dans le même calque montent ensemble : leur contact reste caché.
    const ensemble = reglerCalquesAnimes(baliserOccurrences(pile, Object.keys(pile.racine.occurrences), etage).modele, entree, [calque(etage)])!;
    expect([z(ensemble, "Rez"), z(ensemble, "Étage")]).toEqual([[0], [6]]);
  });

  it("le sol dessiné sous un objet levé reste entier", () => {
    const { m: pile, rez } = empilee();
    const sol = ajouterRectangle(pile, v3(-5, -5, 0), v3(14, 0, 0), v3(0, 14, 0)).modele;
    const aire = (m: Modele) => aireLibre(m);
    expect(aire(sol)).toBeCloseTo(196 - 16, 1);
    expect(aire(reglerCalquesAnimes(sol, entree, [calque(rez)])!)).toBeCloseTo(196, 1);
  });

  it("l'étiquette d'un local suit le calque qui porte son sol, aussi dans la copie sans position", () => {
    const { m: pile, etage, rez } = empilee();
    const f = ajouterRectangle(pile, v3(1, 1, 6), v3(2, 0, 0), v3(0, 2, 0));
    const l = creerLocal(f.modele, Object.keys(f.modele.racine.faces).at(-1)!, { numero: "1", nom: "Terrasse" });
    if (!l.ok) throw new Error(l.erreur);
    const locaux = (b: string) => lireSceneLecteur(preparerScenePresentation(reglerCalquesAnimes(l.modele, entree, [calque(b)])!).complete.json)?.animationCalquesC2?.calques[0]!.locaux;
    expect(locaux(etage)).toEqual([l.id]);
    expect(locaux(rez)).toEqual([]);
    const s = preparerScenePresentation(reglerCalquesAnimes(l.modele, entree, [calque(etage)])!);
    const copie = presentationSansPosition({ nom: "Essai", scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) }, ambiance: {}, sons: {} } as never);
    if (!copie.ok) throw new Error(copie.motif);
    expect(lireSceneLecteur(decomposerGlb(copie.scenes.complete).json)?.animationCalquesC2?.calques[0]!.locaux).toEqual([l.id]);
  });
});

/** Deux volumes de 4 × 4 × 3 m posés l'un sur l'autre. */
function empilee() {
  let m: Modele = modeleVide();
  const bloc = (nom: string, z: number) => {
    const p = (x: number, y: number, h: number) => v3(4 * x, 4 * y, z + 3 * h);
    const g = creerGroupeDepuisFaces(m, [
      [[p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)]], [[p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]],
      [[p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)]], [[p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)]],
      [[p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1)]], [[p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1)]],
    ], { nom, tolerance: 1e-6 });
    const b = ajouterBalise(g.modele, { nom });
    m = baliserOccurrences(b.modele, [g.occurrence], b.balise).modele;
    return b.balise;
  };
  const rez = bloc("Rez", 0), etage = bloc("Étage", 3);
  return { m: accepterPlanDeVol(m, { plans, champDeVision: 50 }), rez, etage };
}
type Lu = { nodes: { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[] }[]; meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[] };
/** Triangles d'un nœud nommé, dans son repère et ceux de ses enfants (translations seules). */
function trianglesDe(m: Modele, nom: string): (readonly [number, number, number])[][] {
  const s = preparerScenePresentation(m).complete, j = s.json as unknown as Lu, t = lireAccesseurs(s);
  const sortie: (readonly [number, number, number])[][] = [];
  const voir = (i: number, d: readonly number[]) => {
    const n = j.nodes[i]!, e = n.translation ?? n.matrix?.slice(12, 15) ?? [0, 0, 0], o = d.map((x, k) => x + e[k]!);
    for (const pr of n.mesh === undefined ? [] : j.meshes[n.mesh]!.primitives) {
      const p = t[pr.attributes.POSITION]!, idx = t[pr.indices]!;
      for (let k = 0; k < idx.length; k += 3) sortie.push([0, 1, 2].map((q) => [0, 1, 2].map((a) => p[3 * idx[k + q]! + a]! + o[a]!) as unknown as readonly [number, number, number]));
    }
    n.children?.forEach((c) => voir(c, o));
  };
  j.nodes.forEach((n, i) => { if (n.name === nom && !j.nodes.some((x) => x.name === nom && x.children?.includes(i))) voir(i, [0, 0, 0]); });
  return sortie;
}
const horizontales = (m: Modele, nom: string) => [...new Set(trianglesDe(m, nom).filter((t) => t.every((p) => Math.abs(p[2] - t[0]![2]) < 1e-6)).map((t) => Math.round(t[0]![2] * 100) / 100))];
const aireLibre = (m: Modele) => trianglesDe(m, "Géométrie libre").reduce((s, [a, b, c]) => s + Math.abs((b![0] - a![0]) * (c![1] - a![1]) - (c![0] - a![0]) * (b![1] - a![1])) / 2, 0);
