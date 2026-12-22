import { describe, expect, it } from "vitest";
import { heureDeReprise } from "./assistant-reprise";

describe("heure de reprise de l'assistant (quota)", () => {
  const a = (h: number, m: number, s = 0) => new Date(2026, 11, 22, h, m, s);
  it("arrondit à la minute suivante, jamais avant la fin du délai", () => {
    expect(heureDeReprise(a(14, 0), 20 * 60, "fr-CH")).toBe("14 h 20");
    expect(heureDeReprise(a(14, 0, 30), 1, "fr-CH")).toBe("14 h 01");
    expect(heureDeReprise(a(9, 4, 59), 2, "fr-CH")).toBe("9 h 06");
  });
  it("écrit le jour quand la reprise n'est pas aujourd'hui", () => {
    expect(heureDeReprise(a(23, 50), 20 * 60, "fr-CH")).toBe("le 23 décembre à 0 h 10");
  });
  it("anglais : heure et jour dans la langue de l'interface", () => {
    expect(heureDeReprise(a(14, 0), 20 * 60, "en-GB")).toBe("14:20");
    expect(heureDeReprise(a(23, 50), 20 * 60, "en-GB")).toBe("00:10 on 23 December");
  });
});
