/**
 * P.118 bis (constat a) : la publication porte la Planche d'où elle part ; une Planche jamais envoyée au serveur fait
 * révoquer ses liens par son identifiant ; un refus du serveur (Planche encore présente) remonte avec son code.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErreurPresentation, publierPresentation, revoquerPresentationsPlanche } from "./presentations-client";
import type { PublicationPresentation } from "@parcours/sandbox-planche-model";

const appels: { adresse: string; init: RequestInit }[] = [];
const repondre = (statut: number, corps: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async (adresse: string, init: RequestInit) => {
    appels.push({ adresse, init });
    return new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
  }));
afterEach(() => { appels.length = 0; vi.unstubAllGlobals(); });

describe("P.118 bis — liens de présentation d'une Planche", () => {
  it("la publication envoie l'identifiant de la Planche", async () => {
    repondre(201, { presentation: { jeton: "j" } });
    await publierPresentation({ nom: "N" } as PublicationPresentation, null, "p-1");
    expect(appels[0]!.adresse).toBe("/sandbox/presentations");
    expect(JSON.parse(String(appels[0]!.init.body))).toMatchObject({ echeance: null, plancheId: "p-1" });
  });
  it("révocation par la Planche : nombre rendu, refus nommé", async () => {
    repondre(200, { revoquees: 2 });
    expect(await revoquerPresentationsPlanche("p 1")).toBe(2);
    expect(appels[0]!.adresse).toBe("/sandbox/presentations/planches/p%201/revoquer");
    expect(appels[0]!.init.method).toBe("POST");
    repondre(409, { error: "planche_presente" });
    await expect(revoquerPresentationsPlanche("p")).rejects.toEqual(new ErreurPresentation("planche_presente", 409));
  });
  it("supprimer une Planche : le serveur révoque avec elle ; jamais envoyée, la révocation part d'ici ; succès annoncé après la réponse (revue B)", () => {
    const planche = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    const i = planche.indexOf("const confirmee = versionServeur > 0");
    expect(i).toBeGreaterThan(0);
    const bloc = planche.slice(i, i + 900);
    expect(bloc).toContain("? await retirerPlancheServeur(id, versionServeur)");
    expect(bloc).toContain(": await revoquerPresentationsPlanche(id)");
    // Le message de succès vient après la réponse attendue, jamais avant ; sinon le message « sans serveur ».
    expect(bloc.indexOf("planche.sb.supprimee")).toBeGreaterThan(bloc.indexOf("await retirerPlancheServeur"));
    expect(bloc).toContain('confirmee ? t("planche.sb.supprimee", { nom }) : t("planche.sb.supprimee-sans-serveur", { nom })');
    expect(planche).not.toContain("void retirerPlancheServeur(id, versionServeur)");
    expect(planche).toContain("publierPresentation(p, echeancePub || null, plancheId, await synchro.versionConnue(plancheId))");
  });
  it("la publication envoie la version connue de la Planche (0 : jamais envoyée)", async () => {
    repondre(201, { presentation: { jeton: "j" } });
    await publierPresentation({ nom: "N" } as PublicationPresentation, null, "p-1", 3);
    expect(JSON.parse(String(appels[0]!.init.body))).toMatchObject({ plancheId: "p-1", plancheVersion: 3 });
    repondre(201, { presentation: { jeton: "j" } });
    await publierPresentation({ nom: "N" } as PublicationPresentation, null);
    expect(JSON.parse(String(appels[1]!.init.body))).not.toHaveProperty("plancheVersion");
  });
});
