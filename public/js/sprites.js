/**
 * 16-bit Retro 24x24 Pixel Character & Item Sprite Engine.
 * 12 wildly distinct silhouettes:
 *   0..8  : 9 quirky / meme base characters
 *   9..11 : 3 deluxe hidden characters with exclusive aura & dash trail palettes!
 * Each character renders cleanly across 5 poses: idle, walk1, walk2, dash, shame.
 */

export const CHARACTER_META = [
  {
    id: 0,
    icon: "☕",
    name: "걸어다니는 아아",
    tag: "커피내기 상징 · 얼음 동동 빨대 질주",
    special: false,
  },
  {
    id: 1,
    icon: "🧻",
    name: "두루마리 휴지",
    tag: "펄럭펄럭 휴지 꼬리가 풀리며 도주",
    special: false,
  },
  {
    id: 2,
    icon: "💼",
    name: "야근 김대리",
    tag: "다크서클 + 서류가방 · 꼴찌 시 영혼 이탈",
    special: false,
  },
  {
    id: 3,
    icon: "😎",
    name: "칠가이 (여유남)",
    tag: "주머니에 손 꽂고 세상 평온하게 생존",
    special: false,
  },
  {
    id: 4,
    icon: "🍙",
    name: "삼각김밥",
    tag: "완전체 삼각형 실루엣 · 편의점 1번 띠",
    special: false,
  },
  {
    id: 5,
    icon: "💩",
    name: "당당한 똥",
    tag: "뻔뻔 선글라스 국룰 · 꼴찌 화면 시너지 MAX",
    special: false,
  },
  {
    id: 6,
    icon: "🌵",
    name: "화분 선인장",
    tag: "꽃 달고 토분째로 깡총깡총 뛰어다님",
    special: false,
  },
  {
    id: 7,
    icon: "🗿",
    name: "모아이 석상",
    tag: "무표정으로 밀치기 시전하는 돌 석상 밈",
    special: false,
  },
  {
    id: 8,
    icon: "🚀",
    name: "우주인",
    tag: "골드 반사 돔 헬멧 + 불꽃 제트팩 장착",
    special: false,
  },
  {
    id: 9,
    icon: "⚔️",
    name: "황금 기사",
    tag: "★ 히든 · 진홍 망토 & 성검 + 황금 별빛 잔상",
    special: true,
    auraColors: ["#ffcc00", "#fff3bf"],
    trailColors: ["#ffcc00", "#fff3bf", "#ffd43b"],
  },
  {
    id: 10,
    icon: "🐉",
    name: "픽셀 드래곤",
    tag: "★ 히든 · 펄럭 날개 & 뿔 + 화염 불티 트레일",
    special: true,
    auraColors: ["#ff6b00", "#ffd43b"],
    trailColors: ["#ff5900", "#ffd43b", "#ff3b5c"],
  },
  {
    id: 11,
    icon: "🐰",
    name: "우사기(짭)",
    tag: "★ 히든 · 야하! 토벌봉 + 핑크·골드 별빛 잔상",
    special: true,
    auraColors: ["#ff85b3", "#ffe066"],
    trailColors: ["#ff85b3", "#ffe066", "#ffffff"],
  },
];

export function isSpecialCharacter(idx) {
  return Boolean(CHARACTER_META[Math.abs(idx || 0) % CHARACTER_META.length]?.special);
}

export function getCharacterName(idx) {
  return CHARACTER_META[Math.abs(idx || 0) % CHARACTER_META.length]?.name || "캐릭터";
}

export function getCharacterMeta(idx) {
  return CHARACTER_META[Math.abs(idx || 0) % CHARACTER_META.length] || CHARACTER_META[0];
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

// Low-level canvas pixel helper
function px(ctx, x, y, color, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// 24x24 grid painting helpers (exact match to verified preview artwork)
function makeGrid() {
  return Array.from({ length: 24 }, () => Array(24).fill("."));
}

function gRect(g, x, y, w, h, ch) {
  for (let yy = y; yy < y + h; yy++) {
    if (yy < 0 || yy >= 24) continue;
    for (let xx = x; xx < x + w; xx++) {
      if (xx < 0 || xx >= 24) continue;
      g[yy][xx] = ch;
    }
  }
}

function gPt(g, x, y, ch) {
  if (x >= 0 && x < 24 && y >= 0 && y < 24) g[y][x] = ch;
}

function gRows(g, ox, oy, rows) {
  for (let dy = 0; dy < rows.length; dy++) {
    const row = rows[dy];
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx];
      if (ch !== ".") gPt(g, ox + dx, oy + dy, ch);
    }
  }
}

function drawStdLegs(g, pose, legC = "L", shoeC = "K", yBase = 18) {
  if (pose === "idle" || pose === "shame") {
    gRect(g, 8, yBase, 3, 5, "O");
    gRect(g, 9, yBase, 1, 2, legC);
    gRect(g, 9, yBase + 2, 2, 2, shoeC);
    gRect(g, 13, yBase, 3, 5, "O");
    gRect(g, 14, yBase, 1, 2, legC);
    gRect(g, 14, yBase + 2, 2, 2, shoeC);
  } else if (pose === "walk1") {
    gRect(g, 6, yBase, 4, 4, "O");
    gRect(g, 7, yBase, 2, 1, legC);
    gRect(g, 7, yBase + 1, 2, 2, shoeC);
    gRect(g, 13, yBase, 5, 5, "O");
    gRect(g, 14, yBase, 2, 2, legC);
    gRect(g, 14, yBase + 2, 3, 2, shoeC);
  } else if (pose === "walk2") {
    gRect(g, 7, yBase, 5, 5, "O");
    gRect(g, 8, yBase, 2, 2, legC);
    gRect(g, 8, yBase + 2, 3, 2, shoeC);
    gRect(g, 14, yBase, 4, 4, "O");
    gRect(g, 15, yBase, 2, 1, legC);
    gRect(g, 15, yBase + 1, 2, 2, shoeC);
  } else if (pose === "dash") {
    gRect(g, 5, yBase - 1, 5, 4, "O");
    gRect(g, 6, yBase, 2, 1, legC);
    gRect(g, 6, yBase + 1, 3, 1, shoeC);
    gRect(g, 13, yBase, 5, 5, "O");
    gRect(g, 14, yBase, 2, 2, legC);
    gRect(g, 14, yBase + 2, 3, 2, shoeC);
  }
}

function drawShameTears(g, lx, rx, ey) {
  gRect(g, lx, ey, 3, 1, "O");
  gRect(g, lx + 1, ey + 1, 1, 3, "T");
  gRect(g, rx, ey, 3, 1, "O");
  gRect(g, rx + 1, ey + 1, 1, 3, "T");
  gRect(g, Math.floor((lx + rx) / 2), ey + 3, 3, 1, "O");
  gRect(g, Math.min(21, rx + 4), Math.max(2, ey - 3), 2, 3, "T");
  gPt(g, Math.min(22, rx + 5), Math.max(2, ey - 3), "W");
}

function renderGridToCanvas(g, pal) {
  const c = document.createElement("canvas");
  c.width = 24;
  c.height = 24;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < 24; y++) {
    const row = g[y];
    for (let x = 0; x < 24; x++) {
      const ch = row[x];
      if (ch !== "." && pal[ch]) {
        ctx.fillStyle = pal[ch];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

// ==================== 12 UNIQUE 24x24 CHARACTER BUILDERS ====================

function buildAmericano(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "K", "W", 18);

  if (pose === "shame") {
    gRows(g, 10, 2 + bob, ["OOOO..", "OGRRO.", "...GR.", "...OO."]);
  } else {
    gRows(g, 11 + lean, 0 + bob, ["...OOOO", "..OGRGO", ".OGR.OO", ".OGRO..", ".OGRO.."]);
  }

  gRows(g, 6 + lean, 4 + bob, [
    "..OOOOOOOO..",
    ".OLLLLLLLLOO",
    "OOWWWWWWWWOO",
    "OOOOOOOOOOOO",
  ]);

  gRows(g, 6 + lean, 8 + bob, [
    "OBBIIBBIIBBO",
    "OBWIIBBWIIBO",
    "OBBIIBBIIBBO",
    ".OBBBBBBBBO.",
    ".OCCCCCCCCO.",
    ".OCEEEEEECO.",
    ".OCEEEEEECO.",
    ".OSSSSSSSSO.",
    ".OCCCCCCCCO.",
    "..OBBBBBBO..",
    "..OBDDDDBO..",
    "...OOOOOO...",
  ]);

  const ay = 13 + bob;
  if (pose === "dash") {
    gRect(g, 3, ay, 4, 2, "O"); gRect(g, 4, ay, 2, 1, "W");
    gRect(g, 18, ay - 1, 3, 2, "O"); gPt(g, 19, ay - 1, "W");
  } else if (pose === "walk1") {
    gRect(g, 4, ay - 1, 3, 2, "O"); gPt(g, 5, ay - 1, "W");
    gRect(g, 17, ay + 1, 3, 2, "O"); gPt(g, 18, ay + 1, "W");
  } else if (pose === "walk2") {
    gRect(g, 4, ay + 1, 3, 2, "O"); gPt(g, 5, ay + 1, "W");
    gRect(g, 17, ay - 1, 3, 2, "O"); gPt(g, 18, ay - 1, "W");
  } else if (pose === "shame") {
    gRect(g, 5, ay + 1, 2, 4, "O"); gPt(g, 5, ay + 2, "W");
    gRect(g, 17, ay + 1, 2, 4, "O"); gPt(g, 18, ay + 2, "W");
  } else {
    gRect(g, 5, ay, 2, 3, "O"); gPt(g, 5, ay + 1, "W");
    gRect(g, 17, ay, 2, 3, "O"); gPt(g, 18, ay + 1, "W");
  }

  if (pose === "shame") {
    drawShameTears(g, 9 + lean, 13 + lean, 13 + bob);
  } else {
    gRect(g, 9 + lean, 13 + bob, 2, 2, "O"); gPt(g, 10 + lean, 13 + bob, "W");
    gRect(g, 14 + lean, 13 + bob, 2, 2, "O"); gPt(g, 15 + lean, 13 + bob, "W");
    gRect(g, 12 + lean, 15 + bob, 2, 1, "O");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", W: "#ffffff", L: "#dbeafe", I: "#7dd3fc",
    B: "#4a2511", D: "#2b1206", G: "#12b886", R: "#51cf66",
    C: "#c88d55", E: "#e6b88a", S, K: "#64748b", T: "#38bdf8",
  });
}

function buildToiletPaper(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "S", "W", 18);

  gRows(g, 7 + lean, 3 + bob, [
    "..OOOOOOOO..",
    ".OWWCCCCWWO.",
    "OWWCBBBBBWWO",
    "OWWWCCCCWWWO",
    "OOWWWWWWWWOO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OSSSSSSSSSSO",
    "OSDDDDDDDDSO",
    "OWWWWWWWWWWO",
    ".OWGGGGGWO..",
    "..OOOOOOOO..",
  ]);

  if (pose === "dash") {
    gRows(g, 0, 8 + bob, ["OOOOOOOOO", "OWWWWWWWW", "OWWGGWWWW", "OWWWWWWWW", "OOOOOOOO."]);
  } else if (pose === "walk2") {
    gRows(g, 1, 10 + bob, ["OOOOOOOO", "OWWWWWWW", "OWWGGWWW", "OWWWWWWW", ".OOOOOOO"]);
  } else if (pose === "shame") {
    gRows(g, 2, 12 + bob, ["OOOOOO", "OWWWWW", "OWGGWW", "OWWWWW", ".OOOOO"]);
  } else {
    gRows(g, 1, 9 + bob, [".OOOOOOO", "OWWWWWWW", "OWWGWWWW", "OWWWWWWW", "OOOOOOO."]);
  }

  const ay = 12 + bob;
  if (pose === "dash") {
    gRect(g, 18, ay - 1, 4, 2, "O"); gRect(g, 19, ay - 1, 2, 1, "W");
  } else if (pose === "shame") {
    gRect(g, 18, ay + 2, 2, 4, "O"); gPt(g, 19, ay + 3, "G");
  } else {
    gRect(g, 18, ay, 3, 2, "O"); gPt(g, 19, ay, "W");
  }

  if (pose === "shame") {
    drawShameTears(g, 9 + lean, 14 + lean, 9 + bob);
  } else {
    gRect(g, 10 + lean, 9 + bob, 2, 2, "O"); gPt(g, 11 + lean, 9 + bob, "W");
    gRect(g, 15 + lean, 9 + bob, 2, 2, "O"); gPt(g, 16 + lean, 9 + bob, "W");
    gPt(g, 9 + lean, 11 + bob, "P"); gPt(g, 17 + lean, 11 + bob, "P");
    gRect(g, 12 + lean, 11 + bob, 3, 1, "O");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", W: "#ffffff", G: "#cbd5e1", C: "#c89d7c",
    B: "#5c3a21", P: "#ff8fa3", S, D: darkenHex(S, 0.65), T: "#38bdf8",
  });
}

function buildOfficeWorker(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "N", "B", 18);

  gRows(g, 5 + lean, 1 + bob, [
    "...OO..OO...",
    "..OHHOOHHO..",
    ".OHHHHHHHHO.",
    "OHHHHHHHHHHO",
    "OHHFFFFFFHHO",
    "OHFFFFFFFFHO",
    "OFFFFFFFFFFO",
    "OFFFFFFFFFFO",
    ".OFFFFFFFFO.",
    "..OOOOOOOO..",
  ]);

  gRows(g, 6 + lean, 11 + bob, [
    ".OOWWSSWWOO.",
    "ONNWWSSWWNNO",
    "ONNWWSSWWNNO",
    "ONNNWSSWNNNO",
    "ONNNNSSNNNNO",
    ".ONNNNNNNNO.",
    ".ONNNNNNNNO.",
    "..OOOOOOOO..",
  ]);

  if (pose === "shame") {
    gRows(g, 16, 17, ["..OOO..", "OOBBBOO", "OBBGBBO", "OBBBBBO", "OOOOOOO"]);
    // Tiny ghost soul floating away on defeat!
    gRows(g, 17, 1, [".OOO.", "OWWWO", "OWOWO", "OWWWO", ".O.O."]);
  } else {
    const bx = 17 + lean;
    const by = pose === "dash" ? 12 + bob : pose === "walk2" ? 14 + bob : 13 + bob;
    gRect(g, 16 + lean, by - 1, 3, 2, "O"); gPt(g, 17 + lean, by - 1, "F");
    gRows(g, bx, by, [".OOOO.", "OBBBBO", "OBGGBO", "OBBBBO", "OOOOOO"]);
    const armY = pose === "walk1" ? 12 + bob : 13 + bob;
    gRect(g, 4 + lean, armY, 3, 3, "O"); gPt(g, 5 + lean, armY + 1, "N");
  }

  if (pose === "shame") {
    drawShameTears(g, 7 + lean, 12 + lean, 6 + bob);
  } else {
    gRect(g, 8 + lean, 6 + bob, 2, 2, "W"); gPt(g, 9 + lean, 7 + bob, "O");
    gRect(g, 8 + lean, 8 + bob, 2, 1, "U");
    gRect(g, 13 + lean, 6 + bob, 2, 2, "W"); gPt(g, 14 + lean, 7 + bob, "O");
    gRect(g, 13 + lean, 8 + bob, 2, 1, "U");
    gRect(g, 10 + lean, 9 + bob, 3, 1, "O");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", H: "#262335", F: "#fde4cf", U: "#7c6f9f",
    W: "#ffffff", S, N: "#475569", B: "#b45309", G: "#ffcc00", T: "#38bdf8",
  });
}

function buildChillGuy(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "J", "R", 18);

  gRows(g, 4 + lean, 2 + bob, [
    "....OOOOOO......",
    "...OCCCCCCOO....",
    "..OEECCCCCCCOO..",
    ".OEECCCCCCCCCCOO",
    ".OEECCCCCCCCCCOO",
    ".OEECCCCCCCCCCCO",
    ".OEECCCCCCCCCCOO",
    "..OOCCCCCCCCOO..",
    "....OCCCCCCOO...",
    ".....OOOOOO.....",
  ]);

  gRows(g, 5 + lean, 11 + bob, [
    "..OOOOOOOO..",
    ".OSSSSSSSSO.",
    "OSSLLLLLLSSO",
    "OSSSSSSSSSSO",
    "OSSOOSSOOSSO",
    "OJJJJJJJJJJO",
    ".OJJJJJJJJO.",
    "..OOOOOOOO..",
  ]);

  if (pose === "shame") {
    drawShameTears(g, 9 + lean, 13 + lean, 5 + bob);
  } else {
    gRect(g, 9 + lean, 5 + bob, 3, 1, "O");
    gRect(g, 10 + lean, 6 + bob, 2, 1, "W"); gPt(g, 11 + lean, 6 + bob, "O");
    gRect(g, 13 + lean, 5 + bob, 3, 1, "O");
    gRect(g, 14 + lean, 6 + bob, 2, 1, "W"); gPt(g, 15 + lean, 6 + bob, "O");
    gRect(g, 18 + lean, 6 + bob, 2, 2, "O");
    gRect(g, 13 + lean, 8 + bob, 4, 1, "O");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", C: "#c88d55", E: "#6b4226", S,
    L: darkenHex(S, 0.78), J: "#2563eb", R: "#ef4444", W: "#ffffff", T: "#38bdf8",
  });
}

function buildOnigiri(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "W", "R", 18);

  gRows(g, 3 + lean, 2 + bob, [
    ".......OOOO.......",
    "......ORWWRO......",
    "......ORRRRO......",
    ".....OWWWWWWO.....",
    ".....OWWWWWWO.....",
    "....OWWNNNNWWO....",
    "....ONNNNNNNNO....",
    "...ONNNNNNNNNNO...",
    "...ONNNNNNNNNNO...",
    "..ONNNNNNNNNNNNO..",
    "..ONNNNNNNNNNNNO..",
    ".ONNNNNNNNNNNNNNO.",
    ".OSSSSSSSSSSSSSSO.",
    "OOWWNNNNNNNNNNWWOO",
    "OWWWNNNNNNNNNNWWWO",
    ".OOOOOOOOOOOOOOOO.",
  ]);

  const ay = 13 + bob;
  if (pose === "dash") {
    gRect(g, 1, ay, 3, 2, "O"); gPt(g, 2, ay, "W");
    gRect(g, 20, ay - 1, 3, 2, "O"); gPt(g, 21, ay - 1, "W");
  } else if (pose === "walk1") {
    gRect(g, 2, ay - 1, 2, 3, "O"); gPt(g, 2, ay, "W");
    gRect(g, 19, ay + 1, 2, 3, "O"); gPt(g, 20, ay + 2, "W");
  } else if (pose === "walk2") {
    gRect(g, 2, ay + 1, 2, 3, "O"); gPt(g, 2, ay + 2, "W");
    gRect(g, 19, ay - 1, 2, 3, "O"); gPt(g, 20, ay, "W");
  } else if (pose === "shame") {
    gRect(g, 2, ay + 2, 2, 3, "O"); gPt(g, 2, ay + 3, "W");
    gRect(g, 19, ay + 2, 2, 3, "O"); gPt(g, 20, ay + 3, "W");
  } else {
    gRect(g, 2, ay, 2, 3, "O"); gPt(g, 2, ay + 1, "W");
    gRect(g, 19, ay, 2, 3, "O"); gPt(g, 20, ay + 1, "W");
  }

  if (pose === "shame") {
    drawShameTears(g, 8 + lean, 13 + lean, 10 + bob);
  } else {
    gRect(g, 8 + lean, 10 + bob, 2, 2, "W"); gPt(g, 9 + lean, 11 + bob, "O");
    gRect(g, 14 + lean, 10 + bob, 2, 2, "W"); gPt(g, 15 + lean, 11 + bob, "O");
    gPt(g, 7 + lean, 12 + bob, "P"); gPt(g, 16 + lean, 12 + bob, "P");
    gRect(g, 11 + lean, 12 + bob, 2, 1, "W");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", N: "#1f2d28", W: "#ffffff", R: "#ef4444",
    S, P: "#ff8fa3", T: "#38bdf8",
  });
}

function buildPoop(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "B", "S", 18);

  gRows(g, 3 + lean, 1 + bob, [
    "........OOO.......",
    ".......OLLO.......",
    "......OLLBBO......",
    ".....OOLLBBBOO....",
    "....OLLBBBBBBBO...",
    "....OBBBBBBBBBO...",
    "...OOBBBBBBBBBOO..",
    "..OLLBBBBBBBBBBO..",
    "..OBBBBBBBBBBBBO..",
    "..OBBBBBBBBBBBDO..",
    ".OOBBBBBBBBBBBDOO.",
    ".OLLBBBBBBBBBBBDO.",
    ".OBBBBBBBBBBBBBDO.",
    ".OBBBBBBBBBBBBBDO.",
    ".OSSSSSSSSSSSSSSO.",
    ".ODDDDDDDDDDDDDDO.",
    "..OOOOOOOOOOOOOO..",
  ]);

  const ay = 13 + bob;
  if (pose === "dash") {
    gRect(g, 1, ay, 3, 2, "O"); gPt(g, 2, ay, "L");
    gRect(g, 20, ay - 1, 3, 2, "O"); gPt(g, 21, ay - 1, "L");
  } else if (pose === "shame") {
    gRect(g, 2, ay + 2, 2, 3, "O"); gPt(g, 2, ay + 3, "B");
    gRect(g, 20, ay + 2, 2, 3, "O"); gPt(g, 21, ay + 3, "B");
  } else {
    gRect(g, 2, ay, 2, 3, "O"); gPt(g, 2, ay + 1, "B");
    gRect(g, 20, ay, 2, 3, "O"); gPt(g, 21, ay + 1, "B");
  }

  if (pose === "shame") {
    drawShameTears(g, 8 + lean, 13 + lean, 10 + bob);
  } else {
    gRect(g, 6 + lean, 9 + bob, 13, 1, "O");
    gRect(g, 7 + lean, 9 + bob, 4, 3, "O"); gPt(g, 8 + lean, 10 + bob, "W");
    gRect(g, 13 + lean, 9 + bob, 4, 3, "O"); gPt(g, 14 + lean, 10 + bob, "W");
    gRect(g, 10 + lean, 13 + bob, 5, 1, "W");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", B: "#8b4a1e", L: "#c47a3f", D: "#592b0c",
    W: "#ffffff", S, T: "#38bdf8",
  });
}

function buildCactus(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "C", "S", 18);

  gRows(g, 2 + lean, 1 + bob, [
    ".......OOOO........",
    "......ORFYRO.......",
    ".......ORRO........",
    "......OOOOOO.......",
    "..OO.OGLLGGO.......",
    ".OGGOOGGGGGO..OO...",
    ".OGGOOGGGGGO.OGGO..",
    ".OGGOOGGGGGO.OGGO..",
    ".OGGGGGGGGGGGOGGO..",
    "..OOOOGGGGGGGGOO...",
    ".....OGGGGGGO......",
    "...OOOOOOOOOOOO....",
    "..OCCCCCCCCCCCCO...",
    "..OSSSSSSSSSSSSO...",
    "...OCCCCCCCCCCO....",
    "...OCDDDDDDDDCO....",
    "....OCDDDDDDCO.....",
    ".....OOOOOOOO......",
  ]);

  gPt(g, 9 + lean, 7 + bob, "Y");
  gPt(g, 13 + lean, 10 + bob, "Y");

  if (pose === "shame") {
    drawShameTears(g, 8 + lean, 12 + lean, 7 + bob);
  } else {
    gRect(g, 9 + lean, 7 + bob, 2, 2, "O"); gPt(g, 10 + lean, 7 + bob, "W");
    gRect(g, 13 + lean, 7 + bob, 2, 2, "O"); gPt(g, 14 + lean, 7 + bob, "W");
    gRect(g, 11 + lean, 9 + bob, 2, 1, "O");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", G: "#2fb344", L: "#69db7c", R: "#ff3b5c",
    F: "#ff8787", Y: "#ffe066", C: "#e06d3b", D: "#a8441e",
    S, W: "#ffffff", T: "#38bdf8",
  });
}

function buildMoai(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "M", "L", 18);

  gRows(g, 5 + lean, 1 + bob, [
    "..OOOOOOOO...",
    ".OLLLLLLLLOO.",
    ".OLMMMMMMMMO.",
    "OLLLLLLLLLLOO",
    "OMOOOOOOOOOOO",
    "OMDDMDDDDMOO.",
    "OMMMMDMMMLLOO",
    "OMMMMDMMMLLLO",
    "OMMMMDMMMLLLO",
    "OMMMMDMMMLLOO",
    "OMMMMMMMMDMO.",
    "OMMMDDDDMMO..",
    "OMMOOOOOOMO..",
    "OMMMMMMMMDO..",
    ".OSSSSSSSSO..",
    ".ODDDDDDDDO..",
    "..OOOOOOOO...",
  ]);

  const ay = 14 + bob;
  if (pose === "dash") {
    gRect(g, 3, ay, 3, 2, "O"); gPt(g, 4, ay, "M");
    gRect(g, 17, ay - 1, 3, 2, "O"); gPt(g, 18, ay - 1, "L");
  } else if (pose !== "shame") {
    gRect(g, 4, ay, 2, 3, "O"); gPt(g, 4, ay + 1, "M");
    gRect(g, 16, ay, 2, 3, "O"); gPt(g, 17, ay + 1, "L");
  }

  if (pose === "shame") {
    drawShameTears(g, 7 + lean, 12 + lean, 6 + bob);
  } else {
    gPt(g, 8 + lean, 6 + bob, "W");
    gPt(g, 13 + lean, 6 + bob, "W");
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", L: "#cbd5e1", M: "#94a3b8", D: "#475569",
    S, W: "#f8fafc", T: "#38bdf8",
  });
}

function buildAstronaut(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "W", "M", 18);

  const jy = 10 + bob;
  gRows(g, 2 + lean, jy, ["OOOOOO", "OMMMMO", "OMSMMO", "OMMMMO", "OOOOOO"]);
  if (pose !== "shame") {
    if (pose === "dash") {
      gRows(g, 0, jy + 2, ["FFYO.", "FFYYO", ".FFO."]);
    } else if (pose === "walk1" || pose === "walk2") {
      gRows(g, 3 + lean, jy + 5, ["FYY", "FFY", ".F."]);
    } else {
      gRows(g, 3 + lean, jy + 5, ["FYY", ".F."]);
    }
  }

  gRows(g, 6 + lean, 1 + bob, [
    "........OO..",
    ".......OCCO.",
    "..OOOOOOOO..",
    ".OWWWWWWWWO.",
    "OWWOOOOOOWWO",
    "OWOYYGGGOOWO",
    "OWOYGGGGGOOO",
    "OWOGGGGGGOOO",
    "OWWOOOOOOWWO",
    ".OWWWWWWWWO.",
    "..OOOOOOOO..",
    ".OWWSSSSWWO.",
    "OWWWCCCCWWWO",
    "OWWWWWWWWWWO",
    ".OWWMMMMWWO.",
    "..OOOOOOOO..",
  ]);

  gRect(g, 18 + lean, 13 + bob, 3, 3, "O");
  gPt(g, 19 + lean, 14 + bob, "W");

  if (pose === "shame") {
    drawShameTears(g, 9 + lean, 13 + lean, 6 + bob);
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", W: "#f8fafc", M: "#94a3b8", G: "#f59e0b",
    Y: "#fef08a", C: "#38bdf8", S, F: "#ff5900", T: "#38bdf8",
  });
}

// --- HIDDEN 3 CHARACTERS (9, 10, 11) ---

function buildKnight(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "G", "L", 18);

  const capeY = 10 + bob;
  if (pose === "dash") {
    gRows(g, 0, capeY, ["..OOOOOOOO", "OORRRRRRRR", "ORRRRRRRRR", "ORRRDDDRRR", "OOOOOOOOO."]);
  } else if (pose === "walk1" || pose === "walk2") {
    gRows(g, 0, capeY + 1, ["..OOOOOOO", ".ORRRRRRR", "ORRRRRRRR", "ORDDDRRRR", ".OOOOOOO."]);
  } else {
    gRows(g, 1, capeY + 1, [".OOOOOOO", "ORRRRRRR", "ORRRRRRR", "ORDDDRRR", "OOOOOOO."]);
  }

  gRows(g, 5 + lean, 0 + bob, [
    "...OOOOO....",
    ".OORRRRRO...",
    "ORRRRRRRO...",
    ".OOOGGGGOO..",
    "..OGLLLLGGO.",
    ".OGGGGGGGGO.",
    ".OGOOOOOOGO.",
    ".OGGGGGGGGO.",
    ".OGGGGGGGGO.",
    "..OGGDDGGO..",
    ".OOSSSSSSOO.",
    "OGGLGGGGGGGO",
    "OGGGSGGSGGGO",
    "OGGGSSSSGGGO",
    ".OGGDDDDGGO.",
    "..OOOOOOOO..",
  ]);

  if (pose === "shame") {
    gRect(g, 7 + lean, 6 + bob, 8, 3, "G");
    drawShameTears(g, 8 + lean, 12 + lean, 6 + bob);
  } else {
    gRect(g, 7 + lean, 6 + bob, 8, 2, "O");
    gPt(g, 9 + lean, 6 + bob, "C");
    gPt(g, 13 + lean, 6 + bob, "C");
    gRect(g, 10 + lean, 8 + bob, 2, 2, "O");
  }

  if (pose === "shame") {
    gRows(g, 17, 13 + bob, ["OOO.", "OGGO", ".OBO", ".OBO", ".OWO", "..O."]);
  } else {
    const sx = 17 + lean;
    const sy = pose === "dash" ? 2 + bob : 3 + bob;
    gRows(g, sx, sy, ["..OO.", ".OWBO", ".OWBO", ".OWBO", ".OWBO", ".OWBO", ".OWBO", "OGGGO", ".OGO.", ".OOO."]);
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", G: "#ffcc00", L: "#fff3bf", D: "#b45309",
    R: "#e03131", S, C: "#38bdf8", W: "#ffffff", B: "#7dd3fc", T: "#38bdf8",
  });
}

function buildDragon(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;
  drawStdLegs(g, pose, "R", "Y", 18);

  const wy = pose === "walk1" || pose === "dash" ? 4 + bob : 6 + bob;
  gRows(g, 0, wy, ["OOOOOOO..", "OYYYYYOO.", "ORRRRRROO", ".ORRRRROO", "..OORRRO."]);
  gRows(g, 1, 15 + bob, ["OO.....", "OYOOOOO", ".ORRRDD", "..OOOOO"]);

  gRows(g, 6 + lean, 1 + bob, [
    ".OO...OO....",
    "OYYO.OYYO...",
    ".OYOOOYO....",
    ".OORRRRRRO..",
    "ORRRRRRRRROO",
    "ORRYYWRRRRRO",
    "ORRYYORRRRRO",
    "ORRRRRRRRRRO",
    ".ORRRRWWROO.",
    "..OOOOOOOO..",
    ".ORRRYYYYRO.",
    "ORRRRYYYYRRO",
    "ORSSYYYYSSRO",
    "ORRRYYYYRRRO",
    ".ODDDDDDDDO.",
    "..OOOOOOOO..",
  ]);

  if (pose === "dash") {
    gRows(g, 19, 6 + bob, [".FF.", "FYYF", ".FF."]);
  }

  if (pose === "shame") {
    gRect(g, 8 + lean, 5 + bob, 9, 4, "R");
    drawShameTears(g, 9 + lean, 13 + lean, 6 + bob);
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", R: "#e03131", D: "#9b1c1c", Y: "#ffd43b",
    S, W: "#ffffff", F: "#ff6b00", T: "#38bdf8",
  });
}

function buildBootlegUsagi(pose, S) {
  const g = makeGrid();
  const bob = pose === "walk1" || pose === "dash" ? -1 : pose === "shame" ? 1 : 0;
  const lean = pose === "dash" ? 1 : 0;

  // Energetic stubby cream-yellow bunny feet
  if (pose === "idle" || pose === "shame") {
    gRect(g, 7, 19, 3, 4, "O"); gRect(g, 8, 19, 1, 2, "C"); gRect(g, 8, 21, 2, 1, "Y");
    gRect(g, 13, 19, 3, 4, "O"); gRect(g, 14, 19, 1, 2, "C"); gRect(g, 14, 21, 2, 1, "Y");
  } else if (pose === "walk1") {
    gRect(g, 5, 18, 4, 4, "O"); gRect(g, 6, 19, 2, 2, "Y");
    gRect(g, 13, 19, 4, 4, "O"); gRect(g, 14, 20, 2, 2, "Y");
  } else if (pose === "walk2") {
    gRect(g, 6, 19, 4, 4, "O"); gRect(g, 7, 20, 2, 2, "Y");
    gRect(g, 14, 18, 4, 4, "O"); gRect(g, 15, 19, 2, 2, "Y");
  } else if (pose === "dash") {
    gRect(g, 4, 17, 4, 4, "O"); gRect(g, 5, 18, 2, 2, "Y");
    gRect(g, 14, 18, 5, 4, "O"); gRect(g, 15, 19, 3, 2, "Y");
  }

  // Fluffy round white bunny tail behind
  gRows(g, 2 + lean, 15 + bob, [".OOO", "OWWO", "OWWO", ".OOO"]);

  // Long goofy asymmetric bunny ears (flopped flat sideways when losing!)
  if (pose === "shame") {
    gRows(g, 1, 5 + bob, [
      "OOOOOO..........OOOOOO",
      "OCCCCOO........OOCCCCO",
      "OCPPPCO........OCPPPCO",
      ".OOOOOO........OOOOOO.",
    ]);
  } else {
    gRows(g, 5 + lean, 0 + bob, [
      ".OOO......OOO.",
      "OCCCO....OCCCO",
      "OCPKO...OCPKO.",
      "OCPKO...OCPKO.",
      "OCPKO..OCPKO..",
      ".OCPO..OCPO...",
      ".OCCO..OCCO...",
    ]);
  }

  // Round buttery mochi body + team-colored neck ribbon
  gRows(g, 4 + lean, 6 + bob, [
    "..OOOOOOOOOO..",
    ".OLLLLLLLLLLO.",
    "OLCCCCCCCCCCLO",
    "OCCCCCCCCCCCCO",
    "OCCCCCCCCCCCCO",
    "OCCCCCCCCCCCCO",
    "OCCCCCCCCCCCCO",
    ".OCCCCSSCCCCO.",
    "OCCCSSSSSSCCCO",
    "OCCCCYSSYCCCCO",
    "OCCCCCCCCCCCCO",
    ".OCYYYYYYYYCO.",
    "..OOOOOOOOOO..",
  ]);

  if (pose === "shame") {
    drawShameTears(g, 7 + lean, 12 + lean, 9 + bob);
    gRows(g, 17, 15 + bob, [".OOO.", "OPGPO", ".OOO.", "..OBO", "..OBO"]);
  } else {
    gRect(g, 2 + lean, 13 + bob, 3, 3, "O"); gPt(g, 3 + lean, 14 + bob, "C");
    // Chaotic bootleg expression: lopsided manic eyes + mischievous brows + rosy blush + "야하!" grin!
    gRect(g, 7 + lean, 8 + bob, 2, 1, "O");
    gRect(g, 13 + lean, 8 + bob, 3, 1, "O");
    gRect(g, 7 + lean, 9 + bob, 2, 2, "O"); gPt(g, 8 + lean, 9 + bob, "W");
    gRect(g, 13 + lean, 9 + bob, 2, 3, "O"); gPt(g, 14 + lean, 9 + bob, "W");
    gRect(g, 5 + lean, 11 + bob, 2, 1, "P");
    gRect(g, 15 + lean, 11 + bob, 2, 1, "P");
    gRect(g, 10 + lean, 11 + bob, 3, 2, "O");
    gRect(g, 10 + lean, 11 + bob, 2, 1, "M");
    gPt(g, 12 + lean, 11 + bob, "W");

    // Glowing pink-gold battle-rod ("토벌봉") held high!
    const sx = 18 + lean;
    const sy = pose === "dash" ? 4 + bob : 5 + bob;
    gRows(g, sx, sy, [
      ".OOOO.",
      "OPWWPO",
      "OPGGPO",
      ".OPPO.",
      "..OBO.",
      "..OBO.",
      "..OBO.",
      "..OBO.",
      "..OBO.",
      "..OOO.",
    ]);
  }

  return renderGridToCanvas(g, {
    O: "#120c1c", C: "#ffe885", L: "#fff7cc", Y: "#f4c430",
    P: "#ff85b3", K: "#ffadd2", M: "#ff4d6d", W: "#ffffff",
    S, G: "#ffe066", B: "#d97706", T: "#38bdf8",
  });
}

const BUILDERS = [
  buildAmericano,
  buildToiletPaper,
  buildOfficeWorker,
  buildChillGuy,
  buildOnigiri,
  buildPoop,
  buildCactus,
  buildMoai,
  buildAstronaut,
  buildKnight,
  buildDragon,
  buildBootlegUsagi,
];

function buildCharacterCanvas(speciesIdx, suitColor, pose) {
  const idx = Math.abs(speciesIdx || 0) % BUILDERS.length;
  return BUILDERS[idx](pose || "idle", suitColor || "#ff4d6d");
}

// ==================== RETRO ITEMS, WATCHER, CHAIR & BOSS MONSTER ====================

// Pixel Crown (12x9)
function buildCrownCanvas() {
  const c = document.createElement("canvas");
  c.width = 12;
  c.height = 9;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const pal = {
    O: "#120c1c", G: "#ffcc00", L: "#fff3a1",
    D: "#d97706", R: "#ff3b5c", B: "#38bdf8",
  };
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
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (pal[row[x]]) px(ctx, x, y + 1, pal[row[x]]);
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
  const pal = { O: "#120c1c", Y: "#ffcc00", W: "#ffffff", A: "#ff8c00" };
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
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (pal[row[x]]) px(ctx, x, y, pal[row[x]]);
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

  px(ctx, 2, 2, O, 12, 12);
  px(ctx, 3, 3, metal, 10, 10);
  px(ctx, 3, 3, light, 10, 2);
  px(ctx, 7, 0, O, 2, 2);
  px(ctx, 7, 0, body, 2, 1);

  if (lightState === "GREEN") {
    px(ctx, 4, 6, "#1e293b", 8, 4);
    px(ctx, 5, 8, "#38d9a9", 2, 1);
    px(ctx, 9, 8, "#38d9a9", 2, 1);
  } else if (lightState === "YELLOW") {
    px(ctx, 3, 6, "#1e293b", 8, 4);
    px(ctx, 4, 7, "#ffcc00", 2, 2);
    px(ctx, 8, 7, "#ffcc00", 2, 2);
  } else {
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
  const pal = {
    O: "#120c1c", W: "#b86f38", L: "#e09f5a",
    D: "#75411c", R: "#ff3b5c", P: "#ff8787", G: "#ffcc00",
  };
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
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (pal[row[x]]) px(ctx, x, y, pal[row[x]]);
    }
  });
  return c;
}

// 24x24 16-bit Retro Boss Monster (horned dungeon ogre/demon)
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

  const bob = pose === "walk1" ? -1 : 0;

  if (pose === "walk1") {
    px(ctx, 4, 18, O, 6, 5); px(ctx, 5, 19, bodyDark, 4, 3);
    px(ctx, 14, 19, O, 6, 5); px(ctx, 15, 20, bodyDark, 4, 3);
  } else if (pose === "walk2") {
    px(ctx, 4, 19, O, 6, 5); px(ctx, 5, 20, bodyDark, 4, 3);
    px(ctx, 14, 18, O, 6, 5); px(ctx, 15, 19, bodyDark, 4, 3);
  } else if (pose === "charge") {
    px(ctx, 2, 18, O, 7, 5); px(ctx, 3, 19, bodyDark, 5, 3);
    px(ctx, 15, 19, O, 7, 5); px(ctx, 16, 20, bodyDark, 5, 3);
  } else {
    px(ctx, 5, 19, O, 5, 5); px(ctx, 6, 20, bodyDark, 3, 3);
    px(ctx, 14, 19, O, 5, 5); px(ctx, 15, 20, bodyDark, 3, 3);
  }

  const ty = 5 + bob;
  px(ctx, 4, ty, O, 16, 15);
  px(ctx, 3, ty + 2, O, 18, 11);
  px(ctx, 5, ty + 1, body, 14, 13);
  px(ctx, 4, ty + 3, body, 16, 9);
  px(ctx, 6, ty + 1, bodyLight, 12, 2);
  px(ctx, 7, ty + 9, belly, 10, 4);
  px(ctx, 5, ty + 12, bodyDark, 14, 2);

  const armL = pose === "walk1" ? ty + 4 : pose === "charge" ? ty + 3 : ty + 6;
  const armR = pose === "walk2" ? ty + 4 : pose === "charge" ? ty + 3 : ty + 6;
  px(ctx, 0, armL, O, 4, 6); px(ctx, 1, armL + 1, bodyLight, 2, 4); px(ctx, 1, armL + 5, horn, 1, 1);
  px(ctx, 20, armR, O, 4, 6); px(ctx, 21, armR + 1, bodyLight, 2, 4); px(ctx, 22, armR + 5, horn, 1, 1);

  px(ctx, 3, ty - 4, O, 4, 5); px(ctx, 4, ty - 3, horn, 2, 3); px(ctx, 5, ty - 1, hornDark, 1, 1);
  px(ctx, 17, ty - 4, O, 4, 5); px(ctx, 18, ty - 3, horn, 2, 3); px(ctx, 18, ty - 1, hornDark, 1, 1);

  if (pose === "stun") {
    px(ctx, 7, ty + 4, O, 3, 3);
    px(ctx, 7, ty + 4, "#ffcc00", 1, 1); px(ctx, 9, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 8, ty + 5, "#ffcc00", 1, 1);
    px(ctx, 7, ty + 6, "#ffcc00", 1, 1); px(ctx, 9, ty + 6, "#ffcc00", 1, 1);
    px(ctx, 14, ty + 4, O, 3, 3);
    px(ctx, 14, ty + 4, "#ffcc00", 1, 1); px(ctx, 16, ty + 4, "#ffcc00", 1, 1);
    px(ctx, 15, ty + 5, "#ffcc00", 1, 1);
    px(ctx, 14, ty + 6, "#ffcc00", 1, 1); px(ctx, 16, ty + 6, "#ffcc00", 1, 1);
  } else {
    px(ctx, 6, ty + 3, O, 4, 4); px(ctx, 7, ty + 4, eye, 3, 2); px(ctx, 9, ty + 4, "#ffffff", 1, 1);
    px(ctx, 14, ty + 3, O, 4, 4); px(ctx, 14, ty + 4, eye, 3, 2); px(ctx, 16, ty + 4, "#ffffff", 1, 1);
  }

  const mouthH = pose === "charge" ? 4 : 3;
  px(ctx, 7, ty + 8, O, 10, mouthH);
  px(ctx, 8, ty + 8, fang, 2, 2);
  px(ctx, 14, ty + 8, fang, 2, 2);
  if (pose === "charge") px(ctx, 10, ty + 10, "#ff4d6d", 4, 1);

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
    const idx = Math.abs(speciesIdx || 0) % BUILDERS.length;
    const key = `${idx}_${suitColor}_${pose}`;
    let spr = this.cache.get(key);
    if (!spr) {
      spr = buildCharacterCanvas(idx, suitColor, pose);
      this.cache.set(key, spr);
    }
    return spr;
  }

  getCharacterDataUrl(speciesIdx, suitColor, pose = "idle", scale = 2) {
    const idx = Math.abs(speciesIdx || 0) % BUILDERS.length;
    const key = `url_${idx}_${suitColor}_${pose}_${scale}`;
    let url = this.cache.get(key);
    if (!url) {
      const spr = this.getCharacter(idx, suitColor, pose);
      const out = document.createElement("canvas");
      out.width = 24 * scale;
      out.height = 24 * scale;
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
