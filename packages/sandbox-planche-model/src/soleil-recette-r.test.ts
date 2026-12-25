/**
 * F17, lot R — recette de la course solaire et des masques (#530) contre l'extension 5 du fil F17 (course du soleil
 * sur l'année et diagramme de masques depuis un point). Fiche : `docs/planche/missions/f17-lot-r.md`.
 *
 * Références vérifiables seulement, chacune lue à sa source :
 * - déclinaison du 13 octobre 1992 à 0 h, −7,78507° : J. Meeus, « Astronomical Algorithms », exemple 24.a (1re édition),
 *   tel que le cite le paquet R oce (https://search.r-project.org/CRAN/refmans/oce/html/sunDeclinationRightAscension.html) ;
 * - équation du temps à la même date, 13 min 42,6 s : documentation de pymeeus
 *   (https://pymeeus.readthedocs.io/en/stable/examples/ex-Sun.html) ;
 * - formules de trigonométrie sphérique calculables à la main (hauteur à midi solaire,
 * angle horaire et azimut du lever, hauteur apparente d'un mur). Aucune donnée de lieu n'est une donnée de projet : les
 * latitudes ci-dessous ne servent qu'à poser les cas d'essai.
 */
import { describe, expect, it } from "vitest";
import { courseSolaire, estMasque, PAS_COURSE_MINUTES, PAS_SILHOUETTE, positionSoleil, silhouetteMasques, type MaillageMasques } from "./soleil-l5.js";

const RAD = Math.PI / 180;
const DATES = [
  { mois: 6, jour: 21 },
  { mois: 3, jour: 21 },
  { mois: 12, jour: 21 },
  { mois: 8, jour: 15 },
] as const;

/** Mur vertical plein sud (y = −distance), de x = −demiLargeur à +demiLargeur, de 0 à `hauteur` (nord = axe vert). */
const murSud = (distance: number, demiLargeur: number, hauteur: number): MaillageMasques => ({
  positions: [-demiLargeur, -distance, 0, demiLargeur, -distance, 0, demiLargeur, -distance, hauteur, -demiLargeur, -distance, hauteur],
  triangles: [0, 1, 2, 0, 2, 3],
});

/** Hauteur apparente (degrés) du haut d'un mur plan sud infini vu à l'azimut `az` : atan(H · cos(az − 180°) / D). */
const hauteurMur = (az: number, distance: number, hauteur: number): number => Math.atan((hauteur * Math.cos((az - 180) * RAD)) / distance) / RAD;

describe("F17, lot R — position du soleil contre des cas publiés", () => {
  it("Meeus, exemple 24.a (1re éd., cité par oce) — 1992-10-13, 0 h : déclinaison −7,78507°", () => {
    const s = positionSoleil({ annee: 1992, mois: 10, jour: 13, heure: 0, decalageMinutes: 0, latitude: 0, longitude: 0 });
    expect(Math.abs(s.declinaison - -7.78507)).toBeLessThan(0.0005);
  });

  it("même date : équation du temps de 13 min 42,6 s (documentation pymeeus), à 3 s près", () => {
    const s = positionSoleil({ annee: 1992, mois: 10, jour: 13, heure: 0, decalageMinutes: 0, latitude: 0, longitude: 0 });
    expect(Math.abs(s.equationTemps - (13 + 42.6 / 60))).toBeLessThan(0.05);
  });
});

describe("F17, lot R — course solaire contre les formules calculables à la main", () => {
  it("hauteur à midi solaire = 90° − |φ − δ|, plein sud au nord de l'équateur, plein nord quand le soleil passe au nord du lieu (entre les tropiques, hémisphère sud)", () => {
    for (const latitude of [46, 10, -33.9]) {
      for (const d of DATES) {
        const s = positionSoleil({ annee: 2026, ...d, heure: 12, latitude });
        expect(s.hauteur).toBeCloseTo(90 - Math.abs(latitude - s.declinaison), 6);
        expect(s.azimut).toBeCloseTo(latitude > s.declinaison ? 180 : 0, 3);
      }
    }
  });

  it("lever et coucher : cos H₀ = −tan φ · tan δ ; premier et dernier points de chaque course à moins d'un pas (10 min)", () => {
    const latitude = 46;
    const r = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude, journee: { mois: 8, jour: 15 } });
    expect(r.courses).toHaveLength(4);
    const pas = PAS_COURSE_MINUTES / 60;
    for (const c of r.courses) {
      const dec = positionSoleil({ annee: 2026, mois: c.mois, jour: c.jour, heure: 12, latitude }).declinaison;
      const h0 = Math.acos(-Math.tan(latitude * RAD) * Math.tan(dec * RAD)) / RAD / 15;
      const lever = 12 - h0;
      const coucher = 12 + h0;
      const premier = c.points[0]!;
      const dernier = c.points[c.points.length - 1]!;
      // 2 min de marge : la déclinaison varie au long de la journée (au plus 0,4° par jour, aux équinoxes).
      expect(premier.heure - lever).toBeGreaterThanOrEqual(-2 / 60);
      expect(premier.heure - lever).toBeLessThanOrEqual(pas + 2 / 60);
      expect(coucher - dernier.heure).toBeGreaterThanOrEqual(-2 / 60);
      expect(coucher - dernier.heure).toBeLessThanOrEqual(pas + 2 / 60);
      // Azimut du lever : cos A = sin δ / cos φ ; le premier point (au plus 10 min après) n'en est qu'à quelques degrés.
      const azLever = Math.acos(Math.sin(dec * RAD) / Math.cos(latitude * RAD)) / RAD;
      expect(Math.abs(premier.azimut - azLever)).toBeLessThan(3);
      // Pas de 10 min, sans trou entre le lever et le coucher.
      for (let i = 1; i < c.points.length; i++) expect(c.points[i]!.heure - c.points[i - 1]!.heure).toBeCloseTo(pas, 9);
    }
  });

  it("heure légale : le plus haut point tombe au midi solaire légal 12 h + (décalage − 4·λ − E) / 60, à 5 min près", () => {
    const latitude = 46;
    const longitude = 6;
    const r = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude, longitude, decalage: (mois) => (mois >= 4 && mois <= 10 ? 120 : 60) });
    expect(r.legale).toBe(true);
    for (const c of r.courses) {
      const decalage = c.mois >= 4 && c.mois <= 10 ? 120 : 60;
      const e = positionSoleil({ annee: 2026, mois: c.mois, jour: c.jour, heure: 12, latitude }).equationTemps;
      const midiLegal = 12 + (decalage - 4 * longitude - e) / 60;
      const plusHaut = c.points.reduce((a, b) => (b.hauteur > a.hauteur ? b : a));
      expect(Math.abs(plusHaut.heure - midiLegal)).toBeLessThanOrEqual(5 / 60 + 1e-9);
    }
  });

  it("journée choisie : la quatrième course est exactement la position du soleil de ce jour", () => {
    const r = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude: 46, journee: { mois: 8, jour: 15 } });
    const c = r.courses[3]!;
    expect(c).toMatchObject({ mois: 8, jour: 15, choisie: true });
    for (const p of c.points) {
      const s = positionSoleil({ annee: 2026, mois: 8, jour: 15, heure: p.heure, latitude: 46, longitude: null });
      expect(p.azimut).toBeCloseTo(s.azimut!, 9);
      expect(p.hauteur).toBeCloseTo(s.hauteur, 9);
    }
  });
});

describe("F17, lot R — masques par tranches de 2° contre la hauteur apparente d'un mur", () => {
  it("mur de 20 m à 10 m au sud : seules les tranches de 135° à 225° sont couvertes, chacune entre les hauteurs de ses bords", () => {
    const s = silhouetteMasques({ x: 0, y: 0, z: 0 }, [murSud(10, 10, 10)]);
    expect(s.pas).toBe(PAS_SILHOUETTE);
    for (let k = 0; k < s.hauteurs.length; k++) {
      const a = k * s.pas;
      const b = a + s.pas;
      const de = Math.max(a, 135);
      const a2 = Math.min(b, 225);
      if (a2 <= de) {
        expect(s.hauteurs[k]).toBe(0);
        continue;
      }
      const bords = [hauteurMur(de, 10, 10), hauteurMur(a2, 10, 10), ...(de <= 180 && 180 <= a2 ? [45] : [])];
      expect(s.hauteurs[k]!).toBeGreaterThanOrEqual(Math.min(...bords) - 1e-6);
      expect(s.hauteurs[k]!).toBeLessThanOrEqual(Math.max(...bords) + 1e-6);
      // Mur posé au sol : un seul intervalle, depuis l'horizon.
      expect(s.intervalles[k]).toHaveLength(1);
      expect(s.intervalles[k]![0]![0]).toBe(0);
    }
  });

  it("le vrai nord tourne la silhouette : nord à 90° décale le mur de 45 tranches, sans changer ses hauteurs", () => {
    const mur = [murSud(10, 10, 10)];
    const s0 = silhouetteMasques({ x: 0, y: 0, z: 0 }, mur, 0);
    const s90 = silhouetteMasques({ x: 0, y: 0, z: 0 }, mur, 90);
    const n = s0.hauteurs.length;
    for (let k = 0; k < n; k++) expect(s90.hauteurs[k]!).toBeCloseTo(s0.hauteurs[(k + 90 / PAS_SILHOUETTE) % n]!, 6);
  });

  it("course masquée : sous la hauteur apparente du mur, le soleil est caché ; au-dessus, il ne l'est pas (hors tranche indécise)", () => {
    // Mur de 400 m de long, 10 m de haut, à 10 m au sud : hauteur apparente atan(cos(az − 180°)) entre 94° et 266°.
    const r = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [murSud(10, 200, 10)], annee: 2026, latitude: 46, journee: { mois: 8, jour: 15 } });
    let caches = 0;
    let visibles = 0;
    for (const c of r.courses) {
      for (const p of c.points) {
        const k = Math.floor(p.azimut / PAS_SILHOUETTE);
        const a = k * PAS_SILHOUETTE;
        const b = a + PAS_SILHOUETTE;
        if (a < 94 || b > 266) continue;
        const bords = [hauteurMur(a, 10, 10), hauteurMur(b, 10, 10), ...(a <= 180 && 180 <= b ? [45] : [])];
        if (p.hauteur < Math.min(...bords) - 1e-6) {
          expect(p.masque).toBe(true);
          caches++;
        } else if (p.hauteur > Math.max(...bords) + 1e-6) {
          expect(p.masque).toBe(false);
          visibles++;
        }
      }
      // Les périodes masquées réunissent exactement les points masqués consécutifs.
      const nbMasques = c.points.filter((p) => p.masque).length;
      const duree = c.masquees.reduce((t, m) => t + Math.round((m.a - m.de) * 6) + 1, 0);
      expect(duree).toBe(nbMasques);
    }
    expect(caches).toBeGreaterThan(10);
    expect(visibles).toBeGreaterThan(10);
  });

  it("au plein sud, le seuil de masque d'un mur de 10 m à 10 m vaut 45° (borne haute exclue)", () => {
    const s = silhouetteMasques({ x: 0, y: 0, z: 0 }, [murSud(10, 10, 10)]);
    expect(estMasque(s, 180, 44.9)).toBe(true);
    expect(estMasque(s, 180, 45.1)).toBe(false);
    expect(estMasque(s, 90, 10)).toBe(false);
  });
});

describe("F17, lot R — décalage du fuseau lu à chaque pas (validation 106, point 5)", () => {
  it("dernier dimanche de mars 2026 : le décalage est demandé à l'heure de chaque pas et appliqué à ce pas", () => {
    // Fuseau qui passe de UTC+1 à UTC+2 à 2 h le 29 mars 2026 (règle d'Europe centrale) ; ailleurs, UTC+1.
    const demandes: number[] = [];
    const decalage = (mois: number, jour: number, heure: number) => {
      if (mois === 3 && jour === 29) demandes.push(heure);
      return mois === 3 && jour === 29 && heure >= 2 ? 120 : 60;
    };
    const c = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude: 46, longitude: 6, decalage, journee: { mois: 3, jour: 29 } }).courses[3]!;
    expect(c).toMatchObject({ mois: 3, jour: 29, choisie: true });
    // Un appel par pas de 10 min, de 0 h à 24 h, la nuit avant le changement comprise.
    expect(demandes).toHaveLength(1440 / PAS_COURSE_MINUTES + 1);
    expect(demandes[0]).toBe(0);
    expect(demandes).toContain(1.5);
    for (const p of c.points) {
      const s = positionSoleil({ annee: 2026, mois: 3, jour: 29, heure: p.heure, decalageMinutes: decalage(3, 29, p.heure), latitude: 46, longitude: 6 });
      expect(p.azimut).toBeCloseTo(s.azimut!, 9);
      expect(p.hauteur).toBeCloseTo(s.hauteur, 9);
    }
  });
});
