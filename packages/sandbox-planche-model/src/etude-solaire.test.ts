/** Famille F17 « Analyses », lots 1 et 2 : plan d'une étude solaire, diagramme solaire 3D, pose dans le modèle. */
import { describe, expect, it } from "vitest";
import { contexte, modeleVide } from "./geometrie-libre.js";
import {
  DATES_ETUDE_DEFAUT,
  MAX_SCENES_ETUDE,
  NOM_BALISE_ETUDE_SOLAIRE,
  NOM_GROUPE_DIAGRAMME,
  diagrammeSolaire3D,
  heuresEtude,
  planEtudeSolaire,
  poserDiagrammeSolaire,
  segmentsDiagramme,
  texteHeureEtude,
} from "./etude-solaire.js";
import { courseSolaire, rangDuJour } from "./soleil-l5.js";

describe("étude solaire (F17, lot 1)", () => {
  it("heures de 9:00 à 17:00 par 2 h : cinq heures, bornes comprises ; intervalles invalides refusés", () => {
    expect(heuresEtude(9, 17, 2)).toEqual([9, 11, 13, 15, 17]);
    expect(heuresEtude(9, 16, 2)).toEqual([9, 11, 13, 15]);
    expect(heuresEtude(8.5, 9.5, 0.25)).toEqual([8.5, 8.75, 9, 9.25, 9.5]);
    expect(heuresEtude(17, 9, 2)).toBeNull();
    expect(heuresEtude(9, 25, 2)).toBeNull();
    expect(heuresEtude(9, 17, 0)).toBeNull();
  });

  it("trois dates × cinq heures = quinze entrées, dans l'ordre des dates, avec le rang du jour de l'année", () => {
    const r = planEtudeSolaire({ dates: DATES_ETUDE_DEFAUT, de: 9, a: 17, pas: 2, annee: 2026 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.entrees).toHaveLength(15);
    expect(r.entrees[0]).toEqual({ mois: 3, jour: 21, heure: 9, rang: rangDuJour(2026, 3, 21) });
    expect(r.entrees[7]).toMatchObject({ mois: 6, jour: 21, heure: 13 });
    expect(r.entrees[14]).toMatchObject({ mois: 12, jour: 21, heure: 17 });
  });

  it("refus motivés : aucune date valide, pas nul, heures inversées, trop de scènes ; doublons de dates retirés", () => {
    expect(planEtudeSolaire({ dates: [{ mois: 2, jour: 30 }], de: 9, a: 17, pas: 2, annee: 2026 })).toEqual({ ok: false, refus: "dates" });
    expect(planEtudeSolaire({ dates: DATES_ETUDE_DEFAUT, de: 9, a: 17, pas: 0, annee: 2026 })).toEqual({ ok: false, refus: "pas" });
    expect(planEtudeSolaire({ dates: DATES_ETUDE_DEFAUT, de: 17, a: 9, pas: 2, annee: 2026 })).toEqual({ ok: false, refus: "heures" });
    expect(planEtudeSolaire({ dates: DATES_ETUDE_DEFAUT, de: 0, a: 24, pas: 0.25, annee: 2026 })).toEqual({ ok: false, refus: "trop" });
    const r = planEtudeSolaire({ dates: [{ mois: 6, jour: 21 }, { mois: 6, jour: 21 }], de: 12, a: 12, pas: 1, annee: 2026 });
    expect(r.ok && r.entrees.length).toBe(1);
    expect(MAX_SCENES_ETUDE).toBeGreaterThanOrEqual(15);
  });

  it("le 29 février n'existe qu'une année bissextile", () => {
    expect(planEtudeSolaire({ dates: [{ mois: 2, jour: 29 }], de: 12, a: 12, pas: 1, annee: 2026 }).ok).toBe(false);
    expect(planEtudeSolaire({ dates: [{ mois: 2, jour: 29 }], de: 12, a: 12, pas: 1, annee: 2028 }).ok).toBe(true);
  });

  it("heure écrite « 13:00 », minute arrondie", () => {
    expect(texteHeureEtude(13)).toBe("13:00");
    expect(texteHeureEtude(9.5)).toBe("09:30");
    expect(texteHeureEtude(14.999)).toBe("15:00");
  });
});

describe("diagramme solaire 3D (F17, lot 2)", () => {
  const base = { rayon: 25, annee: 2026, latitude: 46.2, longitude: 6.15, nord: 0 };

  it("trois courses sur la voûte : chaque point est à la distance du rayon, au-dessus de l'horizon", () => {
    const d = diagrammeSolaire3D(base);
    expect(d.courses.map((c) => `${c.jour}/${c.mois}`)).toEqual(["21/6", "21/3", "21/12"]);
    for (const c of d.courses) {
      expect(c.points.length).toBeGreaterThan(10);
      for (const p of c.points) {
        expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(25, 6);
        expect(p.z).toBeGreaterThan(0);
      }
    }
    // Le soleil de juin monte plus haut que celui de décembre.
    const haut = (i: number) => Math.max(...d.courses[i]!.points.map((p) => p.z));
    expect(haut(0)).toBeGreaterThan(haut(1));
    expect(haut(1)).toBeGreaterThan(haut(2));
  });

  it("points cardinaux calés sur le vrai nord ; sud au sud quand le nord est tourné de 90°", () => {
    const d = diagrammeSolaire3D({ ...base, nord: 90 });
    const n = d.cardinaux.find((c) => c.nom === "N")!.point;
    const s = d.cardinaux.find((c) => c.nom === "S")!.point;
    expect(n.x).toBeCloseTo(25, 6);
    expect(s.x).toBeCloseTo(-25, 6);
    // À midi solaire en hémisphère nord, le soleil est du côté du sud.
    const juin = d.courses[0]!.points;
    const midi = juin.reduce((a, b) => (b.z > a.z ? b : a));
    expect(midi.x).toBeLessThan(0);
  });

  it("journée choisie : quatrième course si elle diffère des trois dates ; soleil du moment levé ou absent", () => {
    const moment = { jour: rangDuJour(2026, 8, 15), heure: 14.5 };
    const d = diagrammeSolaire3D({ ...base, moment, journeeChoisie: true });
    expect(d.courses).toHaveLength(4);
    expect(d.courses[3]).toMatchObject({ mois: 8, jour: 15, choisie: true });
    expect(d.soleil).not.toBeNull();
    expect(diagrammeSolaire3D({ ...base, moment: { jour: rangDuJour(2026, 6, 21), heure: 12 }, journeeChoisie: true }).courses).toHaveLength(3);
    expect(diagrammeSolaire3D({ ...base, moment: { jour: 200, heure: 2 } }).soleil).toBeNull();
  });

  it("lignes des heures paires, avec étiquette au 21 juin ; rayon borné", () => {
    const d = diagrammeSolaire3D(base);
    expect(d.heures.map((h) => h.heure)).toContain(12);
    expect(d.heures.every((h) => h.points.length >= 2)).toBe(true);
    expect(diagrammeSolaire3D({ ...base, rayon: 0 }).rayon).toBe(1);
    expect(diagrammeSolaire3D({ ...base, rayon: 1e9 }).rayon).toBe(5000);
  });

  it("pose dans le modèle : un groupe d'arêtes sous la balise « Étude solaire », créée une seule fois", () => {
    const d = diagrammeSolaire3D(base);
    const r1 = poserDiagrammeSolaire(modeleVide(), d);
    const occ = r1.modele.racine.occurrences[r1.occurrence]!;
    expect(r1.modele.definitions[occ.definition]!.nom).toBe(NOM_GROUPE_DIAGRAMME);
    const balises = Object.values(r1.modele.annotations!.balises);
    expect(balises.map((b) => b.nom)).toEqual([NOM_BALISE_ETUDE_SOLAIRE]);
    expect(occ.balise).toBe(balises[0]!.id);
    expect(Object.keys(contexte(r1.modele, r1.occurrence).aretes).length).toBeGreaterThan(segmentsDiagramme(d).length / 2);
    const r2 = poserDiagrammeSolaire(r1.modele, d);
    expect(Object.values(r2.modele.annotations!.balises)).toHaveLength(1);
    expect(r2.modele.racine.occurrences[r2.occurrence]!.balise).toBe(balises[0]!.id);
  });
});

describe("course solaire depuis un point : journée choisie (F17, lot 2)", () => {
  it("la date des Ombres devient une quatrième course, sauf si elle est déjà l'une des trois", () => {
    const o = { point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude: 46.2 };
    expect(courseSolaire(o).courses).toHaveLength(3);
    const r = courseSolaire({ ...o, journee: { mois: 8, jour: 15 } });
    expect(r.courses).toHaveLength(4);
    expect(r.courses[3]).toMatchObject({ mois: 8, jour: 15, choisie: true });
    expect(r.courses.slice(0, 3).every((c) => c.choisie === undefined)).toBe(true);
    expect(courseSolaire({ ...o, journee: { mois: 3, jour: 21 } }).courses).toHaveLength(3);
  });
});
