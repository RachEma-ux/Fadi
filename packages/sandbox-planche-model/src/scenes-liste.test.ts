import { describe, expect, it } from "vitest";
import type { Scene } from "./annotations.js";
import { ajouterScenes } from "./balises-l4.js";
import { type Modele, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import {
  creerDossierScenes,
  decalerDansListe,
  deplacerDansListe,
  dossiersScenes,
  dupliquerScene,
  feuillesCitantScene,
  listeScenes,
  nomCopieScene,
  nomNouveauDossier,
  renommerDossierScenes,
  renommerScene,
  scenesOrdonnees,
  supprimerDossierScenes,
} from "./scenes-liste.js";

const camera = (nom: string): Omit<Scene, "id"> => ({ nom, position: { x: 10, y: -10, z: 8 }, cible: { x: 0, y: 0, z: 0 }, champDeVision: 35, projection: "perspective" });
const avecScenes = (...noms: string[]): { m: Modele; ids: string[] } => {
  const r = ajouterScenes(modeleVide(), noms.map(camera));
  return { m: r.modele, ids: r.extra };
};
const noms = (m: Modele) => scenesOrdonnees(m).map((s) => s.nom);
const ok = <R extends { ok: boolean }>(r: R | null): Extract<R, { ok: true }> => {
  if (!r || !r.ok) throw new Error(`refus : ${JSON.stringify(r)}`);
  return r as Extract<R, { ok: true }>;
};
const arbre = (m: Modele) => listeScenes(m).map((e) => (e.genre === "scene" ? e.scene.nom : `[${e.dossier.nom}: ${e.scenes.map((s) => s.nom).join(", ")}]`));

describe("liste des scènes (F14, lot 1)", () => {
  it("sans rang : ordre de création, Planches antérieures inchangées", () => {
    const { m } = avecScenes("A", "B", "C");
    expect(noms(m)).toEqual(["A", "B", "C"]);
    expect(dossiersScenes(m)).toEqual([]);
  });

  it("renommer : nom seul changé, nom vide refusé", () => {
    const { m, ids } = avecScenes("A", "B");
    const r = ok(renommerScene(m, ids[0]!, "  Vue d'ensemble "));
    expect(r.modele.annotations!.scenes![ids[0]!]!.nom).toBe("Vue d'ensemble");
    expect(r.modele.annotations!.scenes![ids[0]!]!.position).toEqual(m.annotations!.scenes![ids[0]!]!.position);
    expect(renommerScene(m, ids[0]!, "  ").ok).toBe(false);
    expect(renommerScene(m, "v999", "X").ok).toBe(false);
  });

  it("dupliquer : copie juste après la source, même dossier, nouvel identifiant, état gardé", () => {
    const { m: m0, ids } = avecScenes("A", "B", "C");
    const m1 = modifierAnnotations(m0, (a) => {
      a.scenes[ids[1]!] = { ...a.scenes[ids[1]!]!, echelle: 100, etat: { balisesVisibles: [], plansActifs: [], masques: [], style: "filaire" } };
    }).modele;
    const r = ok(dupliquerScene(m1, ids[1]!, nomCopieScene(m1, "B")));
    expect(noms(r.modele)).toEqual(["A", "B", "B (copie)", "C"]);
    const copie = r.modele.annotations!.scenes![r.id]!;
    expect(copie.id).not.toBe(ids[1]);
    expect(copie.echelle).toBe(100);
    expect(copie.etat?.style).toBe("filaire");
    expect(nomCopieScene(r.modele, "B")).toBe("B (copie 2)");
  });

  it("dossier : créé à la fin, scènes rangées dedans, un seul niveau", () => {
    const { m, ids } = avecScenes("Vue", "Sud", "Est", "Entrée");
    const d = ok(creerDossierScenes(m, "Façades"));
    expect(arbre(d.modele)).toEqual(["Vue", "Sud", "Est", "Entrée", "[Façades: ]"]);
    let x = ok(deplacerDansListe(d.modele, { genre: "dossier", id: d.id }, null, 1)).modele;
    x = ok(deplacerDansListe(x, { genre: "scene", id: ids[1]! }, d.id, 0)).modele;
    x = ok(deplacerDansListe(x, { genre: "scene", id: ids[2]! }, d.id, 9)).modele;
    expect(arbre(x)).toEqual(["Vue", "[Façades: Sud, Est]", "Entrée"]);
    expect(noms(x)).toEqual(["Vue", "Sud", "Est", "Entrée"]);
    const d2 = ok(creerDossierScenes(x, nomNouveauDossier(x, "Nouveau dossier")));
    expect(deplacerDansListe(d2.modele, { genre: "dossier", id: d2.id }, d.id, 0).ok).toBe(false);
    expect(nomNouveauDossier(ok(creerDossierScenes(x, "Nouveau dossier")).modele, "Nouveau dossier")).toBe("Nouveau dossier 2");
  });

  it("dupliquer dans un dossier garde le dossier", () => {
    const { m, ids } = avecScenes("Sud", "Est");
    const d = ok(creerDossierScenes(m, "Façades"));
    let x = ok(deplacerDansListe(d.modele, { genre: "scene", id: ids[0]! }, d.id, 0)).modele;
    x = ok(deplacerDansListe(x, { genre: "scene", id: ids[1]! }, d.id, 1)).modele;
    const r = ok(dupliquerScene(x, ids[0]!, "Sud bis"));
    expect(arbre(r.modele)).toEqual(["[Façades: Sud, Sud bis, Est]"]);
  });

  it("supprimer un dossier remet ses scènes hors dossier, à sa place", () => {
    const { m, ids } = avecScenes("Vue", "Sud", "Est", "Entrée");
    const d = ok(creerDossierScenes(m, "Façades"));
    let x = ok(deplacerDansListe(d.modele, { genre: "dossier", id: d.id }, null, 1)).modele;
    x = ok(deplacerDansListe(x, { genre: "scene", id: ids[1]! }, d.id, 0)).modele;
    x = ok(deplacerDansListe(x, { genre: "scene", id: ids[2]! }, d.id, 1)).modele;
    const r = ok(supprimerDossierScenes(x, d.id));
    expect(arbre(r.modele)).toEqual(["Vue", "Sud", "Est", "Entrée"]);
    expect(dossiersScenes(r.modele)).toEqual([]);
    expect(r.modele.annotations?.reglages?.dossiersScenes).toBeUndefined();
    expect(Object.values(r.modele.annotations!.scenes!).every((s) => s.dossier === undefined)).toBe(true);
  });

  it("monter et descendre dans le conteneur ; rien en tête ou en queue", () => {
    const { m, ids } = avecScenes("A", "B", "C");
    const x = ok(decalerDansListe(m, { genre: "scene", id: ids[2]! }, -1)).modele;
    expect(noms(x)).toEqual(["A", "C", "B"]);
    expect(decalerDansListe(x, { genre: "scene", id: ids[0]! }, -1)).toBeNull();
    expect(decalerDansListe(x, { genre: "scene", id: ids[1]! }, 1)).toBeNull();
  });

  it("une scène ajoutée après un rangement vient à la fin", () => {
    const { m, ids } = avecScenes("A", "B");
    const x = ok(deplacerDansListe(m, { genre: "scene", id: ids[1]! }, null, 0)).modele;
    const y = ajouterScenes(x, [camera("C")]).modele;
    expect(noms(y)).toEqual(["B", "A", "C"]);
  });

  it("renommer un dossier ; dossier inconnu refusé", () => {
    const { m } = avecScenes("A");
    const d = ok(creerDossierScenes(m, "X"));
    expect(dossiersScenes(ok(renommerDossierScenes(d.modele, d.id, "Intérieurs")).modele)[0]!.nom).toBe("Intérieurs");
    expect(renommerDossierScenes(d.modele, "k999", "Y").ok).toBe(false);
    expect(supprimerDossierScenes(d.modele, "k999").ok).toBe(false);
  });

  it("feuilles citant une scène", () => {
    const { m, ids } = avecScenes("A", "B");
    const x = modifierAnnotations(m, (a) => {
      a.feuilles["f1"] = { id: "f1", numero: "A3", nom: "Façades", indice: "", format: 3, sens: "paysage", cartouche: { projet: "", phase: "", date: "" }, fenetres: [{ id: "v50", scene: ids[0]!, echelle: 100, coupe: null, x: 10, y: 10 }] };
    }).modele;
    expect(feuillesCitantScene(x, ids[0]!).map((f) => f.numero)).toEqual(["A3"]);
    expect(feuillesCitantScene(x, ids[1]!)).toEqual([]);
  });
});
