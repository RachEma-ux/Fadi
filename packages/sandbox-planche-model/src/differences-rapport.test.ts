/**
 * Rapport des opérations (créés, supprimés, modifiés) : le calcul sans sérialisation complète du modèle rend exactement
 * le rapport de l'ancien calcul (texte JSON de chaque entrée, avant et après), recopié ici comme référence.
 */
import { describe, expect, it } from "vitest";
import {
  type Contexte, type Id, type Modele, type Resultat, ajouterRectangle, ajouterSegment, copier, deplacer, eclater,
  effacerArete, grouper, modeleVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau, tourner,
} from "./geometrie-libre.js";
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
    for (const rec of [a.guides, a.cotes, a.textes, a.plansDeCoupe, a.materiaux, a.balises, a.scenes ?? {}, a.extrusions ?? {}, a.pieces ?? {}, a.reperes ?? {}, a.correspondances ?? {}, a.niveaux ?? {}, a.locaux ?? {}, a.murs ?? {}, a.dalles ?? {}, a.toitures ?? {}, a.escaliers ?? {}, a.escaliersV2 ?? {}, a.variantes ?? {}, a.gardeCorps ?? {}, a.rampes ?? {}, a.menuiseriesGenerees ?? {}, a.solsPlinthes ?? {}, a.typesMurs ?? {}, a.motifs ?? {}, a.notes ?? {}, a.feuilles ?? {}, a.reserves ?? {}, a.fonds ?? {}, a.textures ?? {}, a.references ?? {}, a.circuits ?? {}, a.appareils ?? {}, a.cables ?? {}]) {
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
