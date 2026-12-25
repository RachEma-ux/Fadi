import { SommaireSimple } from "../SommairePliable";
import { useEffect, useRef, useState } from "react";
import {
  CONNECTEUR_VERIFIE, COUVERTURE_VERIFIEE, LIBELLES_MODALITES, LIBELLES_USAGES, USAGES,
  estModalite, lireDroits, verifierUsage,
} from "@parcours/geodata-model";
import { api, type DiagnosticSourceRecu, type ProjectionsSourceRecues, type RegistreSourcesRecu } from "../../client";
import type { ZoneDisponibilite } from "../Disponibilite";
import { PlansAcquisition } from "../PlansAcquisition";
import { BoutonRetenir } from "./BoutonRetenir";
import { NaturesReference } from "./NaturesReference";
import { messagesFournisseur as m } from "./fournisseur/messages";
import "./fiche-fournisseur.css";

export interface FicheFournisseurProps {
  sourceId: string;
  registre: RegistreSourcesRecu;
  projections: ProjectionsSourceRecues | null;
  zone: ZoneDisponibilite | null;
  retenue: boolean;
  onRetenir?: () => void;
  motif?: string;
  onRetour: () => void;
  onOuvrirDonnee: (code: string) => void;
}

function documentation(url: string | null) {
  if (!url || !URL.canParse(url)) return null;
  const lien = new URL(url);
  return lien.protocol === "https:" && !lien.username && !lien.password ? lien.href : null;
}

function Rattachements({ registre, taxonomie, onOuvrirDonnee }: {
  registre: RegistreSourcesRecu;
  taxonomie: string[];
  onOuvrirDonnee: (code: string) => void;
}) {
  const domaines = new Map(registre.familles.map((f) => [f.code, f.domaine]));
  const codes = new Set(taxonomie);
  const groupes = new Map<string, RegistreSourcesRecu["sousFamilles"]>();
  for (const sousFamille of registre.sousFamilles) {
    if (!codes.has(sousFamille.code)) continue;
    const domaine = domaines.get(sousFamille.famille);
    if (!domaine) continue;
    if (!groupes.has(domaine)) groupes.set(domaine, []);
    groupes.get(domaine)!.push(sousFamille);
    codes.delete(sousFamille.code);
  }
  return <>
    <p className="gd-ff-comptes">
      <strong>{m.sousFamilles} ({new Set(taxonomie).size})</strong>
      <span>{m.domaines} ({groupes.size})</span>
    </p>
    <ul className="gd-ff-domaines">
      {Array.from(groupes, ([code, sousFamilles]) => <li key={code}>
        <strong translate="no" title={registre.domaines.find((d) => d.code === code)?.nom}>{code}</strong>
        <div>{sousFamilles.map((sf) => <button type="button" key={sf.code} translate="no"
          onClick={() => onOuvrirDonnee(sf.code)} data-gd-sous-famille={sf.code}>{sf.nom}</button>)}</div>
      </li>)}
      {codes.size > 0 && <li><strong>{m.domaineInconnu}</strong><span translate="no">{[...codes].join(", ")}</span></li>}
    </ul>
  </>;
}

function ActionsFournisseur({ sourceId, zone, retenue, onRetenir, motif, url }: Pick<FicheFournisseurProps,
  "sourceId" | "zone" | "retenue" | "onRetenir" | "motif"> & { url: string | null }) {
  const [diagnostic, setDiagnostic] = useState<DiagnosticSourceRecu | "chargement" | "erreur" | null>(null);
  const lien = documentation(url);
  async function verifier() {
    setDiagnostic("chargement");
    try {
      const resultat = await api.diagnosticSource(sourceId);
      setDiagnostic(resultat.source === sourceId ? resultat : "erreur");
    } catch {
      setDiagnostic("erreur");
    }
  }

  return <>
    <div className="gd-ff-actions">
      <button type="button" onClick={verifier} disabled={diagnostic === "chargement"} data-gd-source-diagnostic>
        {m.diagnostiquer}
      </button>
      <PlansAcquisition source={sourceId} zone={zone} />
      <BoutonRetenir retenue={retenue} onRetenir={onRetenir} motif={motif} />
      {lien ? <a href={lien} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{m.documentation}</a>
        : <span>{m.sansDocumentation}</span>}
    </div>
    {diagnostic === "chargement" && <p role="status">{m.attente}</p>}
    {diagnostic === "erreur" && <p role="alert">{m.erreur}</p>}
    {diagnostic && typeof diagnostic === "object" && <div role="status" className="gd-source-diagnostic" data-gd-source-diagnostic-resultat>
      <p><strong>{m.diagnostic}</strong> ({m.sansExecution})</p>
      {diagnostic.evaluations.map((evaluation) => <div key={evaluation.modalite}>
        <strong>{estModalite(evaluation.modalite) ? LIBELLES_MODALITES[evaluation.modalite] : evaluation.modalite}</strong>
        {" "}{evaluation.admissible ? m.admissible : m.bloquee}
        {evaluation.libelles.length > 0 && <ul>{evaluation.libelles.map((libelle) => <li key={libelle}>{libelle}</li>)}</ul>}
      </div>)}
      <p>{m.planRequis}</p>
    </div>}
  </>;
}

export function FicheFournisseur(props: FicheFournisseurProps) {
  const { registre, projections, sourceId, zone, onRetour, onOuvrirDonnee } = props;
  const source = registre.sources.find((s) => s.id === sourceId);
  const retour = useRef<HTMLButtonElement>(null);
  useEffect(() => { retour.current?.focus(); }, [sourceId]);
  const boutonRetour = <button type="button" className="gd-ff-retour" ref={retour} onClick={onRetour}>{m.retour}</button>;
  if (!source) return <>{boutonRetour}<p role="status">{m.indisponible}</p></>;

  const droits = lireDroits(source.droits);
  const preuve = registre.niveauxPreuve.find((n) => n.code === source.niveau_preuve);
  const connecteur = source.verification_connecteur;
  const couverture = source.couverture_effective;
  // La réponse tardive d'un ancien diagnostic et les plans d'une autre zone ne doivent jamais suivre la sélection.
  const contexte = JSON.stringify([sourceId, registre.empreinte, zone?.pays, zone?.code, zone?.rang]);
  return <section className="gd-ff" aria-label={m.titre} data-gd-source-id={sourceId}>
    {boutonRetour}
    <article>
      <h3 translate="no">{source.producteur} - {source.jeu_ou_service}</h3>
      <div className="gd-ff-reference">
        <span translate="no">{source.id}</span>
        <NaturesReference sourceId={sourceId} registre={registre} projections={projections} />
        <span>{m.preuve} <span translate="no">{source.niveau_preuve} {preuve?.libelle}</span></span>
      </div>
      <dl className="gd-ff-infos">
        <div><dt>{m.territoire}</dt><dd translate="no">{source.territoire_declare}</dd></div>
        <div><dt>{m.formats}</dt><dd translate="no">{source.formats}</dd></div>
        <div><dt>{m.politique}</dt><dd translate={source.politique_candidate.length ? "no" : undefined}>
          {source.politique_candidate.join(", ") || m.nonEvalue}
        </dd></div>
        <div><dt>{m.licence}</dt><dd translate="no">{source.licence_indicative}</dd></div>
        <div><dt>{m.connecteur}</dt><dd>
          {connecteur === CONNECTEUR_VERIFIE ? m.verifie : connecteur === "non_testee" ? m.nonTeste : connecteur || m.nonEvalue}
        </dd></div>
        <div><dt>{m.couverture}</dt><dd>
          {couverture === COUVERTURE_VERIFIEE ? m.verifiee : couverture === "inconnue" ? m.inconnue : couverture || m.nonEvalue}
        </dd></div>
      </dl>
      <p>{m.droits}</p>
      <ul className="gd-ff-droits">
        {USAGES.map((usage) => {
          const verdict = verifierUsage(droits, usage);
          return <li key={usage} data-droit={droits[usage]} title={verdict.ok ? undefined : verdict.motif}>
            <span>{LIBELLES_USAGES[usage]}</span> <span>{m[droits[usage]]}</span>
          </li>;
        })}
      </ul>
      <Rattachements registre={registre} taxonomie={source.taxonomie} onOuvrirDonnee={onOuvrirDonnee} />
      <p><strong>{m.limites}</strong> <span translate="no">{source.limites}</span></p>
      <details>
        <SommaireSimple>{m.preuveDocumentaire}</SommaireSimple>
        <p translate="no">{source.preuve}</p>
        <dl className="gd-ff-infos">
          <div><dt>{m.acces}</dt><dd translate="no">{source.acces}</dd></div>
          <div><dt>{m.statut}</dt><dd translate="no">{source.statut}</dd></div>
          <div><dt>{m.stockage}</dt><dd translate="no">{source.stockage_effectif}</dd></div>
        </dl>
        {!source.autorisation_exploitation && <p>{m.aucuneExploitation}</p>}
      </details>
      <ActionsFournisseur key={contexte} {...props} url={source.url_documentaire} />
    </article>
  </section>;
}
