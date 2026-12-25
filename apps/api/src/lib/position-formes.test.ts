/**
 * Refus par défaut, tenu à jour : toute réponse d'un projet est déclarée dans `position-formes.ts`. Le relevé vient du code
 * et des types du serveur ; chaque manque est nommé, avec l'endroit où l'ajouter.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { releverReponses } from "../testing/formes-reponses.js";
import { CANAUX, champsServis, COMMUNS, DOCUMENTS, FORMES, RETIRES } from "./position-formes.js";

const OU = "apps/api/src/lib/position-formes.ts";
const ENTREES = { projectsRouter: "/projects", authRouter: "/auth", adminRouter: "/admin", notificationsRouter: "/notifications", reviewsRouter: "/reviews", comGlobalRouter: "/com", organizationsRouter: "/organizations" };

describe("réponses d'un projet déclarées pour un compte sans droit d'export", () => {
  const { routes, messages } = releverReponses(fileURLToPath(new URL("../../", import.meta.url)), ENTREES, ["MessageServeur", "MessageServeurDessin"]);
  const servi = (fichier: string, champ: string) => RETIRES.has(champ) || COMMUNS.has(champ) || champsServis(FORMES[fichier] ?? {}).champs.has(champ);

  it("chaque route est déclarée, et aucune déclaration ne survit à sa route", () => {
    expect(routes.length).toBeGreaterThan(300);
    const lues = new Set(routes.map((r) => `${r.fichier} ${r.methode} ${r.chemin}`)), declarees = new Set(Object.entries(FORMES).flatMap(([f, x]) => x.routes.map((r) => `${f} ${r}`)));
    expect([...lues].filter((r) => !declarees.has(r)).map((r) => `à ajouter dans ${OU}, FORMES["${r.split(" ")[0]}"].routes : "${r.split(" ").slice(1).join(" ")}"`)).toEqual([]);
    expect([...declarees].filter((r) => !lues.has(r)).map((r) => `à retirer de ${OU} : ${r}`)).toEqual([]);
  });

  it("chaque champ servi est déclaré, ou retiré", () => {
    const manques = new Set<string>();
    for (const r of routes) {
      const f = FORMES[r.fichier];
      if (!f || f.refuse) continue;
      const dire = (champ: string, liste: string) => manques.add(`« ${champ} » (${r.methode} ${r.chemin}) : à ajouter dans ${OU}, FORMES["${r.fichier}"].${liste}${liste === "champs" ? ", ou RETIRES s'il peut dire où est le terrain" : ""}`);
      for (const c of r.champs) if (!servi(r.fichier, c)) dire(c, "champs");
      for (const c of r.dictionnaires) if (c && !champsServis(f).dictionnaires.has(c)) dire(c, "dictionnaires");
      for (const c of r.libres) if (c && !f.libres?.has(c)) dire(c, "libres");
    }
    expect([...manques]).toEqual([]);
  });

  it("chaque envoi hors JSON est classé : fichier, flux, corps écrit à la main, renvoi", () => {
    expect(routes.filter((r) => r.envois.size && !FORMES[r.fichier]?.refuse && !DOCUMENTS[`${r.methode} ${r.chemin}`]).map((r) => `« ${r.methode} ${r.chemin} » (${[...r.envois].join(", ")}) : à classer dans ${OU}, DOCUMENTS`)).toEqual([]);
  });

  it("un canal en direct ne transmet que des champs déclarés", () => {
    expect(Object.entries(messages).flatMap(([type, champs]) => [...champs].filter((c) => !CANAUX.has(c)).map((c) => `« ${c} » (${type}) : à ajouter dans ${OU}, CANAUX`))).toEqual([]);
  });
}, 60_000);
