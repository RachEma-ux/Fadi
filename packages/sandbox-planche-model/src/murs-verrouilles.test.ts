import { describe, expect, it } from "vitest";
import { modifierBalise } from "./balises-l4.js";
import { modifierBaie, poserBaie, repererBaie, retirerBaie, type SaisieBaie } from "./baies.js";
import { suivreCopiesEtMurs } from "./copie-fiches.js";
import { etirer } from "./etirer-f02.js";
import { type Modele, baliserOccurrences, copier, deplacer, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, renommerOccurrence, verrouillerOccurrences } from "./geometrie-libre.js";
import { joindreMurs, scinderMur } from "./murs-scinder.js";
import { poserMenuiserie } from "./menuiseries-generees.js";
import { ajusterMursSousToiture, detacherMursSousToiture, modifierCouchesMur, mursDuModele, mursVerrouillesLaisses, poserMurs, reconstruireMur, suivreMursDeplaces, texteMurVerrouille, verrouMur } from "./murs.js";
import { ajouterNiveau, modifierNiveau } from "./niveaux.js";
import { modifierToiture, oublierToiture, poserToiture } from "./toitures.js";
import { creerTypeMur, modifierTypeMur, remplacerTypeMurs, typeDepuisMur } from "./types-murs.js";
import { v3 } from "./vecteur.js";

/** X-211 : un mur verrouillé, par lui-même ou par sa balise, ne change jamais ; la commande dit lequel et pourquoi. */
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
const COUCHES = [{ nom: "Parement", epaisseur: 0.1 }, { nom: "Bloc", epaisseur: 0.15 }];
const BAIE: SaisieBaie = { genre: "fenetre", distance: 1.2, largeur: 1, hauteur: 0.8, allege: 1, vantaux: 2, main: "gauche", cote: "gauche" };
const TOIT = { type: "deux-pans" as const, pente: 30, epaisseur: 0.2, decalage: 2.5 };
const CONTOUR = [v3(-1, -2, 0), v3(5, -2, 0), v3(5, 2, 0), v3(-1, 2, 0)];

const mur = (m: Modele, id: string) => m.annotations!.murs![id]!;
const groupe = (m: Modele, id: string) => m.racine.occurrences[mur(m, id).occurrence]!;
/** Tout ce qui fait le mur : sa fiche, son groupe et sa forme. */
const etat = (m: Modele, id: string) => JSON.stringify([mur(m, id), groupe(m, id), m.definitions[groupe(m, id).definition]]);

type Verrou = "balise" | "objet";
function verrouiller(m: Modele, id: string, par: Verrou): Modele {
  if (par === "objet") return verrouillerOccurrences(m, [mur(m, id).occurrence], true).modele;
  let balise = "";
  const b = modifierAnnotations(m, (a, nouvelId) => {
    balise = nouvelId("b");
    a.balises[balise] = { id: balise, nom: "Existant", couleur: "#000000", visible: true };
  }).modele;
  return modifierBalise(baliserOccurrences(b, [mur(m, id).occurrence], balise).modele, balise, { verrouillee: true }).modele;
}
const unMur = (p: Parameters<typeof poserMurs>[2] = P) => {
  const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], p));
  return { m: renommerOccurrence(r.modele, mur(r.modele, r.ids[0]!).occurrence, "Mur nord").modele, id: r.ids[0]! };
};
const poseToit = (murs: readonly string[] | undefined, m: Modele) => poserToiture(m, CONTOUR, { ...TOIT, ...(murs ? { murs } : {}) }, null);

describe.each<Verrou>(["balise", "objet"])("mur verrouillé par %s", (par) => {
  it("toiture posée, changée ou détachée : refusée avant toute reconstruction, avec le mur en cause", () => {
    const { m, id } = unMur();
    const seul = verrouiller(m, id, par);
    expect(poseToit([id], seul)).toEqual({ ok: false, erreur: "mur-verrouille", mur: id });

    const pose = ok(poseToit([id], m));
    const v = verrouiller(pose.modele, id, par);
    const avant = etat(v, id);
    expect(modifierToiture(v, pose.id, { pente: 40 })).toEqual({ ok: false, erreur: "mur-verrouille", mur: id });
    expect(detacherMursSousToiture(v, pose.id)).toEqual({ ok: false, erreur: "mur-verrouille", mur: id });
    expect(ajusterMursSousToiture(v, pose.id, [id], { niveau: null, pans: mur(v, id).profilToiture!.pans })).toEqual({ ok: false, erreur: "mur-verrouille", mur: id });
    expect(oublierToiture(v, pose.id)).toBe(v);
    expect(etat(v, id)).toBe(avant);
  });

  it("baie posée, changée, repérée ou retirée : refusée", () => {
    const { m, id } = unMur();
    const b = ok(poserBaie(m, id, BAIE));
    const v = verrouiller(b.modele, id, par);
    const refus = { ok: false, erreur: "mur-verrouille", mur: id };
    expect(poserBaie(v, id, { ...BAIE, distance: 2.5 })).toEqual(refus);
    expect(modifierBaie(v, id, b.id, { largeur: 0.8 })).toEqual(refus);
    expect(repererBaie(v, id, b.id, "F-12")).toEqual(refus);
    expect(retirerBaie(v, id, b.id)).toEqual(refus);
  });

  it("menuiserie posée dans une baie déjà là : un objet à part, le mur n'est ni percé ni reconstruit", () => {
    const { m, id } = unMur();
    const b = ok(poserBaie(m, id, BAIE));
    const v = verrouiller(b.modele, id, par);
    const r = ok(poserMenuiserie(v, id, b.id, { dormant: 0.05, profondeur: 0.07, ouvrant: 0.05, vitrage: 0.024, seuil: 0, pose: "tableau", decalage: 0.05, colonnes: 1, rangees: 1, petitBois: 0 }));
    const forme = (x: Modele) => JSON.stringify([groupe(x, id), x.definitions[groupe(x, id).definition]]);
    expect(forme(r.modele)).toBe(forme(v));
    expect(mur(r.modele, id).signature).toBe(mur(v, id).signature);
    expect(poserMenuiserie(verrouiller(m, id, par), id, "F1", { dormant: 0.05, profondeur: 0.07, ouvrant: 0.05, vitrage: 0.024, seuil: 0, pose: "tableau", decalage: 0.05, colonnes: 1, rangees: 1, petitBois: 0 })).toEqual({ ok: false, erreur: "baie-absente" });
  });

  it("couches et type du mur : refusés ; un type changé laisse le mur verrouillé et le nomme", () => {
    const { m, id } = unMur();
    const t = ok(creerTypeMur(m, "Façade", COUCHES));
    const v = verrouiller(t.modele, id, par);
    expect(modifierCouchesMur(v, id, COUCHES)).toEqual({ ok: false, erreur: "mur-verrouille", mur: id });
    expect(remplacerTypeMurs(v, [id], t.id)).toMatchObject({ ok: false, erreur: "mur-verrouille", murs: [id] });
    expect(typeDepuisMur(v, id, "Depuis le mur")).toMatchObject({ ok: false, erreur: "mur-verrouille", murs: [id] });

    const range = verrouiller(ok(remplacerTypeMurs(t.modele, [id], t.id)).modele, id, par);
    const avant = etat(range, id);
    const r = ok(modifierTypeMur(range, t.id, { couches: [{ nom: "Bloc", epaisseur: 0.3 }] }));
    expect(r.nonReconstruits).toEqual([id]);
    expect(etat(r.modele, id)).toBe(avant);
  });

  it("scindé, joint ou étiré : refusé", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)], [v3(5, 0, 0), v3(8, 0, 0)], [v3(6, -1, 0), v3(6, -3, 0)]], P));
    const [a, b, c] = r.ids as [string, string, string];
    const va = verrouiller(r.modele, a, par);
    expect(scinderMur(va, a, 2)).toEqual({ ok: false, erreur: "mur-verrouille", mur: a });
    expect(joindreMurs(va, a, b)).toEqual({ ok: false, erreur: "mur-verrouille", mur: a });
    // Fusion : le second mur disparaîtrait dans le premier.
    expect(joindreMurs(va, b, a)).toEqual({ ok: false, erreur: "mur-verrouille", mur: a });
    // Un autre mur amené contre un mur verrouillé : permis, le mur verrouillé reste tel quel.
    const vb = verrouiller(r.modele, b, par);
    const avant = etat(vb, b);
    const j = ok(joindreMurs(vb, c, b));
    expect(etat(j.modele, b)).toBe(avant);
    const regle = { appliquer: (p: { x: number; y: number; z: number }) => (p.x > 3 ? v3(p.x + 1, p.y, p.z) : v3(p.x, p.y, p.z)), genre: (p: { x: number }) => (p.x > 3 ? "deplace" as const : "fixe" as const) };
    expect(() => etirer(va, [mur(va, a).occurrence], regle)).toThrow(/verrouillé/);
  });

  it("mur voisin posé ou déplacé : le mur verrouillé garde sa forme, son groupe et sa fiche ; il est nommé", () => {
    const { m, id } = unMur();
    const v = verrouiller(m, id, par);
    const avant = etat(v, id);
    const r = ok(poserMurs(v, [[v3(4, 0, 0), v3(4, 3, 0)]], P));
    expect(etat(r.modele, id)).toBe(avant);
    expect(r.jonctions).toContain("voisin-verrouille");
    expect(r.jonctions).not.toContain("voisin-modifie");
    expect(mursVerrouillesLaisses(v, r.modele)).toEqual([id]);

    const loin = ok(poserMurs(v, [[v3(5, 0, 0), v3(5, 3, 0)]], P));
    expect(mursVerrouillesLaisses(v, loin.modele)).toEqual([]);
    const bouge = suivreMursDeplaces(deplacer(loin.modele, [mur(loin.modele, loin.ids[0]!).occurrence], v3(-1, 0, 0)).modele);
    expect(mur(bouge, loin.ids[0]!).axe[0]!.x).toBeCloseTo(4, 9);
    expect(etat(bouge, id)).toBe(avant);
    expect(mursVerrouillesLaisses(loin.modele, bouge)).toEqual([id]);
  });

  it("aucune reconstruction directe ne passe, et l'altitude du niveau ne l'emporte pas", () => {
    const { m, id } = unMur();
    expect(reconstruireMur(verrouiller(m, id, par), id)).toBeNull();
    const n = ok(ajouterNiveau(m, { nom: "RDC", altitude: 0, hauteur: 3 }));
    const v = verrouiller(rattacherOccurrencesNiveau(n.modele, [mur(n.modele, id).occurrence], n.id).modele, id, par);
    expect(modifierNiveau(v, n.id, { nom: "RDC", altitude: 1, hauteur: 3 })).toEqual({ ok: false, erreur: "verrou" });
    expect(modifierNiveau(v, n.id, { nom: "Rez", altitude: 0, hauteur: 3 }).ok).toBe(true);
  });

  it("dit quel mur et pourquoi", () => {
    const { m, id } = unMur();
    expect(texteMurVerrouille(m, id)).toBeNull();
    expect(texteMurVerrouille(verrouiller(m, id, par), id)).toBe(par === "balise"
      ? "Le mur « Mur nord » reste tel quel : sa balise « Existant » est verrouillée. Déverrouillez-la (panneau Balises) pour le modifier."
      : "Le mur « Mur nord » reste tel quel : il est verrouillé. Déverrouillez-le (Info entité ou menu contextuel) pour le modifier.");
  });
});

it("verrouillé par lui-même et par sa balise : les deux sont dits", () => {
  const { m, id } = unMur();
  expect(texteMurVerrouille(verrouiller(verrouiller(m, id, "balise"), id, "objet"), id)).toBe("Le mur « Mur nord » reste tel quel : il est verrouillé, et sa balise « Existant » aussi. Déverrouillez les deux (Info entité et panneau Balises) pour le modifier.");
});

it("copier un mur dont la balise est verrouillée donne un vrai mur, l'original ne change pas", () => {
  const { m: libre, id } = unMur();
  const m = verrouiller(libre, id, "balise");
  const w = m.annotations!.murs![id]!;
  const { modele } = suivreCopiesEtMurs(m, copier(m, [w.occurrence], v3(0, 10, 0)).modele);
  const murs = mursDuModele(modele);
  expect(murs).toHaveLength(2);
  expect(modele.annotations!.murs![id]).toEqual(w);
  const copie = murs.find((x) => x.id !== id)!;
  expect(copie.epaisseur).toBe(w.epaisseur);
  expect(verrouMur(modele, copie)).toEqual({ objet: false, balise: "Existant" });
});

it("sans verrou, le voisin suit comme avant et rien n'est annoncé", () => {
  const { m, id } = unMur();
  const r = ok(poserMurs(m, [[v3(4, 0, 0), v3(4, 3, 0)]], P));
  expect(etat(r.modele, id)).not.toBe(etat(m, id));
  expect(mursDuModele(r.modele)).toHaveLength(2);
  expect(mursVerrouillesLaisses(m, r.modele)).toEqual([]);
});
