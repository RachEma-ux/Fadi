import { expect, it } from "vitest";
import { ajouterRectangle, creerFeuille, modeleVide, poserJalon, poserRevision, registreVide, v3 } from "@parcours/sandbox-planche-model";
import { triangulerIsole } from "./geodata/triangulation-isolee.js";
import { preparerEmissionC5HorsFil } from "./planche-c5-emission-calcul.js";
import { occupationCalcul, PLACES_CALCUL } from "./places-calcul.js";
import { lireIsole } from "./projet-contenus/lecture-isolee.js";
import { lignesChiffrablesAPart } from "./quantites-a-part.js";

const modele = JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele);
// Même dessin, suivi de 6 Mo d'espaces (JSON admis) : le faire parvenir au lecteur, même déjà chaud, dure bien plus que 1 ms.
const lourd = modele + " ".repeat(6_000_000);

/** Un petit jeu de feuilles à émettre. */
function emission() {
  const date = "2026-12-20T09:10:00.000Z";
  const f = creerFeuille(modeleVide(), { numero: "A101", nom: "Plan initial" });
  if (!f.ok) throw new Error("feuille");
  const j = poserJalon(registreVide(), poserRevision(f.modele, { indice: "A", statut: "Partagé" }).modele, { id: "j1", nom: "Premier", date });
  return { jalon: j.jalon, contenu: j.contenu, jeu: { date, sorties: ["pdf"], jeu: "Jeu", destinataire: "", schema: "IFC4", georef: false } } as const;
}

it("métrés, émissions, contenus et triangulations ensemble : le budget est tenu, tout aboutit, toutes les places sont rendues", async () => {
  let pointe = 0;
  const releve = setInterval(() => { pointe = Math.max(pointe, occupationCalcul().enCours); }, 1);
  const contenu = (compte: string, texte = modele, delai?: number) => lireIsole(compte, () => Promise.resolve({ genre: "planche", nom: "Villa", modele: texte, connus: [] }), false, delai);
  const e = emission();
  const [metres, emissions, contenus, tue, calque] = await Promise.all([
    Promise.all(["m1", "m2", "m3"].map((c) => lignesChiffrablesAPart(c, modele, "debit"))),
    Promise.all(["e1", "e2", "e3"].map((c) => preparerEmissionC5HorsFil(c, e))),
    Promise.all(["c1", "c2", "c3"].map((c) => contenu(c))),
    contenu("c4", lourd, 1),
    triangulerIsole({ wkb: [], limiteTriangles: 10 }),
  ]);
  clearInterval(releve);
  for (const refus of ["chiffrage_occupe", "chiffrage_indisponible"]) expect(metres.map((m) => m.ok || m.motif)).not.toContain(refus);
  expect(emissions.map((x) => x.ok)).toEqual([true, true, true]);
  expect(contenus.map((c) => c?.etat)).toEqual(["lu", "lu", "lu"]);
  expect(tue?.etat).toBe("interrompue");
  expect(calque).toEqual({ ok: true, surfaces: [], triangles: 0 });
  expect(pointe).toBeGreaterThan(0);
  // La triangulation n'attend pas : elle peut s'ajouter, une à la fois.
  expect(pointe).toBeLessThanOrEqual(PLACES_CALCUL + 1);
  expect(occupationCalcul()).toEqual({ enCours: 0, enAttente: 0 });
}, 60_000);
