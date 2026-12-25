/**
 * Hôte générique des Workers de Studio : création paresseuse, identifiants, délai par demande, annulation par
 * AbortSignal, redémarrage après échec, remplacement sur un canal, exécution directe sans Worker.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErreurHote, estEcartee, HoteWorker, type DemandeWorker } from "./hote-worker";

/** Faux Worker : enregistre les messages et laisse le test émettre réponses, progressions et erreurs. */
class FauxWorker {
  static instances: FauxWorker[] = [];
  readonly envoyes: DemandeWorker[] = [];
  termine = false;
  private ecouteurs = new Map<string, ((e: unknown) => void)[]>();
  constructor() { FauxWorker.instances.push(this); }
  addEventListener(type: string, f: (e: unknown) => void) { this.ecouteurs.set(type, [...(this.ecouteurs.get(type) ?? []), f]); }
  readonly transferts: unknown[] = [];
  postMessage(m: DemandeWorker, transfert?: unknown) { this.envoyes.push(m); this.transferts.push(transfert); }
  terminate() { this.termine = true; }
  emettre(type: string, data?: unknown) { for (const f of this.ecouteurs.get(type) ?? []) f({ data }); }
  repondre(valeur: unknown, n = this.envoyes.length - 1) { this.emettre("message", { id: this.envoyes[n]!.id, valeur }); }
}

function hote(o: Partial<ConstructorParameters<typeof HoteWorker>[0]> = {}) {
  FauxWorker.instances = [];
  return new HoteWorker({ creer: () => new FauxWorker() as unknown as Worker, delaiMs: 1000, workerDisponible: () => true, budget: null, ...o });
}
const dernier = () => FauxWorker.instances[FauxWorker.instances.length - 1]!;

afterEach(() => { vi.useRealTimers(); });

describe("hôte des Workers de Studio", () => {
  it("création paresseuse : aucun Worker avant la première demande, un seul ensuite ; réponses rattachées à leur identifiant", async () => {
    const h = hote();
    expect(FauxWorker.instances).toHaveLength(0);
    const a = h.demander("x", 1), b = h.demander("x", 2);
    expect(FauxWorker.instances).toHaveLength(1);
    const w = dernier();
    expect(w.envoyes.map((m) => [m.nature, m.charge])).toEqual([["x", 1], ["x", 2]]);
    expect(w.envoyes[0]!.id).not.toBe(w.envoyes[1]!.id);
    w.repondre("B", 1);
    w.repondre("A", 0);
    await expect(a).resolves.toBe("A");
    await expect(b).resolves.toBe("B");
    // Réponse à un identifiant inconnu : ignorée.
    w.emettre("message", { id: 999, valeur: "?" });
    expect(h.enCours).toBe(0);
  });

  it("la charge est figée à la soumission : un renvoi après l'annulation d'une autre demande garde les réglages demandés", async () => {
    const h = hote(), arret = new AbortController(), reglages = { epaisseur: 0.2 };
    const a = h.demander("x", { epaisseur: 1 }, { signal: arret.signal }), b = h.demander("x", reglages);
    reglages.epaisseur = 0.3;
    arret.abort();
    await expect(a).rejects.toMatchObject({ code: "annulee" });
    expect(FauxWorker.instances).toHaveLength(2);
    expect(dernier().envoyes.map((m) => m.charge)).toEqual([{ epaisseur: 0.2 }]);
    dernier().repondre("fait");
    await expect(b).resolves.toBe("fait");
    // Charge déclarée immuable : pas de seconde copie.
    const immuable = Object.freeze({ epaisseur: 0.4 });
    void h.demander("x", immuable, { chargeImmuable: true }).catch(() => undefined);
    expect(dernier().envoyes.at(-1)!.charge).toBe(immuable);
    h.arreter();
  });

  it("en direct, une valeur refusée par le validateur n'est jamais rendue", async () => {
    const h = hote({ workerDisponible: () => false, direct: (_n, c) => c, valider: (_n, v) => v === null ? "valeur nulle" : null });
    await expect(h.demander("x", null)).rejects.toMatchObject({ code: "invalide" });
    await expect(h.demander("x", 3)).resolves.toBe(3);
    expect(h.refus).toEqual(["x : valeur nulle"]);
  });

  it("progression transmise à la seule demande concernée ; erreur de calcul rejetée sans arrêter le Worker", async () => {
    const h = hote();
    const vus: string[] = [];
    const a = h.demander("x", 1, { surProgression: (p) => vus.push(p.etape) });
    const w = dernier();
    w.emettre("message", { id: w.envoyes[0]!.id, progression: { etape: "lecture" } });
    w.emettre("message", { id: w.envoyes[0]!.id, erreur: "boum" });
    await expect(a).rejects.toMatchObject({ code: "calcul", message: "boum" });
    expect(vus).toEqual(["lecture"]);
    expect(w.termine).toBe(false);
    void h.demander("x", 2);
    expect(FauxWorker.instances).toHaveLength(1);
  });

  it("délai dépassé : toutes les demandes rejetées, Worker arrêté puis recréé ; la réponse tardive de l'ancien est ignorée", async () => {
    vi.useFakeTimers();
    const h = hote();
    const a = h.demander("x", 1, { delaiMs: 50 });
    const b = h.demander("x", 2);
    const w1 = dernier();
    const rejets = Promise.all([expect(a).rejects.toMatchObject({ code: "delai" }), expect(b).rejects.toMatchObject({ code: "delai" })]);
    vi.advanceTimersByTime(50);
    await rejets;
    expect(w1.termine).toBe(true);
    const c = h.demander("x", 3);
    const w2 = dernier();
    expect(w2).not.toBe(w1);
    w1.repondre("tard", 0);
    w2.repondre("ok");
    await expect(c).resolves.toBe("ok");
  });

  it("erreur fatale ou réponse illisible : redémarrage ; trois échecs consécutifs → indisponible pour la session", async () => {
    const h = hote();
    for (const [i, type] of (["error", "messageerror", "error"] as const).entries()) {
      const p = h.demander("x", i);
      dernier().emettre(type);
      await expect(p).rejects.toMatchObject({ code: type === "error" ? "interrompu" : "illisible" });
    }
    expect(FauxWorker.instances).toHaveLength(3);
    expect(h.indisponible).toBe(true);
    await expect(h.demander("x", 4)).rejects.toMatchObject({ code: "indisponible" });
    expect(FauxWorker.instances).toHaveLength(3);
  });

  it("une réponse réussie remet le compteur d'échecs à zéro", async () => {
    const h = hote();
    for (let i = 0; i < 2; i++) { const p = h.demander("x", i); dernier().emettre("error"); await p.catch(() => {}); }
    const ok = h.demander("x", 2); dernier().repondre("ok"); await ok;
    for (let i = 0; i < 2; i++) { const p = h.demander("x", i); dernier().emettre("error"); await p.catch(() => {}); }
    expect(h.indisponible).toBe(false);
  });

  it("annulation (AbortSignal) : demande rejetée « annulee », Worker arrêté sans échec compté, les autres demandes renvoyées au suivant", async () => {
    const h = hote();
    const c = new AbortController();
    const a = h.demander("x", "long", { signal: c.signal });
    const b = h.demander("x", "autre");
    const w1 = dernier();
    c.abort();
    const e = await a.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErreurHote);
    expect((e as ErreurHote).code).toBe("annulee");
    expect((e as Error).name).toBe("AbortError");
    expect(estEcartee(e)).toBe(true);
    expect(w1.termine).toBe(true);
    const w2 = dernier();
    expect(w2).not.toBe(w1);
    expect(w2.envoyes.map((m) => m.charge)).toEqual(["autre"]);
    w1.repondre("ancien", 1);
    w2.repondre("nouveau");
    await expect(b).resolves.toBe("nouveau");
    // Signal déjà annulé : rejet immédiat, rien n'est envoyé.
    await expect(h.demander("x", 0, { signal: c.signal })).rejects.toMatchObject({ code: "annulee" });
    expect(w2.envoyes).toHaveLength(1);
    // Dix annulations ne rendent jamais l'hôte indisponible.
    for (let i = 0; i < 10; i++) { const k = new AbortController(); const p = h.demander("x", i, { signal: k.signal }); k.abort(); await p.catch(() => {}); }
    expect(h.indisponible).toBe(false);
  });

  it("canal : une demande plus récente écarte la précédente (« remplacee ») sans arrêter le Worker ; son résultat tardif est ignoré", async () => {
    const h = hote();
    const a = h.demander("feuille", "A3", { canal: "feuille" });
    const b = h.demander("feuille", "A4", { canal: "feuille" });
    const autre = h.demander("feuille", "A1", { canal: "autre" });
    await expect(a).rejects.toMatchObject({ code: "remplacee" });
    const w = dernier();
    expect(w.termine).toBe(false);
    w.repondre("feuille A3", 0);
    w.repondre("feuille A4", 1);
    w.repondre("feuille A1", 2);
    await expect(b).resolves.toBe("feuille A4");
    await expect(autre).resolves.toBe("feuille A1");
  });

  it("sans Worker : exécution directe par la même fonction ; annulation et remplacement écartent le résultat", async () => {
    const appels: unknown[] = [];
    const h = new HoteWorker({ creer: () => { throw new Error("jamais"); }, delaiMs: 1000, workerDisponible: () => false, direct: (n, c, progresser) => { appels.push(c); progresser({ etape: "analyse" }); return `${n}:${String(c)}`; } });
    const vus: string[] = [];
    await expect(h.demander("x", 1, { surProgression: (p) => vus.push(p.etape) })).resolves.toBe("x:1");
    expect(vus).toEqual(["analyse"]);
    const a = h.demander("x", 2, { canal: "k" });
    const b = h.demander("x", 3, { canal: "k" });
    await expect(a).rejects.toMatchObject({ code: "remplacee" });
    await expect(b).resolves.toBe("x:3");
    const c = new AbortController();
    const p = h.demander("x", 4, { signal: c.signal });
    c.abort();
    await expect(p).rejects.toMatchObject({ code: "annulee" });
    // Erreur levée par la fonction : rejet « calcul ».
    const h2 = new HoteWorker({ creer: () => { throw new Error("jamais"); }, delaiMs: 1000, workerDisponible: () => false, direct: () => { throw new Error("refus"); } });
    await expect(h2.demander("x", 0)).rejects.toMatchObject({ code: "calcul", message: "refus" });
    // Sans Worker ni exécution directe : indisponible.
    const h3 = new HoteWorker({ creer: () => { throw new Error("jamais"); }, delaiMs: 1000, workerDisponible: () => false });
    await expect(h3.demander("x", 0)).rejects.toMatchObject({ code: "indisponible" });
  });

  it("renvoi après annulation : copie seule (aucune liste de transfert) et délai qui repart de zéro", async () => {
    vi.useFakeTimers();
    const h = hote();
    const c = new AbortController();
    const charge = { tampon: new Uint8Array([1, 2, 3]) };
    const a = h.demander("x", "long", { signal: c.signal });
    const b = h.demander("x", charge, { delaiMs: 100 });
    const w1 = dernier();
    expect(w1.transferts).toEqual([undefined, undefined]);
    vi.advanceTimersByTime(80);
    c.abort();
    await expect(a).rejects.toMatchObject({ code: "annulee" });
    const w2 = dernier();
    expect(w2).not.toBe(w1);
    expect(w2.envoyes.map((m) => m.charge)).toEqual([charge]);
    expect(w2.transferts).toEqual([undefined]);
    expect(Array.from(charge.tampon)).toEqual([1, 2, 3]);
    // 80 + 80 ms : au-delà du délai d'origine, mais seulement 80 ms depuis le renvoi — la demande attend encore.
    let issue = "";
    b.then(() => { issue = "resolue"; }, (e: ErreurHote) => { issue = e.code; });
    vi.advanceTimersByTime(80);
    await Promise.resolve();
    expect(issue).toBe("");
    expect(w2.termine).toBe(false);
    vi.advanceTimersByTime(25);
    await Promise.resolve();
    expect(issue).toBe("delai");
    expect(w2.termine).toBe(true);
  });

  it("après trois échecs, repli sur l'exécution directe (mêmes fonctions) au lieu d'un refus ; aucun Worker relancé", async () => {
    const direct = vi.fn((n: string, c: unknown) => `${n}:${String(c)}`);
    const h = hote({ direct });
    expect(h.repli).toBe(false);
    for (let i = 0; i < 3; i++) { const p = h.demander("x", i); dernier().emettre("error"); await expect(p).rejects.toMatchObject({ code: "interrompu" }); }
    expect(direct).not.toHaveBeenCalled();
    expect(h.indisponible).toBe(true);
    expect(h.repli).toBe(true);
    await expect(h.demander("x", 4)).resolves.toBe("x:4");
    expect(direct).toHaveBeenCalledTimes(1);
    expect(FauxWorker.instances).toHaveLength(3);
    // Le canal et l'annulation restent respectés en repli.
    const a = h.demander("x", 5, { canal: "k" });
    const b = h.demander("x", 6, { canal: "k" });
    await expect(a).rejects.toMatchObject({ code: "remplacee" });
    await expect(b).resolves.toBe("x:6");
  });

  it("arrêt explicite : demandes rejetées, Worker arrêté, recréé à la demande suivante", async () => {
    const h = hote();
    const a = h.demander("x", 1);
    const w1 = dernier();
    h.arreter();
    await expect(a).rejects.toMatchObject({ code: "annulee" });
    expect(w1.termine).toBe(true);
    void h.demander("x", 2);
    expect(dernier()).not.toBe(w1);
    expect(h.creations).toBe(2);
  });

  describe("démarrage surveillé", () => {
    const annoncer = (w: FauxWorker) => w.emettre("message", { pret: true });

    it("Worker jamais annoncé : un secours démarre, reprend les demandes en cours, sans échec compté", async () => {
      vi.useFakeTimers();
      const h = hote({ demarrageMs: 100 });
      const a = h.demander("x", "A"), b = h.demander("y", "B");
      const w1 = dernier();
      vi.advanceTimersByTime(99);
      expect(FauxWorker.instances).toHaveLength(1);
      vi.advanceTimersByTime(1);
      const w2 = dernier();
      expect(w2).not.toBe(w1);
      expect([w1.termine, w2.envoyes.length]).toEqual([false, 0]);
      annoncer(w2);
      expect(w1.termine).toBe(true);
      expect(w2.envoyes.map((m) => [m.nature, m.charge])).toEqual([["x", "A"], ["y", "B"]]);
      w1.repondre("tard", 0);
      w2.repondre("a", 0);
      w2.repondre("b", 1);
      await expect(Promise.all([a, b])).resolves.toEqual(["a", "b"]);
      // Le secours est devenu le Worker de l'hôte : pas d'autre secours, demandes suivantes sur lui.
      const c = expect(h.demander("x", 3)).rejects.toMatchObject({ code: "annulee" });
      vi.advanceTimersByTime(500);
      expect(FauxWorker.instances).toHaveLength(2);
      expect([h.vivant, h.indisponible, w2.envoyes.length]).toEqual([true, false, 3]);
      h.arreter();
      await c;
      expect(w2.termine).toBe(true);
    });

    it("Worker seulement lent : il garde ses demandes et le secours est arrêté", async () => {
      vi.useFakeTimers();
      const h = hote({ demarrageMs: 100 });
      const a = h.demander("x", 1);
      const w1 = dernier();
      vi.advanceTimersByTime(100);
      const w2 = dernier();
      annoncer(w1);
      expect([w1.termine, w2.termine]).toEqual([false, true]);
      annoncer(w2);
      w1.repondre("ok");
      await expect(a).resolves.toBe("ok");
      expect(w2.envoyes).toHaveLength(0);
    });

    it("annoncé à temps : aucun secours ; un calcul long ensuite n'en lance pas", () => {
      vi.useFakeTimers();
      const h = hote({ demarrageMs: 100 });
      void h.demander("x", 1).catch(() => undefined);
      annoncer(dernier());
      vi.advanceTimersByTime(900);
      expect(FauxWorker.instances).toHaveLength(1);
    });

    it("secours en erreur, puis délai : la demande est rejetée au délai et tout est arrêté", async () => {
      vi.useFakeTimers();
      const h = hote({ demarrageMs: 100 });
      const a = h.demander("x", 1);
      const rejet = expect(a).rejects.toMatchObject({ code: "delai" });
      vi.advanceTimersByTime(100);
      dernier().emettre("error");
      expect([dernier().termine, h.vivant]).toEqual([true, true]);
      vi.advanceTimersByTime(900);
      await rejet;
      expect(FauxWorker.instances.map((w) => w.termine)).toEqual([true, true]);
    });

    it("demande annulée pendant l'attente du secours : les deux Workers sont arrêtés", async () => {
      vi.useFakeTimers();
      const h = hote({ demarrageMs: 100 });
      const c = new AbortController();
      const rejet = expect(h.demander("x", 1, { signal: c.signal })).rejects.toMatchObject({ code: "annulee" });
      vi.advanceTimersByTime(100);
      c.abort();
      await rejet;
      expect(FauxWorker.instances.map((w) => w.termine)).toEqual([true, true]);
      vi.advanceTimersByTime(1000);
      expect(FauxWorker.instances).toHaveLength(2);
    });
  });

  it("B8.1-c : une charge déclarée « transfert » part avec ses tampons, marqués transférés ; sans transfert, copie seule", async () => {
    const h = hote();
    const tampon = new Float64Array([1, 2, 3]).buffer;
    const a = h.demander("x", { valeurs: new Float64Array(tampon) }, { transfert: [tampon] });
    const b = h.demander("x", 2);
    const w = dernier();
    expect(w.transferts).toEqual([[tampon], undefined]);
    const { estTransfere } = await import("../../../lib/calcul/transferts");
    expect(estTransfere(tampon)).toBe(true);
    w.repondre("A", 0); w.repondre("B", 1);
    await expect(a).resolves.toBe("A");
    await expect(b).resolves.toBe("B");
  });

  it("B8.1-c : une demande transférée n'est jamais renvoyée à un nouveau Worker (annulation d'une autre) : « interrompu »", async () => {
    const h = hote();
    const arret = new AbortController();
    const autre = h.demander("x", 1, { signal: arret.signal });
    const tampon = new ArrayBuffer(8);
    const transferee = h.demander("x", 2, { transfert: [tampon] });
    const copiee = h.demander("x", 3);
    const w1 = dernier();
    arret.abort();
    await expect(autre).rejects.toMatchObject({ code: "annulee" });
    await expect(transferee).rejects.toMatchObject({ code: "interrompu" });
    const w2 = dernier();
    expect(w2).not.toBe(w1);
    expect(w2.envoyes.map((m) => m.charge)).toEqual([3]);
    w2.repondre("C");
    await expect(copiee).resolves.toBe("C");
  });

  it("B8.1-c : un tampon déjà transféré est refusé à l'envoi (erreur de la demande seule, Worker sain)", async () => {
    const h = hote();
    const tampon = new ArrayBuffer(8);
    const premiere = h.demander("x", 1, { transfert: [tampon] });
    const seconde = h.demander("x", 2, { transfert: [tampon] });
    await expect(seconde).rejects.toMatchObject({ code: "calcul" });
    expect(dernier().termine).toBe(false);
    dernier().repondre("A", 0);
    await expect(premiere).resolves.toBe("A");
  });
});
