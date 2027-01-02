import { useId, type ReactNode } from "react";
import { CADRE_APERCU, type RevisionEtude } from "@parcours/domain-model";
import { Icon } from "../../../components/Icon";
import { NOMBRES } from "../../../lib/i18n";
import { chemin, longueurEchelle, situer, type ApercuDessine, type ApercuRecu } from "./apercu-variantes";
import { MComparaison } from "./messages";
import "./apercu-variantes.css";

const M = MComparaison.apercu;
const { largeur, hauteur } = CADRE_APERCU;
const distance = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 2 });
const metres = (valeur: number) => valeur >= 1000 ? `${distance.format(valeur / 1000)} km` : `${distance.format(valeur)} m`;
const remplir = (message: string, ...valeurs: string[]) => message.replace(/\{(\d)\}/g, (_, i: string) => valeurs[Number(i)] ?? "");

type Couche = ApercuDessine["couches"][number];
type CoucheDessinee = Extract<Couche, { etat: "dessinee" }>;
const dessinees = ({ couches }: ApercuDessine) => couches.filter((couche): couche is CoucheDessinee => couche.etat === "dessinee");

/** Trames distinctes sans la couleur : hachures, points, hachures croisées. */
function Trame({ id, rang }: { id: string; rang: number }) {
  return rang === 1
    ? <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.5" /><circle cx="6" cy="6" r="1.5" /></pattern>
    : <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <path d={rang === 0 ? "M0 0V8" : "M0 0V8M0 0H8"} /></pattern>;
}

function Cle({ classe, rang, children }: { classe: "variante" | "etude" | "couche"; rang?: number; children: ReactNode }) {
  const id = useId();
  return <li>
    <svg className="as-apercu-cle" width="28" height="18" viewBox="0 0 28 18" aria-hidden="true">
      {rang !== undefined && <defs><Trame id={id} rang={rang} /></defs>}
      <rect x="1.5" y="1.5" width="25" height="15" className={`as-apercu-${classe}`} fill={rang === undefined ? undefined : `url(#${id})`} />
    </svg>
    <span>{children}</span>
  </li>;
}

const NomCouche = ({ couche }: { couche: Couche }) => <span translate="no">{couche.titre} · {couche.libelle}</span>;

/** Légende commune aux cartes. Ce qui n'est pas dessiné, ou ne peut pas l'être, est dit ici. */
export function LegendeApercu({ apercu }: { apercu: ApercuDessine }) {
  const absentes = apercu.couches.filter(couche => couche.etat !== "dessinee");
  return <div className="as-apercu-legende">
    <ul aria-label={M.legende}>
      <Cle classe="variante">{M.variante}</Cle>
      {apercu.etude.length > 0 && <Cle classe="etude">{M.zoneEtude}</Cle>}
      {dessinees(apercu).map((couche, rang) => <Cle key={rang} classe="couche" rang={rang}>
        <NomCouche couche={couche} />
        {couche.traces.length === 0 && <small>{M.aucunObjet}</small>}
        {couche.emprise !== "entiere" && <small>{M.emprise[couche.emprise]}</small>}
      </Cle>)}
    </ul>
    {absentes.map((couche, i) => <p key={i}><NomCouche couche={couche} /><small>{M.absente[couche.etat]}</small></p>)}
    {apercu.couchesDisparues > 0 && <p>{remplir(M.disparues, distance.format(apercu.couchesDisparues))}</p>}
    {apercu.couchesIllisibles > 0 && <p>{remplir(M.illisibles, distance.format(apercu.couchesIllisibles))}</p>}
    {apercu.resserre && <p>{M.resserre}</p>}
  </div>;
}

function Indisponible({ motif }: { motif?: string | undefined }) {
  return <div className="as-comparaison-figure">
    <Icon name="cube" size={24} /><span>{MComparaison.apercuIndisponible}</span>{motif && <small>{motif}</small>}
  </div>;
}

/** Figure d'une carte : même cadre, même échelle et même orientation pour toutes les variantes. */
export function ApercuVariante({ apercu, scenario, nom }: { apercu: ApercuRecu; scenario: RevisionEtude; nom: string }) {
  const id = useId();
  if (apercu === "lecture") return <div className="as-comparaison-figure" role="status"><span>{MComparaison.apercuLecture}</span></div>;
  if (!apercu) return <Indisponible />;
  if (apercu.etat === "indisponible") return <Indisponible motif={apercu.motif && M.motifs[apercu.motif]} />;
  const variante = apercu.variantes.find(v => v.scenario.id === scenario.id && v.scenario.revision === scenario.revision);
  if (variante?.etat !== "dessinee") {
    return <Indisponible motif={variante?.etat === "non_conservee" ? remplir(M.contourNonConserve, scenario.revision) : undefined} />;
  }
  const { largeurM } = apercu;
  const couches = dessinees(apercu);
  const echelle = longueurEchelle(largeurM);
  const { estOuest, nordSud, position } = situer(variante.traces, largeurM);
  return <figure className="as-comparaison-figure as-apercu">
    <svg viewBox={`0 0 ${largeur} ${hauteur}`} role="img" aria-labelledby={`${id}-nom`} aria-describedby={`${id}-texte`}>
      <defs>{couches.map((_, rang) => <Trame key={rang} id={`${id}-${rang}`} rang={rang} />)}</defs>
      <path className="as-apercu-etude" d={chemin(apercu.etude, largeurM, false)} />
      {couches.map((couche, rang) => <path key={rang} className="as-apercu-couche" fill={`url(#${id}-${rang})`} fillRule="evenodd"
        d={chemin(couche.traces, largeurM, true)} />)}
      <path className="as-apercu-variante" fillRule="evenodd" d={chemin(variante.traces, largeurM, true)} />
    </svg>
    <div className="as-apercu-repere" aria-hidden="true">
      <span className="as-apercu-echelle"><i style={{ inlineSize: `${100 * echelle / largeurM}%` }} />{metres(echelle)}</span>
      <span className="as-apercu-nord"><svg width="12" height="18" viewBox="0 0 12 18"><path d="M6 1 11 17 6 13 1 17Z" /></svg>{M.nord}</span>
    </div>
    <figcaption className="sr-only">
      <span id={`${id}-nom`}>{remplir(M.titre, nom)}</span>{" "}
      <span id={`${id}-texte`}>{remplir(M.dimensions, metres(estOuest), metres(nordSud))} {M.positions[position]}</span>
    </figcaption>
  </figure>;
}
