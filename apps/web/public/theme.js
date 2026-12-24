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
