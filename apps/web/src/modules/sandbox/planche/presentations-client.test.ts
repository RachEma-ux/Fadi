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
  it("supprimer une Planche : le serveur révoque avec elle ; jamais envoyée, la révocation part d'ici ; succès annoncé après la réponse, jamais sur un 409 planche_presente (revue B, arbitrage)", () => {
    const planche = readFileSync(new URL("./Planche.tsx", import.meta.url), "utf8");
    const i = planche.indexOf("const retrait: ");
    expect(i).toBeGreaterThan(0);
    const bloc = planche.slice(i - 600, i + 900);
    expect(bloc).toContain("? await retirerPlancheServeur(id, versionServeur).then((ok) => (ok ? revoquer() :");
    expect(bloc).toContain(": await revoquer();");
    expect(bloc).toContain('e.code === "planche_presente" ? "presente"');
    // Le message de succès vient après la réponse attendue, jamais avant ; 409 planche_presente → liens toujours actifs.
    expect(bloc.indexOf("planche.sb.supprimee")).toBeGreaterThan(bloc.indexOf("await retirerPlancheServeur"));
    expect(bloc).toContain('retrait === "confirme" ? t("planche.sb.supprimee", { nom }) : retrait === "presente" ? t("planche.sb.supprimee-liens-actifs", { nom }) : t("planche.sb.supprimee-sans-serveur", { nom })');
    expect(planche).not.toContain("void retirerPlancheServeur(id, versionServeur)");
    // La Planche source est celle dont le dessin est affiché au clic ; ouverture en cours ou changement pendant le calcul :
    // refus (revue B, arbitrage du coordinateur).
    const j = planche.indexOf("const plancheId = plancheAfficheeRef.current;");
    expect(j).toBeGreaterThan(0);
    const pub = planche.slice(j, j + 2600);
    expect(pub).toContain("plancheAfficheeRef.current === plancheId && indexRef.current.courante === plancheId");
    expect(pub).toContain("!remplacerRef.current");
    const k = pub.indexOf("const p = await construirePublication();");
    expect(pub.indexOf('if (!inchangee()) return setErreurPub(t("planche.publication.erreur.planche_changee"));')).toBeLessThan(k);
    expect(pub.indexOf('if (!inchangee()) return setErreurPub(t("planche.publication.erreur.planche_changee"));', k)).toBeGreaterThan(k);
    expect(pub).toContain("publierPresentation(p, echeancePub || null, plancheId, plancheVersion)");
    // La Planche affichée n'est posée qu'à la fin du chargement de son dessin.
    expect(planche).toMatch(/plancheAfficheeRef\.current = idx\.courante;\n\s*setBrouillonCharge\(true\);/);
    // Revue de B (P2) : « Enregistrer sous » garde le dessin à l'écran sans rechargement ; la copie devient la Planche
    // affichée dès que l'index la désigne, et Publier la publie.
    const sous = planche.slice(planche.indexOf("enregistrerSous: async (nom) => {"), planche.indexOf("renommer: async (nom, altitude) => {"));
    expect(sous).toMatch(/await poserIndex\(idx\);\n(?:\s*\/\/[^\n]*\n)*\s*plancheAfficheeRef\.current = idx\.courante;/);
  });
  it("la publication envoie la version connue de la Planche (0 : jamais envoyée)", async () => {
    repondre(201, { presentation: { jeton: "j" } });
    await publierPresentation({ nom: "N" } as PublicationPresentation, null, "p-1", 3);
    expect(JSON.parse(String(appels[0]!.init.body))).toMatchObject({ plancheId: "p-1", plancheVersion: 3 });
    repondre(201, { presentation: { jeton: "j" } });
    await publierPresentation({ nom: "N" } as PublicationPresentation, null, "p-2");
    expect(JSON.parse(String(appels[1]!.init.body))).toMatchObject({ plancheId: "p-2", plancheVersion: 0 });
  });
});
