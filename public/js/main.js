import { AdManager } from "./ads.js";
import { SoundEngine } from "./audio.js";
import { InputController } from "./input.js";
import { ArenaRenderer } from "./renderer.js";
import { buildHomeShareText, buildLobbyInviteText, buildRoastShareText, saveRoastImage } from "./share.js?v=20261224";
import { getCharacterMeta, getCharacterName, isSpecialCharacter, sprites } from "./sprites.js";

const $ = (id) => document.getElementById(id);

const state = {
  ws: null,
  playerId: null,
  roomCode: null,
  lanUrl: "",
  serverInfo: null,
  room: null,
  lastTick: null,
  lastPhase: "HOME",
  lastCountdownInt: null,
  profile: {
    name: localStorage.getItem("kc_name") || "",
    colorIdx: Number(localStorage.getItem("kc_color") || 0),
    avatarIdx: Number(localStorage.getItem("kc_avatar") || 0),
  },
};

const sound = new SoundEngine();
const ads = new AdManager();
const canvas = $("game-canvas");
const renderer = new ArenaRenderer(canvas, sound);
const input = new InputController(canvas, (payload) => {
  if (payload.emote) sound.emotePop();
  sendWs(payload);
});

// Confetti animation state for Podium
let confettiRaf = null;
let homePreviewTimer = null;
let homePreviewStep = 0;

function spriteImgHtml(avatarIdx, colorHex, pose = "idle", cls = "pixel-sprite") {
  const src = sprites.getCharacterDataUrl(avatarIdx ?? 0, colorHex || "#ff4d6d", pose, 3);
  return `<img class="${cls}" src="${src}" alt="${getCharacterName(avatarIdx ?? 0)}" />`;
}

// ==================== HELPERS ====================

function trackEvent(eventName, params = {}) {
  try {
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, params);
    }
  } catch {}
}

function showToast(msg, tone = "info") {
  const box = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function setView(viewName) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  const target = $(`view-${viewName}`);
  if (target) target.classList.add("active");

  if (viewName === "game") {
    renderer.start();
    fitGameViewport();
    requestAnimationFrame(fitGameViewport);
  } else {
    renderer.stop();
    input.setEnabled(false);
  }

  if (viewName === "podium") {
    startConfetti();
  } else {
    stopConfetti();
  }
}

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function syncFullscreenButtons() {
  const on = isFullscreenActive();
  document.querySelectorAll(".btn-fullscreen-toggle").forEach((btn) => {
    const compact = btn.closest(".game-hud-top") !== null;
    const isLobbyFs = btn.classList.contains("btn-lobby-fs");
    if (isLobbyFs) {
      btn.classList.toggle("btn-gold", !on);
      btn.classList.toggle("btn-accent", on);
      btn.classList.toggle("is-fs-active", on);
    } else {
      btn.classList.toggle("btn-accent", on);
    }
    if (compact) {
      btn.textContent = on ? "🗗" : "⛶";
      btn.title = on ? "전체화면 종료" : "전체화면 전환 (탭바 숨김)";
    } else {
      btn.textContent = on ? "🗗 전체화면 종료" : "⛶ 전체화면";
    }
  });
}

async function toggleFullscreen() {
  const docEl = document.documentElement;
  try {
    if (isFullscreenActive()) {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFn) await exitFn.call(document);
    } else {
      const reqFn = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (!reqFn) {
        showToast("📱 아이폰 Safari는 하단 공유(□↑) → '홈 화면에 추가' 후 실행하면 전체화면으로 즐길 수 있어요!", "info");
        return;
      }
      await reqFn.call(docEl);
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock("landscape").catch(() => {});
      }
    }
  } catch {
    showToast("📱 이 브라우저는 전체화면 전환이 제한되어 있습니다. '홈 화면에 추가'를 사용해 보세요!", "info");
  }
  syncFullscreenButtons();
  setTimeout(fitGameViewport, 120);
}

function fitGameViewport() {
  const vv = window.visualViewport;
  const rawVh = vv ? (vv.scale > 1.02 ? vv.height * vv.scale : vv.height) : window.innerHeight;
  const vh = Math.round(rawVh);
  if (vh > 0) {
    document.documentElement.style.setProperty("--app-h", `${vh}px`);
  }
  const stage = document.querySelector(".canvas-stage");
  if (!stage || !canvas) return;
  const sw = stage.clientWidth;
  const sh = stage.clientHeight;
  if (sw <= 0 || sh <= 0) return;

  // Compute exact maximum 16:10 fit inside available stage so browser tab bars NEVER clip the arena!
  let cw = sw;
  let ch = cw / 1.6;
  if (ch > sh) {
    ch = sh;
    cw = ch * 1.6;
  }
  canvas.style.width = `${Math.floor(cw)}px`;
  canvas.style.height = `${Math.floor(ch)}px`;
}

function syncMuteButtons() {
  document.querySelectorAll(".btn-mute-toggle").forEach((btn) => {
    const compact = btn.closest(".game-hud-top") !== null;
    if (compact) {
      btn.textContent = sound.muted ? "🔇" : "🔊";
    } else {
      btn.textContent = sound.muted ? "🔇 소리 OFF" : "🔊 소리 ON";
    }
  });
  document.querySelectorAll(".btn-bgm-toggle").forEach((btn) => {
    const compact = btn.closest(".game-hud-top") !== null;
    if (compact) {
      btn.textContent = sound.bgmMuted || sound.muted ? "🔇" : "🎵";
      btn.style.opacity = sound.bgmMuted || sound.muted ? "0.5" : "1";
    } else {
      btn.textContent = sound.bgmMuted || sound.muted ? "🎵 BGM OFF" : "🎵 BGM ON";
    }
  });
}

function copyText(text, okMsg = "복사되었습니다!") {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(
      () => showToast(okMsg, "success"),
      () => fallbackCopy(text, okMsg)
    );
  } else {
    fallbackCopy(text, okMsg);
  }
}

function fallbackCopy(text, okMsg) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    showToast(okMsg, "success");
  } catch {
    showToast(`직접 복사하세요: ${text}`, "info");
  }
  ta.remove();
}

function modeLabel(mode) {
  if (mode === "team2") return "2팀전 (4v4)";
  if (mode === "team4") return "4팀전 (2v2)";
  return "개인전 (FFA)";
}

function isHost() {
  if (!state.room || !state.playerId) return false;
  const me = state.room.players.find((p) => p.id === state.playerId);
  return Boolean(me && me.isHost);
}

function getInviteUrl() {
  if (!state.roomCode) return location.href;
  const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (isLocalHost && state.lanUrl) {
    return state.lanUrl;
  }
  return `${location.origin}/?room=${state.roomCode}`;
}

// ==================== WEBSOCKET ====================

function ensureWs(onOpen) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    onOpen();
    return;
  }
  if (state.ws && state.ws.readyState === WebSocket.CONNECTING) {
    state.ws.addEventListener("open", onOpen, { once: true });
    return;
  }

  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener("open", () => {
    onOpen();
  });

  ws.addEventListener("message", (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    handleServerMessage(data);
  });

  ws.addEventListener("close", () => {
    if (state.roomCode) {
      showToast("서버와 연결이 끊어졌습니다.", "error");
      state.roomCode = null;
      state.room = null;
      setView("home");
      fetchServerInfo();
    }
  });
}

function sendWs(payload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify(payload));
  }
}

function handleServerMessage(msg) {
  if (msg.type === "error") {
    showToast(msg.message, "error");
    return;
  }

  if (msg.type === "joined") {
    state.playerId = msg.playerId;
    state.roomCode = msg.code;
    state.lanUrl = msg.lanUrl || "";
    renderer.setMyId(msg.playerId);
    const url = new URL(location.href);
    url.searchParams.set("room", msg.code);
    history.replaceState(null, "", url.toString());
    if (!msg.soloDemo) {
      const label = msg.quickCreated
        ? `공개방 ${msg.code}을(를) 새로 열었습니다! 봇을 추가하거나 유저를 기다려보세요.`
        : `${msg.isPublic === false ? "비공개방" : "공개방"} ${msg.code}에 입장했습니다!`;
      showToast(label, "success");
    }
    return;
  }

  if (msg.type === "left" || msg.type === "kicked") {
    if (msg.type === "kicked") {
      showToast(msg.message || "방장에 의해 퇴장되었습니다.", "error");
    }
    state.roomCode = null;
    state.room = null;
    const url = new URL(location.href);
    url.searchParams.delete("room");
    history.replaceState(null, "", url.toString());
    setView("home");
    fetchServerInfo();
    return;
  }

  if (msg.type === "room_state") {
    const prevPhase = state.lastPhase;
    state.room = msg;
    state.lastPhase = msg.phase;

    if (msg.phase === "LOBBY") {
      setView("lobby");
      renderLobby(msg);
      sound.setBgm("lobby");
    } else if (msg.phase === "INTRO" || msg.phase === "PLAYING") {
      // Clear any leftover lobby/join toast immediately so nothing blocks the arena!
      const toastBox = $("toast-container");
      if (toastBox) toastBox.innerHTML = "";
      setView("game");
      if (prevPhase !== "INTRO" && prevPhase !== "PLAYING") {
        renderer.resetVisuals();
      }
      if (msg.phase === "INTRO") {
        sound.stopBgm();
        const introEl = $("intro-overlay");
        const cdEl = $("intro-countdown");
        if (introEl) introEl.classList.remove("hidden");
        if (cdEl) cdEl.textContent = String(Math.max(1, Math.ceil(msg.phaseTimer || 5)));
      }
      renderGameChromeFromRoom(msg);
    } else if (msg.phase === "ROUND_RESULT") {
      setView("result");
      renderRoundResult(msg);
      sound.setBgm("lobby");
    } else if (msg.phase === "PODIUM") {
      setView("podium");
      renderPodium(msg);
      sound.stopBgm();
      if (prevPhase !== "PODIUM") {
        sound.shameFanfare();
      }
    }
    return;
  }

  if (msg.type === "tick") {
    state.lastTick = msg;
    renderer.pushTick(msg);
    renderGameHudTick(msg);
  }
}

// ==================== 1. HOME SCREEN ====================

async function fetchServerInfo() {
  try {
    const res = await fetch("/api/info");
    const info = await res.json();
    state.serverInfo = info;
    ads.init(info.ads);
    renderHomePickers(info);
    renderOpenRooms(info.rooms || []);

    const onlinePill = $("online-status-pill");
    if (onlinePill) {
      onlinePill.textContent = `🟢 접속 중 ${info.onlineCount || 0}명 · 공개방 ${info.publicRoomCount || 0}개`;
    }
    const statsPill = $("play-stats-pill");
    if (statsPill && info.stats) {
      const tp = Number(info.stats.todayPlays || 0).toLocaleString("ko-KR");
      const total = Number(info.stats.totalPlays || 0).toLocaleString("ko-KR");
      statsPill.textContent = `🎮 오늘 ${tp}판 · 누적 ${total}판`;
    }

    const lanEl = $("home-lan-url");
    const shareLabel = $("home-share-label");
    const isLocalHost = ["localhost", "127.0.0.1"].includes(location.hostname);
    const displayUrl = isLocalHost ? info.lanUrl : location.origin;
    lanEl.textContent = displayUrl;
    if (shareLabel) {
      shareLabel.textContent = isLocalHost
        ? "📡 같은 Wi-Fi / 사내망 공유 주소"
        : "🌐 친구·가족 초대 사이트 주소 (카톡으로 공유하세요!)";
    }
  } catch {
    $("home-lan-url").textContent = location.origin;
  }
}

function renderHomePickers(info) {
  const colors = info.colors || [];
  const avatars = info.avatars || [];
  const curColor = colors[state.profile.colorIdx % Math.max(1, colors.length)]?.hex || "#ff4d6d";
  const unlocked = ads.isSpecialUnlocked();

  // Keep locked special character from staying selected if cleared
  if (isSpecialCharacter(state.profile.avatarIdx) && !unlocked) {
    state.profile.avatarIdx = 0;
  }

  const aBox = $("home-avatar-picker");
  const cBox = $("home-color-picker");
  aBox.innerHTML = "";
  cBox.innerHTML = "";

  avatars.forEach((_em, idx) => {
    const isSpec = isSpecialCharacter(idx);
    const locked = isSpec && !unlocked;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `avatar-opt ${state.profile.avatarIdx === idx ? "selected" : ""} ${
      locked ? "special-locked" : isSpec ? "special-unlocked" : ""
    }`;
    btn.title = locked ? `${getCharacterName(idx)} (스폰서 해금 캐릭터)` : getCharacterName(idx);
    btn.innerHTML = spriteImgHtml(idx, curColor, "idle");
    btn.onclick = () => {
      if (locked) {
        ads.showRewardedUnlock(() => {
          state.profile.avatarIdx = idx;
          localStorage.setItem("kc_avatar", String(idx));
          showToast(`✨ 스페셜 캐릭터 '${getCharacterName(idx)}' 해금 완료!`, "success");
          renderHomePickers(info);
        });
        return;
      }
      state.profile.avatarIdx = idx;
      localStorage.setItem("kc_avatar", String(idx));
      renderHomePickers(info);
    };
    aBox.appendChild(btn);
  });

  colors.forEach((c, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `color-opt ${state.profile.colorIdx === idx ? "selected" : ""}`;
    btn.style.background = c.hex;
    btn.title = c.name;
    btn.onclick = () => {
      state.profile.colorIdx = idx;
      localStorage.setItem("kc_color", String(idx));
      renderHomePickers(info);
    };
    cBox.appendChild(btn);
  });

  updateHomePreviewSprite(curColor);
  if (!homePreviewTimer) {
    homePreviewTimer = setInterval(() => {
      homePreviewStep = (homePreviewStep + 1) % 4;
      const cols = state.serverInfo?.colors || [];
      const hex = cols[state.profile.colorIdx % Math.max(1, cols.length)]?.hex || "#ff4d6d";
      updateHomePreviewSprite(hex);
    }, 300);
  }
}

function updateHomePreviewSprite(colorHex) {
  const preview = $("home-avatar-preview");
  if (!preview) return;
  const poses = ["walk1", "walk2", "walk1", "dash"];
  const pose = poses[homePreviewStep % poses.length];
  const meta = getCharacterMeta(state.profile.avatarIdx);
  preview.innerHTML = spriteImgHtml(state.profile.avatarIdx, colorHex, pose);
  preview.style.borderColor = meta.special ? "#ffcc00" : colorHex;
  preview.classList.toggle("is-special", Boolean(meta.special));

  const metaEl = $("home-avatar-meta");
  if (metaEl) {
    metaEl.classList.toggle("is-special", Boolean(meta.special));
    metaEl.innerHTML = `<strong>${meta.icon} ${escapeHtml(meta.name)}</strong><span>${escapeHtml(meta.tag)}</span>`;
  }
}

function renderOpenRooms(rooms) {
  const list = $("open-rooms-list");
  if (!rooms.length) {
    list.innerHTML = `<div class="empty-hint">현재 열려 있는 방이 없습니다. 새 방을 만들어보세요!</div>`;
    return;
  }
  list.innerHTML = "";
  for (const r of rooms) {
    const item = document.createElement("div");
    item.className = "open-room-item";
    const statusText = r.phase === "LOBBY" ? "대기 중" : "경기 중";
    item.innerHTML = `
      <div class="open-room-meta">
        <span class="open-room-code">#${r.code} · ${escapeHtml(r.hostName || "방장")}의 방</span>
        <span class="open-room-sub">${modeLabel(r.mode)} · ${r.players}/${r.maxPlayers}명 · ${statusText}</span>
      </div>
      <button class="btn btn-secondary btn-sm">입장</button>
    `;
    item.querySelector("button").onclick = () => joinRoomByCode(r.code);
    list.appendChild(item);
  }
}

function saveNickname() {
  const val = $("input-nickname").value.trim().slice(0, 10);
  state.profile.name = val;
  localStorage.setItem("kc_name", val);
  return val;
}

function createRoom(isPublic = true) {
  const name = saveNickname();
  trackEvent("create_room", { visibility: isPublic ? "public" : "private" });
  ensureWs(() => {
    sendWs({
      type: "create_room",
      name,
      isPublic,
      colorIdx: state.profile.colorIdx,
      avatarIdx: state.profile.avatarIdx,
    });
  });
}

function startSoloDemo() {
  const name = saveNickname();
  sound.uiClick();
  trackEvent("solo_demo_start");
  ensureWs(() => {
    sendWs({
      type: "solo_demo",
      name,
      colorIdx: state.profile.colorIdx,
      avatarIdx: state.profile.avatarIdx,
    });
  });
}

function quickJoinPublic() {
  const name = saveNickname();
  trackEvent("join_room", { method: "quick" });
  ensureWs(() => {
    sendWs({
      type: "quick_join",
      name,
      colorIdx: state.profile.colorIdx,
      avatarIdx: state.profile.avatarIdx,
    });
  });
}

function joinRoomByCode(rawCode) {
  const code = (rawCode || "").trim().toUpperCase();
  if (!code) {
    showToast("방 코드를 입력해주세요!", "error");
    return;
  }
  const name = saveNickname();
  trackEvent("join_room", { method: "code" });
  ensureWs(() => {
    sendWs({
      type: "join_room",
      code,
      name,
      colorIdx: state.profile.colorIdx,
      avatarIdx: state.profile.avatarIdx,
    });
  });
}

// ==================== 2. LOBBY SCREEN ====================

function renderLobby(room) {
  const host = isHost();
  const mode = room.config.mode;
  const teamCount = mode === "team2" ? 2 : mode === "team4" ? 4 : 0;

  $("lobby-room-code").textContent = room.code;
  $("lobby-player-count").textContent = `${room.players.length} / 8`;

  const isPub = room.config.isPublic !== false;
  const visBadge = $("lobby-visibility-badge");
  const visToggle = $("btn-toggle-visibility");
  if (visBadge) {
    visBadge.textContent = isPub ? "🌐 공개방" : "🔒 비공개방";
    visBadge.className = `vis-badge ${isPub ? "public" : "private"}`;
  }
  if (visToggle) {
    visToggle.classList.toggle("hidden", !host);
    visToggle.textContent = isPub ? "🔒 비공개로 전환" : "🌐 공개방으로 전환";
  }
  const inviteBtn = $("btn-copy-invite");
  if (inviteBtn) {
    inviteBtn.textContent = isPub ? "💬 카톡 초대 복사" : "💬 지인 카톡 초대 복사";
  }

  $("host-roster-tools").classList.toggle("hidden", !host);
  $("btn-shuffle-teams").classList.toggle("hidden", teamCount === 0);
  $("lobby-team-hint").classList.toggle("hidden", teamCount === 0);
  $("host-status-label").textContent = host ? "방장 (수정 가능)" : "관람 모드 (방장이 설정)";
  $("btn-start-match").classList.toggle("hidden", !host);
  $("guest-wait-msg").classList.toggle("hidden", host);

  // Roster 8 slots
  const roster = $("lobby-roster");
  roster.innerHTML = "";
  for (let i = 0; i < 8; i++) {
    const p = room.players[i];
    if (!p) {
      const empty = document.createElement("div");
      empty.className = "slot-card empty";
      empty.textContent = `빈 자리 #${i + 1}`;
      roster.appendChild(empty);
      continue;
    }

    const isMe = p.id === state.playerId;
    const card = document.createElement("div");
    card.className = `slot-card ${isMe ? "is-me" : ""}`;
    card.style.borderColor = teamCount > 0 ? room.teams[p.team % 4].hex : p.color;

    let tags = "";
    if (p.isHost) tags += `<span class="tag-mini tag-host">👑 방장</span>`;
    if (isMe) tags += `<span class="tag-mini tag-me">나</span>`;
    if (p.isBot) tags += `<span class="tag-mini tag-bot">AI 봇</span>`;

    let teamButtonsHtml = "";
    if (teamCount > 0 && (host || isMe)) {
      const btns = [];
      for (let t = 0; t < teamCount; t++) {
        const tm = room.teams[t];
        const active = p.team === t;
        btns.push(
          `<button class="team-dot-btn ${active ? "active" : ""}" data-pid="${p.id}" data-team="${t}" style="${
            active ? `background:${tm.hex}` : ""
          }">${tm.name.replace(" 팀", "")}</button>`
        );
      }
      teamButtonsHtml = `<div class="slot-team-picker">${btns.join("")}</div>`;
    } else if (teamCount > 0) {
      const tm = room.teams[p.team % 4];
      teamButtonsHtml = `<div class="slot-team-picker"><span class="tag-mini" style="background:${tm.bg};color:${tm.hex}">${tm.name}</span></div>`;
    }

    const suitColor = teamCount > 0 ? room.teams[p.team % 4].hex : p.color;
    const kickBtnHtml =
      host && !isMe
        ? `<button class="btn-kick" data-kick-id="${p.id}" title="${p.isBot ? "봇 제거" : "강퇴"}">✕</button>`
        : "";
    card.innerHTML = `
      <div class="slot-avatar" style="border-color:${suitColor}">${spriteImgHtml(p.avatarIdx, suitColor, "walk1")}</div>
      <div class="slot-info">
        <div class="slot-name-row">
          <span>${escapeHtml(p.name)}</span>
          ${tags}
        </div>
        ${teamButtonsHtml}
      </div>
      ${kickBtnHtml}
    `;

    card.querySelectorAll(".btn-kick").forEach((btn) => {
      btn.onclick = () => {
        sendWs({ type: "kick_player", targetId: btn.dataset.kickId });
      };
    });

    card.querySelectorAll(".team-dot-btn").forEach((btn) => {
      btn.onclick = () => {
        sendWs({
          type: "set_team",
          targetId: btn.dataset.pid,
          team: Number(btn.dataset.team),
        });
      };
    });

    roster.appendChild(card);
  }

  // Mode selector
  document.querySelectorAll("#mode-selector .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
    btn.disabled = !host;
  });

  // Game checklist
  const selected = new Set(room.config.selectedGames);
  $("selected-game-count").textContent = String(room.config.selectedGames.length);
  const gList = $("game-checklist");
  gList.innerHTML = "";
  Object.values(room.catalog).forEach((g) => {
    const checked = selected.has(g.id);
    const row = document.createElement("div");
    row.className = `game-check-item ${checked ? "checked" : ""} ${host ? "" : "readonly"}`;
    row.innerHTML = `
      <span class="game-check-icon">${g.icon}</span>
      <div class="game-check-text">
        <strong>${g.title}</strong>
        <small>${g.summary}</small>
      </div>
      <span>${checked ? "✅" : "⬜"}</span>
    `;
    if (host) {
      row.onclick = () => {
        const next = new Set(room.config.selectedGames);
        if (next.has(g.id)) {
          if (next.size <= 1) {
            showToast("최소 1개 종목은 선택되어야 합니다!", "error");
            return;
          }
          next.delete(g.id);
        } else {
          next.add(g.id);
        }
        // Keep canonical catalog order
        const ordered = Object.keys(room.catalog).filter((id) => next.has(id));
        sendWs({ type: "update_config", selectedGames: ordered });
      };
    }
    gList.appendChild(row);
  });

  // Penalty text input (don't overwrite while host is actively typing)
  const penInput = $("input-penalty");
  penInput.disabled = !host;
  if (document.activeElement !== penInput) {
    penInput.value = room.config.penaltyText || "";
  }

  // Chat log
  const chatLog = $("chat-log");
  chatLog.innerHTML = "";
  for (const m of room.chat || []) {
    const div = document.createElement("div");
    div.className = `chat-msg ${m.system ? "system" : ""}`;
    if (m.system) {
      div.textContent = m.text;
    } else {
      div.innerHTML = `<strong style="color:${m.color}">${escapeHtml(m.sender)}</strong>: ${escapeHtml(m.text)}`;
    }
    chatLog.appendChild(div);
  }
  chatLog.scrollTop = chatLog.scrollHeight;
}

// ==================== 3. IN-GAME HUD ====================

function renderGameChromeFromRoom(room) {
  const meta = room.currentGameMeta;
  if (!meta) return;
  $("hud-round-badge").textContent = `R${room.roundNumber} / ${room.totalRounds}`;
  $("hud-game-title").textContent = `${meta.icon} ${meta.title}`;
  $("hud-mode-badge").textContent = modeLabel(room.config.mode);

  const me = room.players.find((p) => p.id === state.playerId);
  const isSpec = Boolean(me && me.spectator);
  $("spectator-banner").classList.toggle("hidden", !isSpec);
}

function renderGameHudTick(tick) {
  const introEl = $("intro-overlay");
  const isIntro = tick.phase === "INTRO";
  introEl.classList.toggle("hidden", !isIntro);

  const me = (tick.players || []).find((p) => p.id === state.playerId);
  if (me) {
    input.updateSelfPosition(me.x, me.y);
  }

  // Enable movement only during active PLAYING phase and if alive participant
  input.setEnabled(tick.phase === "PLAYING" && Boolean(me && me.alive));

  if (isIntro) {
    const sec = Math.max(1, Math.ceil(tick.phaseTimer));
    const cdEl = $("intro-countdown");
    if (state.lastCountdownInt !== sec) {
      state.lastCountdownInt = sec;
      cdEl.textContent = String(sec);
      cdEl.style.animation = "none";
      void cdEl.offsetWidth;
      cdEl.style.animation = "";
      sound.countdown(false);
    }
  } else {
    state.lastCountdownInt = null;
    // Dynamic 16-bit BGM matched to each minigame & tension state!
    const m = tick.map || {};
    if (tick.gameId === "red_light") {
      sound.setBgm("party", { paused: m.light === "RED", fast: m.light === "YELLOW" });
    } else if (tick.gameId === "safe_zone") {
      sound.setBgm("party", { paused: m.stage !== "MUSIC" });
    } else if (tick.gameId === "laser_grid" || tick.gameId === "monster_chase") {
      const fast = (m.rage || m.level || 1) >= 4 || tick.remaining <= 10.0;
      sound.setBgm("intense", { fast });
    } else {
      const fast = Boolean(m.fever) || tick.remaining <= 10.0;
      sound.setBgm("action", { fast });
    }
  }

  // Timer
  const timerEl = $("hud-timer");
  timerEl.textContent = tick.remaining.toFixed(1);
  timerEl.classList.toggle("urgent", tick.phase === "PLAYING" && tick.remaining <= 10.0);

  // Special game status pill
  const sp = $("hud-special-pill");
  const map = tick.map || {};
  if (tick.gameId === "red_light") {
    sp.classList.remove("hidden");
    if (map.light === "GREEN") {
      sp.textContent = "🟢 초록불 — 질주!";
      sp.style.background = "rgba(46, 196, 182, 0.25)";
      sp.style.color = "#5eead4";
    } else if (map.light === "YELLOW") {
      sp.textContent = "🟡 주의 — 멈출 준비!";
      sp.style.background = "rgba(255, 190, 11, 0.25)";
      sp.style.color = "#fde047";
    } else {
      sp.textContent = "🔴 빨간불 — 움직이지 마세요!";
      sp.style.background = "rgba(255, 77, 109, 0.3)";
      sp.style.color = "#fda4af";
    }
  } else if (tick.gameId === "laser_grid") {
    sp.classList.remove("hidden");
    sp.textContent = `⚡ WAVE Lv.${map.level || 1}`;
    sp.style.background = "rgba(99, 102, 241, 0.25)";
    sp.style.color = "#c7d2fe";
  } else if (tick.gameId === "crown_keep" && map.fever) {
    sp.classList.remove("hidden");
    sp.textContent = "🔥 FEVER TIME 2X!";
    sp.style.background = "rgba(255, 190, 11, 0.28)";
    sp.style.color = "#fde047";
  } else if (tick.gameId === "sumo_ring" && map.shrinking) {
    sp.classList.remove("hidden");
    sp.textContent = "⚠️ 링 축소 중!";
    sp.style.background = "rgba(255, 77, 109, 0.24)";
    sp.style.color = "#fda4af";
  } else if (tick.gameId === "safe_zone") {
    sp.classList.remove("hidden");
    if (map.stage === "MUSIC") {
      sp.textContent = `🎵 WAVE ${map.wave || 1} 음악 중`;
      sp.style.background = "rgba(132, 94, 247, 0.25)";
      sp.style.color = "#d0bfff";
    } else if (map.stage === "SCRAMBLE") {
      sp.textContent = `🪑 의자 ${(map.chairs || []).length}개 · ${(map.stageTimer ?? 0).toFixed(1)}초`;
      sp.style.background = "rgba(255, 204, 0, 0.24)";
      sp.style.color = "#ffcc00";
    } else {
      sp.textContent = "⚡ 심판 발동!";
      sp.style.background = "rgba(255, 59, 92, 0.28)";
      sp.style.color = "#ffc9c9";
    }
  } else if (tick.gameId === "monster_chase") {
    sp.classList.remove("hidden");
    const m = map.monster || {};
    const rage = map.rage || 1;
    if (m.stunned) {
      sp.textContent = "💫 괴물 기절 중!";
      sp.style.background = "rgba(56, 217, 169, 0.25)";
      sp.style.color = "#63e6be";
    } else if (m.state === "TELEGRAPH" || m.state === "CHARGE") {
      sp.textContent = "⚠️ 괴물 돌진!";
      sp.style.background = "rgba(255, 59, 92, 0.3)";
      sp.style.color = "#ffc9c9";
    } else if (rage >= 4) {
      sp.textContent = "🔥 광폭화 (Lv.4)";
      sp.style.background = "rgba(255, 59, 92, 0.3)";
      sp.style.color = "#ff8787";
    } else {
      sp.textContent = `👾 RAGE Lv.${rage}`;
      sp.style.background = "rgba(132, 94, 247, 0.25)";
      sp.style.color = "#d0bfff";
    }
  } else {
    sp.classList.add("hidden");
  }

  // Dash cooldown meter for local player (+ mobile touch DASH button sync!)
  const fill = $("hud-dash-fill");
  const touchDashBtn = $("btn-touch-dash");
  const touchDashSub = $("touch-dash-sub");
  if (me) {
    const cdMax = me.dashCdMax || 2.2;
    const pct = Math.max(0, Math.min(100, (1 - me.dashCd / cdMax) * 100));
    const isReady = me.dashCd <= 0.01;
    fill.style.width = `${pct}%`;
    fill.classList.toggle("ready", isReady);
    if (touchDashBtn) {
      touchDashBtn.classList.toggle("ready", isReady);
      if (touchDashSub) {
        touchDashSub.textContent = isReady ? "READY" : `${me.dashCd.toFixed(1)}s`;
      }
    }
  }

  // Live sidebar leaderboard
  renderLiveSidebar(tick);
}

function renderLiveSidebar(tick) {
  const players = tick.players || [];
  const mode = tick.mode;
  const teams = state.room?.teams || [];

  // Team live summary
  const teamBox = $("live-team-summary");
  if (mode !== "ffa" && teams.length) {
    const tc = mode === "team2" ? 2 : 4;
    const html = [];
    for (let t = 0; t < tc; t++) {
      const members = players.filter((p) => p.team === t);
      if (!members.length) continue;
      let stat;
      if (tick.gameId === "crown_keep") {
        const pts = Math.round(members.reduce((s, p) => s + p.metric, 0));
        stat = `${pts}pt`;
      } else if (tick.gameId === "red_light") {
        const avg = Math.round(members.reduce((s, p) => s + p.metric, 0) / members.length);
        stat = `${avg}%`;
      } else {
        const aliveCnt = members.filter((p) => p.alive).length;
        stat = `생존 ${aliveCnt}/${members.length}`;
      }
      const tm = teams[t];
      html.push(
        `<div class="live-team-pill" style="background:${tm.bg};border-color:${tm.hex};color:${tm.hex}"><span>${tm.name.replace(" 팀", "")}</span><span>${stat}</span></div>`
      );
    }
    teamBox.innerHTML = html.join("");
    teamBox.classList.remove("hidden");
  } else {
    teamBox.classList.add("hidden");
  }

  // Sort players by relevance for the game
  const sorted = [...players].sort((a, b) => {
    if (tick.gameId === "crown_keep" || tick.gameId === "red_light") {
      return b.metric - a.metric;
    }
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return b.metric - a.metric;
  });

  const list = $("live-player-list");
  list.innerHTML = sorted
    .map((p) => {
      let val = "";
      if (tick.gameId === "crown_keep") {
        val = `${p.crown ? "👑 " : ""}${Math.round(p.metric)}pt`;
      } else if (tick.gameId === "red_light") {
        val = p.finished ? "🏁 완주" : `${Math.round(p.metric)}%`;
      } else if (tick.gameId === "laser_grid") {
        val = p.alive ? (p.hp > 1 ? "🛡️❤️" : "❤️") : "☠️";
      } else {
        val = p.alive ? "생존" : "☠️";
      }
      const borderCol = p.teamColor || p.color;
      return `
        <div class="live-player-row ${p.alive ? "" : "dead"} ${p.id === state.playerId ? "is-me" : ""}" style="border-left-color:${borderCol}">
          ${spriteImgHtml(p.avatarIdx, borderCol, p.alive ? "idle" : "idle")}
          <span class="live-p-name">${escapeHtml(p.name)}</span>
          <span class="live-p-val">${val}</span>
        </div>
      `;
    })
    .join("");
}

// ==================== 4. ROUND RESULT ====================

let resultTimerInterval = null;

function renderRoundResult(room) {
  const res = room.lastRoundResult;
  if (!res) return;

  $("result-round-tag").textContent = `ROUND ${res.roundNumber} / ${res.totalRounds} 결과`;
  $("result-game-title").textContent = `${res.game.icon} ${res.game.title} 정산`;
  $("btn-skip-result").classList.toggle("hidden", !isHost());

  let left = Math.ceil(room.phaseTimer || 6);
  $("result-countdown").textContent = String(left);
  clearInterval(resultTimerInterval);
  resultTimerInterval = setInterval(() => {
    left = Math.max(0, left - 1);
    $("result-countdown").textContent = String(left);
    if (left <= 0) clearInterval(resultTimerInterval);
  }, 1000);

  // Team cards
  const teamBox = $("result-team-cards");
  if (res.mode !== "ffa" && res.teamRows.length) {
    teamBox.classList.remove("hidden");
    teamBox.innerHTML = res.overallTeams
      .map(
        (t, idx) => `
        <div class="team-score-card" style="border-color:${t.hex}">
          <div>
            <div style="font-size:12px;color:#94a3b8">${idx + 1}위 팀</div>
            <div style="font-size:18px;font-weight:900;color:${t.hex}">${t.name}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:22px;font-weight:900;color:#ffbe0b">${t.totalScore}pt</div>
            <div style="font-size:12px;color:#7dd3fc">+${t.roundPoints}pt${t.teamBonus ? ` (1등 보너스 +${t.teamBonus})` : ""}</div>
          </div>
        </div>
      `
      )
      .join("");
  } else {
    teamBox.classList.add("hidden");
  }

  // Round standings
  $("result-round-table").innerHTML = res.playerRows
    .map((p) => {
      const col = res.mode !== "ffa" ? room.teams[p.team % 4].hex : p.color;
      const bonusStr = p.bonusPoints ? ` (+보너스 ${p.bonusPoints})` : "";
      return `
        <div class="standing-row ${p.rank === 1 ? "rank-1" : ""}" style="border-left-color:${col}">
          <span class="standing-rank">${medalFor(p.rank)}</span>
          ${spriteImgHtml(p.avatarIdx, col, p.rank === 1 ? "dash" : "idle", "pixel-sprite standing-avatar")}
          <div class="standing-main">
            <div class="standing-name">${escapeHtml(p.name)}</div>
            <div class="standing-sub">${escapeHtml(p.metricLabel)}${bonusStr}</div>
          </div>
          <div class="standing-pts">+${p.roundPoints}pt</div>
        </div>
      `;
    })
    .join("");

  // Overall standings
  $("result-overall-table").innerHTML = res.overallPlayers
    .map((p, idx) => {
      const col = res.mode !== "ffa" ? room.teams[p.team % 4].hex : p.color;
      return `
        <div class="standing-row ${idx === 0 ? "rank-1" : ""}" style="border-left-color:${col}">
          <span class="standing-rank">${medalFor(idx + 1)}</span>
          ${spriteImgHtml(p.avatarIdx, col, idx === 0 ? "dash" : "idle", "pixel-sprite standing-avatar")}
          <div class="standing-main">
            <div class="standing-name">${escapeHtml(p.name)}</div>
            <div class="standing-sub">라운드 우승 ${p.wins}회 · 킬 ${p.eliminations}회</div>
          </div>
          <div class="standing-pts">${p.totalScore}pt</div>
        </div>
      `;
    })
    .join("");
}

// ==================== 5. FINAL PODIUM (LAST-PLACE ROAST FINALE) ====================

function renderPodium(room) {
  const res = room.lastRoundResult;
  if (!res) return;

  const isTeam = res.mode !== "ffa" && res.overallTeams.length > 0;
  const miniBar = $("podium-mini-winners");
  const shameStage = $("podium-shame-stage");
  const penText = res.penaltyText || "";

  // 1. Tiny understated Top 1-3 bar
  if (isTeam) {
    const topChips = res.overallTeams.slice(0, 3).map((t, i) => {
      const rep = res.overallPlayers.find((p) => p.team === t.team);
      return `
        <span class="mini-winner-chip">
          <span>${medalFor(i + 1)}</span>
          ${spriteImgHtml(rep?.avatarIdx ?? 0, t.hex, "idle")}
          <strong style="color:${t.hex}">${t.name}</strong>
          <span>(${t.totalScore}pt)</span>
        </span>
      `;
    });
    miniBar.innerHTML = `<span>참고 · 상위 팀:</span>${topChips.join("")}`;
  } else {
    const topChips = res.overallPlayers.slice(0, 3).map((p, i) => `
      <span class="mini-winner-chip">
        <span>${medalFor(i + 1)}</span>
        ${spriteImgHtml(p.avatarIdx, p.color, "idle")}
        <strong>${escapeHtml(p.name)}</strong>
        <span>(${p.totalScore}pt)</span>
      </span>
    `);
    miniBar.innerHTML = `<span>참고 · 상위권:</span>${topChips.join("")}`;
  }

  // 2. Giant Main Spotlight on Last Place (or Last Team) + Surrounding Roast Bubbles!
  let headline = "💀 오늘의 꼴찌 공개! 💀";
  let victimName = "";
  let victimSub = "";
  let avatarsHtml = "";
  let lastTeamId = null;
  let lastPlayerId = null;

  if (isTeam && res.overallTeams.length >= 1) {
    const lastTeam = res.overallTeams[res.overallTeams.length - 1];
    lastTeamId = lastTeam.team;
    const members = res.overallPlayers.filter((p) => p.team === lastTeam.team);
    headline = "💀 오늘의 꼴찌 팀 공개!! 💀";
    victimName = `${lastTeam.name}`;
    victimSub = `팀원: ${members.map((m) => m.name).join(", ")} · 최종 ${lastTeam.totalScore}pt`;
    avatarsHtml = members
      .map(
        (m) => `
        <div class="shame-avatar-box team-member" style="border-color:${lastTeam.hex}" title="${escapeHtml(m.name)}">
          ${spriteImgHtml(m.avatarIdx, lastTeam.hex, "shame")}
        </div>
      `
      )
      .join("");
  } else if (res.overallPlayers.length >= 1) {
    const lastP = res.overallPlayers[res.overallPlayers.length - 1];
    lastPlayerId = lastP.id;
    const totalN = res.overallPlayers.length;
    headline = "💀 영광의(?) 오늘의 꼴찌!! 💀";
    victimName = `${lastP.name}`;
    victimSub = `최종 ${totalN}등 / ${totalN}명 · ${lastP.totalScore}pt (우승 ${lastP.wins}회)`;
    avatarsHtml = `
      <div class="shame-avatar-box" style="border-color:${lastP.color}">
        ${spriteImgHtml(lastP.avatarIdx, lastP.color, "shame")}
      </div>
    `;
  }

  const penaltyHtml = penText
    ? `<div class="shame-penalty-banner">🎯 ${escapeHtml(penText)}</div>`
    : "";

  shameStage.innerHTML = `
    <div class="shame-badge">🚨 HALL OF SHAME · 꼴찌 스포트라이트 🚨</div>
    <h1 class="shame-headline">${headline}</h1>
    <div class="shame-layout">
      <div class="taunt-col left">
        <div class="taunt-bubble big d1">💬 바보!</div>
        <div class="taunt-bubble hot big d2">💬 아무것두못하쥬~</div>
        <div class="taunt-bubble d3">💬 키보드 연결됨??</div>
      </div>

      <div class="shame-hero-col">
        <div class="shame-crown-tag">💩 ▼ 꼴찌 당첨 ▼ 💩</div>
        <div class="shame-sprites-row">${avatarsHtml}</div>
        <div class="shame-victim-name">${escapeHtml(victimName)}</div>
        <div class="shame-victim-sub">${escapeHtml(victimSub)}</div>
        ${penaltyHtml}
      </div>

      <div class="taunt-col right">
        <div class="taunt-bubble big r1">💬 멍충이!</div>
        <div class="taunt-bubble hot r2">💬 실화냐 ㅋㅋㅋㅋ</div>
        <div class="taunt-bubble r3">💬 손가락 괜찮으세요?</div>
      </div>
    </div>
  `;

  // 3. Full leaderboard (with last place highlighted in crimson!)
  $("podium-full-list").innerHTML = res.overallPlayers
    .map((p, idx) => {
      const col = isTeam ? room.teams[p.team % 4].hex : p.color;
      const teamSuffix = isTeam ? ` · ${room.teams[p.team % 4].name}` : "";
      const isLast = isTeam ? p.team === lastTeamId : p.id === lastPlayerId;
      const pose = isLast ? "shame" : idx === 0 ? "dash" : "idle";
      const rankBadge = isLast ? "💀" : medalFor(idx + 1);
      return `
        <div class="standing-row ${isLast ? "rank-last" : idx === 0 ? "rank-1" : ""}" style="border-left-color:${col}">
          <span class="standing-rank">${rankBadge}</span>
          ${spriteImgHtml(p.avatarIdx, col, pose, "pixel-sprite standing-avatar")}
          <div class="standing-main">
            <div class="standing-name">${escapeHtml(p.name)}${isLast ? " (꼴찌!)" : ""}</div>
            <div class="standing-sub">우승 ${p.wins}회 · 킬 ${p.eliminations}회${teamSuffix}</div>
          </div>
          <div class="standing-pts">${p.totalScore}pt</div>
        </div>
      `;
    })
    .join("");

  $("btn-return-lobby").classList.toggle("hidden", !isHost());
  $("podium-guest-wait").classList.toggle("hidden", isHost());
}

function medalFor(rank) {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `${rank}`;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ==================== COMIC ROAST RAIN ====================

function startConfetti() {
  stopConfetti();
  const c = $("confetti-canvas");
  const ctx = c.getContext("2d");
  const resize = () => {
    c.width = window.innerWidth;
    c.height = window.innerHeight;
  };
  resize();
  const tokens = ["ㅋ", "ㅋㅋ", "바보", "멍충이", "💧", "💩", "ㅎ", "?"];
  const palette = ["#ff3b5c", "#ffcc00", "#4dabf7", "#ff8787", "#e599f7", "#ffd43b"];
  const pieces = Array.from({ length: 58 }, () => ({
    x: Math.random() * c.width,
    y: Math.random() * c.height - c.height,
    vy: 65 + Math.random() * 110,
    vx: (Math.random() - 0.5) * 45,
    rot: (Math.random() - 0.5) * 0.4,
    vrot: (Math.random() - 0.5) * 1.4,
    size: 14 + Math.floor(Math.random() * 12),
    text: tokens[Math.floor(Math.random() * tokens.length)],
    color: palette[Math.floor(Math.random() * palette.length)],
  }));

  let last = performance.now();
  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const p of pieces) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y > c.height + 30) {
        p.y = -30;
        p.x = Math.random() * c.width;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = 0.52;
      ctx.font = `bold ${p.size}px "DungGeunMo", "Malgun Gothic", monospace`;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
    confettiRaf = requestAnimationFrame(step);
  };
  confettiRaf = requestAnimationFrame(step);
}

function stopConfetti() {
  if (confettiRaf) {
    cancelAnimationFrame(confettiRaf);
    confettiRaf = null;
  }
}

// ==================== EVENT WIRING ====================

function wireEvents() {
  $("input-nickname").value = state.profile.name;

  $("btn-solo-demo").onclick = startSoloDemo;
  $("btn-quick-join").onclick = quickJoinPublic;
  $("btn-create-public").onclick = () => createRoom(true);
  $("btn-create-private").onclick = () => createRoom(false);
  $("btn-join-room").onclick = () => joinRoomByCode($("input-room-code").value);
  $("input-room-code").addEventListener("keydown", (e) => {
    if (e.key === "Enter") joinRoomByCode($("input-room-code").value);
  });
  $("btn-refresh-rooms").onclick = fetchServerInfo;
  $("btn-copy-home-url").onclick = () => {
    const rawUrl = ($("home-lan-url").textContent || "").trim() || "https://8inparty.kr";
    trackEvent("copy_home_share");
    copyText(buildHomeShareText(rawUrl), "💬 단톡방 추천 문구와 링크를 복사했습니다!");
  };

  // Lobby controls
  $("btn-copy-invite").onclick = () => {
    trackEvent("copy_invite", { is_public: state.room?.config?.isPublic !== false });
    copyText(
      buildLobbyInviteText(getInviteUrl(), state.room),
      "💬 카톡 초대 문구와 링크를 복사했습니다! 단톡방에 붙여넣기하세요!"
    );
  };
  $("btn-toggle-visibility").onclick = () => {
    if (!isHost() || !state.room) return;
    sendWs({ type: "update_config", isPublic: !state.room.config.isPublic });
  };
  $("btn-leave-room").onclick = () => sendWs({ type: "leave_room" });
  $("btn-add-bot").onclick = () => sendWs({ type: "add_bot" });
  $("btn-remove-bot").onclick = () => sendWs({ type: "remove_bot" });
  $("btn-shuffle-teams").onclick = () => sendWs({ type: "shuffle_teams" });
  $("btn-start-match").onclick = () => {
    trackEvent("match_start", {
      mode: state.room?.config?.mode || "ffa",
      players: (state.room?.players || []).length,
    });
    sendWs({ type: "start_match" });
  };
  $("btn-skip-result").onclick = () => sendWs({ type: "skip_result" });
  $("btn-return-lobby").onclick = () => {
    ads.showPostMatchAd(() => {
      sendWs({ type: "return_lobby" });
    });
  };

  const saveRoastBtn = $("btn-save-roast-img");
  if (saveRoastBtn) {
    saveRoastBtn.onclick = async () => {
      sound.uiClick();
      saveRoastBtn.disabled = true;
      try {
        const res = await saveRoastImage(state.room);
        if (res.ok) {
          trackEvent("save_roast_image", { mode: state.room?.lastRoundResult?.mode || "ffa" });
        }
        if (res.ok && res.mode === "download") {
          showToast("📸 꼴찌 인증샷 PNG가 저장되었습니다! 단톡방에 공유해보세요!", "success");
        } else if (res.ok && res.mode === "share") {
          showToast("📸 꼴찌 인증샷 공유 완료!", "success");
        } else if (res.mode !== "cancelled") {
          showToast("이미지 저장에 실패했습니다. 다시 시도해주세요.", "error");
        }
      } finally {
        saveRoastBtn.disabled = false;
      }
    };
  }

  const shareRoastTextBtn = $("btn-share-roast-text");
  if (shareRoastTextBtn) {
    shareRoastTextBtn.onclick = () => {
      sound.uiClick();
      const text = buildRoastShareText(state.room);
      trackEvent("share_roast_text", {
        mode: state.room?.lastRoundResult?.mode || "ffa",
        has_penalty: Boolean((state.room?.lastRoundResult?.penaltyText || "").trim()),
      });
      copyText(text, "💬 카톡·단톡방 결과 문구가 복사되었습니다! 그대로 붙여넣기하세요!");
    };
  }

  document.querySelectorAll("#mode-selector .seg-btn").forEach((btn) => {
    btn.onclick = () => {
      if (!isHost()) return;
      sendWs({ type: "update_config", mode: btn.dataset.mode });
    };
  });

  let penaltyDebounce = null;
  $("input-penalty").addEventListener("input", (e) => {
    if (!isHost()) return;
    clearTimeout(penaltyDebounce);
    penaltyDebounce = setTimeout(() => {
      sendWs({ type: "update_config", penaltyText: e.target.value });
    }, 250);
  });

  $("chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $("chat-input");
    const txt = inp.value.trim();
    if (!txt) return;
    sendWs({ type: "chat", text: txt });
    inp.value = "";
  });

  document.querySelectorAll(".btn-mute-toggle").forEach((btn) => {
    btn.onclick = () => {
      sound.toggleMute();
      syncMuteButtons();
    };
  });

  document.querySelectorAll(".btn-bgm-toggle").forEach((btn) => {
    btn.onclick = () => {
      sound.toggleBgm();
      syncMuteButtons();
    };
  });

  document.querySelectorAll(".btn-fullscreen-toggle").forEach((btn) => {
    btn.onclick = () => {
      sound.uiClick();
      toggleFullscreen();
    };
  });

  document.addEventListener("fullscreenchange", () => {
    syncFullscreenButtons();
    fitGameViewport();
  });
  document.addEventListener("webkitfullscreenchange", () => {
    syncFullscreenButtons();
    fitGameViewport();
  });

  window.addEventListener("resize", fitGameViewport);
  window.addEventListener("orientationchange", () => setTimeout(fitGameViewport, 150));
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fitGameViewport);
    window.visualViewport.addEventListener("scroll", fitGameViewport);
  }
  const stage = document.querySelector(".canvas-stage");
  if (stage && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(fitGameViewport).observe(stage);
  }

  document.querySelectorAll(".emote-btn").forEach((btn) => {
    btn.onclick = () => {
      input.sendEmote(btn.dataset.emote);
    };
  });

  // Auto-enable touch controls on mobile/tablet devices + manual 🕹️ toggle
  const setTouchMode = (on) => {
    document.body.classList.toggle("touch-mode", on);
    const tc = $("touch-controls");
    if (tc) tc.classList.toggle("hidden", !on);
    const btn = $("btn-touch-toggle");
    if (btn) btn.classList.toggle("btn-accent", on);
  };

  const isTouchDevice =
    window.matchMedia("(pointer: coarse)").matches ||
    (navigator.maxTouchPoints || 0) > 0 ||
    "ontouchstart" in window;
  setTouchMode(isTouchDevice);

  window.addEventListener(
    "touchstart",
    () => {
      if (!document.body.classList.contains("touch-mode")) {
        setTouchMode(true);
      }
    },
    { once: true, passive: true }
  );

  const touchToggle = $("btn-touch-toggle");
  if (touchToggle) {
    touchToggle.onclick = () => {
      setTouchMode(!document.body.classList.contains("touch-mode"));
    };
  }
}

// ==================== BOOTSTRAP ====================

wireEvents();
syncMuteButtons();
syncFullscreenButtons();
fitGameViewport();
fetchServerInfo();
sound.setBgm("lobby");

// Pre-fill room code if invited via ?room=XXXX link
const params = new URLSearchParams(location.search);
const invitedCode = params.get("room");
if (invitedCode) {
  $("input-room-code").value = invitedCode.toUpperCase();
  showToast(`초대 코드 ${invitedCode.toUpperCase()}가 입력되었습니다. 닉네임 입력 후 '방 입장'을 눌러주세요!`, "success");
}
