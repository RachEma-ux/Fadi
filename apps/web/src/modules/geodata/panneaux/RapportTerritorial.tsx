import { useId, useRef, useState } from "react";
import { libelleAbsence } from "@parcours/geodata-model";
import { api, type FicheRecue } from "../client";
import { periodeIndicateur, refusRelecture, controlerRelecture, refusRapport, valeurRapport, type RefusRapport } from "../etat/rapport";
import { heureSuisse } from "../contexte-osm-ops";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

const motifs: Record<RefusRapport, string> = {
  perime: "La zone ou sa version a changé. Relisez la fiche avant de préparer le rapport.",
  droits: "Les droits de consultation et d’export doivent être explicitement autorisés.",
  qualification: "La qualification de la source n’est pas établie.",
  source: "La source, sa version ou ses conditions de réutilisation sont incomplètes.",
  vide: "Aucun indicateur pour cette couche.",
};
// Écrit en français : le traducteur convertit les nombres d'interface.
const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 20 });
const style = `
body{font:11pt/1.45 sans-serif;overflow-wrap:anywhere}
h3,h4{break-after:avoid}
p,dl{margin:5pt 0}
dl div{break-inside:avoid;border-bottom:1px solid currentColor;padding:5pt 0}
dd{margin:0;font-weight:bold}
small{font-weight:normal}
svg{vertical-align:middle}
summary{list-style:none;font-weight:bold}
.gd-jeu-chevron,summary .gd-discret{display:none}
`;

function Feuille({ fiche: f, lecture }: { fiche: FicheRecue; lecture: string }) {
  const v = f.couche.version;
  return <>
    <strong><IconeTabler nom="lock" /> Rapport privé</strong>
    <h3 translate="no">{f.nom || f.code}</h3>
    <p translate="no">{[f.niveau, f.code].filter(Boolean).join(", ")}</p>
    <p><span>Lecture du</span>{" "}<time dateTime={lecture}>{heureSuisse(lecture)}</time></p>
    {v.synthetique && <p>Données synthétiques</p>}
    <h4>Indicateurs du territoire</h4>
    <dl>{f.indicateurs.map(i => {
      const valeur = valeurRapport(i);
      return <div key={i.id}>
        <dt translate="no">{[i.titre, i.modalite, i.milieu, i.sexe, periodeIndicateur(i)].filter(Boolean).join(", ")}</dt>
        <dd>{valeur === null ? <>
          <span>Non évaluée</span><br />
          <small>{i.motifAbsence ? libelleAbsence(i.motifAbsence) : "Motif non fourni"}</small>
        </> : <><span>{nombre.format(valeur)}</span>{i.unite && <>{" "}<span translate="no">{i.unite}</span></>}</>}
        {i.nature === "calcule" && <small><br /><span>Méthode</span>{" "}
          {i.methode ? <span translate="no">{i.methode}</span> : <span>Non évaluée</span>}</small>}</dd>
      </div>;
    })}</dl>
    <h4><IconeTabler nom="books" /> Source et version</h4>
    <p translate="no">{v.source.titre}, {v.libelle}</p>
    <p translate="no">{v.attribution}, {v.licence}</p>
    <h4>Période et limites</h4>
    <p><span>Période de référence</span>{" "}{v.periode ? <span translate="no">{v.periode}</span> : <span>Non évaluée</span>}</p>
    <p><span>Précision</span>{" "}{v.precision ? <span translate="no">{v.precision}</span> : <span>Non évaluée</span>}</p>
    {f.geometrieReparee && <p>Géométrie réparée à l’import.</p>}
    {v.transformations.map((t, i) => <p key={i} translate="no">{t}</p>)}
    <details className="gd-rapport-references">
      <SommairePliable titre="Références techniques" resume="Identifiant de la version" />
      <p translate="no">{v.id}</p>
    </details>
  </>;
}

export function RapportTerritorial({ fiche, lecture, courante }: {
  fiche: FicheRecue; lecture: string; courante: boolean;
}) {
  const statut = useId();
  const feuille = useRef<HTMLElement>(null);
  const [controle, setControle] = useState(false);
  const [refus, setRefus] = useState<RefusRapport | null>(null);
  const [erreur, setErreur] = useState("");
  const motif = refusRapport(fiche, courante) ?? refus;
  const partiel = fiche.indicateurs.some(i => valeurRapport(i) === null);

  async function imprimer() {
    const contenu = feuille.current;
    if (motif || controle || !contenu) return;
    const fenetre = window.open("", "_blank", "width=900,height=720");
    if (!fenetre) {
      setErreur("La fenêtre d’impression a été bloquée par le navigateur.");
      return;
    }
    setControle(true);
    setErreur("");
    try {
      const relue = await api.fiche(fiche.couche.id, fiche.code);
      // Une nouvelle sélection ou une fermeture invalide le document en vol.
      if (feuille.current !== contenu || !contenu.isConnected || !contenu.closest("details[open]")) return;
      const blocage = controlerRelecture(fiche, relue);
      if (blocage) { setRefus(blocage); return; }
      if (fenetre.closed) return;
      const doc = fenetre.document;
      doc.documentElement.lang = document.documentElement.lang;
      doc.title = fiche.nom || fiche.code;
      const css = doc.createElement("style");
      css.textContent = style;
      doc.head.append(css);
      const copie = doc.importNode(contenu, true);
      // Sur le papier, rien ne se déplie : les références techniques sortent ouvertes.
      for (const d of copie.querySelectorAll("details")) d.open = true;
      doc.body.append(copie);
      fenetre.focus();
      fenetre.print();
    } catch (e) {
      const blocage = refusRelecture(e);
      if (blocage) { setRefus(blocage); return; }
      setErreur("Impossible de vérifier ou d’imprimer le rapport. Réessayez.");
    } finally {
      fenetre.close();
      setControle(false);
    }
  }
  return <details className="gd-rapport gd-ecran-seulement">
    <SommairePliable icone="file-description" titre="Rapport territorial" resume="Privé, sans publication automatique" />
    <p>Le rapport reprend les indicateurs autorisés de cette fiche et leurs sources.</p>
    <p className={motif || partiel ? "gd-alerte" : "gd-discret"} id={statut} role="status">
      <IconeTabler nom={motif || partiel ? "alert-circle" : "check"} />{" "}
      <span>{motif ? motifs[motif] : partiel ? "Certaines valeurs sont absentes. Le rapport en précise les limites."
        : "Version courante et impression autorisée."}</span>
    </p>
    <button type="button" aria-describedby={statut} disabled={!!motif || controle} onClick={() => void imprimer()}>
      <IconeTabler nom="printer" /> <span>{controle ? "Vérification en cours…" : "Imprimer le rapport"}</span>
    </button>
    {erreur && <p role="alert">{erreur}</p>}
    {!motif && <article ref={feuille}><Feuille fiche={fiche} lecture={lecture} /></article>}
  </details>;
}
