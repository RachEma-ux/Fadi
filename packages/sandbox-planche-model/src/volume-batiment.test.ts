import { describe, expect, it } from "vitest";
import { ajouterRectangle, boiteOccurrence, effacerEntites, grouper, modeleVide, pousserTirer, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, niveauxTries } from "./niveaux.js";
import { mursDuModele } from "./murs.js";
import { dallesDuModele } from "./dalles.js";
import { apercuVolumeBatiment, creerBatimentDepuisVolume, etagesDuVolume, lireVolume, nomDuNiveau, type ParametresVolumeBatiment } from "./volume-batiment.js";
import { v3 } from "./vecteur.js";

/** Volume d'esquisse : rectangle L × l à z = 0, tiré de h, groupé. */
function volume(L: number, l: number, h: number): { m: Modele; occ: string } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(L, 0, 0), v3(0, l, 0)).modele;
  const f = Object.keys(m.racine.faces)[0]!;
  const n = m.racine.faces[f]!.normale.z;
  m = pousserTirer(m, f, n >= 0 ? h : -h).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom: "Esquisse" });
  return { m: g.modele, occ: g.occurrence };
}

const P: ParametresVolumeBatiment = { hauteurEtage: 2.8, epaisseurMurs: 0.2, coteMurs: "interieur", epaisseurDalles: 0.2, premierNom: "R", premiereAltitude: 0 };

describe("volume vers bâtiment (cas 4, lot C1, suite point 5a)", () => {
  it("face latérale percée (ouverture) : refus dit, rien n'est converti (relecture #620)", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const f = Object.keys(m.racine.faces)[0]!;
    m = pousserTirer(m, f, m.racine.faces[f]!.normale.z >= 0 ? 9 : -9).modele;
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, v3(1, 0, 2), v3(2, 0, 0), v3(0, 0, 3)).modele;
    const ouverture = Object.keys(m.racine.faces).filter((k) => !avant.has(k));
    expect(ouverture).toHaveLength(1);
    m = effacerEntites(m, ouverture).modele;
    const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom: "Esquisse" });
    expect(lireVolume(g.modele, g.occurrence)).toEqual({ erreur: "face-percee" });
    const r = creerBatimentDepuisVolume(g.modele, g.occurrence, P);
    expect(r.ok).toBe(false);
  });

  it("noms et étages : R → R+1, R+2 ; le dernier étage prend le reste (20c)", () => {
    expect([0, 1, 2].map((k) => nomDuNiveau("R", k))).toEqual(["R", "R+1", "R+2"]);
    expect(nomDuNiveau("RDC", 2)).toBe("R+2");
    expect(nomDuNiveau("R+3", 1)).toBe("R+4");
    expect(nomDuNiveau("Niveau bas", 1)).toBe("Niveau bas +1");
    expect(etagesDuVolume(8.4, 2.8)).toEqual([2.8, 2.8, 2.8]);
    expect(etagesDuVolume(9, 2.8)).toEqual([2.8, 2.8, 3.4]);
    expect(etagesDuVolume(2, 2.8)).toEqual([2]);
  });

  it("aperçu d'un volume 10 × 8 × 8,40 : 3 étages, 4 murs chacun, 80 m² indicatifs, rien de modifié", () => {
    const { m, occ } = volume(10, 8, 8.4);
    const a = apercuVolumeBatiment(m, occ, P);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.etages.map((e) => [e.nom, e.altitude, e.murs])).toEqual([["R", 0, 4], ["R+1", 2.8, 4], ["R+2", 5.6, 4]]);
    expect(a.etages[0]!.surface).toBeCloseTo(80, 6);
  });

  it("créer : 3 niveaux, 3 dalles, 12 murs rattachés, murs à l'intérieur du contour, volume masqué (20a)", () => {
    const { m, occ } = volume(10, 8, 8.4);
    const r = creerBatimentDepuisVolume(m, occ, P);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n = niveauxTries(r.modele);
    expect(n.map((x) => x.nom).sort()).toEqual(["R", "R+1", "R+2"]);
    expect(dallesDuModele(r.modele)).toHaveLength(3);
    const murs = mursDuModele(r.modele);
    expect(murs).toHaveLength(12);
    for (const w of murs) {
      const o = r.modele.racine.occurrences[w.occurrence]!;
      expect(o.niveau).toBeDefined();
      expect(w.hauteur).toBeCloseTo(2.6, 6);
    }
    // Murs à l'intérieur : axe sur le contour, référence « exterieur » (face extérieure = contour, contour trigonométrique).
    expect(new Set(murs.map((w) => w.reference))).toEqual(new Set(["exterieur"]));
    for (const w of murs) {
      const b = boiteOccurrence(r.modele, w.occurrence)!;
      expect(b.min.x).toBeGreaterThan(-1e-6);
      expect(b.min.y).toBeGreaterThan(-1e-6);
      expect(b.max.x).toBeLessThan(10 + 1e-6);
      expect(b.max.y).toBeLessThan(8 + 1e-6);
      expect(b.max.z).toBeLessThan(8.4 + 1e-6);
    }
    // Murs du R+1 posés sur sa dalle : pied à 2,80 + 0,20.
    const r1 = n.find((x) => x.nom === "R+1")!;
    const mursR1 = murs.filter((w) => r.modele.racine.occurrences[w.occurrence]!.niveau === r1.id);
    expect(mursR1).toHaveLength(4);
    expect(mursR1[0]!.axe[0]!.z).toBeCloseTo(3.0, 6);
    expect(r.modele.racine.occurrences[occ]!.masquee).toBe(true);
  });

  it("dernier étage plus haut quand la hauteur n'est pas un multiple (20c)", () => {
    const { m, occ } = volume(6, 5, 9);
    const r = creerBatimentDepuisVolume(m, occ, P);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.etages.map((e) => e.hauteur)).toEqual([2.8, 2.8, 3.4]);
  });

  it("refus : niveau de même nom, réglage illisible, objet qui n'est pas un volume, verrouillé, étage trop bas", () => {
    const { m, occ } = volume(10, 8, 8.4);
    const avecR = ajouterNiveau(m, { nom: "r+1", altitude: 10, hauteur: 3 });
    expect(avecR.ok).toBe(true);
    if (avecR.ok) expect(apercuVolumeBatiment(avecR.modele, occ, P)).toMatchObject({ ok: false, erreur: "nom-pris" });
    expect(apercuVolumeBatiment(m, occ, { ...P, hauteurEtage: 0 })).toMatchObject({ ok: false, erreur: "reglage" });
    expect(apercuVolumeBatiment(m, occ, { ...P, premierNom: "  " })).toMatchObject({ ok: false, erreur: "reglage" });
    expect(apercuVolumeBatiment(m, occ, { ...P, hauteurEtage: 8.4, epaisseurDalles: 9 })).toMatchObject({ ok: false, erreur: "trop-bas" });
    expect(apercuVolumeBatiment(m, "o999", P)).toMatchObject({ ok: false, erreur: "absent" });
    const verrou: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ]: { ...m.racine.occurrences[occ]!, verrouille: true } } } };
    expect(apercuVolumeBatiment(verrou, occ, P)).toMatchObject({ ok: false, erreur: "verrouille" });
    // Rectangle plat groupé : pas un volume.
    const plat = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const g = grouper(plat, [...Object.keys(plat.racine.faces), ...Object.keys(plat.racine.aretes)]);
    expect(apercuVolumeBatiment(g.modele, g.occurrence, P)).toMatchObject({ ok: false, erreur: "pas-un-volume" });
  });
});
