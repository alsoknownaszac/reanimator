// Shared behaviour for the static pages.
// The waitlist link only appears when the server is configured with WAITLIST_URL.
(function () {
  const config = window.REANIMATOR_CONFIG || {};
  const box = document.getElementById('waitlist');
  const link = document.getElementById('waitlistLink');
  if (config.waitlistUrl && box && link) {
    link.href = config.waitlistUrl;
    link.rel = 'noopener';
    box.classList.remove('hidden');
  }
})();
