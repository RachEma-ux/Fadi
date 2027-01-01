/** Ombres d'un lien de consultation (EXT-287). Lieu fictif : aucune donnée de projet. */
import { describe, expect, it } from "vitest";
import type { Modele } from "./geometrie-libre.js";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { calculerOmbre, maillagesOmbre, poserOmbres } from "./ombres-capturees.js";
import { anneesProposees, heuresFigees, heuresSoleilLeve, ombresDuLien } from "./ombres-lien.js";
import { copieDeConsultation } from "./planche-c3-copie-servie.js";
import { figerDossierConsultation, type RubriqueConsultation } from "./planche-c3-consultation.js";
import { v3 } from "./vecteur.js";

const LIEU = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 12.5, adresse: "TEMOIN-LIEU", fuseau: "Europe/Zurich" };
const SCENE = { id: "s1", nom: "Vue", position: v3(9, 9, 9), cible: v3(0, 0, 0), champDeVision: 35, projection: "perspective", soleil: { jour: 172, heure: 9.5, annee: 2027 } };

/** Une dalle sur le sol, l'ombre capturée à midi passé et une scène à 9 h 30. */
function dessin(lieu: object | null = LIEU): Modele {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(10, 0, 0), v3(0, 10, 0)).modele;
  m = ajouterRectangle(m, v3(4, 4, 2), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const face = { cle: "sol", objet: null, exterieur: [v3(0, 0, 0), v3(10, 0, 0), v3(10, 10, 0), v3(0, 10, 0)], trous: [], normale: v3(0, 0, 1), aire: 100 } as never;
  const r = calculerOmbre({ face, maillages: maillagesOmbre(m), lieu: { annee: 2027, latitude: 1.234567, longitude: 2.345678, nord: 12.5 }, date: { mois: 6, jour: 21 }, heure: 14.25 });
  if (!r.ok) throw Error(r.refus);
  const pose = poserOmbres(m, [r.ombre], 2027);
  return { ...pose.modele, annotations: { ...pose.modele.annotations, scenes: { s1: SCENE }, reglages: { ...pose.modele.annotations?.reglages, ...(lieu ? { emplacement: lieu } : {}) } } } as unknown as Modele;
}
const servie = (m: Modele, rubriques: RubriqueConsultation[], position: boolean, accordee = position) => {
  const fige = figerDossierConsultation(m, { revision: "r", rubriques, ...(position ? { position: true as const } : {}) })!;
  const r = copieDeConsultation(fige, "Maison", { accordee });
  if (!r.ok) throw Error(r.motif);
  return r.modele;
};

describe("ombres d'un lien de consultation", () => {
  it("heures de l'auteur : ombre capturée et scène, dans l'ordre, sans doublon", () => {
    expect(heuresFigees(dessin())).toEqual([{ annee: 2027, jour: 172, heure: 9.5 }, { annee: 2027, jour: 172, heure: 14.25 }]);
  });

  it("position et rubrique incluses : lieu et heures de l'auteur, tels que le lien les reçoit", () => {
    const o = ombresDuLien(servie(dessin(), ["ombres"], true));
    expect(o).toMatchObject({ etat: "pret", emplacement: { latitude: LIEU.latitude, longitude: LIEU.longitude, nord: LIEU.nord, fuseau: LIEU.fuseau } });
    expect(o?.etat === "pret" && o.heures.map((h) => h.heure)).toEqual([9.5, 14.25]);
  });

  it.each<[string, RubriqueConsultation[], boolean, boolean]>([["position non incluse", ["ombres"], false, false], ["rubrique non cochée", ["surfaces"], true, true], ["droit retiré depuis", ["ombres"], true, false]])("%s : rien à proposer", (_, rubriques, position, accordee) => {
    const m = servie(dessin(), rubriques, position, accordee);
    expect(ombresDuLien(m)).toBeNull();
    if (!accordee) {
      const envoye = JSON.stringify(m);
      for (const temoin of ["1.234567", "2.345678", "77.125", "12.5", "TEMOIN-LIEU", "Europe/Zurich", "Ombre", "soleil", "14 h 15"]) expect(envoye).not.toContain(temoin);
    }
  });

  it("texte ajouté par l'auteur sur une ombre : il ne part pas, et son heure n'est pas proposée", () => {
    const m = dessin(), definitions = Object.fromEntries(Object.entries(m.definitions).map(([id, d]) => [id, d.description ? { ...d, description: `${d.description} NOTE-PRIVEE` } : d]));
    const s = servie({ ...m, definitions }, ["ombres"], true);
    expect(JSON.stringify(s)).not.toContain("NOTE-PRIVEE");
    expect(heuresFigees(s).map((h) => h.heure)).toEqual([9.5]);
  });

  it("nord non déclaré, pôle, fuseau ambigu : non évalué, avec son motif", () => {
    const motif = (lieu: object) => { const o = ombresDuLien(servie(dessin({ ...LIEU, ...lieu }), ["ombres"], true)); return o?.etat === "non-evalue" ? o.motif : o?.etat; };
    expect([motif({ nord: 0 }), motif({ latitude: 90 }), motif({ fuseau: "CET" }), motif({ nord: 0, nordStatut: "declaree" })]).toEqual(["nord", "pole", "fuseau", "pret"]);
  });

  it("rejeu : du lever au coucher, au quart d'heure ; une heure absente ce jour-là est passée", () => {
    const e = { ...LIEU, latitude: 46, longitude: 0 };
    const ete = heuresSoleilLeve(e, 2027, { mois: 6, jour: 21 }), hiver = heuresSoleilLeve(e, 2027, { mois: 12, jour: 21 });
    expect([ete.length > 60, hiver.length < 36]).toEqual([true, true]);
    expect(ete.every((h, i) => i === 0 || h - ete[i - 1]! === 0.25)).toBe(true);
    expect(heuresSoleilLeve(e, 2027, { mois: 6, jour: 21 }, (h) => (h >= 12 && h < 13 ? null : 0)).some((h) => h >= 12 && h < 13)).toBe(false);
  });
});

it("années proposées : vingt ans autour de l'année en cours, et celles que l'auteur a choisies", () => {
  const h = (annee: number) => ({ annee, jour: 1, heure: 12 });
  expect(anneesProposees([], 2027)).toEqual({ min: 2007, max: 2047 });
  expect(anneesProposees([h(1999), h(2027)], 2027)).toEqual({ min: 1999, max: 2047 });
  expect(anneesProposees([h(2060)], 2095)).toEqual({ min: 2060, max: 2100 });
});
