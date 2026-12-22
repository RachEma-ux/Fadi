/** Import ajouté à une étude : refusé seulement quand les deux ensemble dépassent la mémoire de l'API. */
import { describe, expect, it } from "vitest";
import { refusEtudeLourde } from "./lectures-poids.js";

describe("étude trop lourde pour un import", () => {
  it("une étude légère reçoit tout import admis ; une étude lourde ne refuse que les imports lourds", () => {
    for (const [stocke, importe] of [[0, 400], [25, 400], [35, 360], [80, 100], [120, 10]] as const) expect(refusEtudeLourde(stocke, importe)).toBeNull();
    for (const [stocke, importe] of [[80, 381], [78, 360], [140, 1]] as const) expect(refusEtudeLourde(stocke, importe)).toMatch(new RegExp(`contient déjà ${stocke} Mo de données.*Importez un fichier plus léger, supprimez des objets`));
  });
});
