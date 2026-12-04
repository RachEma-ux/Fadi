/**
 * Famille F02 « Modification et déformation », lots 0 et 1 (maquettes validées le 29 novembre 2026, point 23) : socle
 * « déplacer des sommets », Lire la pente, Rendre coplanaire, Ligne à pente imposée (Tab : hauteur / longueur).
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ERREUR_FACE_RECOUPEE, adoucirAretes, ajouterRectangle, contexte, deplacerSommets, modeleVide } from "./geometrie-libre.js";
import { changerUnite } from "./saisie-projet.js";
import { lireAltitude } from "./outils/rendre-coplanaire.js";
import { ErreurCoplanaire, apercuCoplanaire, genreLecture, penteDeNormale, penteDeSegment, planMoyen, rendreCoplanaire, sommetsDeLaSelection } from "./modification-f02.js";
import { analyserSaisie } from "./saisie-vcb.js";
import { boite, clicVers, echap, partie, saisie, survolVers, touche } from "./outils/essais-modification.js";
import { machineLirePente } from "./outils/lire-pente.js";
import { machineRendreCoplanaire } from "./outils/rendre-coplanaire.js";
import { machineLigne } from "./outils/ligne.js";
import { MACHINES_F02 } from "./outils/registre-f02.js";
import { machineParId } from "./outils/index.js";
import { outilParId } from "./catalogue-outils.js";
import { entreeOutil } from "./registre-sandbox.js";
import { v3 } from "./vecteur.js";

const rad = (d: number) => (d * Math.PI) / 180;
/** Sommets du dessus d'une boîte (z = h), dans l'ordre (0,0) (a,0) (a,b) (0,b). */
function dessus(m: Modele, a: number, b: number, h: number): Id[] {
  const c = contexte(m);
  const trouver = (x: number, y: number) => Object.values(c.sommets).find((s) => Math.abs(s.position.x - x) < 1e-9 && Math.abs(s.position.y - y) < 1e-9 && Math.abs(s.position.z - h) < 1e-9)!.id;
  return [trouver(0, 0), trouver(a, 0), trouver(a, b), trouver(0, b)];
}
const facesDuDessus = (m: Modele, s: readonly Id[]) => Object.values(contexte(m).faces).filter((f) => f.exterieur.every((x) => s.includes(x))).map((f) => f.id);
const z = (m: Modele, s: Id) => contexte(m).sommets[s]!.position.z;

describe("F02 lot 0 : socle « déplacer des sommets »", () => {
  it("revue #624 : une face restée plane mais dont deux bords se croiseraient est refusée, modèle inchangé", () => {
    const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const s = Object.values(contexte(m).sommets).find((x) => Math.abs(x.position.x - 4) < 1e-9 && Math.abs(x.position.y - 3) < 1e-9)!.id;
    expect(() => deplacerSommets(m, new Map([[s, v3(-1, 1, 0)]]))).toThrow(ERREUR_FACE_RECOUPEE);
    expect(deplacerSommets(m, new Map([[s, v3(3, 2, 0)]])).extra).toEqual({ deplaces: 1, pliees: 0 });
  });
  it("deux sommets montés ensemble : faces restées planes, aucune pliée, un pas", () => {
    const m = boite(4, 3, 1);
    const [, , c, d] = dessus(m, 4, 3, 1);
    const r = deplacerSommets(m, new Map([[c!, v3(4, 3, 2)], [d!, v3(0, 3, 2)]]));
    expect(r.extra).toEqual({ deplaces: 2, pliees: 0 });
    expect(Object.keys(r.modele.racine.faces)).toHaveLength(6);
  });
  it("un seul sommet monté : la face du dessus n'est plus plane, elle est pliée", () => {
    const m = boite(4, 3, 1);
    const [a] = dessus(m, 4, 3, 1);
    const r = deplacerSommets(m, new Map([[a!, v3(0, 0, 1.2)]]));
    expect(r.extra.pliees).toBeGreaterThanOrEqual(1);
    expect(Object.keys(r.modele.racine.faces).length).toBeGreaterThan(6);
  });
});

describe("F02 lot 1a : lire la pente", () => {
  it("pan à 35° : 70,0 % ; descente dans le plan ; face verticale et arête horizontale", () => {
    const n = v3(0, -Math.sin(rad(35)), Math.cos(rad(35)));
    const p = penteDeNormale(n);
    expect(p.pente).toBeCloseTo(70.02, 1);
    expect(p.angle).toBeCloseTo(35, 9);
    expect(p.descente!.y).toBeLessThan(0);
    expect(p.descente!.z).toBeLessThan(0);
    expect(penteDeNormale(v3(1, 0, 0))).toEqual({ pente: null, angle: 90, descente: null });
    expect(penteDeSegment(v3(0, 0, 0), v3(4, 0, 0)).pente).toBe(0);
    expect(penteDeSegment(v3(0, 0, 0), v3(4, 0, 0.2)).pente).toBeCloseTo(5, 9);
    expect(penteDeSegment(v3(0, 0, 0), v3(0, 0, 3)).pente).toBeNull();
  });
  it("outil : bulle, flèche de descente, clic épingle, Échap relâche puis quitte ; rien n'est modifié", () => {
    const m0 = boite(4, 3, 1);
    const [, , c, d] = dessus(m0, 4, 3, 1);
    const m = deplacerSommets(m0, new Map([[c!, v3(4, 3, 2.05)], [d!, v3(0, 3, 2.05)]])).modele;
    const p = partie(machineLirePente, m, [], ",");
    p.jouer(survolVers(v3(2, 1.5, 1.6)));
    let v = p.vue();
    expect(v.pente).toMatchObject({ genre: "face-plane", epinglee: false });
    expect(v.pente!.pente).toBeCloseTo(35, 6);
    expect(v.apercu.etiquettes?.[0]?.texte).toBe("Pente 35,0 % · 19,3° · face plane");
    expect(v.apercu.lignes).toHaveLength(3);
    expect(v.consigne).toBe("Lire la pente : face plane, 35,0 % (19,3°). Survolez une face ou une arête ; clic : épingler ; Échap : quitter.");
    p.jouer(clicVers(v3(2, 1.5, 1.6)), survolVers(v3(20, 20, 0)));
    v = p.vue();
    expect(v.pente?.epinglee).toBe(true);
    p.jouer(echap);
    expect(p.vue().pente).toBeNull();
    const t = machineLirePente.traiter(p.etat, echap, p.ctx());
    expect(t.outilPrecedent).toBe(true);
    expect(p.historique).toHaveLength(1);
  });
  it("face verticale et face gauche (facettes adoucies) : « — » et plage de pentes", () => {
    const m0 = boite(4, 3, 1);
    const p0 = partie(machineLirePente, m0, [], ",");
    p0.jouer(survolVers(v3(2, 0, 0.5), v3(0, -1, 0)));
    expect(p0.vue().pente?.genre).toBe("face-verticale");
    expect(p0.vue().apercu.etiquettes?.[0]?.texte).toBe("Pente — · 90,0° · face verticale");
    const [a] = dessus(m0, 4, 3, 1);
    const m1 = deplacerSommets(m0, new Map([[a!, v3(0, 0, 1.3)]])).modele;
    const haut = Object.values(contexte(m1).sommets).filter((s) => s.position.z > 0.5).map((s) => s.id);
    const pli = Object.values(contexte(m1).aretes).filter((x) => haut.includes(x.a) && haut.includes(x.b)).find((x) => {
      const A = contexte(m1).sommets[x.a]!.position;
      const B = contexte(m1).sommets[x.b]!.position;
      return Math.abs(A.x - B.x) > 1e-9 && Math.abs(A.y - B.y) > 1e-9;
    })!;
    const m = adoucirAretes(m1, [pli.id], true).modele;
    const p = partie(machineLirePente, m, [], ",");
    p.jouer(survolVers(v3(3.5, 2.5, 1.2)));
    const l = p.vue().pente!;
    expect(l.genre).toBe("face-gauche");
    expect(l.gauche!.min).toBeCloseTo(0, 6);
    expect(l.gauche!.max).toBeGreaterThan(5);
    expect(p.vue().apercu.etiquettes?.[0]?.texte).toMatch(/^Pente 0,0 % à \d+,\d % · face gauche$/);
    expect(genreLecture({ ...p.etat.survol!, gauche: null, pente: null })).toBe("face-verticale");
  });
});

describe("F02 lot 1c : rendre coplanaire", () => {
  const voilee = () => {
    const m0 = boite(4, 3, 1);
    const s = dessus(m0, 4, 3, 1);
    const m = deplacerSommets(m0, new Map([[s[0]!, v3(0, 0, 1.014)], [s[2]!, v3(4, 3, 1.008)]])).modele;
    return { m, s, faces: facesDuDessus(m, s) };
  };
  it("plan moyen : moindres carrés, normale vers le haut ; refus de sommets alignés", () => {
    const pl = planMoyen([v3(0, 0, 1), v3(4, 0, 1), v3(4, 3, 1), v3(0, 3, 1)]);
    expect(pl.normale).toEqual(expect.objectContaining({ z: expect.closeTo(1, 9) }));
    expect(pl.point.z).toBeCloseTo(1, 12);
    expect(() => planMoyen([v3(0, 0, 0), v3(1, 1, 1), v3(2, 2, 2)])).toThrow(ErreurCoplanaire);
    expect(() => planMoyen([v3(0, 0, 0), v3(1, 1, 1)])).toThrow(ErreurCoplanaire);
  });
  it("plan horizontal à une altitude saisie : les quatre sommets reviennent à 1,00 m, un pas, rien d'autre ne bouge", () => {
    const { m, s, faces } = voilee();
    expect(sommetsDeLaSelection(m, faces)).toHaveLength(4);
    const p = partie(machineRendreCoplanaire, m, faces, ",");
    p.configurer("plan", "altitude").configurer("altitude", "1,00");
    const v = p.vue();
    expect(v.coplanaire).toMatchObject({ mode: "altitude", sommets: 4, deplaces: 2, pret: true, composantPartage: false });
    expect(v.coplanaire!.maximum).toBeCloseTo(0.014, 9);
    expect(v.consigne).toBe("Rendre coplanaire : 2 sommets déplacés (14 mm au plus) vers le plan horizontal. Entrée : appliquer.");
    expect(v.apercu.etiquettes?.map((e) => e.texte).sort()).toEqual(["−14 mm", "−8 mm"]);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Rendre coplanaire"]);
    for (const x of s) expect(z(p.modele, x)).toBeCloseTo(1, 12);
  });
  it("plan moyen par défaut : sommets sur un même plan, faces voisines pliées si elles ne restent pas planes", () => {
    const { m, s, faces } = voilee();
    const sommets = sommetsDeLaSelection(m, faces);
    const pl = planMoyen(sommets.map((x) => contexte(m).sommets[x]!.position));
    const a = apercuCoplanaire(m, sommets, pl);
    expect(a.deplaces).toBe(4);
    const r = rendreCoplanaire(m, sommets, pl);
    const P = s.map((x) => contexte(r.modele).sommets[x]!.position);
    const n = pl.normale;
    for (const q of P) expect((q.x - pl.point.x) * n.x + (q.y - pl.point.y) * n.y + (q.z - pl.point.z) * n.z).toBeCloseTo(0, 9);
    expect(r.extra.deplaces).toBe(4);
    expect(r.extra.pliees).toBeGreaterThanOrEqual(1);
  });
  it("refus motivés : moins de trois sommets, face à désigner, altitude illisible", () => {
    const { m, faces } = voilee();
    expect(partie(machineRendreCoplanaire, m, [], ",").vue().consigne).toMatch(/Sélectionnez au moins trois sommets/);
    const p = partie(machineRendreCoplanaire, m, faces, ",").configurer("plan", "face");
    expect(p.vue().consigne).toMatch(/Désignez d'un clic la face/);
    expect(p.vue().coplanaire?.pret).toBe(false);
    p.configurer("altitude", "abc");
    expect(p.vue().consigne).toMatch(/Altitude invalide/);
    p.jouer(touche("Entree"));
    expect(p.historique).toHaveLength(1);
  });
  it("revue #624 : Annuler abandonne l'aperçu (plus de flèches, Entrée n'applique rien) ; un nouveau choix le rend", () => {
    const { m, faces } = voilee();
    const p = partie(machineRendreCoplanaire, m, faces, ",");
    p.configurer("plan", "altitude").configurer("altitude", "1,00");
    expect(p.vue().coplanaire?.pret).toBe(true);
    p.configurer("annuler", "");
    const v = p.vue();
    expect(v.coplanaire?.pret).toBe(false);
    expect(v.apercu.lignes).toEqual([]);
    expect(v.consigne).toBe("Rendre coplanaire : aperçu abandonné. Choisissez le plan visé ou désignez une face ; Échap : quitter.");
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual([]);
    p.configurer("plan", "moyen");
    expect(p.vue().coplanaire?.pret).toBe(true);
    // Échap : abandonne l'aperçu, puis quitte l'outil.
    expect(machineRendreCoplanaire.traiter(p.etat, echap, p.ctx()).outilPrecedent).toBeUndefined();
    p.jouer(echap);
    expect(machineRendreCoplanaire.traiter(p.etat, echap, p.ctx()).outilPrecedent).toBe(true);
  });
  it("revue #624 : l'altitude se lit en mètres, comme le champ l'affiche, même si le projet saisit en centimètres", () => {
    const { m, faces } = voilee();
    const cm = changerUnite(m, "cm").modele;
    const p = partie(machineRendreCoplanaire, cm, faces, ",");
    expect(lireAltitude("1,00", p.ctx())).toBeCloseTo(1, 12);
    expect(lireAltitude("-15 cm", p.ctx())).toBeCloseTo(-0.15, 12);
  });
  it("plan d'une face désignée d'un clic ; Échap abandonne l'aperçu puis quitte", () => {
    const { m, s, faces } = voilee();
    const p = partie(machineRendreCoplanaire, m, faces, ",").configurer("plan", "face");
    p.jouer(clicVers(v3(2, 1.5, 0), v3(0, 0, -1)));
    expect(p.vue().coplanaire?.faceDesignee).toBe(true);
    p.jouer(echap);
    expect(p.vue().coplanaire?.faceDesignee).toBe(false);
    p.jouer(clicVers(v3(2, 1.5, 0), v3(0, 0, -1)));
    p.configurer("appliquer", "");
    expect(p.historique).toHaveLength(1);
    const t = machineRendreCoplanaire.traiter(p.etat, { genre: "touche", touche: "Entree", etat: "enfoncee" }, p.ctx());
    // Le plan du sol retourne la face du dessus : refus nommé, rien n'est modifié.
    expect(t.modele).toBeUndefined();
    expect(t.etat.erreur).toBeTruthy();
    expect(s).toHaveLength(4);
  });
});

describe("F02 lot 1b : Ligne à pente imposée", () => {
  const L = (t: string) => analyserSaisie(t, { attendu: "longueur-ou-point", separateurDecimal: "," });
  it("saisie : pente signée, en degrés, en rapport ou en pourcentage", () => {
    expect(L("-2 % ; 4")).toEqual({ genre: "chanfrein", pente: -0.02, hauteur: 4 });
    expect(L("1:20 ; 3")).toEqual({ genre: "chanfrein", pente: 0.05, hauteur: 3 });
    const d = L("2,9° ; 3");
    expect(d.genre === "chanfrein" && d.pente).toBeCloseTo(Math.tan(rad(2.9)), 12);
    expect(L("90° ; 3")).toMatchObject({ genre: "erreur" });
    expect(L("0 % ; 3")).toMatchObject({ genre: "erreur" });
  });
  const depart = () => {
    const p = partie(machineLigne, undefined, [], ",");
    p.jouer(clicVers(v3(0, 0, 0)), survolVers(v3(5, 0, 0)));
    return p;
  };
  it("Tab bascule sur la longueur : « 5 % ; 3 » trace 3 m le long de la ligne à 5 %, note et bulle", () => {
    const p = depart().jouer(touche("Tab"), touche("Tab", "relachee"));
    expect(p.vue().mesures).toMatchObject({ libelle: "Pente ; longueur", aide: "Tab : hauteur" });
    p.jouer(saisie("5 % ; 3"));
    const fin = Object.values(p.modele.racine.sommets).map((s) => s.position).find((q) => q.x > 1)!;
    expect(Math.hypot(fin.x, fin.z)).toBeCloseTo(3, 12);
    expect(fin.z / fin.x).toBeCloseTo(0.05, 12);
    expect(p.vue().note).toBe("Ligne : pente 5 % sur 3,00 m (montée 0,15 m). Tab : saisir une hauteur au lieu d'une longueur.");
    expect(p.vue().apercu.etiquettes?.[0]?.texte).toBe("5,0 % · 2,9° · 3,00 m");
    // Retapée avant tout mouvement : la ligne est corrigée, un seul pas.
    p.jouer(saisie("-2 % ; 4"));
    expect(p.historique).toHaveLength(2);
    expect(p.operations).toEqual(["Ligne (corrigé)"]);
    const fin2 = Object.values(p.modele.racine.sommets).map((s) => s.position).find((q) => q.x > 1)!;
    expect(Math.hypot(fin2.x, fin2.z)).toBeCloseTo(4, 12);
    expect(fin2.z).toBeLessThan(0);
    expect(p.vue().note).toMatch(/descente 0,08 m/);
    // Après un mouvement, la saisie trace la ligne suivante.
    p.jouer(survolVers(v3(10, 0, 0)), saisie("5 % ; 1"));
    expect(p.historique).toHaveLength(3);
  });
  it("mode hauteur inchangé ; pente négative refusée avec son motif", () => {
    const p = depart();
    expect(p.vue().mesures?.aide).toBeUndefined();
    p.jouer(saisie("-5 % ; 0,05"));
    expect(p.vue().erreur).toMatch(/Pente négative/);
    p.jouer(saisie("1:3 ; 0,05"));
    expect(Object.values(p.modele.racine.sommets).some((s) => Math.abs(s.position.x - 0.15) < 1e-9 && Math.abs(s.position.z - 0.05) < 1e-9)).toBe(true);
  });
});

describe("F02 : registre", () => {
  it("machines du catalogue (Étirer au lot 2), raccourcis de la porte Maj+Q, icônes sur mesure", () => {
    expect(MACHINES_F02.map((m) => m.id)).toEqual(["lire-pente", "rendre-coplanaire", "etirer", "copier-chemin", "projeter-face", "deformer", "plier"]);
    for (const m of MACHINES_F02) {
      expect(outilParId(m.id)).not.toBeNull();
      expect(machineParId(m.id)?.id).toBe(m.id);
    }
    expect(entreeOutil("lire-pente").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, P");
    expect(entreeOutil("rendre-coplanaire").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, R");
    expect(entreeOutil("lire-pente").pictogramme.nom).toBe("lire-pente");
    expect(entreeOutil("rendre-coplanaire").pictogramme.teinte).toBe("modification");
  });
});
