// blitz-session.js - saving, auto-pause and which window owns the match.
// Load after game.js and before sidepanel.js.
(() => {
  const SAVE_MS = 2000; // also keeps the service worker from idling out
  const game = window.BlitzGame;
  const raw = {
    pause: game.pauseGame.bind(game),
    resume: game.resumeGame.bind(game),
    reset: game.resetGame.bind(game),
  };

  const id = crypto.randomUUID();
  let port = null;
  let fresh = true;            // true until the background first replies
  let status = "connecting";   // connecting | owner | elsewhere | released
  let closing = false;         // set on a real close, so we never reconnect after it
  let resumeOnGrant = false;
  let retry = 0;
  const isOwner = () => status === "owner";

  function post(msg) {
    try { port?.postMessage(msg); } catch { /* onDisconnect handles it */ }
  }
  function save() {
    if (isOwner()) post({ type: "save", state: game.getState(), paused: game.isPaused() });
  }

  function onMessage(msg) {
    fresh = false;
    if (msg.type === "granted") {
      if (isOwner()) return; // worker restarted mid-match: keep playing
      raw.pause();
      if (msg.save) game.loadState(msg.save);
      else raw.reset(null);
      status = "owner";
      if (resumeOnGrant) game.resumeGame();
      resumeOnGrant = false;
    } else if (msg.type === "denied") {
      status = "elsewhere";
      raw.pause();
    } else if (msg.type === "released") {
      status = "released";
    }
  }

  function connect() {
    if (closing || !chrome.runtime?.id) return; // closed, or extension reloaded
    port = chrome.runtime.connect({ name: "blitz-panel" });
    port.onMessage.addListener(onMessage);
    port.onDisconnect.addListener(() => {
      port = null;
      if (!closing) retry = setTimeout(connect, 250); // worker stopped, not a close
    });
    post({ type: "hello", id, fresh });
  }

  // Wrapped so no button can run a match this window doesn't own.
  game.pauseGame = () => { raw.pause(); save(); };
  game.resumeGame = () => { if (isOwner()) { raw.resume(); save(); } };
  game.resetGame = (options) => { if (isOwner()) { raw.reset(options); save(); } };

  function playHere() {
    if (isOwner()) return game.resumeGame();
    resumeOnGrant = true;
    post({ type: "claim" });
  }

  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyP" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (isOwner() && !game.isPaused()) game.pauseGame();
    else playHere();
  });

  const timer = setInterval(() => (isOwner() ? save() : post({ type: "ping" })), SAVE_MS);

  window.addEventListener("pagehide", () => {
    closing = true;
    clearTimeout(retry);
    clearInterval(timer);
    raw.pause();
    save(); // best effort; the last 2s save is the fallback
  });

  window.BlitzSession = {
    status: () => status,
    playHere,
    popOut() {
      if (!isOwner()) return;
      game.pauseGame(); // saves first, so the pop-out opens with the latest state
      post({ type: "popout" });
    },
  };

  connect();
})();
