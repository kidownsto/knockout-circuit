/**
 * Last-Place Roast Finale Share Card (960x540 16-bit Pixel Art PNG) & KakaoTalk/Chat Text Share.
 */
import { sprites } from "./sprites.js";

const PIXEL_FONT = '"DungGeunMo", "Malgun Gothic", monospace';

function _extractSummary(room) {
  const res = room?.lastRoundResult;
  if (!res) return null;
  const isTeam = res.mode !== "ffa" && (res.overallTeams || []).length > 0;
  const penalty = (res.penaltyText || "").trim();

  if (isTeam) {
    const lastTeam = res.overallTeams[res.overallTeams.length - 1];
    const topTeam = res.overallTeams[0];
    const members = (res.overallPlayers || []).filter((p) => p.team === lastTeam.team);
    return {
      isTeam: true,
      headline: "오늘의 꼴찌 팀 공개!!",
      victimName: lastTeam.name,
      victimSub: `${members.map((m) => m.name).join(", ")} · 최종 ${lastTeam.totalScore}pt`,
      victimColor: lastTeam.hex,
      avatars: members.slice(0, 4).map((m) => ({ avatarIdx: m.avatarIdx ?? 0, color: lastTeam.hex })),
      topLabel: topTeam ? `🥇 1등 팀: ${topTeam.name} (${topTeam.totalScore}pt)` : "",
      penalty,
    };
  }

  const players = res.overallPlayers || [];
  if (!players.length) return null;
  const lastP = players[players.length - 1];
  const topP = players[0];
  return {
    isTeam: false,
    headline: "영광의(?) 오늘의 꼴찌!!",
    victimName: lastP.name,
    victimSub: `최종 ${players.length}등 / ${players.length}명 · ${lastP.totalScore}pt (우승 ${lastP.wins}회)`,
    victimColor: lastP.color || "#ff3b5c",
    avatars: [{ avatarIdx: lastP.avatarIdx ?? 0, color: lastP.color || "#ff3b5c" }],
    topLabel: topP ? `🥇 1등: ${topP.name} (${topP.totalScore}pt)` : "",
    penalty,
  };
}

export function buildRoastShareText(room) {
  const info = _extractSummary(room);
  const url = "https://8inparty.kr";
  if (!info) {
    return `☕ 서바이벌 8인의 전장 — 사다리타기 대신 링크 하나로 8인 무료 커피내기 게임!\n${url}`;
  }
  const header = info.penalty
    ? `☕ [서바이벌 8인의 전장] 오늘의 내기 결과!`
    : `🏆 [서바이벌 8인의 전장] ${info.headline}`;
  const lines = [
    header,
    `🎯 당첨: ${info.victimName} (${info.victimSub})`,
  ];
  if (info.penalty) {
    lines.push(`📌 벌칙: ${info.penalty}`);
  }
  if (info.topLabel) {
    lines.push(info.topLabel);
  }
  lines.push(`사다리타기 대신 무설치 8인 게임 한 판 👉`);
  lines.push(url);
  return lines.join("\n");
}

export function buildLobbyInviteText(inviteUrl, room) {
  const code = room?.code ? ` (방 코드: ${room.code})` : "";
  const pen = (room?.config?.penaltyText || "").trim();
  const penLine = pen ? `\n🎯 이번 판 내기: ${pen}` : "";
  return `🎮 [서바이벌 8인의 전장] 8인 무설치 파티방 초대!${penLine}\n설치·로그인 없이 링크 누르면 바로 입장${code}\n${inviteUrl}`;
}

export function buildHomeShareText(url = "https://8inparty.kr") {
  return `☕ 사다리타기 대신 8명이 직접 붙는 무설치 무료 커피내기 웹게임!\n링크만 열면 PC·모바일 동시 플레이 가능 👇\n${url}`;
}

function _drawBubble(ctx, x, y, text, hot = false) {
  ctx.save();
  ctx.font = `bold 22px ${PIXEL_FONT}`;
  const tw = Math.ceil(ctx.measureText(text).width);
  const bw = tw + 30;
  const bh = 44;
  const bx = Math.round(x - bw / 2);
  const by = Math.round(y - bh / 2);

  // Drop shadow
  ctx.fillStyle = "#08050f";
  ctx.fillRect(bx + 5, by + 5, bw, bh);

  // Bubble fill + pixel frame
  ctx.fillStyle = hot ? "#c92a2a" : "#1c1530";
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = hot ? "#ffcc00" : "#ff6b6b";
  ctx.lineWidth = 4;
  ctx.strokeRect(bx, by, bw, bh);

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

export async function renderRoastCardCanvas(room) {
  const info = _extractSummary(room);
  if (!info) return null;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  const W = 960;
  const H = 540;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  // 1. Retro dark crimson/indigo checker backdrop
  ctx.fillStyle = "#160d24";
  ctx.fillRect(0, 0, W, H);
  const tile = 32;
  for (let y = 0; y < H; y += tile) {
    for (let x = 0; x < W; x += tile) {
      const even = ((x / tile + y / tile) & 1) === 0;
      ctx.fillStyle = even ? "#1f122d" : "#180e24";
      ctx.fillRect(x, y, tile, tile);
    }
  }

  // Spotlight radial glow behind loser
  const grad = ctx.createRadialGradient(W / 2, 245, 20, W / 2, 245, 290);
  grad.addColorStop(0, "rgba(255, 59, 92, 0.34)");
  grad.addColorStop(1, "rgba(255, 59, 92, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Outer pixel arcade border
  ctx.strokeStyle = "#08050f";
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = "#ff3b5c";
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  // 2. Top Header Badge
  ctx.fillStyle = "#c92a2a";
  ctx.fillRect(W / 2 - 220, 28, 440, 34);
  ctx.strokeStyle = "#08050f";
  ctx.lineWidth = 4;
  ctx.strokeRect(W / 2 - 220, 28, 440, 34);
  ctx.fillStyle = "#fff5f5";
  ctx.font = `bold 17px ${PIXEL_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HALL OF SHAME · 꼴찌 스포트라이트", W / 2, 46);

  // Headline
  ctx.fillStyle = "#08050f";
  ctx.font = `bold 36px ${PIXEL_FONT}`;
  ctx.fillText(`💀 ${info.headline} 💀`, W / 2 + 3, 99);
  ctx.fillStyle = "#ffcc00";
  ctx.fillText(`💀 ${info.headline} 💀`, W / 2, 96);

  // 3. Center Loser Pixel Avatar Box(es)
  const avatars = info.avatars;
  const boxSize = avatars.length > 1 ? 116 : 158;
  const gap = 16;
  const totalW = avatars.length * boxSize + (avatars.length - 1) * gap;
  let startX = Math.round(W / 2 - totalW / 2);
  const boxY = 148;

  for (const av of avatars) {
    ctx.fillStyle = "#08050f";
    ctx.fillRect(startX + 6, boxY + 6, boxSize, boxSize);
    ctx.fillStyle = "#120a1f";
    ctx.fillRect(startX, boxY, boxSize, boxSize);
    ctx.strokeStyle = av.color || "#ff3b5c";
    ctx.lineWidth = 6;
    ctx.strokeRect(startX, boxY, boxSize, boxSize);

    const spr = sprites.getCharacter(av.avatarIdx, av.color, "shame");
    const sprSize = Math.round(boxSize * 0.84);
    const pad = Math.round((boxSize - sprSize) / 2);
    ctx.drawImage(spr, startX + pad, boxY + pad, sprSize, sprSize);
    startX += boxSize + gap;
  }

  // 4. Floating Roast Speech Bubbles (Left & Right)
  _drawBubble(ctx, 170, 175, "💬 바보!", false);
  _drawBubble(ctx, 168, 250, "💬 아무것두못하쥬~", true);
  _drawBubble(ctx, 790, 175, "💬 멍충이!", false);
  _drawBubble(ctx, 790, 250, "💬 실화냐 ㅋㅋㅋㅋ", true);

  // 5. Victim Name & Score
  ctx.font = `bold 38px ${PIXEL_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#08050f";
  ctx.fillText(info.victimName, W / 2 + 3, 353);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(info.victimName, W / 2, 350);

  ctx.font = `bold 18px ${PIXEL_FONT}`;
  ctx.fillStyle = "#ffc9c9";
  ctx.fillText(info.victimSub, W / 2, 388);

  // 6. Optional Penalty Banner (or Top-1 subtle line)
  if (info.penalty) {
    const pText = `🎯 ${info.penalty}`;
    ctx.font = `bold 22px ${PIXEL_FONT}`;
    const pw = Math.min(720, Math.max(300, Math.ceil(ctx.measureText(pText).width) + 48));
    const px = Math.round(W / 2 - pw / 2);
    ctx.fillStyle = "#08050f";
    ctx.fillRect(px + 4, 415, pw, 42);
    ctx.fillStyle = "#ffcc00";
    ctx.fillRect(px, 411, pw, 42);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 4;
    ctx.strokeRect(px, 411, pw, 42);
    ctx.fillStyle = "#120c1e";
    ctx.fillText(pText, W / 2, 433);
  } else if (info.topLabel) {
    ctx.font = `bold 16px ${PIXEL_FONT}`;
    ctx.fillStyle = "#a5d8ff";
    ctx.fillText(`참고 · ${info.topLabel}`, W / 2, 430);
  }

  // 7. Bottom Viral Watermark Footer
  ctx.fillStyle = "#0d0818";
  ctx.fillRect(17, H - 58, W - 34, 41);
  ctx.fillStyle = "#ffd43b";
  ctx.font = `bold 16px ${PIXEL_FONT}`;
  ctx.textAlign = "left";
  ctx.fillText("🏆 서바이벌 8인의 전장 · 무료 무설치 8인 커피내기 웹게임", 36, H - 37);
  ctx.fillStyle = "#63e6be";
  ctx.textAlign = "right";
  ctx.fillText("https://8inparty.kr", W - 36, H - 37);

  // Subtle retro scanlines
  ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
  for (let y = 0; y < H; y += 4) {
    ctx.fillRect(0, y, W, 1);
  }

  return canvas;
}

export async function saveRoastImage(room) {
  const canvas = await renderRoastCardCanvas(room);
  if (!canvas) return { ok: false, mode: "none" };

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return { ok: false, mode: "none" };

  const filename = "8inparty-roast.png";
  const isTouch = window.matchMedia("(pointer: coarse)").matches;
  if (isTouch && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "서바이벌 8인의 전장 — 오늘의 꼴찌!",
          text: buildRoastShareText(room),
          files: [file],
        });
        return { ok: true, mode: "share" };
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        return { ok: false, mode: "cancelled" };
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, mode: "download" };
}
