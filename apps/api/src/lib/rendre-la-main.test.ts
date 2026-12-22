import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, etapesLot, modeleVide, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { aTourDeRole, connexionsEpuisees, EtudeOccupee, parEtapes, verrouOccupe } from "./rendre-la-main.js";

const occuper = (ms: number) => { const t = performance.now(); while (performance.now() - t < ms); };

describe("connexions à la base épuisées", () => {
  it("reconnaît l'attente dépassée, directe ou enveloppée, et rien d'autre", () => {
    const attente = new Error("timeout exceeded when trying to connect");
    expect(connexionsEpuisees(attente)).toBe(true);
    expect(connexionsEpuisees(new Error("Failed query", { cause: attente }))).toBe(true);
    expect(connexionsEpuisees(new Error("autre"))).toBe(false);
    expect(connexionsEpuisees(null)).toBe(false);
  });
});

describe("travail long du serveur", () => {
  it("rend la main entre deux étapes : une autre demande passe avant la fin", async () => {
    const ordre: string[] = [];
    function* etapes(): Generator<void, string, void> {
      for (let i = 0; i < 6; i++) { occuper(4); ordre.push("etape"); yield; }
      return "fini";
    }
    const long = parEtapes(etapes(), 8).then((r) => ordre.push(r));
    setImmediate(() => ordre.push("autre demande"));
    await long;
    expect(ordre.indexOf("autre demande")).toBeGreaterThan(0);
    expect(ordre.indexOf("autre demande")).toBeLessThan(6);
    expect(ordre.at(-1)).toBe("fini");
  });

  it("une étape refusée arrête tout et remonte son erreur", async () => {
    let faites = 0;
    function* etapes(): Generator<void, string, void> { faites++; yield; faites++; throw new Error("refus"); }
    await expect(parEtapes(etapes())).rejects.toThrow("refus");
    expect(faites).toBe(2);
  });

  it("le travail s'arrête quand la vérification lève, la main rendue", async () => {
    let faites = 0;
    function* etapes(): Generator<void, string, void> { for (;;) { faites++; occuper(3); yield; } }
    await expect(parEtapes(etapes(), 5, () => { if (faites > 4) throw new Error("client parti"); })).rejects.toThrow("client parti");
  });

  it("un lot appliqué par étapes rend le même modèle ; refusé en route, il ne rend rien", async () => {
    const lot = (commands: Commande[]) => ({ requestId: "etapes", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "", commands });
    const texte = (id: string): Commande => ({ type: "texte.creer", params: { id, niveauId: "n", position: { x: 0, y: 0, frame: "local", unit: "m" }, texte: id } });
    const e: ModeleAtelier = appliquerLot(modeleVide(), lot([{ type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } }])).etat;
    const avant = JSON.stringify(e);
    expect(await parEtapes(etapesLot(e, lot([texte("a"), texte("b")])), 0)).toEqual(appliquerLot(e, lot([texte("a"), texte("b")])));
    await expect(parEtapes(etapesLot(e, lot([texte("a"), texte("a")])), 0)).rejects.toThrow(/commands\[1\]/);
    expect(JSON.stringify(e)).toBe(avant);
  });
});

describe("écritures d'une même étude", () => {
  it("l'attente est bornée : la demande est refusée sans être faite plus tard, et la suivante passe", async () => {
    let rendre = () => {}, faite = false;
    const longue = aTourDeRole("C", () => new Promise<void>((r) => { rendre = r; }), 20);
    await expect(aTourDeRole("C", async () => { faite = true; }, 20)).rejects.toBeInstanceOf(EtudeOccupee);
    const suivante = aTourDeRole("C", async () => "passe", 500);
    rendre();
    await longue; // commencée : jamais coupée, même plus longue que l'attente
    expect([await suivante, faite]).toEqual(["passe", false]);
  });
  it("un verrou non rendu à temps se reconnaît, erreur enveloppée ou non", () => {
    const pg = Object.assign(new Error("lock"), { code: "55P03" });
    expect([pg, new Error("requête", { cause: pg }), new Error("autre"), null].map(verrouOccupe)).toEqual([true, true, false, false]);
  });
  it("passent une à une, dans l'ordre, même après un échec ; une autre étude n'attend pas", async () => {
    const ordre: string[] = [];
    const attendre = () => new Promise<void>((r) => setTimeout(r, 5));
    const travail = (nom: string, echec = false) => async () => { ordre.push(`${nom} debut`); await attendre(); ordre.push(`${nom} fin`); if (echec) throw new Error(nom); return nom; };
    const r = await Promise.allSettled([aTourDeRole("A", travail("a1", true)), aTourDeRole("A", travail("a2")), aTourDeRole("B", travail("b1"))]);
    expect(r.map((x) => x.status)).toEqual(["rejected", "fulfilled", "fulfilled"]);
    expect(ordre.filter((x) => x.startsWith("a"))).toEqual(["a1 debut", "a1 fin", "a2 debut", "a2 fin"]);
    expect(ordre.indexOf("b1 debut")).toBeLessThan(ordre.indexOf("a1 fin"));
  });
});
