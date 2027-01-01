import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { type EntreeCatalogue, type ResultatAnalyse, type SelectionCatalogue } from "@parcours/geodata-model";
import { calculerSurReseau, lireReseauxZone, type DemandeReseau, type ReseauChoisissable } from "../client";
import { CorpsContexte } from "./FicheContexte";

const MODES: Readonly<Record<string, string>> = { marche: "Marche", velo: "Vélo", voiture: "Voiture", pmr: "Personne à mobilité réduite" };
/** Nombre saisi avec une virgule ou un point ; `null` si vide ou illisible. */
const lire = (s: string) => { const v = Number(s.trim().replace(",", ".")); return s.trim() && Number.isFinite(v) && v > 0 ? v : null; };

interface Props { ligne: EntreeCatalogue; analyse: "isochrones" | "accessibilité"; selection: SelectionCatalogue }

/** Fiche calculée sur demande : aucun champ n'est prérempli, et un résultat est marqué périmé dès que la saisie change. */
export function FicheReseau({ ligne, analyse, selection: { zoneId, revision } }: Props) {
  const id = useId();
  const [reseaux, recevoir] = useState<readonly ReseauChoisissable[] | null>(null);
  const [saisie, saisir] = useState({ reseau: "", mode: "", minutes: "", vitesse: "" });
  const [calcul, rendre] = useState<{ cle: string; resultat: ResultatAnalyse } | null>(null);
  const [etat, dire] = useState<"" | "occupe" | "erreur">("");
  const generation = useRef(0);
  useEffect(() => {
    const courant = ++generation.current;
    recevoir(null); rendre(null); dire("");
    lireReseauxZone({ zoneId, revision }).then((r) => { if (generation.current === courant) recevoir(r.reseaux); })
      .catch(() => { if (generation.current === courant) dire("erreur"); });
    return () => { generation.current++; };
  }, [zoneId, revision]);

  const reseau = reseaux?.find((r) => r.id === saisie.reseau), minutes = lire(saisie.minutes), vitesse = lire(saisie.vitesse);
  const mode = reseau?.modes.find((m) => m === saisie.mode);
  const demande: DemandeReseau | null = reseau && mode && minutes && (reseau.durees || vitesse)
    ? { analyse, zoneId, revision, reseau: reseau.id, mode, minutes, vitesseKmh: reseau.durees ? null : vitesse } : null;
  const cle = JSON.stringify(demande), perime = calcul !== null && calcul.cle !== cle;
  const calculer = async (e: FormEvent) => {
    e.preventDefault();
    if (!demande || etat === "occupe") return;
    const courant = generation.current;
    dire("occupe");
    try {
      const resultat = await calculerSurReseau(demande);
      if (generation.current === courant) { rendre({ cle, resultat }); dire(""); }
    } catch { if (generation.current === courant) dire("erreur"); }
  };
  const champ = (nom: "minutes" | "vitesse", libelle: string) => <label htmlFor={`${id}-${nom}`}><span>{libelle}</span>
    <input id={`${id}-${nom}`} inputMode="decimal" autoComplete="off" value={saisie[nom]} onChange={(e) => saisir({ ...saisie, [nom]: e.target.value })} /></label>;
  const refus = calcul && calcul.resultat.rubriques.every((r) => r.etat === "non évalué") ? calcul.resultat.rubriques[0]?.motif : null;
  return <aside data-gd-analyse={analyse}>
    <strong>{ligne.domaine}</strong>
    <h3>{ligne.famille}</h3>
    {reseaux === null && etat !== "erreur" && <p role="status">Lecture des réseaux…</p>}
    {reseaux?.length === 0 && <><p>Non évalué</p><p>Aucun réseau publié et autorisé ne touche la zone.</p></>}
    {!!reseaux?.length && <form className="gd-reseau" onSubmit={(e) => void calculer(e)}>
      <label htmlFor={`${id}-reseau`}><span>Réseau</span>
        <select id={`${id}-reseau`} value={saisie.reseau} onChange={(e) => saisir({ ...saisie, reseau: e.target.value, mode: "" })}>
          <option value="">Choisir</option>{reseaux.map((r) => <option key={r.id} value={r.id} translate="no">{r.nom}</option>)}
        </select></label>
      <label htmlFor={`${id}-mode`}><span>Mode</span>
        <select id={`${id}-mode`} value={mode ?? ""} disabled={!reseau} onChange={(e) => saisir({ ...saisie, mode: e.target.value })}>
          <option value="">Choisir</option>{reseau?.modes.map((m) => <option key={m} value={m}>{MODES[m]}</option>)}
        </select></label>
      {champ("minutes", "Durée, minutes")}
      {reseau && !reseau.durees && champ("vitesse", "Vitesse, km/h")}
      {reseau?.durees && <p>Les temps de parcours sont ceux du réseau.</p>}
      <button type="submit" disabled={!demande || etat === "occupe"}><span>{etat === "occupe" ? "Calcul en cours…" : "Calculer"}</span></button>
    </form>}
    {etat === "erreur" && <p role="alert">Le calcul n’a pas pu être fait. Recommencez.</p>}
    <div aria-live="polite">
      {perime && <p className="gd-perime" role="status">Résultat périmé : la saisie a changé. Recalculez.</p>}
      {refus && <p>{refus}</p>}
      {calcul && !refus && <div className={perime ? "gd-resultat-perime" : undefined}><CorpsContexte analyse={calcul.resultat} /></div>}
    </div>
  </aside>;
}
