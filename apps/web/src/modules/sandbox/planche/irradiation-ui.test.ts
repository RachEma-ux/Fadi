/** F17, lot 6 : textes des refus, lecture des champs saisis, disponibilité des commandes et calcul hors fil (sans travailleur). */
import { ajouterRectangle, facesAnalyse, lireEpw, maillagesPlanche, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { disponibiliteSoleil } from "./commandes-objets";
import { calculerIrradiationHorsFil } from "./irradiation-hors-fil";
import { albedoDepuisChamps, lireNombreChamp, texteArchivageRefuse, texteLectureEpw, texteRefusIrradiation } from "./irradiation-ui";

const JOURS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Fichier EPW synthétique (valeurs inventées) : diffus horizontal de 100 Wh/m² à chaque heure, rien d'autre. */
function epw(): string {
  const l = ["LOCATION,Lieu fictif,XX,Pays fictif,Synthétique,000000,46.2,6.15,1,400", "DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31"];
  for (let m = 1; m <= 12; m++) for (let j = 1; j <= JOURS[m - 1]!; j++) for (let h = 1; h <= 24; h++) l.push(`2001,${m},${j},${h},60,x,0,0,0,0,0,0,0,100,0,100`);
  return l.join("\n");
}

describe("irradiation : interface (F17, lot 6)", () => {
  it("refus de lecture composés des champs du refus", () => {
    const r = lireEpw(epw().split("\n").slice(0, 100).join("\n"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(texteLectureEpw(r).replace(/\s/g, " ")).toBe("Heures : 98 heures trouvées, 8 760 attendues.");
    const manque = lireEpw(epw().replace("2001,2,21,9,60,x,0,0,0,0,0,0,0,100,0,100", "2001,2,21,9,60,x,0,0,0,0,0,0,0,9999,0,100"));
    expect(manque.ok).toBe(false);
    // 2 lignes d'en-tête, puis 51 jours entiers et 9 heures : ligne 2 + 51 × 24 + 9 = 1 235.
    if (!manque.ok) expect(texteLectureEpw(manque).replace(/\s/g, " ")).toBe("Valeurs manquantes : ligne 1 235 (21 février, 9 h), rayonnement manquant (9999) ou illisible.");
    expect(texteLectureEpw({ ok: false, refus: "illisible", detail: "" })).toContain("ce n'est pas un fichier EPW");
  });

  it("refus du calcul : écart avec la distance, source, albédo, archivage", () => {
    expect(texteRefusIrradiation({ refus: "ecart", distanceKm: 412.04 }, 50)).toBe("Lieu du fichier à 412,0 km de l'Emplacement (admis : 50 km). Choisissez un fichier plus proche ou élargissez l'écart admis.");
    expect(texteRefusIrradiation({ refus: "source" }, 50)).toContain("Source du fichier non renseignée");
    expect(texteRefusIrradiation({ refus: "albedo" }, 50)).toContain("Albédo saisi sans source");
    expect(texteArchivageRefuse("trop_lourd")).toBe("Archivage du fichier météo refusé (fichier de plus de 2,5 Mo) : le calcul n'est pas lancé.");
  });

  it("champs saisis : nombre à virgule, albédo vide = non évalué", () => {
    expect(lireNombreChamp(" 0,2 ")).toBe(0.2);
    expect(lireNombreChamp("")).toBeNull();
    expect(lireNombreChamp("abc")).toBeNaN();
    expect(albedoDepuisChamps("", " ")).toBeNull();
    expect(albedoDepuisChamps("0,25", "Mesure (fictive)")).toEqual({ valeur: 0.25, source: "Mesure (fictive)" });
    expect(albedoDepuisChamps("0,25", "")).toEqual({ valeur: 0.25, source: "" });
  });

  it("disponibilité : sans fichier, sans source, sans Emplacement, sans faces ; lire toujours ; CSV après un résultat", () => {
    expect(disponibiliteSoleil("irradiation", { emplacement: true, facesAnalyse: 1 })).toEqual({ disponible: false, motif: "planche.f17.irradiation.motif.sans-fichier" });
    expect(disponibiliteSoleil("irradiation", { meteo: true, emplacement: true, facesAnalyse: 1 }).motif).toBe("planche.f17.irradiation.refus.source");
    expect(disponibiliteSoleil("irradiation", { meteo: true, sourceMeteo: true, facesAnalyse: 1 }).motif).toBe("planche.f17.irradiation.refus.emplacement");
    expect(disponibiliteSoleil("irradiation", { meteo: true, sourceMeteo: true, emplacement: true }).motif).toBe("planche.f17.motif.sans-faces");
    expect(disponibiliteSoleil("irradiation", { meteo: true, sourceMeteo: true, emplacement: true, facesAnalyse: 2, lecture: true }).disponible).toBe(true);
    expect(disponibiliteSoleil("lire-fichier-meteo", {}).disponible).toBe(true);
    expect(disponibiliteSoleil("exporter-irradiation-csv", {}).disponible).toBe(false);
    expect(disponibiliteSoleil("exporter-irradiation-csv", { resultatIrradiation: true }).disponible).toBe(true);
  });

  it("calcul hors fil sans travailleur : toit plat 4 × 4 m, diffus seul = 876 kWh/m² par an", async () => {
    const lu = lireEpw(epw());
    if (!lu.ok) throw new Error(lu.detail);
    const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
    const r = await calculerIrradiationHorsFil({ faces: facesAnalyse(sol), maillages: maillagesPlanche(sol), pas: 2, periode: { du: { mois: 1, jour: 1 }, au: { mois: 12, jour: 31 } }, lieu: { annee: 2026, latitude: 46.2, longitude: 6.15 }, meteo: lu.meteo, source: "Synthétique (test)", ecartMaxKm: 50, albedo: null, ciel: "isotrope" }).issue;
    expect(r?.genre).toBe("fini");
    if (r?.genre === "fini") {
      expect(r.resultat.faces[0]!.moyenne).toBeCloseTo(876, 6);
      expect(r.resultat.conformite).toBe("non-evaluee");
    }
  });
});
