import { describe, expect, it } from "vitest";
import { CATALOGUE_AGENT, CONTRAT_ACTIONS_AGENT, MAX_ACTIONS_PROPOSITION, bilanEntre, executerAblanc, schemaAction, validerProposition, type PropositionAgent } from "./agents-planche.js";
import { ajouterRectangle, contexte, estSolide, modeleVide } from "./geometrie-libre.js";
import { lireModelePlanche } from "./delta.js";
import { FONCTIONS_SCRIPT, executerScript } from "./scripts.js";
import { ACTIONS_NATIVES, estActionNative } from "./agents-actions-natives.js";
import { v3 } from "./vecteur.js";

const proposition = (actions: unknown[], extra: Record<string, unknown> = {}) => ({ contrat: CONTRAT_ACTIONS_AGENT, nom: "Essai", actions, ...extra });
const valide = (v: unknown): PropositionAgent => {
  const r = validerProposition(v);
  if (!r.ok) throw new Error(`${r.erreur} : ${r.detail}`);
  return r.proposition;
};

describe("Agents de la Planche — catalogue fermé", () => {
  it("ne contient que des fonctions natives attestées, sans doublon, chacune avec son schéma", () => {
    const ids = CATALOGUE_AGENT.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(estActionNative(id) || (FONCTIONS_SCRIPT as readonly string[]).includes(id)).toBe(true);
    expect(ids).toEqual(["ligne", "rectangle", "boite", "pousser", "deplacer", "copier", "tourner", "grouper", "composant", "effacer", ...ACTIONS_NATIVES]);
    for (const a of CATALOGUE_AGENT) {
      const s = schemaAction(a);
      expect(s.type).toBe("object");
      expect(s.additionalProperties).toBe(false);
      expect(Object.keys(s.properties as object)).toEqual(a.parametres.map((q) => q.nom));
      for (const q of a.parametres) if (q.genre === "point" || q.genre === "vecteur" || q.unite === "m") expect(q.unite).toBe("m");
    }
    expect(Object.isFrozen(CATALOGUE_AGENT)).toBe(true);
  });

  it("aucune lecture au catalogue : les fonctions de lecture des scripts n'y sont pas", () => {
    for (const lecture of ["selection", "faces", "aretes", "objets", "genre", "aire", "longueur", "points", "nom", "afficher"]) expect(CATALOGUE_AGENT.map((a) => a.id)).not.toContain(lecture);
  });
});

describe("Agents de la Planche — validation d'une proposition", () => {
  it("accepte une proposition bien formée et garde ses hypothèses", () => {
    const p = valide(proposition([{ action: "boite", params: { coin: [0, 0, 0], largeur: 1, profondeur: 2, hauteur: 3 } }, { action: "grouper", params: { elements: "$0", nom: "Bloc" } }], { hypotheses: [{ texte: "Hauteur 3 m", motif: "valeur absente de la demande" }] }));
    expect(p.actions).toHaveLength(2);
    expect(p.hypotheses).toEqual([{ texte: "Hauteur 3 m", motif: "valeur absente de la demande" }]);
  });

  it.each([
    ["forme", 42, "forme_invalide"],
    ["contrat", { contrat: "autre/1", nom: "x", actions: [] }, "contrat_inconnu"],
    ["nom vide", { contrat: CONTRAT_ACTIONS_AGENT, nom: " ", actions: [{ action: "effacer", params: { elements: "a" } }] }, "forme_invalide"],
    ["champ inconnu", { ...proposition([{ action: "effacer", params: { elements: "a" } }]), code: "x" }, "forme_invalide"],
    ["action hors catalogue", proposition([{ action: "executer", params: { code: "x" } }]), "action_inconnue"],
    ["lecture refusée", proposition([{ action: "faces", params: {} }]), "action_inconnue"],
    ["paramètre inconnu", proposition([{ action: "effacer", params: { elements: "a", tout: true } }]), "parametre_inconnu"],
    ["paramètre manquant", proposition([{ action: "deplacer", params: { elements: "a" } }]), "parametre_manquant"],
    ["point mal formé", proposition([{ action: "ligne", params: { de: [0, 0], a: [1, 0, 0] } }]), "parametre_invalide"],
    ["négatif", proposition([{ action: "boite", params: { coin: [0, 0, 0], largeur: -1, profondeur: 1, hauteur: 1 } }]), "parametre_invalide"],
    ["entier", proposition([{ action: "copier", params: { elements: "a", vecteur: [1, 0, 0], nombre: 1.5 } }]), "parametre_invalide"],
    ["référence vers l'avant", proposition([{ action: "grouper", params: { elements: "$1" } }, { action: "boite", params: { coin: [0, 0, 0], largeur: 1, profondeur: 1, hauteur: 1 } }]), "reference_invalide"],
    ["référence vers rien", proposition([{ action: "deplacer", params: { elements: "a", vecteur: [1, 0, 0] } }, { action: "effacer", params: { elements: "$0" } }]), "reference_invalide"],
    ["référence mal écrite", proposition([{ action: "effacer", params: { elements: "$x" } }]), "reference_invalide"],
  ])("refuse : %s", (_cas, v, erreur) => {
    const r = validerProposition(v);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreur).toBe(erreur);
  });

  it("borne le nombre d'actions et nomme l'action fautive", () => {
    const trop = proposition(Array.from({ length: MAX_ACTIONS_PROPOSITION + 1 }, () => ({ action: "effacer", params: { elements: "a" } })));
    expect(validerProposition(trop)).toMatchObject({ ok: false, erreur: "trop_d_actions" });
    expect(validerProposition(proposition([{ action: "effacer", params: { elements: "a" } }, { action: "ligne", params: {} }]))).toMatchObject({ ok: false, erreur: "parametre_manquant", action: 1 });
  });
});

describe("Agents de la Planche — exécution à blanc", () => {
  it("fait la même chose que le script équivalent, sans toucher au modèle reçu", () => {
    const depart = modeleVide();
    const copie = JSON.stringify(depart);
    const r = executerAblanc(valide(proposition([
      { action: "boite", params: { coin: [1, 2, 0], largeur: 2, profondeur: 1, hauteur: 3 } },
      { action: "grouper", params: { elements: "$0", nom: "Bloc" } },
      { action: "copier", params: { elements: "$1", vecteur: [3, 0, 0], nombre: 2 } },
    ])), depart);
    expect(JSON.stringify(depart)).toBe(copie);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = executerScript('const g = planche.grouper(planche.boite([1, 2, 0], 2, 1, 3), "Bloc");\nplanche.copier(g, [3, 0, 0], 2);', modeleVide());
    expect(JSON.stringify(r.modele)).toBe(JSON.stringify(s.modele));
    const occ = Object.keys(r.modele.racine.occurrences);
    expect(occ).toHaveLength(3);
    for (const id of occ) expect(estSolide(r.modele, id)).toBe(true);
    expect(r.bilan.crees).toEqual([...occ].sort());
    expect(r.bilan.modifies).toEqual([]);
    expect(r.bilan.effaces).toEqual([]);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  });

  it("au premier refus, rend le modèle reçu à l'identique et nomme l'action", () => {
    const depart = modeleVide();
    const r = executerAblanc(valide(proposition([
      { action: "boite", params: { coin: [0, 0, 0], largeur: 1, profondeur: 1, hauteur: 1 } },
      { action: "pousser", params: { face: "f999", distance: 1 } },
    ])), depart);
    expect(r.ok).toBe(false);
    expect(r.modele).toBe(depart);
    if (!r.ok) expect(r.refus).toMatchObject({ genre: "action", action: 1, cle: "introuvable" });
  });

  it("dresse le bilan : créés, modifiés, effacés", () => {
    const depart = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const face = Object.keys(depart.racine.faces)[0]!;
    const aretes = Object.keys(depart.racine.aretes);
    const r = executerAblanc(valide(proposition([{ action: "deplacer", params: { elements: face, vecteur: [0, 0, 2] } }])), depart);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.bilan.crees).toEqual([]);
    expect(r.bilan.effaces).toEqual([]);
    expect(r.bilan.modifies).toEqual([face, ...aretes].sort());
    const e = executerAblanc(valide(proposition([{ action: "effacer", params: { elements: aretes[0]! } }])), depart);
    expect(e.ok && e.bilan.effaces).toContain(aretes[0]);
    expect(bilanEntre(contexte(depart), contexte(depart))).toEqual({ crees: [], modifies: [], effaces: [] });
  });

  it("refuse toute écriture hors de la portée ; ce que la proposition crée y entre", () => {
    const depart = executerScript('planche.grouper(planche.boite([0, 0, 0], 1, 1, 1), "A");\nplanche.grouper(planche.boite([3, 0, 0], 1, 1, 1), "B");', modeleVide()).modele;
    const [a, b] = Object.values(depart.racine.occurrences).sort((x, y) => (x.nom ?? "").localeCompare(y.nom ?? "")).map((o) => o.id);
    const deplacerB = valide(proposition([{ action: "deplacer", params: { elements: b, vecteur: [0, 1, 0] } }]));
    const hors = executerAblanc(deplacerB, depart, { portee: [a!] });
    expect(hors.ok).toBe(false);
    if (!hors.ok) expect(hors.refus).toMatchObject({ genre: "hors_portee", elements: [b] });
    expect(executerAblanc(deplacerB, depart, { portee: [b!] }).ok).toBe(true);
    const creerPuisDeplacer = valide(proposition([
      { action: "boite", params: { coin: [6, 0, 0], largeur: 1, profondeur: 1, hauteur: 1 } },
      { action: "grouper", params: { elements: "$0" } },
      { action: "deplacer", params: { elements: "$1", vecteur: [0, 0, 1] } },
    ]));
    expect(executerAblanc(creerPuisDeplacer, depart, { portee: [a!] }).ok).toBe(true);
  });

  it("une référence vers un résultat vide est refusée avec son rang", () => {
    const depart = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    // La seconde ligne, posée sur la première, ne crée rien : « $1 » ne vise aucun élément.
    const vide = executerAblanc(valide(proposition([{ action: "ligne", params: { de: [0, 0, 0], a: [1, 0, 0] } }, { action: "ligne", params: { de: [0, 0, 0], a: [1, 0, 0] } }, { action: "effacer", params: { elements: "$1" } }])), depart);
    expect(vide.ok).toBe(false);
    if (!vide.ok) expect(vide.refus).toMatchObject({ genre: "action", action: 2, cle: "reference" });
  });

  it("travaille dans l'objet ouvert quand `dans` est donné", () => {
    const depart = executerScript('planche.grouper(planche.boite([0, 0, 0], 1, 1, 1), "A");', modeleVide()).modele;
    const a = Object.keys(depart.racine.occurrences)[0]!;
    const r = executerAblanc(valide(proposition([{ action: "ligne", params: { de: [0, 0, 1], a: [1, 1, 1] } }])), depart, { dans: a });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Object.keys(r.modele.racine.aretes)).toEqual(Object.keys(depart.racine.aretes));
    expect(r.bilan.crees.length).toBeGreaterThan(0);
    for (const id of r.bilan.crees) expect(Boolean(contexte(r.modele, a).aretes[id] || contexte(r.modele, a).faces[id])).toBe(true);
  });
});
