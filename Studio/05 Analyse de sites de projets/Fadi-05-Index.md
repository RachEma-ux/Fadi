# 05 — Analyse de sites de projets

## Approved-interface implementation package

This directory holds the implementation specification requested on 8 December 2026 for the approved Studio 05 mockup, including the interactive **Globe-Map** tab before **Cadrer**.

| File | Purpose |
| --- | --- |
| [Fadi-05-Plan-Implementation.md](Fadi-05-Plan-Implementation.md) | Complete scope, exact design system, seven screen specifications, architecture and data contracts, 16 delivery lots, 34 acceptance scenarios, and full UI/GDE traceability. |
| [Fadi-05-Reference-Manifest.json](Fadi-05-Reference-Manifest.json) | Machine-readable documentation baseline: approved file identity, exact tokens, fonts/assets, navigation, complete analysis/board records, mode/view bindings and runtime defaults. |

The navigation is fixed as **00 Globe-Map → 01 Cadrer → 02 Données → 03 Analyser → 04 Comparer → 05 Présenter → 06 Livrer**.

## Reference and status

The authoritative visual and interaction reference is the approved HTML version 1, 14,622,784 bytes, SHA-256 `d958710fc9c2dd3197726e19ea38be4f4dcba026cc507aed3248e8072cd8e9d8`. Its saved-file link and detailed fingerprints are recorded in the manifest.

The plan preserves colours, typography, grids, breakpoints, images, interactions and content inventories. It distinguishes interface parity, real database/API integration and scientific qualification. The manifest is documentation and acceptance material; it is not a production reference-data seed or fallback bundle.

Repository audit baseline: `main@8903e1296a538d17cfeadc2229ecba6b8803696d`. The existing [Studio V3 concept](../Fadi-Concept-Studio-V3.md), [site-analysis concept](../Fadi-Concept-Analyse-de-Sites-de-Projets.md), [contracts](../Fadi-Studio-V3-Contrats-et-Cycle-de-Vie.md) and [GDE matrix](../Fadi-Studio-V3-Matrice-GDE-et-Capacites.md) remain in place. The new approved seven-tab navigation supplements the older six-tab description without renumbering ASP lots, board IDs or Parcours steps.

**Documentary delivery only:** writing this package does not implement, merge or deploy Studio 05, migrate a database, or promote any existing programme obligation. The next implementation increment is ASP-L00/L01: freeze visual fixtures, establish the autonomous module entry and reproduce the approved shell and Globe-Map interactions, followed by the database/API and persistence work in ASP-L02/L03.
