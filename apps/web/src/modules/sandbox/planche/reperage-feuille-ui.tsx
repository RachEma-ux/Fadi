/**
 * (C2, volet D, D4c) Repérage sur la feuille : points coordonnés et leur tableau, carroyage, notes repérées et légende,
 * surfaces hachurées, symboles du gabarit et flèches de principe (maquette c2-d4c-coordonnees-notes-surfaces.png).
 * Interface seulement : les opérations sont celles du modèle (`feuilles.ts`), passées par la Planche.
 */
import { useEffect, useState } from "react";
import { aireSurfaceFenetre, pasCarroyage, positionPointCoordonne, traitsSymbole } from "@parcours/sandbox-planche-model";
import type { Feuille, FenetreVue, FenetreComposee, Id, ModificationFenetre, MotifHachure, NoteProjet, SymboleGabarit, Modele } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { NomProjet, OptionNom } from "./nom-projet";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const deux = (v: number): string => v.toFixed(2).replace(".", separateur());
const trois = (v: number): string => v.toFixed(3).replace(".", separateur());

export type ModeReperage = "point" | "note" | "surface" | "symbole" | "fleche" | "tableau";
export interface EtatReperage {
  readonly mode: ModeReperage;
  readonly fenetre: string | null;
}
type P2 = { readonly x: number; readonly y: number };
type P3 = { readonly x: number; readonly y: number; readonly z: number };
export interface ActionsReperage {
  readonly changerMode: (e: EtatReperage | null) => void;
  readonly poserPoint: (fenetre: string, p: P3, sommet: Id) => void;
  readonly retirerPoint: (numero: number) => void;
  readonly poserTableau: (x: number, y: number, systeme: "local" | "projete") => void;
  readonly retirerTableau: () => void;
  readonly exporterCsv: (systeme: "local" | "projete") => void;
  readonly definirNote: (v: { readonly code: string; readonly texte: string; readonly lot: string; readonly article?: string }, id?: Id) => void;
  readonly retirerNote: (id: Id) => void;
  readonly poserNote: (fenetre: string, note: Id, p: P3) => void;
  readonly retirerNotePosee: (fenetre: string, id: string) => void;
  readonly ajouterSurface: (fenetre: string, contour: readonly P2[], legende: string, motif?: Id) => void;
  readonly modifierSurface: (fenetre: string, id: string, v: { readonly legende?: string; readonly motif?: Id | null } | null) => void;
  readonly poserSymbole: (v: { readonly nom: string; readonly x: number; readonly y: number; readonly rotation: number; readonly taille: number; readonly fenetre?: string }) => void;
  readonly poserSymboleLie: (fenetre: string, v: { readonly nom: string; readonly x: number; readonly y: number; readonly rotation: number; readonly taille: number }, tailleReelle: boolean) => void;
  readonly modifierSymbole: (id: string, v: { readonly rotation?: number; readonly taille?: number } | null) => void;
  readonly ajouterFleche: (points: readonly P2[]) => void;
  readonly retirerFleche: (id: string) => void;
}
export interface DonneesReperage {
  readonly notes: readonly NoteProjet[];
  /** Note proposée d'office pour l'objet sélectionné (sa matière ou son type de mur), sinon null. */
  readonly noteProposee: Id | null;
  readonly symboles: readonly SymboleGabarit[];
  readonly motifs: readonly MotifHachure[];
  /** Système du point de base déclaré (ex. « EPSG:2056 »), sinon null. */
  readonly systeme: string | null;
}

/** État de saisie d'un mode de repérage (note choisie, contour ou flèche en cours, symbole choisi). */
export function useSaisieReperage(etat: EtatReperage | null, donnees: DonneesReperage, detailActif: string | null) {
  const [note, setNote] = useState<Id | null>(null);
  const [points, setPoints] = useState<readonly P2[]>([]);
  const [legende, setLegende] = useState("");
  const [motif, setMotif] = useState<Id | "">("");
  const [symbole, setSymbole] = useState<string>("");
  const [lierAuDetail, setLierAuDetail] = useState(false);
  const [horsDetail, setHorsDetail] = useState(false);
  useEffect(() => {
    setLierAuDetail(false);
    setHorsDetail(false);
  }, [etat?.mode, detailActif]);
  const [systeme, setSysteme] = useState<"local" | "projete">("local");
  useEffect(() => setPoints([]), [etat?.mode, etat?.fenetre]);
  useEffect(() => {
    if (etat?.mode === "note") setNote(donnees.noteProposee ?? donnees.notes[0]?.id ?? null);
  }, [etat?.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Un symbole aux éléments non lus n'est pas posable : le choix par défaut est le premier symbole lu en entier.
  const symboleChoisi = donnees.symboles.find((s) => s.nom === symbole) ?? donnees.symboles.find((s) => traitsSymbole(s.svg).ignores === 0) ?? donnees.symboles[0] ?? null;
  return { note, setNote, points, setPoints, legende, setLegende, motif, setMotif, symboleChoisi, setSymbole, systeme, setSysteme, detailActif, lierAuDetail, setLierAuDetail, horsDetail, setHorsDetail };
}
export type SaisieReperage = ReturnType<typeof useSaisieReperage>;

/** Point de la vue (m) sous un point du papier (mm), dans la fenêtre donnée ; null sans repère. */
export const versVue = (wc: FenetreComposee | undefined, x: number, y: number): P2 | null =>
  wc?.repere ? { x: Math.round((wc.repere.x0 + (x - wc.x) / wc.repere.k) * 1000) / 1000, y: Math.round((wc.repere.y1 - (y - wc.y) / wc.repere.k) * 1000) / 1000 } : null;

/** Toucher sur l'aperçu (mm papier) dans un mode de repérage ; retourne true si le toucher est consommé. */
export function toucherReperage(etat: EtatReperage, s: SaisieReperage, actions: ActionsReperage, fenetres: readonly FenetreComposee[], x: number, y: number): boolean {
  const arrondi = (v: number) => Math.round(v * 10) / 10;
  if (etat.mode === "tableau") {
    actions.poserTableau(arrondi(x), arrondi(y), s.systeme);
    actions.changerMode(null);
    return true;
  }
  if (etat.mode === "fleche") {
    s.setPoints([...s.points, { x: arrondi(x), y: arrondi(y) }]);
    return true;
  }
  if (etat.mode === "symbole") {
    const sym = s.symboleChoisi;
    if (!sym) return true;
    if (s.lierAuDetail) {
      const detail = fenetres.find((f) => f.id === s.detailActif);
      // Ne jamais rabattre un clic lié sur une pose papier ou sur une fenêtre superposée.
      if (!detail || !(x >= detail.x && x <= detail.x + detail.largeur && y >= detail.y && y <= detail.y + detail.hauteur)) {
        s.setHorsDetail(true);
        return true;
      }
      s.setHorsDetail(false);
      actions.poserSymboleLie(detail.id, { nom: sym.nom, x, y, rotation: 0, taille: sym.taille }, sym.reel === true);
      return true;
    }
    // Un symbole en mètres réels prend l'échelle de la fenêtre touchée (sinon la taille reste en mm papier).
    const touchee = fenetres.find((f) => x >= f.x && x <= f.x + f.largeur && y >= f.y && y <= f.y + f.hauteur);
    actions.poserSymbole({ nom: sym.nom, x: arrondi(x), y: arrondi(y), rotation: 0, taille: sym.taille, ...(sym.reel && touchee ? { fenetre: touchee.id } : {}) });
    return true;
  }
  if (etat.mode === "surface") {
    // Accrochage : un toucher à moins de 2 mm d'un sommet projeté prend ce sommet.
    const wc = fenetres.find((f) => f.id === etat.fenetre);
    const proche = (wc?.sommets ?? []).map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) })).sort((a, b) => a.d - b.d)[0];
    const q = proche && proche.d <= 2 ? versVue(wc, proche.q.x, proche.q.y) : versVue(wc, x, y);
    if (q) s.setPoints([...s.points, q]);
    return true;
  }
  // Points et notes : seulement sur un sommet (accroches).
  return etat.mode === "point" || etat.mode === "note";
}

/** Barre d'aide du mode de repérage en cours, sous l'aperçu. */
export function AideReperage({ etat, s, donnees, actions }: { etat: EtatReperage; s: SaisieReperage; donnees: DonneesReperage; actions: ActionsReperage }) {
  const terminer = (
    <button type="button" onClick={() => actions.changerMode(null)} data-planche-reperage-terminer>
      {t("planche.feuilles.cotation.terminer")}
    </button>
  );
  const optionSymbole = (x: SymboleGabarit) => {
    const nonLus = traitsSymbole(x.svg).ignores;
    return (
      <option key={x.nom} value={x.nom} disabled={nonLus > 0} data-planche-reperage-non-lus={nonLus}>
        {`${x.nom} · ${x.reel ? t("planche.feuilles.reperage.taille-reelle", { t: deux(x.taille) }) : t("planche.feuilles.reperage.taille-papier", { t: deux(x.taille) })}${nonLus > 0 ? ` · ${t("planche.feuilles.reperage.symbole-incomplet", { n: String(nonLus) })}` : ""}`}
      </option>
    );
  };
  const detailsTypes = donnees.symboles.filter((x) => x.categorie === "detail-type");
  return (
    <div className="inspecteur-aide planche-feuilles-reperage-aide" data-planche-reperage={etat.mode} data-planche-reperage-points={s.points.length}>
      {etat.mode === "point" && <span>{t("planche.feuilles.reperage.aide.point")}</span>}
      {etat.mode === "tableau" && <span>{t("planche.feuilles.reperage.aide.tableau")}</span>}
      {etat.mode === "note" &&
        (donnees.notes.length === 0 ? (
          <span>{t("planche.feuilles.reperage.aide.sans-note")}</span>
        ) : (
          <>
            <label>
              <span>{t("planche.feuilles.reperage.note")}</span>
              <select value={s.note ?? ""} onChange={(e) => s.setNote(e.target.value || null)} onKeyDown={arreter} data-planche-reperage-note>
                {donnees.notes.map((n) => (
                  <option key={n.id} value={n.id}>{`${n.code} · ${n.texte}${n.id === donnees.noteProposee ? ` (${t("planche.feuilles.reperage.proposee")})` : ""}`}</option>
                ))}
              </select>
            </label>
            <span>{t("planche.feuilles.reperage.aide.note")}</span>
          </>
        ))}
      {etat.mode === "surface" && (
        <>
          <label>
            <span>{t("planche.feuilles.reperage.legende")}</span>
            <input value={s.legende} onChange={(e) => s.setLegende(e.target.value)} onKeyDown={arreter} data-planche-reperage-legende />
          </label>
          <label>
            <span>{t("planche.feuilles.reperage.motif")}</span>
            <select value={s.motif} onChange={(e) => s.setMotif(e.target.value)} onKeyDown={arreter} data-planche-reperage-motif>
              <option value="">{t("planche.feuilles.reperage.motif-aucun")}</option>
              {donnees.motifs.map((m) => <OptionNom key={m.id} value={m.id}>{m.nom}</OptionNom>)}
            </select>
          </label>
          <span>{t("planche.feuilles.reperage.aide.surface", { n: String(s.points.length) })}</span>
          <button
            type="button"
            disabled={s.points.length < 3 || !s.legende.trim()}
            onClick={() => {
              if (!etat.fenetre) return;
              actions.ajouterSurface(etat.fenetre, s.points, s.legende.trim(), s.motif || undefined);
              s.setPoints([]);
            }}
            data-planche-reperage-fermer
          >
            {t("planche.feuilles.reperage.fermer")}
          </button>
        </>
      )}
      {(etat.mode === "symbole" || etat.mode === "fleche") && (
        <>
          <span className="planche-feuilles-puces">
            <button type="button" className="planche-feuilles-puce" aria-pressed={etat.mode === "symbole"} onClick={() => actions.changerMode({ ...etat, mode: "symbole" })} data-planche-reperage-genre="symbole">{t("planche.feuilles.reperage.symbole")}</button>
            <button type="button" className="planche-feuilles-puce" aria-pressed={etat.mode === "fleche"} onClick={() => actions.changerMode({ ...etat, mode: "fleche" })} data-planche-reperage-genre="fleche">{t("planche.feuilles.reperage.fleche")}</button>
          </span>
          {etat.mode === "symbole" &&
            (donnees.symboles.length === 0 ? (
              <span data-planche-reperage-sans-symbole>{t("planche.feuilles.reperage.aide.sans-symbole")}</span>
            ) : (
              <>
                <label>
                  <span>{t("planche.feuilles.reperage.bibliotheque")}</span>
                  <select value={s.symboleChoisi?.nom ?? ""} onChange={(e) => s.setSymbole(e.target.value)} onKeyDown={arreter} data-planche-reperage-symbole>
                    {donnees.symboles.filter((x) => x.categorie !== "detail-type").map(optionSymbole)}
                    {detailsTypes.length > 0 && (
                      <optgroup label={t("planche.feuilles.reperage.details-types")} data-planche-details-types>
                        {detailsTypes.map(optionSymbole)}
                      </optgroup>
                    )}
                  </select>
                </label>
                {s.detailActif && (
                  <label>
                    <span>{t("planche.feuilles.reperage.ancrage")}</span>
                    <select value={s.lierAuDetail ? "detail" : "papier"} onKeyDown={arreter} onChange={(e) => { s.setLierAuDetail(e.target.value === "detail"); s.setHorsDetail(false); }} data-planche-reperage-ancrage>
                      <option value="papier">{t("planche.feuilles.reperage.ancrage-papier")}</option>
                      <option value="detail">{t("planche.feuilles.reperage.ancrage-detail")}</option>
                    </select>
                  </label>
                )}
                <span role="status">{t(s.lierAuDetail
                  ? s.horsDetail ? "planche.feuilles.reperage.ancrage-hors-detail" : "planche.feuilles.reperage.aide.symbole-detail"
                  : "planche.feuilles.reperage.aide.symbole")}</span>
              </>
            ))}
          {etat.mode === "fleche" && (
            <>
              <span>{t("planche.feuilles.reperage.aide.fleche", { n: String(s.points.length) })}</span>
              <button
                type="button"
                disabled={s.points.length < 2}
                onClick={() => {
                  actions.ajouterFleche(s.points);
                  s.setPoints([]);
                }}
                data-planche-reperage-fleche-finir
              >
                {t("planche.feuilles.reperage.fleche-finir")}
              </button>
            </>
          )}
        </>
      )}
      {terminer}
    </div>
  );
}

/** Réglages de repérage d'une fenêtre : carroyage, système, points, notes posées, surfaces hachurées. */
export function ReperageFenetre({ w, modele, donnees, lecture, onModifier, actions }: { w: FenetreVue; modele: Modele | undefined | null; donnees: DonneesReperage; lecture: boolean; onModifier: (v: ModificationFenetre) => void; actions: ActionsReperage }) {
  const enPlan = !w.elevation && (w.nature === undefined || w.nature === "plan-etage");
  const motifDe = (id: Id | undefined) => donnees.motifs.find((m) => m.id === id);
  const noteDe = (id: Id) => donnees.notes.find((n) => n.id === id);
  return (
    <div className="planche-feuilles-etage planche-feuilles-reperage" data-planche-reperage-fenetre>
      <p className="planche-feuilles-section">{t("planche.feuilles.reperage.titre")}</p>
      {enPlan && (
        <div className="planche-feuilles-champ">
          <span>{t("planche.feuilles.reperage.carroyage")}</span>
          <button type="button" className="planche-feuilles-puce" aria-pressed={w.carroyage === true} disabled={lecture} onClick={() => onModifier({ carroyage: w.carroyage ? undefined : true })} data-planche-annotation="carroyage">
            {w.carroyage ? t("planche.feuilles.reperage.carroyage-pas", { pas: String(pasCarroyage(w.echelle)) }) : t("planche.feuilles.reperage.carroyage-non")}
          </button>
        </div>
      )}
      <p className="planche-feuilles-champ" data-planche-reperage-systeme={donnees.systeme ?? ""}>
        <span>{t("planche.feuilles.reperage.systeme")}</span>
        <span>{donnees.systeme ? t("planche.feuilles.reperage.point-de-base", { systeme: donnees.systeme }) : t("planche.feuilles.reperage.systeme-non-declare")}</span>
      </p>
      {(w.pointsCoordonnes?.length ?? 0) > 0 && (
        <ul className="planche-feuilles-reperage-liste" data-planche-reperage-liste-points={w.pointsCoordonnes!.length}>
          {w.pointsCoordonnes!.map((p) => {
            const q = modele ? positionPointCoordonne(modele, p) : p.sommet === undefined ? p.p : null;
            return <li key={p.numero}>
              <b translate="no">{`P${p.numero}`}</b> <span>{q ? `${trois(q.x)} ; ${trois(q.y)} ; ${trois(q.z)}` : t("planche.feuilles.coupe.non-evaluee")}</span>
              <button type="button" disabled={lecture} onClick={() => actions.retirerPoint(p.numero)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-reperage-retirer-point={p.numero}>×</button>
            </li>;
          })}
        </ul>
      )}
      {(w.notes?.length ?? 0) > 0 && (
        <ul className="planche-feuilles-reperage-liste" data-planche-reperage-liste-notes={w.notes!.length}>
          {w.notes!.map((n) => (
            <li key={n.id}>
              <b translate="no">{noteDe(n.note)?.code ?? "?"}</b> <span>{noteDe(n.note)?.texte ?? ""}</span>
              <button type="button" disabled={lecture} onClick={() => actions.retirerNotePosee(w.id, n.id)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-reperage-retirer-note={n.id}>×</button>
            </li>
          ))}
        </ul>
      )}
      <p className="planche-feuilles-section">{t("planche.feuilles.reperage.surfaces")}</p>
      {(w.surfaces?.length ?? 0) > 0 ? (
        <table className="planche-feuilles-files" data-planche-surfaces={w.surfaces!.length}>
          <thead>
            <tr>
              <th>{t("planche.feuilles.reperage.surface")}</th>
              <th>{t("planche.feuilles.reperage.motif")}</th>
              <th>{t("planche.feuilles.reperage.aire")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {w.surfaces!.map((s) => (
              <tr key={s.id} data-planche-surface={s.id}>
                <td>
                  <input defaultValue={s.legende} disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.legende && actions.modifierSurface(w.id, s.id, { legende: e.target.value.trim() })} aria-label={t("planche.feuilles.reperage.legende")} data-planche-surface-legende />
                </td>
                <td>
                  <select value={s.motif ?? ""} disabled={lecture} onKeyDown={arreter} onChange={(e) => actions.modifierSurface(w.id, s.id, { motif: e.target.value || null })} aria-label={t("planche.feuilles.reperage.motif")} data-planche-surface-motif>
                    <option value="">{t("planche.feuilles.reperage.motif-aucun")}</option>
                    {donnees.motifs.map((m) => <OptionNom key={m.id} value={m.id}>{m.nom}</OptionNom>)}
                  </select>
                  {s.motif && !motifDe(s.motif) ? ` ${t("planche.feuilles.reperage.motif-absent")}` : ""}
                </td>
                <td data-planche-surface-aire>{`${deux(aireSurfaceFenetre(s.contour))} m²`}</td>
                <td>
                  <button type="button" disabled={lecture} onClick={() => actions.modifierSurface(w.id, s.id, null)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-surface-retirer>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p className="inspecteur-aide">{t("planche.feuilles.reperage.aide-surfaces")}</p>
    </div>
  );
}

/** Repérage de la feuille : tableau des points et export, notes du projet, symboles et flèches posés. */
export function ReperageFeuille({ feuille, modele, donnees, s, lecture, actions }: { feuille: Feuille; modele: Modele | null; donnees: DonneesReperage; s: SaisieReperage; lecture: boolean; actions: ActionsReperage }) {
  const nbPoints = feuille.fenetres.reduce((n, w) => n + (w.pointsCoordonnes?.length ?? 0), 0);
  const [nouvelle, setNouvelle] = useState({ code: "", texte: "", lot: "", article: "" });
  const ajouterNote = () => {
    if (!nouvelle.code.trim() || !nouvelle.texte.trim() || !nouvelle.lot.trim()) return;
    actions.definirNote({ code: nouvelle.code.trim(), texte: nouvelle.texte.trim(), lot: nouvelle.lot.trim(), ...(nouvelle.article.trim() ? { article: nouvelle.article.trim() } : {}) });
    setNouvelle({ code: "", texte: "", lot: "", article: "" });
  };
  void modele;
  return (
    <section className="planche-feuilles-reperage-feuille" data-planche-reperage-feuille>
      <h4>{t("planche.feuilles.reperage.titre-feuille")}</h4>
      <div className="planche-feuilles-motif" data-planche-reperage-tableau={feuille.tableauPoints?.systeme ?? ""}>
        <span>{t("planche.feuilles.reperage.points", { n: String(nbPoints) })}</span>
        <select value={s.systeme} disabled={lecture} onKeyDown={arreter} onChange={(e) => s.setSysteme(e.target.value as "local" | "projete")} aria-label={t("planche.feuilles.reperage.systeme")} data-planche-reperage-systeme-choix>
          <option value="local">{t("planche.feuilles.reperage.local")}</option>
          <option value="projete" disabled={!donnees.systeme}>{donnees.systeme ? t("planche.feuilles.reperage.projete", { systeme: donnees.systeme }) : t("planche.feuilles.reperage.projete-sans")}</option>
        </select>
        <button type="button" disabled={lecture || nbPoints === 0} onClick={() => actions.changerMode({ mode: "tableau", fenetre: null })} data-planche-reperage-placer-tableau>{t("planche.feuilles.reperage.placer-tableau")}</button>
        {feuille.tableauPoints && <button type="button" disabled={lecture} onClick={actions.retirerTableau} data-planche-reperage-retirer-tableau>{t("planche.feuilles.reperage.retirer-tableau")}</button>}
        <button type="button" disabled={nbPoints === 0} onClick={() => actions.exporterCsv(s.systeme)} data-planche-reperage-csv>{t("planche.feuilles.reperage.csv")}</button>
      </div>
      <details className="planche-feuilles-table" open={donnees.notes.length > 0 || undefined} data-planche-notes-projet={donnees.notes.length}>
        <summary>{t("planche.feuilles.reperage.notes-projet", { n: String(donnees.notes.length) })}</summary>
        <table>
          <thead>
            <tr>
              <th>{t("planche.feuilles.reperage.code")}</th>
              <th>{t("planche.feuilles.reperage.texte")}</th>
              <th>{t("planche.feuilles.reperage.lot")}</th>
              <th>{t("planche.feuilles.reperage.article")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {donnees.notes.map((n) => (
              <tr key={n.id} data-planche-note-projet={n.code}>
                <td translate="no">{n.code}</td>
                <td>{n.texte}</td>
                <td>{n.lot}</td>
                <td>{n.article ?? <i>{t("planche.feuilles.reperage.article-non-lie")}</i>}</td>
                <td>
                  <button type="button" disabled={lecture} onClick={() => actions.retirerNote(n.id)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-note-retirer={n.code}>×</button>
                </td>
              </tr>
            ))}
            <tr>
              {(["code", "texte", "lot", "article"] as const).map((c) => (
                <td key={c}>
                  <input value={nouvelle[c]} disabled={lecture} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") ajouterNote(); }} onChange={(e) => setNouvelle({ ...nouvelle, [c]: e.target.value })} aria-label={t(`planche.feuilles.reperage.${c}`)} data-planche-note-champ={c} />
                </td>
              ))}
              <td>
                <button type="button" disabled={lecture || !nouvelle.code.trim() || !nouvelle.texte.trim() || !nouvelle.lot.trim()} onClick={ajouterNote} data-planche-note-ajouter>{t("planche.feuilles.reperage.ajouter-note")}</button>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="inspecteur-aide">{t("planche.feuilles.reperage.aide-notes")}</p>
      </details>
      <div className="planche-feuilles-champ" data-planche-reperage-bibliotheque={donnees.symboles.length}>
        <span>{t("planche.feuilles.reperage.bibliotheque")}</span>
        <span>{donnees.symboles.length ? t("planche.feuilles.reperage.bibliotheque-gabarit", { n: String(donnees.symboles.length) }) : t("planche.feuilles.reperage.bibliotheque-vide")}</span>
      </div>
      {((feuille.symboles?.length ?? 0) > 0 || (feuille.fleches?.length ?? 0) > 0) && (
        <ul className="planche-feuilles-reperage-liste" data-planche-reperage-symboles={feuille.symboles?.length ?? 0} data-planche-reperage-fleches={feuille.fleches?.length ?? 0}>
          {(feuille.symboles ?? []).map((x) => (
            <li key={x.id} data-planche-symbole={x.nom}>
              <b><NomProjet>{x.nom}</NomProjet></b> <span data-planche-symbole-rotation={x.rotation}>{`${x.rotation}°`}</span>
              <button type="button" disabled={lecture} onClick={() => actions.modifierSymbole(x.id, { rotation: (x.rotation + 90) % 360 })} title={t("planche.feuilles.reperage.tourner")} aria-label={t("planche.feuilles.reperage.tourner")} data-planche-symbole-tourner>+90°</button>
              <button type="button" disabled={lecture} onClick={() => actions.modifierSymbole(x.id, null)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-symbole-retirer>×</button>
            </li>
          ))}
          {(feuille.fleches ?? []).map((f, i) => (
            <li key={f.id} data-planche-fleche={f.id}>
              <b>{t("planche.feuilles.reperage.fleche-n", { n: String(i + 1) })}</b> <span>{t("planche.feuilles.reperage.fleche-points", { n: String(f.points.length) })}</span>
              <button type="button" disabled={lecture} onClick={() => actions.retirerFleche(f.id)} aria-label={t("planche.feuilles.reperage.retirer")} data-planche-fleche-retirer>×</button>
            </li>
          ))}
        </ul>
      )}
      <p className="inspecteur-aide">{t("planche.feuilles.reperage.aide-symboles")}</p>
    </section>
  );
}
