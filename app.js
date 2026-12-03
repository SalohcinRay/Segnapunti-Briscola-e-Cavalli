/* ==========================================================================
 * CONFIGURAZIONE SINCRONIZZAZIONE GOOGLE DRIVE (usata nella Tappa 6)
 * ========================================================================== */
const LINK_DRIVE = "https://drive.google.com/file/d/1ZO2dbXD0XsHATb-fyNOu2vpH0QoVIBTy/view?usp=sharing";
const URL_APPS_SCRIPT = "";

/* ==========================================================================
 * VERSIONE APP E ATTIVAZIONE PROGRESSIVA TAPPE
 * ========================================================================== */
const APP_VERSION = "1.2.0 (Tappa 2)";
const SCHEMA_VERSION = 1;

const FEATURES = {
  // Il controllo del saldo storico Splid su "Elimina" verrà attivato nella Tappa 5
  splidBalanceCheckEnabled: false
};

/* ==========================================================================
 * UTILITÀ VALUTA, TESTO E ID
 * ========================================================================== */
function formatEuro(cents, withPlus = false) {
  const n = Math.trunc(Number(cents) || 0);
  const abs = Math.abs(n);
  const euro = Math.floor(abs / 100);
  const cent = String(abs % 100).padStart(2, "0");
  const base = `€ ${euro},${cent}`;
  if (n < 0) return `−${base}`;
  if (withPlus && n > 0) return `+${base}`;
  return base;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, """);
}

function formatItalianNamesList(names) {
  if (!names || names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

function randomToken(len = 6) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const arr = new Uint8Array(len);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

function isReservedMortoName(name) {
  const norm = name.trim().toLowerCase();
  return norm === "morto" || norm === "-| morto |-";
}

/* ==========================================================================
 * REGOLE PUNTEGGIO BRISCOLA A 5
 * ========================================================================== */
function computeBriscolaHandDeltas(callerSlot, calledSlot, outcome) {
  const same = callerSlot === calledSlot;
  const isWin = outcome === "V" || outcome === "V120";
  const mult = outcome === "V120" || outcome === "S120" ? 2 : 1;
  const sign = isWin ? 1 : -1;

  const deltas = [0, 0, 0, 0, 0];
  if (same) {
    for (let i = 0; i < 5; i++) {
      deltas[i] = i === callerSlot ? 4 * mult * sign : -1 * mult * sign;
    }
  } else {
    for (let i = 0; i < 5; i++) {
      if (i === callerSlot) deltas[i] = 2 * mult * sign;
      else if (i === calledSlot) deltas[i] = 1 * mult * sign;
      else deltas[i] = -1 * mult * sign;
    }
  }
  return deltas;
}

/* ==========================================================================
 * INDEXEDDB: LOG APPEND-ONLY, METADATI DISPOSITIVO, PREFERENZE LOCALI
 * ========================================================================== */
const DB_NAME = "segnapunti_amici_db";
const DB_VERSION = 1;

let dbInstance = null;
let deviceId = "";
let localSeq = 0;
let eventLog = [];
let appState = null;
let storagePersisted = false;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("events")) {
        db.createObjectStore("events", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("prefs")) {
        db.createObjectStore("prefs", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function idbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPutMeta(key, value) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction("meta", "readwrite");
    tx.objectStore("meta").put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function compareEvents(a, b) {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  if (a.dev !== b.dev) return a.dev < b.dev ? -1 : 1;
  const sa = Number(a.seq) || 0;
  const sb = Number(b.seq) || 0;
  if (sa !== sb) return sa - sb;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function serializeEventLine(ev) {
  return JSON.stringify({
    v: ev.v,
    id: ev.id,
    dev: ev.dev,
    ts: ev.ts,
    seq: ev.seq,
    type: ev.type,
    data: ev.data
  });
}

async function appendEvents(items, shouldRender = true) {
  if (!items || items.length === 0) return [];
  const nowBase = Date.now();
  const created = items.map((item, idx) => {
    localSeq += 1;
    const ts = new Date(nowBase + idx).toISOString();
    const id = `${ts}_${deviceId}_${localSeq}_${randomToken(4)}`;
    const ev = {
      v: SCHEMA_VERSION,
      id,
      dev: deviceId,
      ts,
      seq: localSeq,
      type: item.type,
      data: item.data || {}
    };
    ev.raw = serializeEventLine(ev);
    return ev;
  });

  await new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(["events", "meta"], "readwrite");
    const evStore = tx.objectStore("events");
    for (const ev of created) {
      evStore.put(ev);
    }
    tx.objectStore("meta").put({ key: "localSeq", value: localSeq });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  eventLog.push(...created);
  eventLog.sort(compareEvents);
  appState = rebuildState(eventLog);
  if (shouldRender) render();
  return created;
}

async function appendEvent(type, data, shouldRender = true) {
  return appendEvents([{ type, data }], shouldRender);
}

/* ==========================================================================
 * MOTORE DI RICOSTRUZIONE DELLO STATO DAL LOG (FONTE DI VERITÀ)
 * ========================================================================== */
function rebuildState(events) {
  const sorted = [...events].sort(compareEvents);

  // 1) Mappa transitiva fusioni giocatori
  const mergeMap = new Map();
  for (const ev of sorted) {
    if (ev.type === "PLAYER_MERGE" && ev.data && Array.isArray(ev.data.sourceIds) && ev.data.targetId) {
      for (const srcId of ev.data.sourceIds) {
        if (srcId !== ev.data.targetId) {
          mergeMap.set(srcId, ev.data.targetId);
        }
      }
    }
  }

  function resolvePlayerId(id) {
    if (!id || id === "morto") return id;
    let cur = id;
    const visited = new Set();
    while (mergeMap.has(cur) && !visited.has(cur)) {
      visited.add(cur);
      cur = mergeMap.get(cur);
    }
    return cur;
  }

  // 2) Set degli eventi annullati tramite riga di storno (*_VOID)
  const voidedEventIds = new Set();
  for (const ev of sorted) {
    if (
      (ev.type === "BRISCOLA_HAND_VOID" ||
       ev.type === "CAVALLI_HAND_VOID" ||
       ev.type === "SPLID_PAYMENT_VOID") &&
      ev.data && ev.data.targetEventId
    ) {
      voidedEventIds.add(ev.data.targetEventId);
    }
  }

  const playersById = new Map();

  // Stato Briscola a 5 completo
  const briscola = {
    slots: [null, null, null, null, null],
    targetScore: 7,
    inProgress: false,
    manuallyEnded: false,
    currentMatchId: null,
    hands: [],             // Mani attive (non stornate) della partita corrente o appena chiusa
    scores: [0, 0, 0, 0, 0],
    winnerSlots: []
  };

  let rawBriscolaMatchHands = [];

  function recomputeCurrentBriscolaMatch() {
    if (!briscola.currentMatchId) {
      briscola.hands = [];
      briscola.scores = [0, 0, 0, 0, 0];
      briscola.winnerSlots = [];
      briscola.inProgress = false;
      return;
    }

    const activeHands = [];
    let runningTotals = [0, 0, 0, 0, 0];
    let autoWinSlots = [];

    for (const h of rawBriscolaMatchHands) {
      if (voidedEventIds.has(h.eventId)) continue;
      // Se per anomalie di sync ci fossero mani successive a una mano già vincente, si ignorano
      if (autoWinSlots.length > 0) continue;

      const deltas = Array.isArray(h.deltas)
        ? h.deltas.map((v) => Math.trunc(Number(v) || 0))
        : [0, 0, 0, 0, 0];
      runningTotals = runningTotals.map((tot, idx) => tot + (deltas[idx] || 0));

      const maxScore = Math.max(...runningTotals);
      let handWinners = [];
      if (maxScore >= h.targetAtHand) {
        handWinners = runningTotals
          .map((sc, idx) => (sc === maxScore ? idx : -1))
          .filter((idx) => idx >= 0);
        autoWinSlots = handWinners;
      }

      activeHands.push({
        eventId: h.eventId,
        slots: h.slots.map((s) => resolvePlayerId(s)),
        callerSlot: h.callerSlot,
        calledSlot: h.calledSlot,
        callerId: resolvePlayerId(h.callerId),
        calledId: resolvePlayerId(h.calledId),
        outcome: h.outcome,
        deltas,
        totalsAfter: [...runningTotals],
        targetAtHand: h.targetAtHand,
        closedMatch: handWinners.length > 0,
        winnerSlots: handWinners
      });
    }

    briscola.hands = activeHands;
    briscola.scores = [...runningTotals];
    briscola.winnerSlots = autoWinSlots;
    // Se la partita non è stata terminata manualmente e nessuna mano attiva l'ha chiusa per punteggio, è in corso!
    // Annullare l'ultima mano che aveva chiuso la partita la riapre automaticamente.
    briscola.inProgress = !briscola.manuallyEnded && autoWinSlots.length === 0;
  }

  // Stato Cavalli (Tappa 3)
  const cavalli = {
    roster: [],
    betCents: 50,
    inProgress: false,
    currentSessionId: null,
    sessionPlayers: [],
    sessionBalances: {}
  };

  // Stato Splid (Tappa 5)
  const splid = {
    historicalBalances: {},
    lastSessionId: null,
    lastSessionBalances: {},
    payments: []
  };

  function addHistoricalDelta(rawPlayerId, cents) {
    const pid = resolvePlayerId(rawPlayerId);
    if (!pid || pid === "morto") return;
    splid.historicalBalances[pid] = (splid.historicalBalances[pid] || 0) + cents;
  }

  for (const ev of sorted) {
    const d = ev.data || {};
    switch (ev.type) {
      case "PLAYER_ADD": {
        playersById.set(d.playerId, {
          id: d.playerId,
          name: String(d.name || "").trim(),
          deleted: false,
          mergedInto: null
        });
        break;
      }

      case "PLAYER_REACTIVATE": {
        const target = playersById.get(d.playerId) || playersById.get(resolvePlayerId(d.playerId));
        if (target) {
          target.deleted = false;
          if (d.name) target.name = String(d.name).trim();
        }
        break;
      }

      case "PLAYER_RENAME": {
        const direct = playersById.get(d.playerId);
        if (direct && !direct.mergedInto) {
          direct.name = String(d.name || "").trim();
        } else {
          const canonical = playersById.get(resolvePlayerId(d.playerId));
          if (canonical) canonical.name = String(d.name || "").trim();
        }
        break;
      }

      case "PLAYER_DELETE": {
        const p = playersById.get(d.playerId);
        if (p) p.deleted = true;
        briscola.slots = briscola.slots.map((s) => (s === d.playerId ? null : s));
        cavalli.roster = cavalli.roster.filter((id) => id !== d.playerId);
        break;
      }

      case "PLAYER_MERGE": {
        const { sourceIds = [], targetId, name } = d;
        for (const sid of sourceIds) {
          const sp = playersById.get(sid);
          if (sp && sid !== targetId) {
            sp.mergedInto = targetId;
          }
        }
        playersById.set(targetId, {
          id: targetId,
          name: String(name || "").trim(),
          deleted: false,
          mergedInto: null
        });

        const seenSlots = new Set();
        briscola.slots = briscola.slots.map((s) => {
          if (!s || s === "morto") return s;
          const mapped = sourceIds.includes(s) ? targetId : s;
          if (seenSlots.has(mapped)) return null;
          seenSlots.add(mapped);
          return mapped;
        });

        const nextRoster = [];
        for (const id of cavalli.roster) {
          const mapped = sourceIds.includes(id) ? targetId : id;
          if (!nextRoster.includes(mapped)) nextRoster.push(mapped);
        }
        cavalli.roster = nextRoster;
        break;
      }

      /* --- EVENTI BRISCOLA A 5 --- */
      case "BRISCOLA_SLOT_SET": {
        const idx = Number(d.slotIndex);
        if (idx >= 0 && idx < 5) {
          const val = d.playerId ? resolvePlayerId(d.playerId) : null;
          if (val && val !== "morto") {
            for (let i = 0; i < 5; i++) {
              if (i !== idx && briscola.slots[i] === val) {
                briscola.slots[i] = null;
              }
            }
          }
          briscola.slots[idx] = val;
        }
        break;
      }

      case "BRISCOLA_TARGET_SET": {
        const t = Math.trunc(Number(d.targetScore));
        if (t >= 1) {
          briscola.targetScore = t;
        }
        break;
      }

      case "BRISCOLA_START": {
        briscola.currentMatchId = d.matchId;
        briscola.manuallyEnded = false;
        if (Array.isArray(d.slots) && d.slots.length === 5) {
          briscola.slots = d.slots.map((s) => (s ? resolvePlayerId(s) : null));
        }
        if (d.targetScore) {
          const t = Math.trunc(Number(d.targetScore));
          if (t >= 1) briscola.targetScore = t;
        }
        rawBriscolaMatchHands = [];
        recomputeCurrentBriscolaMatch();
        break;
      }

      case "BRISCOLA_HAND": {
        if (briscola.currentMatchId && d.matchId === briscola.currentMatchId) {
          rawBriscolaMatchHands.push({
            eventId: ev.id,
            slots: Array.isArray(d.slots) ? [...d.slots] : [...briscola.slots],
            callerSlot: Number(d.callerSlot),
            calledSlot: Number(d.calledSlot),
            callerId: d.callerId,
            calledId: d.calledId,
            outcome: d.outcome,
            deltas: d.deltas,
            targetAtHand: Math.trunc(Number(d.targetScore) || briscola.targetScore)
          });
          recomputeCurrentBriscolaMatch();
        }
        break;
      }

      case "BRISCOLA_HAND_VOID": {
        if (briscola.currentMatchId && (!d.matchId || d.matchId === briscola.currentMatchId)) {
          recomputeCurrentBriscolaMatch();
        }
        break;
      }

      case "BRISCOLA_END": {
        if (briscola.currentMatchId && (!d.matchId || d.matchId === briscola.currentMatchId)) {
          briscola.manuallyEnded = true;
          recomputeCurrentBriscolaMatch();
        }
        break;
      }

      /* --- EVENTI CAVALLI E SPLID (predisposti) --- */
      case "CAVALLI_START": {
        cavalli.inProgress = true;
        cavalli.currentSessionId = d.sessionId;
        splid.lastSessionId = d.sessionId;
        break;
      }

      case "CAVALLI_END": {
        cavalli.inProgress = false;
        break;
      }

      case "CAVALLI_HAND": {
        if (!voidedEventIds.has(ev.id) && d.deltas) {
          for (const [pid, cents] of Object.entries(d.deltas)) {
            addHistoricalDelta(pid, Math.trunc(Number(cents) || 0));
          }
        }
        break;
      }

      case "SPLID_PAYMENT": {
        if (!voidedEventIds.has(ev.id)) {
          const amount = Math.trunc(Number(d.cents) || 0);
          addHistoricalDelta(d.fromId, +amount);
          addHistoricalDelta(d.toId, -amount);
        }
        break;
      }
    }
  }

  const allNonMergedPlayers = [];
  const activePlayers = [];
  for (const p of playersById.values()) {
    if (!p.mergedInto) {
      allNonMergedPlayers.push(p);
      if (!p.deleted) activePlayers.push(p);
    }
  }

  activePlayers.sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));

  return {
    playersById,
    allNonMergedPlayers,
    activePlayers,
    resolvePlayerId,
    briscola,
    cavalli,
    splid
  };
}

function isAnyGameInProgress() {
  if (!appState) return false;
  return Boolean(appState.briscola.inProgress || appState.cavalli.inProgress);
}

function getBriscolaSlotDisplay(slotValue, fallbackText = "") {
  if (slotValue === "morto") {
    return { label: "-| Morto |-", isMorto: true, isEmpty: false };
  }
  if (!slotValue) {
    return { label: fallbackText, isMorto: false, isEmpty: true };
  }
  const p = appState.playersById.get(slotValue);
  return {
    label: p ? p.name : fallbackText,
    isMorto: false,
    isEmpty: !p
  };
}

/* ==========================================================================
 * STATO UI LOCALE, NAVIGAZIONE, MESSAGGIO FLASH E POPUP MODALE
 * ========================================================================== */
let currentGame = "briscola"; // 'briscola' | 'cavalli'
let currentScreen = "game";   // 'game' | 'giocatori' | 'gestione' | 'opzioni' | 'statistiche' | 'splid'
let navStack = [];

const selectedPlayerIds = new Set();

// Selezione carte nella mano di Briscola a 5 (non salvata nel log finché non si sceglie l'esito)
let briscolaSelection = {
  callerSlot: null,
  calledSlot: null
};

function resetBriscolaSelection() {
  briscolaSelection.callerSlot = null;
  briscolaSelection.calledSlot = null;
}

let flashTimer = null;
function showFlash(text) {
  const el = document.getElementById("flash-msg");
  el.textContent = text;
  el.classList.add("visible");
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    el.classList.remove("visible");
  }, 2000);
}

let activeModalCancel = null;
let modalAutoTimer = null;

function closePopup() {
  if (modalAutoTimer) {
    clearTimeout(modalAutoTimer);
    modalAutoTimer = null;
  }
  activeModalCancel = null;
  const overlay = document.getElementById("modal-overlay");
  overlay.classList.add("hidden");
  document.getElementById("modal-body").innerHTML = "";
  document.getElementById("modal-actions").innerHTML = "";
}

function showTimedPopup(title, messageHtml, durationMs = 2000, onClose = null) {
  closePopup();
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = messageHtml;
  document.getElementById("modal-actions").innerHTML = "";
  document.getElementById("modal-overlay").classList.remove("hidden");
  activeModalCancel = () => {
    closePopup();
    if (onClose) onClose();
  };
  modalAutoTimer = setTimeout(() => {
    closePopup();
    if (onClose) onClose();
  }, durationMs);
}

function showInfoPopup(title, messageText) {
  closePopup();
  document.getElementById("modal-title").textContent = title;
  const body = document.getElementById("modal-body");
  body.textContent = messageText;
  const actions = document.getElementById("modal-actions");
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "w2k-btn";
  okBtn.textContent = "OK";
  okBtn.onclick = () => closePopup();
  actions.appendChild(okBtn);
  activeModalCancel = () => closePopup();
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function showInfoHtmlPopup(title, messageHtml) {
  closePopup();
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").innerHTML = messageHtml;
  const actions = document.getElementById("modal-actions");
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "w2k-btn";
  okBtn.textContent = "OK";
  okBtn.onclick = () => closePopup();
  actions.appendChild(okBtn);
  activeModalCancel = () => closePopup();
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function showConfirmPopup(title, messageText, onYes, onNo = null) {
  closePopup();
  document.getElementById("modal-title").textContent = title;
  document.getElementById("modal-body").textContent = messageText;
  const actions = document.getElementById("modal-actions");

  const yesBtn = document.createElement("button");
  yesBtn.type = "button";
  yesBtn.className = "w2k-btn";
  yesBtn.textContent = "Sì";
  yesBtn.onclick = () => {
    closePopup();
    if (onYes) onYes();
  };

  const noBtn = document.createElement("button");
  noBtn.type = "button";
  noBtn.className = "w2k-btn";
  noBtn.textContent = "No";
  noBtn.onclick = () => {
    closePopup();
    if (onNo) onNo();
  };

  actions.append(yesBtn, noBtn);
  activeModalCancel = () => {
    closePopup();
    if (onNo) onNo();
  };
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function showInputPopup({ title, label, initialValue = "", suggestions = [], validateAndSubmit }) {
  closePopup();
  document.getElementById("modal-title").textContent = title;
  const body = document.getElementById("modal-body");

  const lbl = document.createElement("div");
  lbl.textContent = label;
  body.appendChild(lbl);

  const input = document.createElement("input");
  input.type = "text";
  input.className = "modal-input";
  input.value = initialValue;
  input.autocomplete = "off";
  body.appendChild(input);

  if (suggestions.length > 0) {
    const chipsWrap = document.createElement("div");
    chipsWrap.className = "merge-chips";
    for (const s of suggestions) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "w2k-btn merge-chip";
      chip.textContent = s;
      chip.onclick = () => {
        input.value = s;
        errBox.textContent = "";
        input.focus();
      };
      chipsWrap.appendChild(chip);
    }
    body.appendChild(chipsWrap);
  }

  const errBox = document.createElement("div");
  errBox.className = "modal-error";
  body.appendChild(errBox);

  const tryConfirm = async () => {
    const errMsg = await validateAndSubmit(input.value);
    if (errMsg) {
      errBox.textContent = errMsg;
      input.focus();
    } else {
      closePopup();
    }
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      tryConfirm();
    }
  });

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "w2k-btn";
  okBtn.textContent = "OK";
  okBtn.onclick = tryConfirm;

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "w2k-btn";
  cancelBtn.textContent = "Annulla";
  cancelBtn.onclick = () => closePopup();

  const actionsContainer = document.getElementById("modal-actions");
  actionsContainer.append(okBtn, cancelBtn);
  activeModalCancel = () => closePopup();

  document.getElementById("modal-overlay").classList.remove("hidden");
  setTimeout(() => {
    input.focus();
    input.select();
  }, 30);
}

function navigateTo(nextScreen, nextGame = currentGame) {
  if (nextScreen === currentScreen && nextGame === currentGame) return;
  navStack.push({ screen: currentScreen, game: currentGame });
  if (navStack.length > 30) navStack.shift();

  if (currentScreen === "giocatori" && nextScreen !== "giocatori") {
    selectedPlayerIds.clear();
  }
  currentScreen = nextScreen;
  currentGame = nextGame;
  armBackGuard();
  render();
}

function armBackGuard() {
  try {
    if (!history.state || !history.state.segnapuntiGuard) {
      history.pushState({ segnapuntiGuard: true }, "");
    }
  } catch (_) {}
}

window.addEventListener("popstate", () => {
  if (activeModalCancel) {
    activeModalCancel();
    armBackGuard();
    return;
  }
  if (currentScreen === "giocatori" && selectedPlayerIds.size > 0) {
    selectedPlayerIds.clear();
    render();
    armBackGuard();
    return;
  }
  if (navStack.length > 0) {
    const prev = navStack.pop();
    currentScreen = prev.screen;
    currentGame = prev.game;
    render();
  }
  armBackGuard();
});

/* ==========================================================================
 * LOGICA MENU "GIOCATORI" (AGGIUNGI, RIATTIVA, RINOMINA, ELIMINA, FONDI)
 * ========================================================================== */
function openAddPlayerDialog() {
  showInputPopup({
    title: "Aggiungi giocatore",
    label: "Nome del giocatore:",
    initialValue: "",
    validateAndSubmit: async (rawVal) => {
      const name = rawVal.trim();
      if (!name) return "Il nome non può essere vuoto.";
      if (isReservedMortoName(name)) return "Nome riservato al gioco.";

      const lower = name.toLowerCase();
      const existing = appState.allNonMergedPlayers.find(
        (p) => p.name.toLowerCase() === lower
      );

      if (existing) {
        if (!existing.deleted) {
          return "Nome già presente in anagrafica.";
        }
        await appendEvent("PLAYER_REACTIVATE", {
          playerId: existing.id,
          name
        });
        showFlash("Giocatore riattivato");
        return null;
      }

      const newId = `p_${Date.now().toString(36)}_${randomToken(5)}`;
      await appendEvent("PLAYER_ADD", { playerId: newId, name });
      return null;
    }
  });
}

function openRenamePlayerDialog() {
  if (selectedPlayerIds.size !== 1) return;
  const playerId = [...selectedPlayerIds][0];
  const player = appState.playersById.get(playerId);
  if (!player) return;

  showInputPopup({
    title: "Rinomina giocatore",
    label: "Correggi il nome:",
    initialValue: player.name,
    validateAndSubmit: async (rawVal) => {
      const newName = rawVal.trim();
      if (!newName) return "Il nome non può essere vuoto.";
      if (isReservedMortoName(newName)) return "Nome riservato al gioco.";

      if (newName === player.name) {
        selectedPlayerIds.clear();
        render();
        return null;
      }

      const lower = newName.toLowerCase();
      const conflict = appState.allNonMergedPlayers.find(
        (other) => other.id !== player.id && other.name.toLowerCase() === lower
      );
      if (conflict) {
        return "Nome già in uso; per unire due giocatori usa Fondi";
      }

      await appendEvent("PLAYER_RENAME", { playerId: player.id, name: newName });
      selectedPlayerIds.clear();
      render();
      return null;
    }
  });
}

function openDeletePlayersFlow() {
  if (selectedPlayerIds.size < 1 || isAnyGameInProgress()) return;
  const ids = [...selectedPlayerIds];

  if (FEATURES.splidBalanceCheckEnabled) {
    const nonZero = ids
      .map((id) => ({
        player: appState.playersById.get(id),
        balance: appState.splid.historicalBalances[id] || 0
      }))
      .filter((x) => x.player && x.balance !== 0);

    if (nonZero.length > 0) {
      const listStr = nonZero
        .map((x) => `${x.player.name} (${formatEuro(x.balance, true)})`)
        .join(", ");
      showInfoPopup(
        "Impossibile eliminare",
        `Il saldo storico in Splid deve essere 0. Giocatori con saldo aperto: ${listStr}.`
      );
      return;
    }
  }

  const names = ids
    .map((id) => appState.playersById.get(id)?.name)
    .filter(Boolean);
  const msg =
    names.length === 1
      ? `Eliminare "${names[0]}" dall'elenco dei giocatori selezionabili?`
      : `Eliminare i ${names.length} giocatori selezionati (${names.join(", ")})?`;

  showConfirmPopup("Conferma eliminazione", msg, async () => {
    const batch = ids.map((playerId) => ({
      type: "PLAYER_DELETE",
      data: { playerId }
    }));
    selectedPlayerIds.clear();
    await appendEvents(batch);
  });
}

function openMergePlayersFlow() {
  if (selectedPlayerIds.size < 2 || isAnyGameInProgress()) return;
  const sourceIds = [...selectedPlayerIds];
  const sourceNames = sourceIds
    .map((id) => appState.playersById.get(id)?.name)
    .filter(Boolean);

  showConfirmPopup(
    "Conferma fusione",
    `Vuoi fondere ${sourceNames.join(", ")} in un unico giocatore? L'operazione sommerà statistiche e saldi.`,
    () => {
      showInputPopup({
        title: "Fondi giocatori",
        label: "Scegli o scrivi il nuovo nome:",
        initialValue: sourceNames[0] || "",
        suggestions: sourceNames,
        validateAndSubmit: async (rawVal) => {
          const mergedName = rawVal.trim();
          if (!mergedName) return "Il nome non può essere vuoto.";
          if (isReservedMortoName(mergedName)) return "Nome riservato al gioco.";

          const lower = mergedName.toLowerCase();
          const sourceSet = new Set(sourceIds);

          const conflict = appState.allNonMergedPlayers.find(
            (other) => !sourceSet.has(other.id) && other.name.toLowerCase() === lower
          );
          if (conflict) {
            return "Nome già in uso da un altro giocatore non incluso nella fusione.";
          }

          const targetId = `p_${Date.now().toString(36)}_${randomToken(5)}`;
          selectedPlayerIds.clear();
          await appendEvent("PLAYER_MERGE", {
            sourceIds,
            targetId,
            name: mergedName
          });
          return null;
        }
      });
    }
  );
}

/* ==========================================================================
 * LOGICA COMPLETA BRISCOLA A 5 (AVVIO, TERMINE, MANO, GESTIONE, ANNULLA)
 * ========================================================================== */
async function handleBriscolaStartOrStop() {
  const b = appState.briscola;

  if (!b.inProgress) {
    // Avvio partita: verifica che tutti e 5 gli slot abbiano un giocatore o "-| Morto |-"
    const allFilled = b.slots.every((s) => Boolean(s));
    if (!allFilled) {
      showFlash("Scegli i 5 giocatori in Gestione");
      return;
    }
    resetBriscolaSelection();
    const matchId = `bm_${Date.now().toString(36)}_${randomToken(5)}`;
    await appendEvent("BRISCOLA_START", {
      matchId,
      slots: [...b.slots],
      targetScore: b.targetScore
    });
    return;
  }

  // Termina partita anticipatamente con conferma
  showConfirmPopup(
    "Termina partita",
    "Vuoi terminare la partita di Briscola a 5 in corso?",
    async () => {
      resetBriscolaSelection();
      await appendEvent("BRISCOLA_END", {
        matchId: b.currentMatchId
      });
    }
  );
}

function handleBriscolaCardTap(slotIndex) {
  if (!appState.briscola.inProgress) return;

  // Se tutte e 5 le posizioni non fossero piene (es. un giocatore eliminato per anomalie esterne)
  if (!appState.briscola.slots[slotIndex]) {
    showFlash("Scegli i 5 giocatori in Gestione");
    return;
  }

  if (briscolaSelection.callerSlot === null) {
    briscolaSelection.callerSlot = slotIndex;
    render();
  } else if (briscolaSelection.calledSlot === null) {
    briscolaSelection.calledSlot = slotIndex;
    render();
  } else {
    // Terzo tocco sulle carte
    showFlash("Oh il gioco non è solo chiamare!");
  }
}

async function handleBriscolaOutcomeTap(outcomeCode) {
  const b = appState.briscola;
  if (!b.inProgress) return;

  if (briscolaSelection.callerSlot === null || briscolaSelection.calledSlot === null) {
    showFlash("Chi ha chiamato chi?????");
    return;
  }

  if (!b.slots.every((s) => Boolean(s))) {
    showFlash("Scegli i 5 giocatori in Gestione");
    return;
  }

  const callerSlot = briscolaSelection.callerSlot;
  const calledSlot = briscolaSelection.calledSlot;
  const deltas = computeBriscolaHandDeltas(callerSlot, calledSlot, outcomeCode);

  const currentSlotsSnapshot = [...b.slots];
  const callerId = currentSlotsSnapshot[callerSlot];
  const calledId = currentSlotsSnapshot[calledSlot];
  const isWinOutcome = outcomeCode === "V" || outcomeCode === "V120";

  // Elenco vincitori della singola mano per il popup "Complimenti"
  let handWinnerSlotIndices = [];
  if (isWinOutcome) {
    handWinnerSlotIndices =
      callerSlot === calledSlot ? [callerSlot] : [callerSlot, calledSlot];
  } else {
    for (let i = 0; i < 5; i++) {
      if (i !== callerSlot && i !== calledSlot) handWinnerSlotIndices.push(i);
    }
  }
  const handWinnerNames = handWinnerSlotIndices.map(
    (idx) => getBriscolaSlotDisplay(currentSlotsSnapshot[idx]).label
  );

  resetBriscolaSelection();

  await appendEvent("BRISCOLA_HAND", {
    matchId: b.currentMatchId,
    slots: currentSlotsSnapshot,
    callerSlot,
    calledSlot,
    callerId,
    calledId,
    outcome: outcomeCode,
    deltas,
    targetScore: b.targetScore
  });

  // Controlla se dopo questa mano la partita si è conclusa per raggiungimento soglia
  const updatedB = appState.briscola;
  const matchJustWon = updatedB.winnerSlots && updatedB.winnerSlots.length > 0;
  const matchWinnerNames = matchJustWon
    ? updatedB.winnerSlots.map((idx) => getBriscolaSlotDisplay(updatedB.slots[idx]).label)
    : [];

  const complimentiHtml = `
    <div class="popup-centered-msg">
      <div class="popup-centered-title">Complimenti</div>
      <div class="popup-centered-names">${escapeHtml(handWinnerNames.join(", "))}</div>
    </div>
  `;

  showTimedPopup("Mano conclusa", complimentiHtml, 2000, () => {
    if (matchJustWon && matchWinnerNames.length > 0) {
      const verb = matchWinnerNames.length === 1 ? "ha vinto" : "hanno vinto";
      const winText = `${formatItalianNamesList(matchWinnerNames)} ${verb}`;
      showInfoHtmlPopup(
        "Fine partita",
        `<div class="popup-centered-msg">
           <div class="popup-centered-names" style="font-size:17px;">${escapeHtml(winText)}</div>
         </div>`
      );
    }
  });
}

function openBriscolaSlotPicker(slotIndex) {
  const b = appState.briscola;
  const currentVal = b.slots[slotIndex];

  // Giocatori già seduti negli altri 4 slot (non possono stare in due slot contemporaneamente)
  const occupiedElsewhere = new Set();
  for (let i = 0; i < 5; i++) {
    if (i !== slotIndex && b.slots[i] && b.slots[i] !== "morto") {
      occupiedElsewhere.add(b.slots[i]);
    }
  }

  closePopup();
  document.getElementById("modal-title").textContent = `Scelta giocatore — Slot ${slotIndex + 1}`;
  const body = document.getElementById("modal-body");

  const list = document.createElement("div");
  list.className = "picker-list";

  const selectValue = async (newPlayerId) => {
    closePopup();
    if (newPlayerId === currentVal) return;
    await appendEvent("BRISCOLA_SLOT_SET", {
      slotIndex,
      playerId: newPlayerId
    });
  };

  // 1. "-| Morto |-" sempre in cima alla lista e scritto in rosso (può stare in più slot)
  const mortoBtn = document.createElement("button");
  mortoBtn.type = "button";
  mortoBtn.className =
    "picker-item morto-option" + (currentVal === "morto" ? " current" : "");
  mortoBtn.innerHTML = `<span>-| Morto |-</span><span>${currentVal === "morto" ? "✓" : ""}</span>`;
  mortoBtn.onclick = () => selectValue("morto");
  list.appendChild(mortoBtn);

  // 2. Giocatori attivi dall'anagrafica non già presenti in un altro slot
  const availablePlayers = appState.activePlayers.filter(
    (p) => !occupiedElsewhere.has(p.id)
  );

  for (const p of availablePlayers) {
    const item = document.createElement("button");
    item.type = "button";
    const isCur = currentVal === p.id;
    item.className = "picker-item" + (isCur ? " current" : "");
    item.innerHTML = `<span>${escapeHtml(p.name)}</span><span>${isCur ? "✓" : ""}</span>`;
    item.onclick = () => selectValue(p.id);
    list.appendChild(item);
  }

  // 3. Opzione per svuotare lo slot (solo se la partita non è in corso)
  if (currentVal && !b.inProgress) {
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "picker-item clear-option";
    clearBtn.textContent = "— Svuota slot —";
    clearBtn.onclick = () => selectValue(null);
    list.appendChild(clearBtn);
  }

  body.appendChild(list);

  if (appState.activePlayers.length === 0) {
    const note = document.createElement("div");
    note.style.fontSize = "12px";
    note.style.color = "#555";
    note.style.marginTop = "6px";
    note.textContent = "Suggerimento: aggiungi i tuoi amici nel menu «Giocatori».";
    body.appendChild(note);
  }

  const actions = document.getElementById("modal-actions");
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "w2k-btn";
  cancelBtn.textContent = "Annulla";
  cancelBtn.onclick = () => closePopup();
  actions.appendChild(cancelBtn);

  activeModalCancel = () => closePopup();
  document.getElementById("modal-overlay").classList.remove("hidden");
}

async function updateBriscolaTargetScore(newTarget) {
  const parsed = Math.trunc(Number(newTarget));
  if (!Number.isFinite(parsed) || parsed < 1) {
    render();
    return;
  }
  if (parsed === appState.briscola.targetScore) {
    render();
    return;
  }
  await appendEvent("BRISCOLA_TARGET_SET", { targetScore: parsed });
}

function handleBriscolaUndoLastHand() {
  const b = appState.briscola;
  // Annullabile nella partita corrente (anche se l'ultima mano l'aveva appena chiusa per punteggio,
  // purché non sia stata chiusa manualmente con "Termina")
  if (!b.currentMatchId || b.hands.length === 0 || b.manuallyEnded) return;

  const lastHand = b.hands[b.hands.length - 1];
  const extraMsg = lastHand.closedMatch
    ? " La partita chiusa da questa mano verrà riaperta."
    : "";

  showConfirmPopup(
    "Annulla ultima mano",
    `Vuoi annullare la mano #${b.hands.length} e ripristinare i punteggi precedenti?${extraMsg}`,
    async () => {
      resetBriscolaSelection();
      await appendEvent("BRISCOLA_HAND_VOID", {
        matchId: b.currentMatchId,
        targetEventId: lastHand.eventId
      });
      showFlash("Ultima mano annullata");
    }
  );
}

/* ==========================================================================
 * HELPER INTESTAZIONE UNIFICATA PER I MENU
 * ========================================================================== */
function createMenuHeaderBar(titleText, subtitleText = "", rightElement = null) {
  const bar = document.createElement("div");
  bar.className = "menu-header-bar";

  const leftSlot = document.createElement("div");
  leftSlot.className = "menu-header-slot-left";

  const titleWrap = document.createElement("h2");
  titleWrap.className = "menu-header-title";
  titleWrap.textContent = titleText;
  if (subtitleText) {
    const sub = document.createElement("span");
    sub.className = "menu-header-subtitle";
    sub.textContent = subtitleText;
    titleWrap.appendChild(sub);
  }

  const rightSlot = document.createElement("div");
  rightSlot.className = "menu-header-slot-right";
  if (rightElement) rightSlot.appendChild(rightElement);

  bar.append(leftSlot, titleWrap, rightSlot);
  return bar;
}

/* ==========================================================================
 * RENDERING INTERFACCIA
 * ========================================================================== */
function renderTopAndBottomBars() {
  const btnGiocatori = document.getElementById("nav-giocatori");
  const btnGestione = document.getElementById("nav-gestione");
  const btnOpzioni = document.getElementById("nav-opzioni");
  const btnAction = document.getElementById("nav-action");
  const bottomBar = document.getElementById("bottom-bar");
  const mainArea = document.getElementById("main-area");

  btnGiocatori.classList.toggle("active-screen", currentScreen === "giocatori");
  btnGestione.classList.toggle(
    "active-screen",
    currentScreen === "gestione" || currentScreen === "statistiche" || currentScreen === "splid"
  );
  btnOpzioni.classList.toggle("active-screen", currentScreen === "opzioni");

  mainArea.classList.remove("frame-giocatori", "frame-gestione", "frame-opzioni");
  if (currentScreen === "giocatori") {
    mainArea.classList.add("frame-giocatori");
  } else if (
    currentScreen === "gestione" ||
    currentScreen === "statistiche" ||
    currentScreen === "splid"
  ) {
    mainArea.classList.add("frame-gestione");
  } else if (currentScreen === "opzioni") {
    mainArea.classList.add("frame-opzioni");
  }

  const isMenuScreen = currentScreen !== "game";
  btnAction.classList.remove("action-start", "action-stop");

  if (isMenuScreen) {
    btnAction.textContent = "Torna alla partita";
  } else {
    const running =
      currentGame === "briscola"
        ? appState.briscola.inProgress
        : appState.cavalli.inProgress;
    if (running) {
      btnAction.textContent = "Termina";
      btnAction.classList.add("action-stop");
    } else {
      btnAction.textContent = "Inizia";
      btnAction.classList.add("action-start");
    }
  }

  bottomBar.classList.toggle("hidden", currentScreen === "giocatori");

  document
    .getElementById("tab-briscola")
    .classList.toggle("active", currentGame === "briscola");
  document
    .getElementById("tab-cavalli")
    .classList.toggle("active", currentGame === "cavalli");
}

function renderGiocatoriScreen(container) {
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "w2k-btn players-add-btn";
  addBtn.title = "Aggiungi giocatore";
  addBtn.textContent = "+";
  addBtn.onclick = openAddPlayerDialog;

  wrap.appendChild(createMenuHeaderBar("Anagrafica", "", addBtn));

  const hint = document.createElement("p");
  hint.className = "players-hint";
  hint.textContent =
    selectedPlayerIds.size === 0
      ? "Tieni premuto su un nome per selezionarlo."
      : isAnyGameInProgress()
      ? "Partita/sessione in corso: puoi rinominare, ma non eliminare o fondere."
      : "Tocca altri nomi per aggiungerli o rimuoverli dalla selezione.";
  wrap.appendChild(hint);

  const listBox = document.createElement("div");
  listBox.className = "players-list-box";

  if (appState.activePlayers.length === 0) {
    const empty = document.createElement("div");
    empty.className = "players-empty";
    empty.textContent =
      "Nessun giocatore in anagrafica. Tocca «+» in alto a destra per aggiungerne uno.";
    listBox.appendChild(empty);
  } else {
    for (const p of appState.activePlayers) {
      const row = document.createElement("div");
      const isSelected = selectedPlayerIds.has(p.id);
      row.className = "player-row" + (isSelected ? " selected" : "");

      const nameSpan = document.createElement("span");
      nameSpan.textContent = p.name;
      row.appendChild(nameSpan);

      if (selectedPlayerIds.size > 0) {
        const chk = document.createElement("span");
        chk.className = "player-check";
        chk.textContent = isSelected ? "✓" : "";
        row.appendChild(chk);
      }

      let pressTimer = null;
      let startX = 0;
      let startY = 0;
      let longPressTriggered = false;

      row.addEventListener("contextmenu", (e) => e.preventDefault());

      row.addEventListener("pointerdown", (e) => {
        if (e.button && e.button !== 0) return;
        startX = e.clientX;
        startY = e.clientY;
        longPressTriggered = false;

        if (selectedPlayerIds.size === 0) {
          pressTimer = setTimeout(() => {
            longPressTriggered = true;
            selectedPlayerIds.add(p.id);
            if (navigator.vibrate) navigator.vibrate(25);
            render();
          }, 450);
        }
      });

      row.addEventListener("pointermove", (e) => {
        if (!pressTimer) return;
        if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      });

      const cancelPress = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };
      row.addEventListener("pointerup", cancelPress);
      row.addEventListener("pointercancel", cancelPress);

      row.addEventListener("click", () => {
        if (longPressTriggered) {
          longPressTriggered = false;
          return;
        }
        if (selectedPlayerIds.size > 0) {
          if (selectedPlayerIds.has(p.id)) {
            selectedPlayerIds.delete(p.id);
          } else {
            selectedPlayerIds.add(p.id);
          }
          render();
        }
      });

      listBox.appendChild(row);
    }
  }

  wrap.appendChild(listBox);

  const count = selectedPlayerIds.size;
  if (count >= 1) {
    const actionsBar = document.createElement("div");
    actionsBar.className = "players-actions-bar";
    const gameActive = isAnyGameInProgress();

    if (count === 1) {
      const btnRename = document.createElement("button");
      btnRename.type = "button";
      btnRename.className = "w2k-btn";
      btnRename.textContent = "Rinomina";
      btnRename.onclick = openRenamePlayerDialog;
      actionsBar.appendChild(btnRename);
    }

    const btnDelete = document.createElement("button");
    btnDelete.type = "button";
    btnDelete.className = "w2k-btn";
    btnDelete.textContent = "Elimina";
    btnDelete.disabled = gameActive;
    btnDelete.onclick = openDeletePlayersFlow;
    actionsBar.appendChild(btnDelete);

    if (count >= 2) {
      const btnMerge = document.createElement("button");
      btnMerge.type = "button";
      btnMerge.className = "w2k-btn";
      btnMerge.textContent = "Fondi";
      btnMerge.disabled = gameActive;
      btnMerge.onclick = openMergePlayersFlow;
      actionsBar.appendChild(btnMerge);
    }

    wrap.appendChild(actionsBar);
  }

  container.appendChild(wrap);
}

/* ==========================================================================
 * SCHERMATA DI GIOCO "BRISCOLA A 5" COMPLETA
 * ========================================================================== */
function renderBriscolaGameScreen(container) {
  const b = appState.briscola;
  const wrap = document.createElement("div");
  wrap.className = "briscola-layout";

  const slotHeaders = b.slots.map((id, idx) =>
    getBriscolaSlotDisplay(id, `Slot ${idx + 1}`)
  );

  // METÀ ALTA: tabella scorrevole col dito, 5 colonne, totali parziali per riga
  const topHalf = document.createElement("div");
  topHalf.className = "briscola-top-half";

  const table = document.createElement("table");
  table.className = "score-table";

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  for (const h of slotHeaders) {
    const th = document.createElement("th");
    if (h.isMorto) th.className = "morto-text";
    th.textContent = h.label;
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  if (b.hands.length > 0) {
    b.hands.forEach((hand, rowIdx) => {
      const tr = document.createElement("tr");
      if (rowIdx === b.hands.length - 1) tr.className = "last-hand-row";
      for (let col = 0; col < 5; col++) {
        const td = document.createElement("td");
        td.textContent = String(hand.totalsAfter[col]);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
  }
  table.appendChild(tbody);
  topHalf.appendChild(table);

  // METÀ BASSA: scritta centrata, 5 carte di schiena, spazio riservato Annulla, 4 bottoni
  const bottomHalf = document.createElement("div");
  bottomHalf.className = "briscola-bottom-half";

  const promptEl = document.createElement("div");
  promptEl.className = "briscola-prompt-center game-free-text";
  promptEl.textContent = "Chi ha chiamato chi?";
  bottomHalf.appendChild(promptEl);

  const cardsRow = document.createElement("div");
  cardsRow.className = "cards-5-row";

  for (let idx = 0; idx < 5; idx++) {
    const info = getBriscolaSlotDisplay(b.slots[idx], `Slot ${idx + 1}`);
    let highlight = "none";
    if (b.inProgress) {
      const isCaller = briscolaSelection.callerSlot === idx;
      const isCalled = briscolaSelection.calledSlot === idx;
      if (isCaller && isCalled) highlight = "both";
      else if (isCaller) highlight = "caller";
      else if (isCalled) highlight = "called";
    }

    const slotDiv = document.createElement("div");
    slotDiv.className =
      "card-slot" + (b.inProgress ? " interactive" : " card-disabled");
    slotDiv.innerHTML = CardsSVG.renderCardBackSVG({
      label: info.label,
      isMorto: info.isMorto,
      highlight
    });

    if (b.inProgress) {
      slotDiv.onclick = () => handleBriscolaCardTap(idx);
    }
    cardsRow.appendChild(slotDiv);
  }
  bottomHalf.appendChild(cardsRow);

  // Riga fissa sempre riservata per il bottone "Annulla"
  const annullaRow = document.createElement("div");
  annullaRow.className = "annulla-reserved-row";
  const annullaBtn = document.createElement("button");
  annullaBtn.type = "button";
  const showAnnulla = b.inProgress && briscolaSelection.callerSlot !== null;
  annullaBtn.className = "w2k-btn" + (showAnnulla ? "" : " invisible");
  annullaBtn.textContent = "Annulla";
  annullaBtn.onclick = () => {
    resetBriscolaSelection();
    render();
  };
  annullaRow.appendChild(annullaBtn);
  bottomHalf.appendChild(annullaRow);

  // 4 bottoni esito: sopra Vittoria / Sconfitta, sotto Vittoria 120-0 / Sconfitta 120-0
  const outcomeGrid = document.createElement("div");
  outcomeGrid.className = "outcome-grid";

  const outcomes = [
    { code: "V", label: "Vittoria", cls: "v" },
    { code: "S", label: "Sconfitta", cls: "s" },
    { code: "V120", label: "Vittoria 120-0", cls: "v120" },
    { code: "S120", label: "Sconfitta 120-0", cls: "s120" }
  ];

  for (const o of outcomes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `outcome-btn ${o.cls}`;
    btn.textContent = o.label;
    btn.disabled = !b.inProgress;
    btn.onclick = () => handleBriscolaOutcomeTap(o.code);
    outcomeGrid.appendChild(btn);
  }
  bottomHalf.appendChild(outcomeGrid);

  wrap.append(topHalf, bottomHalf);
  container.appendChild(wrap);

  // Scorrimento automatico della tabella all'ultima riga
  requestAnimationFrame(() => {
    topHalf.scrollTop = topHalf.scrollHeight;
  });
}

/* ==========================================================================
 * MENU "GESTIONE" (COMPLETO PER BRISCOLA A 5, PREDISPOSTO PER CAVALLI)
 * ========================================================================== */
function renderGestioneScreen(container) {
  if (currentGame === "cavalli") {
    const wrap = document.createElement("div");
    wrap.className = "menu-screen";
    wrap.appendChild(createMenuHeaderBar("Gestione", "Cavalli"));
    const box = document.createElement("div");
    box.className = "w2k-box";
    box.innerHTML = `
      <p style="margin:6px 0 4px;">
        La gestione dei giocatori in sessione, Annulla ultima mano e Splid per <strong>Cavalli</strong>
        verrà attivata nella <strong>Tappa 3</strong>.
      </p>
    `;
    wrap.appendChild(box);
    container.appendChild(wrap);
    return;
  }

  // GESTIONE BRISCOLA A 5
  const b = appState.briscola;
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";

  wrap.appendChild(createMenuHeaderBar("Gestione", "Briscola a 5"));

  // Riquadro 1: 5 carte piacentine di schiena per scegliere i 5 giocatori (o Morto)
  const slotsBox = document.createElement("div");
  slotsBox.className = "w2k-box";

  const slotsLabel = document.createElement("p");
  slotsLabel.className = "gestione-cards-label";
  slotsLabel.textContent = "Tocca una carta per scegliere il giocatore dello slot:";
  slotsBox.appendChild(slotsLabel);

  const cardsRow = document.createElement("div");
  cardsRow.className = "cards-5-row";

  for (let idx = 0; idx < 5; idx++) {
    const val = b.slots[idx];
    const info = getBriscolaSlotDisplay(val, "Scegli…");
    const slotDiv = document.createElement("div");
    slotDiv.className = "card-slot interactive" + (info.isEmpty ? " empty-slot" : "");
    slotDiv.innerHTML = CardsSVG.renderCardBackSVG({
      label: info.label,
      isMorto: info.isMorto,
      highlight: "none"
    });
    slotDiv.onclick = () => openBriscolaSlotPicker(idx);
    cardsRow.appendChild(slotDiv);
  }
  slotsBox.appendChild(cardsRow);
  wrap.appendChild(slotsBox);

  // Riquadro 2: Punteggio di vittoria (intero, default 7; se cambia vale dalla mano successiva)
  const targetBox = document.createElement("div");
  targetBox.className = "w2k-box";

  const targetRow = document.createElement("div");
  targetRow.className = "target-score-row";

  const targetLbl = document.createElement("div");
  targetLbl.className = "target-score-label";
  targetLbl.innerHTML = `Punteggio di vittoria<span class="target-score-note">Vale dalla mano successiva</span>`;

  const stepper = document.createElement("div");
  stepper.className = "target-stepper";

  const minusBtn = document.createElement("button");
  minusBtn.type = "button";
  minusBtn.className = "w2k-btn target-step-btn";
  minusBtn.textContent = "−";
  minusBtn.disabled = b.targetScore <= 1;
  minusBtn.onclick = () => updateBriscolaTargetScore(b.targetScore - 1);

  const targetInput = document.createElement("input");
  targetInput.type = "number";
  targetInput.inputMode = "numeric";
  targetInput.min = "1";
  targetInput.step = "1";
  targetInput.className = "target-input";
  targetInput.value = String(b.targetScore);
  targetInput.onchange = () => updateBriscolaTargetScore(targetInput.value);
  targetInput.onblur = () => {
    const v = Math.trunc(Number(targetInput.value));
    if (!Number.isFinite(v) || v < 1) {
      targetInput.value = String(b.targetScore);
    }
  };

  const plusBtn = document.createElement("button");
  plusBtn.type = "button";
  plusBtn.className = "w2k-btn target-step-btn";
  plusBtn.textContent = "+";
  plusBtn.onclick = () => updateBriscolaTargetScore(b.targetScore + 1);

  stepper.append(minusBtn, targetInput, plusBtn);
  targetRow.append(targetLbl, stepper);
  targetBox.appendChild(targetRow);
  wrap.appendChild(targetBox);

  // Riquadro 3: Bottoni "Annulla ultima mano" e "Statistiche"
  const btnsCol = document.createElement("div");
  btnsCol.className = "gestione-buttons-col";

  const canUndo =
    Boolean(b.currentMatchId) && b.hands.length > 0 && !b.manuallyEnded;

  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "w2k-btn";
  undoBtn.textContent = "Annulla ultima mano";
  undoBtn.disabled = !canUndo;
  undoBtn.onclick = handleBriscolaUndoLastHand;

  const statsBtn = document.createElement("button");
  statsBtn.type = "button";
  statsBtn.className = "w2k-btn";
  statsBtn.textContent = "Statistiche";
  statsBtn.onclick = () => navigateTo("statistiche", currentGame);

  btnsCol.append(undoBtn, statsBtn);
  wrap.appendChild(btnsCol);

  container.appendChild(wrap);
}

function renderStatistichePlaceholder(container) {
  const gameTitle = currentGame === "briscola" ? "Briscola a 5" : "Cavalli";
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";
  wrap.appendChild(createMenuHeaderBar("Statistiche", gameTitle));

  const box = document.createElement("div");
  box.className = "w2k-box";
  box.innerHTML = `
    <p style="margin:6px 0;">
      Le schede statistiche complete e ordinabili per <strong>${gameTitle}</strong> verranno attivate nella <strong>Tappa 4</strong>
      (tutte le mani che giochi fin d'ora sono già registrate nel log con ruoli e punteggi).
    </p>
  `;
  wrap.appendChild(box);
  container.appendChild(wrap);
}

function renderCavalliPreview(container) {
  const wrap = document.createElement("div");
  wrap.className = "cavalli-layout";

  const suits = ["coppe", "denari", "spade", "bastoni"];
  wrap.innerHTML = `
    <div class="cavalli-players-area">
      <div style="color:#555;text-align:center;padding:14px 6px;font-size:13px;">
        Area quadrati giocatori in sessione (logica completa nella Tappa 3)
      </div>
    </div>
    <div class="cavalli-row">
      <div class="horses-4-grid">
        ${suits
          .map(
            (s) =>
              `<div class="card-slot card-disabled">${CardsSVG.renderCavalloCardSVG(s)}</div>`
          )
          .join("")}
      </div>
      <div class="cavalli-start-col">
        <span class="giocano-label game-free-text">Giocano 0</span>
        <button type="button" class="hand-start-btn" disabled>Inizia</button>
      </div>
    </div>
    <div class="cavalli-bet-bar">
      <span>Valore della giocata</span>
      <input type="text" class="bet-input" value="0,50" disabled>
    </div>
  `;
  container.appendChild(wrap);
}

function renderOpzioniPlaceholder(container) {
  const gameTitle = currentGame === "briscola" ? "Briscola a 5" : "Cavalli";
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";

  wrap.appendChild(createMenuHeaderBar("Opzioni", gameTitle));

  const infoBox = document.createElement("div");
  infoBox.className = "w2k-box";
  infoBox.innerHTML = `
    <p style="margin:4px 0 8px;font-size:13px;">
      Sfondi, font e bottone <strong>Sincronizza</strong> arriveranno nelle Tappe 4 e 6.
    </p>
    <div style="font-size:12.5px;color:#333;">
      <div><strong>Eventi nel log locale:</strong> ${eventLog.length}</div>
      <div><strong>ID dispositivo:</strong> <code>${deviceId}</code></div>
      <div><strong>Storage persistente:</strong> ${storagePersisted ? "Attivo" : "Standard browser"}</div>
    </div>
  `;
  wrap.appendChild(infoBox);

  const ver = document.createElement("div");
  ver.className = "version-note";
  ver.textContent = `Versione app: ${APP_VERSION}`;
  wrap.appendChild(ver);

  container.appendChild(wrap);
}

function render() {
  if (!appState) return;
  renderTopAndBottomBars();

  const main = document.getElementById("main-area");
  main.innerHTML = "";

  if (currentScreen === "giocatori") {
    renderGiocatoriScreen(main);
  } else if (currentScreen === "gestione") {
    renderGestioneScreen(main);
  } else if (currentScreen === "statistiche") {
    renderStatistichePlaceholder(main);
  } else if (currentScreen === "opzioni") {
    renderOpzioniPlaceholder(main);
  } else {
    if (currentGame === "briscola") {
      renderBriscolaGameScreen(main);
    } else {
      renderCavalliPreview(main);
    }
  }
}

/* ==========================================================================
 * EVENTI BARRE FISSE E AVVIO APPLICAZIONE
 * ========================================================================== */
function bindNavigationEvents() {
  document.getElementById("art-briscola").innerHTML = CardsSVG.renderBriscolaFanSVG();
  document.getElementById("art-cavalli").innerHTML = CardsSVG.renderGallopingHorseSVG();

  document.getElementById("nav-giocatori").onclick = () => navigateTo("giocatori", currentGame);
  document.getElementById("nav-gestione").onclick = () => navigateTo("gestione", currentGame);
  document.getElementById("nav-opzioni").onclick = () => navigateTo("opzioni", currentGame);

  document.getElementById("nav-action").onclick = () => {
    if (currentScreen !== "game") {
      navigateTo("game", currentGame);
      return;
    }
    if (currentGame === "briscola") {
      handleBriscolaStartOrStop();
    } else {
      showFlash("Sessione Cavalli disponibile nella Tappa 3");
    }
  };

  const onSelectGameTab = (targetGame) => {
    if (currentScreen === "splid") {
      navigateTo("game", targetGame);
    } else if (
      currentScreen === "gestione" ||
      currentScreen === "opzioni" ||
      currentScreen === "statistiche"
    ) {
      navigateTo(currentScreen, targetGame);
    } else {
      navigateTo("game", targetGame);
    }
  };

  document.getElementById("tab-briscola").onclick = () => onSelectGameTab("briscola");
  document.getElementById("tab-cavalli").onclick = () => onSelectGameTab("cavalli");

  document.addEventListener(
    "dblclick",
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("./sw.js", {
      updateViaCache: "none"
    });
    reg.update();

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  } catch (err) {
    console.warn("Registrazione Service Worker non riuscita:", err);
  }
}

async function initApp() {
  bindNavigationEvents();

  if (navigator.storage && navigator.storage.persist) {
    try {
      storagePersisted = await navigator.storage.persist();
    } catch (_) {}
  }

  dbInstance = await openDatabase();

  let savedDevId = await idbGet("meta", "deviceId");
  if (!savedDevId) {
    savedDevId = localStorage.getItem("segnapunti_device_id") || `dev_${randomToken(8)}`;
    localStorage.setItem("segnapunti_device_id", savedDevId);
    await idbPutMeta("deviceId", savedDevId);
  }
  deviceId = savedDevId;

  const savedSeq = await idbGet("meta", "localSeq");
  localSeq = Number(savedSeq) || 0;

  eventLog = await idbGetAll("events");
  eventLog.sort(compareEvents);
  if (eventLog.length > 0) {
    const maxOwnSeq = eventLog
      .filter((e) => e.dev === deviceId)
      .reduce((acc, e) => Math.max(acc, Number(e.seq) || 0), 0);
    if (maxOwnSeq > localSeq) localSeq = maxOwnSeq;
  }

  appState = rebuildState(eventLog);
  armBackGuard();
  render();
  registerServiceWorker();
}

initApp();