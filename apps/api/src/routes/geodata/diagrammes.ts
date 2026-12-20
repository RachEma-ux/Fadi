import { createHash } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  CADRES_DIAGRAMME, FORMAT_DIAGRAMME, lireDefinitionDiagramme, rouvrirDiagramme,
  lireDroits, validerComposition, verifierUsage, type Composition, type SourceDiagramme,
} from "@parcours/geodata-model";
import { erreur, espacePersonnel, transaction, VERSION_CONSULTABLE, type Executeur } from "../../lib/geodata/acces.js";
import { newId } from "../../lib/ids.js";

export const diagrammesRouter = Router();
const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const revision = z.int().positive();
const traces = z.array(z.strictObject({
  type: z.enum(["sommets", "contour"]), visible: z.boolean(), opacite: z.number().min(0).max(1),
})).length(2).refine(t => t[0]?.type !== t[1]?.type);
const entree = z.strictObject({
  nom: z.string().trim().min(1).max(120), zoneId: identifiant, revisionZone: revision,
  carte: z.unknown(), mode: z.enum(CADRES_DIAGRAMME), traces,
  precedent: z.strictObject({ id: identifiant, revision }).optional(),
});
type Saisie = z.infer<typeof entree>;
type Portee = { espaceId: string; auteur: string };
class Refus extends Error {
  constructor(readonly courante?: number) { super(); }
}
function exiger(v: unknown): asserts v { if (!v) throw new Refus(); }

// Toute source y compris masquée est vérifiée dans la transaction. Pas de droits dans la requête.
async function preuves(db: Executeur, espace: string, carte: Composition) {
  const { rows } = await db.query(`SELECT c.id,c.version_id,c.proprietes_exposees,c.type_geometrie,
    v.droits,v.crs_source,v.empreinte,v.attribution,v.licence,
    ARRAY(SELECT i.id FROM geodata_indicateurs i WHERE i.couche_id=c.id) AS indicateurs
    FROM geodata_couches c JOIN geodata_versions v ON c.version_id=v.id
    JOIN geodata_sources s ON s.id=v.source_id
    WHERE c.id=ANY($2::text[]) AND ${VERSION_CONSULTABLE("v", "$1")}
      AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources p WHERE s.espace_id IS NULL AND p.fiche_geodata=s.cle)
    ORDER BY c.id FOR SHARE OF c,v,s`, [espace, carte.couches.map(c => c.coucheId)]);
  return carte.couches.map(k => {
    const r = rows.find(x => x.id === k.coucheId && x.version_id === k.versionId);
    exiger(r && r.attribution?.trim() && r.licence?.trim());
    const droits = lireDroits(r.droits);
    for (const usage of ["consultation", "stockage", "tuiles"] as const) exiger(verifierUsage(droits, usage).ok);
    exiger((k.style.mode === "raster") === (r.type_geometrie === "raster"));
    if (k.filtre) exiger(r.proprietes_exposees?.includes(k.filtre.propriete));
    if (k.style.mode === "thematique") exiger(r.indicateurs.includes(k.style.indicateurId));
    const crs = ["CRS84","WGS 84 (CRS84)","WGS 84 (CRS84, RFC 7946)"].includes(r.crs_source)
      ? "OGC:CRS84" : r.crs_source;
    const source: SourceDiagramme = {
      coucheId: k.coucheId, versionId: k.versionId, empreinte: r.empreinte, analytique: false,
      spatial: { crsSource: crs, unite: crs === "EPSG:3857" ? "m" : "deg",
        vertical: { etat: "sans objet" }, repereLocal: { etat: "sans objet" } },
    };
    return { coucheId: k.coucheId, versionId: k.versionId, source, droits,
      licence: r.licence as string, attribution: r.attribution as string };
  });
}

const colonnes = 'id,revision,nom,etat,zone_id AS "zoneId",cree_le AS "creeLe"';
async function charger(db: Executeur, p: Portee, id: string, numero?: number) {
  const { rows: [r] } = await db.query(`SELECT ${colonnes},definition,traces FROM geodata_diagrammes
    WHERE espace_id=$1 AND auteur_id=$2 AND id=$3 AND ($4::int IS NULL OR revision=$4)
    ORDER BY revision DESC LIMIT 1`, [p.espaceId,p.auteur,id,numero ?? null]);
  exiger(r && traces.safeParse(r.traces).success);
  const def = lireDefinitionDiagramme(r.definition);
  exiger(def && def.id === id && def.revision === r.revision && def.demande.zone.zoneId === r.zoneId);
  const zone = await zoneCourante(db,p,r.zoneId);
  const couches = await preuves(db,p.espaceId,def.presentation.carte);
  const portee = { espaceId:p.espaceId, cloisonId:p.auteur };
  const lu = rouvrirDiagramme(def, {
    portee, usage:"consultation", verdict:{ portee, usage:"consultation", diagrammeId:id,
      revision:r.revision, reference:"lecture-gde" },
    demande:{ ...def.demande, zone }, gabarit:def.gabarit, composition:def.presentation.carte,
    couches, resultats:[], empreinteEntrees: s => createHash("sha256").update(s).digest("hex"),
  });
  exiger(lu.etat === "disponible");
  return { id, revision:def.revision, etat:r.etat, nom:r.nom, zoneId:r.zoneId, revisionZone:zone.revision,
    carte:def.presentation.carte, traces:r.traces, mode:def.presentation.masque, creeLe:r.creeLe };
}

async function zoneCourante(db: Executeur, p: Portee, zoneId: string) {
  const { rows:[z] } = await db.query(`SELECT revision FROM geodata_zones WHERE id=$1 AND espace_id=$2
    AND nature='zone' AND etat='active' AND crs='EPSG:4326' FOR SHARE`, [zoneId,p.espaceId]);
  exiger(z);
  return { zoneId, revision:z.revision as number, crsSource:"OGC:CRS84" as const };
}

// Une composition autonome est identifiée par le couple diagramme/révision.
// Aucune écriture dans la carte d'origine ni dans l'étude.
async function ajouter(db: Executeur,p: Portee,s: Saisie,publier=false) {
  const zone = await zoneCourante(db,p,s.zoneId);
  exiger(zone.revision === s.revisionZone);
  const validation = validerComposition(s.carte);
  exiger(validation.ok);
  const carte = validation.composition;
  const couches = await preuves(db,p.espaceId,carte);
  const id = s.precedent?.id ?? newId("gdd");
  const numero = (s.precedent?.revision ?? 0) + 1;
  const definition = lireDefinitionDiagramme({
    format: FORMAT_DIAGRAMME, id, revision:numero, gabarit:{ id:"libre", version:"1" },
    demande:{ format:"geospatial-diagram-reference/1", zone, composition:{ carteId:id,revision:numero },
      methode:{id:"plan-2d",version:"1"} },
    sources:couches.map(c=>c.source), decoupage:{mode:"aucun"}, disponibilite:{etat:"disponible"},
    resultats:[], presentation:{carte,legende:[],masque:s.mode,projection:"mercator",espacementM:0,annotations:[]},
  });
  exiger(definition);
  const ins = await db.query(`INSERT INTO geodata_diagrammes
    (espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb) ON CONFLICT DO NOTHING`,
    [p.espaceId,p.auteur,id,numero,s.zoneId,s.nom,publier?"publie":"brouillon",JSON.stringify(definition),JSON.stringify(s.traces)]);
  if (!ins.rowCount) throw new Refus((await charger(db,p,id)).revision);
  return charger(db,p,id,numero);
}

async function traiter(req: Request,res: Response,action:(db: Executeur,p: Portee)=>Promise<unknown>) {
  const auteur=req.user!.id;
  const espace=await espacePersonnel(auteur);
  try {
    const resultat=await transaction(db=>action(db,{espaceId:espace.id,auteur}));
    res.json(resultat);
  } catch(e) {
    if (e instanceof z.ZodError) return erreur(res,400,"invalid_input","Diagramme invalide.");
    if (!(e instanceof Refus)) throw e;
    if (e.courante) return erreur(res,409,"conflit","Une autre révision a été enregistrée.",{revisionCourante:e.courante});
    erreur(res,404,"indisponible","Diagramme indisponible.");
  }
}

diagrammesRouter.get("/diagrammes",(req,res)=>traiter(req,res,async(db,p)=>{
  const zoneId=identifiant.parse(req.query.zoneId);
  await zoneCourante(db,p,zoneId);
  const {rows}=await db.query(`SELECT ${colonnes},definition#>>'{demande,zone,revision}' AS "revisionZone"
    FROM geodata_diagrammes WHERE espace_id=$1 AND auteur_id=$2 AND zone_id=$3 ORDER BY cree_le DESC,revision DESC`,
    [p.espaceId,p.auteur,zoneId]);
  return { revisions:rows };
}));
diagrammesRouter.get("/diagrammes/:id/:numero",(req,res)=>traiter(req,res,(db,p)=>
  charger(db,p,identifiant.parse(req.params.id),revision.parse(Number(req.params.numero)))));
diagrammesRouter.post("/diagrammes",(req,res)=>traiter(req,res,async(db,p)=>{
  const saisie=entree.parse(req.body);
  if (saisie.precedent) {
    const actuel=await charger(db,p,saisie.precedent.id);
    exiger(actuel.zoneId===saisie.zoneId);
    if (actuel.revision!==saisie.precedent.revision) throw new Refus(actuel.revision);
    exiger(actuel.etat==="brouillon");
  }
  return ajouter(db,p,saisie);
}));
diagrammesRouter.post("/diagrammes/:id/publier",(req,res)=>traiter(req,res,async(db,p)=>{
  const {attendue}=z.strictObject({attendue:revision}).parse(req.body);
  const actuel=await charger(db,p,identifiant.parse(req.params.id));
  if(actuel.revision!==attendue) throw new Refus(actuel.revision);
  exiger(actuel.etat==="brouillon");
  return ajouter(db,p,{...actuel,mode:actuel.mode ?? "rectangle",precedent:{id:actuel.id,revision:attendue}},true);
}));
