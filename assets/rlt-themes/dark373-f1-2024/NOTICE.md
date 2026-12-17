# F1 2024 Theme (Dark373) – FRL copy

Source: "F1 2024 Theme" for Racing League Tools by **Dark373**, version 1.5.1
(https://github.com/Dark373/F1-2024-Theme), licensed under the GNU General Public
License v3 (see `LICENSE`). Credit to Hines J for the FIA penalty renders.

This folder is a modified copy used by FRL Race Control to draw result graphics
with the theme's layouts. Changes made by FRL (December 2026):

- Proprietary fonts (Formula1, Magistral, Compacta, F1 team number fonts) are not
  included. `fonts.json` maps every font name to a free OFL font in `fonts/`
  (Montserrat, Michroma, Anton – licences next to the files) together with the
  original face's metrics so the layouts keep their geometry.
- Not included: official F1/FIA/console/team logos and most large images; images
  are added when the layouts that use them are enabled. `images/bg/bg.Purple.png`
  is a small plain image of the same colour as the original 10000×10000 one.
- Header lines read the season year (`{Season.Year}`) instead of the fixed "2024".
- `vars/frl-teams.json` adds FRL team labels (team + power unit names).
- `icon.png` preview files of the layouts are not included.

All other JSON files (layouts, components, styles, triggers, globals,
localisations) are unchanged.
