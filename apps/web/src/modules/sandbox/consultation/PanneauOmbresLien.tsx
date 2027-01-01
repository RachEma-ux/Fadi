/**
 * Ombres d'un lien de consultation (EXT-287) : la personne choisit la date et l'heure, ou rejoue la journée, dans sa seule
 * vue. Rien n'est enregistré ; ni la latitude, ni le nord, ni la place du soleil ne sont écrits à l'écran.
 */
import { anneesProposees, dateDuRang, heuresSoleilLeve, instantSolaireCivil, positionSoleil, rangDuJour, type InstantOmbres, type OmbresDuLien, type TableFuseauSolaire } from "@parcours/sandbox-planche-model";
import { useEffect, useMemo, useRef, useState } from "react";
import { LOCALE } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import type { VuePlanche } from "../planche/vue-planche";

/** Une image toutes les 250 ms : une journée d'été se rejoue en un quart de minute. */
const CADENCE = 250;
const MOTIFS: Record<"nord" | "pole" | "fuseau", CleMessage> = { nord: "consultation.ombres.sans-nord", pole: "consultation.ombres.pole", fuseau: "consultation.ombres.sans-fuseau" };
const deux = (n: number) => String(n).padStart(2, "0");
const texteHeure = (h: number) => { const m = Math.round(h * 60); return `${deux(Math.floor(m / 60))}:${deux(m % 60)}`; };
const jourEcrit = (annee: number, jour: number) => new Date(Date.UTC(annee, 0, jour)).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const aujourdhui = (): InstantOmbres => { const d = new Date(), annee = d.getFullYear(); return { annee, jour: rangDuJour(annee, d.getMonth() + 1, d.getDate()), heure: 12 }; };
const mouvementReduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface ProprietesPanneauOmbres {
  readonly ombres: OmbresDuLien;
  readonly vue: VuePlanche;
  readonly lireFuseau: (zone: string, annee: number) => Promise<TableFuseauSolaire | null>;
  /** Le panneau vient d'être réduit ou agrandi. */
  readonly onTaille: () => void;
  readonly onFermer: () => void;
}

export function PanneauOmbresLien({ ombres, vue, lireFuseau, onTaille, onFermer }: ProprietesPanneauOmbres) {
  if (ombres.etat === "non-evalue")
    return (
      <section className="consultation-ombres" aria-label={t("consultation.ombres.titre")} data-consultation-ombres="non-evalue">
        <Entete onFermer={onFermer} />
        <p className="consultation-ombres-avis"><strong>{t("consultation.ombres.non-evalue")}</strong></p>
        <p>{t(MOTIFS[ombres.motif])}</p>
      </section>
    );
  return <Reglages ombres={ombres} vue={vue} lireFuseau={lireFuseau} onTaille={onTaille} onFermer={onFermer} />;
}

function Entete({ onFermer, onReduire }: { readonly onFermer: () => void; readonly onReduire?: () => void }) {
  return (
    <header>
      <h2><Pictogramme picto={{ nom: "sun", source: "tabler", teinte: "camera" }} />{t("consultation.ombres.titre")}</h2>
      {onReduire && <Bouton picto="chevron-up" libelle="consultation.ombres.reduire" onClick={onReduire} cle="reduire" />}
      <Bouton picto="x" libelle="consultation.ombres.fermer" onClick={onFermer} cle="fermer" />
    </header>
  );
}

function Bouton({ picto, libelle, onClick, cle }: { readonly picto: string; readonly libelle: CleMessage; readonly onClick: () => void; readonly cle: string }) {
  return (
    <button type="button" className="est-icone" title={t(libelle)} aria-label={t(libelle)} onClick={onClick} data-consultation-ombres-commande={cle}>
      <Pictogramme picto={{ nom: picto, source: "tabler", teinte: "camera" }} />
    </button>
  );
}

function Reglages({ ombres, vue, lireFuseau, onTaille, onFermer }: ProprietesPanneauOmbres & { readonly ombres: Extract<OmbresDuLien, { etat: "pret" }> }) {
  const { emplacement, heures } = ombres;
  const [instant, setInstant] = useState<InstantOmbres>(() => heures[0] ?? aujourdhui());
  const [reduit, setReduit] = useState(false);
  const [rejeu, setRejeu] = useState(false);
  const [lue, setLue] = useState<{ readonly annee: number; readonly table: TableFuseauSolaire | null } | null>(null);
  const [essai, setEssai] = useState(0);
  const champ = useRef<HTMLInputElement | null>(null);
  const { annee, jour, heure } = instant, date = useMemo(() => dateDuRang(annee, jour), [annee, jour]);
  const zone = emplacement.fuseau ?? null;
  const pasAPas = useMemo(mouvementReduit, []);
  const bornes = useMemo(() => anneesProposees(heures, new Date().getFullYear()), [heures]);

  useEffect(() => {
    if (!zone) return;
    let annule = false;
    setLue(null);
    void lireFuseau(zone, annee).then((table) => { if (!annule) setLue({ annee, table }); });
    return () => { annule = true; };
  }, [zone, annee, essai, lireFuseau]);

  const table = lue?.annee === annee ? lue.table : null;
  const attente = zone !== null && table === null;
  const decalageA = useMemo(() => (table ? (h: number) => instantSolaireCivil(table, annee, date.mois, date.jour, h)?.minutes ?? null : undefined), [table, annee, date]);
  const decalage = decalageA ? decalageA(heure) : null;
  const inconnue = attente || (decalageA !== undefined && decalage === null);
  const leve = !inconnue && positionSoleil({ annee, ...date, heure, decalageMinutes: decalage, latitude: emplacement.latitude, longitude: emplacement.longitude }).hauteur > 0;
  const levees = useMemo(() => (attente ? [] : heuresSoleilLeve(emplacement, annee, date, decalageA)), [attente, emplacement, annee, date, decalageA]);

  // Ombres montrées ou cachées : le modèle est refait ; entre deux heures du jour, seul le soleil bouge.
  const montrees = useRef(false);
  useEffect(() => {
    const soleil = { annee, jour, heure, decalage };
    if (leve && montrees.current) return vue.deplacerSoleil(soleil);
    if (leve === montrees.current) return;
    montrees.current = leve;
    vue.majOptions(leve ? { ...soleil, ombres: true, latitude: emplacement.latitude, longitude: emplacement.longitude, nord: emplacement.nord } : { ombres: false });
  }, [vue, emplacement, annee, jour, heure, decalage, leve]);
  useEffect(() => () => { if (montrees.current) vue.majOptions({ ombres: false }); montrees.current = false; }, [vue]);

  useEffect(() => {
    if (!rejeu) return;
    const suivante = levees.find((h) => h > heure);
    if (suivante === undefined) return setRejeu(false);
    const minuterie = setTimeout(() => setInstant((i) => ({ ...i, heure: suivante })), CADENCE);
    return () => clearTimeout(minuterie);
  }, [rejeu, heure, levees]);

  const monte = useRef(false);
  useEffect(() => { if (monte.current) onTaille(); monte.current = true; }, [reduit, onTaille]);

  const choisir = (i: Partial<InstantOmbres>) => { setRejeu(false); setInstant((a) => ({ ...a, ...i })); };
  const basculer = () => {
    if (rejeu) return setRejeu(false);
    if (!levees.length) return;
    // À la fin du jour, ou la nuit, le rejeu repart du lever.
    if (heure < levees[0]! || heure >= levees.at(-1)!) setInstant((i) => ({ ...i, heure: levees[0]! }));
    setRejeu(true);
  };
  const curseur = <input type="range" min={0} max={23.75} step={0.25} value={Math.min(23.75, heure)} aria-label={t(zone ? "consultation.ombres.heure-legale" : "consultation.ombres.heure-solaire")} aria-valuetext={texteHeure(heure)} onChange={(e) => choisir({ heure: Number(e.target.value) })} data-consultation-ombres-heure={heure} />;
  const lecture = (texte: boolean) => <button type="button" className="est-principal" disabled={!levees.length} aria-label={t(rejeu ? "consultation.ombres.pause" : "consultation.ombres.rejouer")} title={t(rejeu ? "consultation.ombres.pause" : "consultation.ombres.rejouer")} onClick={basculer} data-consultation-ombres-commande="rejouer">
    <Pictogramme picto={{ nom: rejeu ? "player-pause" : "player-play", source: "tabler", teinte: "camera" }} />{texte && <span>{t(rejeu ? "consultation.ombres.pause" : "consultation.ombres.rejouer")}</span>}
  </button>;
  const etat = attente
    ? lue ? <p role="alert">{t("consultation.ombres.non-lue")} <button type="button" className="est-lien" onClick={() => setEssai((n) => n + 1)}>{t("consultation.ombres.reessayer")}</button></p> : <p role="status">{t("consultation.ombres.lecture")}</p>
    : inconnue ? <p role="status"><strong>{t("consultation.ombres.non-evalue")}</strong> {t("consultation.ombres.heure-changee")}</p>
    : leve ? null : <p role="status">{t("consultation.ombres.couche")}</p>;
  const donnees = { "data-consultation-ombres": attente ? "attente" : inconnue ? "non-evalue" : leve ? "montrees" : "nuit" };

  if (reduit)
    return (
      <section className="consultation-ombres est-reduit" aria-label={t("consultation.ombres.titre")} {...donnees}>
        {!pasAPas && lecture(false)}
        <output>{texteHeure(heure)}</output>
        {curseur}
        <Bouton picto="chevron-down" libelle="consultation.ombres.agrandir" onClick={() => setReduit(false)} cle="agrandir" />
        <Bouton picto="x" libelle="consultation.ombres.fermer" onClick={onFermer} cle="fermer" />
      </section>
    );
  const jours = [...new Set(heures.map((h) => `${h.annee}:${h.jour}`))];
  return (
    <section className="consultation-ombres" aria-label={t("consultation.ombres.titre")} {...donnees}>
      <Entete onFermer={onFermer} onReduire={() => setReduit(true)} />
      <div className="consultation-ombres-instant">
      <label className="consultation-ombres-ligne">
        {t("consultation.ombres.date")}
        {/* Le champ du navigateur écrit la date dans la langue de l'appareil : elle est réécrite dans celle de l'écran. */}
        <span className="consultation-ombres-date">
          <span aria-hidden data-consultation-ombres-jour>{jourEcrit(annee, jour)}</span>
          <input
            ref={champ}
            type="date"
            required
            min={`${bornes.min}-01-01`}
            max={`${bornes.max}-12-31`}
            value={`${annee}-${deux(date.mois)}-${deux(date.jour)}`}
            onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* le champ garde sa saisie au clavier */ } }}
            onChange={(e) => {
              const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.target.value), a = Number(m?.[1]);
              if (m && a >= bornes.min && a <= bornes.max) choisir({ annee: a, jour: rangDuJour(a, Number(m[2]), Number(m[3])) });
            }}
            data-consultation-ombres-date
          />
        </span>
      </label>
      <div className="consultation-ombres-ligne"><span>{t(zone ? "consultation.ombres.heure-legale" : "consultation.ombres.heure-solaire")}</span><output>{texteHeure(heure)}</output></div>
      </div>
      <div className="consultation-ombres-course">
      {curseur}
      <div className="consultation-ombres-graduations" aria-hidden><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
      {pasAPas
        ? <div className="consultation-ombres-pas">
            <button type="button" disabled={heure < 1} onClick={() => choisir({ heure: heure - 1 })} data-consultation-ombres-commande="avant">{t("consultation.ombres.avant")}</button>
            <button type="button" disabled={heure > 22.75} onClick={() => choisir({ heure: heure + 1 })} data-consultation-ombres-commande="apres">{t("consultation.ombres.apres")}</button>
          </div>
        : lecture(true)}
      </div>
      {etat}
      {jours.length > 0 && <div className="consultation-ombres-figees">
        <h3>{t("consultation.ombres.figees")}</h3>
        {jours.map((cle) => {
          const duJour = heures.filter((h) => `${h.annee}:${h.jour}` === cle);
          return <div key={cle}>
            <p>{jourEcrit(duJour[0]!.annee, duJour[0]!.jour)}</p>
            <div>{duJour.map((h) => <button key={h.heure} type="button" aria-pressed={h.annee === annee && h.jour === jour && Math.abs(h.heure - heure) < 1 / 120} onClick={() => choisir(h)} data-consultation-ombres-figee={texteHeure(h.heure)}>{texteHeure(h.heure)}</button>)}</div>
          </div>;
        })}
      </div>}
      <details open={window.innerWidth > 700}>
        <summary>{t("consultation.ombres.aide")}</summary>
        <p>{t("consultation.ombres.aide.vue")}</p>
        <p>{t("consultation.ombres.aide.calcul")}</p>
      </details>
    </section>
  );
}
