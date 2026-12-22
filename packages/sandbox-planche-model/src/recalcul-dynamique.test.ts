/** (DC-0) Un composant dynamique se recalcule à sa nouvelle longueur, dans un autre composant comme sous l'outil Échelle. */
import { describe, expect, it } from "vitest";
import { boiteDefinition, compterRedessins, ecrireLongueurs, gesteNeuf, poserLongueurs, definirDynamique, definirParametre, estAvisDynamique, estComposantDynamique, PROFONDEUR_MAX, redessinerDynamique } from "./composants-dynamiques.js";
import { mettreAEchelleDynamique } from "./echelle-dynamique.js";
import { type ComposantDynamique, type Id, type Matrice4, type Modele, type Occurrence, appliquer, retourner } from "./geometrie-libre.js";
import { appliquerDeltaPlanche, canoniquePlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { nomenclaturesMetre } from "./metres-nomenclatures.js";
import { v3 } from "./vecteur.js";

const I: Matrice4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const en = (x: number, sx = 1): Matrice4 => [sx, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const occ = (id: Id, definition: Id, transformation: Matrice4 = I): Occurrence => ({ id, definition, transformation }) as Occurrence;
const O = v3(0, 0, 0);

/** Étagère de 2 m : une planche étirée à LenX et des montants tous les 0,50 m au plus. Le montant et la planche : 1 m et 0,1 m. */
function etagere(): Modele {
  const contexte = (x: number) => {
    const s = (i: number) => ({ id: `s${x}${i}`, position: v3(i & 1 ? x : 0, i & 2 ? 0.3 : 0, i & 4 ? 0.02 : 0) });
    const sommets = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [s(i).id, s(i)]));
    return { sommets, aretes: {}, faces: {}, courbes: {}, occurrences: {} };
  };
  const d = (id: Id, nom: string, contenu: unknown) => ({ id, nom, genre: "composant", contenu });
  const m = {
    racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { o1: occ("o1", "d3") } },
    definitions: {
      d1: d("d1", "Planche", contexte(1)),
      d2: d("d2", "Montant", contexte(0.1)),
      d3: d("d3", "Étagère", { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { o2: occ("o2", "d1"), o3: occ("o3", "d2") } }),
    },
    prochainId: 100,
  } as unknown as Modele;
  const dyn: ComposantDynamique = {
    parametres: [{ nom: "LenX", valeur: "2 m", option: { libelle: "Largeur" } }],
    regles: [
      { objet: "o2", attribut: "LenX", formule: "=LenX" },
      { objet: "o3", attribut: "Copies", formule: "=CEILING((LenX-0.1)/0.5,1)" },
      { objet: "o3", attribut: "X", formule: "=Copy*(LenX-0.1)/CEILING((LenX-0.1)/0.5,1)" },
    ],
  };
  const r = definirDynamique(m, "d3", dyn);
  expect(r.erreurs).toEqual([]);
  return r.modele;
}
const lu = (m: Modele, o: Occurrence) => {
  const b = boiteDefinition(m, o.definition)!;
  const d = m.definitions[o.definition]!;
  return { ech: Number(Math.hypot(o.transformation[0]!, o.transformation[4]!, o.transformation[8]!).toFixed(6)), taille: Number((b.max.x - b.min.x).toFixed(6)), objets: Object.keys(d.contenu.occurrences).length, nom: d.nom };
};
const poser = (m: Modele, ...os: Occurrence[]): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, ...Object.fromEntries(os.map((o) => [o.id, o])) } } });
/** Composant « nom » qui contient une instance de `enfant`, réglée par la règle LenX donnée. */
const parent = (m: Modele, id: Id, nom: string, enfant: Id, objet: Id, regles: ComposantDynamique["regles"], valeur = "2 m") => {
  const pose = { ...m, definitions: { ...m.definitions, [id]: { id, nom, genre: "composant", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { [objet]: occ(objet, enfant) } } } } } as Modele;
  return definirDynamique(pose, id, { parametres: [{ nom: "LenX", valeur }], regles });
};
const suivre = (objet: Id) => [{ objet, attribut: "LenX" as const, formule: "=LenX" }];

describe("composant dynamique placé dans un autre", () => {
  it("est recalculé à la longueur donnée par le parent, sur trois niveaux", () => {
    let m = etagere();
    m = { ...m, racine: { ...m.racine, occurrences: {} } };
    m = parent(m, "d10", "Meuble", "d3", "o10", suivre("o10")).modele;
    m = parent(m, "d11", "Pièce", "d10", "o11", suivre("o11")).modele;
    m = poser(m, occ("o12", "d11"));
    const r = definirParametre(m, "d11", "LenX", "6 m");
    expect(r.erreurs).toEqual([]);
    const meuble = r.modele.definitions["d11"]!.contenu.occurrences["o11"]!;
    expect(lu(r.modele, meuble)).toMatchObject({ ech: 1, taille: 6 });
    // Planche, montant et ses 12 copies.
    expect(lu(r.modele, r.modele.definitions[meuble.definition]!.contenu.occurrences["o10"]!)).toEqual({ ech: 1, taille: 6, objets: 14, nom: "Étagère" });
    expect(redessinerDynamique(r.modele, "d11").modele).toEqual(r.modele);
    // Retour à la taille de départ.
    const retour = definirParametre(r.modele, "d11", "LenX", "2 m").modele;
    expect(retour.definitions["d3"]).toEqual(m.definitions["d3"] && { ...m.definitions["d3"], contenu: retour.definitions["d3"]!.contenu, dynamique: retour.definitions["d3"]!.dynamique });
    expect(lu(retour, retour.definitions["d10"]!.contenu.occurrences["o10"]!)).toMatchObject({ taille: 2, objets: 6 });
  });

  it("ne change pas une étagère posée ailleurs : la sienne est détachée et nommée par sa dimension", () => {
    const m = parent(etagere(), "d10", "Meuble", "d3", "o10", suivre("o10"), "6 m").modele;
    const dedans = m.definitions["d10"]!.contenu.occurrences["o10"]!;
    expect(lu(m, m.racine.occurrences["o1"]!)).toEqual({ ech: 1, taille: 2, objets: 6, nom: "Étagère" });
    expect(lu(m, dedans)).toEqual({ ech: 1, taille: 6, objets: 14, nom: "Étagère 6,00 m" });
    const suite = definirParametre(m, "d10", "LenX", "4 m").modele;
    expect(suite.definitions["d10"]!.contenu.occurrences["o10"]!.definition).toBe(dedans.definition);
    expect(suite.definitions[dedans.definition]!.nom).toBe("Étagère 4,00 m");
  });

  it("donne sa définition à chaque taille de copie, partage les tailles égales et retire les inutiles", () => {
    const regles = [
      { objet: "o10", attribut: "Copies" as const, formule: "=N-1" },
      { objet: "o10", attribut: "LenX" as const, formule: "=IF(Copy<2,2,1+Copy)" },
      { objet: "o10", attribut: "Y" as const, formule: "=Copy" },
    ];
    const base = etagere();
    const p = { ...base, definitions: { ...base.definitions, d10: { id: "d10", nom: "Mur", genre: "composant", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { o10: occ("o10", "d3") } } } } } as Modele;
    const r = definirDynamique(poser(p, occ("o20", "d10")), "d10", { parametres: [{ nom: "N", valeur: "4" }], regles });
    expect(r.erreurs).toEqual([]);
    const tailles = (x: Modele) => Object.values(x.definitions["d10"]!.contenu.occurrences).map((o) => [lu(x, o).ech, lu(x, o).taille]);
    expect(tailles(r.modele)).toEqual([[1, 2], [1, 2], [1, 3], [1, 4]]);
    expect(Object.keys(r.modele.definitions)).toHaveLength(Object.keys(p.definitions).length + 2);
    expect(redessinerDynamique(r.modele, "d10").modele).toEqual(r.modele);
    const moins = definirParametre(r.modele, "d10", "N", "3").modele;
    expect(Object.keys(moins.definitions)).toHaveLength(Object.keys(p.definitions).length + 1);
    // L'étagère d'origine change : ses variantes la suivent.
    const d3 = r.modele.definitions["d3"]!.dynamique!;
    const serre = definirDynamique(r.modele, "d3", { ...d3, regles: d3.regles.map((x) => (x.attribut === "Copies" ? { ...x, formule: "=1" } : x)) }).modele;
    const apres = redessinerDynamique(serre, "d10").modele;
    expect(Object.values(apres.definitions["d10"]!.contenu.occurrences).map((o) => lu(apres, o).objets)).toEqual([3, 3, 3, 3]);
  });

  it("dit qu'il est étiré quand aucune option ne reçoit la longueur, et refuse une valeur hors de la liste", () => {
    const m = etagere();
    const sourd = definirDynamique(m, "d3", { ...m.definitions["d3"]!.dynamique!, parametres: [{ nom: "LenX", valeur: "=1+1" }] }).modele;
    const r = parent(sourd, "d10", "Meuble", "d3", "o10", suivre("o10"), "6 m");
    expect(r.erreurs.map((e) => [e.ou, e.cle, estAvisDynamique(e)])).toEqual([["Étagère.LenX", "etire", true]]);
    expect(lu(r.modele, r.modele.definitions["d10"]!.contenu.occurrences["o10"]!)).toMatchObject({ ech: 3, taille: 2 });
    const liste = definirDynamique(m, "d3", { ...m.definitions["d3"]!.dynamique!, parametres: [{ nom: "LenX", valeur: "2 m", option: { libelle: "Largeur", choix: [{ libelle: "Petite", valeur: "2 m" }, { libelle: "Grande", valeur: "3 m" }] } }] }).modele;
    const x = parent(liste, "d10", "Meuble", "d3", "o10", suivre("o10"), "6 m");
    expect(x.erreurs.map((e) => [e.cle, e.args["valeurs"]])).toEqual([["longueur-choix", "Petite, Grande"]]);
    expect(lu(x.modele, x.modele.definitions["d10"]!.contenu.occurrences["o10"]!)).toMatchObject({ ech: 1, taille: 2 });
    expect(parent(liste, "d10", "Meuble", "d3", "o10", suivre("o10"), "3 m").modele.definitions["d3"]).toBeDefined();
  });

  it("refuse une boucle, trop de niveaux et trop de redessins sans rien changer", () => {
    const m = etagere();
    const boucle = { ...m, definitions: { ...m.definitions, d3: { ...m.definitions["d3"]!, contenu: { ...m.definitions["d3"]!.contenu, occurrences: { ...m.definitions["d3"]!.contenu.occurrences, o9: occ("o9", "d3") } } } } } as Modele;
    const b = definirParametre(boucle, "d3", "LenX", "3 m");
    expect(b.modele).toBe(boucle);
    expect(b.erreurs[0]).toMatchObject({ cle: "boucle", args: { chaine: "Étagère > Étagère" } });
    let p = m;
    let enfant = "d3";
    for (let k = 0; k < PROFONDEUR_MAX; k++) {
      p = parent(p, `d2${k}`, `N${k}`, enfant, `o2${k}`, suivre(`o2${k}`)).modele;
      enfant = `d2${k}`;
    }
    const n = definirParametre(p, enfant, "LenX", "3 m");
    expect(n.modele).toBe(p);
    expect(n.erreurs[0]?.cle).toBe("profondeur");
    const nombreux = [0, 1, 2].reduce((x, k) => {
      const pose = { ...x.m, definitions: { ...x.m.definitions, [`d5${k}`]: { id: `d5${k}`, nom: `R${k}`, genre: "composant", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { [`o5${k}`]: occ(`o5${k}`, x.d) } } } } } as Modele;
      return { d: `d5${k}`, m: definirDynamique(pose, `d5${k}`, { parametres: [{ nom: "LenX", valeur: "2" }, { nom: "N", valeur: "0" }], regles: [{ objet: `o5${k}`, attribut: "Copies", formule: k ? "=59*(LenX>2)" : "=0" }, { objet: `o5${k}`, attribut: "LenX", formule: "=LenX+Copy/100" }] }).modele };
    }, { m, d: "d3" });
    const debut = performance.now();
    const t = definirParametre(nombreux.m, nombreux.d, "LenX", "3");
    expect(performance.now() - debut, "refus avant le premier recalcul").toBeLessThan(1500);
    // 1 composant, 60 du niveau suivant, 3 600 de chacun des deux derniers.
    expect(t.erreurs[0]).toMatchObject({ cle: "redessins", args: { n: "7261", max: "2000" } });
    expect(t.modele).toBe(nombreux.m);
  }, 60_000);
});

describe("ancien dessin : la place affichée est gardée", () => {
  const monde = (m: Modele, o: Occurrence) => {
    const b = boiteDefinition(m, o.definition)!;
    const [p, q] = [appliquer(o.transformation, b.min), appliquer(o.transformation, b.max)];
    return [p.x, q.x, p.y, q.y, p.z, q.z].map((v) => Number(v.toFixed(6)));
  };
  /** La même étagère, dessinée de −1 à 1 m autour de son origine. */
  const centree = (): Modele => {
    const m = etagere();
    const d3 = m.definitions["d3"]!;
    const occurrences = { ...d3.contenu.occurrences, o2: { ...d3.contenu.occurrences["o2"]!, transformation: en(-1, 2) } };
    const regles = [...d3.dynamique!.regles.map((r) => (r.attribut === "X" ? { ...r, formule: `${r.formule}-LenX/2` } : r)), { objet: "o2", attribut: "X" as const, formule: "=-LenX/2" }];
    return definirDynamique({ ...m, definitions: { ...m.definitions, d3: { ...d3, contenu: { ...d3.contenu, occurrences } } } } as Modele, "d3", { ...d3.dynamique!, regles }).modele;
  };
  it("composant à son origine, centré, en miroir ou tourné", () => {
    const tourne: Matrice4 = [0, -1, 0, 5, 3, 0, 0, 6, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const m0 of [etagere(), centree()]) {
      const a = poser(m0, occ("o1", "d3", en(0, 3)), occ("o4", "d3", en(10, -2)), occ("o5", "d3", en(20)), occ("o6", "d3", tourne));
      const r = redessinerDynamique(a, "d3");
      expect(r.erreurs.map((e) => e.cle)).toEqual(["taille-reprise", "taille-reprise"]);
      for (const id of ["o1", "o4", "o5", "o6"]) {
        expect(monde(r.modele, r.modele.racine.occurrences[id]!)).toEqual(monde(a, a.racine.occurrences[id]!));
        expect(lu(r.modele, r.modele.racine.occurrences[id]!).ech).toBe(1);
      }
      expect(redessinerDynamique(r.modele, "d3").modele).toEqual(r.modele);
      // Une seule instance : la définition change sur place.
      const seul = { ...a, racine: { ...a.racine, occurrences: { o1: a.racine.occurrences["o1"]! } } };
      const s = redessinerDynamique(seul, "d3").modele;
      expect(monde(s, s.racine.occurrences["o1"]!)).toEqual(monde(seul, seul.racine.occurrences["o1"]!));
    }
  });
  it("composant centré placé, étiré, dans un autre", () => {
    const m = centree();
    const pose = { ...m, definitions: { ...m.definitions, d10: { id: "d10", nom: "Meuble", genre: "composant", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { o10: occ("o10", "d3", en(4, 3)) } } } } } as Modele;
    const r = definirDynamique(pose, "d10", { parametres: [{ nom: "N", valeur: "1" }], regles: [{ objet: "o10", attribut: "Hidden", formule: "=0" }] });
    expect(r.erreurs.map((e) => e.cle)).toEqual(["taille-reprise"]);
    expect(monde(r.modele, r.modele.definitions["d10"]!.contenu.occurrences["o10"]!)).toEqual(monde(pose, occ("o10", "d3", en(4, 3))));
  });
  it("dit qu'un groupe étiré le contient", () => {
    const m = etagere();
    const g = { ...m, definitions: { ...m.definitions, d20: { id: "d20", nom: "Groupe", genre: "groupe", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { o20: occ("o20", "d3") } } } } } as unknown as Modele;
    expect(redessinerDynamique(poser(g, occ("o21", "d20", en(0, 3))), "d3").erreurs.map((e) => [e.ou, e.cle])).toEqual([["Groupe", "etire-contenu"]]);
    expect(redessinerDynamique(poser(g, occ("o21", "d20", en(5))), "d3").erreurs).toEqual([]);
  });
});

describe("compte des redessins avant le geste", () => {
  const empile = (copies: readonly string[]) => copies.reduce((x, formule, k) => {
    const pose = { ...x.m, definitions: { ...x.m.definitions, [`d5${k}`]: { id: `d5${k}`, nom: `R${k}`, genre: "composant", contenu: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: { [`o5${k}`]: occ(`o5${k}`, x.d) } } } } } as Modele;
    return { d: `d5${k}`, m: definirDynamique(pose, `d5${k}`, { parametres: [{ nom: "LenX", valeur: "2" }], regles: [{ objet: `o5${k}`, attribut: "Copies", formule }, { objet: `o5${k}`, attribut: "LenX", formule: "=LenX+Copy/100" }] }).modele };
  }, { m: etagere(), d: "d3" });
  const comparer = (m: Modele, d: string, v: number) => {
    const geste = gesteNeuf();
    const def = m.definitions[d]!;
    const attendu = compterRedessins(m, [{ definition: d, dyn: ecrireLongueurs(m, def.dynamique!, { LenX: v }), neuf: false }]);
    const r = poserLongueurs(m, d, { LenX: v }, geste);
    expect(attendu).toEqual({ n: geste.compte.n, complet: true });
    return { m: r.modele, n: attendu.n };
  };
  it("donne le nombre exact, copies neuves, reprises et partagées comprises", () => {
    for (const copies of [["=0"], ["=5"], ["=3", "=4"], ["=2", "=2", "=2"], ["=INT(LenX)", "=INT(LenX)"]]) {
      let { m, d } = empile(copies);
      const nombres: number[] = [];
      for (const v of [3, 4, 4, 2.5, 6]) {
        const x = comparer(m, d, v);
        m = x.m;
        nombres.push(x.n);
      }
      expect(Math.max(...nombres)).toBeGreaterThan(1);
      // Le composant du dessous est aussi posé seul : il est détaché, plus rien n'est repris.
      const sous = m.definitions[d]!.contenu.occurrences;
      const premier = Object.values(sous)[0]!.definition;
      comparer(poser(m, occ("o90", premier, en(30))), d, 7);
    }
  });
});

describe("outil Échelle sur un composant dynamique", () => {
  it("change la longueur et recalcule, l'ancrage gardé ; les autres copies ne bougent pas", () => {
    const m = poser(etagere(), occ("o4", "d3", en(10)));
    const r = mettreAEchelleDynamique(m, ["o4"], v3(12, 0, 0), v3(3, 1, 1));
    expect(r.avis).toEqual([]);
    const o4 = r.modele.racine.occurrences["o4"]!;
    expect(lu(r.modele, o4)).toEqual({ ech: 1, taille: 6, objets: 14, nom: "Étagère 6,00 m" });
    expect(o4.transformation[3]).toBeCloseTo(6);
    expect(r.modele.racine.occurrences["o1"]).toEqual(m.racine.occurrences["o1"]);
    expect(r.modele.definitions["d3"]).toBe(m.definitions["d3"]);
    // Le défaut relevé : 6 m saisis ensuite donnaient 21 m.
    const suite = definirParametre(r.modele, o4.definition, "LenX", "7 m").modele;
    expect(lu(suite, suite.racine.occurrences["o4"]!)).toMatchObject({ ech: 1, taille: 7, nom: "Étagère 7,00 m" });
  });

  it("en session, une copie seule prend aussi sa définition : celle d'origine garde sa taille pour qui annule", () => {
    const seul = mettreAEchelleDynamique(etagere(), ["o1"], O, v3(2, 1, 1));
    expect(seul.modele.racine.occurrences["o1"]!.definition).toBe("d3");
    const m = etagere();
    const r = mettreAEchelleDynamique(m, ["o1"], O, v3(2, 1, 1), { enSession: true });
    const o1 = r.modele.racine.occurrences["o1"]!;
    expect(o1.definition).not.toBe("d3");
    expect(r.modele.definitions["d3"]).toBe(m.definitions["d3"]);
    expect(lu(r.modele, o1)).toMatchObject({ ech: 1, taille: 4, nom: "Étagère 4,00 m" });
  });

  it("garde le miroir, et nomme l'axe étiré sans option", () => {
    const r = mettreAEchelleDynamique(etagere(), ["o1"], O, v3(-2, 1, 1));
    expect(r.modele.racine.occurrences["o1"]!.transformation[0]).toBe(-1);
    expect(lu(r.modele, r.modele.racine.occurrences["o1"]!)).toMatchObject({ taille: 4, nom: "Étagère" });
    const y = mettreAEchelleDynamique(etagere(), ["o1"], O, v3(2, 3, 1));
    expect(y.avis.map((a) => [a.ou, a.cle, a.args["attribut"]])).toEqual([["Étagère", "etire", "LenY"]]);
    expect(y.modele.racine.occurrences["o1"]!.transformation[0]).toBe(1);
    expect(y.modele.racine.occurrences["o1"]!.transformation[5]).toBe(3);
  });

  it("laisse un objet ordinaire et un simple retournement tels quels", () => {
    const m = etagere();
    expect(retourner(m, ["o1"], { origine: O, normale: v3(1, 0, 0) }).modele.definitions["d3"]).toBe(m.definitions["d3"]);
    const r = mettreAEchelleDynamique(m, ["o1"], O, v3(-1, 1, 1));
    expect(r.modele.definitions["d3"]).toBe(m.definitions["d3"]);
    expect(r.avis).toEqual([]);
  });
});

describe("dessin d'avant ce lot", () => {
  const ancien = () => poser(etagere(), occ("o1", "d3", en(0, 3)), occ("o4", "d3", en(10)));
  it("reprend la taille affichée à la prochaine modification, et le dit", () => {
    const m = ancien();
    const r = definirDynamique(m, "d3", { ...m.definitions["d3"]!.dynamique!, parametres: [...m.definitions["d3"]!.dynamique!.parametres, { nom: "Essence", valeur: "chene" }] });
    expect(r.erreurs.map((e) => [e.ou, e.message])).toEqual([["Étagère", "Taille affichée reprise : 6,00 m."]]);
    expect(lu(r.modele, r.modele.racine.occurrences["o1"]!)).toEqual({ ech: 1, taille: 6, objets: 14, nom: "Étagère 6,00 m" });
    expect(lu(r.modele, r.modele.racine.occurrences["o4"]!)).toEqual({ ech: 1, taille: 2, objets: 6, nom: "Étagère" });
    expect(r.modele.definitions[r.modele.racine.occurrences["o1"]!.definition]!.dynamique!.parametres).toHaveLength(2);
  });
  it("donne la priorité à la longueur saisie", () => {
    const r = definirParametre(ancien(), "d3", "LenX", "5 m");
    expect(r.erreurs).toEqual([]);
    for (const id of ["o1", "o4"]) expect(lu(r.modele, r.modele.racine.occurrences[id]!)).toMatchObject({ ech: 1, taille: 5, nom: "Étagère" });
  });
  it("relit les nouveaux champs et refuse leur forme fausse", () => {
    const d = { parametres: [], regles: [] };
    expect(estComposantDynamique({ ...d, nomme: { origine: "A", suffixe: "6,00 m" }, variante: { source: "d1", empreinte: "x" } })).toBe(true);
    expect(estComposantDynamique({ ...d, nomme: { origine: 1 } })).toBe(false);
    expect(estComposantDynamique({ ...d, variante: "d1" })).toBe(false);
  });
});

describe("après séparation d'une taille", () => {
  const depart = () => poser(etagere(), occ("o4", "d3", en(10)));
  const apres = () => mettreAEchelleDynamique(depart(), ["o4"], v3(10, 0, 0), v3(3, 1, 1)).modele;
  it("compte une ligne par taille dans la nomenclature, les pièces comprises", () => {
    const lignes = (m: Modele) => Object.fromEntries(nomenclaturesMetre(m, { portee: { portee: "tout" } }).composants.map((l) => [l.valeur, l.occurrences.length]));
    expect(lignes(depart())).toEqual({ Étagère: 2, Montant: 10, Planche: 2 });
    expect(lignes(apres())).toEqual({ Étagère: 1, "Étagère 6,00 m": 1, Montant: 18, Planche: 2 });
  });
  it("passe tel quel par une session partagée et par la relecture", () => {
    const delta = differencePlanche(depart(), apres());
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(delta)))).toBe(true);
    expect(canoniquePlanche(appliquerDeltaPlanche(depart(), delta!))).toEqual(canoniquePlanche(apres()));
    expect(lireModelePlanche(JSON.parse(JSON.stringify(apres())))).toEqual(JSON.parse(JSON.stringify(apres())));
  });
});
