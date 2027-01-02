/**
 * E44 (STU-165, 166, 170, 171) · Outils communs de l'étude : aide et séquence guidée, cahier des planches, raccourcis guidés
 * d'Analyser, état enregistré. Les raccourcis sont écrits à l'avance : ils ouvrent un écran, ils ne calculent rien.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { traduireAffichage } from "../../../lib/i18n";
import { IconeAnalyse, type NomIconeAnalyse } from "../etudes/IconeAnalyse";
import { familles } from "./choix";
import { Fenetre } from "./Fenetre";
import { adresseAnalyse, onglets, type Onglet } from "./navigation";
import { chercherPlanches, type PlancheUi } from "./planches-ui";

export type OutilEtude = "aide" | "cahier" | "illustrations" | "etat";

export function BarreOutilsEtude({ ouvrir }: { ouvrir: (outil: OutilEtude) => void }) {
  const bouton = (outil: OutilEtude, icone: NomIconeAnalyse, texte: string) => (
    <button type="button" onClick={() => ouvrir(outil)} aria-haspopup="dialog" title={texte} data-outil-etude={outil}>
      <IconeAnalyse nom={icone} taille={18} /><span>{texte}</span>
    </button>
  );
  return (
    <div className="as-outils-etude" role="group" aria-label="Outils de l’étude">
      {bouton("etat", "device-floppy", "État de l’étude")}
      {bouton("cahier", "layout-grid", "Cahier des écrans")}
      {bouton("illustrations", "photo", "Illustrations et sources")}
      {bouton("aide", "help", "Aide")}
    </div>
  );
}

/** Ce que l'étude contient vraiment ; sert à la séquence guidée et à la prochaine étape. */
export interface AvancementEtude {
  readonly nommee: boolean; readonly sources: number; readonly zone: boolean; readonly cartes: number; readonly enregistree: boolean;
}
export interface Etape { readonly onglet: Onglet; readonly texte: string; /** `null` : rien dans l'étude ne permet de le dire. */ readonly faite: boolean | null }

export function sequenceGuidee(a: AvancementEtude): Etape[] {
  return [
    { onglet: "cadrer", texte: "Nommez l’étude, posez sa question et enregistrez le cadrage.", faite: a.nommee },
    { onglet: "donnees", texte: "Retenez les références et donnez-leur un rôle.", faite: a.sources > 0 },
    { onglet: "analyser", texte: "Choisissez le site et sa zone, puis une famille d’analyse.", faite: a.zone },
    { onglet: "comparer", texte: "Comparez les variantes sur les mêmes critères.", faite: null },
    { onglet: "presenter", texte: "Gardez les vues utiles dans le récit.", faite: a.cartes > 0 },
    { onglet: "livrer", texte: "Choisissez les sections du dossier à imprimer, ou publiez l’étude enregistrée, entière.", faite: a.enregistree ? null : false },
  ];
}
export const prochaineEtape = (a: AvancementEtude): Etape | null => sequenceGuidee(a).find((e) => e.faite === false) ?? null;

export function AideEtude({ avancement, fermer }: { avancement: AvancementEtude; fermer: () => void }) {
  return (
    <Fenetre titre="Aide de Studio 05" icone="help" fermer={fermer}>
      <p>Une étude répond à une question sur un site. Elle garde ses sources, ses analyses et leurs limites, puis en tire un dossier.</p>
      <h3>Les étapes d’une étude</h3>
      <ol className="as-sequence">
        {sequenceGuidee(avancement).map((e) => (
          <li key={e.onglet} data-faite={e.faite || undefined}>
            <Link to={adresseAnalyse(e.onglet)} onClick={fermer}><IconeAnalyse nom="arrow-right" /><strong>{onglets[e.onglet]}</strong></Link>
            <span>{e.texte}</span>
            {e.faite !== null && <em>{e.faite ? "Fait" : "À faire"}</em>}
          </li>
        ))}
      </ol>
      <h3>Bon à savoir</h3>
      <ul>
        <li>Une valeur absente est « non évaluée », jamais zéro.</li>
        <li>Rien n’est enregistré sans votre geste : utilisez Enregistrer dans Cadrer.</li>
        <li>Les calculs et la 3D sont ceux de tout Fadi ; Studio 05 en garde les résultats et leur origine.</li>
      </ul>
    </Fenetre>
  );
}

const lieu = (p: PlancheUi): string => (p.famille === undefined ? onglets[p.onglet] : `${onglets[p.onglet]} · ${traduireAffichage(familles[p.famille]!)}`);

export function CahierUi({ fermer, ouvrir }: { fermer: () => void; ouvrir: (planche: PlancheUi) => void }) {
  const [requete, setRequete] = useState("");
  const trouvees = chercherPlanches(requete, (p) => [p.titre, traduireAffichage(p.titre), lieu(p), traduireAffichage(onglets[p.onglet])]);
  return (
    <Fenetre titre="Cahier des écrans" icone="layout-grid" fermer={fermer} large>
      <p>Les planches de l’interface de Studio 05. Chacune ouvre son écran ; elle ne dit pas que tout y est calculé.</p>
      <label className="as-recherche">Rechercher une planche
        <input type="search" value={requete} onChange={(e) => setRequete(e.target.value)} />
      </label>
      <p role="status" className="as-cahier-compte">{trouvees.length === 0 ? "Aucune planche ne correspond." : trouvees.length === 1 ? "1 planche" : `${trouvees.length} planches`}</p>
      <ul className="as-cahier">
        {trouvees.map(({ numero, planche }) => (
          <li key={numero}>
            <button type="button" onClick={() => ouvrir(planche)} data-planche-ui={numero}>
              <code translate="no">{numero}</code><strong>{planche.titre}</strong>
              <span>{onglets[planche.onglet]}{planche.famille !== undefined && <> · <span>{familles[planche.famille]}</span></>}</span>
              <IconeAnalyse nom="arrow-right" />
            </button>
          </li>
        ))}
      </ul>
    </Fenetre>
  );
}

/** Questions courantes et la famille qui y répond. */
export const RACCOURCIS: readonly { readonly question: string; readonly famille: number }[] = [
  { question: "Où sont les limites de la parcelle ?", famille: 1 },
  { question: "Le terrain est-il en pente ?", famille: 2 },
  { question: "Quelle hauteur ont les voisins ?", famille: 3 },
  { question: "Quelle part du site est bâtie ?", famille: 5 },
  { question: "Où va-t-on à pied depuis l’entrée ?", famille: 6 },
  { question: "Où est le soleil à une date donnée ?", famille: 8 },
  { question: "Quand le site est-il à l’ombre ?", famille: 9 },
  { question: "Quelles règles s’appliquent au site ?", famille: 12 },
];

export function RaccourcisGuides({ avancement, fermer, ouvrirFamille }: { avancement: AvancementEtude; fermer: () => void; ouvrirFamille: (rang: number) => void }) {
  const suite = prochaineEtape(avancement);
  return (
    <Fenetre titre="Raccourcis guidés" icone="bolt" fermer={fermer}>
      <p>Ces raccourcis sont écrits à l’avance : ils ouvrent un écran, ils ne calculent rien.</p>
      {suite && (
        <div className="as-suite">
          <h3>Prochaine étape</h3>
          <p>{suite.texte}</p>
          <Link className="as-primary" to={adresseAnalyse(suite.onglet)} onClick={fermer}><IconeAnalyse nom="arrow-right" /><span>{onglets[suite.onglet]}</span></Link>
        </div>
      )}
      <h3>Une question, un écran</h3>
      <ul className="as-raccourcis">
        {RACCOURCIS.map(({ question, famille }) => (
          <li key={famille}><button type="button" onClick={() => ouvrirFamille(famille)}><strong>{question}</strong><span>{familles[famille]}</span><IconeAnalyse nom="arrow-right" /></button></li>
        ))}
      </ul>
    </Fenetre>
  );
}

export function EtatEtude({ revision, enregistree, historique, fermer, exporter, importer, ouvrirEtudes, reinitialiser }: {
  /** Révision enregistrée liée à la session, ou `null` pour un brouillon. */
  revision: number | null; enregistree: boolean; historique: boolean; fermer: () => void;
  exporter: () => void; importer: () => void; ouvrirEtudes: () => void; reinitialiser: () => void;
}) {
  const [confirme, setConfirme] = useState(false);
  const [exporte, setExporte] = useState(false);
  return (
    <Fenetre titre="État de l’étude" icone="device-floppy" fermer={fermer}>
      <p><strong>{revision === null ? "Brouillon, jamais enregistré" : historique ? "Révision ancienne, lecture seule" : enregistree ? "Enregistrée" : "Modifiée depuis l’enregistrement"}</strong>{revision !== null && <> <span>Révision</span> <span translate="no">{revision}</span></>}</p>
      <ul>
        <li>Le brouillon reste là tant que Fadi est ouvert dans cette page. Après un rechargement, seuls les textes de Cadrer se retrouvent.</li>
        <li>Une étude enregistrée est gardée dans votre compte Fadi, avec toutes ses révisions.</li>
        <li>Le fichier exporté garde le cadrage, la présentation et le récit, sans les sources liées ni les jeux GeoData.</li>
      </ul>
      <div className="as-actions-etat">
        <button type="button" className="as-primary" onClick={ouvrirEtudes}><IconeAnalyse nom="device-floppy" />Enregistrer ou ouvrir une étude</button>
        <button type="button" onClick={exporter}><IconeAnalyse nom="download" />Exporter le brouillon JSON</button>
        <button type="button" onClick={importer}><IconeAnalyse nom="upload" />Importer une configuration</button>
        {!confirme && <button type="button" onClick={() => setConfirme(true)} data-reinitialiser=""><IconeAnalyse nom="trash" />Réinitialiser</button>}
      </div>
      {confirme && (
        <div className="as-confirmer" role="alert">
          <p><strong>Vider le brouillon et repartir de zéro ?</strong></p>
          <p>{revision === null ? "Ce brouillon n’est pas enregistré : il sera perdu." : "Vos révisions enregistrées restent dans votre compte. Ce qui n’est pas enregistré sera perdu."}</p>
          <div className="as-actions-etat">
            <button type="button" onClick={() => { exporter(); setExporte(true); }}><IconeAnalyse nom={exporte ? "check" : "download"} />{exporte ? "Exporté" : "Exporter d’abord"}</button>
            <button type="button" className="as-primary" onClick={reinitialiser} data-confirmer-reinitialiser=""><IconeAnalyse nom="trash" />Vider le brouillon</button>
            <button type="button" onClick={() => setConfirme(false)}><IconeAnalyse nom="x" />Garder le brouillon</button>
          </div>
        </div>
      )}
    </Fenetre>
  );
}
