/** Sérialisation locale du seul plan de situation natif ; l'hôte doit résoudre les droits avant cet appel. */
import { cadreDiagramme, lireModeCadreDiagramme } from "./cadre-diagramme.js";
import { diagrammeZone } from "./diagramme-zone.js";
import { libelleDistance } from "./mesures.js";

type Zone = Parameters<typeof diagrammeZone>[0];
type ProvenancePlan = {
  readonly zoneId:string; readonly revision:number; readonly coucheId:string; readonly versionId:string;
  readonly attribution:string; readonly licence:string; readonly decisionExportId:string; readonly exportAutorise:boolean;
};
const texte=(s:unknown,n:number):s is string=>typeof s==="string"&&s.trim().length>0&&s.length<=n&&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(s);
const id=(s:unknown):s is string=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(s);
const xml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
export function svgPlanZone(zone:Zone,nom:string,cadre:unknown,p:ProvenancePlan):string|null {
  // Les références et verdict proviennent de l'hôte. Ce filtre de cohérence ne valide ni un jeton ni une licence.
  if(p.exportAutorise!==true||p.zoneId!==zone.id||p.revision!==zone.revision||
    ![p.zoneId,p.coucheId,p.versionId,p.decisionExportId].every(id)||!Number.isSafeInteger(p.revision)||p.revision<=0||
    !texte(nom,120)||!texte(p.attribution,500)||!texte(p.licence,200))return null;
  const plan=diagrammeZone(zone); // Les chemins proviennent exclusivement du projecteur natif, jamais du demandeur.
  if(!plan||!Number.isFinite(plan.barreMetres)||plan.barreMetres<=0||!plan.chemins.length)return null;
  let octets=0;
  for (const d of plan.chemins) {
    octets+=d.length;
    if(octets>4_000_000)return null;
  }
  const mode=lireModeCadreDiagramme(cadre);
  if(!mode)return null;
  const f=cadreDiagramme(mode);
  const masque=f.type==="rectangle"?`<rect x="${f.x}" y="${f.y}" width="${f.largeur}" height="${f.hauteur}"/>`:
    f.type==="cercle"?`<circle cx="${f.x}" cy="${f.y}" r="${f.rayon}"/>`:
      `<polygon points="${f.sommets.map(([x,y])=>`${x},${y}`).join(" ")}"/>`;
  const lignes: string[] = [];
  const mots=Array.from(p.attribution);
  for(let i=0;i<mots.length;i+=36) lignes.push(mots.slice(i,i+36).join(""));
  const h=250+12*lignes.length;
  const sources=lignes.map((s,i)=>`<text x="10" y="${250+i*12}" font-size="9"${Array.from(s).length>=24 ? ' textLength="200" lengthAdjust="spacingAndGlyphs"' : ""}>${xml(s)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 ${h}" role="img" aria-labelledby="titre description">
<title id="titre">${xml(nom)}</title><desc id="description">Plan de situation orienté au nord. Échelle locale approximative. ${xml(p.attribution)}</desc>
<metadata>${xml(JSON.stringify({format:"fadi-plan-zone-svg/1",zoneId:p.zoneId,revision:p.revision,coucheId:p.coucheId,versionId:p.versionId,licence:p.licence,attribution:p.attribution,projection:"mercator",crs:"OGC:CRS84",cadre:mode}))}</metadata>
<defs><clipPath id="cadre">${masque}</clipPath></defs>
<g id="zone" data-couche="${p.coucheId}" data-version="${p.versionId}" fill="#c6e9ec" fill-rule="evenodd" stroke="#1c6673" clip-path="url(#cadre)">${plan.chemins.map(d=>`<path d="${d}"/>`).join("")}</g>
<g id="legende" fill="#22383e"><path d="M10 225v5h50v-5" stroke="#22383e" fill="none"/><text x="68" y="232" font-size="12">≈ ${xml(libelleDistance(plan.barreMetres))}</text><path d="M198 232v-14l-3 5m3-5 3 5" stroke="#22383e" fill="none"/><text x="207" y="232" font-size="10">N</text>${sources}</g></svg>`;
}
