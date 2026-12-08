import type { LectureComparaison } from "@parcours/domain-model";
import { espacePersonnel, requete, transaction, VERSION_CONSULTABLE } from "./geodata/acces.js";
import { qualifierRatio, sqlRatioSpatial, type AiresRatio } from "./geodata/ratio-spatial.js";
import type { SourceRapport } from "./studio05-rapport.js";

export interface MesureRapport {
  scenario: string; critere: number; valeur: number; surfaceM2: number; zone: string; revisionZone: number;
  couche: string; source: SourceRapport;
}
/** La lecture enregistrée par le navigateur désigne les entrées ; le serveur vérifie la valeur avant publication. */
export async function mesurerPourRapport(lecture: LectureComparaison | undefined, auteur: string): Promise<MesureRapport[]> {
  if (!lecture) return [];
  const espace = await espacePersonnel(auteur);
  return transaction(async client => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await client.query("SET LOCAL statement_timeout = '30s'");
    const mesures: MesureRapport[] = [];
    for (const m of lecture.mesures) {
      const [source] = await requete<SourceRapport>(`SELECT v.id,v.empreinte,s.titre,v.attribution,v.licence FROM geodata_versions v
        JOIN geodata_sources s ON s.id=v.source_id JOIN geodata_couches c ON c.version_id=v.id
        WHERE c.id=$1 AND c.type_geometrie='polygone' AND v.id=$2 AND v.empreinte=$3 AND v.qualification='qualifiee'
        AND v.source_id=$4 AND ${VERSION_CONSULTABLE("v","$5")} AND v.droits->>'calcul'='autorise'
        AND v.droits->>'export'='autorise' AND v.droits->>'telechargement'='autorise'`,
        [m.couche.id,m.couche.version,m.empreinte,m.sourceId,espace.id],client);
      if (!source) continue;
      const [aires] = await requete<AiresRatio>(sqlRatioSpatial,[m.zone.id,espace.id,m.zone.revision,m.couche.id],client);
      if (!aires) continue;
      const verifie=qualifierRatio(aires);
      if (verifie.etat!=="mesure" || Math.abs(verifie.pourcentage-m.valeur)>1e-8 || Math.abs(verifie.denominateurM2-m.surfaceM2)>1e-6) continue;
      mesures.push({scenario:"ABC"[m.scenario]!,critere:m.critere+1,valeur:verifie.pourcentage,surfaceM2:verifie.denominateurM2,
        zone:m.zone.id,revisionZone:m.zone.revision,couche:m.couche.id,source});
    }
    return mesures;
  });
}
