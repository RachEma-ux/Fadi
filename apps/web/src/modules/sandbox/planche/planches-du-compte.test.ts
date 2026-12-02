import { describe, expect, it } from "vitest";
import { choixOuverture, reunirPlanches } from "./planches-du-compte";
import type { InfoPlanche } from "./registre-planches";

const info = (id: string, nom: string): InfoPlanche => ({ id, nom, altitudeRef: null, creeA: "2026-11-29T10:00:00.000Z", modifieA: "2026-11-29T10:00:00.000Z" });
const srv = (id: string, version: number, nom = id) => ({ id, nom, version, modifieLe: "2026-11-29T16:40:00.000Z" });

describe("F19, lot 1 : liste réunie des Planches", () => {
  it("deux groupes : celles de ce navigateur, puis celles du compte absentes d'ici", () => {
    const l = reunirPlanches([info("a", "Maison"), info("b", "Garage")], [srv("c", 3, "Relevé"), srv("b", 6), srv("a", 7)], { a: 7, b: 4 });
    expect(l.injoignable).toBe(false);
    expect(l.locales.map((p) => [p.info.id, p.version, p.plusRecente])).toEqual([["a", 7, null], ["b", 4, 6]]);
    expect(l.compte.map((p) => p.id)).toEqual(["c"]);
  });
  it("serveur injoignable : premier groupe seul, rien n'est signalé plus récent", () => {
    const l = reunirPlanches([info("a", "Maison")], null, { a: 2 });
    expect(l).toEqual({ locales: [{ info: info("a", "Maison"), version: 2, plusRecente: null }], compte: [], injoignable: true });
  });
  it("une Planche jamais envoyée d'ici n'est pas « plus récente sur le serveur »", () => {
    expect(reunirPlanches([info("a", "M")], [srv("a", 5)], {}).locales[0]!.plusRecente).toBeNull();
  });
});

describe("F19, lot 1 : ouverture d'une Planche plus ancienne que celle du serveur", () => {
  const base = { versionConnue: 4, versionServeur: 6, empreinteLocale: "e1", empreinteEnvoyee: "e1" };
  it("rien n'a changé ici : la version du serveur est prise", () => expect(choixOuverture(base)).toBe("serveur"));
  it("modifiée ici : le conflit s'ouvre", () => expect(choixOuverture({ ...base, empreinteLocale: "e2" })).toBe("conflit"));
  it("empreinte du dernier envoi inconnue : conflit, jamais de remplacement", () => expect(choixOuverture({ ...base, empreinteEnvoyee: null })).toBe("conflit"));
  it("à jour, jamais envoyée ou serveur injoignable : la copie d'ici s'ouvre", () => {
    expect(choixOuverture({ ...base, versionServeur: 4 })).toBe("locale");
    expect(choixOuverture({ ...base, versionConnue: 0 })).toBe("locale");
    expect(choixOuverture({ ...base, versionServeur: null })).toBe("locale");
  });
});
