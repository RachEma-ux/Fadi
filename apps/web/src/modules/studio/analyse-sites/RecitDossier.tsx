// Récit du dossier imprimé de Livrer (Studio 05, maquette visée le 21.12.2026). Seules les cartes à référence y
// figurent, dans l'ordre de l'auteur : titre (ou titre par défaut du genre), mode et vue, fait de la référence et texte
// de l'auteur. Les cartes importées n'y figurent pas, comme l'annonce l'éditeur ; une ligne en donne le nombre.
import { cartesPresentables, type EntreeRecit, type ReferenceCarteRecit } from "@parcours/domain-model";
import { LANGUE } from "../../../lib/i18n";
import { MESSAGES_RECIT as M, remplir } from "./messages-recit";
import { motifDossier, type RelectureImpression } from "./relecture-impression";

// « Mode X, vue Y » : la partie fixe est trop courte pour le dictionnaire à motifs (moins de 10 lettres) ; elle est
// donc bilingue ici, hors traduction, et seuls le mode et la vue, libellés du dictionnaire, sont traduits à l'affichage.
const MODE_VUE = { fr: ["Mode ", ", vue "], en: ["Mode ", ", view "] }[LANGUE];

export function faitReferenceDossier(r: ReferenceCarteRecit): string {
  if (r.genre === "situation") return remplir(M.genres.situation, r.zone.revision);
  if (r.genre === "diagramme") return remplir(M.genres.diagramme, r.diagramme.revision, r.diagramme.zone.revision);
  return remplir(M.genres.resultat, r.resultat.revision);
}

/** « Références relues à l'impression, le 25.12.2026 à 21 h 30. 1 sur 3 ne se relit plus. », heure suisse. */
export function phraseRelecture({ relueLe, cartes, perimees }: RelectureImpression): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(relueLe)).map(({ type, value }) => [type, value]));
  const jour = [p.day, p.month, p.year].join(LANGUE === "en" ? "/" : "."), heure = LANGUE === "en" ? `${p.hour}:${p.minute}` : `${p.hour} h ${p.minute}`;
  return remplir(perimees.length === 0 ? M.dossierRelu : perimees.length === 1 ? M.dossierReluUne : M.dossierReluPlusieurs,
    jour, heure, perimees.length, cartes);
}

/** `relecture` : à l'impression seulement (STU-674). Une carte périmée garde sa place et son texte, et dit pourquoi. */
export function RecitDossier({ recit, relecture = null }: { recit: readonly EntreeRecit[]; relecture?: RelectureImpression | null }) {
  const perimees = new Map(relecture?.perimees.map(p => [p.carte, p]));
  const cartes = cartesPresentables(recit);
  const importees = recit.length - cartes.length;
  return (
    <>
      <h3>{M.titre}</h3>
      {cartes.length === 0 ? <p data-dossier-recit-vide="">{M.dossierVide}</p> : (
        <ol className="as-dossier-recit" data-dossier-recit="">
          {cartes.map((c) => (
            <li key={c.id} data-dossier-carte={c.id}>
              <strong>{c.titre ? <span translate="no">{c.titre}</span> : M.titresDefaut[c.reference.genre]}</strong>
              <p data-dossier-mode-vue="">
                <span translate="no">{MODE_VUE[0]}</span><span>{c.mode}</span><span translate="no">{MODE_VUE[1]}</span><span>{c.vue}</span>
              </p>
              <p className="as-dossier-fait">{faitReferenceDossier(c.reference)}</p>
              {perimees.has(c.id) && (
                <p className="as-dossier-fait" data-dossier-perimee={c.id}><strong>{M.dossierPerimee}</strong>{" "}<span>{motifDossier(perimees.get(c.id)!)}</span></p>
              )}
              {c.legende && <p translate="no">{c.legende}</p>}
            </li>
          ))}
        </ol>
      )}
      {relecture && cartes.length > 0 && <p data-dossier-relu="">{phraseRelecture(relecture)}</p>}
      {importees > 0 && (
        <p data-dossier-importees={importees}>{remplir(importees === 1 ? M.dossierImporteeUne : M.dossierImporteesPlusieurs, importees)}</p>
      )}
    </>
  );
}
