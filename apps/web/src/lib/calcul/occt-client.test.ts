import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientOcct, type PortWorkerOcct } from "./occt-client";

type Evenement = Parameters<PortWorkerOcct["addEventListener"]>[0];
type Reception = Parameters<PortWorkerOcct["addEventListener"]>[1];

class FauxPort implements PortWorkerOcct {
  readonly postMessage = vi.fn();
  private readonly ecouteurs = new Map<Evenement, Reception>();

  addEventListener(type: Evenement, ecouter: Reception): void {
    this.ecouteurs.set(type, ecouter);
  }

  emettre(type: Evenement, data?: unknown): void {
    this.ecouteurs.get(type)?.(type === "message" ? new MessageEvent(type, { data }) : new Event(type));
  }
}

afterEach(() => { vi.useRealTimers(); });

describe("client OCCT", () => {
  it("corrèle dans chaque instance et retire le délai quand sa réponse est prise", async () => {
    vi.useFakeTimers();
    const atelier = new FauxPort();
    const studio = new FauxPort();
    const clientAtelier = new ClientOcct<{ id: number; valeur: string }>(() => atelier);
    const clientStudio = new ClientOcct<{ id: number; valeur: string }>(() => studio);
    const erreurs = { error: vi.fn(), messageerror: vi.fn() };
    clientAtelier.ecouter(atelier, { ...erreurs, message: (r) => clientAtelier.prendre(r.id)?.resoudre(r.valeur) });
    clientStudio.ecouter(studio, { ...erreurs, message: (r) => clientStudio.prendre(r.id)?.resoudre(r.valeur) });
    const surDelai = vi.fn();
    const premier = clientAtelier.demander(atelier, { nature: "step" }, { delaiMs: 10, surDelai });
    const second = clientStudio.demander(studio, { nature: "charger" }, { delaiMs: 10, surDelai });

    expect(atelier.postMessage).toHaveBeenCalledWith({ nature: "step", id: 1, wasm: undefined });
    expect(studio.postMessage).toHaveBeenCalledWith({ nature: "charger", id: 1, wasm: undefined });
    studio.emettre("message", { id: 1, valeur: "Studio" });
    expect(clientAtelier.enAttente).toBe(1);
    expect(clientStudio.enAttente).toBe(0);
    atelier.emettre("message", { id: 1, valeur: "Atelier" });
    await expect(premier).resolves.toBe("Atelier");
    await expect(second).resolves.toBe("Studio");
    vi.advanceTimersByTime(10);
    expect(surDelai).not.toHaveBeenCalled();
  });

  it("écarte les événements d’un ancien Worker et ne réutilise pas ses identifiants", async () => {
    vi.useFakeTimers();
    const ancien = new FauxPort();
    const nouveau = new FauxPort();
    let courant = ancien;
    const client = new ClientOcct(() => courant);
    const evenements = { message: vi.fn(), error: vi.fn(), messageerror: vi.fn() };
    client.ecouter(ancien, evenements);
    const delaiAncien = vi.fn();
    const promesseAncienne = client.demander(ancien, { nature: "operation" }, { delaiMs: 10, surDelai: delaiAncien });
    const rejetAncien = expect(promesseAncienne).rejects.toThrow("Arrêt");
    client.rejeterTout(() => new Error("Arrêt"));
    courant = nouveau;
    client.ecouter(nouveau, evenements);
    const delaiNouveau = vi.fn(() => client.rejeterTout(() => new Error("Délai")));
    const promesseNouvelle = client.demander(nouveau, { nature: "operation" }, { delaiMs: 15, surDelai: delaiNouveau });
    const rejetNouveau = expect(promesseNouvelle).rejects.toThrow("Délai");

    ancien.emettre("message", { id: 2 });
    ancien.emettre("error");
    ancien.emettre("messageerror");
    vi.advanceTimersByTime(10);
    expect(client.estEnAttente(nouveau, 2)).toBe(true);
    expect(evenements.message).not.toHaveBeenCalled();
    expect(evenements.error).not.toHaveBeenCalled();
    expect(evenements.messageerror).not.toHaveBeenCalled();
    expect(delaiAncien).not.toHaveBeenCalled();
    expect(delaiNouveau).not.toHaveBeenCalled();

    vi.advanceTimersByTime(5);
    expect(delaiNouveau).toHaveBeenCalledOnce();
    expect(client.enAttente).toBe(0);
    await rejetAncien;
    await rejetNouveau;
  });
  it("rejette une demande non transmissible sans laisser de minuteur armé (revue Codex C #837)", async () => {
    vi.useFakeTimers();
    const port = new FauxPort();
    port.postMessage.mockImplementationOnce(() => { throw new DOMException("non clonable", "DataCloneError"); });
    const client = new ClientOcct<{ id: number }>(() => port);
    const surDelai = vi.fn();
    await expect(client.demander(port, { nature: "step" }, { delaiMs: 10, surDelai })).rejects.toThrow("non clonable");
    expect(client.enAttente).toBe(0);
    await vi.advanceTimersByTimeAsync(20);
    expect(surDelai).not.toHaveBeenCalled();
  });
});
