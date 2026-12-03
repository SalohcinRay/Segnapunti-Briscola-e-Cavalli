/* ==========================================================================
 * CONFIGURAZIONE SINCRONIZZAZIONE GOOGLE DRIVE (usata nella Tappa 6)
 * ========================================================================== */
const LINK_DRIVE = "https://drive.google.com/file/d/1ZO2dbXD0XsHATb-fyNOu2vpH0QoVIBTy/view?usp=sharing";
const URL_APPS_SCRIPT = "";

/* ==========================================================================
 * VERSIONE APP E ATTIVAZIONE PROGRESSIVA TAPPE
 * ========================================================================== */
const APP_VERSION = "1.3.0 (Tappa 3)";
const SCHEMA_VERSION = 1;

const FEATURES = {
  // Il controllo del saldo storico Splid su "Elimina" verrà attivato nella Tappa 5
  splidBalanceCheckEnabled: false
};

const ENT_AMP = "&" + "amp;";
const ENT_LT = "&" + "lt;";
const ENT_GT = "&" + "gt;";
const ENT_QUOT = "&" + "#34;";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, ENT_AMP)
    .replace(/</g, ENT_LT)
    .replace(/>/g, ENT_GT)
    .replace(/"/g, ENT_QUOT);
}

function getCardsRenderer() {
  if (window.CardsSVG) return window.CardsSVG;
  return {
    renderCardBackSVG: (opts = {}) =>
      `<div class="card-visual" style="background:#faf5e8;border:2px solid #333;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;text-align:center;padding:4px;">${escapeHtml(opts.label || "")}</div>`,
    renderCavalloCardSVG: (suit) =>
      `<div class="card-visual" style="background:#fbf6e8;border:2px solid #333;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;">${escapeHtml(String(suit || "").toUpperCase())}</div>`,
    renderBriscolaFanSVG: () => `<span style="font-size:28px;">🃏</span>`,
    renderGallopingHorseSVG: () => `<span style="font-size:28px;">🐎</span>`
  };
}

/* ==========================================================================
 * COSTANTI E UTILITÀ VALUTA (centesimi interi -> "€ 1,50"), TESTO E ID
 * ========================================================================== */
const CAVALLI_SUITS = ["coppe", "denari", "spade", "bastoni"];
const CAVALLI_SUIT_LABELS = {
  coppe: "Coppe",
  denari: "Denari",
  spade: "Spade",
  bastoni: "Bastoni"
};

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

function formatCentsPlainInput(cents) {
  const abs = Math.abs(Math.trunc(Number(cents) || 0));
  const euro = Math.floor(abs / 100);
  const cent = String(abs % 100).padStart(2, "0");
  return `${euro},${cent}`;
}

/**
 * Converte il testo digitato nel campo "Valore della giocata" in centesimi interi.
 * Accetta virgola (o punto convertito), massimo 2 decimali, rifiuta vuoto/zero/negativo.
 * Ritorna null se non valido.
 */
function parseBetInputToCents(rawStr) {
  const cleaned = String(rawStr || "").trim().replace(/\./g, ",");
  if (!cleaned) return null;
  const match = /^(\d+)(?:,(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const euros = parseInt(match[1], 10);
  const decPart = (match[2] || "").padEnd(2, "0");
  const centsPart = parseInt(decPart, 10);
  const total = euros * 100 + centsPart;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  return total;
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

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    let r = 0;
    if (window.crypto && window.crypto.getRandomValues) {
      const u = new Uint32Array(1);
      window.crypto.getRandomValues(u);
      r = u[0] % (i + 1);
    } else {
      r = Math.floor(Math.random() * (i + 1));
    }
    const tmp = arr[i];
    arr[i] = arr[r];
    arr[r] = tmp;
  }
  return arr;
}

function isReservedMortoName(name) {
  const norm = name.trim().toLowerCase();
  return norm === "morto" || norm === "-| morto |-";
}

/* ==========================================================================
 * REGOLE PUNTEGGIO BRISCOLA A 5 E CALCOLO MANO CAVALLI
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

/**
 * Calcolo in centesimi di una corsa di Cavalli:
 * V = betCents, L = perdenti, W = vincitori.
 * Se W === 0: nessun punteggio cambia (deltas tutti 0 per i partecipanti), la mano viene comunque registrata.
 * Altrimenti: ogni perdente -V; ogni vincitore +floor(V*L / W), più +1 centesimo a r = (V*L mod W) vincitori scelti a caso.
 * La somma algebrica di tutti i delta è sempre esattamente 0.
 */
function computeCavalliHandDeltas(betCents, choicesMap, winningSuit) {
  const V = Math.trunc(Number(betCents) || 0);
  const winners = [];
  const losers = [];
  const deltas = {};

  for (const [pid, suit] of Object.entries(choicesMap)) {
    if (!suit) continue;
    if (suit === winningSuit) winners.push(pid);
    else losers.push(pid);
  }

  const W = winners.length;
  const L = losers.length;

  if (W === 0) {
    for (const pid of losers) deltas[pid] = 0;
    return deltas;
  }

  for (const pid of losers) {
    deltas[pid] = -V;
  }

  const pot = V * L;
  const baseShare = Math.floor(pot / W);
  const remainder = pot % W;

  const luckyWinners = [...winners];
  shuffleInPlace(luckyWinners);
  const luckySet = new Set(luckyWinners.slice(0, remainder));

  for (const pid of winners) {
    deltas[pid] = baseShare + (luckySet.has(pid) ? 1 : 0);
  }

  return deltas;
}

/* ==========================================================================
 * COLORI PASTELLO CASUALI DEI QUADRATI CAVALLI (solo in memoria, mai nel log)
 * ========================================================================== */
let cavalliColorSessionKey = null;
let cavalliSquareColors = {};

function randomPastelPair() {
  const hue = Math.floor(Math.random() * 360);
  const sat = 52 + Math.floor(Math.random() * 20);
  return {
    bodyBg: `hsl(${hue}, ${sat}%, 85%)`,
    headerBg: `hsl(${hue}, ${sat}%, 93%)`
  };
}

function ensureCavalliSquareColors(sessionId, playerIds) {
  if (sessionId !== cavalliColorSessionKey) {
    cavalliColorSessionKey = sessionId;
    cavalliSquareColors = {};
  }
  for (const pid of playerIds) {
    if (!cavalliSquareColors[pid]) {
      cavalliSquareColors[pid] = randomPastelPair();
    }
  }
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

  if (dbInstance) {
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
  }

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

  // --- BRISCOLA A 5 ---
  const briscola = {
    slots: [null, null, null, null, null],
    targetScore: 7,
    inProgress: false,
    manuallyEnded: false,
    currentMatchId: null,
    hands: [],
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
    briscola.inProgress = !briscola.manuallyEnded && autoWinSlots.length === 0;
  }

  // --- CAVALLI ---
  const cavalli = {
    roster: [],             // Giocatori attualmente in Gestione Cavalli (attivi per le scelte)
    betCents: 50,           // Default € 0,50 (50 centesimi interi)
    inProgress: false,
    currentSessionId: null, // ID dell'ultima sessione avviata (resta valorizzato anche dopo Termina per mostrare i punteggi)
    sessionPlayers: [],     // Tutti i giocatori transitati nella sessione (inclusi quelli usciti in corso di sessione)
    sessionBalances: {},    // Punteggi in centesimi della sessione (solo mani, esclusi pagamenti Splid)
    hands: []               // Mani attive (non stornate) della sessione corrente/ultima
  };

  let rawCavalliSessionHands = [];

  function ensureInSessionPlayers(rawId) {
    const pid = resolvePlayerId(rawId);
    if (!pid || pid === "morto") return;
    if (!cavalli.sessionPlayers.includes(pid)) {
      cavalli.sessionPlayers.push(pid);
    }
    if (cavalli.sessionBalances[pid] === undefined) {
      cavalli.sessionBalances[pid] = 0;
    }
  }

  function recomputeCurrentCavalliSession() {
    const balances = {};
    for (const pid of cavalli.sessionPlayers) {
      balances[pid] = 0;
    }
    const activeHands = [];

    for (const h of rawCavalliSessionHands) {
      if (voidedEventIds.has(h.eventId)) continue;

      const resolvedChoices = {};
      if (h.choices && typeof h.choices === "object") {
        for (const [rawPid, suit] of Object.entries(h.choices)) {
          const pid = resolvePlayerId(rawPid);
          if (pid) {
            resolvedChoices[pid] = suit;
            if (!cavalli.sessionPlayers.includes(pid)) cavalli.sessionPlayers.push(pid);
            if (balances[pid] === undefined) balances[pid] = 0;
          }
        }
      }

      const resolvedDeltas = {};
      if (h.deltas && typeof h.deltas === "object") {
        for (const [rawPid, rawCents] of Object.entries(h.deltas)) {
          const pid = resolvePlayerId(rawPid);
          const c = Math.trunc(Number(rawCents) || 0);
          if (pid) {
            resolvedDeltas[pid] = (resolvedDeltas[pid] || 0) + c;
            if (!cavalli.sessionPlayers.includes(pid)) cavalli.sessionPlayers.push(pid);
            balances[pid] = (balances[pid] || 0) + c;
          }
        }
      }

      activeHands.push({
        eventId: h.eventId,
        betCents: h.betCents,
        choices: resolvedChoices,
        winningSuit: h.winningSuit,
        deltas: resolvedDeltas
      });
    }

    cavalli.hands = activeHands;
    cavalli.sessionBalances = balances;
  }

  // --- SPLID (predisposto per Tappa 5) ---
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

  function addSessionSplidDelta(sessionId, rawPlayerId, cents) {
    if (!sessionId || sessionId !== splid.lastSessionId) return;
    const pid = resolvePlayerId(rawPlayerId);
    if (!pid || pid === "morto") return;
    splid.lastSessionBalances[pid] = (splid.lastSessionBalances[pid] || 0) + cents;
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
          direct.name = String(d.name).trim();
        } else {
          const canonical = playersById.get(resolvePlayerId(d.playerId));
          if (canonical) canonical.name = String(d.name).trim();
        }
        break;
      }

      case "PLAYER_DELETE": {
        const p = playersById.get(d.playerId);
        if (p) p.deleted = true;
        const resolvedDel = resolvePlayerId(d.playerId);
        briscola.slots = briscola.slots.map((s) => (s === resolvedDel ? null : s));
        cavalli.roster = cavalli.roster.filter((id) => id !== resolvedDel);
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

        if (cavalli.currentSessionId) {
          const nextSessPlayers = [];
          for (const id of cavalli.sessionPlayers) {
            const mapped = sourceIds.includes(id) ? targetId : id;
            if (!nextSessPlayers.includes(mapped)) nextSessPlayers.push(mapped);
          }
          cavalli.sessionPlayers = nextSessPlayers;
          recomputeCurrentCavalliSession();
        }
        break;
      }

      /* --- EVENTI BRISCOLA --- */
      case "BRISCOLA_SLOT_SET": {
        const idx = Number(d.slotIndex);
        if (idx >= 0 && idx < 5) {
          const val = d.playerId ? resolvePlayerId(d.playerId) : null;
          if (val && val !== "morto") {
            for (let i = 0; i < 5; i++) {
              if (i !== idx && briscola.slots[i] === val) briscola.slots[i] = null;
            }
          }
          briscola.slots[idx] = val;
        }
        break;
      }

      case "BRISCOLA_TARGET_SET": {
        const t = Math.trunc(Number(d.targetScore));
        if (t >= 1) briscola.targetScore = t;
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

      /* --- EVENTI CAVALLI --- */
      case "CAVALLI_ROSTER_ADD": {
        const pid = resolvePlayerId(d.playerId);
        if (pid && !cavalli.roster.includes(pid)) {
          cavalli.roster.push(pid);
        }
        if (cavalli.inProgress && pid) {
          ensureInSessionPlayers(pid);
        }
        break;
      }

      case "CAVALLI_ROSTER_REMOVE": {
        const pid = resolvePlayerId(d.playerId);
        cavalli.roster = cavalli.roster.filter((id) => id !== pid);
        // Nota: chi esce durante una sessione conserva il proprio quadrato e il proprio punteggio!
        break;
      }

      case "CAVALLI_BET_SET": {
        const c = Math.trunc(Number(d.betCents));
        if (c > 0) cavalli.betCents = c;
        break;
      }

      case "CAVALLI_START": {
        cavalli.inProgress = true;
        cavalli.currentSessionId = d.sessionId;
        if (Array.isArray(d.roster)) {
          const syncedRoster = [];
          for (const rawId of d.roster) {
            const pid = resolvePlayerId(rawId);
            const pObj = playersById.get(pid);
            if (pid && (!pObj || !pObj.deleted) && !syncedRoster.includes(pid)) {
              syncedRoster.push(pid);
            }
          }
          cavalli.roster = syncedRoster;
        }
        cavalli.sessionPlayers = [...cavalli.roster];
        rawCavalliSessionHands = [];
        recomputeCurrentCavalliSession();

        splid.lastSessionId = d.sessionId;
        splid.lastSessionBalances = {};
        for (const pid of cavalli.sessionPlayers) {
          splid.lastSessionBalances[pid] = 0;
        }
        break;
      }

      case "CAVALLI_HAND": {
        // Aggiorna sempre il saldo storico e l'ultima sessione Splid se la mano non è stornata
        if (!voidedEventIds.has(ev.id) && d.deltas) {
          for (const [rawPid, rawCents] of Object.entries(d.deltas)) {
            const c = Math.trunc(Number(rawCents) || 0);
            addHistoricalDelta(rawPid, c);
            addSessionSplidDelta(d.sessionId, rawPid, c);
          }
        }
        if (cavalli.currentSessionId && d.sessionId === cavalli.currentSessionId) {
          rawCavalliSessionHands.push({
            eventId: ev.id,
            betCents: Math.trunc(Number(d.betCents) || cavalli.betCents),
            choices: d.choices || {},
            winningSuit: d.winningSuit,
            deltas: d.deltas || {}
          });
          recomputeCurrentCavalliSession();
        }
        break;
      }

      case "CAVALLI_HAND_VOID": {
        if (cavalli.currentSessionId && (!d.sessionId || d.sessionId === cavalli.currentSessionId)) {
          recomputeCurrentCavalliSession();
        }
        break;
      }

      case "CAVALLI_HAND_ABORT": {
        // Evento tracciato quando si annulla una mano in attesa del cavallo vincente
        break;
      }

      case "CAVALLI_END": {
        if (cavalli.currentSessionId && (!d.sessionId || d.sessionId === cavalli.currentSessionId)) {
          cavalli.inProgress = false;
        }
        break;
      }

      /* --- EVENTI SPLID --- */
      case "SPLID_PAYMENT": {
        if (!voidedEventIds.has(ev.id)) {
          const amount = Math.trunc(Number(d.cents) || 0);
          addHistoricalDelta(d.fromId, +amount);
          addHistoricalDelta(d.toId, -amount);
          if (d.sessionId) {
            addSessionSplidDelta(d.sessionId, d.fromId, +amount);
            addSessionSplidDelta(d.sessionId, d.toId, -amount);
          }
        }
        break;
      }
    }
  }

  // Pulizia sicurezza: rimuove dal roster eventuali giocatori eliminati
  cavalli.roster = cavalli.roster.filter((pid) => {
    const p = playersById.get(pid);
    return Boolean(p && !p.deleted && !p.mergedInto);
  });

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
 * STATO UI LOCALE DI GIOCO, NAVIGAZIONE, FLASH E POPUP
 * ========================================================================== */
let currentGame = "briscola";
let currentScreen = "game";
let navStack = [];

const selectedPlayerIds = new Set();

// Stato UI mano Briscola
let briscolaSelection = {
  callerSlot: null,
  calledSlot: null
};

function resetBriscolaSelection() {
  briscolaSelection.callerSlot = null;
  briscolaSelection.calledSlot = null;
}

// Stato UI mano Cavalli (scelte correnti e attesa del vincente)
let cavalliHandUI = {
  phase: "choosing", // 'choosing' | 'awaiting_winner'
  choices: {}        // { [playerId]: 'coppe' | 'denari' | 'spade' | 'bastoni' }
};

function resetCavalliHandUI() {
  cavalliHandUI.phase = "choosing";
  cavalliHandUI.choices = {};
}

// Allinea eventuali scelte aperte se due giocatori sono stati fusi o rimossi
function sanitizeCavalliHandChoices() {
  if (!appState) return;
  const activeSet = new Set(appState.cavalli.roster);
  const cleaned = {};
  for (const [rawPid, suit] of Object.entries(cavalliHandUI.choices)) {
    const pid = appState.resolvePlayerId(rawPid);
    if (activeSet.has(pid) && CAVALLI_SUITS.includes(suit)) {
      cleaned[pid] = suit;
    }
  }
  cavalliHandUI.choices = cleaned;
  if (!appState.cavalli.inProgress) {
    cavalliHandUI.phase = "choosing";
    cavalliHandUI.choices = {};
  }
}

let flashTimer = null;
function showFlash(text) {
  const el = document.getElementById("flash-msg");
  if (!el) return;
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
  if (!overlay) return;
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
 * LOGICA MENU "GIOCATORI"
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
 * LOGICA COMPLETA BRISCOLA A 5
 * ========================================================================== */
async function handleBriscolaStartOrStop() {
  const b = appState.briscola;

  if (!b.inProgress) {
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

  const mortoBtn = document.createElement("button");
  mortoBtn.type = "button";
  mortoBtn.className =
    "picker-item morto-option" + (currentVal === "morto" ? " current" : "");
  mortoBtn.innerHTML = `<span>-| Morto |-</span><span>${currentVal === "morto" ? "✓" : ""}</span>`;
  mortoBtn.onclick = () => selectValue("morto");
  list.appendChild(mortoBtn);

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
 * LOGICA COMPLETA CAVALLI (SESSIONE, SCELTE, CORSA, VALORE GIOCATA, GESTIONE)
 * ========================================================================== */
async function handleCavalliStartOrStop() {
  const c = appState.cavalli;

  if (!c.inProgress) {
    if (c.roster.length === 0) {
      showFlash("Aggiungi i giocatori in Gestione");
      return;
    }
    resetCavalliHandUI();
    const sessionId = `cs_${Date.now().toString(36)}_${randomToken(5)}`;
    // Forza rigenerazione di nuovi colori casuali per la nuova sessione
    cavalliColorSessionKey = null;
    await appendEvent("CAVALLI_START", {
      sessionId,
      roster: [...c.roster]
    });
    return;
  }

  const handRunning =
    cavalliHandUI.phase === "awaiting_winner" ||
    Object.keys(cavalliHandUI.choices).length > 0;
  const extraWarn =
    cavalliHandUI.phase === "awaiting_winner"
      ? " Attenzione: la mano attualmente in corso verrà scartata."
      : handRunning
      ? " Le scelte non ancora avviate verranno scartate."
      : "";

  showConfirmPopup(
    "Termina sessione",
    `Vuoi chiudere la sessione di Cavalli e aprire Splid?${extraWarn}`,
    async () => {
      resetCavalliHandUI();
      await appendEvent(
        "CAVALLI_END",
        { sessionId: c.currentSessionId },
        false
      );
      navigateTo("splid", "cavalli");
    }
  );
}

function openCavalliHorseChoicePopup(suit) {
  const c = appState.cavalli;
  if (!c.inProgress || cavalliHandUI.phase !== "choosing") return;

  // Elenco alfabetico dei giocatori attualmente attivi in sessione (roster)
  const sessionRosterPlayers = c.roster
    .map((pid) => appState.playersById.get(pid))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));

  if (sessionRosterPlayers.length === 0) {
    showFlash("Aggiungi i giocatori in Gestione");
    return;
  }

  closePopup();
  document.getElementById("modal-title").textContent = `Cavallo di ${CAVALLI_SUIT_LABELS[suit]}`;
  const body = document.getElementById("modal-body");

  const list = document.createElement("div");
  list.className = "picker-list";

  const renderRows = () => {
    list.innerHTML = "";
    for (const p of sessionRosterPlayers) {
      const chosenSuit = cavalliHandUI.choices[p.id] || null;
      const isCheckedHere = chosenSuit === suit;
      const chosenOtherSuit = chosenSuit && chosenSuit !== suit ? chosenSuit : null;

      const rowBtn = document.createElement("button");
      rowBtn.type = "button";
      rowBtn.className = "picker-item" + (isCheckedHere ? " current" : "");

      const leftSpan = document.createElement("span");
      leftSpan.textContent = p.name;
      rowBtn.appendChild(leftSpan);

      if (chosenOtherSuit) {
        const noteSpan = document.createElement("span");
        noteSpan.className = "other-suit-note";
        noteSpan.textContent = CAVALLI_SUIT_LABELS[chosenOtherSuit];
        rowBtn.appendChild(noteSpan);
      }

      const chk = document.createElement("span");
      chk.className = "player-check";
      chk.textContent = isCheckedHere ? "✓" : "";
      rowBtn.appendChild(chk);

      rowBtn.onclick = () => {
        if (cavalliHandUI.choices[p.id] === suit) {
          delete cavalliHandUI.choices[p.id];
        } else {
          // Toglie automaticamente dall'eventuale altro cavallo e assegna qui
          cavalliHandUI.choices[p.id] = suit;
        }
        renderRows();
      };

      list.appendChild(rowBtn);
    }
  };

  renderRows();
  body.appendChild(list);

  const actions = document.getElementById("modal-actions");
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "w2k-btn";
  okBtn.textContent = "OK";
  okBtn.onclick = () => {
    closePopup();
    render();
  };
  actions.appendChild(okBtn);

  activeModalCancel = () => {
    closePopup();
    render();
  };
  document.getElementById("modal-overlay").classList.remove("hidden");
}

function handleCavalliHandStartBtn() {
  const c = appState.cavalli;
  if (!c.inProgress || cavalliHandUI.phase !== "choosing") return;

  sanitizeCavalliHandChoices();
  const distinctSuits = new Set(Object.values(cavalliHandUI.choices));

  if (distinctSuits.size < 2) {
    showFlash("Selezionare almeno 2 cavalli");
    return;
  }

  cavalliHandUI.phase = "awaiting_winner";
  render();
}

async function handleCavalliWinningHorseTap(winningSuit) {
  const c = appState.cavalli;
  if (!c.inProgress || cavalliHandUI.phase !== "awaiting_winner") return;

  const snapshotChoices = { ...cavalliHandUI.choices };
  const betCents = c.betCents;
  const deltas = computeCavalliHandDeltas(betCents, snapshotChoices, winningSuit);

  resetCavalliHandUI();

  await appendEvent("CAVALLI_HAND", {
    sessionId: c.currentSessionId,
    betCents,
    choices: snapshotChoices,
    winningSuit,
    deltas
  });
}

function handleCavalliCardTap(suit) {
  const c = appState.cavalli;
  if (!c.inProgress) return;
  if (cavalliHandUI.phase === "choosing") {
    openCavalliHorseChoicePopup(suit);
  } else if (cavalliHandUI.phase === "awaiting_winner") {
    handleCavalliWinningHorseTap(suit);
  }
}

function handleCavalliBetInputCommit(inputEl) {
  const c = appState.cavalli;
  const prevCents = c.betCents;
  const prevFormatted = formatCentsPlainInput(prevCents);

  // Non modificabile mentre una mano è in corso
  if (cavalliHandUI.phase === "awaiting_winner") {
    inputEl.value = prevFormatted;
    return;
  }

  const parsedCents = parseBetInputToCents(inputEl.value);
  if (parsedCents === null) {
    inputEl.value = prevFormatted;
    return;
  }

  if (parsedCents === prevCents) {
    inputEl.value = prevFormatted;
    return;
  }

  const formattedDisplay = formatEuro(parsedCents, false);
  // Pre-formatta subito il campo col valore valido inserito in attesa della conferma
  inputEl.value = formatCentsPlainInput(parsedCents);

  showConfirmPopup(
    "Modifica valore giocata",
    `Il valore della giocata è stato modificato in ${formattedDisplay}. Confermare`,
    async () => {
      await appendEvent("CAVALLI_BET_SET", { betCents: parsedCents });
    },
    () => {
      render();
    }
  );
}

function openCavalliAddRosterPicker() {
  const c = appState.cavalli;
  const inRosterSet = new Set(c.roster);
  const available = appState.activePlayers.filter((p) => !inRosterSet.has(p.id));

  if (available.length === 0) {
    showInfoPopup(
      "Aggiungi giocatore",
      appState.activePlayers.length === 0
        ? "Nessun giocatore in Anagrafica. Vai prima nel menu «Giocatori» per crearli."
        : "Tutti i giocatori dell'Anagrafica sono già presenti nella lista di Cavalli."
    );
    return;
  }

  closePopup();
  document.getElementById("modal-title").textContent = "Aggiungi a Cavalli";
  const body = document.getElementById("modal-body");

  const list = document.createElement("div");
  list.className = "picker-list";

  for (const p of available) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "picker-item";
    item.innerHTML = `<span>${escapeHtml(p.name)}</span><span class="circle-symbol" style="color:#1f7a1f;">+</span>`;
    item.onclick = async () => {
      closePopup();
      await appendEvent("CAVALLI_ROSTER_ADD", { playerId: p.id });
    };
    list.appendChild(item);
  }

  body.appendChild(list);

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

async function handleCavalliRemoveFromRoster(playerId) {
  // Un giocatore che ha scelto un cavallo nella mano in corso (avviata) non si può togliere finché la mano non è conclusa
  if (
    cavalliHandUI.phase === "awaiting_winner" &&
    Boolean(cavalliHandUI.choices[playerId])
  ) {
    showFlash("Concludi prima la mano in corso");
    return;
  }

  // Prima dell'avvio della mano, toglierlo cancella anche la sua scelta
  if (cavalliHandUI.choices[playerId]) {
    delete cavalliHandUI.choices[playerId];
  }

  await appendEvent("CAVALLI_ROSTER_REMOVE", { playerId });
}

function handleCavalliUndoLastHand() {
  const c = appState.cavalli;
  if (!c.inProgress) return;

  // Caso 1: mano avviata e in attesa del cavallo vincente -> torna alla scelta mantenendo le scelte
  if (cavalliHandUI.phase === "awaiting_winner") {
    showConfirmPopup(
      "Annulla mano in corso",
      "Annullare l'attesa del cavallo vincente e tornare alla scelta dei cavalli mantenendo le scelte attuali?",
      async () => {
        cavalliHandUI.phase = "choosing";
        await appendEvent("CAVALLI_HAND_ABORT", {
          sessionId: c.currentSessionId
        });
        showFlash("Tornato alla scelta cavalli");
        if (currentScreen !== "game") navigateTo("game", "cavalli");
      }
    );
    return;
  }

  // Caso 2: storna l'ultima mano conclusa della sessione corrente e ripristina le sue scelte nella schermata di scelta
  if (c.hands.length === 0) return;
  const lastHand = c.hands[c.hands.length - 1];

  showConfirmPopup(
    "Annulla ultima mano",
    `Vuoi stornare la corsa #${c.hands.length}, ripristinare i saldi precedenti e ricaricare le scelte di quella mano?`,
    async () => {
      await appendEvent(
        "CAVALLI_HAND_VOID",
        {
          sessionId: c.currentSessionId,
          targetEventId: lastHand.eventId
        },
        false
      );

      // Ripristina le scelte di quella mano per i giocatori attualmente presenti in lista
      const activeSet = new Set(appState.cavalli.roster);
      const restored = {};
      for (const [pid, suit] of Object.entries(lastHand.choices || {})) {
        if (activeSet.has(pid) && CAVALLI_SUITS.includes(suit)) {
          restored[pid] = suit;
        }
      }
      cavalliHandUI.phase = "choosing";
      cavalliHandUI.choices = restored;

      showFlash("Ultima mano stornata");
      if (currentScreen !== "game") {
        navigateTo("game", "cavalli");
      } else {
        render();
      }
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
 * SCHERMATA DI GIOCO "BRISCOLA A 5"
 * ========================================================================== */
function renderBriscolaGameScreen(container) {
  const cards = getCardsRenderer();
  const b = appState.briscola;
  const wrap = document.createElement("div");
  wrap.className = "briscola-layout";

  const slotHeaders = b.slots.map((id, idx) =>
    getBriscolaSlotDisplay(id, `Slot ${idx + 1}`)
  );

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
    slotDiv.innerHTML = cards.renderCardBackSVG({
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

  requestAnimationFrame(() => {
    topHalf.scrollTop = topHalf.scrollHeight;
  });
}

/* ==========================================================================
 * SCHERMATA DI GIOCO "CAVALLI" COMPLETA
 * ========================================================================== */
function renderCavalliGameScreen(container) {
  const cards = getCardsRenderer();
  const c = appState.cavalli;
  sanitizeCavalliHandChoices();

  const wrap = document.createElement("div");
  wrap.className = "cavalli-layout";

  // 1) AREA ALTA SCORREVOLE: quadrati dagli angoli smussati dei giocatori
  const playersArea = document.createElement("div");
  playersArea.className = "cavalli-players-area";

  // Se c'è una sessione corrente o appena conclusa mostra tutti i giocatori della sessione (compresi gli usciti);
  // prima del primo avvio mostra l'anteprima dei giocatori scelti in Gestione a € 0,00.
  const displayPlayerIds = c.currentSessionId ? c.sessionPlayers : c.roster;
  const colorSessionKey = c.currentSessionId || "preview_roster";
  ensureCavalliSquareColors(colorSessionKey, displayPlayerIds);

  const rosterSet = new Set(c.roster);

  if (displayPlayerIds.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "cavalli-empty-hint game-free-text";
    emptyMsg.textContent = "Aggiungi i giocatori in «Gestione» per iniziare.";
    playersArea.appendChild(emptyMsg);
  } else {
    const grid = document.createElement("div");
    grid.className = "cavalli-squares-grid";

    for (const pid of displayPlayerIds) {
      const pObj = appState.playersById.get(pid);
      if (!pObj) continue;

      const cents = c.currentSessionId ? c.sessionBalances[pid] || 0 : 0;
      const col = cavalliSquareColors[pid] || {
        bodyBg: "#e3ecf8",
        headerBg: "#f2f6fc"
      };
      const exitedMidSession = c.inProgress && !rosterSet.has(pid);

      const tile = document.createElement("div");
      tile.className =
        "cavalli-player-tile" + (exitedMidSession ? " inactive-in-session" : "");
      tile.style.backgroundColor = col.bodyBg;

      const header = document.createElement("div");
      header.className = "cavalli-tile-header";
      header.style.backgroundColor = col.headerBg;
      header.textContent = pObj.name;

      const scoreDiv = document.createElement("div");
      scoreDiv.className =
        "cavalli-tile-score" + (cents > 0 ? " pos" : cents < 0 ? " neg" : "");
      scoreDiv.textContent = formatEuro(cents, cents > 0);

      tile.append(header, scoreDiv);
      grid.appendChild(tile);
    }

    playersArea.appendChild(grid);
  }

  // 2) BLOCCO CENTRALE: 4 carte Cavallo + colonna [Inizia] della mano + scritta sotto i cavalli
  const middleBlock = document.createElement("div");
  middleBlock.className = "cavalli-middle-block";

  const countsBySuit = { coppe: 0, denari: 0, spade: 0, bastoni: 0 };
  let totalPlaying = 0;
  for (const suit of Object.values(cavalliHandUI.choices)) {
    if (countsBySuit[suit] !== undefined) {
      countsBySuit[suit] += 1;
      totalPlaying += 1;
    }
  }

  const row = document.createElement("div");
  row.className = "cavalli-row";

  const horsesGrid = document.createElement("div");
  horsesGrid.className = "horses-4-grid";

  for (const suit of CAVALLI_SUITS) {
    const slot = document.createElement("div");
    const extraCls = !c.inProgress
      ? " card-disabled"
      : cavalliHandUI.phase === "awaiting_winner"
      ? " interactive awaiting-winner"
      : " interactive";
    slot.className = "card-slot" + extraCls;
    slot.innerHTML = cards.renderCavalloCardSVG(suit, {
      countBadge: c.inProgress ? countsBySuit[suit] : 0
    });
    if (c.inProgress) {
      slot.onclick = () => handleCavalliCardTap(suit);
    }
    horsesGrid.appendChild(slot);
  }

  const startCol = document.createElement("div");
  startCol.className = "cavalli-start-col";

  const giocanoLbl = document.createElement("span");
  giocanoLbl.className = "giocano-label game-free-text";
  giocanoLbl.textContent = `Giocano ${c.inProgress ? totalPlaying : 0}`;

  const handStartBtn = document.createElement("button");
  handStartBtn.type = "button";
  handStartBtn.className = "hand-start-btn";
  handStartBtn.textContent = "Inizia";
  handStartBtn.disabled = !c.inProgress || cavalliHandUI.phase === "awaiting_winner";
  handStartBtn.onclick = handleCavalliHandStartBtn;

  startCol.append(giocanoLbl, handStartBtn);
  row.append(horsesGrid, startCol);
  middleBlock.appendChild(row);

  // Sotto i cavalli, quando serve, il testo "Selezionare il cavallo vincente" (senza sfondo bianco)
  const winnerPrompt = document.createElement("div");
  const showWinnerPrompt = c.inProgress && cavalliHandUI.phase === "awaiting_winner";
  winnerPrompt.className =
    "cavalli-winner-prompt game-free-text" + (showWinnerPrompt ? "" : " hidden-prompt");
  winnerPrompt.textContent = "Selezionare il cavallo vincente";
  middleBlock.appendChild(winnerPrompt);

  // 3) BARRA IN FONDO SOPRA LA BARRA DEI GIOCHI: "Valore della giocata" + campo editabile bianco
  const betBar = document.createElement("div");
  betBar.className = "cavalli-bet-bar";

  const betLabel = document.createElement("span");
  betLabel.textContent = "Valore della giocata";

  const betInput = document.createElement("input");
  betInput.type = "text";
  betInput.inputMode = "decimal";
  betInput.className = "bet-input";
  betInput.value = formatCentsPlainInput(c.betCents);
  // Non modificabile mentre una mano è in corso (avviata)
  betInput.disabled = cavalliHandUI.phase === "awaiting_winner";

  let enterHandled = false;
  betInput.addEventListener("focus", () => {
    enterHandled = false;
    setTimeout(() => betInput.select(), 20);
  });
  betInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      enterHandled = true;
      betInput.blur();
      handleCavalliBetInputCommit(betInput);
    }
  });
  betInput.addEventListener("blur", () => {
    if (enterHandled) {
      enterHandled = false;
      return;
    }
    handleCavalliBetInputCommit(betInput);
  });

  betBar.append(betLabel, betInput);

  wrap.append(playersArea, middleBlock, betBar);
  container.appendChild(wrap);
}

/* ==========================================================================
 * MENU "GESTIONE" (COMPLETO SIA PER BRISCOLA A 5 SIA PER CAVALLI)
 * ========================================================================== */
function renderGestioneScreen(container) {
  const cards = getCardsRenderer();

  if (currentGame === "cavalli") {
    const c = appState.cavalli;
    const wrap = document.createElement("div");
    wrap.className = "menu-screen";
    wrap.appendChild(createMenuHeaderBar("Gestione", "Cavalli"));

    const listBox = document.createElement("div");
    listBox.className = "cavalli-roster-box";

    if (c.roster.length === 0) {
      const empty = document.createElement("div");
      empty.className = "players-empty";
      empty.textContent = "Nessun giocatore in lista. Tocca «+» qui sotto per aggiungerli dall'Anagrafica.";
      listBox.appendChild(empty);
    } else {
      for (const pid of c.roster) {
        const pObj = appState.playersById.get(pid);
        if (!pObj) continue;

        const row = document.createElement("div");
        row.className = "roster-row";

        const nameSpan = document.createElement("span");
        nameSpan.textContent = pObj.name;

        const lockedInRunningHand =
          c.inProgress &&
          cavalliHandUI.phase === "awaiting_winner" &&
          Boolean(cavalliHandUI.choices[pid]);

        const remBtn = document.createElement("button");
        remBtn.type = "button";
        remBtn.className = "w2k-btn roster-remove-btn";
        remBtn.disabled = lockedInRunningHand;
        remBtn.title = lockedInRunningHand
          ? "Ha scelto un cavallo nella mano in corso"
          : "Togli dalla sessione";
        remBtn.innerHTML = `<span class="circle-symbol">−</span>`;
        remBtn.onclick = () => handleCavalliRemoveFromRoster(pid);

        row.append(nameSpan, remBtn);
        listBox.appendChild(row);
      }
    }

    const addRow = document.createElement("div");
    addRow.className = "roster-add-row";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "w2k-btn roster-add-btn";
    addBtn.innerHTML = `<span class="circle-symbol">+</span><span>Aggiungi giocatore</span>`;
    addBtn.onclick = openCavalliAddRosterPicker;
    addRow.appendChild(addBtn);
    listBox.appendChild(addRow);

    wrap.appendChild(listBox);

    // Sotto l'elenco i bottoni "Annulla ultima mano", "Splid" e "Statistiche"
    const btnsCol = document.createElement("div");
    btnsCol.className = "gestione-buttons-col";

    const canUndoCavalli =
      c.inProgress &&
      (cavalliHandUI.phase === "awaiting_winner" || c.hands.length > 0);

    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "w2k-btn";
    undoBtn.textContent = "Annulla ultima mano";
    undoBtn.disabled = !canUndoCavalli;
    undoBtn.onclick = handleCavalliUndoLastHand;

    const splidBtn = document.createElement("button");
    splidBtn.type = "button";
    splidBtn.className = "w2k-btn";
    splidBtn.textContent = "Splid";
    splidBtn.onclick = () => navigateTo("splid", "cavalli");

    const statsBtn = document.createElement("button");
    statsBtn.type = "button";
    statsBtn.className = "w2k-btn";
    statsBtn.textContent = "Statistiche";
    statsBtn.onclick = () => navigateTo("statistiche", "cavalli");

    btnsCol.append(undoBtn, splidBtn, statsBtn);
    wrap.appendChild(btnsCol);

    container.appendChild(wrap);
    return;
  }

  // GESTIONE BRISCOLA A 5
  const b = appState.briscola;
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";

  wrap.appendChild(createMenuHeaderBar("Gestione", "Briscola a 5"));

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
    slotDiv.innerHTML = cards.renderCardBackSVG({
      label: info.label,
      isMorto: info.isMorto,
      highlight: "none"
    });
    slotDiv.onclick = () => openBriscolaSlotPicker(idx);
    cardsRow.appendChild(slotDiv);
  }
  slotsBox.appendChild(cardsRow);
  wrap.appendChild(slotsBox);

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

/* ==========================================================================
 * ANTEPRIME PREDISPOSTE PER STATISTICHE (TAPPA 4) E SPLID (TAPPA 5)
 * ========================================================================== */
function renderStatistichePlaceholder(container) {
  const gameTitle = currentGame === "briscola" ? "Briscola a 5" : "Cavalli";
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";
  wrap.appendChild(createMenuHeaderBar("Statistiche", gameTitle));

  const box = document.createElement("div");
  box.className = "w2k-box";
  box.innerHTML = `
    <p style="margin:6px 0;">
      Le schede statistiche complete per <strong>${gameTitle}</strong> verranno attivate nella <strong>Tappa 4</strong>
      (tutte le mani e corse giocate fin d'ora sono già registrate nel log).
    </p>
  `;
  wrap.appendChild(box);
  container.appendChild(wrap);
}

function renderSplidPlaceholder(container) {
  const wrap = document.createElement("div");
  wrap.className = "menu-screen";
  wrap.appendChild(createMenuHeaderBar("Splid", "Registro Conti — Cavalli"));

  const listBox = document.createElement("div");
  listBox.className = "players-list-box";

  const entries = Object.entries(appState.splid.lastSessionBalances || {})
    .map(([pid, cents]) => ({
      player: appState.playersById.get(pid),
      cents
    }))
    .filter((x) => x.player)
    .sort((a, b) => a.player.name.localeCompare(b.player.name, "it", { sensitivity: "base" }));

  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "players-empty";
    empty.textContent = "Nessuna sessione di Cavalli registrata finora.";
    listBox.appendChild(empty);
  } else {
    for (const item of entries) {
      const row = document.createElement("div");
      row.className = "roster-row";
      const cls =
        item.cents > 0 ? "splid-balance-pos" : item.cents < 0 ? "splid-balance-neg" : "";
      row.innerHTML = `
        <span>${escapeHtml(item.player.name)}</span>
        <span class="${cls}">${formatEuro(item.cents, item.cents > 0)}</span>
      `;
      listBox.appendChild(row);
    }
  }
  wrap.appendChild(listBox);

  const noteBox = document.createElement("div");
  noteBox.className = "w2k-box";
  noteBox.style.fontSize = "12.5px";
  noteBox.textContent =
    "Vista saldi ultima sessione predisposta. Nella Tappa 5 verranno attivati Storico/Ultima, Spartisci bottino e Registra pagamento.";
  wrap.appendChild(noteBox);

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
  } else if (currentScreen === "splid") {
    renderSplidPlaceholder(main);
  } else if (currentScreen === "opzioni") {
    renderOpzioniPlaceholder(main);
  } else {
    if (currentGame === "briscola") {
      renderBriscolaGameScreen(main);
    } else {
      renderCavalliGameScreen(main);
    }
  }
}

/* ==========================================================================
 * EVENTI BARRE FISSE E AVVIO APPLICAZIONE
 * ========================================================================== */
function bindNavigationEvents() {
  const cards = getCardsRenderer();
  document.getElementById("art-briscola").innerHTML = cards.renderBriscolaFanSVG();
  document.getElementById("art-cavalli").innerHTML = cards.renderGallopingHorseSVG();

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
      handleCavalliStartOrStop();
    }
  };

  const onSelectGameTab = (targetGame) => {
    // Toccando un gioco nella barra: da Splid si va alla schermata del gioco toccato;
    // da Gestione, Opzioni o Statistiche si resta nella stessa schermata ma riferita a quel gioco.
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
  try {
    bindNavigationEvents();

    if (navigator.storage && navigator.storage.persist) {
      try {
        storagePersisted = await navigator.storage.persist();
      } catch (_) {}
    }

    try {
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
    } catch (dbErr) {
      console.warn("IndexedDB non disponibile, avvio in memoria:", dbErr);
      deviceId = `dev_${randomToken(8)}`;
      eventLog = [];
    }

    appState = rebuildState(eventLog);
    armBackGuard();
    render();
    registerServiceWorker();
  } catch (fatalErr) {
    const main = document.getElementById("main-area");
    if (main) {
      main.innerHTML = `<div style="padding:14px;color:#b00000;font-size:13px;">
        <strong>Errore di avvio:</strong><br>${escapeHtml(fatalErr && fatalErr.message ? fatalErr.message : String(fatalErr))}
      </div>`;
    }
  }
}

initApp();