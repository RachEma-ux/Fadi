/**
 * Rien de trop retiré : ce que le serveur envoie arrive entier à qui voit la position, et seuls les champs de `RETIRES`
 * manquent aux autres. Les champs viennent du code de chaque route, la déclaration de son adresse : une route lue avec la
 * déclaration d'une autre fait échouer l'essai avec son nom.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
import { releverReponses } from "../testing/formes-reponses.js";
import { projectEntry, type AccountLabel, type JournalRow } from "./journal-audience.js";
import { RETIRES } from "./position-formes.js";
import { routeDeclaree, sansPosition, sansPositionDesProjets } from "./position-projet.js";

const RACINE = fileURLToPath(new URL("../../", import.meta.url));
const ENTREES = { projectsRouter: "/projects", authRouter: "/auth", adminRouter: "/admin", notificationsRouter: "/notifications", reviewsRouter: "/reviews", comGlobalRouter: "/com", organizationsRouter: "/organizations" };
const cles = (v: unknown) => Object.keys((v ?? {}) as object).sort();

describe("champs rendus, avec et sans la position", () => {
  it("vue 3D enregistrée : coupe, affichage et liaison BCF arrivent entiers à qui lit le modèle sans la position", () => {
    const params = {
      nom: "Observation", camera: { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } }, vue: "perspective", presentation: "batiment", aretes: true, niveauId: null,
      coupeHorizontale: 1.2, positionCoupe: 0.5, boiteCoupe: { x0: 0, x1: 0.5, y0: 0, y1: 1 }, liaisonBcf: { source: { flux: "atelier", projet: "p", modele: "fadi-p", revision: 1 }, objets: ["noyau"] },
    };
    const corps = { revision: 2, modele: { definitions: { v: { id: "v", classe: "vue-3d", nom: "Observation", params, version: 1 } } } };
    expect(sansPosition(corps, [], routeDeclaree("GET", "/projects/p/atelier/model")!.forme)).toEqual(corps);
  });

  it("chaque champ d'une route arrive ; sans la position, seuls les champs réservés manquent", () => {
    const { routes } = releverReponses(RACINE, ENTREES, []);
    expect(routes.filter((r) => r.chemin.startsWith("/admin/")).length).toBeGreaterThan(40);
    const ecarts: string[] = [];
    for (const r of routes) {
      const declaree = routeDeclaree(r.methode, r.chemin.replace(/:\w+/g, "x1"));
      if (declaree?.forme.refuse) continue;
      const corps = { projectId: "p", ...Object.fromEntries([...r.champs].filter((c) => !["projectId", "project", "toJSON"].includes(c)).map((c) => [c, true])) };
      const ouvert = sansPositionDesProjets(corps, new Set(["p"]), declaree?.forme);
      const reserve = r.chemin.startsWith("/projects/:projectId") ? sansPosition(corps, [], declaree?.forme) : sansPositionDesProjets(corps, new Set(), declaree?.forme);
      const perdus = [...cles(corps).filter((c) => !cles(ouvert).includes(c)), ...cles(corps).filter((c) => !RETIRES.has(c) && !cles(reserve).includes(c))];
      if (perdus.length) ecarts.push(`${r.methode} ${r.chemin} : ${[...new Set(perdus)].join(", ")}`);
    }
    expect(ecarts).toEqual([]);
  }, 60_000);

  it("journal de l'administration : acteur, comptes cités et adresse IP restent, avec ou sans accès au projet", () => {
    const comptes = new Map<string, AccountLabel>(["u1", "u2"].map((id) => [id, { email: `${id}@example.test`, displayName: null, platformRole: "user" }]));
    const ligne = { id: 7, actorId: "u1", action: "support.granted", targetType: "project", targetId: "p", metadata: { adminId: "u2", hours: 1 }, ip: "192.0.2.7", createdAt: new Date("2026-01-02T03:04:05Z") } as unknown as JournalRow;
    const entree = projectEntry(ligne, { audience: "admin" }, comptes, "u3");
    expect(cles(entree)).toEqual(expect.arrayContaining(["actor", "family", "ip", "subjects"]));
    const corps = JSON.parse(JSON.stringify({ entries: [entree], nextCursor: null, projects: { p: { code: "ESSAI", name: "Projet d'essai" } }, families: ["support"], export: { available: false, reason: "Non disponible" } })) as object;
    for (const ouverts of [new Set(["p"]), new Set<string>()]) expect(sansPositionDesProjets(corps, ouverts, routeDeclaree("GET", "/admin/audit")?.forme)).toEqual(corps);
  });

  it("fiche d'un compte : un événement dont la cible est un projet suit le droit sur ce projet", () => {
    const corps = { audit: [{ id: 1, action: "a", targetType: "project", targetId: "p", metadata: { note: "Site 30.7612, -20.1212" } }] };
    const forme = routeDeclaree("GET", "/admin/users/u")?.forme;
    expect(JSON.stringify(sansPositionDesProjets(corps, new Set(["p"]), forme))).toContain("30.7612");
    expect(JSON.stringify(sansPositionDesProjets(corps, new Set(), forme))).not.toContain("30.7612");
  });
});
