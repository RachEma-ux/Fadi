import { describe, expect, it } from "vitest";
import { bilanSoleil, type SoleilSite, dureeAuSoleil, irradiationPeriode, type IrradiationLue, type PasSolaire, type Visibilite } from "./ensoleillement";

const heure = 3_600_000;
const lieu = { lon: 0, lat: 0 };
const periode = { ...lieu, debutUtc: 0, finUtc: 2 * heure };
function pas(debut: number, fin: number, visibilite: Visibilite): PasSolaire {
  return { ...lieu, debutUtc: debut * heure, finUtc: fin * heure, instantUtc: (debut + fin) * heure / 2,
    position: { etat: "evaluee", valeur: { mode: "utc", decalageMinutes: 0,
      soleil: { hauteur: visibilite === "nuit" ? -1 : 15, azimut: 120 },
      visibilite: { etat: "evaluee", valeur: visibilite } } } };
}
const source: IrradiationLue = { ...periode, sourceId: "temoin", versionId: "v", valeur: 0, unite: "Wh/m²",
  qualifiee: true, methode: "témoin", methodeValidee: true };

describe("G11 · durée au soleil et irradiation", () => {
  it("pondère les intervalles et distingue ombre, nuit et données absentes", () => {
    expect(dureeAuSoleil(periode, [pas(0, 0.5, "visible"), pas(0.5, 2, "masque")]))
      .toMatchObject({ valeur: { minutes: 30, pasMaxMinutes: 90 } });
    expect(dureeAuSoleil(periode, [pas(0, 2, "nuit")])).toMatchObject({ motif: "jour-non-verifie" });
    expect(dureeAuSoleil(periode, [])).toMatchObject({ motif: "couverture-incomplete" });
  });

  it.each([23, 25])("respecte la période UTC fournie pour une journée de %i heures", n => {
    const serie = Array.from({ length: n }, (_, i) => pas(i, i + 1, "visible"));
    expect(dureeAuSoleil({ ...periode, finUtc: n * heure }, serie)).toMatchObject({ valeur: { minutes: n * 60 } });
  });

  it("ne remplace jamais un masque inconnu par une absence d’obstacle", () => {
    const p = pas(0, 2, "visible");
    if (p.position.etat !== "evaluee") throw new Error();
    const manque = { etat: "non-evaluee", motif: "masques-absents" } as const;
    expect(dureeAuSoleil(periode, [{ ...p, position: { etat: "evaluee",
      valeur: { ...p.position.valeur, visibilite: manque } } }])).toEqual(manque);
  });

  it("refuse les trous, doublons, mesures décentrées ou provenant d’un autre lieu", () => {
    const p = pas(0, 1, "visible");
    for (const serie of [[p], [p, p], [p, pas(1.5, 2, "visible")], [{ ...pas(0, 2, "visible"), instantUtc: 0 }],
      [{ ...pas(0, 2, "visible"), lon: 1 }]]) expect(dureeAuSoleil(periode, serie).etat).toBe("non-evaluee");
  });

  it("conserve une irradiation nulle et refuse une donnée non documentée ou périmée", () => {
    expect(irradiationPeriode(periode, source)).toEqual({ etat: "evaluee", valeur: source });
    expect(irradiationPeriode(periode, null)).toMatchObject({ motif: "source-absente" });
    for (const ecart of [{ valeur: null }, { valeur: NaN }, { unite: "" }, { qualifiee: false }, { methodeValidee: false },
      { versionId: "" }, { finUtc: heure }, { lat: 1 }]) {
      expect(irradiationPeriode(periode, { ...source, ...ecart }).etat).toBe("non-evaluee");
    }
  });
});


const date = { annee: 2026, mois: 12, jour: 21 };
const debutUtc = Date.UTC(2026, 11, 21);
const journee = { ...date, ...lieu, debutUtc, finUtc: debutUtc + 24 * heure };
const lecture: SoleilSite = {
  calcul: {
    position: () => pas(0, 1, "nuit").position,
    course: () => ({ etat: "evaluee", valeur: { courses: [{ ...date, points: [] }] } }),
  },
  jour: { ...date, latitude: 0, longitude: 0, nord: 0, horloge: { mode: "utc" }, masques: null },
  heure: 12, periode: journee, pasMinutes: 10, irradiation: null, nuitPolaire: null,
  intervalles: [{ ...journee, heure: 12 }],
};

describe("G11 · qualification du bilan", () => {
  it("ne conclut pas à une nuit polaire sur des échantillons nocturnes seuls", () => {
    expect(bilanSoleil(lieu, lecture)).toMatchObject({ valeur: { controle: null, duree: { motif: "jour-non-verifie" } } });
    const nuitPolaire = { ...journee, methode: "vérification témoin", verifiee: true };
    expect(bilanSoleil(lieu, { ...lecture, nuitPolaire })).toMatchObject({ valeur: { duree: { valeur: { minutes: 0 } } } });
    for (const diff of [{ lon: 1 }, { verifiee: false }, { methode: "" }, { finUtc: debutUtc }]) {
      expect(bilanSoleil(lieu, { ...lecture, nuitPolaire: { ...nuitPolaire, ...diff } }))
        .toMatchObject({ valeur: { controle: null, duree: { etat: "non-evaluee" } } });
    }
  });
  it("écarte une lecture périmée, une période d’une autre date ou un instant décalé", () => {
    expect(bilanSoleil({ ...lieu, lon: 1 }, lecture)).toMatchObject({ motif: "lieu-incoherent" });
    expect(bilanSoleil(lieu, { ...lecture, periode: { ...journee, jour: 22 } }))
      .toMatchObject({ valeur: { duree: { motif: "periode-invalide" } } });
    expect(bilanSoleil(lieu, { ...lecture, intervalles: [{ ...journee, heure: 13 }] }))
      .toMatchObject({ valeur: { duree: { motif: "instant-incoherent" } } });
  });
  it("conserve les diagnostics datés et les autres courbes", () => {
    const diagnostic = { etat: "non-evaluee", motif: "heure-sautee", instant: { ...date, heure: 2 } } as const;
    const ref = { mois: 6, jour: 21, points: [] };
    const calcul: SoleilSite["calcul"] = { ...lecture.calcul, course: () => ({
      etat: "evaluee", valeur: { courses: [ref], indisponibles: [diagnostic] },
    }) };
    expect(bilanSoleil(lieu, { ...lecture, calcul }))
      .toMatchObject({ valeur: { duree: diagnostic, diagnostics: [diagnostic], courbes: [ref] } });
  });
});

it("refuse la preuve polaire contredite par un milieu à +12 degrés", () => {
  const calcul: SoleilSite["calcul"] = { ...lecture.calcul, position: (_, h) => h !== 12 ? pas(0, 1, "nuit").position :
    { etat: "evaluee", valeur: { soleil: { hauteur: 12, azimut: 180 }, mode: "utc", decalageMinutes: 0,
      visibilite: { etat: "evaluee", valeur: "visible" } } } };
  const nuitPolaire = { ...journee, methode: "témoin", verifiee: true };
  expect(bilanSoleil(lieu, { ...lecture, heure: 0, calcul, nuitPolaire }))
    .toMatchObject({ valeur: { controle: null, duree: { motif: "position-incoherente" } } });
});
