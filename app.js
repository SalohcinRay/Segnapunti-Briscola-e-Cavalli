/* ==========================================================================
 * CONFIGURAZIONE SINCRONIZZAZIONE GOOGLE DRIVE (usata nella Tappa 6)
 * ========================================================================== */
const LINK_DRIVE = "https://drive.google.com/file/d/1ZO2dbXD0XsHATb-fyNOu2vpH0QoVIBTy/view?usp=sharing";
const URL_APPS_SCRIPT = "";

/* ==========================================================================
 * VERSIONE APP E ATTIVAZIONE PROGRESSIVA TAPPE
 * ========================================================================== */
const APP_VERSION = "1.0.0 (Tappa 1)";
const SCHEMA_VERSION = 1;

const FEATURES = {
  // Il controllo del saldo storico Splid su "Elimina" verrà attivato nella Tappa 5
  splidBalanceCheckEnabled: false
};

/* ==========================================================================
 * UTILITÀ VALUTA (centesimi interi -> "€ 1,50") E ID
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

// Ordinamento canonico deterministico del log (data/ora ISO, ID dispositivo, progressivo, ID evento)
function compareEvents(a, b) {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  if (a.dev !== b.dev) return a.dev < b.dev ? -1 : 1;
  const sa = Number(a.seq) || 0;
  const sb = Number(b.seq) || 0;
  if (sa !== sb) return sa - sb;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

// Serializza un evento in una singola riga JSON compatta (pronta per il file su Drive)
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

async function appendEvents(items) {
  if (!items || items.length === 0) return;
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
  render();
}

async function appendEvent(type, data) {
  return appendEvents([{ type, data }]);
}

/* ==========================================================================
 * MOTORE DI RICOSTRUZIONE DELLO STATO DAL LOG (FONTE DI VERITÀ)
 * ========================================================================== */
function rebuildState(events) {
  const sorted = [...events].sort(compareEvents);

  // 1) Costruzione mappa transitiva per i giocatori fusi (PLAYER_MERGE)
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

  // Set degli eventi annullati tramite riga di storno (*_VOID)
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

  // Stato Briscola a 5 (completato nella Tappa 2)
  const briscola = {
    slots: [null, null, null, null, null],
    targetScore: 7,
    inProgress: false,
    currentMatchId: null,
    hands: [],
    scores: [0, 0, 0, 0, 0]
  };

  // Stato Cavalli (completato nella Tappa 3)
  const cavalli = {
    roster: [],
    betCents: 50,
    inProgress: false,
    currentSessionId: null,
    sessionPlayers: [],
    sessionBalances: {}
  };

  // Stato Splid (completato nella Tappa 5, già predisposto per il saldo storico)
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
        // Svuota eventuali slot Briscola o presenza nella lista Cavalli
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

        // Aggiorna slot Briscola evitando duplicati nello stesso tavolo
        const seenSlots = new Set();
        briscola.slots = briscola.slots.map((s) => {
          if (!s || s === "morto") return s;
          const mapped = sourceIds.includes(s) ? targetId : s;
          if (seenSlots.has(mapped)) return null;
          seenSlots.add(mapped);
          return mapped;
        });

        // Aggiorna lista giocatori Cavalli deduplicando
        const nextRoster = [];
        for (const id of cavalli.roster) {
          const mapped = sourceIds.includes(id) ? targetId : id;
          if (!nextRoster.includes(mapped)) nextRoster.push(mapped);
        }
        cavalli.roster = nextRoster;
        break;
      }

      // Predisposizione saldi Cavalli e Splid per le tappe successive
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
          // Chi paga riduce il proprio debito (+amount), chi riceve riduce il proprio credito (-amount)
          addHistoricalDelta(d.fromId, +amount);
          addHistoricalDelta(d.toId, -amount);
        }
        break;
      }

      case "BRISCOLA_START": {
        briscola.inProgress = true;
        briscola.currentMatchId = d.matchId;
        break;
      }

      case "BRISCOLA_END": {
        briscola.inProgress = false;
        break;
      }
    }
  }

  // Costruzione elenchi anagrafica (attivi vs tutti i non fusi compresi gli eliminati)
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

/* ==========================================================================
 * NAVIGAZIONE, MESSAGGIO FLASH E POPUP MODALE
 * ========================================================================== */
let currentGame = "briscola"; // 'briscola' | 'cavalli'
let currentScreen = "game";   // 'game' | 'giocatori' | 'gestione' | 'opzioni' | 'statistiche' | 'splid'
let navStack = [];

// Selezione multipla in Giocatori
const selectedPlayerIds = new Set();

// Gestione Messaggio Flash (2 secondi, senza sfondo, non bloccante)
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

// Gestione Popup Modale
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

  const actions = document.createElement("div");
  actions.className = "modal-actions";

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

// Navigazione con salvataggio nello stack per il tasto Indietro del telefono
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
  // 1. Se c'è un popup aperto, lo chiude/annulla
  if (activeModalCancel) {
    activeModalCancel();
    armBackGuard();
    return;
  }
  // 2. Se in Giocatori ci sono flag attivi, toglie la selezione
  if (currentScreen === "giocatori" && selectedPlayerIds.size > 0) {
    selectedPlayerIds.clear();
    render();
    armBackGuard();
    return;
  }
  // 3. Altrimenti torna alla schermata precedente senza chiudere l'app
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
        // Giocatore eliminato in passato -> riattiva mantenendo ID e storia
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

      // Nessuna modifica effettiva
      if (newName === player.name) {
        selectedPlayerIds.clear();
        render();
        return null;
      }

      // Controllo unicità rispetto a TUTTI i giocatori non fusi (anche eliminati),
      // consentendo però il cambio di sole maiuscole/minuscole del proprio nome.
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

  // Predisposizione controllo saldo storico in Splid (attivo dalla Tappa 5)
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

          // Unico rispetto a tutti i giocatori (anche eliminati) esterni alla fusione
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
 * RENDERING INTERFACCIA
 * ========================================================================== */
function renderTopAndBottomBars() {
  const btnGiocatori = document.getElementById("nav-giocatori");
  const btnGestione = document.getElementById("nav-gestione");
  const btnOpzioni = document.getElementById("nav-opzioni");
  const btnAction = document.getElementById("nav-action");
  const bottomBar = document.getElementById("bottom-bar");

  btnGiocatori.classList.toggle("active-screen", currentScreen === "giocatori");
  btnGestione.classList.toggle("active-screen", currentScreen === "gestione");
  btnOpzioni.classList.toggle("active-screen", currentScreen === "opzioni");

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

  // La Barra dei giochi scompare solo nella schermata "Giocatori"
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
  wrap.className = "players-screen";

  const topRow = document.createElement("div");
  topRow.className = "players-topbar";

  const title = document.createElement("h2");
  title.className = "section-title";
  title.textContent =
    selectedPlayerIds.size > 0
      ? `Anagrafica (${selectedPlayerIds.size} selezionat${selectedPlayerIds.size === 1 ? "o" : "i"})`
      : `Anagrafica (${appState.activePlayers.length})`;

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "w2k-btn players-add-btn";
  addBtn.title = "Aggiungi giocatore";
  addBtn.textContent = "+";
  addBtn.onclick = openAddPlayerDialog;

  topRow.append(title, addBtn);
  wrap.appendChild(topRow);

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

      // Gestione pressione prolungata (long-press) + tocco semplice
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

  // Bottoni contestuali in basso in base al numero di flaggati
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

function renderBriscolaPreview(container) {
  const wrap = document.createElement("div");
  wrap.className = "briscola-layout";

  const slotHeaders = appState.briscola.slots.map((id, idx) => {
    if (id === "morto") return { label: "-| Morto |-", isMorto: true };
    const p = id ? appState.playersById.get(id) : null;
    return { label: p ? p.name : `Slot ${idx + 1}`, isMorto: false };
  });

  // Metà alta: tabella punteggi 5 colonne
  const topHalf = document.createElement("div");
  topHalf.className = "briscola-top-half";
  topHalf.innerHTML = `
    <table class="score-table">
      <thead>
        <tr>
          ${slotHeaders
            .map(
              (h) =>
                `<th class="${h.isMorto ? "morto-text" : ""}">${h.label}</th>`
            )
            .join("")}
        </tr>
      </thead>
      <tbody>
        <tr>
          <td colspan="5" style="color:#666;padding:18px 6px;">
            Struttura Briscola a 5 pronta (logica completa nella Tappa 2)
          </td>
        </tr>
      </tbody>
    </table>
  `;

  // Metà bassa: scritta + spazio riservato Annulla + 5 carte di schiena + 4 bottoni
  const bottomHalf = document.createElement("div");
  bottomHalf.className = "briscola-bottom-half";
  bottomHalf.innerHTML = `
    <div class="briscola-prompt-row">
      <span class="briscola-prompt">Chi ha chiamato chi?</span>
      <div class="annulla-slot">
        <button type="button" class="w2k-btn invisible">Annulla</button>
      </div>
    </div>
    <div class="cards-5-row">
      ${slotHeaders
        .map(
          (h) =>
            `<div class="card-slot card-disabled">${CardsSVG.renderCardBackSVG({
              label: h.label,
              isMorto: h.isMorto
            })}</div>`
        )
        .join("")}
    </div>
    <div class="outcome-grid">
      <button type="button" class="outcome-btn v120" disabled>Vittoria 120-0</button>
      <button type="button" class="outcome-btn v" disabled>Vittoria</button>
      <button type="button" class="outcome-btn s" disabled>Sconfitta</button>
      <button type="button" class="outcome-btn s120" disabled>Sconfitta 120-0</button>
    </div>
  `;

  wrap.append(topHalf, bottomHalf);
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
        <span class="giocano-label">Giocano 0</span>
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

function renderGestionePlaceholder(container) {
  const gameTitle = currentGame === "briscola" ? "Briscola a 5" : "Cavalli";
  const tappaNum = currentGame === "briscola" ? "Tappa 2" : "Tappa 3";
  const wrap = document.createElement("div");
  wrap.className = "screen-wrap";
  wrap.innerHTML = `
    <div class="w2k-box">
      <div class="section-header">
        <h2 class="section-title">Gestione — ${gameTitle}</h2>
      </div>
      <p style="margin:10px 0 4px;">
        Questa schermata segue già il gioco selezionato nella Barra dei giochi in basso
        (prova a toccare <strong>Briscola a 5</strong> o <strong>Cavalli</strong> qui sotto).
      </p>
      <p style="margin:6px 0 0;color:#555;font-size:13px;">
        Verrà completata nella <strong>${tappaNum}</strong>.
      </p>
    </div>
  `;
  container.appendChild(wrap);
}

function renderOpzioniPlaceholder(container) {
  const gameTitle = currentGame === "briscola" ? "Briscola a 5" : "Cavalli";
  const wrap = document.createElement("div");
  wrap.className = "screen-wrap";
  wrap.innerHTML = `
    <div class="w2k-box">
      <div class="section-header">
        <h2 class="section-title">Opzioni — ${gameTitle}</h2>
      </div>
      <p style="margin:8px 0;font-size:13px;">
        Sfondi, font e bottone <strong>Sincronizza</strong> arriveranno nelle Tappe 4 e 6.
      </p>
      <div style="font-size:12.5px;color:#333;">
        <div><strong>Eventi nel log locale:</strong> ${eventLog.length}</div>
        <div><strong>ID dispositivo:</strong> <code>${deviceId}</code></div>
        <div><strong>Storage persistente:</strong> ${storagePersisted ? "Attivo" : "Standard browser"}</div>
      </div>
    </div>

    <div class="w2k-box">
      <div class="section-header">
        <h3 class="section-title" style="font-size:13.5px;">Anteprima a colori carte SVG (verifica Tappa 1)</h3>
      </div>
      <div class="svg-preview-grid">
        <div class="card-slot">${CardsSVG.renderCardBackSVG({ label: "Mario" })}</div>
        <div class="card-slot">${CardsSVG.renderCavalloCardSVG("coppe")}</div>
        <div class="card-slot">${CardsSVG.renderCavalloCardSVG("denari")}</div>
        <div class="card-slot">${CardsSVG.renderCavalloCardSVG("spade")}</div>
        <div class="card-slot">${CardsSVG.renderCavalloCardSVG("bastoni")}</div>
      </div>
    </div>

    <div class="version-note">Versione app: ${APP_VERSION}</div>
  `;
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
    renderGestionePlaceholder(main);
  } else if (currentScreen === "opzioni") {
    renderOpzioniPlaceholder(main);
  } else {
    if (currentGame === "briscola") {
      renderBriscolaPreview(main);
    } else {
      renderCavalliPreview(main);
    }
  }
}

/* ==========================================================================
 * EVENTI BARRE FISSE E AVVIO APPLICAZIONE
 * ========================================================================== */
function bindNavigationEvents() {
  // Icone SVG fisse della Barra dei giochi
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
      showFlash("Scegli i 5 giocatori in Gestione");
    } else {
      showFlash("Sessione Cavalli disponibile nella Tappa 3");
    }
  };

  // Tocco sui due bottoni quadrati della Barra dei giochi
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

  // Impedisce lo zoom con doppio tocco su iOS/Safari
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
    await navigator.serviceWorker.register("./sw.js");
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