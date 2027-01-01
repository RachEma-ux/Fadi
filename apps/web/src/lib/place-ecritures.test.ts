// Place du navigateur pleine (CPT-136) : l'ordre des écritures, base simulée à place bornée.
// Les quatre premiers cas viennent de la relecture du 25 décembre 2026.
import { beforeEach, describe, expect, it, vi } from "vitest";

const dq = vi.hoisted(() => {
  const noms = ["lots", "keyValue", "modelCache", "studioContextes", "studioBrouillons", "comPhotos", "quarantaine"];
  return { noms, t: Object.fromEntries(noms.map((n) => [n, new Map<string, any>()])) as Record<string, Map<string, any>>, place: 1000, panne: false, ecrites: [] as string[] };
});
const pause = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const poids = (e: any) => String(e.value ?? e.enveloppe ?? e.modele ?? e.contexte ?? e.donnees ?? "").length + (e.blob?.size ?? 0);
vi.mock("./persistance-stockage", () => ({ demanderPersistanceStockage: async () => true }));
vi.mock("dexie", () => ({
  default: class {
    version() {
      return { stores: () => {
        for (const n of dq.noms) {
          const m = dq.t[n]!;
          (this as any)[n] = {
            put: async (e: any) => {
              const k = e.id ?? e.key ?? e.cle ?? e.projectId;
              await pause();
              if (dq.panne) throw new Error("base fermée");
              let occupe = 0;
              for (const x of dq.noms) for (const [autre, v] of dq.t[x]!) if (x !== n || autre !== k) occupe += poids(v);
              if (occupe + poids(e) > dq.place) throw { name: "QuotaExceededError" };
              if (n === "keyValue") dq.ecrites.push(String(e.value).slice(0, 7));
              m.set(k, e);
            },
            get: async (k: string) => m.get(k),
            count: async () => m.size,
            delete: async (k: string) => { await pause(); m.delete(k); },
            clear: async () => { m.clear(); },
            bulkDelete: async (cles: string[]) => { await pause(); cles.forEach((k) => m.delete(k)); },
            bulkGet: async (cles: string[]) => cles.map((k) => m.get(k)),
            bulkPut: async (lignes: any[]) => { await pause(); lignes.forEach((e) => m.set(e.id ?? e.key, e)); },
            each: async (f: any) => { await pause(10); [...m.values()].forEach(f); },
            where: () => ({ startsWith: (debut: string) => ({ toArray: async () => [...m.values()].filter((e) => String(e.key).startsWith(debut)) }), below: () => ({ primaryKeys: async () => [] }), equals: () => ({ sortBy: async () => [...m.values()], primaryKeys: async () => [], toArray: async () => [...m.values()] }) }),
            toArray: async () => [...m.values()],
          };
        }
        (this as any).on = () => {}; (this as any).close = () => {}; (this as any).transaction = async (...a: any[]) => a.at(-1)();
        return { upgrade: () => ({}) };
      } };
    }
  },
}));
const { localStore, placePleineStore, PREFIXE_MISE_DE_COTE } = await import("./local-store");
const { ecrireBrouillonHorsLigne } = await import("../modules/studio/hors-ligne/stockage");

beforeEach(async () => {
  (globalThis as any).indexedDB = {};
  dq.panne = false;
  await localStore.oublierTout();
  for (const n of dq.noms) dq.t[n]!.clear();
  dq.ecrites.length = 0;
  dq.t.modelCache!.set("vieux", { projectId: "vieux", modele: "x".repeat(500), fetchedAt: "2026-01-01" });
  dq.t.modelCache!.set("neuf", { projectId: "neuf", modele: "x".repeat(300), fetchedAt: "2026-02-01" });
});
const lot = (id: string, n = 400) => ({ id: `p|${id}`, projectId: "p", requestId: id, ordre: 0, etat: "local", enveloppe: JSON.stringify({ requestId: id, x: "y".repeat(n) }) }) as any;
const grand = (debut: string, n = 400) => debut + "a".repeat(n);

describe("place du navigateur : ordre des écritures (CPT-136)", () => {
  it("brouillon : la valeur la plus récente reste", async () => {
    const a = localStore.setValueChecked("k", grand("ANCIEN ")); await pause(8);
    const b = localStore.setValueChecked("k", "NOUVEAU");
    await Promise.all([a, b]);
    expect(dq.t.keyValue!.get("k").value).toBe("NOUVEAU");
  });

  it("lot retiré pendant la reprise : il ne revient pas", async () => {
    const a = localStore.putLot(lot("r1")); await pause(8);
    await Promise.all([a, localStore.removeLot("p", "r1")]);
    expect([...dq.t.lots!.keys()]).toEqual([]);
  });

  it("déconnexion pendant la reprise : rien n'est réécrit, aucun refus n'est montré au compte suivant", async () => {
    const a = localStore.putLot(lot("r2")).catch(() => undefined); await pause(8);
    await localStore.oublierTout(); await a;
    expect([...dq.t.lots!.keys()]).toEqual([]);
    expect(placePleineStore.get()).toBeNull();
    expect((await localStore.summary()).unconfirmedProjects).toEqual([]);
  });

  it("compte changé dans un autre onglet pendant la reprise : la base partagée n'est plus touchée", async () => {
    const a = localStore.setValueChecked("k", grand("ANCIEN ")); await pause(8);
    localStore.oublierMemoire();
    await expect(a).rejects.toThrow();
    expect(dq.t.keyValue!.size).toBe(0);
  });

  it("place pleine : rien de non envoyé n'est retiré, et l'explication reste jusqu'à ce que le refusé soit enregistré", async () => {
    dq.t.lots!.set("p|z", lot("z", 50)); dq.t.studioBrouillons!.set("v", { cle: "v", donnees: "d" });
    dq.t.comPhotos!.set("f", { id: "f", blob: { size: 20 } }); dq.t.quarantaine!.set("q", { id: "q", donnees: "q" });
    await expect(localStore.setValueChecked("k", grand("", 5000))).rejects.toThrow(/pleine/);
    expect(dq.noms.filter((n) => n !== "keyValue").map((n) => dq.t[n]!.size)).toEqual([1, 1, 0, 1, 1, 1]);
    await localStore.setValueChecked("autre", "1");
    expect(placePleineStore.get()).toMatch(/pleine/);
    await localStore.setValueChecked("k", "1");
    expect(placePleineStore.get()).toBeNull();
  });

  it("une photo refusée puis abandonnée ne retient plus l'explication de place", async () => {
    await expect(localStore.comPhotoEcrire({ id: "ph", userId: "u", blob: { size: 5000 } } as any)).rejects.toThrow(/pleine/);
    expect(placePleineStore.get()).toMatch(/pleine/);
    await localStore.comPhotoSupprimer(["ph"]);
    expect(placePleineStore.get()).toBeNull();
  });

  it("un refus d'une autre nature n'est pas expliqué par la place", async () => {
    await expect(localStore.setValueChecked("k", grand("", 5000))).rejects.toThrow(/pleine/);
    dq.panne = true;
    await expect(localStore.setValueChecked("k", "1")).rejects.toThrow(/indisponible/);
    expect(placePleineStore.get()).toBeNull();
  });

  it("valeurs pressées : celles qui n'ont pas commencé cèdent la place à la dernière", async () => {
    const toutes = Array.from({ length: 6 }, (_, i) => localStore.setValueChecked("k", `valeur${i}`));
    await Promise.all(toutes);
    expect(dq.ecrites).toEqual(["valeur0", "valeur5"]);
    const a = localStore.setValueChecked("k", "avant"), b = localStore.setValueChecked("k", "pendant"), c = localStore.removeValue("k"), d = localStore.setValueChecked("k", "après");
    await Promise.all([a, b, c, d]);
    expect(dq.t.keyValue!.get("k").value).toBe("après");
  });

  it("Studio : un brouillon refusé prend aussi la place d'un modèle lu de l'Atelier", async () => {
    const h = { userId: "u", base: { study: { projectId: "p" } }, pas: [[{ toolId: "y".repeat(400) }]] } as any;
    expect(await ecrireBrouillonHorsLigne("v", h, null)).toMatchObject({ type: "ecrit" });
    expect(dq.t.studioBrouillons!.size).toBe(1);
    expect([...dq.t.modelCache!.keys()]).toEqual(["neuf"]);
  });
});

describe("mises de côté : ordre des écritures", () => {
  const deCote = { key: `${PREFIXE_MISE_DE_COTE}compte`, value: "gardé", updatedAt: "" };

  it("appareil effacé pendant une écriture : elle ne revient pas, la mise de côté et l'écriture suivante restent", async () => {
    dq.t.keyValue!.set(deCote.key, deCote);
    const avant = localStore.setValueChecked("avant", "ANCIEN").catch(() => undefined);
    const efface = localStore.oublierTout((lignes) => lignes);
    const apres = localStore.setValueChecked("apres", "NOUVEAU");
    await Promise.all([avant, efface, apres]);
    expect([...dq.t.keyValue!.keys()].sort()).toEqual(["apres", deCote.key].sort());
  });

  it("dessin rendu pendant une écriture plus ancienne de la même clé : le dessin rendu reste", async () => {
    dq.t.keyValue!.set(deCote.key, deCote);
    const ancienne = localStore.setValueChecked("dessin", "ANCIEN");
    const rendu = localStore.miseDeCotePrendre(() => ({ contenu: "lu", reste: { ...deCote, value: "reste" }, planches: { dessin: "RENDU" }, lots: [], reunir: null }));
    await Promise.all([ancienne, rendu]);
    expect(await rendu).toBe("lu");
    expect(dq.t.keyValue!.get("dessin").value).toBe("RENDU");
  });

  it("remplacement sous condition : à sa place entre deux écritures, jamais pour un autre compte", async () => {
    localStore.setOwner("compte-a");
    const lues: (string | null)[] = [];
    const a = localStore.setValueChecked("k", "A");
    const b = localStore.remplacerValeurSi("k", "compte-a", (present) => { lues.push(present); return present === "A"; }, "B");
    const c = localStore.setValueChecked("k", "C");
    expect((await Promise.all([a, b, c]))[1]).toBe(true);
    expect(lues).toEqual(["A"]);
    expect(dq.t.keyValue!.get("k").value).toBe("C");
    expect(await localStore.remplacerValeurSi("k", "compte-b", () => true, "B")).toBe(false);
    localStore.setOwner(null);
    expect(dq.t.keyValue!.get("k").value).toBe("C");
  });
});
