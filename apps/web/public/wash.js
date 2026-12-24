"use strict";
// Load the silent film when it comes into view. Native looping keeps the
// playback clock running across cuts without replacing the video element.
document.addEventListener("DOMContentLoaded", () => {
  const scene = document.querySelector(".scene");
  if (!scene) return;
  const video = scene.querySelector("video");
  const surface = scene.querySelector(".film-surface");
  const caption = scene.querySelector(".film-caption");
  const cues = Array.from(caption.children);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let active, requested = !reduced.matches, inView = false;

  function update() {
    const cue = cues.filter(item => Number(item.dataset.start) <= video.currentTime).pop();
    if (active !== cue) {
      if (active) active.hidden = true;
      active = cue;
      active.hidden = false;
      caption.classList.remove("changed");
      requestAnimationFrame(() => caption.classList.add("changed"));
    }
    surface.setAttribute("aria-label", video.paused ? surface.dataset.play : surface.dataset.pause);
  }
  function play() {
    // A tap on the film can also start playback on devices blocking autoplay.
    video.play().catch(update);
  }
  function resume() {
    if (requested && inView && !document.hidden && video.paused) play();
  }
  surface.addEventListener("click", () => {
    requested = video.paused;
    if (requested) play();
    else video.pause();
  });
  document.querySelector(".watch")?.addEventListener("click", () => {
    requested = true;
    play();
  });
  reduced.addEventListener("change", () => {
    requested = !reduced.matches;
    if (requested) resume();
    else video.pause();
  });
  video.muted = true;
  for (const type of ["timeupdate", "seeked", "play", "pause"]) video.addEventListener(type, update);
  surface.hidden = false;
  scene.classList.add("ready");
  update();
  document.addEventListener("visibilitychange", resume);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      resume();
    }).observe(video);
  } else {
    inView = true;
    resume();
  }
});
