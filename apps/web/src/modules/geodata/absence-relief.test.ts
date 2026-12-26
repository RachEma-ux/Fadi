import { etendueFr } from "./terrain-ops";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { libelleNonEvalue } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import type { ProfilRecu } from "./client";
import { LacunesProfil, LIBELLES_ABSENCE, MotifAbsenceRelief } from "./panneaux/AbsenceRelief";
import { lacunesParCause } from "./terrain-ops";

type P = ProfilRecu["points"][number];
const point = (chainage: number, altitude: number | null, absence?: P["absence"]): P =>
  ({ chainage, lon: 0, lat: 0, altitude, source: null, interpolee: false, ...(absence && { absence }) });
const profil = [point(0, null, "hors-emprise"), point(10, null, "hors-emprise"), point(20, null, "sans-donnee"), point(30, 0), point(40, null, "hors-emprise"), point(50, null, "calcul-interdit")];

describe("O50 : point sans relief", () => {
  it("sépare les suites dès que la cause change ; l'altitude zéro n'est pas une lacune", () => {
    expect(lacunesParCause(profil)).toEqual([
      { cause: "hors-emprise", debut: 0, fin: 10 }, { cause: "sans-donnee", debut: 20, fin: 20 }, { cause: "hors-emprise", debut: 40, fin: 40 }, { cause: "calcul-interdit", debut: 50, fin: 50 },
    ]);
    expect(lacunesParCause([point(0, 12)])).toEqual([]);
    expect(lacunesParCause([point(0, null)])).toEqual([{ cause: null, debut: 0, fin: 0 }]);
  });

  it("écrit une ligne par cause, avec son icône et ses distances", () => {
    const html = renderToStaticMarkup(createElement(LacunesProfil, { points: profil }));
    expect(html.match(/<p /g)).toHaveLength(3);
    expect(html).toMatch(/data-gd-absence-icone="hors-emprise".*Hors de l&#x27;emprise des reliefs publiés :.*0 m – 10 m ; 40 m/);
    expect(html).toMatch(/data-gd-absence-icone="sans-donnee".*sans donnée :.*20 m/);
    expect(html).toMatch(/data-gd-absence-icone="calcul-interdit".*interdit de calcul :.*50 m/);
    expect(renderToStaticMarkup(createElement(LacunesProfil, { points: [point(0, 1)] }))).toBe("");
    // Cause non reçue : aucune des deux n'est affirmée.
    const inconnue = renderToStaticMarkup(createElement(LacunesProfil, { points: [point(0, null)] }));
    expect(inconnue).toContain("hors couverture ou sans valeur");
    expect(inconnue).not.toContain("<svg");
  });

  it("au point : le motif reçu et la marque de sa cause", () => {
    expect(renderToStaticMarkup(createElement(MotifAbsenceRelief, { absence: "sans-donnee", motif: "Sans donnée : …" }))).toContain('data-gd-absence="sans-donnee"');
    expect(renderToStaticMarkup(createElement(MotifAbsenceRelief, { motif: "Lecture en cours" }))).not.toContain("<svg");
  });

  it("chaque texte a sa version anglaise", () => {
    const t = new Traducteur(en as Record<string, string>);
    for (const x of [
      ...Object.values(LIBELLES_ABSENCE), libelleNonEvalue("relief-hors-emprise"), libelleNonEvalue("relief-sans-donnee"), libelleNonEvalue("relief-calcul-interdit"),
      "Hors de l'emprise des reliefs publiés :", "Relief publié, mais sans donnée :", "Relief publié, mais interdit de calcul :",
      "Hors de l'emprise : aucun relief publié ne s'étend jusqu'à ce point. Altitude indisponible, jamais estimée.",
      "Sans donnée : un relief publié s'étend jusqu'à ce point, mais n'y donne aucune altitude (jamais estimée).",
      "Interdit de calcul : un relief publié s'étend jusqu'à ce point, mais ses droits n'autorisent pas à y lire une altitude.",
    ]) expect(t.traduire(x), x).not.toBe(x);
  });

  it("écrit une étendue avec la même unité et la même précision aux deux bouts", () => {
    expect(etendueFr(0, 50)).toBe("0 m – 50 m");
    expect(etendueFr(0, 5)).toBe("0,0 m – 5,0 m");
    expect(etendueFr(400, 1200)).toBe("0,40 km – 1,20 km");
    expect(etendueFr(50.1, 50.4)).toBe("50,1 m – 50,4 m");
    expect(etendueFr(40, 40)).toBe("40 m");
  });
});
