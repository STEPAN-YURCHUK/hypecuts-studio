/** Образец для превью дизайна: свежий клип JoeWo с вебкой (кроп — как в утверждённом шаблоне). */
export const DESIGN_SAMPLE = {
    sourcePath: 'исходники/joewo/fresh/f_axion.mp4',
    atSec: 6,
    hook1: 'RELOAD PLEASE',
    hook2: 'joewo begs his team',
    streamer: 'JoeWo',
    streamerUrl: 'twitch.tv/joewo',
    game: 'WARZONE',
    cam: '482:230:1438:354',
    delogo: '540:968:840:78',
};

export const DESIGN_DIR = 'studio/.data/designs';

/** Описание полей дизайна — агенту чата (что можно менять и какие значения допустимы). */
export const DESIGN_SPEC_DOC = `Design JSON (all fields optional, missing ones use defaults):
{
  "layout": "panel" | "full" | "stack" | "float",   // panel: hook panel on top + gameplay below; full: gameplay fills the 9:16 frame, UI on top;
                                // stack: webcam full width on top (webcam.height px), gameplay below — nothing covers the game. With info.show: streamer tag pill centred on the seam,
                                //   hook right under it (top band of the gameplay, far from the crosshair), small @hypecutsgg in the webcam corner; without info: hook on the seam.
                                //   HUD insets with anchor "card" sit inside the webcam block, kill counter = skull badge in its bottom-right corner. pills/border ignored.
                                // float: gameplay fills the frame (colour-graded), webcam = floating card on top (webcam.width/y, border = light frame + shadow),
                                //   streamer tag on the card edge, HUD insets inside the card (anchor "card"), skull kill badge in the card corner,
                                //   big Anton caps hook under the card (long hook → 2 lines, 2nd in accent), @hypecutsgg watermark low. pills ignored.
  "accent": "#C8FF2E",          // main accent colour (lime in HypeCuts brand): hook line 2, borders, lines, highlight
  "background": { "type": "grid" | "solid" | "gradient" | "blur", "color": "#0A0C0A", "color2": "#14261A", "glow": true },
                                // blur = blurred gameplay behind (visible only around the gameplay in panel layout)
  "panel": { "height": 628 },   // panel layout only, 360–900 px of 1920
  "hook": { "color": "#FFFFFF", "color2": null (= accent), "size": 84 (48–110), "italic": true, "decor": true (side lines), "second": true (show hook line 2), "stroke": 8 (0–16, hook outline width px; stack layout), "strokeColor": "#000000", "seconds": 0 (show the hook only for the first N s; 0 = whole clip) },
  "pills": { "show": true, "items": [ { "text": "DAILY CLIPS" | "{platform}" | "{game}" | any text, "style": "pink" | "outline" | "accent" | "solid" } ] },  // max 4
  "webcam": { "enabled": true, "position": "left" | "right" | "center", "scale": 1.0 (0.6–1.5), "radius": 14, "border": true, "height": 640 (stack only, 480–860), "width": 960 (float card, 600–1040), "y": 150 (float card top, 60–500), "borderColor": "#FFFFFF" (float) },
  "info": { "show": true },      // streamer nickname + url + HypeCuts avatar/handle
  "gameplay": { "cropWidth": 950 (600–1400, source px of 1920; smaller = more zoom), "offsetX": 0 (shift crop, px), "grade": false (punchier colours + sharpening) },
  "subtitles": { "show": true, "y": null (auto) | 300–1800, "size": 86 (50–120), "highlight": null (= accent) | "#hex", "italic": true },
  "killCounter": { "show": true },
  "bottomLine": true,            // accent line under the gameplay (panel layout)
  "hud": [ { "name": "killfeed", "src": "140:500:340:230", "x": 24, "y": 1150, "scale": 1.3, "radius": 14, "border": false, "borderColor": null (= accent), "dim": true, "anchor": null | "card" } ]
                                 // anchor "card" (stack/float): x from the webcam block's left edge, y from its BOTTOM edge (negative = up, inside the block)
                                 // up to 4 insets of the game HUD: src = "x:y:w:h" in the 1920x1080 source, placed at (x, y) on the 1080x1920 frame, scaled.
                                 // Warzone (BO6/WZ HUD): own HP + armor plates ≈ "150:941:330:68", killfeed ≈ "140:500:340:230" (moves up with squad size), minimap ≈ "156:68:278:270".
  "hudByStreamer": { "DiazBiffle": { "hp": "150:890:350:68" } }
                                 // per-streamer src override by inset name (streamers set different HUD bounds in game settings)
}
Canvas 1080x1920. App UI (TikTok / Reels / Shorts) covers: top ~150 px, bottom from y≈1480, right column x>940 for y 860–1480.
Never put our text there (hook, subtitles, tags): subtitles.y ≤ 1400, nothing of ours below 1480. Do not cover the middle of the gameplay (crosshair) with text.`;

export const DESIGN_CHAT_SCHEMA = {
    type: 'object',
    properties: {
        spec: { type: 'object', description: 'The FULL new design JSON (not a diff)' },
        name: { type: ['string', 'null'], description: 'New design name if the human asked to rename, else null' },
        replyRu: { type: 'string', description: 'Short answer in Russian: what you changed (or why you could not)' },
    },
    required: ['spec', 'name', 'replyRu'],
};
