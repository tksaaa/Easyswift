// The order basket. It keeps service ids and quantities on this device and nothing about the person.
// Prices shown here come from the page. The server prices the basket again before a message is written.
document.addEventListener("DOMContentLoaded", function () {
  const source = document.getElementById("menu");
  if (!source || typeof HTMLDialogElement === "undefined") return; // the plain WhatsApp links keep working
  const M = JSON.parse(source.textContent), T = M.text, KEY = "es.basket", MAX = 20;

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (v === true) e.setAttribute(k, "");
      else if (v != null && v !== false) e.setAttribute(k, v);
    }
    e.append(...kids.flat().filter((x) => x != null && x !== false));
    return e;
  };
  const money = (minor) => T.money.replace("{n}", (minor / 100).toFixed(minor % 100 ? 2 : 0));
  const say = (text, values) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, v), text);
  const priceIn = (list, cat) => list[cat] || list[""];

  /* ── Basket state ── */
  const sane = (x) => {
    const item = x && M.items[x.i], max = item && item.plan ? 5 : MAX;
    if (!item || !M.cats.some((c) => c.id === x.c) || !priceIn(item.prices, x.c) || !(x.q >= 1)) return null;
    const q = Math.min(max, Math.floor(x.q)), a = {};
    for (const y of M.addons) { const n = Math.floor((x.a || {})[y.id] || 0); if (n > 0 && priceIn(y.prices, x.c)) a[y.id] = Math.min(q, n); }
    return { i: x.i, c: x.c, q, a };
  };
  const read = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(l) ? l.map(sane).filter(Boolean) : []; } catch { return []; } };
  let basket = read(), sent = null, busy = false, failed = "";
  const cars = (list) => list.reduce((n, x) => n + x.q, 0);
  const lineTotal = (x) => priceIn(M.items[x.i].prices, x.c).p * x.q + M.addons.reduce((n, y) => n + (x.a[y.id] ? priceIn(y.prices, x.c).p * x.a[y.id] : 0), 0);
  const total = () => basket.reduce((n, x) => n + lineTotal(x), 0);
  const catName = (id) => M.cats.find((c) => c.id === id).name;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(basket)); } catch { /* private window: kept until the page closes */ }
    sent = null; failed = ""; drawBar();
  }

  /* ── Sticky bar ── */
  const count = el("b"), sum = el("bdi"), bar = el("button", { type: "button", class: "basket-bar", hidden: true, onclick: () => openBasket() }, count, el("span", {}, T.view), sum);
  const live = el("p", { class: "sr", role: "status" });
  document.body.append(bar, live);
  function drawBar() {
    const n = cars(basket); bar.hidden = !n; document.body.classList.toggle("has-basket", !!n);
    count.textContent = String(n); sum.textContent = money(total()); bar.setAttribute("aria-label", `${T.view}: ${say(T.cars_n, { n })}, ${money(total())}`);
  }

  /* ── Sheets ── */
  function sheet(kind, label) {
    const body = el("div", { class: "sheet-body" }), foot = el("div", { class: "sheet-foot" });
    const box = el("dialog", { class: `sheet ${kind}`, "aria-label": label }, el("button", { type: "button", class: "sheet-x", "aria-label": T.shut, onclick: () => box.close() }, "×"), body, foot);
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    box.addEventListener("close", () => document.documentElement.classList.toggle("held", !!document.querySelector("dialog.sheet[open]")));
    document.body.append(box);
    return {
      box,
      /** Redraws without losing the pressed control or the scroll position. */
      draw(inside, below) {
        const at = document.activeElement && document.activeElement.dataset.k, y = body.scrollTop;
        body.replaceChildren(...inside.flat().filter(Boolean)); foot.replaceChildren(...below.filter(Boolean)); body.scrollTop = y;
        if (at) { const next = box.querySelector(`[data-k="${at}"]:not([disabled])`) || box.querySelector(`[data-k="${at.replace(/[+-]$/, "")}+"]:not([disabled])`) || box.querySelector(".sheet-x"); next.focus({ preventScroll: true }); }
      },
      show() { document.documentElement.classList.add("held"); if (!box.open) box.showModal(); body.scrollTop = 0; },
    };
  }
  const stepper = (k, label, value, min, max, change) => el("div", { class: "stepper", role: "group", "aria-label": label },
    el("button", { type: "button", "data-k": k + "-", "aria-label": T.less, disabled: value <= min, onclick: () => change(value - 1) }, "−"), el("output", {}, String(value)),
    el("button", { type: "button", "data-k": k + "+", "aria-label": T.more, disabled: value >= max, onclick: () => change(value + 1) }, "+"));

  /* ── Choosing a service ── */
  const picker = sheet("pick", T.choose), heading = el("div", { class: "sheet-title" });
  picker.box.querySelector(".sheet-body").before(heading);
  let now = null, at = -1;
  function openItem(id, index = -1, category = "") {
    const item = M.items[id]; at = index;
    now = index >= 0 ? JSON.parse(JSON.stringify(basket[index])) : { i: id, c: category || M.cats.find((c) => priceIn(item.prices, c.id)).id, q: 1, a: {} };
    heading.replaceChildren(
      el("img", { src: `/${item.img}.webp`, alt: "", width: 64, height: 64 }),
      el("div", {}, el("h2", {}, item.name), item.note && el("p", {}, item.note)));
    picker.box.setAttribute("aria-label", item.name); drawItem(); picker.show();
  }
  function drawItem() {
    const item = M.items[now.i], others = cars(basket) - (at >= 0 ? basket[at].q : 0);
    const room = Math.min(item.plan ? 5 : MAX, MAX - others);
    const set = (change) => {
      now = sane({ ...now, ...change });
      drawItem();
    };
    const cats = M.cats.filter((c) => priceIn(item.prices, c.id));
    const extras = M.addons.filter((y) => priceIn(y.prices, now.c));
    const expanded = !!picker.box.querySelector("details[open]") && picker.box.open;
    picker.draw([
      item.list.length > 0 && el("details", { class: "sheet-list", open: expanded },
        el("summary", {}, T.contents), el("ul", { class: "includes" }, item.list.map((x) => el("li", {}, x)))),
      item.terms && el("p", { class: "fine" }, item.terms),
      el("fieldset", { class: "types" }, el("legend", {}, T.type), cats.map((c) => {
        const radio = el("input", { type: "radio", name: "type", value: c.id, "data-k": "c-" + c.id, onchange: () => set({ c: c.id }) });
        radio.checked = c.id === now.c;
        return el("label", { class: radio.checked ? "selected" : "" }, radio, el("span", {}, c.name), el("bdi", {}, money(priceIn(item.prices, c.id).p)));
      })),
      el("div", { class: "row" }, el("b", {}, T.cars), stepper("q", T.cars, now.q, 1, Math.max(1, room), (q) => set({ q }))),
      extras.length > 0 && el("section", { class: "extras" }, el("h3", {}, T.extras), item.plan && el("p", { class: "fine" }, T.plan_extras), now.q > 1 && el("p", { class: "fine" }, T.extras_note), extras.map((y) => {
        const n = now.a[y.id] || 0, put = (v) => { const a = { ...now.a }; if (v > 0) a[y.id] = v; else delete a[y.id]; set({ a }); };
        return el("div", { class: "row extra-row" + (n ? " on" : "") }, el("span", {}, el("b", {}, y.name), el("bdi", {}, "+ " + money(priceIn(y.prices, now.c).p)), n > 0 && now.q > 1 && el("small", {}, say(T.of_cars, { n, m: now.q }))),
          n && now.q > 1 ? stepper("a-" + y.id, y.name, n, 0, now.q, put) : el("button", { type: "button", class: "toggle", "data-k": "a-" + y.id + "+", "aria-pressed": String(!!n), "aria-label": `${n ? T.remove : T.add}: ${y.name}`, onclick: () => put(n ? 0 : 1) }, n ? "✓" : "+"));
      })),
    ], [el("p", { class: "sum", role: "status" }, el("span", {}, T.total), el("bdi", {}, money(lineTotal(now)))), el("button", { type: "button", class: "btn gold", disabled: room < 1, onclick: keep }, room < 1 ? say(T.full, { n: MAX }) : at >= 0 ? T.update : T.to_basket)]);
  }
  function keep() {
    const plain = (x) => !Object.keys(x.a).length, twin = at < 0 && plain(now) ? basket.find((x) => x.i === now.i && x.c === now.c && plain(x)) : null, back = at >= 0;
    if (back) basket[at] = now; else if (twin && twin.q + now.q <= (M.items[now.i].plan ? 5 : MAX)) twin.q += now.q; else basket.push(now);
    save(); picker.box.close(); live.textContent = back ? T.updated : T.added; if (back) openBasket();
  }

  /* ── Basket ── */
  const drawer = sheet("drawer", T.basket);
  function openBasket() { drawBasket(); drawer.show(); }
  function drawBasket() {
    if (!basket.length) { drawer.draw([el("h2", {}, T.basket), el("p", {}, T.empty)], [el("button", { type: "button", class: "btn gold", onclick: more }, T.more_services)]); return; }
    if (sent) {
      drawer.draw([el("h2", {}, T.ready), el("p", {}, T.ref, " ", el("bdi", { class: "ref" }, sent.ref)), sent.changed && el("p", { class: "warn", role: "alert" }, say(T.changed, { n: money(sent.total) })), el("p", {}, T.send_it), el("p", { class: "fine" }, T.not_confirmed)],
        [el("a", { class: "btn gold", href: sent.url, rel: "noopener", "data-k": "open" }, T.open_wa), el("button", { type: "button", class: "link", onclick: () => { basket = []; save(); drawer.box.close(); } }, T.sent_clear), el("button", { type: "button", class: "link", onclick: () => { sent = null; drawBasket(); } }, T.back)]);
      return;
    }
    const n = cars(basket);
    drawer.draw([el("h2", {}, T.basket), el("ul", { class: "lines" }, basket.map((x, k) => {
      const item = M.items[x.i], edit = (q) => { x.q = q; basket[k] = sane(x); save(); drawBasket(); };
      return el("li", {}, el("div", { class: "row" }, el("b", {}, item.name), el("bdi", {}, money(lineTotal(x)))), el("p", {}, `${item.note ? item.note + " · " : ""}${catName(x.c)} · ${say(T.each, { n: money(priceIn(item.prices, x.c).p) })}`),
        M.addons.filter((y) => x.a[y.id]).map((y) => el("p", {}, `+ ${y.name}${x.q > 1 ? ` (${say(T.of_cars, { n: x.a[y.id], m: x.q })})` : ""} · ${money(priceIn(y.prices, x.c).p * x.a[y.id])}`)),
        el("div", { class: "row" }, stepper("l" + k, `${T.cars}: ${item.name}`, x.q, 1, Math.min(item.plan ? 5 : MAX, MAX - n + x.q), edit), el("span", { class: "acts" }, el("button", { type: "button", class: "link", "aria-label": `${T.edit}: ${item.name}`, onclick: () => { drawer.box.close(); openItem(x.i, k); } }, T.edit), el("button", { type: "button", class: "link", "aria-label": `${T.remove}: ${item.name}`, onclick: () => { basket.splice(k, 1); save(); drawBasket(); drawer.box.querySelector(".sheet-x").focus(); } }, T.remove))));
    })),
    el("div", { class: "acts" }, el("button", { type: "button", class: "link", onclick: more }, T.more_services), el("button", { type: "button", class: "link", onclick: () => { basket = []; save(); drawBasket(); } }, T.clear)),
    el("p", { class: "fine" }, [T.vat, T.travel].filter(Boolean).join(" ")), M.rules.map((r) => el("p", { class: "fine" }, r))],
    [el("p", { class: "sum" }, el("span", {}, T.total, el("small", {}, say(T.cars_n, { n }))), el("bdi", {}, money(total()))), el("p", { class: "fine" }, T.not_confirmed), failed && el("p", { class: "warn", role: "alert" }, failed, " ", el("a", { href: M.wa, rel: "noopener" }, T.plain)), el("button", { type: "button", class: "btn gold", "data-k": "send", disabled: busy, onclick: send }, busy ? T.preparing : T.send)]);
  }
  function more() { drawer.box.close(); document.getElementById("services").scrollIntoView(); }
  async function send() {
    if (busy) return; busy = true; failed = ""; drawBasket(); const shown = total();
    try {
      const addons = (x) => Object.entries(x.a).map(([service_id, qty]) => ({ service_id, qty }));
      const lines = basket.filter((x) => !M.items[x.i].plan).map((x) => ({ service_id: x.i, category_id: x.c, qty: x.q, addons: addons(x) }));
      const plans = basket.filter((x) => M.items[x.i].plan).map((x) => ({ plan_id: priceIn(M.items[x.i].prices, x.c).id, qty: x.q, addons: addons(x) }));
      const r = await fetch("/api/public/basket", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "easyswift" }, body: JSON.stringify({ language: document.documentElement.lang, lines, plans }) });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json(); sent = { ref: d.ref, url: d.url, total: d.total_minor, changed: d.total_minor !== shown };
    } catch { failed = T.failed; }
    busy = false; drawBasket();
    // Opening WhatsApp sends nothing by itself, so the sheet goes on saying that the message still has to be sent.
    if (sent && !sent.changed) location.assign(sent.url);
  }

  document.querySelectorAll("[data-item]").forEach((b) => {
    const item = M.items[b.dataset.item];
    if (!item) return;
    const card = b.closest(".service");
    // Keep static prices and the direct WhatsApp link when scripting is unavailable.
    for (const tile of card.querySelectorAll(".prices [data-cat]")) {
      const category = tile.dataset.cat;
      if (!category || !M.cats.some((c) => c.id === category) || !priceIn(item.prices, category)) continue;
      const label = `${item.name} · ${catName(category)} · ${money(priceIn(item.prices, category).p)}`;
      tile.querySelector("dd").append(el("button", { type: "button", "aria-label": label, "aria-haspopup": "dialog",
        onclick: () => openItem(b.dataset.item, -1, category) }));
      tile.classList.add("selectable");
    }
    b.addEventListener("click", (e) => { e.preventDefault(); openItem(b.dataset.item); });
    b.setAttribute("role", "button"); b.setAttribute("aria-haspopup", "dialog"); b.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); openItem(b.dataset.item); } });
  });
  addEventListener("storage", (e) => { if (e.key === KEY) { basket = read(); drawBar(); if (drawer.box.open) drawBasket(); } });
  drawBar();
});
