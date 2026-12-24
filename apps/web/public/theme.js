// A new storefront visit always starts at the masthead. Keep in-page links
// working once the document has opened, including keyboard skip links.
(function () {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  function startAtTop() {
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  startAtTop();
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) startAtTop();
  });
})();

// Applies the visitor's colour theme before the page is drawn. Stores the choice on this device only.
(function () {
  var root = document.documentElement, names = ["light", "sand", "pearl", "dark"];
  function saved() { try { return localStorage.getItem("es.theme"); } catch { return null; } }
  function mark() { document.querySelectorAll("[data-set-theme]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.setTheme === root.dataset.theme)); }); }
  if (names.indexOf(saved()) >= 0) root.dataset.theme = saved();
  root.classList.add("js");
  document.addEventListener("DOMContentLoaded", mark);
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-set-theme]"), open = document.querySelector(".themes[open]");
    if (b) { root.dataset.theme = b.dataset.setTheme; try { localStorage.setItem("es.theme", b.dataset.setTheme); } catch { /* private window: this page only */ } mark(); }
    if (open && (b || !open.contains(e.target))) { open.open = false; if (b) open.querySelector("summary").focus(); }
  });
  document.addEventListener("keydown", function (e) { var open = document.querySelector(".themes[open]"); if (e.key === "Escape" && open) { open.open = false; open.querySelector("summary").focus(); } });
})();

// All offers and booking links are rendered by the Worker, including without JS.
document.addEventListener("DOMContentLoaded", function () {
  const cards = document.querySelectorAll(".service");
  const filters = document.querySelectorAll("[data-filter]");
  filters.forEach((button) => button.addEventListener("click", () => {
    filters.forEach((item) => item.setAttribute("aria-pressed", String(button === item)));
    cards.forEach((card) => { card.hidden = !!button.dataset.filter && card.dataset.group !== button.dataset.filter; card.classList.remove("entered"); });
    void document.body.offsetWidth; // lets the entrance play again for the cards that stay
    cards.forEach((card) => { if (!card.hidden) card.classList.add("entered"); });
  }));
  cards.forEach((card) => {
    const link = card.querySelector(".reserve"), choices = card.querySelectorAll("[data-choice]");
    if (!link || choices.length < 2) return;
    const buttons = Array.from(choices, (option) => {
      const control = document.createElement("button");
      control.type = "button";
      control.setAttribute("aria-label", [option.querySelector("dt").textContent, option.querySelector("dd").textContent].join(" ").trim());
      option.querySelector("dd").append(control);
      control.addEventListener("click", () => {
        buttons.forEach((other) => other.setAttribute("aria-pressed", String(other === control)));
        link.href = option.dataset.choice;
      });
      return control;
    });
    buttons[0].click();
  });
  const gallery = document.querySelector(".gallery");
  if (gallery) {
    const controls = document.querySelector(".slider"), images = gallery.querySelectorAll("img");
    let index = 0;
    function change(step) {
      index = (index + step + images.length) % images.length;
      gallery.dataset.slide = String(index);
      images.forEach((img, i) => img.classList.toggle("active", i === index));
      controls.querySelector("b").textContent = String(index + 1).padStart(2, "0");
      controls.style.setProperty("--progress", ((index + 1) / images.length * 100) + "%");
    }
    controls.querySelectorAll("button").forEach((b, i) => b.addEventListener("click", () => change(i ? 1 : -1)));
    let start;
    gallery.addEventListener("touchstart", (ev) => { start = ev.touches[0]; }, {passive:true});
    gallery.addEventListener("touchend", (ev) => {
      const dx = ev.changedTouches[0].clientX - start.clientX;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(ev.changedTouches[0].clientY - start.clientY)) change(Math.sign(dx) * (document.dir === "rtl" ? 1 : -1));
    });
    change(0);
  }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Soap bubbles: a short burst, then they remove themselves. Nothing keeps moving on its own.
  function bubbles(host, count, x, y, spread) {
    if (still || host.querySelectorAll(".bubble").length > 40) return;
    const rounded = (value) => value.toFixed(2);
    for (let k = 0; k < count; k++) {
      const b = document.createElement("i"), size = 6 + Math.random() * 24;
      b.className = "bubble"; b.setAttribute("aria-hidden", "true");
      b.style.cssText = `left:${rounded(x + (Math.random() - .5) * spread)}%;top:${rounded(y)}%;width:${rounded(size)}px;height:${rounded(size)}px;--dx:${rounded((Math.random() - .5) * 90)}px;--dy:${rounded(-90 - Math.random() * 230)}px;animation-duration:${rounded(1.6 + Math.random() * 2.2)}s;animation-delay:${rounded(Math.random() * .5)}s`;
      b.addEventListener("animationend", () => b.remove()); host.append(b);
    }
  }
  const hero = document.querySelector(".hero");
  if (hero) {
    bubbles(hero, 22, 50, 92, 96);
    hero.querySelectorAll(".btn.gold,.slider button").forEach((b) => b.addEventListener("click", () => bubbles(hero, 12, 50, 92, 90)));
  }
  if (!still && matchMedia("(hover: hover) and (min-width: 1081px)").matches) document.querySelectorAll(".service:not(.extra)").forEach((card) => {
    card.addEventListener("pointermove", (ev) => {
      const r = card.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      card.style.setProperty("--ry", (x - .5) * 7 + "deg"); card.style.setProperty("--rx", (.5 - y) * 5 + "deg"); card.style.setProperty("--gx", x * 100 + "%"); card.style.setProperty("--gy", y * 100 + "%");
    });
    card.addEventListener("pointerleave", () => { card.style.removeProperty("--rx"); card.style.removeProperty("--ry"); });
  });
  const float = document.querySelector(".float"), top = document.querySelector(".hero,.page"), ends = document.querySelectorAll(".strip,footer,.reveal");
  if (float && top && "IntersectionObserver" in window) {
    const inView = new Set(); const near = new IntersectionObserver((list) => { list.forEach((e) => inView[e.isIntersecting ? "add" : "delete"](e.target)); float.classList.toggle("show", !inView.size); });
    [top, ...ends].forEach((el) => near.observe(el));
  }
  const menu = document.querySelector(".mob");
  if (menu) {
    document.addEventListener("click", (ev) => { if (!menu.contains(ev.target)) menu.open = false; });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); } });
  }
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("entered"); observer.unobserve(e.target); } });
    });
    document.querySelectorAll(".service,.steps li,.two>div,.strip .wrap,.pitch").forEach((el) => observer.observe(el));
  }
});
