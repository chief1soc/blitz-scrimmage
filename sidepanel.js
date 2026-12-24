// sidepanel.js - menus, buttons and readouts.
(() => {
  const game = window.BlitzGame, session = window.BlitzSession;
  const $ = (id) => document.getElementById(id);
  const choice = { commander: "vance", minutes: 10, level: "normal" };
  let tab = "build", cards = {}, cardSide = "", screen = "";

  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };
  const time = (s) => { s = Math.ceil(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const set = (n, v) => { if (n.textContent !== v) n.textContent = v; };

  // ---------- Screens over the battlefield ----------
  function picker(key, options) {
    const row = el("div", { className: "row" });
    for (const [value, label] of options) {
      const b = el("button", { className: "pick" }, label);
      b.setAttribute("aria-pressed", choice[key] === value);
      b.onclick = () => { choice[key] = value; for (const o of row.children) o.setAttribute("aria-pressed", o === b); };
      row.append(b);
    }
    return row;
  }
  const button = (label, onclick, className = "go") => el("button", { className, onclick }, label);
  const screens = {
    setup() {
      const who = picker("commander", Object.entries(game.COMMANDERS).map(([k, c]) => [k, el("span", {}, c.name, el("small", {}, c.side), el("small", {}, c.perk))]));
      Object.values(game.COMMANDERS).forEach((c, i) => { who.children[i].classList.add("who"); who.children[i].style.setProperty("--c", c.color); });
      return [
        el("h1", {}, "Blitz Scrimmage"), el("p", {}, "Destroy the enemy headquarters, or do the most damage before time runs out."),
        el("h2", {}, "Commander"), who,
        el("h2", {}, "Match length"), picker("minutes", [10, 25, 45, 60].map((m) => [m, `${m} min`])),
        el("h2", {}, "AI level"), picker("level", [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]]),
        button("Start match", () => { game.resetGame({ ...choice }); game.resumeGame(); render(); }),
        el("p", { className: "brand" }, "By Ethos Creative Works"),
      ];
    },
    paused() {
      const help = el("dl");
      for (const [k, v] of [["Click", "Select, move or attack"], ["Drag", "Select a group"], ["Right-click", "Move or attack"], ["Scroll, WASD", "Look around, or use the small map"], ["E", "Select whole army"], ["P", "Pause or resume"], ["Esc", "Cancel"]]) help.append(el("dt", {}, k), el("dd", {}, v));
      return [el("h1", {}, "Paused"), el("p", {}, "Your match is saved."), button("Resume (P)", () => { game.resumeGame(); render(); }), quit("End match"), help];
    },
    over(h) {
      const t = { win: "Victory", loss: "Defeat", draw: "Draw" }[h.over.r];
      return [el("h1", {}, t), el("p", {}, `${h.over.why}. You scored ${h.scores[0].toLocaleString()}, the AI scored ${h.scores[1].toLocaleString()}.`), button("New match", () => { game.resetGame(null); render(); })];
    },
    elsewhere: () => [el("h1", {}, "Playing in another window"), button("Play here instead (P)", session.playHere)],
    released: () => [el("h1", {}, "Paused"), el("p", {}, "The other window was closed."), button("Continue here (P)", session.playHere)],
    connecting: () => [el("p", {}, "Loading your match")],
  };
  function quit(label) {
    const b = button(label, () => {
      if (b.dataset.sure) { game.resetGame(null); render(); } else { b.dataset.sure = 1; b.textContent = "End it for good? Click again"; }
    }, "second");
    return b;
  }
  function showScreen(name, h) {
    $("overlay").hidden = !name;
    if (name === screen) return;
    screen = name;
    $("overlay").replaceChildren(...(name ? [el("div", {}, ...screens[name](h))] : []));
  }

  // ---------- Build and unit cards ----------
  function makeCards(side) {
    cardSide = side + tab; cards = {};
    const defs = tab === "build" ? game.BUILDINGS : game.UNITS, list = [];
    for (const [k, d] of Object.entries(defs)) {
      if (k === "hq" || (d.only && d.only !== side)) continue;
      const cv = el("canvas", { width: 104, height: 104 }), badge = el("em");
      const b = el("button", { className: "card", onclick: () => { game.pick(k); render(); } }, cv, d.name, el("i", {}, String(d.cost)), badge);
      b.oncontextmenu = (e) => { e.preventDefault(); game.cancel(k); render(); };
      game.icon(k, side, cv);
      cards[k] = { b, badge, tip: d.tip + (tab === "units" ? ". Right-click to cancel one" : "") };
      list.push(b);
    }
    $("cards").replaceChildren(...list);
    document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-pressed", t.dataset.tab === tab));
  }

  function render() {
    const status = session.status(), h = game.hud();
    showScreen(status !== "owner" ? status : !h ? "setup" : h.over ? "over" : game.isPaused() ? "paused" : "", h);
    const side = h?.commander ?? choice.commander;
    document.documentElement.style.setProperty("--side", game.COMMANDERS[side].color);
    if (cardSide !== side + tab) makeCards(side);
    $("pause").disabled = $("popout").disabled = status !== "owner";
    set($("pause"), h && game.isPaused() && !h.over ? "Resume" : "Pause");
    if (!h) { set($("clock"), time(choice.minutes * 60)); set($("credits"), "0"); set($("power"), "0"); set($("units"), "0"); set($("note"), ""); }
    else {
      set($("credits"), h.credits.toLocaleString());
      set($("power"), `${h.power.use}/${h.power.make}`); $("power").classList.toggle("low", h.power.low);
      set($("units"), `${h.units}/${h.cap}`);
      set($("clock"), time(h.remaining));
      set($("note"), h.placing ? `Click near your base to place the ${game.BUILDINGS[h.placing].name}` : h.aiming ? "Click a target for Skyfall" : h.note || (h.power.low ? "Low power: everything runs at half speed" : ""));
      for (const [k, c] of Object.entries(cards)) {
        const it = h.items[k];
        c.b.classList.toggle("off", !!it.why); c.b.classList.toggle("on", h.placing === k);
        c.b.title = it.why ? `${c.tip} (${it.why})` : c.tip; set(c.badge, it.n ? String(it.n) : "");
      }
      const s = h.strike;
      $("strike").classList.toggle("ready", s.lab && s.left <= 0);
      set($("strike"), s.lab && s.left > 0 ? `Skyfall ${time(s.left)}` : "Skyfall");
    }
    $("strike").title = `Air strike. Needs a Tech Lab and ${game.STRIKE.cost} credits`;
    const sel = h?.sel;
    set($("selname"), sel ? sel.name + (sel.max ? `, ${sel.hp}/${sel.max} health` : "") : "Click or drag to select units");
    $("repair").hidden = !sel?.b; $("sell").hidden = !sel?.b || sel.hq;
    if (sel?.b) set($("repair"), sel.fix ? "Stop repair" : "Repair");
  }

  $("pause").onclick = () => { game.isPaused() ? game.resumeGame() : game.pauseGame(); render(); };
  // Only the side panel can pop out; a separate window already is one.
  chrome.tabs?.getCurrent((t) => { $("popout").hidden = Boolean(t); });
  $("popout").onclick = () => session.popOut();
  $("army").onclick = () => { game.selectArmy(); render(); };
  $("strike").onclick = () => { game.aimStrike(); render(); };
  $("repair").onclick = () => { game.repair(); render(); };
  $("sell").onclick = () => { game.sell(); render(); };
  document.querySelectorAll(".tab").forEach((t) => (t.onclick = () => { tab = t.dataset.tab; render(); }));
  // Keep Space/Enter from re-pressing the last button clicked during play.
  document.addEventListener("click", (e) => { if (screen === "") e.target.closest?.("button")?.blur(); });

  new ResizeObserver(() => game.resize()).observe($("field"));
  setInterval(render, 150);
  game.resize();
  render();
})();
