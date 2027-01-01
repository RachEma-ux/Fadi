import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("./en.json");
  vi.resetModules();
});

it("ne charge pas le catalogue anglais en français et conserve le texte source si le chargement échoue", async () => {
  const chargement = vi.fn(() => { throw new Error("Catalogue non disponible"); });
  vi.doMock("./en.json", chargement);
  const { traduireTexteInterface } = await import("./index");
  expect(await traduireTexteInterface("Contrôles", "fr")).toBe("Contrôles");
  expect(chargement).not.toHaveBeenCalled();
  expect(await traduireTexteInterface("Contrôles", "en")).toBe("Contrôles");
  expect(chargement).toHaveBeenCalledOnce();
});

it("un nombre écrit avec NOMBRES n'est converti qu'une fois en anglais (milliers : espace ou virgule, décimales : point)", async () => {
  const { NOMBRES, traduireTexteInterface } = await import("./index");
  const ecrire = async (v: number, suite = "") => (await traduireTexteInterface(`${v.toLocaleString(NOMBRES)} m²${suite}`, "en")).replace(/(\d)[\s,](?=\d{3})/g, "$1_");
  expect(await ecrire(1000.5)).toBe("1_000.5 m²");
  expect(await ecrire(1234567)).toBe("1_234_567 m²");
  expect((await traduireTexteInterface(`partiel : 2 non évalués, ${(1000.5).toLocaleString(NOMBRES)} m² connus`, "en")).replace(/(\d)[\s,](?=\d{3})/g, "$1_")).toBe("partial: 2 not evaluated, 1_000.5 m² known");
});

it("case Mesures : point décimal en anglais, le séparateur de liste « ; » ne change pas, rien ne change en français", async () => {
  const { nombreEcran } = await import("./index");
  for (const [fr, en] of [["0,00 m", "0.00 m"], ["~ 2,40 m ; 1,05 m", "~ 2.40 m ; 1.05 m"], ["2;0,5;90", "2;0.5;90"], ["35,0°", "35.0°"], ["5", "5"]] as const) {
    expect(nombreEcran(fr, "en")).toBe(en);
    expect(nombreEcran(fr, "fr")).toBe(fr);
  }
});
