import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, lireDroits, type Composition } from "@parcours/geodata-model";
import { ErreurGeoData, type CoucheRecue, type ZoneRecue } from "../client";
import { basculerVisibilite } from "../composition-ops";
import { ABSENTE, ECHEC, lireDiagramme, REFUS } from "./diagramme";

const zone = { id: "zone", revision: 2, nature: "zone", geometrie: {
  type: "Polygon", coordinates: [[[0,0],[1,0],[1,1],[0,0]]],
} } as ZoneRecue;
const carte: Composition = { ...COMPOSITION_INITIALE, couches: ["a","b"].map(coucheId => ({
  coucheId, versionId: "v-" + coucheId, visible: true, opacite: 1, filtre: null,
  style: { mode: "simple", couleur: "#123456" },
})) };
function couche(id: string) {
  return { id, version: { id: "v-" + id, etat:"publiee", source: {titre:"Source test"}, attribution:"Auteur", licence:"Licence",
    droits: lireDroits({ consultation:"autorise", tuiles:"autorise" }) } } as CoucheRecue;
}
function ports() {
  return { zones: vi.fn(async () => ({ zones:[zone] })), couche:vi.fn(async (id:string) => couche(id)),
    categories:vi.fn(async () => ({ categories:[] })), codesFiltres:vi.fn(async () => ({ codes:[] })) };
}

describe("Diagramme de la composition courante", () => {
  it("relit la zone et les seules références visibles, y compris après réactivation", async () => {
    const lire = ports();
    const masquee = basculerVisibilite(carte, "a");
    const lu = await lireDiagramme(zone, masquee, lire);
    expect(lu.couches?.size).toBe(1);
    expect(lire.couche.mock.calls).toEqual([["b"]]);
    expect(masquee.couches).toHaveLength(2);
    lire.couche.mockRejectedValueOnce(new ErreurGeoData(403,"",""));
    expect(await lireDiagramme(zone, carte, lire)).toEqual({ erreur: REFUS });
    expect(lire.zones).toHaveBeenCalledTimes(2);
  });
  it("refuse une zone périmée avant la lecture des couches", async () => {
    const lire = ports();
    expect(await lireDiagramme({...zone, revision:1}, carte, lire)).toEqual({ erreur: ABSENTE });
    expect(lire.couche).not.toHaveBeenCalled();
  });
  it.each(["consultation","tuiles"])("aucun rendu partiel si le droit %s manque", async usage => {
    const lire = ports();
    const c = couche("b");
    c.version.droits = lireDroits({ ...c.version.droits, [usage]:"inconnu" });
    lire.couche.mockResolvedValueOnce(couche("a")).mockResolvedValueOnce(c);
    expect(await lireDiagramme(zone, carte, lire)).toEqual({ erreur: REFUS });
  });
  it("refuse une substitution, même avec la même couche", async () => {
    const lire = ports();
    const c = couche("a");
    c.version.id = "nouvelle";
    lire.couche.mockResolvedValueOnce(c);
    expect(await lireDiagramme(zone, carte, lire)).toEqual({ erreur: ABSENTE });
  });
  it.each([[401, REFUS], [404, ABSENTE], [503, ECHEC]] as const)("qualifie le refus HTTP %i", async (statut, erreur) => {
    const lire = ports();
    lire.zones.mockRejectedValueOnce(new ErreurGeoData(statut,"",""));
    expect(await lireDiagramme(zone, carte, lire)).toEqual({ erreur });
  });
});

describe("T03 lecture sémantique",()=>{
  it("conserve les classes figées, exclut les objets filtrés de la légende et distingue zéro de l’absence",async()=>{
    const style={mode:"thematique" as const,indicateurId:"mesure",methode:"quantiles" as const,
      couleurs:["#111111","#aaaaaa"],seuils:[1]};
    const filtre={propriete:"nature",operateur:"egal" as const,valeur:"A"};
    const composition={...carte,couches:[{...carte.couches[0]!,style,filtre}]};
    const lecture=await lireDiagramme(zone,composition,{
      ...ports(),couche:async id=>({...couche(id),indicateurs:[{id:"mesure",unite:"m"}]} as CoucheRecue),
      codesFiltres:async()=>({codes:["zero","absent"]}),valeurs:async()=>({valeurs:[
        {code:"zero",valeur:0,motifAbsence:null},{code:"absent",valeur:null,motifAbsence:"indisponible"},
        {code:"autre",valeur:2,motifAbsence:null},
      ]}),
    });
    expect(lecture.couleursIndicateur?.get("a")?.get("zero")).toBe("#111111");
    expect(lecture.couleursIndicateur?.get("a")?.get("absent")).not.toBe("#111111");
    expect(lecture.colorations?.get("a")?.entrees.map(e=>e.effectif)).toEqual([1,0,1]);
  });
});
