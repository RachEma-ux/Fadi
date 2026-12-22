import { expect, it } from "vitest";
import { compterObjets, libelleObjet } from "./libelle-objet";

it("nomme un objet par son nom et son type, sans répéter le type ni montrer d'identifiant", () => {
  expect(libelleObjet({ type: "groupe", nom: "Mur nord", rang: 4 })).toBe("Mur nord (groupe)");
  expect(libelleObjet({ type: "groupe", nom: "Groupe 2", rang: 4 })).toBe("Groupe 2");
  expect(libelleObjet({ type: "composant", nom: null, rang: 3 })).toBe("Composant 3");
  expect(libelleObjet({ type: "face", nom: null, rang: 2 })).toBe("Face 2");
  expect(libelleObjet({ type: "balise", nom: "Façade", rang: 1 })).toBe("Façade");
  expect(libelleObjet(null, 5)).toBe("Objet 5");
});

it("compte les objets par type, au singulier et au pluriel, un objet inconnu à part", () => {
  const d = (type: "face" | "arete") => ({ type, nom: null, rang: 1 }) as const;
  expect(compterObjets([d("arete"), d("arete"), d("face"), null])).toBe("1 face, 2 arêtes, 1 objet");
  expect(compterObjets([])).toBe("");
});
