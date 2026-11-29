/**
 * WebView-side stylesheet — marker/cord chrome that Leaflet draws (RN renders
 * all app chrome). Colors are DESIGN.md §2 tokens, duplicated here as CSS
 * because this stylesheet lives inside the WebView.
 */
export const MAP_CSS = `
html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: transparent; }
#map { position: absolute; inset: 0; }
.leaflet-container { background: transparent; font-family: 'Archivo', sans-serif; outline: none; }
.leaflet-marker-icon { background: transparent; border: none; }

/* --- place markers --------------------------------------------------- */
/* Sizes from the approved frame's marker dots: 14px disc / 6.2px core,
   selected 16px / 7px blue core + halo; unselected POIs are neutral graphite. */
.place-mk, .gate-label, .you-wrap, .you-floor-tag { width: 0; height: 0; }
.place-mk .mk {
  position: absolute; transform: translate(-50%, -50%);
  display: block; border-radius: 50%;
  background: #FFFFFF; border: 1px solid #C7C5BF;
  box-sizing: border-box;
}
/* invisible 44×44 tap target centred on the dot — the visible disc stays
   at its designed size */
.place-mk .mk::before {
  content: ''; position: absolute; left: 50%; top: 50%;
  width: 44px; height: 44px; transform: translate(-50%, -50%);
  border-radius: 50%;
}
.place-mk .mk-core { display: block; border-radius: 50%; }
.place-mk .mk-label {
  position: absolute; left: 10px; top: -6px;
  /* 24px-tall hit box: padding grows the tap area, negative margin keeps the
     text at its designed position (top -6, left 10). Kept below ~32px so a
     label's invisible box cannot swallow a neighbouring dot's tap area. */
  padding: 6px 8px; margin: -6px -8px;
  font-family: 'Archivo', sans-serif; font-weight: 500;
  font-size: 9px; line-height: 12px; color: #23272B;
  white-space: nowrap;
}
.place-mk--label-left .mk-label { left: auto; right: 10px; text-align: right; }
.place-mk--sel .mk { border-color: #1E56E8; border-width: 1.5px; }
.place-mk--sel .mk-label { color: #23272B; }
.mk-label--hide { display: none; }
.gate-label span {
  position: absolute; left: 0; top: 0;
  /* 44px-tall invisible hit area around the 8px mono label */
  padding: 18px 10px; margin: -18px -10px;
  font-family: 'FragmentMono', monospace;
  font-size: 7px; line-height: 8px; color: #6E7276; white-space: nowrap;
}
.gate-label--sel span { color: #1E56E8; }
.mk-dim { opacity: 0.4; }

/* --- destination callout during navigation (nav frame 23:5) ------------- */
.nav-callout { width: 0; height: 0; }
.nav-callout .nc-name {
  position: absolute; left: 0; top: 0;
  font-family: 'FragmentMono', monospace;
  font-size: 8px; letter-spacing: 0.8px; line-height: 10px;
  color: #23272B; white-space: nowrap;
}
.nav-callout .nc-sub {
  position: absolute; left: 0; top: 13px;
  font-family: 'Archivo', sans-serif; font-weight: 500;
  font-size: 9px; line-height: 11px;
  color: #1E56E8; white-space: nowrap;
}

/* --- plan annotation labels (zone text layers from the approved frames) - */
.plan-label { width: 0; height: 0; }
.plan-label span {
  position: absolute; left: 0; top: 0;
  font-family: 'FragmentMono', monospace;
  white-space: nowrap;
}

/* --- you-marker ------------------------------------------------------- */
.you-wrap .you-halo {
  position: absolute; transform: translate(-50%, -50%);
  width: 27px; height: 27px; border-radius: 50%;
  background: rgba(30, 86, 232, 0.16);
}
.you-wrap .you-mk {
  position: absolute; transform: translate(-50%, -50%);
  width: 18px; height: 18px; border-radius: 50%;
  background: #FFFFFF; border: 1.5px solid #1E56E8;
  box-sizing: border-box;
}
.you-wrap .you-core {
  display: block; width: 8px; height: 8px; margin: 3.5px;
  border-radius: 50%; background: #1E56E8;
}
.you-wrap .you-mk--ghost {
  background: rgba(255, 255, 255, 0.7);
  border-color: #9A9DA1;
}
.you-wrap .you-mk--ghost .you-core { background: #9A9DA1; }
.you-floor-tag span {
  position: absolute; transform: translate(-50%, 8px);
  font-family: 'FragmentMono', monospace;
  font-size: 8px; color: #9A9DA1; white-space: nowrap;
}

/* --- level-change transition markers (lift / escalator) ---------------- */
.tx-wrap { width: 0; height: 0; }
.tx-sq {
  position: absolute; transform: translate(-50%, -50%);
  display: flex; align-items: center; justify-content: center;
  width: 13px; height: 13px; border-radius: 3.5px;
  background: #1E56E8; color: #FFFFFF;
  font-family: 'FragmentMono', monospace;
  font-size: 8px; line-height: 13px; text-align: center;
}
.tx-sq--esc { background: #1E56E8; }
.tx-cap span {
  position: absolute; transform: translate(-50%, 10px);
  font-family: 'Archivo', sans-serif; font-weight: 500;
  font-size: 8px; line-height: 10px; color: #1E56E8; white-space: nowrap;
}

.plan-overlay { pointer-events: none; }
`;
