import type { Niveau, RechercheLocaux, RefusRechercheLocaux } from "@parcours/sandbox-planche-model";
import { useState } from "react";
import { LOCALE } from "../../../lib/i18n";
import { t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_LOCAUX } from "./commandes-objets";

const commande = COMMANDES_LOCAUX.find((c) => c.id === "trouver-pieces")!;

export const REFUS_RECHERCHE_LOCAUX: Record<RefusRechercheLocaux | "calcul", string> = {
  niveau: "Choisissez un niveau.",
  altitude: "Deux niveaux ont une altitude trop proche pour attribuer sûrement les locaux.",
  mur: "Recherche non évaluée : géométrie de mur modifiée ou raccord non résolu.",
  limite: "Ce niveau dépasse la taille prise en charge pour cette recherche.",
  perime: "Le dessin a changé. Relancez la recherche.",
  selection: "Choisissez au moins une pièce valide.",
  calcul: "Le calcul des contours est indisponible.",
};

export function RechercheLocauxPanneau({ niveaux, recherche, lecture, charge, message, surChercher, surValider, surAnnuler, surFermer }: {
  niveaux: readonly Niveau[];
  recherche: RechercheLocaux | null;
  lecture: boolean;
  charge: boolean;
  message: string | null;
  surChercher: (niveau: string) => void;
  surValider: (choix: ReadonlySet<string>) => void;
  surAnnuler: () => void;
  surFermer: () => void;
}) {
  const [niveau, fixerNiveau] = useState("");
  const [choix, fixerChoix] = useState<ReadonlySet<string>>(new Set());
  const n = niveaux.some((x) => x.id === niveau) ? niveau : "";
  const r = recherche?.niveau === n ? recherche : null;
  const points = r ? [...r.murs.flatMap((p) => p.exterieur), ...r.ouvertures, ...r.douteux] : [];
  const [x, y, X, Y] = points.reduce(([a,b,c,d], [i,j]) => [Math.min(a, i), Math.min(b, j), Math.max(c, i), Math.max(d, j)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  const marge = points.length ? Math.max(X - x, Y - y, 1) * 0.05 : 1;
  const chemin = (c: readonly (readonly [number,number])[]) => c.length ? `M ${c.map(([i,j]) => `${i},${-j}`).join(" L ")} Z` : "";
  const format = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
  const modifier = (id: string, coche: boolean) => fixerChoix((s) => {
    const suivant = new Set(s);
    if (coche) suivant.add(id); else suivant.delete(id);
    return suivant;
  });
  return (
    <section data-planche-recherche-locaux onKeyDown={(e) => { if (e.key !== "Escape") e.stopPropagation(); }}>
      <header className="planche-recherche-locaux-tete">
        <h4><Pictogramme picto={commande.picto} /> {t(commande.court)}</h4>
        <button type="button" className="canevas-fermer" aria-label={t("panneau.fermer", { titre: t(commande.court) })} onClick={surFermer} data-planche-fermer-recherche-locaux><IconeSandbox nom="fermer" /></button>
      </header>
      <label>Niveau de recherche <select data-planche-recherche-niveau value={n} onChange={(e) => { fixerNiveau(e.target.value); fixerChoix(new Set()); surAnnuler(); }}>
        <option value="">Choisir un niveau</option>
        {niveaux.map((l) => <option key={l.id} value={l.id} translate="no">{l.nom}</option>)}
      </select></label>
      <button type="button" className="bouton-secondaire" data-planche-lancer-recherche-locaux disabled={!n || lecture || charge} onClick={() => { fixerChoix(new Set()); surChercher(n); }}>Afficher l’aperçu</button>
      {charge && <p role="status">Recherche des contours…</p>}
      {message && <p role="status">{message}</p>}
      {r && <>
        {points.length > 0 && <svg className="planche-recherche-locaux-apercu" viewBox={`${x - marge} ${-Y - marge} ${X - x + 2 * marge} ${Y - y + 2 * marge}`} role="img" aria-label="Aperçu des murs, pièces et extrémités ouvertes" data-planche-apercu-locaux>
          {r.murs.map((p, i) => <path key={i} d={[p.exterieur, ...p.trous].map(chemin).join(" ")} fill="currentColor" fillRule="evenodd" opacity={0.55} />)}
          {r.candidats.map((p) => <path key={p.id} data-planche-contour-local={p.id} d={[p.exterieur, ...p.trous].map(chemin).join(" ")} fillRule="evenodd" fill={choix.has(p.id) ? "#2a9d8f" : "#4e8bd2"} opacity={choix.has(p.id) ? 0.85 : 0.4} />)}
          {r.ouvertures.map(([i,j], k) => <circle key={k} cx={i} cy={-j} r={marge / 4} fill="#ef8436" data-planche-ouverture-locale />)}
          {r.douteux.map(([i,j], k) => <circle key={k} cx={i} cy={-j} r={marge / 4} fill="#d32f2f" data-planche-separation-douteuse />)}
        </svg>}
        {r.autreHauteur > 0 && <p className="inspecteur-aide" role="status" data-planche-murs-autre-hauteur={r.autreHauteur}>{t(r.autreHauteur === 1 ? "planche.locaux.autre-hauteur.un" : "planche.locaux.autre-hauteur", { n: String(r.autreHauteur) })}</p>}
        {r.candidats.length === 0 ? <p role="status">Aucune nouvelle pièce fermée.</p> : (
          <fieldset className="planche-recherche-locaux-pieces">
            <legend>Pièces à créer</legend>
            {r.candidats.map((c) => <label key={c.id}>
              <input type="checkbox" data-planche-candidat-local={c.id} checked={choix.has(c.id)} onChange={(e) => modifier(c.id, e.target.checked)} />
              <span><span>Contour</span> <span translate="no">{c.id} · {format.format(c.surface)} m²</span></span>
            </label>)}
          </fieldset>
        )}
        {r.ouvertures.length > 0 && <div>
          <p>Extrémités ouvertes (X ; Y en m)</p>
          <ul>{r.ouvertures.map(([i,j], k) => <li key={k} translate="no" data-planche-breche-locale>{format.format(i)} ; {format.format(j)}</li>)}</ul>
        </div>}
        {r.douteux.length > 0 && <div role="status">
          <p>Séparation incertaine : aucune surface n’est proposée ici. Corrigez la jonction des murs (X ; Y en m)</p>
          <ul>{r.douteux.map(([i,j], k) => <li key={k} translate="no" data-planche-doute-local>{format.format(i)} ; {format.format(j)}</li>)}</ul>
        </div>}
        <button type="button" className="bouton-secondaire" data-planche-valider-recherche-locaux disabled={lecture || !choix.size} onClick={() => { surValider(choix); fixerChoix(new Set()); }}>Créer les locaux sélectionnés</button>
        <button type="button" className="bouton-secondaire" onClick={() => { surAnnuler(); fixerChoix(new Set()); }}>Effacer l’aperçu</button>
      </>}
    </section>
  );
}
