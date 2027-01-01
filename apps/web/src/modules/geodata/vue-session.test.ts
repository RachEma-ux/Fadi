import { afterEach, describe, expect, it } from "vitest";
import { changementDePageEnAttente, numeroPageCourante } from "./vue-session";

const g = globalThis as { window?: unknown };
const page = (state: unknown) => { g.window = { history: { state } }; };

describe("vue-session : page d'historique pas encore traitée (« Précédent » avant son popstate)", () => {
  afterEach(() => { delete g.window; });
  it("lit le numéro gardé de la page courante, null sans vue gardée", () => {
    page({ vueGeoData: "a", idx: 0 });
    expect(numeroPageCourante()).toBe("a");
    page(null);
    expect(numeroPageCourante()).toBeNull();
  });
  it("le navigateur a changé de page gardée sans popstate traité : en attente, rien n'est écrit", () => {
    page({ vueGeoData: "premiere", idx: 0 });
    expect(changementDePageEnAttente("lien")).toBe(true);
  });
  it("même page, page sans vue gardée (lien collé) ou première écriture : pas d'attente", () => {
    page({ vueGeoData: "lien" });
    expect(changementDePageEnAttente("lien")).toBe(false);
    page(null);
    expect(changementDePageEnAttente("lien")).toBe(false);
    page({ vueGeoData: "lien" });
    expect(changementDePageEnAttente(null)).toBe(false);
  });
});
