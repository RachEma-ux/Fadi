export const couleursInitiales = {
  Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db",
};
export type Couleurs = typeof couleursInitiales;
export type Role = keyof Couleurs;
export const roles: Role[] = ["Bâti", "Végétation", "Eau", "Voirie"];

export function ouvrirPalette(couleurs: Couleurs) {
  return {
    couleurs: { ...couleurs }, verrous: [] as Role[], avant: [] as Couleurs[], apres: [] as Couleurs[],
    personnelles: [] as { nom: string; couleurs: Couleurs }[],
  };
}
type Etat = ReturnType<typeof ouvrirPalette>;
type Action =
  | { type: "verrou"; role: Role }
  | { type: "appliquer"; couleurs: Partial<Couleurs> }
  | { type: "ouvrir"; couleurs: Couleurs }
  | { type: "sauver"; nom: string }
  | { type: "annuler" | "retablir" };

export function reduirePalette(etat: Etat, action: Action): Etat {
  switch (action.type) {
    case "ouvrir": return ouvrirPalette(action.couleurs);
    case "verrou": return { ...etat, verrous: etat.verrous.includes(action.role)
      ? etat.verrous.filter(r => r !== action.role) : [...etat.verrous, action.role] };
    case "sauver": {
      const nom = action.nom.trim();
      if (!nom || nom.length > 60 || etat.personnelles.length >= 20) return etat;
      return { ...etat, personnelles: [...etat.personnelles, { nom, couleurs: { ...etat.couleurs } }] };
    }
    case "appliquer": {
      const couleurs = { ...etat.couleurs };
      for (const role of roles) {
        const hex = action.couleurs[role];
        if (hex && /^#[0-9a-f]{6}$/i.test(hex) && !etat.verrous.includes(role)) couleurs[role] = hex;
      }
      if (roles.every(role => couleurs[role] === etat.couleurs[role])) return etat;
      return { ...etat, couleurs, avant: [...etat.avant.slice(-39), etat.couleurs], apres: [] };
    }
    case "annuler": {
      const couleurs = etat.avant.at(-1);
      return couleurs ? { ...etat, couleurs, avant: etat.avant.slice(0,-1), apres: [...etat.apres, etat.couleurs] } : etat;
    }
    case "retablir": {
      const couleurs = etat.apres.at(-1);
      return couleurs ? { ...etat, couleurs, avant: [...etat.avant, etat.couleurs], apres: etat.apres.slice(0,-1) } : etat;
    }
  }
}
