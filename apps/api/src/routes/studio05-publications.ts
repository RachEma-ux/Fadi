import { Router } from "express";
import { z } from "zod";
import { HandoffEtudeSchema, lireConfiguration } from "@parcours/domain-model";
import { espacePersonnel, requete, introuvable, VERSION_CONSULTABLE } from "../lib/geodata/acces.js";
import { empreinteRapport, htmlRapport, rapportEtude, type Rapport, type SourceRapport } from "../lib/studio05-rapport.js";

import { mesurerPourRapport } from "../lib/studio05-mesures-rapport.js";

export const publications05 = Router();
const options = z.strictObject({ contexte: z.boolean(), sources: z.boolean(), recit: z.boolean() });
const demande = z.strictObject({ etude: z.string().regex(/^[1-9]\d{0,17}$/), revision: z.int().positive(), options, revue: z.string().regex(/^[a-f0-9]{64}$/).optional() });
const transfert = z.strictObject({ destinataire: z.string().min(1).max(150), module: z.enum(["06","Parcours","00/01","04"]) });

async function sourcesAutorisees(user: string, ids: string[], partage: boolean) {
  if (!ids.length) return [];
  const espace = await espacePersonnel(user);
  return requete<SourceRapport>(`SELECT v.id,v.empreinte,s.titre,v.attribution,v.licence FROM geodata_versions v
    JOIN geodata_sources s ON s.id=v.source_id WHERE v.id=ANY($2::text[]) AND ${VERSION_CONSULTABLE("v","$1")}
    AND v.droits->>'export'='autorise' AND v.droits->>'telechargement'='autorise'
    AND (NOT $3::boolean OR v.droits->>'partage'='autorise') ORDER BY v.id`, [espace.id,ids,partage]);
}
async function droitsCourants(r: Rapport, user: string, partage: boolean) {
  const epinglees=[...r.sources,...(r.mesures??[]).map(m=>m.source)];
  const sources = await sourcesAutorisees(user,epinglees.map(s=>s.id),partage);
  if (r.mesures?.length) {
    const espace=await espacePersonnel(user);
    for (const m of r.mesures) {
      const [zone]=await requete('SELECT 1 FROM geodata_zones z JOIN geodata_versions v ON v.id=$3 WHERE z.id=$1 AND z.espace_id=$2 AND z.etat=\'active\' AND v.droits->>\'calcul\'=\'autorise\'',[m.zone,espace.id,m.source.id]);
      if (!zone) return false;
    }
  }
  return epinglees.every(s=>sources.some(a=>a.id===s.id && a.empreinte===s.empreinte && a.licence===s.licence && a.attribution===s.attribution));
}
publications05.post(["/rapports/apercu","/publications"],async(req,res)=>{
  const d=demande.safeParse(req.body);
  if (!d.success) { res.status(400).json({error:"invalid_input"}); return; }
  const { etude, revision, revue } = d.data;
  const auteur = req.user!.id;
  const [v]=await requete(`SELECT v.configuration FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id=e.id
    WHERE e.utilisateur_id=$1 AND e.id=$2 AND v.revision=$3 AND NOT e.archivee`,[auteur,etude,revision]);
  if (!v) return introuvable(res);
  const config=lireConfiguration(v.configuration);
  const sources=d.data.options.sources ? await sourcesAutorisees(auteur,config.references.map(r=>r.id),false) : [];
  const mesures=await mesurerPourRapport(config.comparaison?.lecture,auteur);
  const rapport=rapportEtude(etude,revision,auteur,config,d.data.options,sources,mesures);
  const empreinte=empreinteRapport(rapport);
  if (req.path==="/rapports/apercu") { res.json({rapport,empreinte}); return; }
  if (revue!==empreinte) { res.status(409).json({error:"review_required"}); return; }
  await requete(`INSERT INTO studio05_publications(etude_id,revision,auteur,empreinte,rapport)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[etude,revision,auteur,empreinte,rapport]);
  const [publication]=await requete("SELECT id,empreinte FROM studio05_publications WHERE etude_id=$1 AND revision=$2 AND empreinte=$3",[etude,revision,empreinte]);
  res.json(publication);
});
publications05.post("/publications/:id/transmissions",async(req,res)=>{
  const d=transfert.safeParse(req.body);
  if (!d.success || !z.uuid().safeParse(req.params.id).success) {res.status(400).json({error:"invalid_input"});return;}
  const auteur=req.user!.id;
  const [p]=await requete<{rapport:Rapport}>(`SELECT p.rapport FROM studio05_publications p JOIN users u ON u.id=$3
    WHERE p.id=$1 AND p.auteur=$2`,[req.params.id,auteur,d.data.destinataire]);
  if (!p || !await droitsCourants(p.rapport,auteur,true) || !await droitsCourants(p.rapport,d.data.destinataire,true)) return introuvable(res);
  const args=[req.params.id,d.data.destinataire,d.data.module];
  await requete("INSERT INTO studio05_envois(publication,destinataire,module) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",args);
  const [envoi]=await requete("SELECT id,recu_le FROM studio05_envois WHERE publication=$1 AND destinataire=$2 AND module=$3",args);
  res.json(envoi);
});
publications05.get("/transmissions",async(req,res)=>{
  const envois=await requete("SELECT id,publication,module,recu_le FROM studio05_envois WHERE destinataire=$1 ORDER BY transmis_le DESC",[req.user!.id]);
  res.json({envois});
});
publications05.post("/transmissions/:id/reception",async(req,res)=>{
  if (!z.uuid().safeParse(req.params.id).success) return introuvable(res);
  const user=req.user!.id;
  const [p]=await requete<{rapport:Rapport;auteur:string}>(`SELECT p.rapport,p.auteur FROM studio05_envois e JOIN studio05_publications p ON p.id=e.publication WHERE e.id=$1 AND e.destinataire=$2`,[req.params.id,user]);
  if (!p || !await droitsCourants(p.rapport,user,true) || !await droitsCourants(p.rapport,p.auteur,true)) return introuvable(res);
  const [recu]=await requete("UPDATE studio05_envois SET recu_le=coalesce(recu_le,now()) WHERE id=$1 AND destinataire=$2 RETURNING id,publication,module,recu_le",[req.params.id,user]);
  res.json(recu);
});
publications05.get("/transmissions/:id/manifeste",async(req,res)=>{
  if (!z.uuid().safeParse(req.params.id).success) return introuvable(res);
  const user=req.user!.id;
  const [e]=await requete<{id:string;publication:string;destinataire:string;module:string;recu_le:Date|null;rapport:Rapport;auteur:string}>(`SELECT e.id,e.publication,e.destinataire,e.module,e.recu_le,p.rapport,p.auteur
    FROM studio05_envois e JOIN studio05_publications p ON p.id=e.publication WHERE e.id=$1 AND (p.auteur=$2 OR e.destinataire=$2)`,[req.params.id,user]);
  if (!e || !await droitsCourants(e.rapport,e.auteur,true) || !await droitsCourants(e.rapport,e.destinataire,true)) return introuvable(res);
  const publication={id:e.publication,revision:String(e.rapport.revision)};
  const sources=[...e.rapport.sources,...(e.rapport.mesures??[]).map(m=>m.source)];
  const permissions=sources.map(s=>({id:s.id,revision:s.empreinte}));
  const manifeste=HandoffEtudeSchema.parse({format:"studio.parcours-handoff/1",publication,
    transfert:{format:"fadi.private-transfer/1",requeteId:e.id,ressource:publication,espaceSource:e.auteur,destinataireId:e.destinataire,usage:"partage"},
    preuves:[{id:e.rapport.etude,revision:publication.revision}],permissions,
    artefacts:[{fichier:{id:"studio05-rapport.html",revision:publication.revision},sha256:empreinteRapport(e.rapport)}],
    recu:e.recu_le?{id:e.id,revision:e.recu_le.toISOString()}:null});
  res.json({module:e.module,manifeste});
});
publications05.get(["/publications/:id/rapport.html","/publications/:id/imprimer","/publications/:id/manifeste"],async(req,res)=>{
  if (!z.uuid().safeParse(req.params.id).success) return introuvable(res);
  const user=req.user!.id;
  const [p]=await requete<{rapport:Rapport;auteur:string}>(`SELECT p.rapport,p.auteur FROM studio05_publications p WHERE p.id=$1
    AND (p.auteur=$2 OR EXISTS(SELECT 1 FROM studio05_envois e WHERE e.publication=p.id AND e.destinataire=$2 AND e.recu_le IS NOT NULL))`,[req.params.id,user]);
  if (!p || !await droitsCourants(p.rapport,p.auteur,p.auteur!==user) || (p.auteur!==user && !await droitsCourants(p.rapport,user,true))) return introuvable(res);
  if (req.path.endsWith("/manifeste")) {
    res.json({format:"studio05.manifeste-publication/1",publication:req.params.id,etude:p.rapport.etude,revision:p.rapport.revision,
      artefacts:[{fichier:"studio05-rapport.html",sha256:empreinteRapport(p.rapport)}],
      sources:[...p.rapport.sources,...(p.rapport.mesures??[]).map(m=>m.source)].map(s=>({id:s.id,empreinte:s.empreinte,licence:s.licence,attribution:s.attribution})),limites:p.rapport.limites});
    return;
  }
  const disposition=req.path.endsWith("/imprimer")?"inline":"attachment";
  res.set("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'")
    .set("Content-Disposition",disposition+'; filename="studio05-rapport.html"').type("html").send(htmlRapport(p.rapport));
});
