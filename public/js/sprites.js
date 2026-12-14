/**
 * 16-bit Retro Pixel Character & Item Sprite Engine.
 * Generates crisp pixel-art offscreen canvases (imageSmoothingEnabled = false)
 * with 8 distinct characters x 4 animation poses (idle, walk1, walk2, dash)
 * tinted dynamically with player or team suit colors!
 */

const CHAR_SPECIES = [
  { name: "여우", head: "#ff8c24", ear: "#ff6b00", muzzle: "#fff3d6", accent: "#ffffff" }, // 0: Fox
  { name: "곰", head: "#a9683d", ear: "#7c4521", muzzle: "#f0cfa8", accent: "#3d2210" }, // 1: Bear
  { name: "고양이", head: "#f4d35e", ear: "#ee964b", muzzle: "#fff9e6", accent: "#ff758f" }, // 2: Cat
  { name: "개구리", head: "#52d147", ear: "#2b9c2b", muzzle: "#d9f99d", accent: "#ffffff" }, // 3: Frog
  { name: "판다", head: "#f8fafc", ear: "#1e293b", muzzle: "#e2e8f0", accent: "#1e293b" }, // 4: Panda
  { name: "사자", head: "#f59e0b", ear: "#b45309", muzzle: "#fef3c7", accent: "#92400e" }, // 5: Lion
  { name: "문어", head: "#c084fc", ear: "#9333ea", muzzle: "#f3e8ff", accent: "#f472b6" }, // 6: Octopus
  { name: "로봇", head: "#94a3b8", ear: "#38bdf8", muzzle: "#0f172a", accent: "#38bdf8" }, // 7: Robot
  { name: "황금 기사", head: "#ffcc00", ear: "#ff3b5c", muzzle: "#1e293b", accent: "#fff3bf", special: true }, // 8: Knight
  { name: "우주인", head: "#f8fafc", ear: "#38bdf8", muzzle: "#f59e0b", accent: "#fde047", special: true }, // 9: Astronaut
];

export function isSpecialCharacter(idx) {
  return Boolean(CHAR_SPECIES[idx % CHAR_SPECIES.length]?.special);
}

export function getCharacterName(idx) {
  return CHAR_SPECIES[idx % CHAR_SPECIES.length]?.name || "캐릭터";
}

function darkenHex(hex, factor = 0.68) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "#ff4d6d");
  if (!m) return "#442233";
  const num = parseInt(m[1], 16);
  const r = Math.max(0, Math.floor(((num >> 16) & 255) * factor));
  const g = Math.max(0, Math.floor(((num >> 8) & 255) * factor));
  const b = Math.max(0, Math.floor((num & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

function lightenHex(hex, amount = 45) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "#ff4d6d");
  if (!m) return "#ff99aa";
  const num = parseInt(m[1], 16);
  const r = Math.min(255, ((num >> 16) & 255) + amount);
  const g = Math.min(255, ((num >> 8) & 255) + amount);
  const b = Math.min(255, (num & 255) + amount);
  return `rgb(${r},${g},${b})`;
}

// Helper to draw a single grid pixel on a 16x16 canvas
function px(ctx, x, y, color, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/**
 * Draw one 16x16 chibi pixel character frame facing RIGHT.
 * pose: "idle" | "walk1" | "walk2" | "dash" | "shame"
 */
function buildCharacterCanvas(speciesIdx, suitColor, pose) {
  const sp = CHAR_SPECIES[speciesIdx % CHAR_SPECIES.length];
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const outline = "#120c1c";
  const suitDark = darkenHex(suitColor, 0.65);
  const suitLight = lightenHex(suitColor, 42);
  const shoe = "#231934";

  // Vertical bob & lean by pose
  const bobY = pose === "walk1" || pose === "walk2" ? -1 : pose === "shame" ? 1 : 0;
  const leanX = pose === "dash" ? 1 : 0;
  const hy = 2 + bobY; // head top y

  // --- 1. LEGS & FEET (animated!) ---
  if (pose === "idle" || pose === "shame") {
    // Standing firmly
    px(ctx, 5, 13, outline, 3, 3);
    px(ctx, 8, 13, outline, 3, 3);
    px(ctx, 6, 13, suitDark, 1, 2);
    px(ctx, 9, 13, suitDark, 1, 2);
    px(ctx, 6, 14, shoe, 2, 1);
    px(ctx, 9, 14, shoe, 2, 1);
  } else if (pose === "walk1") {
    // Left foot forward, right foot back
    px(ctx, 3, 12, outline, 3, 3);
    px(ctx, 4, 13, shoe, 2, 1);
    px(ctx, 9, 13, outline, 4, 3);
    px(ctx, 10, 14, shoe, 2, 1);
  } else if (pose === "walk2") {
    // Right foot forward, left foot back
    px(ctx, 4, 13, outline, 3, 3);
    px(ctx, 5, 14, shoe, 2, 1);
    px(ctx, 10, 12, outline, 3, 3);
    px(ctx, 11, 13, shoe, 2, 1);
  } else if (pose === "dash") {
    // Full sprint legs kicked back + forward!
    px(ctx, 2, 12, outline, 4, 3);
    px(ctx, 3, 13, shoe, 2, 1);
    px(ctx, 10, 13, outline, 4, 3);
    px(ctx, 11, 14, shoe, 2, 1);
  }

  // --- 2. BODY / SUIT ---
  const bx = 4 + leanX;
  const by = 9 + bobY;
  px(ctx, bx, by, outline, 8, 5);
  px(ctx, bx + 1, by + 1, suitColor, 6, 3);
  px(ctx, bx + 1, by + 1, suitLight, 2, 1); // shoulder highlight
  px(ctx, bx + 1, by + 3, suitDark, 6, 1); // belt shadow
  // White stripe on chest for crisp contrast
  px(ctx, bx + 3, by + 2, "#fff7e6", 2, 1);

  // --- 3. ARMS (swinging opposite to legs!) ---
  if (pose === "idle") {
    px(ctx, bx - 1, by + 1, outline, 2, 3);
    px(ctx, bx - 1, by + 2, suitColor, 1, 1);
    px(ctx, bx + 7, by + 1, outline, 2, 3);
    px(ctx, bx + 8, by + 2, suitColor, 1, 1);
  } else if (pose === "shame") {
    // Droopy defeated arms hanging low
    px(ctx, bx - 1, by + 2, outline, 2, 3);
    px(ctx, bx - 1, by + 3, suitDark, 1, 1);
    px(ctx, bx + 7, by + 2, outline, 2, 3);
    px(ctx, bx + 8, by + 3, suitDark, 1, 1);
  } else if (pose === "walk1") {
    // Back arm raised, front arm swinging
    px(ctx, bx - 2, by, outline, 3, 2);
    px(ctx, bx - 1, by + 1, suitLight, 1, 1);
    px(ctx, bx + 7, by + 2, outline, 3, 2);
    px(ctx, bx + 8, by + 2, suitLight, 1, 1);
  } else if (pose === "walk2") {
    px(ctx, bx - 2, by + 2, outline, 3, 2);
    px(ctx, bx - 1, by + 2, suitLight, 1, 1);
    px(ctx, bx + 7, by, outline, 3, 2);
    px(ctx, bx + 8, by + 1, suitLight, 1, 1);
  } else if (pose === "dash") {
    // Both arms swept back like anime/arcade dash!
    px(ctx, bx - 3, by + 1, outline, 4, 2);
    px(ctx, bx - 2, by + 1, suitLight, 2, 1);
    px(ctx, bx + 7, by + 1, outline, 2, 2);
    px(ctx, bx + 8, by + 1, "#fff7e6", 1, 1);
  }

  // --- 4. HEAD & SPECIES EARS / MANE / ANTENNA ---
  const hx = 3 + leanX;
  // Lion mane behind head
  if (speciesIdx === 5) {
    px(ctx, hx - 1, hy, outline, 12, 8);
    px(ctx, hx, hy + 1, sp.ear, 10, 6);
  }

  // Ears / Top features
  if (speciesIdx === 0 || speciesIdx === 2) {
    // Fox / Cat pointy ears
    px(ctx, hx, hy - 2, outline, 3, 3);
    px(ctx, hx + 1, hy - 1, sp.ear, 1, 2);
    px(ctx, hx + 7, hy - 2, outline, 3, 3);
    px(ctx, hx + 8, hy - 1, sp.ear, 1, 2);
  } else if (speciesIdx === 1 || speciesIdx === 4) {
    // Bear / Panda round ears
    px(ctx, hx, hy - 1, outline, 3, 3);
    px(ctx, hx + 1, hy, sp.ear, 1, 1);
    px(ctx, hx + 7, hy - 1, outline, 3, 3);
    px(ctx, hx + 8, hy, sp.ear, 1, 1);
  } else if (speciesIdx === 3) {
    // Frog bulging top eyes
    px(ctx, hx + 1, hy - 1, outline, 3, 3);
    px(ctx, hx + 2, hy, "#ffffff", 1, 1);
    px(ctx, hx + 6, hy - 1, outline, 3, 3);
    px(ctx, hx + 7, hy, "#ffffff", 1, 1);
  } else if (speciesIdx === 6) {
    // Octopus domed head + little tentacles
    px(ctx, hx + 2, hy - 1, outline, 6, 2);
    px(ctx, hx + 3, hy, sp.head, 4, 1);
  } else if (speciesIdx === 7) {
    // Robot antenna
    px(ctx, hx + 4, hy - 2, outline, 2, 3);
    px(ctx, hx + 4, hy - 2, sp.accent, 2, 1);
  } else if (speciesIdx === 8) {
    // Golden Knight red plume crest on helmet!
    px(ctx, hx + 2, hy - 3, outline, 5, 4);
    px(ctx, hx + 3, hy - 2, "#ff3b5c", 3, 2);
    px(ctx, hx + 1, hy - 2, "#ff3b5c", 2, 1);
  } else if (speciesIdx === 9) {
    // Astronaut dome top + small comm antenna
    px(ctx, hx + 2, hy - 1, outline, 6, 2);
    px(ctx, hx + 3, hy, "#e2e8f0", 4, 1);
    px(ctx, hx + 8, hy - 2, "#38bdf8", 1, 2);
  }

  // Main Head block (10x7 with rounded pixel corners)
  px(ctx, hx + 1, hy, outline, 8, 7);
  px(ctx, hx, hy + 1, outline, 10, 5);
  px(ctx, hx + 1, hy + 1, sp.head, 8, 5);

  // Muzzle / Cheeks / Visor
  if (pose === "shame") {
    // Tearful / dizzy T_T expression + pixel sweat drop!
    px(ctx, hx + 2, hy + 2, "#120c1c", 2, 1);
    px(ctx, hx + 2, hy + 3, "#4dabf7", 1, 2); // left tear streak
    px(ctx, hx + 6, hy + 2, "#120c1c", 2, 1);
    px(ctx, hx + 7, hy + 3, "#4dabf7", 1, 2); // right tear streak
    // Sad wavy mouth
    px(ctx, hx + 4, hy + 4, "#120c1c", 3, 1);
    // Sweat drop floating near temple
    px(ctx, hx + 9, hy, "#38bdf8", 2, 2);
    px(ctx, hx + 10, hy, "#e0f2fe", 1, 1);
  } else if (speciesIdx === 7) {
    // Robot glowing cyber visor
    px(ctx, hx + 2, hy + 2, "#0f172a", 7, 3);
    px(ctx, hx + 4, hy + 3, "#38bdf8", 2, 1);
    px(ctx, hx + 7, hy + 3, "#38bdf8", 2, 1);
  } else if (speciesIdx === 8) {
    // Golden Knight T-visor helmet slit + shiny trim
    px(ctx, hx + 2, hy + 1, "#fff3bf", 6, 1);
    px(ctx, hx + 2, hy + 2, "#120c1c", 7, 2);
    px(ctx, hx + 5, hy + 4, "#120c1c", 2, 2);
    px(ctx, hx + 4, hy + 2, "#38bdf8", 1, 1);
    px(ctx, hx + 7, hy + 2, "#38bdf8", 1, 1);
  } else if (speciesIdx === 9) {
    // Astronaut reflective gold space visor
    px(ctx, hx + 2, hy + 1, "#0f172a", 7, 5);
    px(ctx, hx + 3, hy + 2, "#f59e0b", 5, 3);
    px(ctx, hx + 3, hy + 2, "#fef08a", 2, 1);
  } else {
    // Soft muzzle/snout facing slightly right
    px(ctx, hx + 4, hy + 4, sp.muzzle, 4, 2);
    // Panda dark eye patches
    if (speciesIdx === 4) {
      px(ctx, hx + 2, hy + 2, "#1e293b", 2, 2);
      px(ctx, hx + 6, hy + 2, "#1e293b", 2, 2);
      px(ctx, hx + 3, hy + 2, "#ffffff", 1, 1);
      px(ctx, hx + 7, hy + 2, "#ffffff", 1, 1);
    } else if (speciesIdx === 3) {
      // Frog pupils inside top eyes + big smile
      px(ctx, hx + 2, hy, "#120c1c", 1, 1);
      px(ctx, hx + 7, hy, "#120c1c", 1, 1);
      px(ctx, hx + 4, hy + 4, "#120c1c", 4, 1);
    } else {
      // Crisp pixel eyes looking right!
      px(ctx, hx + 3, hy + 2, "#120c1c", 1, 2);
      px(ctx, hx + 7, hy + 2, "#120c1c", 1, 2);
      // Cute blush / nose pixel
      px(ctx, hx + 5, hy + 4, speciesIdx === 2 || speciesIdx === 6 ? sp.accent : "#120c1c", 1, 1);
    }
  }

  return c;
}

// Pixel Crown (12x9)
function buildCrownCanvas() {
  const c = document.createElement("canvas");
  c.width = 12;
  c.height = 9;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const O = "#120c1c";
  const G = "#ffcc00";
  const L = "#fff3a1";
  const D = "#d97706";
  const R = "#ff3b5c";
  const B = "#38bdf8";

  const rows = [
    "..O..OO..O..",
    ".OGOOGGOGO..",
    ".OGLOGGLGO..",
    ".OGGGGGGG.O.",
    ".OGRGGBGGO..",
    ".OGGGGGGG.O.",
    ".ODDDDDDDO..",
    "..OOOOOOO...",
  ];
  const pal = { O, G, L, D, R, B };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (pal[ch]) px(ctx, x, y + 1, pal[ch]);
    }
  });
  return c;
}

// Pixel Power Orb Bolt (12x12)
function buildOrbCanvas() {
  const c = document.createElement("canvas");
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const O = "#120c1c";
  const Y = "#ffcc00";
  const W = "#ffffff";
  const A = "#ff8c00";
  const rows = [
    "....OOOO....",
    "..OOYYYYOO..",
    ".OYYWWWWYYO.",
    ".OYWWYYYAAO.",
    "OYWWYYYYAAAO",
    "OYWWWWWWAAAO",
    "OYYYYYWWAAAO",
    "OYYYYWWAAAAO",
    ".OYYWWAAAAO.",
    ".OYWWAAAAAO.",
    "..OOAAAAOO..",
    "....OOOO....",
  ];
  const pal = { O, Y, W, A };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (pal[ch]) px(ctx, x, y, pal[ch]);
    }
  });
  return c;
}

// Pixel Watcher Doll for Red Light (16x16)
function buildWatcherCanvas(lightState) {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const O = "#120c1c";
  const body = lightState === "RED" ? "#ff3b5c" : lightState === "YELLOW" ? "#ffcc00" : "#38d9a9";
  const metal = "#475569";
  const light = "#cbd5e1";

  // Square retro robot head
  px(ctx, 2, 2, O, 12, 12);
  px(ctx, 3, 3, metal, 10, 10);
  px(ctx, 3, 3, light, 10, 2);
  // Antenna
  px(ctx, 7, 0, O, 2, 2);
  px(ctx, 7, 0, body, 2, 1);

  if (lightState === "GREEN") {
    // Turned away / sleeping visor
    px(ctx, 4, 6, "#1e293b", 8, 4);
    px(ctx, 5, 8, "#38d9a9", 2, 1);
    px(ctx, 9, 8, "#38d9a9", 2, 1);
  } else if (lightState === "YELLOW") {
    // Turning head! Warning visor
    px(ctx, 3, 6, "#1e293b", 8, 4);
    px(ctx, 4, 7, "#ffcc00", 2, 2);
    px(ctx, 8, 7, "#ffcc00", 2, 2);
  } else {
    // Glowing angry RED scanner eyes facing LEFT toward players!
    px(ctx, 3, 5, "#0f0514", 9, 6);
    px(ctx, 4, 6, "#ff3b5c", 3, 3);
    px(ctx, 5, 7, "#ffffff", 1, 1);
    px(ctx, 8, 6, "#ff3b5c", 3, 3);
    px(ctx, 9, 7, "#ffffff", 1, 1);
  }
  return c;
}

// Pixel Chair for Safe Zone / Musical Chairs (16x16)
function buildChairCanvas() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const O = "#120c1c";
  const W = "#b86f38"; // warm wood
  const L = "#e09f5a"; // wood highlight
  const D = "#75411c"; // wood shadow
  const R = "#ff3b5c"; // red velvet cushion
  const P = "#ff8787"; // cushion highlight
  const G = "#ffcc00"; // gold studs

  const rows = [
    "...OOOOOOOOOO...",
    "..OLLLLLLLLLLO..",
    "..OLGWWWWWWGLO..",
    "..OLWWRRRRWWLO..",
    "..OLWRPPPPRWLO..",
    "..OLWRRRRRRWLO..",
    "..ODDDDDDDDDDO..",
    ".OOLLLLLLLLLLOO.",
    "OLWRRRRRRRRRRWLO",
    "OLWRPPPPPPPPRWLO",
    "OODDDDDDDDDDDDOO",
    "..OOWO....OWOO..",
    "..OWDO....ODWO..",
    "..OWDO....ODWO..",
    "..OODO....ODOO..",
    "...OO......OO...",
  ];
  const pal = { O, W, L, D, R, P, G };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (pal[ch]) px(ctx, x, y, pal[ch]);
    }
  });
  return c;
}

// 24x24 16-bit Retro Boss Monster (horned dungeon ogre/demon)
// pose: "walk1" | "walk2" | "charge" | "stun"
function buildMonsterCanvas(pose) {
  const c = document.createElement("canvas");
  c.width = 24;
  c.height = 24;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const O = "#0d0714";
  const body = pose === "charge" ? "#d92646" : pose === "stun" ? "#5f4b8b" : "#7c2d8a";
  const bodyLight = pose === "charge" ? "#ff5c77" : pose === "stun" ? "#8c7ab8" : "#a844b8";
  const bodyDark = pose === "charge" ? "#8f112a" : "#4b1757";
  const belly = pose === "charge" ? "#ffccd5" : "#d0a2de";
  const horn = "#ffd43b";
  const hornDark = "#d97706";
  const eye = pose === "charge" ? "#fff3bf" : "#ff2a55";
  const fang = "#ffffff";

  const bob = pose === "walk1" ? -1 : pose === "walk2" ? 0 : 0;

  // 1. Thick stomping legs
  if (pose === "walk1") {
    px(ctx, 4, 18, O, 6, 5);
    px(ctx, 5, 19, bodyDark, 4, 3);
    px(ctx, 14, 19, O, 6, 5);
    px(ctx, 15, 20, bodyDark, 4, 3);
  } else if (pose === "walk2") {
    px(ctx, 4, 19, O, 6, 5);
    px(ctx, 5, 20, bodyDark, 4, 3);
    px(ctx, 14, 18, O, 6, 5);
    px(ctx, 15, 19, bodyDark, 4, 3);
  } else if (pose === "charge") {
    px(ctx, 2, 18, O, 7, 5);
    px(ctx, 3, 19, bodyDark, 5, 3);
    px(ctx, 15, 19, O, 7, 5);
    px(ctx, 16, 20, bodyDark, 5, 3);
  } else {
    px(ctx, 5, 19, O, 5, 5);
    px(ctx, 6, 20, bodyDark, 3, 3);
    px(ctx, 14, 19, O, 5, 5);
    px(ctx, 15, 20, bodyDark, 3, 3);
  }

  // 2. Massive torso & shoulders
  const ty = 5 + bob;
  px(ctx, 4, ty, O, 16, 15);
  px(ctx, 3, ty + 2, O, 18, 11);
  px(ctx, 5, ty + 1, body, 14, 13);
  px(ctx, 4, ty + 3, body, 16, 9);
  // Top highlight & belly armor
  px(ctx, 6, ty + 1, bodyLight, 12, 2);
  px(ctx, 7, ty + 9, belly, 10, 4);
  px(ctx, 5, ty + 12, bodyDark, 14, 2);

  // 3. Clawed arms
  const armL = pose === "walk1" ? ty + 4 : pose === "charge" ? ty + 3 : ty + 6;
  const armR = pose === "walk2" ? ty + 4 : pose === "charge" ? ty + 3 : ty + 6;
  px(ctx, 0, armL, O, 4, 6);
  px(ctx, 1, armL + 1, bodyLight, 2, 4);
  px(ctx, 1, armL + 5, horn, 1, 1);
  px(ctx, 20, armR, O, 4, 6);
  px(ctx, 21, armR + 1, bodyLight, 2, 4);
  px(ctx, 22, armR + 5, horn, 1, 1);

  // 4. Curved Boss Horns
  px(ctx, 3, ty - 4, O, 4, 5);
  px(ctx, 4, ty - 3, horn, 2, 3);
  px(ctx, 5, ty - 1, hornDark, 1, 1);
  px(ctx, 17, ty - 4, O, 4, 5);
  px(ctx, 18, ty - 3, horn, 2, 3);
  px(ctx, 18, ty - 1, hornDark, 1, 1);

  // 5. Eyes & Angry Brow
  if (pose === "stun") {
    // Dizzy X-eyes!
    px(ctx, 7, ty + 4, O, 3, 3);
    px(ctx, 7, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 9, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 8, ty + 5, "#ffcc00", 1, 1);
    px(ctx, 7, ty + 6, "#ffcc00", 1, 1);
    px(ctx, 9, ty + 6, "#ffcc00", 1, 1);

    px(ctx, 14, ty + 4, O, 3, 3);
    px(ctx, 14, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 16, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 15, ty + 5, "#ffcc00", 1, 1);
    px(ctx, 14, ty + 6, "#ffcc00", 1, 1);
    px(ctx, 16, ty + 6, "#ffcc00", 1, 1);
  } else {
    // Angry slanted brows + glowing eyes
    px(ctx, 6, ty + 3, O, 4, 4);
    px(ctx, 7, ty + 4, eye, 3, 2);
    px(ctx, 9, ty + 4, "#ffffff", 1, 1);

    px(ctx, 14, ty + 3, O, 4, 4);
    px(ctx, 14, ty + 4, eye, 3, 2);
    px(ctx, 16, ty + 4, "#ffffff", 1, 1);
  }

  // 6. Chomp Mouth & Fangs
  const mouthH = pose === "charge" ? 4 : 3;
  px(ctx, 7, ty + 8, O, 10, mouthH);
  px(ctx, 8, ty + 8, fang, 2, 2);
  px(ctx, 14, ty + 8, fang, 2, 2);
  if (pose === "charge") {
    px(ctx, 10, ty + 10, "#ff4d6d", 4, 1);
  }

  return c;
}

class SpriteBank {
  constructor() {
    this.cache = new Map();
    this.crown = buildCrownCanvas();
    this.orb = buildOrbCanvas();
    this.chair = buildChairCanvas();
    this.monster = {
      walk1: buildMonsterCanvas("walk1"),
      walk2: buildMonsterCanvas("walk2"),
      charge: buildMonsterCanvas("charge"),
      stun: buildMonsterCanvas("stun"),
    };
    this.watchers = {
      GREEN: buildWatcherCanvas("GREEN"),
      YELLOW: buildWatcherCanvas("YELLOW"),
      RED: buildWatcherCanvas("RED"),
    };
  }

  getCharacter(speciesIdx, suitColor, pose) {
    const key = `${speciesIdx % CHAR_SPECIES.length}_${suitColor}_${pose}`;
    let spr = this.cache.get(key);
    if (!spr) {
      spr = buildCharacterCanvas(speciesIdx, suitColor, pose);
      this.cache.set(key, spr);
    }
    return spr;
  }

  getCharacterDataUrl(speciesIdx, suitColor, pose = "idle", scale = 3) {
    const key = `url_${speciesIdx % CHAR_SPECIES.length}_${suitColor}_${pose}_${scale}`;
    let url = this.cache.get(key);
    if (!url) {
      const spr = this.getCharacter(speciesIdx, suitColor, pose);
      const out = document.createElement("canvas");
      out.width = 16 * scale;
      out.height = 16 * scale;
      const ctx = out.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(spr, 0, 0, out.width, out.height);
      url = out.toDataURL();
      this.cache.set(key, url);
    }
    return url;
  }
}

export const sprites = new SpriteBank();
