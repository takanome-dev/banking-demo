/* ============================================================
   How Banking Really Works — app.js
   Alpine store + components. Everything registers on alpine:init
   so this file loads before the Alpine core script.
   ============================================================ */

document.addEventListener('alpine:init', () => {

  /* ----------------------------------------------------------
     store('app') — global state
     chapters: fetched copy/config from the Go server
     active:   id of the chapter currently in view (drives rail)
     progress: 0..1 scroll fraction (drives the top bar)
     ---------------------------------------------------------- */
  Alpine.store('app', {
    chapters: [],
    active: '',
    progress: 0,
    error: false,

    async init() {
      // Fetch the chapter copy once; the whole page renders from it.
      // Fall back to a static copy so the site also works on any static host.
      try {
        let res = await fetch('/api/chapters');
        if (!res.ok) res = await fetch('./content/chapters.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        this.chapters = data.chapters.slice().sort((a, b) => a.order - b.order);
      } catch (err) {
        console.error('failed to load chapters:', err);
        this.error = true;
      }

      // Top progress bar: recompute scroll fraction on scroll (rAF-throttled).
      let ticking = false;
      const update = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        this.progress = max > 0 ? Math.min(1, window.scrollY / max) : 1;
        ticking = false;
      };
      window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
      }, { passive: true });
      update();

      // Keyboard navigation: j/k or arrows move between chapters.
      window.addEventListener('keydown', (e) => {
        if (e.target.matches('input, textarea, select')) return;
        const next = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        this.step(next);
      });
    },

    // Index of the active chapter in the sorted list (-1 before any activates).
    get activeIndex() {
      return this.chapters.findIndex((c) => c.id === this.active);
    },

    // Jump `delta` chapters forward/back from the current position.
    step(delta) {
      const i = this.activeIndex === -1 ? 0 : this.activeIndex;
      const target = this.chapters[Math.max(0, Math.min(this.chapters.length - 1, i + delta))];
      if (target) document.getElementById(target.id)?.scrollIntoView({ behavior: 'smooth' });
    },
  });

  /* ----------------------------------------------------------
     progressRail — the chapter dot navigation.
     ---------------------------------------------------------- */
  Alpine.data('progressRail', () => ({
    go(id) {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      history.replaceState(null, '', `#${id}`);
    },
  }));

});
