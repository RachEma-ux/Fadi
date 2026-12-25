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
    // La fin commune est dans retrait-planche.ts (son essai) ; « Supprimer » l'attend avant d'annoncer quoi que ce soit.
    const i = planche.indexOf("      supprimer: async () => {");
    expect(i).toBeGreaterThan(0);
    const bloc = planche.slice(i, planche.indexOf("      partager: async () => {", i));
    expect(bloc).toContain("const retrait = await retirerPlancheEtSesLiens(id, acteursRetrait);");
    expect(planche).toContain("retirerServeur: retirerPlancheServeur,");
    expect(planche).toContain("revoquerLiens: revoquerPresentationsPlanche,");
    expect(planche).toContain('estPresente: (e) => e instanceof ErreurPresentation && e.code === "planche_presente",');
    // Le message de succès vient après la réponse attendue, jamais avant ; 409 planche_presente → liens toujours actifs.
    expect(bloc.indexOf("planche.sb.supprimee")).toBeGreaterThan(bloc.indexOf("await retirerPlancheEtSesLiens"));
    expect(bloc).toContain('retrait === "confirme" ? t("planche.sb.supprimee", { nom }) : retrait === "presente" ? t("planche.sb.supprimee-liens-actifs", { nom }) : t("planche.sb.supprimee-sans-serveur", { nom })');
    // Relecture du 25.12 (P2) : un brouillon appliqué ou abandonné finit de même, et ne dit « appliqué » ou
    // « abandonné » sans réserve qu'une fois ses liens révoqués.
    const r = planche.slice(planche.indexOf("    const retirer = async (id: string): Promise<IssueRetrait> => {"));
    expect(r.slice(0, 600)).toContain("const retrait = await retirerPlancheEtSesLiens(id, acteursRetrait);");
    for (const geste of ["applique", "abandonne"]) {
      expect(planche).toContain(`setMessage(retrait === "confirme" ? t("planche.brouillon.${geste}", { nom: o.nom }) : retrait === "presente" ? t("planche.brouillon.${geste}-liens-actifs", { nom: o.nom }) : t("planche.brouillon.${geste}-sans-serveur", { nom: o.nom }));`);
    }
    expect(planche.match(/const retrait = await retirer\(o\.b\.id\);/g)).toHaveLength(2);
    // Relecture de 0734dfe51 : un serveur qui ne répond jamais ne fait rien perdre. « Appliquer » ouvre l'original,
    // attend que le dessin y soit posé et l'enregistre, puis seulement efface le brouillon (appareil, serveur, liens) ;
    // « Abandonner » rouvre l'original avant de retirer le brouillon.
    const app = planche.slice(planche.indexOf("      appliquer: async () => {"), planche.indexOf("      garder: async () => {"));
    // Second avis : le brouillon est enregistré d'abord, l'original s'ouvre avec l'index complet, et le brouillon ne
    // quitte l'index qu'après l'enregistrement de l'original ; un original illisible rend le brouillon.
    const ordre = ["await ecrire();", "await basculerVers(avecCourante(indexRef.current, o.orig));", "await ouvert;", "if (appliquerApresRef.current !== null)", "await basculerVers(avecCourante(indexRef.current, o.b.id));", "await ecrire();", "await poserIndex(sansPlanche(indexRef.current, o.b.id));", "await retirer(o.b.id);", 't("planche.brouillon.applique"'];
    let depuis = 0;
    for (const x of ordre) { const k = app.indexOf(x, depuis); expect(k, x).toBeGreaterThan(depuis - 1); depuis = k + x.length; }
    expect(app).not.toContain("sansPlanche(indexRef.current, o.b.id), o.orig)");
    const ab = planche.slice(planche.indexOf("      abandonner: async () => {"));
    expect(ab.indexOf("await basculerVers(")).toBeGreaterThan(0);
    expect(ab.indexOf("await basculerVers(")).toBeLessThan(ab.indexOf("await retirer(o.b.id);"));
    expect(planche).not.toMatch(/\n\s*await retirer\(o\.b\.id\);/);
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
