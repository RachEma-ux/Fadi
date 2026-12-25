/** Modifier un terrain posé (O62) : nom, source, points relevés, épaisseur dessinée. Aucune altitude n'est inventée. */
import { altitudeTerrain, trianglesTerrain, type Occurrence, type OccurrenceQuelconque } from "@parcours/atelier-model";
import { ecrireNombre, fmt, L, nombreChamp, texteChamp, type Lien, type Ligne, type Modification } from "./modele";
import { champPoints3, ecrirePoints3, lirePoints3 } from "./reseaux";
import { donnee, texteNomme } from "./structure";

const terrain: Modification<Occurrence<"terrain">> = {
  commande: "terrain.modifier", attribut: "data-fiche-terrain",
  lire: ({ params: p }) => ({ nom: p.nom ?? "", source: p.source ?? "", points: lirePoints3(p.points), epaisseur: ecrireNombre(p.epaisseur.value) }),
  sections: (b) => [
    { id: "nom", titre: "Nom et source", icone: "studio-text", resume: [texteNomme(b, "nom"), donnee(String(b["source"]).trim(), "source non déclarée")], champs: [texteChamp("nom", "Nom"), texteChamp("source", "Source du relevé", 120)] },
    { id: "points", titre: "Points relevés", icone: "site", resume: [`${(b["points"] as readonly Ligne[]).length} points`], champs: [champPoints3("points", "Points", "Point", "Ajouter un point", 3, 20000)] },
    { id: "epaisseur", titre: "Épaisseur dessinée", icone: "studio-extrude", resume: [String(b["epaisseur"]).trim() === "0" ? "surface seule" : `${String(b["epaisseur"]) || "?"} m`], champs: [nombreChamp("epaisseur", "Épaisseur sous la surface", "m", "0 : la surface seule est dessinée.")] },
  ],
  ecrire: (e, { params: p }) => {
    for (const k of ["nom", "source"] as const) e.groupe(k, [k], () => e.texte(k));
    e.groupe("points", ["points"], () => {
      const pts = ecrirePoints3(e, "points", p.points), vus = new Map<string, number>();
      pts.forEach((q, i) => {
        const cle = `${Math.round(q.x * 1e6)}|${Math.round(q.y * 1e6)}`, autre = vus.get(cle);
        if (autre !== undefined) e.refuser("points", `Les points ${autre + 1} et ${i + 1} ont la même place sur le plan.`);
        else vus.set(cle, i);
      });
      return pts;
    });
    e.groupe("epaisseur", ["epaisseur"], () => L(e.nombre("epaisseur", { original: p.epaisseur.value, longueur: true, exige: true, min: 0 }) ?? 0));
  },
  avertissements: (change, o, etat) => {
    const liens: Lien[] = (Object.values(etat.objets) as OccurrenceQuelconque[]).filter((x) => x.classe === "annotation-fabrication" && x.params.objetId === o.id).map((x) => ({ icone: "studio-text", objetId: x.id }));
    return change("points") && liens.length ? [{ titre: liens.length === 1 ? "1 objet lié à vérifier" : `${liens.length} objets liés à vérifier`, texte: "Les annotations liées gardent leur place.", liens }] : [];
  },
  resultats: ({ params: p }) => {
    const n = p.points.length, z = altitudeTerrain(p, { x: p.points.reduce((s, q) => s + q.x, 0) / n, y: p.points.reduce((s, q) => s + q.y, 0) / n });
    return [
      { libelle: "Triangles", valeur: String(trianglesTerrain(p).length), selon: ["points"], attribut: "data-terrain-triangles" },
      { libelle: "Altitude au centre du semis", valeur: z === null ? "non évaluée (hors du semis)" : `${fmt(z, 2)} m`, selon: ["points"], attribut: "data-terrain-altitude" },
    ];
  },
};
export const MODIFICATIONS_TERRAIN = { terrain };
