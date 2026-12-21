/*
  spotify.js: swaps each Spotify card for the real player, but only after a click.
  Until someone clicks "play here", the page makes no requests to Spotify at all.
*/
(() => {
  "use strict";

  const KINDS = new Set(["playlist", "album", "track", "artist", "episode", "show"]);

  document.querySelectorAll("[data-spotify-id]").forEach((card) => {
    const kind = card.dataset.spotifyKind;
    const id = card.dataset.spotifyId;
    const button = card.querySelector(".play");
    if (!button || !KINDS.has(kind) || !/^[A-Za-z0-9]+$/.test(id)) return;

    button.hidden = false;
    button.addEventListener("click", () => {
      if (card.querySelector(".spotify-frame")) return;
      const frame = document.createElement("iframe");
      frame.src = `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`;
      frame.title = `Spotify player: ${card.dataset.spotifyTitle || kind}`;
      frame.className = "spotify-frame";
      frame.loading = "lazy";
      frame.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      button.hidden = true;
      button.after(frame);
    });
  });
})();
