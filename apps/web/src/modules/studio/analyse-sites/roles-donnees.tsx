/**
 * E44 (STU-151, STU-153) · Les six rôles des données d'une étude, et ce que l'étude échange avec les autres modules.
 * Un rôle est retenu quand au moins une référence réellement liée le porte ; un jeu GeoData retenu compte pour GeoData.
 * La personne donne le rôle : Fadi ne le devine pas du titre d'une source.
 */
import { ROLES_REFERENCE_STUDIO05, type RoleReferenceStudio05 } from "@parcours/domain-model";
import { Fenetre } from "./Fenetre";
import { IconeAnalyse, type NomIconeAnalyse } from "../etudes/IconeAnalyse";
import { MESSAGES_LIVRER as L } from "./messages";
import { declarationQualifiee, type ReferencesEtude } from "./references-etude";

export const ROLES: Readonly<Record<RoleReferenceStudio05, { nom: string; objet: string; icone: NomIconeAnalyse }>> = {
  geodata: { nom: "GeoData", objet: "Références territoriales", icone: "map" },
  terrain: { nom: "Terrain", objet: "Relief et levé", icone: "mountain" },
  bim: { nom: "BIM", objet: "Modèle du projet et contexte", icone: "building" },
  climat: { nom: "Climat", objet: "Périodes et stations de référence", icone: "sun" },
  mobilite: { nom: "Mobilité", objet: "Réseau et franchissements", icone: "route" },
  reglements: { nom: "Règlements", objet: "Textes applicables", icone: "scale" },
};

/** Références liées par rôle ; une référence encore à qualifier ne compte pas. */
export function comptesParRole(etat: ReferencesEtude, jeux: number): Record<RoleReferenceStudio05, number> {
  const n = Object.fromEntries(ROLES_REFERENCE_STUDIO05.map((r) => [r, 0])) as Record<RoleReferenceStudio05, number>;
  for (const ref of etat.references) if (ref.role && declarationQualifiee(ref, etat.sources)) n[ref.role]++;
  n.geodata += jeux;
  return n;
}
export const rolesRetenus = (n: Record<RoleReferenceStudio05, number>): number => ROLES_REFERENCE_STUDIO05.filter((r) => n[r] > 0).length;

export function CartesRoles({ comptes, choisi, choisir, voirEchanges }: {
  comptes: Record<RoleReferenceStudio05, number>;
  choisi: RoleReferenceStudio05 | null;
  choisir: (role: RoleReferenceStudio05 | null) => void;
  voirEchanges: () => void;
}) {
  return (
    <section className="as-roles" aria-labelledby="as-roles-titre">
      <div className="as-roles-tete">
        <h2 id="as-roles-titre">Rôles des données</h2>
        <span className="as-roles-compte" data-roles-retenus={rolesRetenus(comptes)}><b>{`${rolesRetenus(comptes)} / ${ROLES_REFERENCE_STUDIO05.length} retenues`}</b></span>
        <button type="button" onClick={voirEchanges}><IconeAnalyse nom="arrows-exchange" />Voir les échanges</button>
      </div>
      <ul>
        {ROLES_REFERENCE_STUDIO05.map((r) => (
          <li key={r}>
            <button type="button" aria-pressed={choisi === r} data-role={r} data-retenu={comptes[r] > 0 || undefined} onClick={() => choisir(choisi === r ? null : r)}>
              <IconeAnalyse nom={ROLES[r].icone} taille={22} />
              <span><strong>{ROLES[r].nom}</strong><span>{ROLES[r].objet}</span></span>
              <span className="as-role-etat">
                <IconeAnalyse nom={comptes[r] > 0 ? "check" : "circle-dashed"} />
                {comptes[r] > 1 ? `${comptes[r]} références retenues` : comptes[r] === 1 ? "1 référence retenue" : "Aucune référence"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{choisi ? "La prochaine référence retenue prendra ce rôle." : "Touchez un rôle, puis retenez une référence pour lui."}</p>
    </section>
  );
}

export function EchangesEtude({ comptes, sites, enregistree, fermer }: {
  comptes: Record<RoleReferenceStudio05, number>; sites: boolean; enregistree: boolean; fermer: () => void;
}) {
  const recu: [string, string, boolean][] = [
    ["Site de projet", "Le site et ses zones, choisis dans Analyser.", sites],
    ["GeoData", "Versions publiées et jeux de contexte retenus dans Données.", comptes.geodata > 0 || rolesRetenus(comptes) > 0],
  ];
  const envoye: [string, string][] = [[L.parcours, "Une publication figée, proposée depuis Livrer."], [L.studio0001, L.studio0001Objet], [L.studio06, L.studio06Objet]];
  return (
    <Fenetre titre="Échanges de l’étude" icone="arrows-exchange" fermer={fermer}>
      <h3>Ce que l’étude reçoit</h3>
      <ul className="as-echanges">
        {recu.map(([nom, objet, lie]) => <li key={nom}><strong>{nom}</strong><span>{objet}</span><em data-lie={lie || undefined}>{lie ? "Lié" : "Rien pour l’instant"}</em></li>)}
      </ul>
      <h3>Ce que l’étude transmet</h3>
      <ul className="as-echanges">
        {envoye.map(([nom, objet]) => <li key={nom}><strong>{nom}</strong><span>{objet}</span><em data-lie={enregistree || undefined}>{enregistree ? "Étude enregistrée" : "Enregistrez d’abord l’étude"}</em></li>)}
        <li><strong>{L.studio04}</strong><span>{L.studio04Motif}</span><em>{L.pasEncoreDisponible}</em></li>
      </ul>
      <p>Rien ne part sans un geste de votre part.</p>
    </Fenetre>
  );
}
