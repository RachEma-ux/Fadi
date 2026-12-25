import { describe, expect, it, vi } from "vitest";
import { retirerPlancheEtSesLiens, type ActeursRetrait } from "./retrait-planche";

const acteurs = (version: number, retrait: boolean | Error, revocation: "ok" | "presente" | Error): ActeursRetrait & { journal: string[] } => {
  const journal: string[] = [];
  return {
    journal,
    oublier: vi.fn(async (id: string) => { journal.push(`oublier ${id}`); return version; }),
    retirerServeur: vi.fn(async (id: string, v: number) => { journal.push(`retirer ${id}@${v}`); if (retrait instanceof Error) throw retrait; return retrait; }),
    revoquerLiens: vi.fn(async (id: string) => { journal.push(`revoquer ${id}`); if (revocation === "presente") throw new Error("planche_presente"); if (revocation instanceof Error) throw revocation; return 1; }),
    estPresente: (e: unknown) => e instanceof Error && e.message === "planche_presente",
  };
};

describe("fin d'une Planche retirée de l'appareil : serveur, puis liens de présentation", () => {
  it("connue du serveur : retirée à sa version, puis ses liens révoqués ; confirmé seulement après les deux réponses", async () => {
    const a = acteurs(4, true, "ok");
    expect(await retirerPlancheEtSesLiens("b1", a)).toBe("confirme");
    expect(a.journal).toEqual(["oublier b1", "retirer b1@4", "revoquer b1"]);
  });
  it("jamais envoyée : la révocation part quand même, par l'identifiant", async () => {
    const a = acteurs(0, true, "ok");
    expect(await retirerPlancheEtSesLiens("b1", a)).toBe("confirme");
    expect(a.journal).toEqual(["oublier b1", "revoquer b1"]);
  });
  it("le serveur ne confirme pas le retrait : rien n'est révoqué ni annoncé comme fait", async () => {
    for (const r of [false, new Error("réseau")]) {
      const a = acteurs(2, r, "ok");
      expect(await retirerPlancheEtSesLiens("b1", a)).toBe("sans-serveur");
      expect(a.journal).not.toContain("revoquer b1");
    }
  });
  it("409 planche_presente : liens toujours actifs ; toute autre erreur : sans serveur", async () => {
    expect(await retirerPlancheEtSesLiens("b1", acteurs(0, true, "presente"))).toBe("presente");
    expect(await retirerPlancheEtSesLiens("b1", acteurs(0, true, new Error("réseau")))).toBe("sans-serveur");
  });
});
