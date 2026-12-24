"use strict";
// The short, silent film is rendered offline so visiting phones never run the 3D scene.
document.addEventListener("DOMContentLoaded", () => {
  const scene = document.querySelector(".scene");
  if (!scene) return;
  const video = scene.querySelector("video"), toggle = scene.querySelector(".play");
  const caption = scene.querySelector(".film-caption"), steps = Array.from(scene.querySelectorAll("[data-at]"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let started = false, resume = false, visible = false;
  function update() {
    const stage = steps.filter((step) => video.currentTime >= Number(step.dataset.at)).pop() || steps[0];
    for (const step of steps) {
      if (step === stage) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
    }
    if (caption.textContent !== stage.dataset.caption) {
      caption.textContent = stage.dataset.caption;
      caption.classList.remove("changed");
      requestAnimationFrame(() => caption.classList.add("changed"));
    }
    const state = video.ended ? "replay" : video.paused ? "play" : "pause";
    toggle.dataset.state = state;
    toggle.setAttribute("aria-label", toggle.dataset[state]);
    scene.style.setProperty("--done", String(video.currentTime / video.duration || 0));
  }
  function play() {
    started = true;
    resume = false;
    video.play().catch(update);
  }
  toggle.addEventListener("click", () => {
    if (video.paused) play();
    else { resume = false; video.pause(); }
  });
  let pending = null;
  video.addEventListener("loadedmetadata", () => {
    if (pending !== null) { video.currentTime = pending; pending = null; }
  });
  steps.forEach((step) => step.addEventListener("click", () => {
    started = true;
    resume = false;
    if (reduced.matches) video.pause();
    const target = Number(reduced.matches ? step.dataset.still : step.dataset.at);
    if (video.readyState === 0) {
      pending = target;
      video.preload = "auto";
    } else video.currentTime = target;
    if (!reduced.matches) play();
    update();
  }));
  for (const type of ["timeupdate", "seeked", "play", "pause", "ended", "loadedmetadata"]) video.addEventListener(type, update);
  video.addEventListener("error", () => { video.controls = true; scene.classList.remove("ready"); });
  video.controls = false;
  video.muted = true;
  scene.classList.add("ready");
  update();
  function sync() {
    if (!visible || document.hidden) {
      if (!video.paused) { resume = true; video.pause(); }
    } else if (!reduced.matches && (!started || resume)) play();
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .45;
      sync();
    }, { threshold: [0, .45] }).observe(video);
    document.addEventListener("visibilitychange", sync);
  }
  reduced.addEventListener("change", () => { if (reduced.matches) { video.pause(); resume = false; } });
});
