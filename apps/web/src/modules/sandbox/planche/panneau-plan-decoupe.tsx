/**
 * Panneau « Plan de coupe » de la Planche et plan dans la vue (F08, lot 2 ; maquettes f08-lot2a et 2b, validation 101).
 * Barre : Optimiser, Exporter en PDF, Format précédent, Format suivant ; réglages : portée (celle de la Liste de débit),
 * trait de scie saisi en mm (vide = « non évalué »), matière affichée ; résumé par matière (format brut saisi, nombre de
 * formats, pièces placées, chute) ; pièces du format affiché ; pied de règle. Le plan dans la vue montre le format
 * affiché : pièces repérées et cotées, chute hachurée, coupes numérotées dans l'ordre, fil du format. Aucun prix.
 */
import { ChampNombre } from "./champ-nombre";
import { type DecoupeMatiere, type FormatDecoupe, type Id, type LignePanneau, groupesPiecesFormat, mmAuDixieme, PIECES_DECOUPE_MAX, suitesCoupes } from "@parcours/sandbox-planche-model";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { type CleMessage, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_DECOUPE, type Disponibilite, type IdCommandeDecoupe } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { type ReglagesDecoupe, cleMatiere, matiereAffichee, texteSuiteCoupes } from "./panneau-plan-decoupe-etat";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const SEPARATEUR: "." | "," = (1.5).toLocaleString(LOCALE).includes(",") ? "," : ".";
/** Mètres → mm au dixième (« 798,4 »). */
export const mmTexte = (v: number) => mmAuDixieme(v, SEPARATEUR).texte;
/** Mètres → mm, sans décimale inutile (« 2800 × 2070 », « 798,4 × 398 »). */
const mmCourt = (v: number) => (Math.round(v * 10000) / 10).toLocaleString(NOMBRES, { maximumFractionDigits: 1, useGrouping: false });

export function PanneauPlanDecoupe({
  decoupes,
  lignes,
  nomMatiere,
  reglages,
  onReglages,
  portee,
  onPortee,
  executer,
  disponibilite,
}: {
  decoupes: readonly DecoupeMatiere[] | null;
  lignes: readonly LignePanneau[];
  nomMatiere: (id: Id | null) => string;
  reglages: ReglagesDecoupe;
  onReglages: (r: ReglagesDecoupe) => void;
  portee: "tout" | "selection";
  onPortee: (p: "tout" | "selection") => void;
  executer: (id: IdCommandeDecoupe) => void;
  disponibilite: (id: IdCommandeDecoupe) => Disponibilite;
}) {
  const affichee = matiereAffichee(decoupes, reglages.matiere);
  const n = affichee?.formats.length ?? 0;
  const i = Math.min(reglages.format, Math.max(0, n - 1));
  const format = affichee?.formats[i] ?? null;
  const avecPlan = (decoupes ?? []).filter((d) => d.formats.length > 0);
  const notes = (decoupes ?? []).flatMap((d) => {
    const nom = nomMatiere(d.materiau);
    const r: string[] = [];
    if (d.nonEvalue) r.push(t(`planche.decoupe.non-evalue.${d.nonEvalue}` as CleMessage, { matiere: nom, max: String(PIECES_DECOUPE_MAX) }));
    if (d.tropGrandes.length > 0) r.push(t("planche.decoupe.trop-grandes", { matiere: nom, nombre: String(d.tropGrandes.length) }));
    return r;
  });
  const fil = (ligne: number) => {
    const l = lignes[ligne];
    if (!l || !l.filVerrouille) return t("planche.debit.panneaux.fil.libre");
    return t("planche.decoupe.fil.verrouille", { sens: l.fil === "longueur" ? "L" : "l" });
  };
  const bouton = (id: IdCommandeDecoupe) => {
    const c = COMMANDES_DECOUPE.find((x) => x.id === id)!;
    const d = disponibilite(id);
    return (
      <button key={id} type="button" className={id === "optimiser-decoupe" ? "est-principal" : undefined} disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(id)} data-planche-commande={id}>
        <Pictogramme picto={c.picto} /> {t(c.court)}
      </button>
    );
  };
  return (
    <div className="planche-debit planche-decoupe" data-planche-decoupe>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.decoupe.barre")}>
        {bouton("optimiser-decoupe")}
        {bouton("exporter-plans-decoupe")}
        <button type="button" disabled={i <= 0} aria-label={t("planche.decoupe.format.precedent")} onClick={() => onReglages({ ...reglages, format: i - 1 })} data-planche-decoupe-precedent>
          <IconeSandbox nom="lecteurPrecedent" /> {t("planche.decoupe.format.precedent")}
        </button>
        <button type="button" disabled={i >= n - 1} aria-label={t("planche.decoupe.format.suivant")} onClick={() => onReglages({ ...reglages, format: i + 1 })} data-planche-decoupe-suivant>
          <IconeSandbox nom="lecteurSuivant" /> {t("planche.decoupe.format.suivant")}
        </button>
      </div>
      <div className="planche-debit-reglages">
        <label className="planche-debit-champ">
          <span>{t("planche.debit.portee")}</span>
          <select value={portee} onKeyDown={arreter} onChange={(e) => onPortee(e.target.value === "selection" ? "selection" : "tout")} data-planche-decoupe-portee>
            <option value="tout">{t("planche.debit.portee.tout")}</option>
            <option value="selection">{t("planche.debit.portee.selection")}</option>
          </select>
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.decoupe.trait")}</span>
          <ChampNombre value={reglages.trait} inputMode="decimal" size={5} onKeyDown={arreter} onChange={(e) => onReglages({ ...reglages, trait: e.target.value })} data-planche-decoupe-trait />
          <span>{t("planche.decoupe.trait.unite")}</span>
        </label>
        <label className="planche-debit-champ">
          <span>{t("planche.decoupe.matiere")}</span>
          <select value={affichee ? cleMatiere(affichee) : ""} disabled={avecPlan.length === 0} onKeyDown={arreter} onChange={(e) => onReglages({ ...reglages, matiere: e.target.value, format: 0 })} data-planche-decoupe-matiere>
            {avecPlan.length === 0 && <option value="">{t("planche.debit.panneaux.non-evalue")}</option>}
            {avecPlan.map((d) => (
              <option key={cleMatiere(d)} value={cleMatiere(d)} translate="no">
                {nomMatiere(d.materiau)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {decoupes === null ? (
        <p className="inspecteur-aide" data-planche-decoupe-attente>{t("planche.decoupe.attente")}</p>
      ) : decoupes.length === 0 ? (
        <p className="inspecteur-aide" data-planche-decoupe-vide>{t("planche.debit.panneaux.vide")}</p>
      ) : (
        <table className="planche-debit-table" data-planche-decoupe-resume>
          <thead>
            <tr>
              <th>{t("planche.debit.panneaux.col.matiere")}</th>
              <th>{t("planche.debit.panneaux.format")}</th>
              <th>{t("planche.decoupe.col.formats")}</th>
              <th>{t("planche.decoupe.col.placees")}</th>
              <th>{t("planche.decoupe.col.chute")}</th>
            </tr>
          </thead>
          <tbody>
            {decoupes.map((d) => {
              const placees = d.formats.reduce((s, f) => s + f.pieces.length, 0);
              const nbLignes = new Set(lignes.filter((l) => (l.materiau ?? "") === cleMatiere(d)).map((l) => l.cle)).size;
              return (
                <tr key={cleMatiere(d)} className={affichee === d ? "est-choisie" : undefined} data-planche-decoupe-ligne={cleMatiere(d)} data-planche-decoupe-non-evalue={d.nonEvalue ?? undefined}>
                  <td translate="no">{nomMatiere(d.materiau)}</td>
                  <td>{d.format && d.nonEvalue !== "sans-format" ? `${mmCourt(d.format.longueur)} × ${mmCourt(d.format.largeur)}` : t("planche.debit.panneaux.non-evalue")}</td>
                  <td data-planche-decoupe-formats>{d.nonEvalue ? t("planche.debit.panneaux.non-evalue") : <b>{d.formats.length}</b>}</td>
                  <td data-planche-decoupe-placees>{t("planche.decoupe.placees", { placees: String(placees), pieces: String(d.pieces), lignes: String(nbLignes) })}</td>
                  <td data-planche-decoupe-chute>
                    {d.tauxChute === null || d.chute === null ? (
                      t("planche.debit.panneaux.non-evaluee")
                    ) : (
                      <>
                        <b>{Math.round(d.tauxChute * 100)} %</b> · {d.chute.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {notes.map((x) => (
        <p key={x} className="inspecteur-aide" data-planche-decoupe-note>{x}</p>
      ))}
      {format && (
        <table className="planche-debit-table" data-planche-decoupe-pieces>
          <thead>
            <tr>
              <th>{t("planche.decoupe.col.format", { numero: String(i + 1) })}</th>
              <th>{t("planche.decoupe.col.piece")}</th>
              <th>{t("planche.decoupe.col.debit")}</th>
              <th>{t("planche.debit.panneaux.col.fil")}</th>
            </tr>
          </thead>
          <tbody>
            {groupesPiecesFormat(format).map((g, k) => (
              <tr key={k}>
                <td>{g.piece.repere ?? ""}</td>
                <td>{g.nombre > 1 ? `${g.piece.designation} · ${g.nombre}` : g.piece.designation}</td>
                <td>{`${mmTexte(g.dx)} × ${mmTexte(g.dy)}`}</td>
                <td>{fil(g.piece.ligne)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="inspecteur-aide" data-planche-decoupe-pied>{t("planche.decoupe.pied")}</p>
    </div>
  );
}

/** Plan du format affiché, dans la vue (maquette 2a) : origine en bas à gauche, fil du format le long de la longueur. */
export function PlanDecoupeVue({ decoupe, format, numero, nomMatiere }: { decoupe: DecoupeMatiere; format: FormatDecoupe; numero: number; nomMatiere: string }) {
  const F = decoupe.format!;
  const W = 600;
  const H = 440;
  const k = Math.min(W / F.longueur, H / F.largeur);
  const w = F.longueur * k;
  const h = F.largeur * k;
  const m = 24;
  const X = (x: number) => m + x * k;
  const Y = (y: number) => m + h - y * k;
  const suites = suitesCoupes(format.coupes);
  return (
    <figure className="planche-decoupe-vue" data-planche-decoupe-vue>
      <figcaption className="planche-decoupe-vue-titre">{t("planche.decoupe.vue.titre", { matiere: nomMatiere, numero: String(numero), formats: String(decoupe.formats.length), format: `${mmCourt(F.longueur)} × ${mmCourt(F.largeur)}` })}</figcaption>
      <svg width={w + 2 * m} height={h + 2 * m} viewBox={`0 0 ${w + 2 * m} ${h + 2 * m}`} role="img" aria-label={t("planche.decoupe.vue.titre", { matiere: nomMatiere, numero: String(numero), formats: String(decoupe.formats.length), format: `${mmCourt(F.longueur)} × ${mmCourt(F.largeur)}` })}>
        <defs>
          <pattern id="planche-decoupe-hachure" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="10" className="planche-decoupe-hachure" />
          </pattern>
        </defs>
        <rect x={m} y={m} width={w} height={h} fill="url(#planche-decoupe-hachure)" className="planche-decoupe-format" />
        <text x={m + w / 2} y={m + h * 0.6} textAnchor="middle" className="planche-decoupe-chute">{t("planche.decoupe.vue.chute")}</text>
        <line x1={m + w * 0.05} y1={m + 18} x2={m + w * 0.24} y2={m + 18} className="planche-decoupe-fil" />
        <path d={`M ${m + w * 0.24} ${m + 12} l 12 6 l -12 6 z`} className="planche-decoupe-fil-fleche" />
        <text x={m + w * 0.24 + 18} y={m + 22} className="planche-decoupe-fil-texte">{t("planche.decoupe.fil-du-format")}</text>
        {format.pieces.map((q, j) => (
          <g key={j} data-planche-decoupe-piece={q.piece.repere ?? q.piece.designation}>
            <rect x={X(q.x)} y={Y(q.y + q.dy)} width={q.dx * k} height={q.dy * k} className="planche-decoupe-piece" />
            <text x={X(q.x + q.dx / 2)} y={Y(q.y + q.dy / 2) - 2} textAnchor="middle" className="planche-decoupe-repere">{q.piece.repere ?? q.piece.designation}</text>
            <text x={X(q.x + q.dx / 2)} y={Y(q.y + q.dy / 2) + 14} textAnchor="middle" className="planche-decoupe-cote">{`${mmCourt(q.dx)} × ${mmCourt(q.dy)}`}</text>
          </g>
        ))}
        {format.coupes.map((c) => {
          // Pastille au bout haut (tronçonnage), à gauche (refente) ou sous le format (affleurage), comme la maquette 2a.
          const haut = c.a.y >= c.b.y ? c.a : c.b;
          const gauche = c.a.x <= c.b.x ? c.a : c.b;
          const p = c.genre === "tronconnage" ? { x: X(haut.x), y: Y(haut.y) - 10 } : c.genre === "refente" ? { x: X(gauche.x) - 10, y: Y(gauche.y) } : { x: (X(c.a.x) + X(c.b.x)) / 2, y: m + h + 12 };
          return (
            <g key={c.numero} data-planche-decoupe-coupe={c.numero} data-genre={c.genre}>
              <line x1={X(c.a.x)} y1={Y(c.a.y)} x2={X(c.b.x)} y2={Y(c.b.y)} className="planche-decoupe-trait" />
              <circle cx={p.x} cy={p.y} r={9} className="planche-decoupe-pastille" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" className="planche-decoupe-numero">{c.numero}</text>
            </g>
          );
        })}
      </svg>
      <p className="planche-decoupe-vue-legende" data-planche-decoupe-legende>{t("planche.decoupe.vue.legende", { coupes: suites.map((s) => texteSuiteCoupes(s.de, s.a, s.genre)).join(", ") })}</p>
    </figure>
  );
}
