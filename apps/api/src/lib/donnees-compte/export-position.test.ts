/**
 * Export personnel et position du terrain : une ligne qui cite un projet dont le compte ne voit pas la position passe par la
 * garde de `position-projet.ts`. Refus par défaut : seules les colonnes relues de sa table sortent, et ce qui situe le terrain
 * est retiré.
 */
import { describe, expect, it, vi } from "vitest";

// Fonctions pures : aucune base lue (la garde DB-3 refuserait la suite au chargement de db/client.ts).
vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
import { POSITION_MASQUEE } from "../position-projet.js";
import { ligneSansPosition } from "./export.js";

const ORIGINE = [2_500_123.5, 1_150_456.25] as const;

describe("export personnel : position des projets fermés au compte", () => {
  it("une colonne absente de colonnes.ts ne sort pas", () => {
    const ligne = ligneSansPosition("public.project_comments", { id: "c1", body: "Vu.", project_id: "p1", colonne_future: "secret de projet" }, [ORIGINE]);
    expect(ligne).not.toHaveProperty("colonne_future");
    expect(ligne).toMatchObject({ id: "c1", body: "Vu.", project_id: "p1" });
  });

  it("un texte de l'auteur qui situe le terrain est masqué, le reste de la ligne demeure", () => {
    const ligne = ligneSansPosition("public.project_comments", { id: "c2", body: "Borne X 2500130.5 Y 1150460.25", project_id: "p1", step_number: 3 }, [ORIGINE]);
    expect(ligne["body"]).toBe(POSITION_MASQUEE);
    expect(ligne).toMatchObject({ id: "c2", project_id: "p1", step_number: 3 });
  });

  it("une table inconnue du relevé ne rend aucune colonne propre", () => {
    const ligne = ligneSansPosition("public.table_absente", { id: "x", project_id: "p1", note_privee: "rue des Fleurs 12" }, [ORIGINE]);
    expect(ligne).not.toHaveProperty("note_privee");
  });
});
