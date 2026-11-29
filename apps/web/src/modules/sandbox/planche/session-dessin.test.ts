/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6) — côté navigateur : file d'envoi (une opération à la fois, la suivante
 * reportée sur ce que le serveur a enregistré), refus annoncé, annuler / rétablir ses seules opérations. Serveur simulé
 * avec la même règle de report que la route (`reporterOperation`).
 */
import { describe, expect, it } from "vitest";
import { ajouterRectangle, appliquerDeltaPlanche, differencePlanche, modeleVide, reporterOperation, v3, type DeltaPlanche, type Modele } from "@parcours/sandbox-planche-model";
import { ApiSessionsDessin, SuiviSession, couleursParticipants, operationAAnnulerSession, operationARetablirSession, type OperationSession } from "./session-dessin";

const rectangle = (m: Modele, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Serveur simulé : opérations dans l'ordre d'arrivée, report, conflit 409. */
function serveur(base: Modele) {
  const ops: OperationSession[] = [];
  const modeleA = (n: number) => ops.slice(0, n).reduce((m, o) => appliquerDeltaPlanche(m, o.delta), base);
  let attente: Promise<void> | null = null;
  const api = new ApiSessionsDessin(async (adresse, init) => {
    if (attente) await attente;
    const reponse = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status });
    if (init?.method === "POST" && adresse.endsWith("/operations")) {
      const c = JSON.parse(String(init.body)) as { baseSeq: number; delta: DeltaPlanche; libelle: string; annule?: number };
      const r = reporterOperation(modeleA(c.baseSeq), ops.slice(c.baseSeq).map((o) => o.delta), c.delta);
      if (!r.ok) return reponse(409, { error: "conflit", entrees: r.entrees, seq: ops.length });
      ops.push({ seq: ops.length + 1, auteurId: "moi", auteur: "Moi", libelle: c.libelle, delta: json(r.delta), annule: c.annule ?? null });
      return reponse(201, { seq: ops.length, delta: r.delta, rejoue: false });
    }
    const depuis = Number(new URL(adresse, "http://x").searchParams.get("depuis") ?? 0);
    return reponse(200, { session: {}, participants: [], droit: "dessine", operations: ops.slice(depuis) });
  });
  return {
    api,
    ops,
    /** Opération d'un autre, enregistrée directement. */
    autre: (delta: DeltaPlanche) => ops.push({ seq: ops.length + 1, auteurId: "lea", auteur: "Léa", libelle: "Rectangle", delta: json(delta), annule: null }),
    retenir: () => { let liberer!: () => void; attente = new Promise((r) => { liberer = r; }); return () => { attente = null; liberer(); }; },
  };
}

function suivi(base: Modele, s: ReturnType<typeof serveur>) {
  const dessins: Modele[] = [];
  const refus: string[] = [];
  const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], { dessin: (m) => dessins.push(m), refus: (r) => refus.push(r.genre === "refus" ? r.code : r.genre), etat: () => {} });
  return { sv, dessins, refus };
}
const attendre = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 1)); };

describe("dessiner à plusieurs — suivi de la session", () => {
  it("une opération faite pendant qu'une autre est en route part ensuite, reportée sur ce que le serveur a enregistré", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, dessins } = suivi(base, s);
    const liberer = s.retenir();
    const m1 = rectangle(base, 2);
    sv.operer("Rectangle", base, m1);
    // Pendant ce temps, Léa enregistre un rectangle ; puis une seconde opération est faite ici.
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m2 = rectangle(m1, 5);
    sv.operer("Rectangle", m1, m2);
    liberer();
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["lea", "moi", "moi"]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(4);
    expect(dessins.at(-1)).toBe(sv.dessin);
  });

  it("conflit : annoncé, la file est vidée, rien n'est fusionné en silence", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, refus } = suivi(base, s);
    const face = Object.keys(base.racine.faces)[0]!;
    const { pousserTirer } = await import("@parcours/sandbox-planche-model");
    s.autre(differencePlanche(base, pousserTirer(base, face, 1).modele)!);
    sv.operer("Pousser", base, pousserTirer(base, face, 2).modele);
    await attendre(() => refus.length > 0);
    expect(refus).toEqual(["conflit"]);
    expect(sv.enAttente).toBe(0);
    expect(s.ops).toHaveLength(1);
  });

  it("annuler et rétablir ne visent que ses propres opérations", () => {
    const o = (seq: number, auteurId: string, annule: number | null = null): OperationSession => ({ seq, auteurId, auteur: auteurId, libelle: `op${seq}`, delta: {}, annule });
    const ops = [o(1, "moi"), o(2, "lea"), o(3, "moi"), o(4, "lea")];
    expect(operationAAnnulerSession(ops, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(ops, "moi")).toBeNull();
    const apres = [...ops, o(5, "moi", 3)];
    expect(operationAAnnulerSession(apres, "moi")?.seq).toBe(1);
    expect(operationARetablirSession(apres, "moi")?.seq).toBe(5);
    // Rétablir (annuler l'annulation) : l'opération 3 est de nouveau la dernière à annuler.
    const retabli = [...apres, o(6, "moi", 5)];
    expect(operationAAnnulerSession(retabli, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(retabli, "moi")).toBeNull();
    // Une opération nouvelle efface ce qu'on pouvait rétablir.
    expect(operationARetablirSession([...apres, o(6, "moi")], "moi")).toBeNull();
    expect(operationAAnnulerSession([o(1, "lea")], "moi")).toBeNull();
  });

  it("couleurs : une par autre participant, la sienne exclue, stables dans l'ordre de la liste", () => {
    const c = couleursParticipants([{ userId: "hote" }, { userId: "moi" }, { userId: "lea" }], "moi");
    expect([...c.keys()]).toEqual(["hote", "lea"]);
    expect(c.get("hote")).not.toBe(c.get("lea"));
    expect([...c.values()].every((x) => x.startsWith("rgb("))).toBe(true);
  });
});
