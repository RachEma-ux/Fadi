/**
 * Boîte « Importer depuis la Planche » (Inser, lot IP-1b) : choix d'une Planche enregistrée sur le compte, puis ce qui
 * entrera dans Studio en trois sections pliées (repris tel quel, converti, ne passe pas). Rien n'entre avant le bouton ;
 * tout l'import est un seul lot, annulable d'un geste. Une Planche déjà copiée dans la variante n'est pas importée une
 * seconde fois : ses ouvrages seraient en double.
 */
import { Fragment, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { StudioCommand, StudioDocument } from "@parcours/atelier-model";
import { Icon, type IconName } from "../../../components/Icon";
import { NOMBRES } from "../../../lib/i18n";
import { Dialogue } from "../planche2d/CatalogueOutils";
import {
  avecElementsCoches, dateCourte, importInterrompu, libelleLigne, lireImportPlanche, lirePlanches, messageLectureImpossible, MESSAGES_REFUS_PLANCHE, NOM_PLANCHE_VIDE, PLANCHE_ABSENTE, phraseAltitude, resumes, sourcePlanche, sourcesPlanche,
  type BilanImport, type ImportPret, type LigneBilan, type PlancheDuCompte,
} from "./planche-client";
import { ElementsSansClasse } from "./ElementsSansClasse";
import type { PlancheAMettreAJour } from "./maj-planche-client";
import "./import-dxf.css";
import "../planche2d/planche2d.css";
import "./import-planche.css";

export interface DialogueImportPlancheProps {
  /** Document qui reçoit la copie ; absent : l'import crée une étude. */
  doc?: StudioDocument;
  modifiable: boolean;
  /** Planche demandée par l'adresse : en tête et déjà choisie ; absente du compte, aucune autre n'est prise à sa place. */
  planche?: string;
  aide: string;
  action: string;
  /** Reçoit le lot ; rend un message si rien n'est entré. */
  surAjouter: (commandes: StudioCommand[], resultat: ImportPret) => string | null | Promise<string | null>;
  surFermer: () => void;
  /** Mise à jour d'une copie déjà présente (IP-2) : Planches plus récentes, et la boîte qui prend la place du refus. */
  misesAJour?: readonly PlancheAMettreAJour[];
  miseAJour?: (plancheId: string) => ReactNode;
}

export function DialogueImportPlanche({ doc, modifiable, planche: demandee, aide, action, surAjouter, surFermer, misesAJour = [], miseAJour }: DialogueImportPlancheProps) {
  const liste = useQuery({ queryKey: ["studio-planches"], queryFn: lirePlanches, staleTime: 0, gcTime: 0, retry: 1, refetchOnWindowFocus: "always" });
  const lues = liste.data?.planches ?? [];
  const planches = [...lues.filter((p) => p.id === demandee), ...lues.filter((p) => p.id !== demandee)];
  const [choix, setChoix] = useState<string | null>(demandee ?? null);
  const manque = !!demandee && choix === demandee && !!liste.data && !lues.some((p) => p.id === demandee);
  const choisie = planches.find((p) => p.id === choix) ?? (demandee ? undefined : planches.find((p) => !p.vide) ?? planches[0]);
  const lecture = useQuery({
    queryKey: ["studio-planche-import", choisie?.id, choisie?.version], queryFn: ({ signal }) => lireImportPlanche(choisie!.id, signal), enabled: !!choisie, staleTime: 0, gcTime: 0, retry: 1,
  });
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState("");
  // Case des éléments à vérifier : cochée pour une Planche donnée, jamais d'office.
  const [coche, setCoche] = useState<string | null>(null);
  const r = lecture.data;
  const deja = doc && choisie ? sourcesPlanche(doc).find((s) => s.planche?.id === choisie.id) : undefined;
  const interrompu = !!doc && !deja && r?.statut === "pret" && importInterrompu(doc, [...r.commandes, ...(r.aVerifier?.commandes ?? [])]);
  const maj = (deja || interrompu) && misesAJour.some((p) => p.id === choisie?.id) ? miseAJour?.(choisie!.id) : undefined;
  const retenu = r?.statut === "pret" ? avecElementsCoches(r, coche === choisie?.id) : undefined;
  const pret = !!retenu?.objets && !deja && !interrompu && modifiable;
  async function ajouter() {
    if (!retenu || !pret || enCours) return;
    setEnCours(true); setRefus("");
    const message = await surAjouter([...retenu.commandes, { toolId: "studio.source.declarer", params: sourcePlanche(retenu, crypto.randomUUID(), new Date().toISOString()) }], retenu);
    if (message) { setRefus(message); setEnCours(false); }
  }
  return (
    <Dialogue titre="Importer depuis la Planche" id="studio-import-planche-titre" classe="studio-import-dxf studio-import-planche" surFermer={() => { if (!enCours) surFermer(); }}>
      <div data-studio-import-planche aria-busy={liste.isPending || lecture.isFetching || enCours || undefined}>
        <p className="studio-dialogue-aide">{aide}</p>
        <h3 className="studio-import-titre" id="studio-import-planche-liste">Vos Planches</h3>
        {liste.isPending && <p role="status">Lecture de vos Planches…</p>}
        {liste.isError && <p role="alert">Vos Planches n’ont pas pu être lues. <button type="button" onClick={() => void liste.refetch()}>Réessayer</button></p>}
        {liste.data && !planches.length && <Message>Aucune Planche enregistrée sur votre compte.</Message>}
        {manque && planches.length > 0 && <Message alerte="absente">{PLANCHE_ABSENTE}</Message>}
        {planches.length > 0 && <ul className="studio-planches" role="radiogroup" aria-labelledby="studio-import-planche-liste">{planches.map((p) => <li key={p.id}><label>
          <input type="radio" name="studio-planche" checked={p.id === choisie?.id} disabled={enCours} onChange={() => { setChoix(p.id); setRefus(""); }} data-studio-planche={p.id} />
          <span>{p.nom.trim() ? <span translate="no">{p.nom}</span> : NOM_PLANCHE_VIDE}<small>{details(p)}</small></span>
        </label></li>)}</ul>}
        {liste.data && <p className="studio-dialogue-aide" data-studio-import-planche-absente><span>Une Planche ouverte en ligne s’enregistre seule sur votre compte, aussi après l’import d’un fichier .planche.</span> <span>Il en manque une ?</span> <a href="/sandbox" target="_blank" rel="noopener">Ouvrir la Planche</a><span>, attendre « Enregistré dans ce navigateur et sur le serveur » dans ses Informations, puis revenir ici.</span></p>}
        {choisie && lecture.isPending && <div className="studio-import-en-cours" role="status"><progress aria-label="Lecture de la Planche en cours" /><span>Lecture de la Planche…</span></div>}
        {lecture.isError && <p role="alert"><span>{messageLectureImpossible(lecture.error)}</span> <button type="button" onClick={() => void lecture.refetch()}>Réessayer</button></p>}
        {r?.statut === "refuse" && <Message alerte={r.motif}><b>Rien à importer.</b> <span>{MESSAGES_REFUS_PLANCHE[r.motif]}</span>{doc && <> <span>La variante reste inchangée.</span></>}</Message>}
        {maj && <><h3 className="studio-import-titre">{interrompu ? "Terminer l’import" : "Mettre à jour depuis la Planche"}</h3>{maj}</>}
        {deja && !maj && <Message alerte="deja"><b>Déjà dans cette variante.</b> <span>{`Copie du ${dateCourte(deja.recuLe)}.`}</span> <span>L’importer de nouveau mettrait ses ouvrages en double.</span></Message>}
        {interrompu && !maj && <Message alerte="interrompu"><b>Import interrompu.</b> <span>Une partie de cette Planche est déjà dans la variante. Créez une étude pour l’importer en entier.</span></Message>}
        {r?.statut === "pret" && !deja && !interrompu && <><h3 className="studio-import-titre">Ce qui entrera dans Studio</h3><BilanPlanche bilan={retenu!.bilan} />
          {r.altitude !== undefined && <Message><b>Dessin loin de son ±0,00.</b> <span>{phraseAltitude(r.altitude)}</span></Message>}
          {r.aVerifier && <label className="studio-import-verifier" data-studio-import-planche-verifier={r.aVerifier.nombre}>
            <input type="checkbox" checked={coche === choisie?.id} disabled={enCours || !modifiable} onChange={(e) => setCoche(e.target.checked ? choisie!.id : null)} />
            <ElementsSansClasse v={r.aVerifier} />
          </label>}
          {!r.aVerifier && <p className="studio-dialogue-aide" data-studio-import-planche-site>Un terrain ou une limite redessiné à la main n’est pas reconnu et sera copié.</p>}</>}
        {!modifiable && <p role="status">Lecture seule : l’import est indisponible.</p>}
        {refus && <Message alerte="echec">{refus}</Message>}
        {!maj && <div className="studio-import-actions">
          <button type="button" className="studio-bouton-principal" disabled={!pret || enCours} onClick={() => void ajouter()} data-studio-import-planche-ajouter><Icon name="studio-import-planche" size={18} />{enCours ? "Import en cours…" : action}</button>
        </div>}
      </div>
    </Dialogue>
  );
}

const details = (p: PlancheDuCompte): ReactNode => <><span>{`Enregistrée le ${dateCourte(p.enregistreeLe)}`}</span>{(p.vide || p.niveaux > 0) && <>, <span>{p.vide ? "vide" : `${p.niveaux} ${p.niveaux > 1 ? "niveaux" : "niveau"}`}</span></>}</>;

const Message = ({ alerte, children }: { alerte?: string; children: ReactNode }) => <div className="studio-import-message" role={alerte ? "alert" : "status"} data-studio-import-planche-message={alerte}><Icon name="info" size={20} /><span>{children}</span></div>;

/** Trois sections pliées, chacune avec son résumé d'une ligne ; une section vide n'est pas montrée. */
export function BilanPlanche({ bilan }: { bilan: BilanImport }) {
  const r = resumes(bilan);
  const section = (cle: keyof BilanImport, titre: string, icone: IconName) => bilan[cle].length > 0 && <details className="studio-bilan" data-studio-bilan={cle}>
    <summary><Icon name={icone} size={20} /><span>{titre}<small>{r[cle].map((x, i) => <Fragment key={x}>{i > 0 && (cle === "converti" ? " ; " : ", ")}<span>{x}</span></Fragment>)}</small></span><Icon name="chevron-down" size={18} /></summary>
    <ul>{bilan[cle].map((l) => <li key={l.code} data-studio-bilan-ligne={l.code} data-nombre={l.nombre}>{libelleLigne(l)}{l.noms?.length ? <span translate="no">{` : ${l.noms.join(", ")}`}</span> : null}<Ecart ligne={l} /></li>)}</ul>
  </details>;
  return <>{section("repris", "Repris tel quel", "check")}{section("converti", "Converti", "studio-import-convert")}{section("absent", "Ne passe pas", "studio-import-omit")}</>;
}
const Ecart = ({ ligne }: { ligne: LigneBilan }) => (ligne.ecart === undefined ? null : <>, <span>{`écart total ${ligne.ecart.toLocaleString(NOMBRES, { maximumFractionDigits: 3 })} m³`}</span></>);

/**
 * Ligne « Source » des quatre domaines : d'où vient la copie et de quand elle date. « Mettre à jour » n'est montré que si la
 * Planche a une version plus récente, ou si Fadi en dessine mieux les angles, à son propriétaire. Un import interrompu se signale au même endroit, avec « Terminer l’import ».
 */
export function SourcePlanche({ doc, misesAJour = [], surMettreAJour }: { doc: StudioDocument; misesAJour?: readonly PlancheAMettreAJour[]; surMettreAJour?: (plancheId: string) => void }) {
  const sources = sourcesPlanche(doc);
  return <>{misesAJour.filter((p) => p.interrompu && !sources.some((s) => s.planche?.id === p.id)).map((p) => <p key={p.id} className="studio-source-planche" data-studio-source-interrompue={p.id}>
    <Icon name="info" size={16} /><span><b>Import interrompu :</b> <span translate="no">{p.nom.trim() || NOM_PLANCHE_VIDE}</span></span><span>une partie manque</span>
    {surMettreAJour && <button type="button" onClick={() => surMettreAJour(p.id)} data-studio-source-maj><Icon name="studio-planche-maj" size={16} />Terminer l’import</button>}
  </p>)}{sources.map((s, i) => <p key={s.id} className="studio-source-planche" data-studio-source-planche={s.planche?.id}>
    <Icon name="studio-import-planche" size={16} /><span><b>Source : Planche</b> <span translate="no">{s.nomFichier}</span></span><span><span>copie du</span> <span translate="no">{dateCourte(s.recuLe)}</span></span>
    {surMettreAJour && misesAJour.some((p) => p.id === s.planche?.id) && sources.findIndex((x) => x.planche?.id === s.planche?.id) === i && <button type="button" onClick={() => surMettreAJour(s.planche!.id)} data-studio-source-maj><Icon name="studio-planche-maj" size={16} />Mettre à jour</button>}
  </p>)}</>;
}
