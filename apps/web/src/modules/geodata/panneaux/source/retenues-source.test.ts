import { describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import type { CoucheRecue, RetenueSourceRecue } from "../../client";
import {
  MOTIFS_RETENUE, ajouterReference, croiserDroitsRetenues, cleReferenceSource, couchesRetenuesLisibles, ligneRetenue, retirerReference, sourcesRetenues,
} from "./retenues-source";

const couche = (etat: RetenueSourceRecue["etat"], motif: RetenueSourceRecue["motif"] = null, versionId = "v1"): RetenueSourceRecue => {
  const reference = { type: "couche" as const, coucheId: "c1", versionId };
  return {
    cle: cleReferenceSource(reference), reference, etat, motif, motifRetrait: null, titre: "Couche", fournisseur: null, version: null,
    territoire: null, periode: null, droits: null, limites: null,
  };
};
const source: RetenueSourceRecue = {
  ...couche("instruction", "source_documentaire"), reference: { type: "source", sourceId: "s1" }, cle: cleReferenceSource({ type: "source", sourceId: "s1" }),
};

describe("Données retenues de Source (SRC-5b)", () => {
  it("donne un motif traduit pour chaque code reçu du serveur", () => {
    for (const texte of Object.values(MOTIFS_RETENUE)) expect((en as Record<string, string>)[texte]).toBeTruthy();
  });

  it("traduit les droits par usage construits par l'interface", () => {
    const l = ligneRetenue({ ...couche("consultable"), droits: { consultation: "autorise", stockage: "refuse" } as RetenueSourceRecue["droits"] });
    const t = new Traducteur(en as Record<string, string>);
    const anglais = t.traduire(l.droits!);
    expect(anglais).not.toMatch(/autorisé|refusé|non qualifié|Consultation :/);
  });

  it("croise les droits courants de la sélection avec la version relue : le refus l'emporte", () => {
    const relue = { id: "c1", version: { id: "v1", droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "inconnu", partage: "autorise", telechargement: "autorise", export: "autorise" } } } as unknown as CoucheRecue;
    const courante = { ...couche("consultable"), droits: { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "refuse", commercial: "autorise", partage: "autorise", telechargement: "autorise", export: "autorise" } } as RetenueSourceRecue;
    const [c] = croiserDroitsRetenues([relue], [courante]);
    expect(c!.version.droits.tuiles).toBe("refuse");
    expect(c!.version.droits.commercial).toBe("inconnu");
    expect(c!.version.droits.consultation).toBe("autorise");
    expect(croiserDroitsRetenues([relue], [])).toEqual([]);
    const autorisee = { ...courante, droits: relue.version.droits };
    const incomplete = structuredClone(relue);
    Reflect.deleteProperty(incomplete.version.droits, "tuiles");
    expect(croiserDroitsRetenues([incomplete], [autorisee])[0]!.version.droits.tuiles).toBe("inconnu");
    expect(croiserDroitsRetenues([relue], [{ ...courante, droits: incomplete.version.droits }])[0]!.version.droits.tuiles).toBe("inconnu");
    expect(croiserDroitsRetenues([incomplete], [courante])[0]!.version.droits.tuiles).toBe("refuse");
    expect(croiserDroitsRetenues([relue], [autorisee])[0]!.version.droits.tuiles).toBe("autorise");
  });

  it("ne présente que les couches consultables ou obsolètes, jamais une source documentaire ni une version retirée", () => {
    const retenues = [couche("consultable"), couche("obsolete", "version_plus_recente", "v0"), couche("indisponible", "version_retiree", "v9"), source];
    expect(couchesRetenuesLisibles(retenues)).toEqual([{ coucheId: "c1", versionId: "v1" }, { coucheId: "c1", versionId: "v0" }]);
    expect([...sourcesRetenues(retenues)]).toEqual(["s1"]);
  });

  it("garde le motif de retrait reçu à part du libellé, et ne double jamais une référence", () => {
    const retiree = { ...couche("indisponible", "version_retiree"), motifRetrait: "Retrait témoin" };
    expect(ligneRetenue(retiree)).toMatchObject({ motif: MOTIFS_RETENUE.version_retiree, precision: "Retrait témoin", ficheAccessible: true });
    expect(ligneRetenue(couche("indisponible", "reference_introuvable")).ficheAccessible).toBe(false);
    expect(ajouterReference([source], { type: "source", sourceId: "s1" })).toHaveLength(1);
    expect(ajouterReference([source], couche("consultable").reference)).toHaveLength(2);
    expect(retirerReference([source, couche("consultable")], source.cle)).toEqual([couche("consultable").reference]);
  });
});
