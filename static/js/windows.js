/*
  windows.js: reusable retro windows for any multi-item section (repos, playlists).
  Each <dialog class="window" data-window="..."> has a title bar and three working
  buttons: minimize shrinks the window down into its card's icon, maximize fills the
  screen on a phone, and close puts it away. Every window has its own URL hash
  (#repos, #playlists), so Escape and the phone's back gesture close it too.
*/
(() => {
  "use strict";

  const dialogs = [...document.querySelectorAll("dialog.window[data-window]")];
  if (!dialogs.length) return;

  const byName = new Map(dialogs.map((dialog) => [dialog.dataset.window, dialog]));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionOK = () => !document.body.classList.contains("still") && !reducedMotion.matches;

  // Tells CSS that JavaScript is handling the windows, so dialogs stay closed until opened.
  document.documentElement.classList.add("has-windows");

  let active = null;
  let closing = false;

  function triggerOf(dialog) {
    const selector = dialog?.dataset.windowTrigger;
    return selector ? document.querySelector(selector) : null;
  }

  function nameInAddress() {
    const hash = window.location.hash.slice(1);
    return byName.has(hash) ? hash : null;
  }

  function openWindow(dialog) {
    if (active === dialog && dialog.open) return;
    if (active && active !== dialog) closeNow(active);
    active = dialog;
    dialog.classList.remove("max", "min");
    const maxBtn = dialog.querySelector('[data-win="max"]');
    if (maxBtn) maxBtn.setAttribute("aria-pressed", "false");
    document.documentElement.classList.add("window-open", "window-deep");
    dialog.showModal();
    const closeBtn = dialog.querySelector('[data-win="close"]');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    window.hubField?.dim(0.35);
    document.dispatchEvent(new CustomEvent("window:open", { detail: { name: dialog.dataset.window } }));
  }

  function closeNow(dialog) {
    if (!dialog || !dialog.open) return;
    dialog.close();
    // Unload any embedded Spotify players so audio stops when the window closes.
    dialog.querySelectorAll(".spotify-frame").forEach((frame) => frame.remove());
    dialog.querySelectorAll(".play").forEach((button) => {
      button.hidden = false;
    });
    dialog.getAnimations().forEach((a) => a.cancel());
    dialog.classList.remove("max", "min");
    const maxBtn = dialog.querySelector('[data-win="max"]');
    if (maxBtn) maxBtn.setAttribute("aria-pressed", "false");
    if (active === dialog) active = null;
    document.documentElement.classList.remove("window-open", "window-deep");
    window.hubField?.dim(1);
    const trigger = triggerOf(dialog);
    if (trigger) trigger.focus({ preventScroll: true });
    document.dispatchEvent(new CustomEvent("window:close", { detail: { name: dialog.dataset.window } }));
  }

  // Shrinks the window toward its card's pixel icon, then closes it.
  async function minimize(dialog) {
    if (closing || !dialog.open) return;
    closing = true;
    const trigger = triggerOf(dialog);
    const icon = trigger?.querySelector(".card-art") || trigger;
    if (motionOK() && icon) {
      document.documentElement.classList.remove("window-deep");
      const from = dialog.getBoundingClientRect();
      const to = icon.getBoundingClientRect();
      if (from.width && to.width) {
        const dx = to.left + to.width / 2 - (from.left + from.width / 2);
        const dy = to.top + to.height / 2 - (from.top + from.height / 2);
        const sx = Math.max(0.06, to.width / from.width);
        const sy = Math.max(0.06, to.height / from.height);
        const anim = dialog.animate(
          [
            { transform: "none", opacity: 1 },
            { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0 },
          ],
          { duration: 260, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" }
        );
        await anim.finished.catch(() => {});
      }
    }
    closing = false;
    requestClose();
  }

  function requestOpen(name) {
    if (!byName.has(name)) return;
    window.history.pushState({ win: name }, "", "#" + name);
    follow();
  }

  function requestClose() {
    if (window.history.state?.win) {
      window.history.back();
    } else if (nameInAddress()) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      follow();
    } else if (active) {
      closeNow(active);
    }
  }

  function follow() {
    const name = nameInAddress();
    if (name) {
      openWindow(byName.get(name));
    } else if (active) {
      closeNow(active);
    }
  }

  // Wire up card triggers.
  document.querySelectorAll("[data-open-window]").forEach((trigger) => {
    trigger.addEventListener("click", (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const name = trigger.dataset.openWindow;
      if (!byName.has(name)) return;
      event.preventDefault();
      requestOpen(name);
    });
  });

  // Wire up every window's three title-bar buttons, Escape, and backdrop tap.
  dialogs.forEach((dialog) => {
    const buttons = dialog.querySelector(".window-buttons");
    if (buttons) {
      buttons.addEventListener("click", (event) => {
        const button = event.target.closest("[data-win]");
        if (!button) return;
        const action = button.dataset.win;
        if (action === "max") {
          const isMax = dialog.classList.toggle("max");
          button.setAttribute("aria-pressed", String(isMax));
        } else if (action === "min") {
          minimize(dialog);
        } else if (action === "close") {
          requestClose();
        }
      });
    }
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      requestClose();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) requestClose();
    });
  });

  window.addEventListener("popstate", follow);
  window.addEventListener("hashchange", follow);
  follow();
})();
