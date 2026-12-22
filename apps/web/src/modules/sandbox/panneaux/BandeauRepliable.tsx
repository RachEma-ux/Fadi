/**
 * Menus et commandes du bandeau de la Planche, sur toute la largeur disponible : ce qui ne tient pas passe dans un menu
 * « Plus », après les autres menus. Rien ne sort de l'écran, et le bouton de droite (Détacher) reste toujours visible.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { t } from "../messages";
import { ActionsBandeau } from "./ActionsBandeau";
import type { ActionBarre } from "./BarreActions";
import { type MenuBandeau, MenusBandeau } from "./MenusBandeau";

/** Ordre de repli : d'abord ce que les doigts ou la molette font déjà, en dernier Annuler. */
const ORDRE_REPLI = ["zoom", "repeter-commande", "cadrer", "retablir", "annuler"];

/** Menu « Plus » : les commandes repliées, dans l'ordre du bandeau. */
export function menuPlus(actions: readonly ActionBarre[]): MenuBandeau {
  return {
    id: "plus",
    libelle: t("planche.menus.plus"),
    entrees: actions.map((a) => ({ genre: "commande", id: `plus-${a.id}`, libelle: a.libelle, disabled: a.disabled, coche: a.pressed, titre: a.titre, onClick: a.onClick })),
  };
}

/** Les commandes repliées et celles qui restent, pour `n` commandes à replier. */
export function repartir(groupes: readonly (readonly ActionBarre[])[], n: number): { readonly restent: readonly (readonly ActionBarre[])[]; readonly repliees: readonly ActionBarre[] } {
  const presentes = ORDRE_REPLI.filter((id) => groupes.some((g) => g.some((a) => a.id === id)));
  const hors = new Set(presentes.slice(0, n));
  return { restent: groupes.map((g) => g.filter((a) => !hors.has(a.id))), repliees: groupes.flat().filter((a) => hors.has(a.id)) };
}

export function BandeauRepliable({ menus, groupes }: { menus: readonly MenuBandeau[]; groupes: readonly (readonly ActionBarre[])[] }) {
  const corps = useRef<HTMLDivElement | null>(null);
  const [n, setN] = useState(0);
  const [largeur, setLargeur] = useState(0);
  const contenu = [...menus.map((m) => m.libelle), ...groupes.flat().map((a) => a.texte ?? a.libelle)].join("|");
  const { restent, repliees } = repartir(groupes, n);

  // La largeur ou le contenu change : tout se remet à plat, puis se replie une commande à la fois avant l'affichage.
  useLayoutEffect(() => {
    const bandeau = corps.current?.parentElement;
    if (!bandeau || typeof ResizeObserver === "undefined") return;
    let avant = bandeau.clientWidth;
    const o = new ResizeObserver(() => {
      if (bandeau.clientWidth === avant) return;
      avant = bandeau.clientWidth;
      flushSync(() => {
        setN(0);
        setLargeur(avant);
      });
    });
    o.observe(bandeau);
    return () => o.disconnect();
  }, []);
  const vu = useRef(contenu);
  useLayoutEffect(() => {
    if (vu.current !== contenu) {
      vu.current = contenu;
      if (n > 0) return setN(0);
    }
    const bandeau = corps.current?.parentElement;
    const dernier = bandeau?.lastElementChild;
    if (!bandeau || !dernier || repliees.length < n) return;
    if (dernier.getBoundingClientRect().right > bandeau.getBoundingClientRect().right + 0.5) setN(n + 1);
  }, [n, largeur, contenu]);

  return (
    <div ref={corps} className="planche-bandeau-corps" data-planche-bandeau-repliees={repliees.length}>
      <MenusBandeau menus={repliees.length > 0 ? [...menus, menuPlus(repliees)] : menus} />
      <ActionsBandeau groupes={restent} />
    </div>
  );
}
