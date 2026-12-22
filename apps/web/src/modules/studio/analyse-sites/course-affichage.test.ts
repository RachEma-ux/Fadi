import { describe, expect, it } from "vitest";
import { etiquettesAzimut, joursDansAnnee, lectureAnimee, minuteCurseur, segmentsCourse } from "./course-affichage";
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

  it("la lecture animée continue à travers une heure inexistante ou répétée, sans se figer sur « Pause »", () => {
    // 02:30 le 29 mars 2026 à Zurich n'existe pas : aucune trajectoire, mais la lecture demandée doit continuer.
    expect(instantsCivils("2026-03-29T02:30", "Europe/Zurich")).toEqual([]);
    expect(lectureAnimee(true, false, true, true)).toBe(true);
    expect(instantsCivils("2026-10-25T02:30", "Europe/Zurich")).toHaveLength(2);
    expect(lectureAnimee(true, false, true, true)).toBe(true);
    // Sans emplacement ou sans fuseau valide, rien n'avance ; sans demande, rien n'avance.
    expect(lectureAnimee(true, false, false, true)).toBe(false);
    expect(lectureAnimee(true, false, true, false)).toBe(false);
    expect(lectureAnimee(false, true, true, true)).toBe(false);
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
    const jour = courseSite(site, minuit, minuit + 1440 * MINUTE, 10).points.filter(p => p.hauteur > 0);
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
    expect(segmentsCourse(courseSite({ latitude: 47.37, longitude: 8.54 }, m2, m2 + 1440 * MINUTE, 10).points.filter(p => p.hauteur > 0), x, y)).toHaveLength(1);
  });
});

describe("Course solaire · repères de l'axe des azimuts", () => {
  it("l'ouest passe par la langue : « O » en français, « W » en anglais", () => {
    expect(etiquettesAzimut("fr")).toEqual(["N", "E", "S", "O", "N"]);
    expect(etiquettesAzimut("en")).toEqual(["N", "E", "S", "W", "N"]);
  });
});
