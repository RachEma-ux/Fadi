import { useId, useState } from "react";
import {
  changerCouleur, changerNombre, changerSeuil, choisirMethode, choisirPalette, classer, classesDuReglage, CLASSES_MAX, CLASSES_MIN, couleursPalette, formatNombre, LIBELLES_METHODES,
  METHODES_CLASSIFICATION, PALETTES_CLASSES, passerEnManuel, reglagePour, type IdPalette, type MethodeClassification, type ReglageClasses, type ValeurIndicateur,
} from "@parcours/geodata-model";
import { decimalesSeuils } from "../classement-ops";
import { langueNombres, nombreSaisiDans } from "../nombres-affiches";
import { IconeTabler } from "./IconeTabler";

function Rampe({ couleurs }: { couleurs: readonly string[] }) {
  return <span className="gd-rampe" aria-hidden="true">{couleurs.map((c, i) => <i key={i} style={{ background: c }} />)}</span>;
}

/** Champ d'un seuil : la frappe reste locale ; Entrée ou la sortie du champ l'applique. Rend faux si la valeur est refusée. */
function ChampSeuil({ texte, rang, refuse, onValider }: { texte: string; rang: number; refuse: string | undefined; onValider(saisi: string): boolean }) {
  const [saisi, setSaisi] = useState<string | null>(null);
  const valider = () => { if (saisi === null) return; if (saisi.trim() === texte || onValider(saisi)) setSaisi(null); };
  return (
    <input type="text" inputMode="decimal" translate="no" value={saisi ?? texte} aria-label={`Seuil de la classe ${rang + 2}`} aria-invalid={refuse ? true : undefined} aria-describedby={refuse}
      data-gd-seuil={rang} onChange={(e) => setSaisi(e.target.value)} onBlur={valider} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } }} />
  );
}

/**
 * Section « Classes et couleurs » d'un indicateur coloré (D-GD-61), pliée par défaut ; la même dans l'onglet Couches et
 * dans les propriétés d'un calque d'une étude. Méthode, nombre de classes, palette, seuils et couleur par classe ; un
 * seuil impossible est refusé avec ses bornes et la carte garde le dernier réglage valable.
 */
export function ClassesCouleurs(p: {
  cle: string; valeurs: readonly ValeurIndicateur[]; indicateurId: string; reglage: ReglageClasses | undefined;
  /** `geste` : deux changements successifs du même geste (couleur que l'on fait glisser) ne comptent que pour un. */
  onReglage(r: ReglageClasses | undefined, geste?: string): void;
  /** Dernier réglage à ramener ; absent quand l'écran a déjà son bouton « Annuler ». */
  onAnnuler?: (() => void) | null;
}) {
  const id = useId();
  const [refus, setRefus] = useState<{ rang: number; texte: string } | null>(null);
  const calcul = classesDuReglage(p.valeurs, p.indicateurId, p.reglage);
  if (!calcul) return null;
  const r = reglagePour(p.reglage, p.indicateurId);
  const { seuils, couleurs } = calcul;
  const n = seuils.length + 1;
  const presentes = p.valeurs.flatMap((v) => (v.valeur === null ? [] : [v.valeur]));
  const decimales = decimalesSeuils(seuils, presentes);
  // Phrase du refus : écrite en français, la traduction en convertit les nombres. Champs et bornes lues : `translate="no"`.
  const format = (x: number) => formatNombre(x, decimales);
  const ecrit = (x: number) => formatNombre(x, decimales, langueNombres());
  const effectifs = new Map<number | "absente", number>();
  for (const v of p.valeurs) { const k = classer(v, seuils); effectifs.set(k, (effectifs.get(k) ?? 0) + 1); }
  const appliquer = (suivant: ReglageClasses | undefined, geste?: string) => { setRefus(null); p.onReglage(suivant, geste); };
  const plus = changerNombre(p.valeurs, p.indicateurId, r, 1), moins = changerNombre(p.valeurs, p.indicateurId, r, -1);
  const saisirSeuil = (rang: number, saisi: string): boolean => {
    const valeur = nombreSaisiDans(saisi, langueNombres());
    if (valeur === null) { setRefus({ rang, texte: "Un nombre est attendu. Le dernier réglage valable est gardé." }); return false; }
    const suite = changerSeuil(p.valeurs, p.indicateurId, r, seuils, rang, valeur);
    if (!suite) return false;
    if (!suite.ok) { setRefus({ rang, texte: `Ce seuil doit rester entre ${format(suite.entre[0])} et ${format(suite.entre[1])}. Le dernier réglage valable est gardé.` }); return false; }
    appliquer(suite.reglage);
    return true;
  };
  const palettes = (nature: "sequentielle" | "divergente") => (Object.keys(PALETTES_CLASSES) as IdPalette[]).filter((x) => PALETTES_CLASSES[x].nature === nature).map((x) => (
    <label key={x} className="gd-choix-palette">
      <input type="radio" name={`${id}-palette`} checked={calcul.palette === x} data-gd-palette={x}
        onChange={() => appliquer(choisirPalette(r, x, calcul.inverser))} onClick={() => { if (calcul.palette === x && calcul.personnalisees) appliquer(choisirPalette(r, x, calcul.inverser)); }} />
      <Rampe couleurs={couleursPalette(x, n, calcul.inverser)} /><span>{PALETTES_CLASSES[x].libelle.replace(" (divergente)", "")}</span>
    </label>
  ));
  return (
    <details className="gd-classes" data-gd-classes={p.cle} data-gd-classes-etat={`${calcul.methode}:${n}:${calcul.palette}`}>
      <summary><IconeTabler nom="palette" /><span>Classes et couleurs</span><Rampe couleurs={couleurs} /><IconeTabler nom="chevron-down" /></summary>
      <label className="gd-champ"><span>Méthode</span>
        <span className="gd-choix-style"><select value={calcul.methode} data-gd-methode onChange={(e) => {
          const m = e.target.value as MethodeClassification;
          appliquer(m === "manuel" ? passerEnManuel(r, p.indicateurId, seuils) : choisirMethode(r, m));
        }}>{METHODES_CLASSIFICATION.map((m) => <option key={m} value={m}>{LIBELLES_METHODES[m]}</option>)}</select><IconeTabler nom="chevron-down" /></span>
      </label>
      <div className="gd-champ" role="group" aria-labelledby={`${id}-nombre`}>
        <span id={`${id}-nombre`}>Nombre de classes</span>
        <span className="gd-nombre-classes">
          <button type="button" aria-label="Une classe de moins" disabled={!moins} onClick={() => moins && appliquer(moins)} data-gd-classe-moins><IconeTabler nom="minus" /></button>
          <output translate="no" data-gd-nombre-classes>{n}</output>
          <button type="button" aria-label="Une classe de plus" disabled={!plus} onClick={() => plus && appliquer(plus)} data-gd-classe-plus><IconeTabler nom="plus" /></button>
          <span className="gd-discret">{plus || n === CLASSES_MAX ? `de ${CLASSES_MIN} à ${CLASSES_MAX}` : "Les valeurs ne permettent pas plus de classes."}</span>
        </span>
      </div>
      <fieldset><legend>Palette séquentielle</legend><div className="gd-palettes">{palettes("sequentielle")}</div></fieldset>
      <fieldset><legend>Palette divergente</legend><div className="gd-palettes">{palettes("divergente")}</div></fieldset>
      <label className="gd-case"><input type="checkbox" checked={calcul.inverser} data-gd-inverser onChange={(e) => appliquer(choisirPalette(r, calcul.palette, e.target.checked))} />Inverser la palette</label>
      <fieldset><legend>Classes et seuils</legend>
        <ul className="gd-seuils">
          {couleurs.map((c, i) => (
            <li key={i}>
              <input type="color" value={c} aria-label={`Couleur de la classe ${i + 1}`} data-gd-couleur-classe={i} onChange={(e) => appliquer(changerCouleur(r, couleurs, i, e.target.value), `couleur:${i}`)} />
              <span>{i === 0 ? "Moins de" : "À partir de"}</span>
              {i === 0 ? <span className="gd-seuil-lu" translate="no">{ecrit(seuils[0]!)}</span>
                : <ChampSeuil key={`${seuils.length}:${seuils[i - 1]}`} rang={i - 1} texte={ecrit(seuils[i - 1]!)} refuse={refus?.rang === i - 1 ? `${id}-refus` : undefined} onValider={(t) => saisirSeuil(i - 1, t)} />}
              <span className="gd-discret" translate="no">({effectifs.get(i) ?? 0})</span>
            </li>
          ))}
          <li className="gd-seuil-absente"><span className="gd-pastille gd-pastille-absente" /><span>Valeur absente</span><span className="gd-discret" translate="no">({effectifs.get("absente") ?? 0})</span></li>
        </ul>
        {refus && <p id={`${id}-refus`} className="gd-alerte" role="alert" data-gd-seuil-refuse>{refus.texte}</p>}
      </fieldset>
      {p.onAnnuler !== undefined && <button type="button" className="gd-action-style" disabled={!p.onAnnuler} onClick={() => { setRefus(null); p.onAnnuler?.(); }} data-gd-classes-annuler><IconeTabler nom="arrow-back-up" />Annuler le dernier réglage</button>}
      <button type="button" className="gd-action-style" disabled={!p.reglage} onClick={() => appliquer(undefined)} data-gd-classes-origine><IconeTabler nom="rotate-clockwise" />Revenir aux réglages d'origine</button>
      <p className="gd-discret">Palettes ColorBrewer, Cynthia Brewer, licence Apache 2.0.</p>
    </details>
  );
}
