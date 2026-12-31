import { describe, expect, it } from "vitest";
import { classesAnalyse, ensoleillement, instantsPeriode, MAX_POINTS_ANALYSE, PALETTE_ANALYSE, type DemandeEnsoleillement, type FaceAnalyse, type PeriodeAnalyse } from "@parcours/sandbox-planche-model";
import { entreeHeures } from "../../modules/sandbox/planche/legende-analyse";
import { composerSuperposition } from "../moteur-3d/superpositions";
import { lireSurcoucheF17 } from "./superpositions-a11";

function temoin(horaires: Pick<PeriodeAnalyse, "de" | "a"> = { de: 0, a: 24 }) {
  // Reprend le jour, le pas et le lieu du témoin natif F17. Les deux faces sont synthétiques.
  const toiture: FaceAnalyse = {
    cle: "f-toiture", face: "f-toiture", chemin: [], objet: "Toiture témoin",
    exterieur: [{ x: 0, y: 0, z: 3 }, { x: 4, y: 0, z: 3 }, { x: 4, y: 3, z: 3 }, { x: 0, y: 3, z: 3 }],
    trous: [], normale: { x: 0, y: 0, z: 1 }, aire: 12,
  };
  const dessous: FaceAnalyse = {
    ...toiture, cle: "f-dessous", face: "f-dessous", objet: "Sous-face témoin",
    exterieur: [...toiture.exterieur].reverse(), normale: { x: 0, y: 0, z: -1 },
  };
  return calculTemoin([toiture, dessous], horaires);
}

function calculTemoin(faces: readonly FaceAnalyse[], horaires: Pick<PeriodeAnalyse, "de" | "a">, maillages: DemandeEnsoleillement["maillages"] = []) {
  const calcul = ensoleillement({
    faces, maillages, pas: 1,
    periode: { du: { mois: 6, jour: 21 }, au: { mois: 6, jour: 21 }, pasJours: 1, ...horaires, pasMinutes: 5 },
    lieu: { annee: 2026, latitude: 46.2, longitude: null, nord: 0 },
  });
  if (!calcul.ok) throw new Error(calcul.refus);
  const revision = {};
  return {
    lecture: { revision, provenance: { revision, reference: "Calcul F17 du témoin" }, resultat: calcul.resultat, faces },
    portee: { revision, lectureAutorisee: true },
  };
}

describe("A11 · lecture d'un résultat F17", () => {
  it("conserve la provenance, les valeurs natives et les coordonnées de la révision courante", () => {
    const { lecture, portee } = temoin();
    const copie = structuredClone(lecture.resultat);
    const r = lireSurcoucheF17({ ...lecture, faces: [...lecture.faces].reverse() }, portee);
    if (r.etat !== "evalue") throw new Error(r.motif);
    expect(r.valeur.unite).toBe("h/j");
    expect(r.valeur.provenance).toEqual(lecture.provenance);
    expect(r.valeur.provenance.revision).toBe(portee.revision);
    expect(r.valeur.conformite).toBe("non-evaluee");

    const toit = r.valeur.faces.find((face) => face.cle === "f-toiture");
    if (toit?.etat !== "evalue") throw new Error("toiture non évaluée");
    expect(toit.heuresParJour).toBeGreaterThan(0);
    expect(toit.normale).toEqual(lecture.faces[0]!.normale);
    expect(toit.points.map((p) => p.position)).toEqual(lecture.resultat.grille[0]!.map((p) => p.position));
    // Classes et couleurs : celles du calcul natif, écrites par le service commun.
    const superposition = composerSuperposition(entreeHeures(r.valeur), portee.revision).valeur!;
    const natives = classesAnalyse(lecture.resultat.valeurs.flat().map((v) => v / lecture.resultat.jours))!;
    expect(superposition.classes.map((c) => c.de)).toEqual(PALETTE_ANALYSE.map((_, i) => natives.min + i * natives.pas));
    expect(superposition.classes.map((c) => c.couleur)).toEqual(PALETTE_ANALYSE);
    expect(superposition.points.filter((p) => p.normale.z > 0).every((p) => p.couleur === PALETTE_ANALYSE[4])).toBe(true);
    expect(lecture.resultat).toEqual(copie);
  });

  it("garde le zéro calculé d'une sous-face et distingue l'absence d'échantillon", () => {
    const { lecture, portee } = temoin();
    const complet = lireSurcoucheF17(lecture, portee);
    if (complet.etat !== "evalue") throw new Error(complet.motif);
    const dessous = complet.valeur.faces[1];
    if (dessous?.etat !== "evalue") throw new Error("sous-face non évaluée");
    expect(dessous.heuresParJour).toBe(0);
    expect(dessous.points.every((p) => p.heuresParJour === 0)).toBe(true);

    const faceSansGrille = { ...lecture.faces[1]!, exterieur: [], aire: 0 };
    const temoinSansGrille = calculTemoin([lecture.faces[0]!, faceSansGrille], { de: 0, a: 24 });
    const lacune = lireSurcoucheF17(temoinSansGrille.lecture, temoinSansGrille.portee);
    if (lacune.etat !== "evalue") throw new Error(lacune.motif);
    expect(lacune.valeur.faces[1]).toEqual({ cle: "f-dessous", objet: "Sous-face témoin", etat: "non-evalue", heuresParJour: null });
    expect(lacune.valeur.faces.every((f) => f.etat === "non-evalue" || f.points.every((p) => p.heuresParJour > 0))).toBe(true);
    expect(lacune.valeur.conformite).toBe("non-evaluee");
  });

  it("révoque la lecture et refuse la révision périmée ou la provenance d'un autre calcul", () => {
    const { lecture, portee } = temoin();
    expect(lireSurcoucheF17(null, portee)).toEqual({ etat: "non-evalue", motif: "resultat-absent", valeur: null });
    expect(lireSurcoucheF17(lecture, { ...portee, lectureAutorisee: false }))
      .toEqual({ etat: "non-evalue", motif: "lecture-refusee", valeur: null });
    const perime = { etat: "non-evalue", motif: "revision-perimee", valeur: null };
    expect(lireSurcoucheF17(lecture, { ...portee, revision: {} })).toEqual(perime);
    expect(lireSurcoucheF17({ ...lecture, provenance: { ...lecture.provenance, revision: {} } }, portee)).toEqual(perime);
    expect(lireSurcoucheF17({ ...lecture, provenance: null }, portee))
      .toEqual({ etat: "non-evalue", motif: "provenance-absente", valeur: null });
  });

  it("accepte une révision nommée et refuse une identité vide même si les entrées coïncident", () => {
    const { lecture, portee } = temoin();
    const revision = "revision-f17-temoin";
    const avecNom = lireSurcoucheF17(
      { ...lecture, revision, provenance: { ...lecture.provenance, revision } },
      { ...portee, revision },
    );
    if (avecNom.etat !== "evalue") throw new Error(avecNom.motif);
    expect(avecNom.valeur.provenance.revision).toBe(revision);
    const vide = " ";
    expect(lireSurcoucheF17(
      { ...lecture, revision: vide, provenance: { ...lecture.provenance, revision: vide } },
      { ...portee, revision: vide },
    )).toEqual({ etat: "non-evalue", motif: "revision-absente", valeur: null });
  });

  it("refuse un rattachement ou une grille incohérents sans reprendre les autres valeurs", () => {
    const { lecture, portee } = temoin();
    const attendu = { etat: "non-evalue", motif: "resultat-incompatible", valeur: null };
    const autreObjet = [{ ...lecture.faces[0]!, objet: "Autre objet" }, lecture.faces[1]!];
    expect(lireSurcoucheF17({ ...lecture, faces: autreObjet }, portee)).toEqual(attendu);
    const doublerFace = [lecture.resultat.faces[0]!, lecture.resultat.faces[0]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...lecture.resultat, faces: doublerFace } }, portee)).toEqual(attendu);
    const decalage = [lecture.resultat.valeurs[0]!.slice(1), lecture.resultat.valeurs[1]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...lecture.resultat, valeurs: decalage } }, portee)).toEqual(attendu);
    const nonFinies = [[NaN, ...lecture.resultat.valeurs[0]!.slice(1)], lecture.resultat.valeurs[1]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...lecture.resultat, valeurs: nonFinies } }, portee)).toEqual(attendu);
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...lecture.resultat, jours: 0 } }, portee)).toEqual(attendu);
  });

  it("refuse la face déplacée de z=3 à z=13 avec la même clé et le même objet", () => {
    const { lecture, portee } = temoin();
    const toiture = lecture.faces[0]!;
    // Les sommets du modèle peuvent être réutilisés par l'appelant après le calcul.
    for (const point of toiture.exterieur) Object.assign(point, { z: point.z + 10 });
    expect(lecture.resultat.grille[0]![0]!.position.z).toBe(3);
    expect(lireSurcoucheF17(lecture, portee))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "resultat-incompatible" });
  });

  it("refuse la face inversée et l'inclinaison du résumé contradictoire avec le calcul", () => {
    const { lecture, portee } = temoin();
    const toiture = lecture.faces[0]!;
    const autreFace = { ...toiture, normale: { x: 0, y: 0, z: -1 }, exterieur: [...toiture.exterieur].reverse() };
    const refus = { etat: "non-evalue", valeur: null, motif: "resultat-incompatible" };
    expect(lireSurcoucheF17({ ...lecture, faces: [autreFace, lecture.faces[1]!] }, portee)).toEqual(refus);
    const faces = [{ ...lecture.resultat.faces[0]!, inclinaison: 180 }, lecture.resultat.faces[1]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...lecture.resultat, faces } }, portee)).toEqual(refus);
  });

  it("refuse les séries permutées entre faces et les extrêmes contradictoires", () => {
    const { lecture, portee } = temoin();
    const { resultat } = lecture;
    expect(resultat.valeurs[0]!.length).toBe(resultat.valeurs[1]!.length);
    const refuse = { etat: "non-evalue", valeur: null, motif: "resultat-incompatible" };
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, valeurs: [...resultat.valeurs].reverse() } }, portee)).toEqual(refuse);
    const faces = [{ ...resultat.faces[0]!, min: 0 }, resultat.faces[1]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, faces } }, portee)).toEqual(refuse);
  });

  it("refuse des grilles croisées entre deux faces du même calcul", () => {
    const horaires = { de: 10, a: 14 };
    const { lecture: source } = temoin(horaires);
    const basse = source.faces[0]!;
    const haute = { ...basse, cle: "f-haute", face: "f-haute", exterieur: basse.exterieur.map((p) => ({ ...p, z: 13 })) };
    const masque = { positions: [-10, -10, 5, 14, -10, 5, 14, 13, 5, -10, 13, 5], triangles: [0, 1, 2, 0, 2, 3] };
    const { lecture, portee } = calculTemoin([basse, haute], horaires, [masque]);
    const { resultat } = lecture;
    expect(resultat.faces[0]!.moyenne).toBe(0);
    expect(resultat.faces[1]!.moyenne).toBeCloseTo(4, 10);
    expect(lireSurcoucheF17(lecture, portee).etat).toBe("evalue");
    const refus = { etat: "non-evalue", valeur: null, motif: "resultat-incompatible" };
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, grille: [...resultat.grille].reverse() } }, portee)).toEqual(refus);
  });

  it("refuse des aires de grille doublées et une grille incompatible avec son pas", () => {
    const { lecture, portee } = temoin();
    const { resultat } = lecture;
    const grille = resultat.grille.map((points) => points.map((p) => ({ ...p, aire: 2 * p.aire })));
    const refus = { etat: "non-evalue", valeur: null, motif: "resultat-incompatible" };
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, grille } }, portee)).toEqual(refus);
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, pas: 2 } }, portee)).toEqual(refus);
  });

  it("refuse un pas de temps que le modèle natif refuse", () => {
    const { lecture, portee } = temoin();
    const { resultat } = lecture;
    const periode = { ...resultat.periode, pasMinutes: 0 };
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, periode } }, portee))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "resultat-incompatible" });
  });

  it("refuse de relire un résultat dont la période dépasse le plafond d'instants F17", () => {
    const { lecture, portee } = temoin();
    const lieu = { annee: 2024, latitude: 46.2, longitude: null };
    const periode = { du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 }, pasJours: 1, de: 0, a: 24, pasMinutes: 60 };
    const calcul = ensoleillement({ faces: lecture.faces, maillages: [], pas: 1, periode, lieu });
    if (!calcul.ok) throw new Error(calcul.refus);
    expect(calcul.resultat.joursCalcules).toBe(366);
    expect(lireSurcoucheF17({ ...lecture, resultat: calcul.resultat }, portee).etat).toBe("evalue");

    const tropFine = { ...periode, pasMinutes: 5 };
    expect(instantsPeriode(tropFine, lieu)).toEqual({ ok: false, refus: "trop" });
    const altere = { ...calcul.resultat, periode: tropFine };
    expect(lireSurcoucheF17({ ...lecture, resultat: altere }, portee))
      .toEqual({ etat: "non-evalue", valeur: null, motif: "resultat-incompatible" });
  });

  it("refuse des valeurs compatibles entre elles mais au-delà de la fenêtre réelle de 10 h à 14 h", () => {
    const { lecture, portee } = temoin({ de: 10, a: 14 });
    const { resultat } = lecture;
    expect(lireSurcoucheF17(lecture, portee).etat).toBe("evalue");
    const refus = { etat: "non-evalue", valeur: null, motif: "resultat-incompatible" };
    for (const duree of [5, 25]) {
      const faces = [{ ...resultat.faces[0]!, moyenne: duree, min: duree, max: duree }, resultat.faces[1]!];
      const valeurs = [resultat.valeurs[0]!.map(() => duree), resultat.valeurs[1]!];
      expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, faces, valeurs } }, portee)).toEqual(refus);
      const joursIncompatibles = { ...resultat, faces, valeurs, jours: 2, joursCalcules: 2 };
      expect(lireSurcoucheF17({ ...lecture, resultat: joursIncompatibles }, portee)).toEqual(refus);
    }
  });

  it("conserve un résultat au bord de la durée avec la précision du calcul natif", () => {
    const { lecture, portee } = temoin({ de: 10, a: 14 });
    const { resultat } = lecture;
    const moyenne = resultat.faces[0]!.moyenne * (1 + Number.EPSILON);
    const faces = [{ ...resultat.faces[0]!, moyenne }, resultat.faces[1]!];
    expect(lireSurcoucheF17({ ...lecture, resultat: { ...resultat, faces } }, portee).etat).toBe("evalue");
  });

  it("refuse un résultat sans échantillons ou au-delà du plafond de la grille F17", () => {
    const { lecture, portee } = temoin();
    const vide = calculTemoin(lecture.faces.map((face) => ({ ...face, exterieur: [], aire: 0 })), { de: 0, a: 24 });
    expect(lireSurcoucheF17(vide.lecture, vide.portee))
      .toEqual({ etat: "non-evalue", motif: "echantillons-absents", valeur: null });
    const points = MAX_POINTS_ANALYSE + 1;
    const plein = {
      ...lecture.resultat, faces: [{ ...lecture.resultat.faces[0]!, points }, lecture.resultat.faces[1]!],
      grille: [Array.from({ length: points }, () => lecture.resultat.grille[0]![0]!), lecture.resultat.grille[1]!],
      valeurs: [Array.from({ length: points }, () => 0), lecture.resultat.valeurs[1]!],
    };
    expect(lireSurcoucheF17({ ...lecture, resultat: plein }, portee))
      .toEqual({ etat: "non-evalue", motif: "resultat-incompatible", valeur: null });
  });
});
