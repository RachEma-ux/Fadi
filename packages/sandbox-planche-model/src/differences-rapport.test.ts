/**
 * Rapport des opérations (créés, supprimés, modifiés) : le calcul sans sérialisation complète du modèle rend exactement
 * le rapport de l'ancien calcul (texte JSON de chaque entrée, avant et après), recopié ici comme référence.
 */
import { describe, expect, it } from "vitest";
import {
  type Contexte, type Id, type Modele, type Resultat, ajouterRectangle, ajouterSegment, copier, deplacer, differencesPourTest,
  eclater, effacerArete, grouper, modeleVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau, tourner,
} from "./geometrie-libre.js";
import { empreinteMur, poserMurs, suivreMursDeplacesAvecOccurrences, type MurLu } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

type Rapport = Resultat["rapport"];
function aplatirReference(m: Modele): Map<Id, string> {
  const r = new Map<Id, string>();
  const ajouter = (c: Contexte): void => {
    for (const rec of [c.sommets, c.aretes, c.faces, c.courbes, c.occurrences]) {
      for (const [id, v] of Object.entries(rec)) r.set(id, JSON.stringify(v));
    }
  };
  ajouter(m.racine);
  for (const d of Object.values(m.definitions)) {
    r.set(d.id, JSON.stringify({ id: d.id, nom: d.nom, genre: d.genre }));
    ajouter(d.contenu);
  }
  const a = m.annotations;
  if (a) {
    for (const rec of [a.guides, a.cotes, a.textes, a.plansDeCoupe, a.materiaux, a.balises, a.scenes ?? {}, a.extrusions ?? {}, a.pieces ?? {}, a.reperes ?? {}, a.correspondances ?? {}, a.niveaux ?? {}, a.locaux ?? {}, a.murs ?? {}, a.dalles ?? {}, a.toitures ?? {}, a.escaliers ?? {}, a.escaliersV2 ?? {}, a.variantes ?? {}, a.gardeCorps ?? {}, a.rampes ?? {}, a.menuiseriesGenerees ?? {}, a.solsPlinthes ?? {}, a.profilsChemin ?? {}, a.typesMurs ?? {}, a.motifs ?? {}, a.notes ?? {}, a.feuilles ?? {}, a.reserves ?? {}, a.fonds ?? {}, a.textures ?? {}, a.references ?? {}, a.circuits ?? {}, a.appareils ?? {}, a.cables ?? {}]) {
      for (const [id, v] of Object.entries(rec)) r.set(id, JSON.stringify(v));
    }
    if (a.repere) r.set("repere", JSON.stringify(a.repere));
    if (a.reglages) r.set("reglages", JSON.stringify(a.reglages));
    if (a.enveloppe) r.set("enveloppe", JSON.stringify(a.enveloppe));
    if (a.planDeVol) r.set("planDeVol", JSON.stringify(a.planDeVol));
    if (a.parcoursVisite) r.set("parcoursVisite", JSON.stringify(a.parcoursVisite));
    if (a.presentation) r.set("presentation", JSON.stringify(a.presentation));
    if (a.exigencesBim) r.set("exigencesBim", JSON.stringify(a.exigencesBim));
    if (a.schemasParametriques) r.set("schemasParametriques", JSON.stringify(a.schemasParametriques));
    if (a.zonesThermiques) r.set("zonesThermiques", JSON.stringify(a.zonesThermiques));
    if (a.fluides) r.set("fluides", JSON.stringify(a.fluides));
    if (a.classementMetre) r.set("classementMetre", JSON.stringify(a.classementMetre));
  }
  return r;
}

function differencesReference(avant: Modele, apres: Modele): Rapport {
  const a = aplatirReference(avant);
  const b = aplatirReference(apres);
  const crees: Id[] = [];
  const supprimes: Id[] = [];
  const modifies: Id[] = [];
  for (const [id, v] of b) {
    const w = a.get(id);
    if (w === undefined) crees.push(id);
    else if (w !== v) modifies.push(id);
  }
  for (const id of a.keys()) if (!b.has(id)) supprimes.push(id);
  return { crees, supprimes, modifies };
}


const etapes: { nom: string; avant: Modele; apres: Modele; rapport: Rapport }[] = [];
function jouer<R extends Resultat>(nom: string, avant: Modele, r: R): R {
  etapes.push({ nom, avant, apres: r.modele, rapport: r.rapport });
  return r;
}

describe("rapport des opérations : identique à l'ancien calcul", () => {
  it("session de modélisation (création, extrusion, groupe, copie, éclatement, annotations, niveaux, effacement)", () => {
    let m = jouer("rectangle", modeleVide(), ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0))).modele;
    const face = Object.keys(m.racine.faces)[0] as Id;
    m = jouer("pousser", m, pousserTirer(m, face, 2.5)).modele;
    m = jouer("segment", m, ajouterSegment(m, v3(10, 0, 0), v3(12, 0, 0))).modele;
    const tout = [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)] as Id[];
    const g = jouer("grouper", m, grouper(m, tout.filter((id) => id.startsWith("f")), { nom: "Bloc" }));
    m = g.modele;
    const occ = Object.keys(m.racine.occurrences)[0] as Id;
    m = jouer("deplacer", m, deplacer(m, [occ], v3(1, 0, 0))).modele;
    m = jouer("copier", m, copier(m, [occ], v3(0, 5, 0), { copies: 2 })).modele;
    m = jouer("tourner", m, tourner(m, [occ], v3(0, 0, 0), v3(0, 0, 1), 30)).modele;
    m = jouer("annotations", m, modifierAnnotations(m, (a, id) => { const i = id("g"); (a.guides as Record<string, unknown>)[i] = { id: i, a: [0, 0, 0], b: [1, 0, 0] }; return i; })).modele;
    const n = ajouterNiveau(m, { nom: "R+1", altitude: 3, hauteur: 3 } as Parameters<typeof ajouterNiveau>[1]);
    if ("modele" in n && n.modele) {
      etapes.push({ nom: "niveau", avant: m, apres: n.modele, rapport: (n as unknown as Resultat).rapport ?? differencesReference(m, n.modele) });
      m = n.modele;
      const niv = Object.keys(m.annotations?.niveaux ?? {})[0] as Id | undefined;
      if (niv) m = jouer("rattacher", m, rattacherOccurrencesNiveau(m, [occ], niv)).modele;
    }
    const derniere = Object.keys(m.racine.occurrences).at(-1) as Id;
    m = jouer("eclater", m, eclater(m, derniere)).modele;
    const arete = Object.keys(m.racine.aretes)[0] as Id;
    jouer("effacer", m, effacerArete(m, arete));

    expect(etapes.map((e) => e.nom)).toEqual(["rectangle", "pousser", "segment", "grouper", "deplacer", "copier", "tourner", "annotations", "niveau", "rattacher", "eclater", "effacer"]);
    for (const e of etapes) {
      expect({ etape: e.nom, ...e.rapport }).toEqual({ etape: e.nom, ...differencesReference(e.avant, e.apres) });
    }
    // Chaque étape a bien produit un changement (le raccourci par identité n'a rien masqué).
    for (const e of etapes) expect(e.rapport.crees.length + e.rapport.supprimes.length + e.rapport.modifies.length, e.nom).toBeGreaterThan(0);
  });
});

// ——— Calcul par segments (seuls les enregistrements qui ne sont pas le même objet sont relus), contre la référence.
const { parSegments, completes } = differencesPourTest;
const memes = (avant: Modele, apres: Modele, nom: string): void => {
  const attendu = differencesReference(avant, apres);
  expect({ nom, ...completes(avant, apres) }).toEqual({ nom, ...attendu });
  expect({ nom, ...parSegments(avant, apres) }).toEqual({ nom, ...attendu });
};
const ok = <T,>(r: { ok: true; modele: T } | { ok: false }): T => {
  if (!r.ok) throw new Error("refus");
  return r.modele;
};

describe("rapport par segments : identique à l'ancien calcul", () => {
  it("chaîne d'opérations (index repris d'une opération à l'autre), branches qui repartent d'un état antérieur", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const etats: Modele[] = [m];
    const face = Object.keys(m.racine.faces)[0] as Id;
    const suite: ((x: Modele) => Modele)[] = [
      (x) => pousserTirer(x, face, 2).modele,
      (x) => grouper(x, Object.keys(x.racine.faces) as Id[], { nom: "Bloc" }).modele,
      (x) => copier(x, Object.keys(x.racine.occurrences) as Id[], v3(0, 6, 0), { copies: 2 }).modele,
      (x) => deplacer(x, [Object.keys(x.racine.occurrences)[0] as Id], v3(1, 0, 0)).modele,
      (x) => modifierAnnotations(x, (a, id) => { const i = id("g"); (a.guides as Record<string, unknown>)[i] = { id: i, a: [0, 0, 0], b: [1, 0, 0] }; }).modele,
      (x) => ajouterSegment(x, v3(20, 0, 0), v3(22, 0, 0)).modele,
      (x) => eclater(x, Object.keys(x.racine.occurrences).at(-1) as Id).modele,
    ];
    for (const [k, f] of suite.entries()) {
      const n = f(m);
      memes(m, n, `étape ${k}`);
      etats.push(n);
      m = n;
    }
    // Comparaisons hors de la chaîne : index à reconstruire ou à faire avancer depuis un autre état.
    memes(etats[1]!, etats[5]!, "saut 1 → 5");
    memes(etats[6]!, etats[2]!, "retour 6 → 2");
    memes(etats[3]!, etats[3]!, "même modèle");
    memes(etats[4]!, { ...etats[4]!, annotations: undefined } as unknown as Modele, "annotations retirées");
  });

  it("identifiant répété dans deux contextes, avant ou après : même rapport (calcul complet)", () => {
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const p = pousserTirer(r, Object.keys(r.racine.faces)[0] as Id, 1).modele;
    const m = grouper(p, Object.keys(p.racine.faces) as Id[], { nom: "B" }).modele;
    const def = Object.values(m.definitions)[0]!;
    const sommet = Object.keys(def.contenu.sommets)[0] as Id;
    // Le même sommet recopié à la racine, puis modifié d'un seul côté.
    const double = { ...m, racine: { ...m.racine, sommets: { ...m.racine.sommets, [sommet]: def.contenu.sommets[sommet]! } } } as Modele;
    const bouge = { ...double, racine: { ...double.racine, sommets: { ...double.racine.sommets, [sommet]: { id: sommet, position: v3(9, 9, 9) } } } } as Modele;
    memes(m, double, "répété après");
    memes(double, m, "répété avant");
    memes(double, bouge, "répété des deux côtés, valeur changée");
    memes(bouge, double, "répété des deux côtés, valeur rendue");
  });

  it("valeurs sans texte stable (toJSON) ou sans texte (undefined) dans un enregistrement commun", () => {
    const m = modifierAnnotations(ajouterSegment(modeleVide(), v3(0, 0, 0), v3(1, 0, 0)).modele, (a, id) => { const i = id("g"); (a.guides as Record<string, unknown>)[i] = { id: i }; }).modele;
    let n = 0;
    const variable = { toJSON: () => `appel ${++n}` };
    const avecVariable = { ...m, annotations: { ...m.annotations!, guides: { g1: variable, g2: undefined } } } as unknown as Modele;
    const autre = ajouterSegment(avecVariable, v3(5, 0, 0), v3(6, 0, 0)).modele;
    memes(avecVariable, avecVariable, "même modèle, toJSON");
    memes(avecVariable, autre, "opération, guides communs");
  });

  it("déplacer des murs raccordés : rapport de chaque opération du suivi identique à la référence", () => {
    const m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0)], [v3(3, 0, 0), v3(3, -3, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
    const w = Object.values(m.annotations!.murs!)[0]!;
    const d = deplacer(m, [w.occurrence], v3(0.3, 0, 0));
    memes(m, d.modele, "déplacer");
    const suivi = suivreMursDeplacesAvecOccurrences(d.modele);
    expect(suivi.modele).not.toBe(d.modele);
    memes(d.modele, suivi.modele, "suivi");
    memes(m, suivi.modele, "avant → suivi");
  });
});

describe("familles d'annotations : le calcul par segments lit les mêmes que le calcul complet", () => {
  it("une entrée ajoutée dans chaque famille est vue par les deux calculs, et par la référence", () => {
    const { enregistrements, uniques } = differencesPourTest.familles;
    const base = modifierAnnotations(ajouterSegment(modeleVide(), v3(0, 0, 0), v3(1, 0, 0)).modele, (a, id) => { const i = id("g"); (a.guides as Record<string, unknown>)[i] = { id: i }; }).modele;
    const toutes: Record<string, unknown> = {};
    for (const n of enregistrements) toutes[n] = { [`id-${n}`]: { n } };
    for (const n of uniques) toutes[n] = { valeur: n };
    // Famille inconnue des deux listes : si `aplatir` la lisait, le calcul complet la verrait et pas l'autre.
    const avec = { ...base, annotations: { ...base.annotations!, ...toutes, imagesVariation: { "id-imagesVariation": { n: 1 } } } } as unknown as Modele;
    const attendu = differencesReference(base, avec);
    expect(differencesPourTest.completes(base, avec)).toEqual(attendu);
    expect(differencesPourTest.parSegments(base, avec)).toEqual(attendu);
    expect(new Set(attendu.crees)).toEqual(new Set([...enregistrements.map((n) => `id-${n}`), ...uniques]));
    // La liste de la référence (ancien calcul recopié) ne lit pas d'autre famille que celles rangées.
    const plein = { ...avec, annotations: Object.fromEntries(Object.keys(avec.annotations!).map((k) => [k, (avec.annotations as unknown as Record<string, unknown>)[k]])) } as unknown as Modele;
    expect([...aplatirReference(plein).keys()].filter((id) => id.startsWith("id-") || uniques.includes(id as never)).sort()).toEqual([...enregistrements.map((n) => `id-${n}`), ...uniques].sort());
  });
});

describe("empreinte d'un mur : les murs sans contact d'axe n'y changent rien", () => {
  const mur = (id: string, a: [number, number], b: [number, number], epaisseur = 0.2): MurLu & { id: Id } =>
    ({ id: id as Id, axe: [v3(a[0], a[1], 0), v3(b[0], b[1], 0)], ferme: false, epaisseur, hauteur: 2.5, reference: "axe" });
  it("L, T, croix, nœud, contact à la tolérance : même empreinte avec ou sans des murs éloignés", () => {
    const proches = [
      mur("w2", [4, 0], [4, 3]), // L à l'extrémité
      mur("w3", [2, 0], [2, -2]), // T sur l'axe
      mur("w1", [1, -1], [1, 1]), // croix avec un mur plus ancien
      mur("w5", [0, 0], [0, 2]), // nœud à l'origine
      mur("w6", [0, 0], [0, -2]),
      mur("w7", [3, 1e-4 * 0.9], [3, 1.5]), // extrémité sur l'axe, à la tolérance
    ];
    const loin = [mur("w8", [50, 50], [55, 50]), mur("w9", [-30, 0], [-20, 0]), mur("w10", [4.0012, 0], [8, 0]), mur("w11", [0, 0.0012], [4, 0.0012])];
    const cible = mur("w4", [0, 0], [4, 0]);
    const ref = empreinteMur(cible, proches);
    expect(ref.jonctions.length).toBeGreaterThan(0);
    // Chaque mur proche compte (le filtre ne l'écarte pas), y compris celui posé à la tolérance.
    for (const p of proches) {
      const agitSurCible = JSON.stringify(empreinteMur(cible, proches.filter((x) => x !== p))) !== JSON.stringify(ref);
      const subitCible = JSON.stringify(empreinteMur(p, [cible])) !== JSON.stringify(empreinteMur(p, []));
      expect(agitSurCible || subitCible, p.id).toBe(true);
    }
    for (let k = 0; k <= loin.length; k++) {
      const tous = [...loin.slice(0, k), ...proches.slice(0, 3), ...loin.slice(k), ...proches.slice(3)];
      expect(empreinteMur(cible, tous)).toEqual(empreinteMur(cible, [...proches.slice(0, 3), ...proches.slice(3)]));
    }
    const tresLoin = loin.slice(0, 2);
    for (const p of proches) expect(empreinteMur(p, [cible, ...tresLoin, ...proches])).toEqual(empreinteMur(p, [cible, ...proches]));
  });
});
