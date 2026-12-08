import { createHash } from "node:crypto";
import type { Configuration } from "@parcours/domain-model";

import type { MesureRapport } from "./studio05-mesures-rapport.js";

export interface OptionsRapport { contexte: boolean; sources: boolean; recit: boolean }
export interface SourceRapport { id: string; empreinte: string; titre: string; attribution: string; licence: string }
export interface Rapport {
  format: "studio05.rapport/1"; etude: string; revision: number; auteur: string; options: OptionsRapport;
  mesures?: MesureRapport[]; titre: string; contexte: string[]; sources: SourceRapport[]; recit: string[]; limites: string[];
}
type DonneesRapport = { cadre: Pick<Configuration["cadre"], "nom"|"question"|"territoire"|"phase">; references: Configuration["references"]; recit: {titre:string;mode:string;vue:string;legende?:string | undefined}[] };
export function rapportEtude(etude: string, revision: number, auteur: string, config: DonneesRapport, options: OptionsRapport, admises: SourceRapport[], mesures: MesureRapport[] = []): Rapport {
  const sources = options.sources ? admises.filter(s => config.references.some(r => r.id === s.id && r.empreinte === s.empreinte)) : [];
  const limites = ["Les textes du cadre et du récit sont des déclarations de l’auteur."];
  limites.push(mesures.length ? "Seules les mesures reconfirmées sur la révision du périmètre et de la couche sont incluses." : "Aucun résultat analytique versionné n’est joint à ce rapport.");
  if (options.sources && sources.length < config.references.length) limites.push("Des références sans version exportable ont été écartées.");
  return { format: "studio05.rapport/1", etude, revision, auteur, options, titre: config.cadre.nom,
    contexte: options.contexte ? [config.cadre.question, config.cadre.territoire, config.cadre.phase] : [],
    mesures, sources, recit: options.recit ? config.recit.map(c => [c.titre, c.mode, c.vue, c.legende].filter(Boolean).join(" · ")) : [], limites };
}
const echapper = (s: string) => s.replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]!);
export function htmlRapport(r: Rapport): string {
  const section = (titre: string, lignes: string[]) => lignes.length ? '<section><h2>'+titre+'</h2>'+lignes.map(s=>'<p>'+echapper(s)+'</p>').join("")+'</section>' : "";
  const mesures = (r.mesures ?? []).map(m => {
    const valeur=m.valeur.toFixed(2)+" %";
    return '<section><h2>Scénario '+echapper(m.scenario)+' · critère '+m.critere+'</h2><p>Couverture mesurée : '+valeur+'</p>'
      +'<table><tr><th>Couverture</th><td>'+valeur+'</td></tr><tr><th>Surface mesurée</th><td>'+m.surfaceM2.toFixed(2)+' m²</td></tr></table>'
      +'<figure><meter min="0" max="100" value="'+m.valeur+'">'+valeur+'</meter><figcaption>'+valeur+'</figcaption></figure>'
      +'<p>'+[m.zone,"r"+m.revisionZone,m.couche,m.source.id,m.source.empreinte,m.source.licence,m.source.attribution,"emprise-couche-sur-perimetre/1","EPSG:6933"].map(echapper).join(" · ")+'</p></section>';
  }).join("");
  return '<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+echapper(r.titre)+'</title><style>body{font:16px Arial,sans-serif;max-width:900px;margin:2em auto;padding:1em;color:#1a1a1a}section{break-inside:avoid}</style><main><h1>'+echapper(r.titre)+'</h1><p>Étude '+echapper(r.etude)+' · révision '+r.revision+' · auteur '+echapper(r.auteur)+'</p>'
    +section("Contexte",r.contexte)+section("Sources",r.sources.map(s=>[s.titre,s.id,s.empreinte,s.licence,s.attribution].join(" · ")))+mesures+section("Récit",r.recit)+section("Limites",r.limites)+'</main></html>';
}
export const empreinteRapport = (r: Rapport) => createHash("sha256").update(htmlRapport(r)).digest("hex");
