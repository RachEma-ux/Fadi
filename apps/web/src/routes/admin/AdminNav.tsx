import { NavLink } from "react-router-dom";

/** Navigation de l'administration de la plateforme : utilisateurs, journal d'activité (phase 3 bis), fournisseurs de cartes (T11-6), transmissions Studio 05 (ASP-L14c) et Studio 06 (L08c). */
export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Pages de l’administration">
      <NavLink to="/admin/utilisateurs" className={({ isActive }) => (isActive ? "active" : undefined)} end>Utilisateurs</NavLink>
      <NavLink to="/admin/journal" className={({ isActive }) => (isActive ? "active" : undefined)} end data-nav-admin-journal>Journal d’activité</NavLink>
      <NavLink to="/admin/cartes" className={({ isActive }) => (isActive ? "active" : undefined)} end data-nav-admin-cartes>Fournisseurs de cartes</NavLink>
      <NavLink to="/admin/transmissions-studio05" className={({ isActive }) => (isActive ? "active" : undefined)} end data-nav-admin-transmissions-studio05>Transmissions Studio 05</NavLink>
      <NavLink to="/admin/transmissions-studio06" className={({ isActive }) => (isActive ? "active" : undefined)} end data-nav-admin-transmissions-studio06>Transmissions Studio 06</NavLink>
    </nav>
  );
}
