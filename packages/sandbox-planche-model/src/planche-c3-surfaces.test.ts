import { changerDonneesExtension } from "./donnees-extensions.js";
import { expect, it } from "vitest";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { lireModelePlanche } from "./delta.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { v3 } from "./vecteur.js";
import { releverSurfaces, saisirSurface, type PartMetre, type CitationSurface } from "./planche-c3-surfaces.js";

const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
const creation = creerLocal(sol, Object.keys(sol.racine.faces)[0]!, { numero:"T", nom:"Essai" });
if (!creation.ok) throw Error(creation.erreur);
const { modele, id } = creation;
const part: PartMetre = { genre:"part", local:id, source:"Convention d’essai", categorie:"SU", pourcentage:75 };
const citation: CitationSurface = { genre:"citation", document:"notice", source:"Essai p. 1", categorie:"SU", surface:16 };

it("ne déduit aucune règle d’un nom et refuse les sources vides", () => {
  const m = saisirSurface(modele, "notice", citation)!;
  expect(releverSurfaces(m)?.comparaisons[0]?.maquette).toBeNull();
  expect(saisirSurface(m, "part", {...part,source:" "})).toBeNull();
  expect(saisirSurface(m, "part", {...part,pourcentage:NaN})).toBeNull();
  expect(saisirSurface(m, "part", {...part,local:"absent"})).toBeNull();
  expect(saisirSurface(m, "notice", {...citation,source:""})).toBeNull();
});
it("recalcule depuis les contours, distingue les catégories et relit le document", () => {
  let m = saisirSurface(modele, "p", part)!;
  expect(saisirSurface(m, "doublon", part)).toBeNull();
  m = saisirSurface(m, "n", citation)!;
  m = saisirSurface(m, "p2", {...part, categorie:"SUB", pourcentage:0})!;
  m = saisirSurface(m, "c", {...citation, categorie:"SUB", document:"cerfa", surface:0})!;
  const r = releverSurfaces(lireModelePlanche(JSON.parse(JSON.stringify(m)))!)!;
  expect(r.parts[0]).toMatchObject({surface:20,retenue:15,contour:{repere:"local",trous:[]}});
  expect(r.parts[0]?.contour?.exterieur).toHaveLength(4);
  expect(r.comparaisons.map(c=>c.ecart)).toEqual([-1,0]);
  expect(releverSurfaces(saisirSurface(m, "p", null)!)?.comparaisons[0]?.ecart).toBeNull();
  expect(releverSurfaces(modele)?.parts).toHaveLength(0);
});
it("signale un local supprimé et invalide le total", () => {
  const m = saisirSurface(saisirSurface(modele,"p",part)!,"n",citation)!;
  const retrait = supprimerLocal(m,id);
  if (!retrait.ok) throw Error(retrait.erreur);
  const r = releverSurfaces(retrait.modele)!;
  expect(r.parts[0]?.contour).toBeNull();
  expect(r.comparaisons[0]).toMatchObject({maquette:null,ecart:null});
});

it("ne publie pas de total partiel si une seule des faces devient indisponible", () => {
  const autre = ajouterRectangle(modele, v3(10,0,0), v3(2,0,0), v3(0,3,0)).modele;
  const face = Object.keys(autre.racine.faces).find(k => !modele.racine.faces[k])!;
  const local = creerLocal(autre, face, { numero:"T2", nom:"Essai 2" });
  if (!local.ok) throw Error(local.erreur);
  let m = saisirSurface(local.modele, "p1", part)!;
  m = saisirSurface(m, "p2", { ...part, local:local.id, pourcentage:50 })!;
  m = saisirSurface(m, "n", { ...citation, surface:18 })!;
  expect(releverSurfaces(m)?.comparaisons[0]?.ecart).toBe(0);
  const retrait = supprimerLocal(m,local.id);
  if (!retrait.ok) throw Error(retrait.erreur);
  const bilan = releverSurfaces(retrait.modele)!;
  expect(bilan.parts.map(p=>p.retenue)).toEqual([15,null]);
  expect(bilan.categories[0]?.total).toBeNull();
  expect(bilan.comparaisons[0]?.ecart).toBeNull();
});

it("conserve les sources indépendantes et remplace la part sans la cumuler", () => {
  const m = saisirSurface(saisirSurface(modele,"p",part)!,"n",citation)!;
  const modifie = saisirSurface(m,"p",{...part,source:"Révision d’essai",pourcentage:25})!;
  expect(releverSurfaces(m)?.parts[0]?.retenue).toBe(15);
  const bilan = releverSurfaces(modifie)!;
  expect(bilan.parts).toHaveLength(1);
  expect(bilan.parts[0]).toMatchObject({source:"Révision d’essai",retenue:5});
  expect(bilan.comparaisons[0]).toMatchObject({source:"Essai p. 1",ecart:-11});
});

it("refuse le double comptage dans un dessin importé même si la catégorie contient des espaces", () => {
  const m = saisirSurface(modele, "p", part)!;
  const r = changerDonneesExtension(m, "planche-c3-surfaces", {genre:"projet"},
    {cle:"autre", valeur:{valeur:{...part, categorie:" SU "}}});
  if (!r.ok || !r.valeur) throw Error("Import impossible");
  expect(releverSurfaces(r.valeur.modele)).toBeNull();
  expect(releverSurfaces(m)?.categories[0]?.total).toBe(15);
});
