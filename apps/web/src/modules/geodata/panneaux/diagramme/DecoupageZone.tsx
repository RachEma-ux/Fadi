import { useEffect, useRef, useState } from "react";
import { definitionDecoupage, formatNombre, type Composition, type CoucheComposee, type DecoupageRendu, type DefinitionDiagramme } from "@parcours/geodata-model";
import { api, type CoucheRecue, type ZoneRecue } from "../../client";
import { sourcesDiagramme } from "../../etat/revisions-diagramme";
import { IconeTabler } from "../IconeTabler";
import { bilanDecoupage, definitionGardee, motifRefus, phrasesBilan, preparerDecoupage, type CarteOrigine, type VerdictGabarit } from "./decoupage-ops";

type Issue = { cle: string } & ({ rendu: DecoupageRendu } | { refus: string });
const nombre = (n: number) => formatNombre(n, 0);

/**
 * B8. Section pliée « Découper à la zone ». Trois gestes distincts : calculer, garder le résultat dans le diagramme, puis
 * enregistrer le brouillon (commande existante). Un diagramme déjà découpé relit son résultat sans le recalculer.
 */
export function DecoupageZone({ zone, carte, origine, definition, couches, nom, gabarit, changeGabarit, enregistre, reserver, garder }: {
  zone: ZoneRecue; carte: Composition; origine: CarteOrigine | undefined; definition: DefinitionDiagramme | undefined;
  couches: ReadonlyMap<string, CoucheRecue> | undefined; nom(k: CoucheComposee): string; gabarit: VerdictGabarit; changeGabarit: boolean; enregistre: boolean;
  reserver(): (() => void) | undefined; garder(definition: DefinitionDiagramme): void;
}) {
  const [issue, recevoir] = useState<Issue>();
  const [enCours, attendre] = useState(false);
  const [ouvert, ouvrir] = useState(false);
  const monte = useRef(true);
  useEffect(() => { monte.current = true; return () => { monte.current = false; }; }, []);
  const decoupe = definition?.decoupage.mode === "zone" ? definition : undefined;
  // Un résultat ne vaut que pour cette zone, cette carte et ces couches ; sinon il n'est plus montré.
  const cle = JSON.stringify([zone.id, zone.revision, origine?.id, origine?.revision, sourcesDiagramme(carte)]);
  const courante = issue?.cle === cle ? issue : undefined;
  const rendu = courante && "rendu" in courante ? courante.rendu : undefined;
  const garde = !!decoupe && (!rendu || decoupe.resultats[0]?.id === rendu.reference.id);
  const pret = couches && preparerDecoupage({ zone, carte, origine, couches, gabarit });
  const bilan = rendu && bilanDecoupage(rendu, [...carte.couches].reverse().map(k => k.coucheId));

  async function lancer(demande: Promise<DecoupageRendu>, liberer?: () => void) {
    attendre(true);
    try {
      const recu = await demande;
      if (monte.current) recevoir({ cle, rendu: recu });
    } catch (e) {
      if (monte.current) recevoir({ cle, refus: motifRefus(e) });
    } finally {
      liberer?.();
      if (monte.current) attendre(false);
    }
  }
  function decouper() {
    if (!pret?.ok || enCours) return;
    const demande = definitionDecoupage(pret.entree);
    const liberer = demande && reserver();
    if (demande && liberer) void lancer(api.decouper(demande), liberer);
  }
  const resultatGarde = decoupe?.resultats[0]?.id;
  useEffect(() => {
    if (ouvert && decoupe && !courante && !enCours) void lancer(api.relireDecoupage(decoupe));
  }, [ouvert, resultatGarde, cle]); // eslint-disable-line react-hooks/exhaustive-deps

  const resume = enCours ? "Calcul en cours…" : garde ? "Découpé" : bilan ? (bilan.empeche ? "Résultat à lire" : "Résultat à garder")
    : courante ? "Découpage refusé" : "Non découpé";
  return <details className="gd-source-version" data-gd-decoupage={garde ? "garde" : bilan ? "calcule" : "aucun"}
    onToggle={e => ouvrir(e.currentTarget.open)}>
    <summary><IconeTabler nom="focus-2" /> <span>Découper à la zone</span>{" "}
      <span className="gd-resume">{resume}</span> <IconeTabler nom="chevron-down" /></summary>
    <p>Le diagramme ne garde que ce qui est dans sa zone, pour toutes les couches de la carte.</p>
    <p><span>Zone</span> <strong translate="no">{zone.nom}</strong></p>
    {!garde && <>
      <p className="gd-discret">Le calcul est conservé sur votre compte. Le diagramme ne change que si vous gardez le résultat.</p>
      {!pret ? <p role="status">Vérification des sources</p>
        : !pret.ok && <p className="gd-diagramme-avis" data-gd-decoupage-motif=""><IconeTabler nom="alert-circle" />{" "}
          {pret.couche && <strong translate="no">{nom(pret.couche)}</strong>} <span>{pret.motif}</span></p>}
      <button type="button" disabled={!pret?.ok || enCours} aria-busy={enCours} onClick={decouper} data-gd-decouper="">
        <IconeTabler nom={enCours ? "loader-2" : "focus-2"} /> {enCours ? "Calcul en cours…" : "Découper"}</button>
    </>}
    <div role="status">
      {courante && "refus" in courante && <p className="gd-diagramme-avis"><IconeTabler nom="alert-circle" /> <span>{courante.refus}</span></p>}
      {bilan && <ul className="gd-liste">{bilan.couches.map(b => {
        const k = carte.couches.find(c => c.coucheId === b.coucheId)!;
        const total = couches?.get(b.coucheId)?.nombreObjets;
        return <li key={b.coucheId} data-gd-decoupage-couche={b.gardes}><strong translate="no">{nom(k)}</strong>
          {phrasesBilan(b, total, nombre).map(p => <div key={p}>{p}</div>)}</li>;
      })}</ul>}
      {bilan?.empeche && !garde && <p className="gd-diagramme-avis"><IconeTabler nom="alert-circle" /> <span>{bilan.empeche}</span></p>}
      {garde && <p><IconeTabler nom="circle-check" /> <span>{enregistre
        ? "Découpage enregistré avec le diagramme." : "Découpage gardé dans le diagramme. Enregistrez le brouillon pour le conserver."}</span></p>}
    </div>
    {bilan && !garde && !bilan.empeche && pret?.ok && <>
      {changeGabarit && <p>La mise en page passera au gabarit Superposition.</p>}
      <button type="button" disabled={enCours} data-gd-garder-decoupage="" onClick={() => {
        const gardee = definitionGardee(pret.entree, rendu!);
        if (gardee) garder(gardee);
      }}><IconeTabler nom="circle-check" /> Garder ce découpage</button>
    </>}
  </details>;
}
