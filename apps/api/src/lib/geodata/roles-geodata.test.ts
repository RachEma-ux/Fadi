import { expect, it, vi } from "vitest";
type Ex = { query: (s: string, v: unknown[]) => Promise<{ rows: unknown[] }> };
vi.mock("./acces.js", () => ({
  requete: async (sql: string, v: unknown[], ex: Ex) => (await ex.query(sql, v)).rows,
  journal: async (acteur: string, action: string, ressource: string, resultat: string, details: unknown, ex: Ex) => { await ex.query("JOURNAL", [acteur, action, ressource, resultat, details]); },
}));
import { motifEcrit } from "./motif.js";
import { donnerRole, retirerRole } from "./roles-geodata.js";

/** Base fictive : une liste de couples compte / rôle et les traces écrites. */
function base(roles: [string, string][], inactifs: string[] = []) {
  const sql: string[] = [];
  const traces: unknown[][] = [];
  const query = async (s: string, v: unknown[]) => {
    sql.push(s);
    if (s === "JOURNAL") { traces.push(v); return { rows: [] }; }
    if (s.startsWith("SELECT")) return { rows: roles.filter((r) => r[1] === "administrateur" && (!v.length || r[0] === v[0])).map(([user_id]) => ({ user_id, actif: !inactifs.includes(user_id) })) };
    const i = roles.findIndex((r) => r[0] === v[0] && r[1] === v[1]);
    if (s.startsWith("DELETE")) return { rows: i < 0 ? [] : roles.splice(i, 1) };
    if (i >= 0) return { rows: [] };
    roles.push([String(v[0]), String(v[1])]);
    return { rows: [{}] };
  };
  return { ex: { query } as never, roles, sql, traces };
}
const geste = (userId: string, role: "administrateur" | "gestionnaire-donnees") => ({ acteur: "a", userId, role, motif: "Départ du service" });

it("le dernier administrateur n'est jamais retiré ; le refus laisse une trace", async () => {
  const b = base([["a", "administrateur"], ["b", "administrateur"], ["b", "gestionnaire-donnees"]]);
  expect(await retirerRole(b.ex, geste("b", "administrateur"))).toBe("retire");
  expect(await retirerRole(b.ex, geste("a", "administrateur"))).toBe("dernier-administrateur");
  expect(b.roles).toEqual([["a", "administrateur"], ["b", "gestionnaire-donnees"]]);
  expect(b.sql[0]).toMatch(/FOR UPDATE OF r FOR SHARE OF u$/);
  expect(b.traces.map((t) => [t[1], t[3]])).toEqual([["role.retire", "succes"], ["role.retrait_refuse", "refus"]]);
});

it("un administrateur au compte suspendu ne compte pas : le seul actif reste, le suspendu se retire", async () => {
  const b = base([["a", "administrateur"], ["b", "administrateur"]], ["b"]);
  expect(await retirerRole(b.ex, geste("a", "administrateur"))).toBe("dernier-administrateur");
  expect(await retirerRole(b.ex, geste("b", "administrateur"))).toBe("retire");
});

it("un autre rôle se retire sans condition ; un rôle absent ne laisse aucune trace", async () => {
  const b = base([["a", "administrateur"], ["b", "gestionnaire-donnees"]]);
  expect(await retirerRole(b.ex, geste("b", "gestionnaire-donnees"))).toBe("retire");
  expect(await retirerRole(b.ex, geste("b", "gestionnaire-donnees"))).toBe("absent");
  expect(await retirerRole(b.ex, geste("b", "administrateur"))).toBe("absent");
  expect(b.traces).toHaveLength(1);
});

it("rôle donné une fois : la seconde demande ne crée ni ligne ni trace ; motif de 10 à 500 caractères", async () => {
  const b = base([["a", "administrateur"]]);
  expect([await donnerRole(b.ex, geste("b", "administrateur")), await donnerRole(b.ex, geste("b", "administrateur"))]).toEqual(["donne", "deja"]);
  expect(b.traces).toEqual([["a", "role.attribue", "b", "succes", { role: "administrateur", motif: "Départ du service" }]]);
  expect([motifEcrit("  court "), motifEcrit(undefined), motifEcrit("x".repeat(501)), motifEcrit(" Départ du service ")]).toEqual([null, null, null, "Départ du service"]);
});

it("l'auteur qui n'est plus administrateur, ou dont le compte est suspendu, ne donne ni ne retire rien", async () => {
  for (const b of [base([["b", "administrateur"], ["c", "administrateur"], ["b", "gestionnaire-donnees"]]), base([["a", "administrateur"], ["b", "administrateur"], ["c", "administrateur"], ["b", "gestionnaire-donnees"]], ["a"])]) {
    const avant = structuredClone(b.roles);
    expect(await donnerRole(b.ex, geste("a", "administrateur"))).toBe("auteur-sans-role");
    expect(await retirerRole(b.ex, geste("b", "administrateur"))).toBe("auteur-sans-role");
    expect(await retirerRole(b.ex, geste("b", "gestionnaire-donnees"))).toBe("auteur-sans-role");
    expect(b.roles).toEqual(avant);
    expect(b.traces).toEqual([]);
  }
});

it("un motif fait de signes invisibles est un motif vide", () => {
  expect([motifEcrit("\u200b".repeat(12)), motifEcrit("..........  "), motifEcrit("          "), motifEcrit({}), motifEcrit(["Départ du service"])]).toEqual([null, null, null, null, null]);
});
