(function () {
  "use strict";

  var el = document.getElementById("awardsPopup");
  if (!el || !window.bootstrap || !window.bootstrap.Modal) return;

  // Top-level, so no transformed ancestor can trap its position: fixed.
  document.body.appendChild(el);

  var modal = new window.bootstrap.Modal(el);

  // Lenis scrolls the page itself; Bootstrap's scroll lock alone won't stop it.
  el.addEventListener("show.bs.modal", function () {
    if (window.rxLenis) window.rxLenis.stop();
  });
  el.addEventListener("hidden.bs.modal", function () {
    if (window.rxLenis) window.rxLenis.start();
  });

  // Wait for the loading screen to leave; it sits under Bootstrap's modal layer.
  var loader = document.getElementById("siteLoader");
  if (!loader) {
    modal.show();
    return;
  }
  var watch = new MutationObserver(function () {
    if (document.getElementById("siteLoader")) return;
    watch.disconnect();
    modal.show();
  });
  watch.observe(loader.parentNode, { childList: true });
})();
