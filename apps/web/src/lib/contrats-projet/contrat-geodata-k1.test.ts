import { describe, expect, it } from "vitest";
import { lireContratK1, UNITES_K1 } from "./contrat-geodata-k1";
import { exemple } from "./exemple-k1.test-utils";

describe("K1 — GeoData vers Atelier/Planche", () => {
  it("aller-retour exact avec contexte, trou de couverture et zéro déclaré", () => {
    const { contrat, attendu } = exemple();
    const donnees = JSON.parse(JSON.stringify(contrat));
    const lu = lireContratK1(donnees, attendu);
    expect(contrat.contexte).toEqual([0]);
    expect(lu).toEqual({ ok: true, contrat });
    donnees.terrain.profils[0][1].couverte = true;
    expect(lu.ok && lu.contrat.terrain?.profils[0]?.[1]?.couverte).toBe(false);
    expect(lu.ok && lireContratK1(JSON.parse(JSON.stringify(lu.contrat)), attendu)).toEqual(lu);
  });

  it("distingue le terrain absent du zéro et refuse un repère incomplet", () => {
    const { contrat, attendu } = exemple();
    const repere = { ...contrat.repere, zero: null, systemeVertical: null };
    const sans = { ...contrat, repere, terrain: null };
    expect(lireContratK1(sans, attendu)).toEqual({ ok: true, contrat: sans });
    expect(lireContratK1({ ...contrat, repere }, attendu)).toEqual({ ok: false, erreur: "vertical-different" });
    for (const changement of [{ nord: 360 }, { nord: null }, { zero: NaN }, { origine: { lon: 33, lat: 0 } },
      { axes: "lat-lon" }, { unites: { ...UNITES_K1, altitude: "mm" } }]) {
      expect(lireContratK1({ ...contrat, repere: { ...contrat.repere, ...changement } }, attendu).ok).toBe(false);
    }
  });

  it("refuse une source inaccessible, une autre empreinte ou une référence verticale différente", () => {
    const { contrat, attendu } = exemple();
    for (const changement of [{ empreinteSite: "autre" }, { versionsAutorisees: contrat.site.sources },
      { versionsAutorisees: attendu.versionsAutorisees.slice(1) },
      { versionsAutorisees: attendu.versionsAutorisees.map(s => ({ ...s, systemeVertical: "autre" })) }]) {
      expect(lireContratK1(contrat, { ...attendu, ...changement }).ok).toBe(false);
    }
  });

  it("refuse pertes de contexte, grille irrégulière, révision substituée et champs supplémentaires", () => {
    const { contrat, attendu } = exemple();
    for (const changement of [{ contexte: [] }, { contexte: [0, 0] }, { format: "futur" }, { valeur: 0 },
      { terrain: { ...contrat.terrain, empreinteVersion: "autre" } },
      { terrain: { ...contrat.terrain, profils: [contrat.terrain?.profils[0], []] } },
      { terrain: { ...contrat.terrain, profils: [[{ lon: 0, lat: 0, couverte: null }]] } }]) {
      expect(lireContratK1({ ...contrat, ...changement }, attendu).ok).toBe(false);
    }
  });
});
