import { describe, expect, it } from "vitest";
import { bornesJournee, dateLocale, etiquettesAzimut, fuseauValide, joursDansAnnee, lectureAnimee, minuteCurseur, minuteSuivante, segmentsCourse } from "./course-affichage";
import { courseSite, instantsCivils } from "./soleil";

/** Relecture favorable de la course solaire (#884) : quatre P3, chacun avec son témoin. */
const MINUTE = 60_000;

describe("Course solaire · changement d'heure", () => {
  it("le curseur rend la minute civile, même un jour de passage à l'heure d'été ou d'hiver", () => {
    // Échantillon au milieu de son pas : 10:05 civile ; le curseur doit indiquer 10:00 (600).
    for (const date of ["2026-03-29", "2026-10-25", "2026-06-21"]) {
      const debut = instantsCivils(`${date}T10:00`, "Europe/Zurich");
      expect(debut).toHaveLength(1);
      expect(minuteCurseur(debut[0]! + 5 * MINUTE, "Europe/Zurich")).toBe(600);
    }
    // Après minuit d'un fuseau à demi-heure, et à 23:50 (dernier pas du jour).
    const k = instantsCivils("2026-02-01T23:50", "Asia/Kathmandu")[0]!;
    expect(minuteCurseur(k + 5 * MINUTE, "Asia/Kathmandu")).toBe(1430);
  });

  it("la lecture animée saute l'heure inexistante ou répétée au lieu de s'y arrêter (relecture P3, points 2)", () => {
    // 29 mars 2026 à Zurich : 02:00 à 02:50 n'existent pas ; après 01:50 vient 03:00.
    expect(instantsCivils("2026-03-29T02:30", "Europe/Zurich")).toEqual([]);
    expect(minuteSuivante(110, "2026-03-29", "Europe/Zurich")).toBe(180);
    // 25 octobre 2026 : 02:00 à 02:50 se répètent (deux instants) ; après 01:50 vient aussi 03:00.
    expect(instantsCivils("2026-10-25T02:30", "Europe/Zurich")).toHaveLength(2);
    expect(minuteSuivante(110, "2026-10-25", "Europe/Zurich")).toBe(180);
    // Un jour ordinaire : pas de dix minutes, 23:50 revient à 00:00.
    expect(minuteSuivante(110, "2026-06-21", "Europe/Zurich")).toBe(120);
    expect(minuteSuivante(1430, "2026-06-21", "Europe/Zurich")).toBe(0);
  });

  it("la lecture ne tourne qu'avec un emplacement et un fuseau valides ; un fuseau vidé ou inconnu l'arrête (point 1)", () => {
    expect(fuseauValide("Europe/Zurich", "2026-06-21")).toBe(true);
    expect(fuseauValide("  Europe/Zurich ", "2026-06-21")).toBe(true);
    expect(fuseauValide("", "2026-06-21")).toBe(false);
    expect(fuseauValide("   ", "2026-06-21")).toBe(false);
    expect(fuseauValide("Mars/Olympus", "2026-06-21")).toBe(false);
    expect(lectureAnimee(true, true, true)).toBe(true);
    expect(lectureAnimee(true, true, fuseauValide("", "2026-06-21"))).toBe(false);
    expect(lectureAnimee(true, true, fuseauValide("Mars/Olympus", "2026-06-21"))).toBe(false);
    expect(lectureAnimee(true, false, true)).toBe(false);
    expect(lectureAnimee(false, true, true)).toBe(false);
  });
});

describe("Course solaire · jour de l'année", () => {
  it("le 31 décembre d'une année bissextile est atteignable (366 jours)", () => {
    expect(joursDansAnnee(2024)).toBe(366);
    expect(joursDansAnnee(2026)).toBe(365);
    expect(joursDansAnnee(2000)).toBe(366);
    expect(joursDansAnnee(2100)).toBe(365);
  });
});

describe("Course solaire · passage 0/360° de l'azimut", () => {
  it("la courbe est coupée au passage du nord au lieu de traverser tout le diagramme", () => {
    // Sydney au solstice de juin : le soleil culmine au nord, l'azimut passe de ~359° à ~1° vers midi.
    const site = { latitude: -33.8688, longitude: 151.2093 };
    const minuit = instantsCivils("2026-06-21T00:00", "Australia/Sydney")[0]!;
    const jour = courseSite(site, minuit, minuit + 1440 * MINUTE, 10).points.flatMap(p => p.hauteur > 0 && p.azimut !== null ? [{ ...p, azimut: p.azimut }] : []);
    const saut = jour.some((p, i) => i > 0 && Math.abs(p.azimut - jour[i - 1]!.azimut) > 180);
    expect(saut).toBe(true);
    const x = (a: number) => a, y = (h: number) => -h;
    const segments = segmentsCourse(jour, x, y);
    expect(segments.length).toBe(2);
    for (const s of segments) {
      const az = s.split(" ").map(c => Number(c.split(",")[0]));
      expect(az.every((a, i) => i === 0 || Math.abs(a - az[i - 1]!) <= 180)).toBe(true);
    }
    expect(segments.join(" ").split(" ")).toHaveLength(jour.length);
    // Sans passage (Zurich en juin), une seule courbe.
    const m2 = instantsCivils("2026-06-21T00:00", "Europe/Zurich")[0]!;
    expect(segmentsCourse(courseSite({ latitude: 47.37, longitude: 8.54 }, m2, m2 + 1440 * MINUTE, 10).points.flatMap(p => p.hauteur > 0 && p.azimut !== null ? [{ ...p, azimut: p.azimut }] : []), x, y)).toHaveLength(1);
  });
});

describe("Course solaire · repères de l'axe des azimuts", () => {
  it("l'ouest passe par la langue : « O » en français, « W » en anglais", () => {
    expect(etiquettesAzimut("fr")).toEqual(["N", "E", "S", "O", "N"]);
    expect(etiquettesAzimut("en")).toEqual(["N", "E", "S", "W", "N"]);
  });
});

describe("Course solaire · journée de 23 ou 25 heures (point 3)", () => {
  const H = 60 * MINUTE;
  it("la journée va du minuit civil au minuit du lendemain, sans durée fixe de 24 heures", () => {
    const ete = bornesJournee("2026-03-29", "Europe/Zurich")!;
    expect(ete.fin - ete.debut).toBe(23 * H);
    expect(new Date(ete.debut).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    const hiver = bornesJournee("2026-10-25", "Europe/Zurich")!;
    expect(hiver.fin - hiver.debut).toBe(25 * H);
    expect(bornesJournee("2026-06-21", "Europe/Zurich")!.fin - bornesJournee("2026-06-21", "Europe/Zurich")!.debut).toBe(24 * H);
    expect(bornesJournee("2026-06-21", "")).toBeNull();
  });
  it("le curseur ne revient pas à 00:00 avant la fin d'une journée de 23 heures, et 23:00 à 24:00 existe dans une de 25", () => {
    const lieu = { latitude: 47.37, longitude: 8.54 };
    for (const date of ["2026-03-29", "2026-10-25"]) {
      const { debut, fin } = bornesJournee(date, "Europe/Zurich")!;
      const minutes = courseSite(lieu, debut, fin, 10).points.map(p => minuteCurseur(p.utc, "Europe/Zurich"));
      // Chaque minute civile 00:00 à 23:50 existante est atteinte, et la dernière est 23:50 (jamais 00:00 du lendemain).
      expect(minutes.at(-1)).toBe(1430);
      expect(minutes.slice(1).includes(0)).toBe(false);
      expect(new Set(minutes).size).toBe(date === "2026-03-29" ? 138 : 144);
    }
  });
});

describe("Course solaire · date du jour (point 6)", () => {
  it("la date proposée est celle de l'horloge locale, pas la date UTC", () => {
    expect(dateLocale(new Date(2026, 11, 22, 0, 30))).toBe("2026-12-22");
    expect(dateLocale(new Date(2026, 0, 1, 1, 15))).toBe("2026-01-01");
  });
});
