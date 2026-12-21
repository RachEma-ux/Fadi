/** GDE-b D3 (T03) sur la base PostGIS créée, migrée et attestée par le job API DB-3. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import * as modele from "@parcours/geodata-model";
import { pool } from "../db/client.js";
import { contexte, scenariosDiagrammes } from "./geodata-diagrammes.scenarios.js";

afterAll(async () => { await pool.end(); });

describe("GeoData — instantanés de diagramme (GDE-b D3)", () => {
  for (const { nom, executer } of scenariosDiagrammes) {
    it(nom, () => executer(pool));
  }

  it("409 couche seule : la zone et la révision de carte n’ont pas changé", () =>
    contexte(pool, async (appel, { saisie, carte }) => {
      const initial = await appel("", saisie);
      expect(initial.status).toBe(200);
      const chemin = `/${initial.id}/1`;
      expect((await appel(chemin)).status).toBe(200);

      // L'hôte autonome relit sa propre composition figée. Simuler seulement la version courante
      // fournie par un hôte distinct, sans réécrire une version publiée ni fabriquer le verdict.
      const rouvrir = modele.rouvrirDiagramme;
      const versionId = randomUUID();
      const composition = { ...carte, couches: carte.couches.map(c => ({ ...c, versionId })) };
      const lecture = vi.spyOn(modele, "rouvrirDiagramme").mockImplementationOnce((definition, courant) =>
        rouvrir(definition, { ...courant, composition }));
      try {
        expect(await appel(chemin)).toEqual({
          status: 409, error: "actualisation_requise", cause: "couche",
          revisionZone: 1, message: "Une couche a changé depuis la saisie.",
        });
        expect(lecture).toHaveBeenCalledOnce();
      } finally {
        lecture.mockRestore();
      }
      expect((await appel(chemin)).status).toBe(200);
    }));
});
