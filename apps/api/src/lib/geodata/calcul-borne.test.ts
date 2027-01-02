/** Calcul borné : ordre des gestes sur une connexion simulée (le verrou et le délai réels se vérifient en base). */
import { EventEmitter } from "node:events";
import { beforeEach, expect, it, vi } from "vitest";
import type { ClientCalcul } from "./calcul-borne.js";

const etat = vi.hoisted(() => ({ gestes: [] as string[], delais: [] as number[], libre: true, annuler: () => {} }));
vi.mock("../../db/client.js", () => {
  const query = async (sql: string, valeurs: unknown[] = []) => {
    etat.gestes.push(sql.split(/[\s(]/).slice(0, 2).join(" "));
    if (sql.includes("set_config('statement_timeout', $1, true)")) etat.delais.push(Number(valeurs[0]));
    if (sql.includes("pg_try_advisory")) return { rows: [{ libre: etat.libre, pid: 7 }] };
    return { rows: [] };
  };
  return {
    pool: {
      connect: async () => ({ query, release: () => etat.gestes.push("rendue") }),
      query: async (_sql: string, [pid]: number[]) => { await Promise.resolve(); etat.gestes.push(`annulation ${pid}`); etat.annuler(); return { rows: [] }; },
    },
  };
});
const { calculBorne, sousDelai } = await import("./calcul-borne.js");

const reponse = () => Object.assign(new EventEmitter(), { destroyed: false });
beforeEach(() => { etat.gestes = []; etat.delais = []; etat.libre = true; etat.annuler = () => {}; });

it("rend la valeur, valide et n'écoute plus le départ", async () => {
  const r = reponse();
  expect(await calculBorne("compte", r, async () => 5)).toEqual({ etat: "fait", valeur: 5 });
  expect(etat.gestes.slice(-2)).toEqual(["COMMIT", "rendue"]);
  expect(r.listenerCount("close")).toBe(0);
});

it("refuse un second calcul du même compte sans le commencer", async () => {
  etat.libre = false;
  const f = vi.fn();
  expect(await calculBorne("compte", reponse(), f)).toEqual({ etat: "occupe" });
  expect(f).not.toHaveBeenCalled();
});

it("dit le délai dépassé et n'enregistre rien ; une autre erreur remonte", async () => {
  expect(await calculBorne("compte", reponse(), () => Promise.reject(Object.assign(new Error(), { code: "57014" })))).toEqual({ etat: "delai" });
  expect(etat.gestes).not.toContain("COMMIT");
  await expect(calculBorne("compte", reponse(), () => Promise.reject(new Error("autre")))).rejects.toThrow("autre");
});

it("le navigateur parti : la requête est arrêtée, puis seulement la connexion est rendue", async () => {
  const r = reponse();
  const calcul = calculBorne("compte", r, () => new Promise((_, refuser) => {
    etat.annuler = () => refuser(Object.assign(new Error(), { code: "57014" }));
    r.emit("close");
  }));
  expect(await calcul).toEqual({ etat: "abandonne" });
  expect(etat.gestes.filter((g) => g.startsWith("annulation"))).toEqual(["annulation 7"]);
  expect(etat.gestes.indexOf("annulation 7")).toBeLessThan(etat.gestes.indexOf("rendue"));
  expect(etat.gestes).not.toContain("COMMIT");
});

it("le navigateur part entre deux requêtes : la suivante n'est pas envoyée, même dans une partie facultative", async () => {
  // En base, une annulation reçue par une connexion qui n'exécute rien est sans effet : elle n'arrêterait pas la requête suivante.
  for (const suite of [(c: ClientCalcul) => c.query("SUITE du calcul"), (c: ClientCalcul) => sousDelai(c, () => c.query("SUITE du calcul"))]) {
    etat.gestes = [];
    const r = reponse();
    expect(await calculBorne("compte", r, async (client) => { await client.query("DEBUT du calcul"); r.emit("close"); return suite(client); })).toEqual({ etat: "abandonne" });
    expect(etat.gestes).toContain("DEBUT du");
    expect(etat.gestes).not.toContain("SUITE du");
    expect(etat.gestes).not.toContain("COMMIT");
  }
});

it("une partie qui dépasse le délai laisse le reste du calcul s'enregistrer", async () => {
  const issue = await calculBorne("compte", reponse(), (client) => sousDelai(client, () => Promise.reject(Object.assign(new Error(), { code: "57014" }))));
  expect(issue).toEqual({ etat: "fait", valeur: null });
  expect(etat.gestes).toContain("ROLLBACK TO");
  expect(etat.gestes).toContain("COMMIT");
});

it("au-delà de trois calculs en même temps, tous comptes confondus, le suivant est refusé puis repasse", async () => {
  const fins: (() => void)[] = [];
  const lents = ["a", "b", "c"].map((c) => calculBorne(c, reponse(), () => new Promise<void>((ok) => { fins.push(ok); })));
  await vi.waitFor(() => expect(fins).toHaveLength(3));
  expect(await calculBorne("d", reponse(), async () => 1)).toEqual({ etat: "sature" });
  for (const f of fins) f();
  await Promise.all(lents);
  expect(await calculBorne("d", reponse(), async () => 1)).toEqual({ etat: "fait", valeur: 1 });
});

it("chaque requête reçoit le temps qui reste, une seconde au moins", async () => {
  vi.useFakeTimers();
  try {
    await calculBorne("compte", reponse(), async (client) => {
      await client.query("SELECT 1");
      vi.advanceTimersByTime(7_000);
      await client.query("SELECT 2");
      vi.advanceTimersByTime(7_000);
      await client.query("SELECT 3");
    });
  } finally {
    vi.useRealTimers();
  }
  expect(etat.delais).toEqual([10_000, 10_000, 3_000, 1_000]);
});
