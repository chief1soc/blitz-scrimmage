// blitz-owner.js - runs in the service worker.
// The only code that writes the save. Exactly one window owns the match at a time.
(() => {
  const clients = new Map(); // id -> { id, port, popout }
  let queue = Promise.resolve();
  const enqueue = (fn) => {
    queue = queue.then(fn).catch((e) => console.error("[blitz]", e));
  };

  // storage.session survives worker restarts but is cleared when Chrome restarts.
  const getOwner = async () =>
    (await chrome.storage.session.get("blitzOwner")).blitzOwner ?? null;
  const setOwner = (id) => chrome.storage.session.set({ blitzOwner: id });

  function send(client, msg) {
    try { client?.port.postMessage(msg); } catch { /* window already gone */ }
  }

  async function grant(client) {
    const previous = await getOwner();
    await setOwner(client.id);
    if (previous && previous !== client.id) {
      send(clients.get(previous), { type: "denied" });
    }
    const { blitzSave = null } = await chrome.storage.local.get("blitzSave");
    send(client, { type: "granted", save: blitzSave });
  }

  async function onHello(client, fresh) {
    const owner = await getOwner();
    const takeOver =
      owner === null ||                            // nobody is playing
      owner === client.id ||                       // same window, worker restarted
      (fresh && (client.popout || !clients.has(owner))); // new pop-out, or stale owner
    if (takeOver) await grant(client);
    else send(client, { type: "denied" });
  }

  async function onMessage(client, msg) {
    if (msg.type === "claim") return grant(client);
    if ((await getOwner()) !== client.id) return; // non-owners can't write
    if (msg.type === "save") {
      await chrome.storage.local.set({
        blitzSave: msg.state, blitzPaused: msg.paused, blitzSavedAt: Date.now(),
      });
    } else if (msg.type === "popout") {
      const existing = [...clients.values()].find((c) => c.popout && c !== client);
      if (existing) {
        await grant(existing);
        await chrome.windows.update(existing.port.sender.tab.windowId, { focused: true });
      } else {
        await chrome.windows.create({
          url: chrome.runtime.getURL("sidepanel.html"),
          type: "popup", width: 480, height: 820,
        });
      }
    }
  }

  async function onClose(client) {
    if (clients.get(client.id) !== client) return; // replaced by a reconnect
    clients.delete(client.id);
    if ((await getOwner()) !== client.id) return;  // ownership already moved
    await setOwner(null);
    await chrome.storage.local.set({ blitzPaused: true, blitzPausedAt: Date.now() });
    for (const other of clients.values()) send(other, { type: "released" });
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "blitz-panel") return;
    let client = null;
    port.onMessage.addListener((msg) => {
      if (msg.type === "hello") {
        // Side panels have no sender.tab; pop-out windows do.
        client = { id: msg.id, port, popout: Boolean(port.sender?.tab) };
        const c = client;
        enqueue(() => { clients.set(c.id, c); return onHello(c, msg.fresh); });
      } else if (client) {
        const c = client;
        enqueue(() => onMessage(c, msg));
      }
    });
    port.onDisconnect.addListener(() => {
      if (client) { const c = client; enqueue(() => onClose(c)); }
    });
  });
})();
