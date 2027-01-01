import { describe, expect, it } from "vitest";
import type { RetourSite } from "../../lib/api";
import { Traducteur } from "../../lib/i18n/traduire";
import en from "../../lib/i18n/en.json";
import { libelleModifie, retourSeConfirme } from "./RevenirSite";

const retour = (r: Partial<RetourSite>): RetourSite => ({ ouvertLe: "2026-12-25T10:00:00.000Z", ouvertPar: null, parMoi: true, modifiees: [], permis: true, etat: "", ...r });

describe("« Revenir à l'état d'avant »", () => {
  it("se confirme dès qu'une saisie a suivi l'ouverture ou qu'un autre compte a ouvert le site", () => {
    expect(retourSeConfirme(retour({}))).toBe(false);
    expect(retourSeConfirme(retour({ modifiees: ["note"] }))).toBe(true);
    expect(retourSeConfirme(retour({ parMoi: false }))).toBe(true);
  });

  it("nomme chaque donnée comme le formulaire, et la parcelle", () => {
    expect(["parcelle", "note", "elevation"].map(libelleModifie)).toEqual(["Parcelle : contour, recul ou emprise", "Observation ou hypothèse de contexte", "Altimétrie"]);
  });

  it("dit la date d'ouverture en anglais", () => {
    const t = new Traducteur(en as Record<string, string>);
    expect(t.traduire("Ce site a été ouvert le 25 December 2026 at 10:00.")).toBe("This site was opened on 25 December 2026 at 10:00.");
    expect(t.traduire("Vous avez ouvert ce site le 25 December 2026 at 10:00.")).toBe("You opened this site on 25 December 2026 at 10:00.");
  });
});
