export const tutorialWorkspaceStyle=`
/* Tutorial cards sit on the normal Hub background. Keep the library itself
   light-weight; only an explicitly uploaded cover is fetched for a visible card. */
.help-tutorials .help-cards{grid-template-columns:repeat(auto-fill,minmax(min(100%,235px),1fr));gap:12px;align-items:start}
.help-tutorials .help-cards>article{min-width:0;max-width:420px}
.help-tutorials button.help-tutorial-card{display:flex;flex-direction:column;align-items:stretch;gap:0;min-width:0;width:100%;min-height:0;text-align:left;padding:0;border-radius:12px;overflow:hidden;background:var(--surface,#fff);transition:border-color .15s,box-shadow .15s}
.help-tutorials button.help-tutorial-card:hover,.help-tutorials button.help-tutorial-card:focus-visible{border-color:var(--dashboard-primary,#147d79);box-shadow:0 3px 12px #0002}
.help-tutorial-thumbnail{position:relative;display:grid;place-items:center;isolation:isolate;aspect-ratio:4/3;overflow:hidden;background:linear-gradient(135deg,color-mix(in srgb,var(--dashboard-primary,#147d79) 15%,var(--surface,#fff)),color-mix(in srgb,var(--text,#243345) 10%,var(--surface,#fff)))}
.help-tutorial-thumbnail>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.help-thumbnail-art{width:63%;max-width:170px;aspect-ratio:4/3;display:grid;place-items:center}
.help-art-window{display:block;width:100%;height:83%;border:1px solid color-mix(in srgb,var(--dashboard-primary,#147d79) 28%,var(--border,#dce6e8));border-radius:7px;background:var(--surface,#fff);overflow:hidden;box-shadow:0 6px 14px #00000015}
.help-art-top{display:flex;gap:4px;align-items:center;padding:7px;background:color-mix(in srgb,var(--dashboard-primary,#147d79) 10%,var(--surface,#fff));border-bottom:1px solid var(--border,#dce6e8)}
.help-art-top i{width:4px;height:4px;background:var(--dashboard-primary,#147d79);border-radius:50%}
.help-art-body{display:flex;height:75%;gap:8%;padding:9%}
.help-art-nav{width:21%;height:88%;border-radius:3px;background:color-mix(in srgb,var(--dashboard-primary,#147d79) 18%,var(--surface,#fff))}
.help-art-lines{flex:1;display:flex;flex-direction:column;justify-content:center;gap:12%}
.help-art-lines i{width:100%;height:10%;border-radius:3px;background:color-mix(in srgb,var(--muted,#64748b) 26%,var(--surface,#fff))}
.help-art-lines i:first-child{width:65%;background:var(--dashboard-primary,#147d79)}
.help-art-lines i:last-child{width:78%}
.help-thumbnail-play{position:absolute;bottom:10px;right:10px;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#142234e8;color:white;font-size:13px;box-shadow:0 1px 4px #0003}
.help-thumbnail-play i{display:block;width:0;height:0;border-top:6px solid transparent;border-bottom:6px solid transparent;border-left:10px solid #fff;margin-left:2px}
.help-tutorial-caption{display:grid;padding:12px;gap:5px;min-height:66px;box-sizing:border-box}
.help-tutorial-caption strong{font-size:14px;line-height:1.35;overflow-wrap:anywhere}
.help-tutorial-caption small{line-height:1.45;overflow-wrap:anywhere;font-weight:400}
.help-tutorials .help-tutorial-card+ .help-actions{padding-top:5px}
.help-tutorials .help-bar input{min-height:38px}
.help-tutorials .help-bar select{min-height:38px}

/* Like Documents/Template Designer, this is an edge-to-edge work area,
   not an inset Hub card. Dialog top layer prevents header/transform clipping. */
dialog.help-tutorial-workspace{position:fixed;inset:0;margin:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;box-sizing:border-box;border:0;padding:0;background:var(--bg,var(--background,#edf0f5));color:var(--text,#172033);z-index:2147482000;overflow:hidden;min-height:0}
dialog.help-tutorial-workspace[open]{display:flex;flex-direction:column;gap:0}
dialog.help-tutorial-workspace::backdrop{background:var(--bg,var(--background,#edf0f5))}
.help-workspace-header{display:flex;align-items:center;gap:10px;background:var(--surface,#fff);border-bottom:1px solid var(--border,#dce6e8);padding:max(9px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 9px max(12px,env(safe-area-inset-left));min-height:54px;box-sizing:border-box;flex:0 0 auto}
.help-tutorials .help-workspace-back{flex:none;white-space:nowrap}
.help-workspace-title{display:grid;gap:3px;min-width:0;overflow-wrap:anywhere}
.help-workspace-title strong{font-size:15px;line-height:1.25}
.help-workspace-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:16px max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.help-workspace-content{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(260px,1fr);align-items:start;gap:16px;max-width:1560px;margin:auto}
.help-workspace-content.help-workspace-text-only{grid-template-columns:minmax(0,1fr);max-width:900px}
.help-workspace-video,.help-workspace-instructions,.help-workspace-files{min-width:0;background:var(--surface,#fff);border:1px solid var(--border,#dce6e8);border-radius:10px;padding:12px;box-sizing:border-box}
.help-workspace-video .help-media-player{margin:0}
.help-workspace-video .help-media-player video{aspect-ratio:16/9;max-height:66vh;object-fit:contain;min-height:0;background:#0c1018}
.help-workspace-video .help-media-player[data-device="mobile"] video{aspect-ratio:9/16;width:auto;max-width:100%;height:min(62vh,620px);margin:auto}
.help-workspace-video .help-media-player[data-device="mobile"]:fullscreen video{height:min(75vh,960px);max-height:75vh}
.help-workspace-guide{display:grid;gap:12px;min-width:0}
.help-workspace-instructions{font-size:14px;line-height:1.6;overflow-wrap:anywhere}
.help-workspace-instructions h3,.help-workspace-files h3{font-size:14px;margin:0 0 8px}
.help-workspace-instructions h4{margin:15px 0 5px;font-size:14px}
.help-workspace-instructions ol,.help-workspace-instructions ul{padding-left:24px;margin:8px 0}
.help-workspace-instructions li{margin:5px 0}
.help-workspace-instructions .help-actions{margin-top:14px;padding-top:10px;border-top:1px solid var(--border,#dce6e8)}
.help-workspace-scroll>.help-alert{max-width:1560px;margin:0 auto 10px}
.help-workspace-files .help-resource:last-child{border-bottom:0;padding-bottom:0}
.help-media-player .help-media-selectors:empty{display:none}
@media(max-width:900px){.help-workspace-content{grid-template-columns:minmax(0,1fr);gap:10px;max-width:860px}.help-workspace-scroll{padding:10px}.help-workspace-video{padding:8px}}
@media(max-width:600px){.help-tutorials .help-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.help-tutorial-caption{padding:9px;min-height:62px}.help-tutorial-caption strong{font-size:12px}.help-tutorial-caption small{font-size:10px}.help-thumbnail-play{width:28px;height:28px;right:7px;bottom:7px;font-size:11px}.help-tutorials .help-bar{gap:6px;padding:8px}.help-tutorials .help-bar input{flex-basis:100%}.help-tutorials .help-bar select{flex:1;min-width:0;width:auto}.help-workspace-header{padding:8px;gap:8px}.help-workspace-title strong{font-size:13px}.help-workspace-scroll{padding:8px 6px max(10px,env(safe-area-inset-bottom))}.help-workspace-video,.help-workspace-instructions,.help-workspace-files{padding:9px}.help-workspace-video .help-media-player video{max-height:54vh}.help-workspace-video .help-media-player[data-device="mobile"] video{height:54vh}.help-tutorials .help-workspace-back{min-height:40px}.help-workspace-video .help-playback button,.help-workspace-video .help-playback select{min-height:40px}.help-workspace-instructions .help-actions button{min-height:40px}}
@media(max-width:600px){.help-workspace-video .help-playback{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.help-workspace-video .help-playback input[type=range]{grid-row:1;grid-column:1/4;width:100%!important;min-width:0}.help-workspace-video .help-playback>small{grid-row:1;grid-column:4;text-align:right;font-variant-numeric:tabular-nums}.help-workspace-video .help-playback>button,.help-workspace-video .help-playback>select{grid-row:2;width:100%!important;min-width:0;padding:6px 3px;font-size:11px}.help-workspace-video .help-playback>button[aria-label="Play"],.help-workspace-video .help-playback>button[aria-label="Pause"]{grid-column:1}.help-workspace-video .help-playback>button[aria-label="Mute"],.help-workspace-video .help-playback>button[aria-label="Unmute"]{grid-column:2}.help-workspace-video .help-playback>select{grid-column:3}.help-workspace-video .help-playback>button:last-child{grid-column:4}}
@media(max-width:340px){.help-tutorials .help-cards{grid-template-columns:1fr}}
@media print{dialog.help-tutorial-workspace{display:none!important}}
`;
