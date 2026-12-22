/**
 * Site de l'étude (lot V02) : copie figée de la référence de site GeoData d'une étude d'analyse rattachée au projet
 * (`GET/PUT/DELETE …/studies/:s/site`). Toutes les valeurs affichées sont lues dans la référence reprise ; le serveur
 * reste seul juge du droit, de la révision attendue et du contrôle des sources au registre.
 */
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lireReferenceSiteCompatible } from "@parcours/geodata-model";
import { api, ApiError, type StudioEtudeSite } from "../../../lib/api";
import { POSITION_MASQUEE } from "../../../lib/access";
import { Icon } from "../../../components/Icon";

const RUBRIQUES: Record<string, string> = {
  unites: "Unités", indicateurs: "Indicateurs", services: "Services", prix: "Prix", grilles: "Grilles", terrain: "Terrain (MNT)",
};
const ROLES: Record<string, string> = {
  "parcelle-juridique": "Parcelle juridique", "zone-etude": "Zone d’étude", contexte: "Contexte", comparaison: "Comparaison",
};

export interface ResumeSite {
  repere: string;
  crs: string;
  versions: number;
  rubriques: string[];
  perimetres: string[];
}

// Écrit en français : le traducteur convertit les nombres d'interface.
const degres = (v: number) => v.toLocaleString("fr-FR", { minimumFractionDigits: 6, maximumFractionDigits: 6 });

/** Résumé lu dans la référence reprise ; null si elle est illisible (forme ou empreinte). */
export function resumerReference(brut: unknown): ResumeSite | null {
  try {
    const ref = lireReferenceSiteCompatible(brut);
    const lecture = ref.format === "geodata.reference-site/1" ? ref : ref.lecture;
    const e = lecture.entree;
    const repere = e.point ? `Latitude ${degres(e.point.lat)}°, longitude ${degres(e.point.lon)}°`
      : e.unite ? `Territoire ${e.unite.code}` : e.zoneId ? "Zone enregistrée dans GeoData" : "Repère non précisé";
    const rubriques = [...new Set(lecture.lectures.map((l) => RUBRIQUES[l.rubrique] ?? l.rubrique))];
    const perimetres = ref.format === "geodata.reference-site/2" ? [...new Set(ref.perimetres.map((p) => ROLES[p.role] ?? p.role))] : [];
    return { repere, crs: e.crs, versions: lecture.lectures.length, rubriques, perimetres };
  } catch {
    return null;
  }
}

/** « 21.12.2026 13:40 », heure suisse. */
export function dateReprise(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p["day"]}.${p["month"]}.${p["year"]} ${p["hour"]}:${p["minute"]}`;
}

const nomEtude = (c: { id: string; nom: string | null }) => c.nom?.trim() || `Étude d’analyse sans nom (n° ${c.id})`;

function messageErreur(err: unknown): { texte: string; conflit: boolean } {
  if (err instanceof ApiError) {
    if (err.code === "source_reference_unavailable") return { texte: "Une source de la référence n’est plus disponible pour cet usage. Rien n’a été modifié.", conflit: false };
    if (err.code === "site_revision_conflict" || err.code === "analysis_study_conflict") return { texte: "Le site de l’étude a changé entre-temps : relisez-le avant de réessayer.", conflit: true };
    if (err.serverMessage) return { texte: err.serverMessage, conflit: false };
  }
  return { texte: "Opération non confirmée. Réessayez.", conflit: false };
}

export function SiteEtude({ projectId, studyId }: { projectId: string; studyId: string }) {
  const client = useQueryClient();
  const cle = ["studio-study-site", projectId, studyId];
  const query = useQuery({ queryKey: cle, queryFn: () => api.studioEtudeSite(projectId, studyId), retry: false });
  const [choix, setChoix] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<{ texte: string; conflit: boolean } | null>(null);
  if (query.isPending) return <p role="status">Chargement du site de l’étude.</p>;
  if (query.isError || !query.data) return <p role="alert">Site de l’étude indisponible. <button type="button" onClick={() => void query.refetch()}>Réessayer</button></p>;
  const vue = query.data;
  const { site, canWrite, choices } = vue;
  const choisi = choices.find((c) => c.id === choix) ?? choices[0];

  async function agir(action: () => Promise<StudioEtudeSite>) {
    if (envoi) return;
    setEnvoi(true); setErreur(null);
    try { client.setQueryData(cle, await action()); }
    catch (err) { setErreur(messageErreur(err)); }
    finally { setEnvoi(false); }
  }
  const reprendre = () => choisi && void agir(() => api.reprendreStudioEtudeSite(projectId, studyId, { etudeAnalyseId: choisi.id, revisionAnalyse: choisi.revision, expectedRevision: vue.revision }));
  // La copie est figée et n'a pas d'historique : la remplacer ou la retirer la perd, d'où la confirmation.
  const remplacer = () => {
    if (window.confirm("Remplacer la référence de site ? La copie actuelle sera perdue, même si l’analyse d’origine a changé depuis.")) reprendre();
  };
  const retirer = () => {
    if (window.confirm("Retirer le site de l’étude ? La copie actuelle sera perdue.")) void agir(() => api.retirerStudioEtudeSite(projectId, studyId, vue.revision));
  };
  const relire = () => { setErreur(null); void query.refetch(); };

  const selection = (
    <select value={choisi?.id ?? ""} onChange={(e) => setChoix(e.target.value)} disabled={envoi} data-studio-site-choix>
      {choices.map((c) => <option key={c.id} value={c.id} translate={c.nom?.trim() ? "no" : undefined}>{nomEtude(c)}</option>)}
    </select>
  );

  return (
    <details className="studio-site" data-studio-site-etude>
      <summary data-studio-site-plier>
        <Icon name="chevron-right" size={18} />
        <h3>Site de l’étude</h3>
        <span className="studio-site-aide" data-studio-site-resume>{site ? "Site repris de GeoData" : "Aucun site repris"}</span>
      </summary>
      <p className="studio-site-aide">Copie figée de la référence de site d’une étude d’analyse de ce projet. Elle ne suit pas les changements de l’analyse.</p>
      {site ? <FicheSite site={site} choices={choices} /> : (
        <div className="studio-site-vide" data-studio-site-vide>
          {canWrite && choices.length === 0 ? <>
            <strong>Aucune étude d’analyse rattachée</strong>
            <p>Rattachez une étude à ce projet depuis Studio, Analyse de sites, puis revenez ici.</p>
          </> : <>
            <strong>Aucun site repris</strong>
            {canWrite && <p>Reprenez la référence d’une étude d’analyse rattachée à ce projet.</p>}
          </>}
          {canWrite && choices.length > 0 && (
            <div className="studio-site-actions">
              <label className="studio-site-choix"><span className="studio-site-libelle">Reprendre depuis</span>{selection}</label>
              <button type="button" className="primary" disabled={envoi} onClick={reprendre} data-studio-site-reprendre>Reprendre ce site</button>
            </div>
          )}
        </div>
      )}
      {site && canWrite && (
        <div className="studio-site-actions">
          {choices.length > 0 && <>
            <label className="studio-site-choix"><span className="studio-site-libelle">Remplacer depuis</span>{selection}</label>
            <button type="button" className="primary" disabled={envoi} onClick={remplacer} data-studio-site-remplacer>Remplacer la référence</button>
          </>}
          <button type="button" className="studio-site-retirer" disabled={envoi} onClick={retirer} data-studio-site-retirer>Retirer le site</button>
        </div>
      )}
      {canWrite && choices.length > 0 && <p className="studio-site-aide" data-studio-site-partage>Les membres du projet qui ont le droit d’export verront la position de ce site.</p>}
      {!canWrite && <p data-studio-site-lecture-seule>Lecture seule : la reprise est réservée aux membres autorisés à modifier ce projet (ou étude archivée).</p>}
      {erreur && (
        <p role="alert" className={erreur.conflit ? "studio-site-conflit" : "studio-site-erreur"} data-studio-site-erreur>
          <span>{erreur.texte}</span>{erreur.conflit && <> <button type="button" onClick={relire} data-studio-site-relire>Relire</button></>}
        </p>
      )}
      {canWrite && <p className="studio-site-aide">Les sources sont recontrôlées au registre GeoData à chaque reprise.</p>}
    </details>
  );
}

function Ligne({ libelle, detail, attribut, children }: { libelle: string; detail?: string | undefined; attribut: string; children: ReactNode }) {
  return (
    <div className="studio-site-ligne" data-studio-site-ligne={attribut}>
      <dt>{libelle}</dt>
      <dd>{children}{detail && <small>{detail}</small>}</dd>
    </div>
  );
}

function FicheSite({ site, choices }: { site: NonNullable<StudioEtudeSite["site"]>; choices: StudioEtudeSite["choices"] }) {
  const resume = resumerReference(site.referenceGeoData);
  const nom = choices.find((c) => c.id === site.origine.etudeId)?.nom?.trim();
  return <>
    <dl className="studio-site-fiche" data-studio-site-fiche>
      <Ligne libelle="Repris de" attribut="origine">{nom ? <span translate="no">{nom}</span> : <span>Étude d’analyse de ce projet</span>}</Ligne>
      {site.referenceGeoData === null ? <Ligne libelle="Lieu du site" attribut="masque"><span>{POSITION_MASQUEE}</span></Ligne> : resume ? <>
        <Ligne libelle="Lieu du site" attribut="repere"><span>{resume.repere}</span></Ligne>
        <Ligne libelle="Sources lues" attribut="sources" detail={resume.rubriques.join(", ") || undefined}>
          <span>{resume.versions === 0 ? "Aucune version lue" : resume.versions === 1 ? "1 version du registre" : `${resume.versions.toLocaleString("fr-FR")} versions du registre`}</span>
        </Ligne>
        <Ligne libelle="Périmètres" attribut="perimetres"><span>{resume.perimetres.length ? resume.perimetres.join(", ") : "Aucun périmètre"}</span></Ligne>
      </> : <Ligne libelle="Référence" attribut="illisible"><span>Référence illisible</span></Ligne>}
      <Ligne libelle="Repris le" attribut="reprise">
        <span>{dateReprise(site.reprisLe)}</span>{site.reprisParNom && <span> par <span translate="no">{site.reprisParNom}</span></span>}
      </Ligne>
    </dl>
    <details className="studio-site-references">
      <summary><Icon name="chevron-right" size={16} /><span>Références techniques</span></summary>
      <dl className="studio-site-fiche">
        <Ligne libelle="Étude d’analyse" attribut="etude"><span translate="no">{site.origine.etudeId}</span></Ligne>
        <Ligne libelle="Révision" attribut="revision"><span>{site.origine.revision.toLocaleString("fr-FR")}</span></Ligne>
        {resume && <Ligne libelle="Système de coordonnées" attribut="crs"><span translate="no">{resume.crs}</span></Ligne>}
        {site.empreinteGeoData && <Ligne libelle="Empreinte" attribut="empreinte"><span translate="no">{site.empreinteGeoData}</span></Ligne>}
      </dl>
    </details>
  </>;
}
