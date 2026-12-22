/**
 * Panneau « Congé et chanfrein » (cas 4, lot C1, suite point 6 : D2-F1-001, D1-F2-035 ; maquettes
 * `cas-4/maquettes/c1-suite-6a-conge.png` et `c1-suite-6b-conge-2d.png`, point 43 validé par Roch le 29.11.2026).
 * Présentation seulement : l'aperçu est calculé par la Planche sans rien modifier ; « Appliquer » fait un seul pas.
 */
import { ChampNombre } from "./champ-nombre";
import { t, type CleMessage } from "../messages";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export interface SaisieConge {
  readonly genre: "conge" | "chanfrein";
  readonly rayon: string;
  readonly d1: string;
  readonly d2: string;
  readonly segments: number;
  readonly coins: "arrondi" | "onglet";
}

export interface ResumeConge3D {
  readonly choisies: number;
  readonly chaine: "fermee" | "ouverte" | "aucune";
  readonly coinsDeux: number;
  readonly coinsTrois: number;
  readonly rentrantes: number;
  readonly trouees: number;
  /** Nouvelles faces ; `null` si l'aperçu est refusé. */
  readonly nouvelles: number | null;
  readonly bandes: number;
  readonly coinsFaces: number;
}

export interface LigneAngle2D {
  readonly nom: string;
  readonly ouverture: number;
  readonly cotes: readonly [number, number];
  readonly etat: "ok" | "ne-tient-pas" | "lie" | "plat";
}

export interface PropsPanneauConge {
  readonly mode: "aucun" | "3d" | "2d";
  readonly saisie: SaisieConge;
  readonly resume3d: ResumeConge3D | null;
  readonly angles2d: readonly LigneAngle2D[] | null;
  readonly erreur: string | null;
  readonly possible: boolean;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onSaisie: (s: SaisieConge) => void;
  readonly onAppliquer: () => void;
  readonly onAnnuler: () => void;
}

/** Regroupe les angles de même ouverture et de même état (« A, B, C, F · 90° · ≥ 1,60 m »). */
function regrouper(lignes: readonly LigneAngle2D[]): { noms: string[]; ouverture: number; cotes: [number, number][]; etat: LigneAngle2D["etat"] }[] {
  const r: { noms: string[]; ouverture: number; cotes: [number, number][]; etat: LigneAngle2D["etat"] }[] = [];
  for (const l of lignes) {
    const g = r.find((x) => Math.abs(x.ouverture - l.ouverture) < 0.05 && x.etat === l.etat);
    if (g) {
      g.noms.push(l.nom);
      g.cotes.push([l.cotes[0], l.cotes[1]]);
    } else r.push({ noms: [l.nom], ouverture: l.ouverture, cotes: [[l.cotes[0], l.cotes[1]]], etat: l.etat });
  }
  return r;
}

export function PanneauConge(p: PropsPanneauConge) {
  if (p.mode === "aucun") return <div className="planche-controle planche-scinder" data-planche-conge="aucun"><p className="inspecteur-aide">{t("planche.conge.aucun")}</p></div>;
  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const s = p.saisie;
  const conge = s.genre === "conge";
  const champ = (cle: "rayon" | "d1" | "d2", actif: boolean) => (
    <ChampNombre
      value={actif ? s[cle] : "—"}
      inputMode="decimal"
      disabled={p.lecture || !actif}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter" && p.possible) p.onAppliquer();
        if (e.key === "Escape") p.onAnnuler();
      }}
      onChange={(e) => p.onSaisie({ ...s, [cle]: e.target.value })}
      data-planche-conge-saisie={cle}
    />
  );
  const bascule = <K extends "genre" | "coins">(cle: K, valeurs: readonly SaisieConge[K][], libelle: (v: SaisieConge[K]) => string) => (
    <span className="planche-conge-bascule">
      {valeurs.map((v) => (
        <button key={String(v)} type="button" className={s[cle] === v ? "est-principal" : undefined} aria-pressed={s[cle] === v} disabled={p.lecture} onClick={() => p.onSaisie({ ...s, [cle]: v })} data-planche-conge-choix={`${cle}-${String(v)}`}>
          {libelle(v)}
        </button>
      ))}
    </span>
  );
  const r = p.resume3d;
  const etatTexte = (e: LigneAngle2D["etat"]) => (e === "ok" ? t(`planche.conge.etat.ok.${s.genre}`) : t(`planche.conge.etat.${e}` as CleMessage));
  const cotesTexte = (cs: [number, number][]) => {
    const memes = cs.every((c) => Math.abs(c[0] - cs[0]![0]) < 1e-6 && Math.abs(c[1] - cs[0]![1]) < 1e-6);
    return memes ? `${n(cs[0]![0])} · ${n(cs[0]![1])} m` : `≥ ${n(Math.min(...cs.flat()))} m`;
  };
  return (
    <div className="planche-controle planche-scinder planche-conge" data-planche-conge={p.mode} data-etat={p.possible ? "pret" : "refuse"}>
      <p className="inspecteur-aide">{t(p.mode === "3d" ? "planche.conge.intro.3d" : "planche.conge.intro.2d")}</p>
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.conge.reglages")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{t("planche.conge.genre")}</td>
            <td>{bascule("genre", ["conge", "chanfrein"] as const, (v) => t(`planche.conge.genre.${v}`))}</td>
          </tr>
          <tr className={conge ? "sel" : undefined}>
            <td className={conge ? undefined : "planche-conge-inactif"}>{t("planche.conge.rayon")}</td>
            <td className="planche-reduire-saisie">{champ("rayon", conge)} m</td>
          </tr>
          <tr className={conge ? undefined : "sel"}>
            <td className={conge ? "planche-conge-inactif" : undefined}>{t("planche.conge.distances")}</td>
            <td className="planche-reduire-saisie">
              {champ("d1", !conge)} {t("planche.conge.et")} {champ("d2", !conge)} m
            </td>
          </tr>
          <tr>
            <td>{t("planche.conge.segments")}</td>
            <td data-planche-conge-segments={s.segments}>
              <b>{s.segments}</b> <span className="planche-volume-indicatif">{t("planche.conge.segments-vue")}</span>
            </td>
          </tr>
          {p.mode === "3d" && (
            <tr>
              <td>{t("planche.conge.coins")}</td>
              <td>{bascule("coins", ["arrondi", "onglet"] as const, (v) => t(`planche.conge.coins.${v}`))}</td>
            </tr>
          )}
        </tbody>
      </table>
      {p.mode === "3d" && r && (
        <table className="planche-scinder-table" data-planche-conge-resume>
          <thead>
            <tr>
              <th colSpan={2}>{t("planche.conge.aretes")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("planche.conge.choisies")}</td>
              <td data-planche-conge-choisies={r.choisies} data-chaine={r.chaine}>{t(`planche.conge.chaine.${r.chaine}`, { n: String(r.choisies) })}</td>
            </tr>
            <tr>
              <td>{t("planche.conge.coins")}</td>
              <td data-planche-conge-coins={r.coinsTrois} data-deux={r.coinsDeux}>
                {t("planche.conge.coins.valeur", { n: String(r.coinsTrois), raccord: t(`planche.conge.coins.${s.coins}`) })}
                {r.coinsDeux > 0 && <> · {t("planche.conge.coins.deux", { n: String(r.coinsDeux) })}</>}
              </td>
            </tr>
            <tr>
              <td>{t("planche.conge.rentrantes")}</td>
              <td data-planche-conge-rentrantes={r.rentrantes}>
                {r.rentrantes} · {r.trouees}
              </td>
            </tr>
            <tr>
              <td>{t("planche.conge.nouvelles")}</td>
              <td data-planche-conge-nouvelles={r.nouvelles ?? ""}>
                {r.nouvelles === null
                  ? "—"
                  : t(conge ? "planche.conge.nouvelles.conge" : "planche.conge.nouvelles.chanfrein", { n: String(r.nouvelles), b: String(r.bandes), s: String(s.segments), coins: r.coinsFaces > 0 ? t("planche.conge.nouvelles.coins", { c: String(r.coinsFaces) }) : "" })}
              </td>
            </tr>
          </tbody>
        </table>
      )}
      {p.mode === "2d" && p.angles2d && (
        <table className="planche-scinder-table" data-planche-conge-angles>
          <thead>
            <tr>
              <th>{t("planche.conge.angle")}</th>
              <th>{t("planche.conge.ouverture")}</th>
              <th>{t("planche.conge.cotes")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {regrouper(p.angles2d).map((g) => (
              <tr key={g.noms.join()} data-planche-conge-angle={g.noms.join(",")} data-etat={g.etat}>
                <td>{g.noms.join(", ")}</td>
                <td>
                  {Math.round(g.ouverture)}° {g.ouverture > 180 + 1e-6 ? t("planche.conge.rentrant") : ""}
                </td>
                <td>{cotesTexte(g.cotes)}</td>
                <td className={g.etat === "ok" ? "planche-murs-scan-ok" : "planche-conge-refuse"}>
                  <b>{etatTexte(g.etat)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || !p.possible} onClick={p.onAppliquer} data-planche-conge-appliquer>
          {t("planche.conge.appliquer")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-conge-annuler>
          {t("planche.conge.annuler")}
        </button>
      </div>
      {p.erreur ? (
        <p className="planche-reduire-note planche-conge-erreur" role="alert" data-planche-conge-erreur>
          {p.erreur}
        </p>
      ) : (
        <p className="planche-reduire-note" data-planche-conge-note>
          {t(p.mode === "3d" ? "planche.conge.note.3d" : "planche.conge.note.2d")}
        </p>
      )}
      <p className="inspecteur-aide">{t(p.mode === "3d" ? "planche.conge.pied.3d" : "planche.conge.pied.2d")}</p>
      <p className="inspecteur-aide">{t("planche.conge.touches")}</p>
    </div>
  );
}
