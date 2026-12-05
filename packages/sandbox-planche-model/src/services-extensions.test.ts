/** Services rendus à une extension (protocole 1.0, lot 2) : lecture du modèle, opération explicite, sélection. */
import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, type Id, type Modele } from "./geometrie-libre.js";
import { DEMANDES_EXTENSION, ERREURS_PROTOCOLE, FONCTIONS_MODIFICATION_SCRIPT, type PermissionExtension } from "./protocole-extensions.js";
import { FONCTIONS_SCRIPT, creerFonctionsPlanche } from "./scripts.js";
import { MAX_PROFONDEUR_MONDE, creerServicesExtension, type AccesPlanche, type ModeleLu } from "./services-extensions.js";
import { v3 } from "./vecteur.js";

const TOUTES: readonly PermissionExtension[] = ["modele.lire", "modele.modifier", "selection"];

/** Planche de remplacement : un modèle, une sélection, et le relevé des pas d'annulation appliqués. */
function planche(depart: Modele = modeleVide()) {
  const etat = { modele: depart, selection: [] as Id[], dans: undefined as Id | undefined, pas: [] as string[], refuser: false };
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => etat.selection,
    dans: () => etat.dans,
    appliquer: (travail, nom) => {
      if (etat.refuser) return false;
      etat.modele = travail;
      etat.pas.push(nom);
      return true;
    },
    selectionner: (ids) => void (etat.selection = [...ids]),
  };
  return { etat, acces };
}
const carre = () => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
const ok = (r: { ok: boolean; resultat?: unknown }) => {
  expect(r).toMatchObject({ ok: true });
  return (r as { resultat: unknown }).resultat;
};

describe("services d'une extension — table et permissions", () => {
  it("chaque demande de la table est servie, et chacune exige sa permission", () => {
    const { acces } = planche();
    const sans = creerServicesExtension({ id: "essai", permissions: [] }, acces);
    for (const [nom, permission] of Object.entries(DEMANDES_EXTENSION)) {
      if (permission === null) continue;
      expect(sans.servir(nom, null), nom).toEqual({ ok: false, erreur: "permission_refusee", detail: permission });
      const r = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces).servir(nom, null);
      expect(r.ok === false && r.erreur === "demande_inconnue", nom).toBe(false);
    }
    expect(sans.servir("serveur.appeler", null)).toEqual({ ok: false, erreur: "demande_inconnue", detail: "serveur.appeler" });
  });

  it("les fonctions de modification sont des fonctions d'un script personnel ; les erreurs nouvelles ont leur texte", () => {
    for (const f of FONCTIONS_MODIFICATION_SCRIPT) expect(FONCTIONS_SCRIPT).toContain(f);
    expect(ERREURS_PROTOCOLE.operation_absente).toMatch(/opération/);
    expect(ERREURS_PROTOCOLE.operation_refusee).toMatch(/rien n'a été appliqué/);
  });
});

describe("services d'une extension — lecture complète du modèle", () => {
  it("rend faces, arêtes et objets du contexte, en mètres, sans rien modifier", () => {
    const { etat, acces } = planche(carre());
    const avant = etat.modele;
    const lu = ok(creerServicesExtension({ id: "essai", permissions: ["modele.lire"] }, acces).servir("modele.lire", null)) as ModeleLu;
    expect(lu.faces).toHaveLength(1);
    expect(lu.faces[0]).toMatchObject({ trous: 0 });
    expect(lu.faces[0]!.aire).toBeCloseTo(1, 9);
    expect(lu.faces[0]!.points).toHaveLength(4);
    expect(lu.aretes).toHaveLength(4);
    expect(lu.aretes.every((a) => Math.abs(a.longueur - 1) < 1e-9 && a.points.length === 2)).toBe(true);
    expect(lu.objets).toEqual([]);
    expect(lu.enOperation).toBe(false);
    expect(etat.modele).toBe(avant);
    expect(JSON.parse(JSON.stringify(lu))).toEqual(lu);
  });
});

describe("services d'une extension — opération", () => {
  it("opération explicite : rien n'est visible avant la validation, puis un seul pas d'annulation au nom donné", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Poser une boîte" }));
    const elements = ok(s.servir("modele.modifier", { fonction: "boite", arguments: [[0, 0, 0], 1, 1, 1] })) as Id[];
    const objet = ok(s.servir("modele.modifier", { fonction: "grouper", arguments: [elements, "Boîte"] })) as Id;
    // L'extension voit son modèle de travail ; la Planche, rien encore.
    expect((ok(s.servir("modele.lire", null)) as ModeleLu)).toMatchObject({ enOperation: true, objets: [{ id: objet, nom: "Boîte", genre: "groupe" }] });
    expect(Object.keys(etat.modele.racine.occurrences)).toHaveLength(0);
    ok(s.servir("selection.definir", { ids: [objet] }));
    expect(etat.selection).toEqual([]);
    expect(ok(s.servir("operation.valider", null))).toEqual({ crees: [objet] });
    expect(etat.pas).toEqual(["Poser une boîte"]);
    expect(Object.keys(etat.modele.racine.occurrences)).toEqual([objet]);
    expect(etat.selection).toEqual([objet]);
    expect(s.operationOuverte()).toBe(false);
  });

  it("une seule opération à la fois : la seconde est une erreur nommée, la première reste ouverte", () => {
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, planche().acces);
    ok(s.servir("operation.ouvrir", { nom: "Première" }));
    expect(s.servir("operation.ouvrir", { nom: "Seconde" })).toEqual({ ok: false, erreur: "operation_deja_ouverte", detail: "Première" });
    expect(s.operationOuverte()).toBe(true);
    expect(s.servir("operation.ouvrir", { nom: "  " }).ok).toBe(false);
  });

  it("abandon : rien n'est appliqué ; valider ou abandonner sans opération est une erreur nommée", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    expect(s.servir("operation.valider", null)).toMatchObject({ ok: false, erreur: "operation_absente" });
    expect(s.servir("operation.abandonner", null)).toMatchObject({ ok: false, erreur: "operation_absente" });
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    ok(s.servir("operation.abandonner", null));
    expect(etat.pas).toEqual([]);
    expect(Object.keys(etat.modele.racine.aretes)).toHaveLength(0);
  });

  it("dessin changé depuis l'ouverture : l'opération est refusée par son nom, rien n'est appliqué", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    const autre = carre();
    etat.modele = autre; // l'utilisateur a dessiné entre-temps
    expect(s.servir("operation.valider", null)).toMatchObject({ ok: false, erreur: "operation_refusee" });
    expect(etat.modele).toBe(autre);
    expect(etat.pas).toEqual([]);
    expect(s.operationOuverte()).toBe(false);
  });

  it("la Planche peut refuser d'appliquer : erreur nommée", () => {
    const { etat, acces } = planche();
    etat.refuser = true;
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    expect(s.servir("operation.valider", null)).toMatchObject({ ok: false, erreur: "operation_refusee" });
  });

  it("modification sans opération : opération automatique au nom de l'appel, validée à la fin de l'appel", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    s.debutAppel("commande.tracer");
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[1, 0, 0], [1, 1, 0]] }));
    expect(etat.pas).toEqual([]);
    expect(s.finAppel(true)).toBe(true);
    expect(etat.pas).toEqual(["commande.tracer"]);
    expect(Object.keys(etat.modele.racine.aretes)).toHaveLength(2);
  });

  it("appel en échec : l'opération en cours est abandonnée, automatique ou explicite ; réussi, l'explicite reste ouverte", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    s.debutAppel("commande.tracer");
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    expect(s.finAppel(false)).toBe(true);
    expect(etat.pas).toEqual([]);
    expect(s.operationOuverte()).toBe(false);
    s.debutAppel("commande.longue");
    ok(s.servir("operation.ouvrir", { nom: "Longue" }));
    expect(s.finAppel(true)).toBe(true);
    expect(s.operationOuverte()).toBe(true);
    s.abandonner();
    expect(s.operationOuverte()).toBe(false);
  });

  it("arguments refusés : erreur nommée, l'opération reste ouverte et le modèle de travail intact", () => {
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, planche().acces);
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    expect(s.servir("modele.modifier", { fonction: "afficher", arguments: ["x"] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(s.servir("modele.modifier", { fonction: "boite", arguments: [[0, 0, 0], -1, 1, 1] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(s.servir("modele.modifier", { fonction: "effacer", arguments: [["inconnu"]] })).toMatchObject({ ok: false, erreur: "objet_introuvable" });
    expect(s.operationOuverte()).toBe(true);
    expect((ok(s.servir("modele.lire", null)) as ModeleLu).aretes).toHaveLength(0);
  });
});

describe("services d'une extension — remarques de relecture", () => {
  it("une fonction refusée à mi-chemin ne laisse rien dans le modèle de travail", () => {
    // `figer` rend l'état d'avant, opérations comptées et éléments créés compris.
    const f = creerFonctionsPlanche(modeleVide());
    f.api.ligne([0, 0, 5], [1, 0, 5]);
    const [modele, crees] = [f.modele(), f.crees()];
    const revenir = f.figer();
    f.api.boite([0, 0, 0], 1, 1, 1);
    expect(f.modele()).not.toBe(modele);
    revenir();
    expect(f.modele()).toBe(modele);
    expect(f.crees()).toEqual(crees);

    // Par le service : une boîte dont la base tombe sur une face existante trace sa base puis est refusée.
    const { etat, acces } = planche(carre());
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    expect(s.servir("modele.modifier", { fonction: "boite", arguments: [[0, 0, 0], 1, 1, 1] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    ok(s.servir("operation.valider", null));
    expect(etat.pas).toEqual([]);
  });

  it("pendant une opération, la sélection demandée se relit, même vide", () => {
    const { etat, acces } = planche(carre());
    const face = Object.keys(etat.modele.racine.faces)[0]!;
    etat.selection = [face];
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Essai" }));
    const objet = ok(s.servir("modele.modifier", { fonction: "grouper", arguments: [[face], "G"] })) as Id;
    ok(s.servir("selection.definir", { ids: [objet] }));
    expect(ok(s.servir("selection.lire", null))).toEqual([objet]);
    ok(s.servir("selection.definir", { ids: [] }));
    expect(ok(s.servir("selection.lire", null))).toEqual([]);
    expect(etat.selection).toEqual([face]);
  });

  it("opération qui ne change que la sélection : refusée si le dessin a changé, la sélection n'est pas posée", () => {
    const { etat, acces } = planche(carre());
    const face = Object.keys(etat.modele.racine.faces)[0]!;
    const s = creerServicesExtension({ id: "essai", permissions: TOUTES }, acces);
    ok(s.servir("operation.ouvrir", { nom: "Choisir" }));
    ok(s.servir("selection.definir", { ids: [face] }));
    etat.modele = modeleVide(); // l'utilisateur a effacé la face entre-temps
    expect(s.servir("operation.valider", null)).toMatchObject({ ok: false, erreur: "operation_refusee" });
    expect(etat.selection).toEqual([]);
    // Sans changement entre-temps : la sélection seule est posée, sans pas d'annulation.
    etat.modele = carre();
    const autre = Object.keys(etat.modele.racine.faces)[0]!;
    ok(s.servir("operation.ouvrir", { nom: "Choisir" }));
    ok(s.servir("selection.definir", { ids: [autre] }));
    ok(s.servir("operation.valider", null));
    expect(etat.selection).toEqual([autre]);
    expect(etat.pas).toEqual([]);
  });
});

describe("services d'une extension — sélection", () => {
  it("lit la sélection existante ; pose une sélection d'objets présents, refuse un identifiant absent", () => {
    const { etat, acces } = planche(carre());
    const face = Object.keys(etat.modele.racine.faces)[0]!;
    etat.selection = [face, "disparu"];
    const s = creerServicesExtension({ id: "essai", permissions: ["selection"] }, acces);
    expect(ok(s.servir("selection.lire", null))).toEqual([face]);
    expect(s.servir("selection.definir", { ids: ["disparu"] })).toEqual({ ok: false, erreur: "objet_introuvable", detail: "disparu" });
    expect(s.servir("selection.definir", { ids: "x" })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    ok(s.servir("selection.definir", { ids: [face, face] }));
    expect(etat.selection).toEqual([face]);
    ok(s.servir("selection.definir", { ids: [] }));
    expect(etat.selection).toEqual([]);
  });
});

describe("services d'une extension — protocole 1.1 (plans reçus)", () => {
  const MODIF: readonly PermissionExtension[] = ["modele.lire", "modele.modifier"];
  const servir = (acces: AccesPlanche, nom: string, donnees: unknown) => {
    const s = creerServicesExtension({ id: "essai", permissions: MODIF }, acces);
    s.debutAppel("commande.importer");
    const r = s.servir(nom, donnees);
    s.finAppel(r.ok);
    return r;
  };

  it("lignes : des segments en une seule opération, un seul pas d'annulation ; un segment mal formé ne crée rien", () => {
    const { etat, acces } = planche();
    const segments = Array.from({ length: 300 }, (_, i) => [[i, 0, 0], [i + 0.5, 1, 0]]);
    const crees = ok(servir(acces, "modele.modifier", { fonction: "lignes", arguments: [segments] })) as Id[];
    expect(Object.keys(etat.modele.racine.aretes)).toHaveLength(300);
    expect(crees.length).toBeGreaterThanOrEqual(300);
    expect(etat.pas).toEqual(["commande.importer"]);
    for (const faux of [[], [[[0, 0, 0]]], [[[0, 0, 0], [1, "a", 0]]], "x"]) {
      expect(servir(acces, "modele.modifier", { fonction: "lignes", arguments: [faux] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    }
    expect(etat.pas).toHaveLength(1);
  });

  it("arc par trois points et cercle : une courbe chacun, relue avec son centre et son rayon", () => {
    const { etat, acces } = planche();
    ok(servir(acces, "modele.modifier", { fonction: "arc", arguments: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], 8] }));
    ok(servir(acces, "modele.modifier", { fonction: "cercle", arguments: [[5, 0, 0], 2] }));
    expect(Object.keys(etat.modele.racine.aretes)).toHaveLength(8 + 24);
    const lu = ok(servir(acces, "modele.lire", null)) as ModeleLu;
    const arc = lu.aretes.find((a) => a.courbe?.genre === "arc")!.courbe!;
    expect(arc.rayon).toBeCloseTo(1, 9);
    expect(arc.centre.map((x) => Math.round(x * 1e9) / 1e9)).toEqual([0, 0, 0]);
    expect(lu.aretes.filter((a) => a.courbe?.genre === "cercle")).toHaveLength(24);
    expect(lu.faces).toHaveLength(1);
    expect(servir(acces, "modele.modifier", { fonction: "arc", arguments: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] })).toEqual({ ok: false, erreur: "argument_invalide", detail: "arc : les trois points sont alignés ou confondus" });
    expect(servir(acces, "modele.modifier", { fonction: "cercle", arguments: [[0, 0, 0], -1] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(servir(acces, "modele.modifier", { fonction: "cercle", arguments: [[0, 0, 0], 1, [0, 0, 1], 2] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
  });

  it("(1.12, F03 lot 3) courbe : Bézier, par points ou spline de degré ≤ 3 ; relue avec sa définition et sa Bézier exacte", () => {
    const { etat, acces } = planche();
    const bez = { type: "bezier", fermee: false, ancres: [{ point: [0, 0, 0] }, { point: [3, 2, 0], entree: [2, 2, 0], sortie: [4, 2, 0] }, { point: [6, 0, 0] }] };
    ok(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [bez, 12] }));
    ok(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [{ type: "points", fermee: true, points: [[10, 0, 0], [14, 0, 0], [14, 3, 0], [10, 3, 0]] }] }));
    ok(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [{ type: "spline", degre: 3, noeuds: [0, 0, 0, 0, 1, 1, 1, 1], points: [[0, 5, 0], [1, 7, 0], [3, 7, 0], [4, 5, 0]] }, 8] }));
    const libres = Object.values(etat.modele.racine.courbes).filter((k) => k.genre === "libre");
    expect(libres.map((k) => k.aretes.length).sort((a, b) => a - b)).toEqual([8, 12, 48]);
    expect(Object.keys(etat.modele.racine.faces)).toHaveLength(1);
    const lu = ok(servir(acces, "modele.lire", null)) as ModeleLu;
    const k = lu.aretes.find((a) => a.courbe?.controle?.type === "bezier" && a.courbe.controle.ancres.length === 3)!.courbe!;
    expect(k.genre).toBe("libre");
    expect(k.controle).toEqual(bez);
    const p = lu.aretes.find((a) => a.courbe?.controle?.type === "points")!.courbe!;
    expect(p.bezier?.type).toBe("bezier");
    expect(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [{ type: "spline", degre: 4, noeuds: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1], points: [[0, 0, 0], [1, 1, 0], [2, 0, 0], [3, 1, 0], [4, 0, 0]] }] })).toEqual({ ok: false, erreur: "argument_invalide", detail: "courbe : Spline de degré supérieur à 3 : non lue." });
    expect(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [{ type: "points", fermee: false, points: [[0, 0, 0]] }] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(servir(acces, "modele.modifier", { fonction: "courbe", arguments: [bez, 2] })).toMatchObject({ ok: false, erreur: "argument_invalide" });
  });

  it("(1.13, F09 lot 7) disposer : une copie par pose (position, angle, échelle), instances du même composant, en un pas", () => {
    const { etat, acces } = planche();
    ok(servir(acces, "modele.modifier", { fonction: "boite", arguments: [[0, 0, 0], 1, 1, 2] }));
    const faces = Object.keys(etat.modele.racine.faces);
    const comp = ok(servir(acces, "modele.modifier", { fonction: "composant", arguments: [faces, "Arbre"] })) as Id;
    const avant = etat.pas.length;
    const crees = ok(servir(acces, "modele.modifier", { fonction: "disposer", arguments: [comp, [0.5, 0.5, 0], [[10, 0, 3, 90, 1], [20, 5, 0, 0, 2]]] })) as Id[];
    const occs = Object.values(etat.modele.racine.occurrences);
    expect(occs).toHaveLength(3);
    expect(new Set(occs.map((o) => o.definition)).size).toBe(1);
    expect(crees).toHaveLength(2);
    expect(etat.pas.length).toBe(avant + 1);
    const lu = ok(servir(acces, "modele.lire", { portee: "monde" })) as { faces: { points: number[][]; chemin?: Id[] }[] };
    const zmax = Math.max(...lu.faces.flatMap((f) => f.points.map((q) => q[2]!)));
    expect(zmax).toBeCloseTo(5, 9);
    const xs = lu.faces.flatMap((f) => f.points.map((q) => q[0]!));
    expect(Math.max(...xs)).toBeCloseTo(21, 9);
    expect(Math.min(...xs.filter((x) => x > 15))).toBeCloseTo(19, 9);
    for (const faux of [[comp, [0, 0, 0], []], [comp, [0, 0, 0], [[0, 0, 0, 0, 0]]], [comp, "o", [[0, 0, 0, 0, 1]]], [[], [0, 0, 0], [[0, 0, 0, 0, 1]]]]) {
      expect(servir(acces, "modele.modifier", { fonction: "disposer", arguments: faux })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    }
  });

  it("balises.creer : une balise visible rendue par son identifiant ; le même nom rend la même balise", () => {
    const { etat, acces } = planche();
    const id = ok(servir(acces, "balises.creer", { nom: " Murs ", couleur: "#AA3300" })) as Id;
    expect(etat.modele.annotations?.balises[id]).toEqual({ id, nom: "Murs", couleur: "#aa3300", visible: true });
    expect(ok(servir(acces, "balises.creer", { nom: "Murs" }))).toBe(id);
    const cotes = ok(servir(acces, "balises.creer", { nom: "Cotes" })) as Id;
    expect(etat.modele.annotations?.balises[cotes]?.couleur).toBe("#2f7bd6");
    expect(servir(acces, "balises.creer", { nom: "" })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(servir(acces, "balises.creer", { nom: "x", couleur: "rouge" })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    const sans = creerServicesExtension({ id: "essai", permissions: ["modele.lire"] }, acces);
    expect(sans.servir("balises.creer", { nom: "x" })).toEqual({ ok: false, erreur: "permission_refusee", detail: "modele.modifier" });
  });

  it("(1.11) balises.afficher : masque ou montre une balise dans l'opération ; refus motivés", () => {
    const { etat, acces } = planche();
    const id = ok(servir(acces, "balises.creer", { nom: "Terrain naturel" })) as Id;
    expect(ok(servir(acces, "balises.afficher", { id, visible: false }))).toBeNull();
    expect(etat.modele.annotations?.balises[id]?.visible).toBe(false);
    expect(ok(servir(acces, "balises.afficher", { id, visible: true }))).toBeNull();
    expect(etat.modele.annotations?.balises[id]).toEqual({ id, nom: "Terrain naturel", couleur: "#2f7bd6", visible: true });
    expect(servir(acces, "balises.afficher", { id: "inconnue", visible: false })).toMatchObject({ ok: false, erreur: "objet_introuvable" });
    expect(servir(acces, "balises.afficher", { id, visible: "non" })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(servir(acces, "balises.afficher", { visible: false })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    const sans = creerServicesExtension({ id: "essai", permissions: ["modele.lire"] }, acces);
    expect(sans.servir("balises.afficher", { id, visible: false })).toEqual({ ok: false, erreur: "permission_refusee", detail: "modele.modifier" });
  });

  it("modele.lire en portée « monde » : tout le modèle en coordonnées du modèle, chemin et balise hérités", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: MODIF }, acces);
    s.debutAppel("commande.preparer");
    const murs = ok(s.servir("balises.creer", { nom: "Murs" })) as Id;
    ok(s.servir("modele.modifier", { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] }));
    const groupe = ok(s.servir("modele.modifier", { fonction: "grouper", arguments: [(ok(s.servir("modele.modifier", { fonction: "rectangle", arguments: [[10, 0, 0], [2, 0, 0], [0, 1, 0]] })) as Id) ] })) as Id;
    ok(s.servir("balises.appliquer", { ids: [groupe], balise: murs }));
    ok(s.servir("modele.modifier", { fonction: "deplacer", arguments: [[groupe], [0, 5, 0]] }));
    s.finAppel(true);
    const lu = ok(servir(acces, "modele.lire", { portee: "monde" })) as { portee: string; faces: { chemin: Id[]; balise: Id | null; points: number[][]; aire: number }[]; aretes: { chemin: Id[]; balise: Id | null; points: number[][] }[] };
    expect(lu.portee).toBe("monde");
    expect(lu.aretes.filter((a) => a.chemin.length === 0)).toHaveLength(1);
    const dedans = lu.aretes.filter((a) => a.chemin.length === 1);
    expect(dedans).toHaveLength(4);
    expect(dedans.every((a) => a.chemin[0] === groupe && a.balise === murs)).toBe(true);
    // Coordonnées du modèle : le groupe a été déplacé de 5 m en Y.
    expect(Math.min(...dedans.flatMap((a) => a.points.map((p) => p[1]!)))).toBeCloseTo(5, 9);
    expect(lu.faces).toHaveLength(1);
    expect(lu.faces[0]!.aire).toBeCloseTo(2, 9);
    // La lecture du contexte (1.0) est inchangée : le groupe y est un objet.
    const ctx = ok(servir(acces, "modele.lire", null)) as ModeleLu;
    expect(ctx.objets).toHaveLength(1);
    expect(ctx.aretes).toHaveLength(1);
    expect(servir(acces, "modele.lire", { portee: "tout" })).toMatchObject({ ok: false, erreur: "argument_invalide" });
    expect(etat.modele.annotations?.balises[murs]).toBeDefined();
  });
  it("modele.lire « monde » : une imbrication trop profonde est refusée, jamais lue en partie", () => {
    const { acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: MODIF }, acces);
    s.debutAppel("commande.preparer");
    let id = ok(s.servir("modele.modifier", { fonction: "cercle", arguments: [[0, 0, 0], 1] })) as Id[] | Id;
    for (let i = 0; i < MAX_PROFONDEUR_MONDE + 2; i++) id = ok(s.servir("modele.modifier", { fonction: "grouper", arguments: [Array.isArray(id) ? id : [id]] })) as Id;
    s.finAppel(true);
    expect(servir(acces, "modele.lire", { portee: "monde" })).toMatchObject({ ok: false, erreur: "argument_invalide", detail: expect.stringContaining("niveaux") });
  });

  it("modele.lire « monde » : un cercle déformé par une échelle non uniforme n'est plus annoncé comme cercle", () => {
    const { etat, acces } = planche();
    const s = creerServicesExtension({ id: "essai", permissions: MODIF }, acces);
    s.debutAppel("commande.preparer");
    const crees = ok(s.servir("modele.modifier", { fonction: "cercle", arguments: [[0, 0, 0], 1] })) as Id[];
    const groupe = ok(s.servir("modele.modifier", { fonction: "grouper", arguments: [crees] })) as Id;
    s.finAppel(true);
    type Lu = { aretes: { courbe?: { genre: string; rayon: number } | null }[] };
    const avant = ok(servir(acces, "modele.lire", { portee: "monde" })) as Lu;
    expect(avant.aretes.every((a) => a.courbe?.genre === "cercle" && Math.abs(a.courbe.rayon - 1) < 1e-9)).toBe(true);
    const o = etat.modele.racine.occurrences[groupe]!;
    etat.modele = { ...etat.modele, racine: { ...etat.modele.racine, occurrences: { ...etat.modele.racine.occurrences, [groupe]: { ...o, transformation: [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } } } };
    const apres = ok(servir(acces, "modele.lire", { portee: "monde" })) as Lu;
    expect(apres.aretes.length).toBe(avant.aretes.length);
    expect(apres.aretes.every((a) => !a.courbe)).toBe(true);
  });
});
