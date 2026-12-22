// Une chaîne blanche venue d'une source n'est pas une information : les services la rendent comme absente.
import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: db, db: {} }));
import { lireVersion } from "../../routes/geodata/consultation.js";
import { objetsPublies } from "../../routes/geodata/objets-emprise.js";
import { texteDocumente } from "./texte-documente.js";

beforeEach(() => vi.resetAllMocks());

it("rend le texte tel quel, et null pour une valeur absente ou blanche", () => {
  expect(texteDocumente(" Lun-ven ")).toBe(" Lun-ven ");
  expect(["", "  ", "\u00a0", "\n", null, undefined, 3].map(texteDocumente)).toEqual(Array(7).fill(null));
});

it("version d'une couche : période et précision blanches rendues absentes", () => {
  expect(lireVersion({ periode: "  ", precision_donnees: "\t", droits: {} })).toMatchObject({ periode: null, precision: null });
  expect(lireVersion({ periode: "2025", precision_donnees: "1 m", droits: {} })).toMatchObject({ periode: "2025", precision: "1 m" });
});

it("objets à l'emprise : noms et mentions de source blancs rendus absents", async () => {
  db.query.mockResolvedValue({ rows: [{ code: "1", nom: " ", proprietes: {}, g: "{\"type\":\"Point\",\"coordinates\":[0,0]}" }] });
  const lus = await objetsPublies({ couche_titre: "Écoles", source_titre: " ", producteur: "", licence: "  ", attribution: "\t", proprietes_exposees: [] },
    "c", "v", [0, 0, 1, 1], null, 5);
  expect(lus).toMatchObject({ titre: "Écoles", source: null, producteur: null, licence: null, attribution: null, objets: [{ nom: null }] });
});
