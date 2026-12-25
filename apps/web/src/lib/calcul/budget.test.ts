import { afterEach, describe, expect, it, vi } from "vitest";
import { BudgetCalcul, budgetNavigateur, declarerNoyau, noyauDemarre, placesNavigateur } from "./budget";
import { HoteWorker } from "./hote-worker";
import { Ordonnanceur } from "./ordonnanceur";

/** Travailleur dont l'essai donne les réponses. */
class FauxWorker {
  recus: { id: number; nature: string }[] = [];
  arrete = false;
  private readonly ecouteurs = new Map<string, ((e: unknown) => void)[]>();
  addEventListener(type: string, f: (e: unknown) => void) { this.ecouteurs.set(type, [...(this.ecouteurs.get(type) ?? []), f]); }
  postMessage(m: { id: number; nature: string }) { this.recus.push(m); }
  terminate() { this.arrete = true; }
  emettre(type: string, data?: unknown) { for (const f of this.ecouteurs.get(type) ?? []) f({ data }); }
  repondre(i = this.recus.length - 1) { this.emettre("message", { id: this.recus[i]!.id, valeur: "fait" }); }
}
function hote(budget: BudgetCalcul, o: { fond?: boolean; delaiMs?: number } = {}) {
  const fils: FauxWorker[] = [];
  const h = new HoteWorker({ creer: () => { const w = new FauxWorker(); fils.push(w); return w as unknown as Worker; }, delaiMs: 1000, workerDisponible: () => true, budget, ...o });
  return { h, fils, recus: () => fils.flatMap((f) => f.recus).length };
}
const issue = (p: Promise<unknown>) => p.then((v) => v, (e: { code?: string }) => e.code);
const vide = (b: BudgetCalcul) => expect([b.enCours, b.enAttente]).toEqual([0, 0]);
afterEach(() => vi.useRealTimers());

describe("budget des calculs du navigateur", () => {
  it("places selon les processeurs, un gardé pour l'écran", () => {
    expect([undefined, Number.NaN, 0, 1, 2, 3, 4, 16].map(placesNavigateur)).toEqual([2, 2, 2, 1, 1, 2, 3, 3]);
  });

  it("places réglées par l'entrée du site : deux d'ici là ; une place de plus sert l'attente, une de moins n'arrête rien", () => {
    expect(budgetNavigateur.places).toBe(2);
    const b = new BudgetCalcul(1), entres: number[] = [], rendre: (() => void)[] = [];
    for (const n of [1, 2, 3]) b.prendre((r) => { entres.push(n); rendre.push(r); });
    b.regler(2);
    expect(entres).toEqual([1, 2]);
    b.regler(1);
    rendre[0]!();
    expect([entres, b.enCours]).toEqual([[1, 2], 1]);
    rendre[1]!();
    expect(entres).toEqual([1, 2, 3]);
  });

  it("jamais plus de calculs que de places ; le travail de fond passe après ; une panne rend sa place", async () => {
    const b = new BudgetCalcul(1), ordre: string[] = [];
    let finir!: () => void;
    const premier = b.executer(() => new Promise<void>((r) => { finir = r; }));
    b.prendre((rendre) => { ordre.push("fond"); rendre(); }, true);
    const panne = b.executer(() => { ordre.push("panne"); throw new Error("panne"); });
    const arret = new AbortController();
    const abandonnee = b.executer(() => { ordre.push("abandonnee"); return Promise.resolve(); }, arret.signal);
    arret.abort(new Error("abandon"));
    await expect(abandonnee).rejects.toThrow("abandon");
    expect(ordre).toEqual([]);
    finir();
    await premier;
    await expect(panne).rejects.toThrow("panne");
    await vi.waitFor(() => vide(b));
    expect(ordre).toEqual(["panne", "fond"]);
  });

  it("un hôte n'envoie rien avant sa place, et son délai part à l'envoi", async () => {
    vi.useFakeTimers();
    const b = new BudgetCalcul(1), a = hote(b), c = hote(b);
    const un = issue(a.h.demander("n", 1, { delaiMs: 5000 })), deux = issue(c.h.demander("n", 2, { delaiMs: 100 }));
    expect([a.recus(), c.recus(), b.enAttente]).toEqual([1, 0, 1]);
    vi.advanceTimersByTime(4000);
    a.fils[0]!.repondre();
    expect(await un).toBe("fait");
    expect(c.recus()).toBe(1);
    vi.advanceTimersByTime(101);
    expect(await deux).toBe("delai");
    expect(c.fils[0]!.arrete).toBe(true);
    vide(b);
  });

  it("une demande remplacée garde la place tant que le travailleur calcule", async () => {
    const b = new BudgetCalcul(1), a = hote(b), c = hote(b);
    const un = issue(a.h.demander("n", 1, { canal: "x" })), deux = issue(a.h.demander("n", 2, { canal: "x" })), autre = issue(c.h.demander("n", 3));
    expect(await un).toBe("remplacee");
    a.fils[0]!.repondre(1);
    expect(await deux).toBe("fait");
    expect(c.recus()).toBe(0);
    a.fils[0]!.repondre(0);
    expect(c.recus()).toBe(1);
    c.fils[0]!.repondre();
    expect(await autre).toBe("fait");
    vide(b);
  });

  it("une demande remplacée pendant son attente cède son tour à la nouvelle, sans repasser en fin de file", async () => {
    const b = new BudgetCalcul(1), occupe = hote(b), a = hote(b), c = hote(b);
    const long = issue(occupe.h.demander("n", 0)), un = issue(a.h.demander("n", 1, { canal: "x" })), autre = issue(c.h.demander("n", 2));
    const deux = issue(a.h.demander("n", 3, { canal: "x" }));
    expect(await un).toBe("remplacee");
    expect(b.enAttente).toBe(2);
    occupe.fils[0]!.repondre();
    expect([a.recus(), c.recus()]).toEqual([1, 0]);
    a.fils[0]!.repondre();
    c.fils[0]!.repondre();
    expect([await long, await deux, await autre]).toEqual(["fait", "fait", "fait"]);
    vide(b);
  });

  it("annulation en attente, annulation en calcul, panne et arrêt rendent la place", async () => {
    const b = new BudgetCalcul(1), a = hote(b), c = hote(b);
    const s1 = new AbortController(), s2 = new AbortController();
    const calcule = issue(a.h.demander("n", 1, { signal: s1.signal })), attend = issue(c.h.demander("n", 2, { signal: s2.signal }));
    s2.abort();
    expect(await attend).toBe("annulee");
    expect([b.enCours, b.enAttente, c.recus()]).toEqual([1, 0, 0]);
    s1.abort();
    expect(await calcule).toBe("annulee");
    vide(b);
    const tombe = issue(a.h.demander("n", 3));
    a.fils.at(-1)!.emettre("error");
    expect(await tombe).toBe("interrompu");
    vide(b);
    const arretee = issue(a.h.demander("n", 4)), suivante = issue(c.h.demander("n", 5));
    a.h.arreter();
    expect(await arretee).toBe("annulee");
    c.fils.at(-1)!.repondre();
    expect(await suivante).toBe("fait");
    vide(b);
  });

  it("ordonnanceur : le délai ne court pas pendant l'attente, et une tâche annulée en attente ne calcule jamais", async () => {
    vi.useFakeTimers();
    const b = new BudgetCalcul(1), lances: unknown[] = [];
    let liberer!: () => void;
    b.prendre((rendre) => { liberer = rendre; });
    const o = new Ordonnanceur({ delaiMs: 100, budget: b, executer: ({ charge }) => { lances.push(charge); return Promise.resolve(charge); } });
    const empreinte = { documentId: "d", revision: 1, hash: "h" } as never;
    const une = o.soumettre({ nature: "n", charge: 1, cle: "a", classe: "interactive", empreinte } as never);
    const deux = o.soumettre({ nature: "n", charge: 2, cle: "b", classe: "interactive", empreinte } as never);
    vi.advanceTimersByTime(10_000);
    expect(lances).toEqual([]);
    deux.annuler();
    expect((await deux.issue).etat).toBe("cancelled");
    liberer();
    expect(await une.issue).toMatchObject({ etat: "done", valeur: 1 });
    expect(lances).toEqual([1]);
    vide(b);
  });

  it("un noyau qui démarre libère les autres, jamais lui-même", () => {
    const liberes: string[] = [];
    declarerNoyau("a", () => liberes.push("a"));
    declarerNoyau("b", () => liberes.push("b"));
    noyauDemarre("a");
    expect(liberes).toEqual(["b"]);
  });
});
