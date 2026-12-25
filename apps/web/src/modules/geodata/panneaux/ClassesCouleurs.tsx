import { PASTILLE_ABSENTE } from "./pastille-absente";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  canonique, changerCouleur, changerNombre, changerSeuil, choisirMethode, choisirPalette, classer, classesDuReglage, CLASSES_MAX, CLASSES_MIN, couleursPalette, formatNombre, LIBELLES_METHODES,
  METHODES_CLASSIFICATION, PALETTES_CLASSES, passerEnManuel, reglagePour, type ClassesCalculees, type IdPalette, type MethodeClassification, type ReglageClasses, type ValeurIndicateur,
} from "@parcours/geodata-model";
import { decimalesRefus, decimalesSeuils } from "../classement-ops";
import { langueNombres, nombreSaisiDans } from "../nombres-affiches";
import { IconeTabler } from "./IconeTabler";

function Rampe({ couleurs }: { couleurs: readonly string[] }) {
  return <span className="gd-rampe" aria-hidden="true">{couleurs.map((c, i) => <i key={i} style={{ background: c }} />)}</span>;
}

/**
 * Champ d'un seuil : la frappe reste locale ; Entrée ou la sortie du champ l'applique. Refusée, elle reste lisible à côté
 * de son message et s'efface avec lui : le champ ne montre jamais, sans le dire, un seuil que la carte n'a pas.
 */
function ChampSeuil({ texte, rang, refuse, onValider, onRenoncer }: { texte: string; rang: number; refuse: string | undefined; onValider(saisi: string): boolean; onRenoncer(): void }) {
  const [saisi, setSaisi] = useState<string | null>(null);
  // Refus levé : le champ rend son texte dans le même rendu que l'effacement du message, jamais un rendu plus tard.
  const [refusVu, setRefusVu] = useState(refuse);
  if (refusVu !== refuse) { setRefusVu(refuse); if (!refuse) setSaisi(null); }
  const valider = () => {
    if (saisi === null) return;
    // Le seuil en vigueur, réécrit tel quel : rien à changer, et le refus éventuel n'a plus d'objet.
    if (saisi.trim() === texte) { setSaisi(null); onRenoncer(); } else if (onValider(saisi)) setSaisi(null);
  };
  return (
    <input type="text" inputMode="decimal" translate="no" value={saisi ?? texte} aria-label={`Seuil de la classe ${rang + 2}`} aria-invalid={refuse ? true : undefined} aria-describedby={refuse}
      data-gd-seuil={rang} onChange={(e) => setSaisi(e.target.value)} onBlur={valider} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } }} />
  );
}

/** Couleur d'une classe ; un choix va de l'ouverture à la fermeture du sélecteur (événement `change` du navigateur). */
function ChampCouleur({ couleur, rang, onCouleur }: { couleur: string; rang: number; onCouleur(c: string, geste: string): void }) {
  const champ = useRef<HTMLInputElement>(null), choix = useRef(0);
  useEffect(() => {
    const e = champ.current!, fini = () => { choix.current++; };
    e.addEventListener("change", fini);
    return () => e.removeEventListener("change", fini);
  }, []);
  return <input ref={champ} type="color" value={couleur} aria-label={`Couleur de la classe ${rang + 1}`} data-gd-couleur-classe={rang} onChange={(e) => onCouleur(e.target.value, `couleur:${rang}:${choix.current}`)} />;
}

interface ReglagesClasses {
  cle: string; valeurs: readonly ValeurIndicateur[]; indicateurId: string; reglage: ReglageClasses | undefined;
  /** `geste` : deux changements successifs du même geste (couleur que l'on fait glisser) ne comptent que pour un. */
  onReglage(r: ReglageClasses | undefined, geste?: string): void;
  /** Dernier réglage à ramener ; absent quand l'écran a déjà son bouton « Annuler ». */
  onAnnuler?: (() => void) | null;
}

/**
 * Section « Classes et couleurs » d'un indicateur coloré (D-GD-62), pliée par défaut ; la même dans l'onglet Couches et
 * dans les propriétés d'un calque d'une étude. Méthode, nombre de classes, palette, seuils et couleur par classe ; un
 * seuil impossible est refusé avec ses bornes et la carte garde le dernier réglage valable. Pliée, elle ne calcule que
 * les couleurs de son titre.
 */
export function ClassesCouleurs(p: ReglagesClasses) {
  const [ouverte, setOuverte] = useState(false);
  const signature = canonique(p.reglage ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `signature` dit le contenu du réglage, relu à chaque rendu.
  const calcul = useMemo(() => classesDuReglage(p.valeurs, p.indicateurId, p.reglage), [p.valeurs, p.indicateurId, signature]);
  if (!calcul) return null;
  return (
    <details className="gd-classes" data-gd-classes={p.cle} data-gd-classes-etat={`${calcul.methode}:${calcul.seuils.length + 1}:${calcul.palette}`} onToggle={(e) => setOuverte(e.currentTarget.open)}>
      <summary><IconeTabler nom="palette" /><span>Classes et couleurs</span><Rampe couleurs={calcul.couleurs} /><IconeTabler nom="chevron-down" /></summary>
      {ouverte && <Reglages {...p} calcul={calcul} signature={signature} />}
    </details>
  );
}

function Reglages(p: ReglagesClasses & { calcul: ClassesCalculees; signature: string }) {
  const id = useId();
  const [refus, setRefus] = useState<{ rang: number; texte: string } | null>(null);
  // Un réglage changé ailleurs (Annuler de l'étude, autre indicateur) efface aussi le refus.
  const reglageLu = `${p.indicateurId}:${p.signature}`;
  const [reglageVu, setReglageVu] = useState(reglageLu);
  if (reglageVu !== reglageLu) { setReglageVu(reglageLu); setRefus(null); }
  const { calcul } = p;
  const r = reglagePour(p.reglage, p.indicateurId);
  const { seuils, couleurs } = calcul;
  const n = seuils.length + 1;
  const presentes = p.valeurs.flatMap((v) => (v.valeur === null ? [] : [v.valeur]));
  const decimales = decimalesSeuils(seuils, presentes);
  const ecrit = (x: number) => formatNombre(x, decimales, langueNombres());
  const effectifs = new Map<number | "absente", number>();
  for (const v of p.valeurs) { const k = classer(v, seuils); effectifs.set(k, (effectifs.get(k) ?? 0) + 1); }
  const appliquer = (suivant: ReglageClasses | undefined, geste?: string) => { setRefus(null); p.onReglage(suivant, geste); };
  const { plus, moins } = useMemo(() => {
    const x = reglagePour(p.reglage, p.indicateurId);
    return { plus: changerNombre(p.valeurs, p.indicateurId, x, 1), moins: changerNombre(p.valeurs, p.indicateurId, x, -1) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `signature` dit le contenu du réglage.
  }, [p.valeurs, p.indicateurId, p.signature]);
  const saisirSeuil = (rang: number, saisi: string): boolean => {
    const valeur = nombreSaisiDans(saisi, langueNombres());
    if (valeur === null) { setRefus({ rang, texte: "Un nombre est attendu. Le dernier réglage valable est gardé." }); return false; }
    const suite = changerSeuil(p.valeurs, p.indicateurId, r, seuils, rang, valeur);
    if (!suite) return false;
    // Phrase écrite en français : la traduction en convertit les nombres, à l'inverse des champs (`translate="no"`).
    const borne = (x: number) => formatNombre(x, decimalesRefus(suite.ok ? [0, 0] : suite.entre, valeur, decimales));
    if (!suite.ok) { setRefus({ rang, texte: `Ce seuil doit rester entre ${borne(suite.entre[0])} et ${borne(suite.entre[1])}. Le dernier réglage valable est gardé.` }); return false; }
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
    <>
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
              <ChampCouleur couleur={c} rang={i} onCouleur={(x, geste) => appliquer(changerCouleur(r, couleurs, i, x), geste)} />
              <span>{i === 0 ? "Moins de" : "À partir de"}</span>
              {i === 0 ? <span className="gd-seuil-lu" translate="no">{ecrit(seuils[0]!)}</span>
                : <ChampSeuil rang={i - 1} texte={ecrit(seuils[i - 1]!)} refuse={refus?.rang === i - 1 ? `${id}-refus` : undefined} onValider={(t) => saisirSeuil(i - 1, t)} onRenoncer={() => setRefus(null)} />}
              <span className="gd-discret" translate="no">({effectifs.get(i) ?? 0})</span>
            </li>
          ))}
          <li className="gd-seuil-absente"><span className="gd-pastille" style={{ background: PASTILLE_ABSENTE }} /><span>Valeur absente</span><span className="gd-discret" translate="no">({effectifs.get("absente") ?? 0})</span></li>
        </ul>
        {refus && <p id={`${id}-refus`} className="gd-alerte" role="alert" data-gd-seuil-refuse>{refus.texte}</p>}
      </fieldset>
      {p.onAnnuler !== undefined && <button type="button" className="gd-action-style" disabled={!p.onAnnuler} onClick={() => { setRefus(null); p.onAnnuler?.(); }} data-gd-classes-annuler><IconeTabler nom="arrow-back-up" />Annuler le dernier réglage</button>}
      <button type="button" className="gd-action-style" disabled={!p.reglage} onClick={() => appliquer(undefined)} data-gd-classes-origine><IconeTabler nom="rotate-clockwise" />Revenir aux réglages d'origine</button>
      <p className="gd-discret">Palettes ColorBrewer, Cynthia Brewer, licence Apache 2.0.</p>
    </>
  );
}
