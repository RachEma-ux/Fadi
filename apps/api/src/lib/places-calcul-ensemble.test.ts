import { expect, it } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { triangulerIsole } from "./geodata/triangulation-isolee.js";
import { occupationCalcul, PLACES_CALCUL } from "./places-calcul.js";
import { lireIsole } from "./projet-contenus/lecture-isolee.js";
import { lignesChiffrablesAPart } from "./quantites-a-part.js";

const modele = JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele);

it("métrés, contenus et triangulations ensemble : le budget est tenu, tout aboutit, toutes les places sont rendues", async () => {
  let pointe = 0;
  const releve = setInterval(() => { pointe = Math.max(pointe, occupationCalcul().enCours); }, 1);
  const contenu = (compte: string, delai?: number) => lireIsole(compte, () => Promise.resolve({ genre: "planche", nom: "Villa", modele }), false, delai);
  const [metres, contenus, tue, calque] = await Promise.all([
    Promise.all(["m1", "m2", "m3"].map((c) => lignesChiffrablesAPart(c, modele, "debit"))),
    Promise.all(["c1", "c2", "c3"].map((c) => contenu(c))),
    contenu("c4", 0),
    triangulerIsole({ wkb: [], limiteTriangles: 10 }),
  ]);
  clearInterval(releve);
  expect(metres.map((m) => m.ok || m.motif)).not.toContain("chiffrage_occupe");
  expect(metres.map((m) => m.ok || m.motif)).not.toContain("chiffrage_indisponible");
  expect(contenus.map((c) => c?.etat)).toEqual(["lu", "lu", "lu"]);
  expect(tue?.etat).toBe("interrompue");
  expect(calque).toEqual({ ok: true, surfaces: [], triangles: 0 });
  expect(pointe).toBeGreaterThan(0);
  // La triangulation n'attend pas : elle peut s'ajouter, une à la fois.
  expect(pointe).toBeLessThanOrEqual(PLACES_CALCUL + 1);
  expect(occupationCalcul()).toEqual({ enCours: 0, enAttente: 0 });
}, 60_000);
