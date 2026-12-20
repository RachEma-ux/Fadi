import { describe, expect, it } from "vitest";
import { svgPlanZone } from "./export-zone-svg.js";
import { diagrammeZone } from "./diagramme-zone.js";
const principale=[[-7.5,32],[-7.49,32],[-7.49,32.01],[-7.5,32.01],[-7.5,32]];
const trou=[[-7.498,32.002],[-7.498,32.004],[-7.496,32.004],[-7.496,32.002],[-7.498,32.002]];
const zone={id:"z-1",revision:3,geometrie:{type:"Polygon",coordinates:[principale,trou]}};
const source={zoneId:"z-1",revision:3,coucheId:"contour",versionId:"v-1",attribution:"Auteur géo & équipe <cartes>",
  licence:"Licence de recette",decisionExportId:"test",exportAutorise:true};
describe("Diagramme · SVG autonome du plan de situation",()=>{
  it("conserve le calque, la version, le contour et son trou, l'échelle et le nord dans la légende",()=>{
    const v=svgPlanZone(zone,"Plan normal","rectangle",source)!;
    expect(v).toContain('data-couche="contour" data-version="v-1"');
    expect(v).toContain('fill-rule="evenodd"');
    expect(v).toContain(`d="${diagrammeZone(zone)!.chemins[0]}"`);
    expect(v).toContain('id="legende"');
    expect(v).toContain('>N</text>');
    expect(v).toContain("Auteur géo &amp; équipe &lt;cartes&gt;");
  });
  it("n'exécute aucun balisage fourni et ne dépend d'aucune ressource externe",()=>{
    const v=svgPlanZone(zone,'A & B <em>texte</em>',"cercle",source)!;
    expect(v).toContain("A &amp; B &lt;em&gt;texte&lt;/em&gt;");
    expect(v).not.toMatch(/<script|<image|href=|<foreignObject|<em>/i);
    expect(v).toContain("<circle");
    expect(svgPlanZone(zone,"P\u0000","cercle",source)).toBeNull();
  });
  it("les trois cadres changent le masque sans remplacer le contour",()=>{
    const signatures=["rectangle","cercle","polygone"].map(c=>svgPlanZone(zone,"Plan",c,source)!);
    expect(new Set(signatures).size).toBe(3);
    const chemin=`d="${diagrammeZone(zone)!.chemins[0]}"`;
    expect(signatures.every(s=>s.includes(chemin))).toBe(true);
  });
  it("refuse une décision négative, le mauvais numéro, une attribution absente ou un cadre inconnu",()=>{
    for(const p of [{...source,exportAutorise:false},{...source,revision:4},{...source,zoneId:"autre"},
      {...source,decisionExportId:""},{...source,attribution:""},{...source,licence:""}])
      expect(svgPlanZone(zone,"Plan","cercle",p)).toBeNull();
    expect(svgPlanZone(zone,"Plan","carre",source)).toBeNull();
    expect(svgPlanZone({...zone,geometrie:{type:"Point",coordinates:[0,0]}},"Plan","cercle",source)).toBeNull();
  });
});
