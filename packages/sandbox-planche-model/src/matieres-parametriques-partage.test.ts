/** #728 : un motif créé par une matière figure aussi dans le catalogue natif et peut servir ailleurs. */
import { describe, expect, it } from "vitest";
import {
  ajouterRectangle,
  modeleVide,
  modifierAnnotations,
} from "./geometrie-libre.js";
import {
  ajouterFenetre,
  ajouterSurface,
  composerFeuille,
  creerFeuille,
} from "./feuilles.js";
import {
  poserMatiereParametrique,
  type ParametresMatiere,
} from "./matieres-parametriques.js";
import { associerMotif } from "./plan-vectoriel.js";
import { IMAGES_TEXTURES_MAX_PLANCHE } from "./textures.js";
import { v3 } from "./vecteur.js";

const params: ParametresMatiere = {
  genre: "brique",
  appareil: "panneresse",
  longueur: 0.22,
  hauteur: 0.065,
  joint: 0.01,
  couleurs: ["#a5532f"],
  couleurJoint: "#d9d2c4",
  graine: 7,
};
const img = {
  empreinte: "c".repeat(64),
  image: "data:image/png;base64,iVBORw0KGgo=",
  largeurPx: 460,
  hauteurPx: 300,
};
const budget = IMAGES_TEXTURES_MAX_PLANCHE;
const L = {
  projet: "Projet",
  phase: "Phase",
  titre: "Titre",
  date: "Date",
  numero: "N°",
  indice: "Indice",
  echelles: "Échelles",
  vueDessus: "Dessus",
};
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r).slice(0, 160));
  return r as Extract<T, { ok: true }>;
};
function source() {
  const m = ajouterRectangle(
    modeleVide(),
    v3(0, 0, 0),
    v3(4, 0, 0),
    v3(0, 3, 0),
  ).modele;
  const p = ok(
    poserMatiereParametrique(
      m,
      "A",
      { ...params, pasPapier: 1.5 },
      img,
      budget,
    ),
  );
  return { ...p, motif: p.modele.annotations!.materiaux[p.id]!.motif! };
}

describe("F12.7a : régénération à périmètre local", () => {
  it("une seconde matière liée via Plan vectoriel conserve sa hachure", () => {
    const a = source();
    const m = modifierAnnotations(a.modele, (x, gen) => {
      const id = gen("m");
      x.materiaux[id] = { id, nom: "B", couleur: "#817251" };
    }).modele;
    const b = Object.values(m.annotations!.materiaux).find(
      (x) => x.nom === "B",
    )!;
    const lie = ok(associerMotif(m, b.id, a.motif)).modele;
    const r = ok(
      poserMatiereParametrique(
        lie,
        "A",
        { ...params, pasPapier: 3 },
        img,
        budget,
        a.id,
      ),
    );
    const x = r.modele.annotations!;
    expect(x.motifs?.[x.materiaux[b.id]!.motif!]?.familles[0]?.dy).toBe(1.5);
    expect(x.motifs?.[x.materiaux[a.id]!.motif!]?.familles[0]?.dy).toBe(3);
    expect(x.materiaux[b.id]!.motif).toBe(a.motif);
    expect(x.materiaux[a.id]!.motif).not.toBe(a.motif);
  });
  it("n'ajoute aucun doublon tant que la hachure partagée n'a pas changé", () => {
    const a = source();
    const m = modifierAnnotations(a.modele, (x, gen) => {
      const id = gen("m");
      x.materiaux[id] = { id, nom: "B", couleur: "#817251", motif: a.motif };
    }).modele;
    const r = ok(
      poserMatiereParametrique(
        m,
        "A",
        { ...params, pasPapier: 1.5, couleurs: ["#886126"] },
        img,
        budget,
        a.id,
      ),
    );
    expect(r.modele.annotations!.materiaux[a.id]!.motif).toBe(a.motif);
    expect(Object.keys(r.modele.annotations!.motifs ?? {})).toEqual([a.motif]);
  });
  it("désactiver la hachure de A ne fait pas disparaître une surface hachurée en feuille", () => {
    const a = source(),
      f = ok(creerFeuille(a.modele, { nom: "Témoin", numero: "A101" }));
    const w = ok(
      ajouterFenetre(f.modele, f.id, {
        scene: null,
        coupe: "aucune",
        echelle: 100,
        x: 36,
        y: 32,
      }),
    );
    const m = ok(
      ajouterSurface(
        w.modele,
        f.id,
        w.id,
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 0, y: 2 },
        ],
        "Témoin",
        a.motif,
      ),
    ).modele;
    const r = ok(poserMatiereParametrique(m, "A", params, img, budget, a.id));
    const x = r.modele.annotations!;
    expect(x.materiaux[a.id]!.motif).toBeUndefined();
    expect(x.motifs?.[a.motif]?.familles[0]?.dy).toBe(1.5);
    expect(x.feuilles![f.id]!.fenetres[0]!.surfaces?.[0]?.motif).toBe(a.motif);
    expect(
      composerFeuille(r.modele, x.feuilles![f.id]!, L).primitives.some(
        (p) => p.genre === "poche" && p.motif?.id === a.motif,
      ),
    ).toBe(true);
  });
});
