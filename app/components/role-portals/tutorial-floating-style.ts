// Scoped to the tutorial player and its movable surface. No portal or Hub
// navigation/layout styles are changed.
export const tutorialFloatingStyle=`
.help-player-anchor,.help-player-mount{min-width:0}
.help-player-mount{color:var(--text,#243345);font-family:var(--font-family,inherit)}
.help-player-mount .help-media-player{display:grid;gap:8px;min-width:0;margin:0}
.help-player-mount .help-media-player audio{display:none}
.help-player-mount button,.help-player-mount select{font:inherit;color:inherit;background:var(--surface,#fff);border:1px solid var(--border,#dce6e8);border-radius:8px;box-sizing:border-box;padding:8px}
.help-player-mount button{font-size:12px;font-weight:650;min-height:34px;cursor:pointer}
.help-player-mount button:disabled{opacity:.55;cursor:default}
.help-player-mount small{font-size:11px;color:var(--muted,#64748b)}
.help-player-mount .help-media-selectors{display:flex;flex-wrap:wrap;gap:8px}
.help-player-mount .help-media-selectors:empty{display:none}
.help-player-mount .help-media-selectors label{display:grid;gap:5px;flex:1;min-width:110px;font-size:12px;font-weight:700}
.help-player-mount .help-playback,.help-player-mount .help-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.help-player-mount .help-playback input[type=range]{width:auto;flex:1;min-width:80px;accent-color:var(--dashboard-primary,#147d79)}
.help-player-mount .help-media-player>video{display:block;width:100%;object-fit:contain;background:#080b12;border-radius:8px}
.help-player-mount .help-alert{padding:8px;border:1px solid var(--border,#dce6e8);border-radius:8px;background:var(--surface,#fff)}
/* Applies in a workspace, a floating player and a developer preview.
   The actual image—not a limited-height aspect-ratio box—uses the available
   screen. Native aspect ratio remains intact, including portrait video. */
.help-tutorials .help-media-player:fullscreen,
.help-tutorials .help-media-player.help-media-expanded{
 position:fixed!important;inset:0!important;margin:0!important;width:100%!important;height:100%!important;height:100dvh!important;max-width:none!important;max-height:none!important;
 display:flex!important;flex-direction:column!important;gap:8px;justify-content:flex-start!important;
 padding:max(6px,env(safe-area-inset-top)) max(6px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left))!important;
 box-sizing:border-box;background:#080b12!important;color:#fff!important;z-index:2147483647;overflow:hidden
}
.help-tutorials .help-media-player:fullscreen>video,
.help-tutorials .help-media-player.help-media-expanded>video{
 display:block!important;flex:1 1 0!important;width:100%!important;height:0!important;min-height:0!important;max-height:none!important;max-width:none!important;min-width:0!important;
 aspect-ratio:auto!important;object-fit:contain!important;margin:0!important;border-radius:0!important
}
.help-tutorials .help-media-player:fullscreen .help-media-selectors,
.help-tutorials .help-media-player.help-media-expanded .help-media-selectors,
.help-tutorials .help-media-player:fullscreen .help-media-downloads,
.help-tutorials .help-media-player.help-media-expanded .help-media-downloads,
.help-tutorials .help-media-player:fullscreen .help-float-button,
.help-tutorials .help-media-player.help-media-expanded .help-float-button{display:none!important}
.help-tutorials .help-media-player:fullscreen .help-playback,
.help-tutorials .help-media-player.help-media-expanded .help-playback{flex:0 0 auto;display:flex;flex-wrap:wrap;align-items:center;max-width:100%;width:100%}
.help-tutorials .help-media-player:fullscreen button,
.help-tutorials .help-media-player:fullscreen select,
.help-tutorials .help-media-player.help-media-expanded button,
.help-tutorials .help-media-player.help-media-expanded select{background:#1d2938;color:#fff;border-color:#455366}
.help-tutorials .help-media-player:fullscreen small,
.help-tutorials .help-media-player.help-media-expanded small{color:#dbe7f4}
.help-player-mount.help-floating-player{
 position:fixed;z-index:2147483600;display:flex;flex-direction:column;gap:0;margin:0;padding:0;
 color:var(--text,#243345);background:var(--surface,#fff);border:1px solid var(--border,#dce6e8);border-radius:12px;box-shadow:0 10px 32px #07132355;box-sizing:border-box;overflow:hidden
}
.help-floating-header{display:flex;flex:0 0 auto;align-items:center;gap:4px;padding:4px 6px;border-bottom:1px solid var(--border,#dce6e8)}
.help-floating-drag{display:flex;align-items:center;flex:1;min-width:0;gap:5px;cursor:grab;touch-action:none;user-select:none;padding:5px}
.help-floating-drag:active{cursor:grabbing}
.help-floating-drag strong{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.help-floating-header button{min-width:32px;min-height:32px;padding:3px 6px;font-size:16px;line-height:1}
.help-floating-player .help-media-player{display:flex;flex:1 1 auto;flex-direction:column;gap:5px;min-height:0;min-width:0;margin:0;padding:5px 7px 12px;overflow:hidden}
.help-floating-player .help-media-player>video{flex:1 1 0;width:100%;height:0;min-height:0;max-height:none;object-fit:contain;border-radius:5px;aspect-ratio:auto}
.help-floating-minimized .help-media-player{visibility:hidden;pointer-events:none;position:absolute;inset:0}
.help-floating-minimized .help-floating-header{position:relative;z-index:2;min-height:42px;border-bottom:0}
.help-floating-player .help-media-selectors,.help-floating-player .help-media-downloads,.help-floating-player .help-float-button{display:none!important}
.help-floating-player .help-playback{flex:0 0 auto;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.help-floating-player .help-playback input[type=range]{grid-row:1;grid-column:1/4;min-width:0!important;width:100%!important}
.help-floating-player .help-playback>small{grid-row:1;grid-column:4;text-align:right;font-variant-numeric:tabular-nums}
.help-floating-player .help-playback>button,.help-floating-player .help-playback>select{grid-row:2;min-width:0;width:100%;font-size:11px;padding:4px;min-height:32px}
.help-floating-player .help-playback>button[aria-label="Play"],.help-floating-player .help-playback>button[aria-label="Pause"]{grid-column:1}
.help-floating-player .help-playback>button[aria-label="Mute"],.help-floating-player .help-playback>button[aria-label="Unmute"]{grid-column:2}
.help-floating-player .help-playback>select{grid-column:3}
.help-floating-player .help-fullscreen-button{grid-column:4}
.help-floating-player .help-alert{font-size:11px;max-height:65px;overflow:auto}
.help-floating-resize{position:absolute;bottom:0;right:0;width:22px;height:22px;z-index:1;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 50%,var(--muted,#64748b) 51%,transparent 58%,transparent 65%,var(--muted,#64748b) 66%,transparent 73%,transparent 79%,var(--muted,#64748b) 80%,transparent 87%);border-radius:0 0 10px 0}
.help-floating-player:has(.help-media-expanded){overflow:visible}
.help-floating-player:has(.help-media-expanded) .help-floating-header,.help-floating-player:has(.help-media-expanded) .help-floating-resize{visibility:hidden}
@media(max-width:600px){
 .help-workspace-video .help-media-player .help-playback:has(.help-float-button){display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
 .help-workspace-video .help-media-player .help-float-button{grid-row:3!important;grid-column:1/-1!important}
 .help-workspace-video .help-media-player .help-fullscreen-button{grid-column:4!important}
 .help-floating-header button{min-height:36px;min-width:36px}
 .help-floating-resize{width:30px;height:26px}
 .help-floating-player .help-playback>button,.help-floating-player .help-playback>select{min-height:36px}
 .help-tutorials .help-media-player:fullscreen .help-playback,.help-tutorials .help-media-player.help-media-expanded .help-playback{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))}
}
@media print{.help-floating-player{display:none!important}}
`;
