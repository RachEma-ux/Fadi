/** Copie d'une saisie sur l'appareil : liée au compte, jamais écrasée par un autre onglet, effacée avec le compte. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disque = vi.hoisted(() => ({ valeurs: new Map<string, { key: string; value: string }>(), refuse: false, suite: Promise.resolve() as Promise<unknown> }));
vi.mock("dexie", () => ({
  default: class {
    version() {
      return { stores: () => {
        Object.assign(this, { keyValue: {
          put: async (l: { key: string; value: string }) => { if (disque.refuse) throw new Error("quota"); disque.valeurs.set(l.key, l); },
          get: async (k: string) => disque.valeurs.get(k),
          delete: async (k: string) => { disque.valeurs.delete(k); },
        } });
        return { upgrade: () => undefined };
      } };
    }
    on() { /* cycle de vie de la connexion : sans objet ici */ }
    transaction(_mode: string, ...reste: unknown[]) {
      const t = disque.suite.then(reste.at(-1) as () => Promise<unknown>);
      disque.suite = t.catch(() => undefined);
      return t;
    }
  },
}));
import { cadrageRepris, cadragesACopier, COPIE_CADRAGE, lireCopieCadrages, oublierCadrages, rendreCadrages } from "./cadrage-studio05";
import { localStore } from "./local-store";
import { SaisieGardee } from "./saisie-gardee";
import { CopieSurAppareil, lireCopie } from "./saisie-sur-appareil";

beforeEach(() => { vi.stubGlobal("indexedDB", {}); disque.valeurs.clear(); disque.refuse = false; localStore.setOwner("a"); });
afterEach(() => vi.unstubAllGlobals());
const valeur = async (compte = "a") => (await lireCopie(compte, "texte"))?.valeur ?? null;

describe("copie d'une saisie sur l'appareil", () => {
  it("écrite puis relue par son compte seulement, retirée une fois enregistrée", async () => {
    const c = new CopieSurAppareil("a", "texte");
    expect(await c.ecrire("un")).toBe(true);
    expect(await c.ecrire("deux")).toBe(true);
    expect([await valeur(), await valeur("b")]).toEqual(["deux", null]);
    expect([c.porte("deux"), c.porte("un"), c.porte(null)]).toEqual([true, false, false]);
    expect(await c.ecrire(null)).toBe(true);
    expect(disque.valeurs.size).toBe(0);
  });
  it("un texte repris pendant qu'un autre s'écrit n'est pas tenu pour copié", async () => {
    const c = new CopieSurAppareil("a", "texte");
    await c.ecrire("un");
    const deux = c.ecrire("deux");
    expect(c.porte("un")).toBe(false);
    await Promise.all([deux, c.ecrire("un")]);
    expect([c.porte("un"), await valeur()]).toEqual([true, "un"]);
  });
  it("deux onglets : le second n'efface pas le texte du premier ; après l'avoir lu, il le remplace", async () => {
    const un = new CopieSurAppareil("a", "texte"), deux = new CopieSurAppareil("a", "texte");
    await un.ecrire("un");
    expect([await deux.ecrire("deux"), await deux.ecrire(null), await valeur()]).toEqual([false, false, "un"]);
    const lue = await lireCopie("a", "texte");
    expect(await new CopieSurAppareil("a", "texte", lue).ecrire("trois")).toBe(true);
    expect([await un.ecrire("un bis"), await valeur()]).toEqual([false, "trois"]);
  });
  it("le compte est parti ou le stockage refuse : rien n'est écrit, et l'écran le sait", async () => {
    const c = new CopieSurAppareil("a", "texte");
    localStore.setOwner(null);
    expect(await c.ecrire("un")).toBe(false);
    localStore.setOwner("b");
    expect(await c.ecrire("un")).toBe(false);
    localStore.setOwner("a");
    disque.refuse = true;
    expect(await c.ecrire("un")).toBe(false);
    expect(disque.valeurs.size).toBe(0);
  });
  it("cadrage de Studio 05 : cinq textes et l'étude, une copie illisible est ignorée", async () => {
    const f = { nom: "Cour", question: "", territoire: "", phase: "Opportunité", scenario: "A" };
    const c = new CopieSurAppareil("a", COPIE_CADRAGE);
    const lus = async () => (await lireCopieCadrages("a"))?.cadrages;
    await c.ecrire([{ etude: "12", formulaire: { ...f, site: "1" }, base: f }]);
    expect(await lus()).toEqual([{ etude: "12", formulaire: f, base: f }]);
    for (const illisible of [{ etude: 12, formulaire: f, base: f }, { etude: null, formulaire: { nom: "Cour" }, base: f }, null]) {
      await c.ecrire([illisible, { etude: "13", formulaire: f, base: f }]);
      expect(await lus()).toEqual([{ etude: "13", formulaire: f, base: f }]);
    }
    await c.ecrire("texte");
    expect(await lus()).toEqual([]);
  });
  it("cadrage de Studio 05 : écrire dans une étude garde le texte de l'autre", () => {
    const f = (nom: string) => ({ nom, question: "", territoire: "", phase: "Opportunité", scenario: "A" });
    const [x, y] = ["X", "Y"].map((n) => ({ etude: n, formulaire: f(n + " modifiée"), base: f(n) }));
    oublierCadrages();
    expect(cadragesACopier(null)).toBeNull();
    rendreCadrages([y!]);
    expect(cadragesACopier(null)).toEqual([y]);
    expect(cadragesACopier(x!)).toEqual([y, x]);
    const suite = { ...y!, formulaire: f("Y encore") };
    expect(cadragesACopier(suite)).toEqual([suite]);
    cadrageRepris("Y");
    expect(cadragesACopier(null)).toBeNull();
  });
});

it("recharger ne prévient plus une fois la saisie copiée ; une frappe de plus la remet en danger", () => {
  const s = new SaisieGardee("");
  s.taper("un");
  expect(s.enDanger()).toBe(true);
  s.noterCopie("un");
  expect([s.enDanger(), s.propre()]).toEqual([false, false]);
  s.taper("un de plus");
  expect(s.enDanger()).toBe(true);
});
