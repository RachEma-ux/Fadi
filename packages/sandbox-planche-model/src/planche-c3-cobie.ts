import type { Modele } from "./geometrie-libre.js";
import { guidIfc } from "./echanges-ifc.js";
import { rubriqueBim } from "./ifc-structure.js";
import { locauxTries, mesurerLocal } from "./locaux.js";
import { modeleCompte } from "./variantes-vue.js";

type Cellule = string | number | boolean | null | undefined;
function cellule(v:Cellule) {
  const s = v == null || !String(v).trim() ? "non évalué" : String(v);
  // Données saisies exclusivement dans des cellules texte, jamais comme formules.
  const texte=s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"")
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  return '<Cell><Data ss:Type="String">'+texte+'</Data></Cell>';
}
function feuille(nom:string,colonnes:string,lignes:Cellule[][]) {
  const contenu=[colonnes.split(" "),...lignes].map(l=>"<Row>"+l.map(cellule).join("")+"</Row>").join("\n");
  return '<Worksheet ss:Name="'+nom+'"><Table>'+contenu+'</Table></Worksheet>';
}

/** Extrait COBie SpreadsheetML en lecture sur les rubriques BIM de F16.
 * Une surface géométrique sans qualification ne vaut ni surface nette ni brute. */
export function exporterCobie(m:Modele) {
  m = modeleCompte(m);
  const espaces = locauxTries(m).map(l=>{
    const mesure=mesurerLocal(m,l);
    return [l.numero,null,null,l.usage,mesure.niveau?.nom,l.nom,null,"IfcSpace",guidIfc("local|"+l.id),
      l.numero,mesure.hauteurLibre,null,null];
  });
  const objets:Cellule[][]=[], attributs:Cellule[][]=[];
  for (const o of Object.values(m.racine.occurrences)) {
    const r=rubriqueBim(m,o.id);
    if (!r) continue;
    objets.push([o.nom,null,null,r.type ?? r.typeMur,null,null,null,r.classe,r.globalId,null,null,null,null,null,null]);
    for (const jeu of r.proprietes) for (const p of jeu.proprietes) {
      attributs.push([p.nom,null,null,jeu.nom,"Component",o.nom,p.valeur,null,null,r.classe,r.globalId,null,null]);
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
    feuille("Space","Name CreatedBy CreatedOn Category FloorName Description ExtSystem ExtObject ExtIdentifier RoomTag UsableHeight GrossArea NetArea",espaces)+
    feuille("Component","Name CreatedBy CreatedOn TypeName Space Description ExtSystem ExtObject ExtIdentifier SerialNumber InstallationDate WarrantyStartDate TagNumber BarCode AssetIdentifier",objets)+
    feuille("Attribute","Name CreatedBy CreatedOn Category SheetName RowName Value Unit ExtSystem ExtObject ExtIdentifier Description AllowedValues",attributs)+
    "</Workbook>";
}
