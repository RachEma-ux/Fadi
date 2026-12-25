import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ContextePoint } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { contextePoint, LECTURE_ECHOUEE } from "./contexte-point.js";
import { compresser } from "./raster.js";

const grille = { largeur: 2, hauteur: 1, ouest: -8, sud: 31, est: -7.98, nord: 31.01, nodata: -1, periode: "2021", attribution: "Témoin", licence: "Libre", empreinte: "e" };
const OCCUPATION = "esa-worldcover-mar-occupation-sol", POPULATION = "worldpop-mar-population-2020";

let bases = 0;
/** Base fictive : versions publiées, puis une grille par source ; registre et archives vides. */
function base(o: { versions?: string[]; population?: number; panne?: string } = {}) {
  const no = ++bases;
  const requetes: { sql: string; args: unknown[] }[] = [];
  const ex = { query: async (sql: string, args: unknown[]) => {
    requetes.push({ sql, args });
    if (o.panne && sql.includes(o.panne)) throw new Error("panne témoin");
    const versions = o.versions ?? [OCCUPATION, POPULATION];
    if (sql.includes("DISTINCT ON")) return { rows: versions.map((cle) => ({ cle, id: `v-${cle}` })) };
    if (sql.includes("'esa-worldcover")) return { rows: args[0] ? [{ ...grille, version: args[0], precision: "10 m", couche: `sol-${no}`, classes: [{ valeur: 50, libelle: "Bâti" }] }] : [] };
    if (sql.includes("'worldpop-mar")) return { rows: args[0] ? [{ ...grille, version: args[0], precision_donnees: "1 km", unite: "habitants/cellule", couche: `pop-${no}` }] : [] };
    if (sql.includes("FROM geodata_rasters WHERE")) return { rows: [{ ...grille, valeurs: compresser(Float32Array.of(args[0] === `sol-${no}` ? 50 : o.population ?? 1234.4, -1)) }] };
    return { rows: [] };
  } } as unknown as Executeur;
  return { ex, requetes };
}
const textes = (c: ContextePoint) => Object.values(c).flatMap((l) => (l.etat === "non-evaluee" ? [l.motif, ...l.pieces] : [])).filter((x): x is string => x !== null);

describe("B3 : contexte d'un point", () => {
  it("lit la classe et l'estimation avec leur source et les côtés de la cellule", async () => {
    const { ex, requetes } = base();
    const c = await contextePoint(ex, -7.995, 31.005);
    expect(c.occupationSol).toMatchObject({ etat: "evaluee", valeur: { code: 50, libelle: "Bâti" }, source: { periode: "2021", precision: "10 m" } });
    expect(c.population).toMatchObject({ etat: "evaluee", source: { precision: "1 km" } });
    expect(c.population.etat === "evaluee" && c.population.valeur.habitants).toBeCloseTo(1234.4, 3);
    const [x, y] = c.population.etat === "evaluee" ? c.population.source.celluleM : [0, 0];
    expect(x).toBeCloseTo(955, -1);
    expect(y).toBeCloseTo(1109, -1);
    // Aucune position ne part en base, donc dans aucun journal de requêtes ; aucune écriture.
    expect(JSON.stringify(requetes.map((r) => r.args))).not.toMatch(/7\.995|31\.005/);
    expect(JSON.stringify(c)).not.toMatch(/7\.995|31\.005/);
    for (const r of requetes) expect(r.sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
  });

  it("zéro habitant est une valeur ; cellule vide et lieu hors de l'emprise sont deux motifs distincts", async () => {
    expect((await contextePoint(base({ population: 0 }).ex, -7.995, 31.005)).population).toMatchObject({ etat: "evaluee", valeur: { habitants: 0 } });
    const vide = await contextePoint(base().ex, -7.985, 31.005), dehors = await contextePoint(base().ex, 6, 46);
    for (const cle of ["occupationSol", "population"] as const) {
      expect(vide[cle]).toMatchObject({ etat: "non-evaluee", motif: "Cellule sans donnée à cet endroit." });
      expect(dehors[cle]).toMatchObject({ etat: "non-evaluee", motif: "Lieu hors de l’emprise de la source." });
    }
  });

  it("une grille figée n'est lue qu'une fois ; ses droits, à chaque demande", async () => {
    const { ex, requetes } = base();
    await Promise.all([contextePoint(ex, -7.995, 31.005), contextePoint(ex, -7.995, 31.005)]);
    await contextePoint(ex, -7.985, 31.005);
    const nombre = (texte: string) => requetes.filter((r) => r.sql.includes(texte)).length;
    expect([nombre("FROM geodata_rasters WHERE"), nombre("'esa-worldcover"), nombre("'worldpop-mar")]).toEqual([2, 3, 3]);
  });

  it("une lecture en échec ne retire que sa rubrique, avec sa raison ; la cause va au journal, sans la position", async () => {
    const saine = await contextePoint(base().ex, -7.995, 31.005);
    const erreurs = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const cas: [keyof ContextePoint, Parameters<typeof base>[0]][] = [
        ["occupationSol", { panne: "'esa-worldcover" }], ["population", { panne: "'worldpop-mar" }], ["population", { population: -3 }],
        ["roseDesVents", { panne: "FROM geodata_registre_sources s\n    JOIN" }],
      ];
      for (const [cle, o] of cas) {
        const c = await contextePoint(base(o).ex, -7.995, 31.005);
        expect(c, cle).toEqual({ ...saine, [cle]: { etat: "non-evaluee", motif: LECTURE_ECHOUEE, pieces: [] } });
      }
      expect(erreurs).toHaveBeenCalledTimes(cas.length);
      expect(JSON.stringify(erreurs.mock.calls)).not.toMatch(/7\.995|31\.005/);
    } finally {
      erreurs.mockRestore();
    }
    const en = JSON.parse(readFileSync(new URL("../../../../web/src/lib/i18n/en.json", import.meta.url), "utf8")) as Record<string, string>;
    expect(en[LECTURE_ECHOUEE]).toBeTruthy();
  });

  it("sans source qualifiée, chaque lecture dit ce qui manque, sans identifiant interne et avec sa version anglaise", async () => {
    const c = await contextePoint(base({ versions: [] }).ex, -7.995, 31.005);
    expect(Object.values(c).every((l) => l.etat === "non-evaluee")).toBe(true);
    for (const cle of ["bruit", "risques", "roseDesVents", "temperature"] as const) {
      const l = c[cle];
      expect(l.etat === "non-evaluee" && l.pieces.length, cle).toBeGreaterThan(0);
    }
    const en = JSON.parse(readFileSync(new URL("../../../../web/src/lib/i18n/en.json", import.meta.url), "utf8")) as Record<string, string>;
    for (const t of textes(c)) {
      expect(t).not.toMatch(/\b(GL|MA|SU)-|\bPorte Q\b|\bQ\b/);
      expect(en[t], t).toBeTruthy();
    }
  });
});
