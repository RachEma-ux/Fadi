/** F08.10 : refus d'un assemblage bois par une cote, en anglais, avec la mesure à la décimale anglaise. */
import { MOTIFS_ASSEMBLAGE_BOIS, texteRefusAssemblage } from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

it("chaque refus a son anglais ; la mesure est gardée", () => {
  const t = new Traducteur(dico);
  expect(t.traduire(texteRefusAssemblage({ ok: false, motif: "mince", mesure: 0.00005 }))).toBe("Only 0.05 mm of wood would remain beside the machining: keep more than 0.1 mm.");
  expect(t.traduire(texteRefusAssemblage({ ok: false, motif: "jeu", mesure: 0.06 }))).toBe("The clearance must stay smaller than the housed part: less than 60 mm.");
  for (const motif of Object.keys(MOTIFS_ASSEMBLAGE_BOIS) as (keyof typeof MOTIFS_ASSEMBLAGE_BOIS)[]) {
    const fr = texteRefusAssemblage({ ok: false, motif, mesure: 0.0123 });
    expect(fr).not.toContain("{");
    const en = t.traduire(fr);
    expect(en, motif).not.toBe(fr);
    expect(en, motif).toBeTruthy();
  }
});
