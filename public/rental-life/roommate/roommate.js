/* RentalOS Roommate media | classic, self-contained web component.
 * Serve this directory unchanged. All paths resolve from the script URL.
 * No routing, storage, analytics, authentication or form submission.
 */
(() => {
  'use strict';
  const tag = 'ros-roommate-card';
  if (!window.customElements || customElements.get(tag) || !document.currentScript?.src) return;
  const base = new URL('.', document.currentScript.src);
  const asset = name => new URL(name, base).href;
  const choices = [
    ['early_bird', 'Early bird', 'Up with the sun', 'early-bird.png', 'sun.svg'],
    ['night_owl', 'Night owl', 'Late nights, slow mornings', 'night-owl.png', 'moon.svg']
  ];
  const valid = value => choices.some(([key]) => key === value) ? value : '';
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  let fonts;
  function startFonts() {
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    if (!fonts) {
      const files = [
        ['ROSRoomDisplay', '400', 'Fraunces_400Regular.ttf'],
        ['ROSRoomSans', '400', 'DMSans_400Regular.ttf'],
        ['ROSRoomSans', '700', 'DMSans_700Bold.ttf']
      ];
      fonts = Promise.allSettled(files.map(async ([family, weight, file]) => {
        const face = new FontFace(family, 'url("' + asset('fonts/' + file) + '")', {weight});
        await face.load();
        document.fonts.add(face);
      }));
    }
    return Promise.race([fonts, delay(800)]);
  }

  function node(tagName, className, text) {
    const el = document.createElement(tagName);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function loadImage(img, file) {
    return new Promise(resolve => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.alt = '';
      img.decoding = 'async';
      img.src = asset('images/' + file);
    });
  }

  // The film uses 764 × 566 logical pixels. The extra 32 px on each side
  // leave space for the tilted corners and soft shadows on the host background.
  function makePainter(canvas, photo) {
    const ctx = canvas.getContext('2d');
    const ice = '#99e5ff', cream = '#fff9ed', tau = Math.PI * 2;
    const clamp = x => Math.min(1, Math.max(x, 0));
    const ease = x => .5 - .5 * Math.cos(Math.PI * clamp(x));
    const phase = (t, a, b) => ease((t - a) / (b - a));
    const shade = ctx.createLinearGradient(0, 310, 0, 566);
    shade.addColorStop(0, '#06173300');
    shade.addColorStop(1, '#06173380');

    function sparkle(x, y, r, color) {
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x + r * .09, y - r * .09, x + r * .8, y);
      ctx.quadraticCurveTo(x + r * .08, y + r * .08, x, y + r);
      ctx.quadraticCurveTo(x - r * .08, y + r * .08, x - r * .8, y);
      ctx.quadraticCurveTo(x - r * .09, y - r * .09, x, y - r);
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Both masks use the same Bézier edge. The tab retracts into a straight line.
    function seam(p, depth, r = 0) {
      const m = n => 382 + (n - 382) * depth;
      p.moveTo(382, r);
      p.bezierCurveTo(382, 103, 382, 156, 382, 197);
      p.bezierCurveTo(382, 217, m(390), 226, m(409), 218);
      p.bezierCurveTo(m(459), 195, m(501), 231, m(501), 282);
      p.bezierCurveTo(m(501), 330, m(458), 367, m(409), 344);
      p.bezierCurveTo(m(390), 335, 382, 347, 382, 366);
      p.lineTo(382, 566 - r);
    }

    function piece(side, depth, r) {
      const p = new Path2D();
      seam(p, depth, r);
      const edge = side < 0 ? 0 : 764;
      p.quadraticCurveTo(382, 566, 382 + side * r, 566);
      p.lineTo(edge - side * 36, 566);
      p.quadraticCurveTo(edge, 566, edge, 530);
      p.lineTo(edge, 36);
      p.quadraticCurveTo(edge, 0, edge - side * 36, 0);
      p.lineTo(382 + side * r, 0);
      p.quadraticCurveTo(382, 0, 382, r);
      p.closePath();
      return p;
    }

    function badge(t, amount) {
      ctx.save();
      ctx.globalAlpha = amount;
      ctx.translate(382, 464 + (1 - amount) * 22);
      const zoom = .87 + .13 * amount + .06 * Math.sin(Math.PI * amount);
      ctx.scale(zoom, zoom);
      ctx.shadowColor = '#060a2055';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 10;
      ctx.beginPath();
      ctx.roundRect(-183, -46, 366, 92, 46);
      ctx.fillStyle = 'rgba(6,22,53,.92)';
      ctx.fill();
      ctx.strokeStyle = '#b0e9ffab';
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.beginPath();
      ctx.arc(-130, 0, 23, 0, tau);
      ctx.fillStyle = ice;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-139.63, 0);
      ctx.lineTo(-133.21, 6.42);
      ctx.lineTo(-119.3, -7.49);
      ctx.strokeStyle = '#081736';
      ctx.lineWidth = 4.39;
      ctx.stroke();
      ctx.font = '40px ROSRoomDisplay, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = cream;
      ctx.fillText('It’s a Match!', 31, -1, 248);
      for (const side of [-1, 1]) {
        sparkle(202 * side, -18, 13 + 3 * Math.sin(t * 4), ice);
        sparkle(217 * side, 8, 7, '#fff3c7');
      }
      ctx.restore();
    }

    function puzzle(t) {
      const progress = phase(t, .68, 2.35);
      const burst = clamp((t - 2.33) / .78);
      const depth = 1 - phase(t, 4.13, 4.85);
      const gap = 1 - progress;
      const scale = 1 - .208 * gap;
      const bounce = Math.sin(Math.PI * burst) * .009;
      for (const side of [1, -1]) {
        const path = piece(side, depth, 30 * ease(gap * 2.3));
        const pivot = side > 0 ? 574 : 190;
        ctx.save();
        ctx.translate(382 + (pivot - 382) * scale + side * 78 * gap,
          283 + side * gap * (16 + 3 * Math.sin(t * 2)));
        ctx.rotate(side * gap * .047);
        ctx.scale(scale + bounce, scale + bounce);
        ctx.translate(-pivot, -283);
        ctx.save();
        ctx.shadowColor = 'rgba(0,7,27,.52)';
        ctx.shadowBlur = 26;
        ctx.shadowOffsetY = 16;
        ctx.fillStyle = '#162f4e';
        ctx.fill(path);
        ctx.restore();
        ctx.save();
        ctx.clip(path);
        ctx.drawImage(photo, -2, -2, 768, 570);
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, 764, 566);
        ctx.restore();
        ctx.lineWidth = 3.4;
        ctx.strokeStyle = 'rgba(228,250,255,' + (.54 * gap + .22) + ')';
        ctx.stroke(path);
        ctx.restore();
      }
      if (progress > .97) {
        const path = new Path2D();
        seam(path, depth);
        ctx.save();
        ctx.globalAlpha = phase(progress, .97, 1);
        ctx.strokeStyle = 'rgba(255,250,240,.83)';
        ctx.shadowColor = '#82deff';
        ctx.shadowBlur = 11;
        ctx.lineWidth = 2.5;
        ctx.stroke(path);
        ctx.restore();
      }
      if (burst > 0 && burst < 1) {
        ctx.save();
        ctx.globalAlpha = Math.sin(Math.PI * burst);
        ctx.shadowColor = ice;
        ctx.shadowBlur = 14;
        for (let i = 0; i < 12; i++) {
          const angle = tau * i / 12 + .16, r = 46 + 123 * burst;
          sparkle(425 + Math.cos(angle) * r, 281 + Math.sin(angle) * r,
            5 + (i % 4) * 3.5, i % 3 ? '#fff3c1' : ice);
        }
        ctx.restore();
      }
      const amount = phase(t, 2.53, 3.07) * (1 - phase(t, 3.99, 4.34));
      if (amount > 0) badge(t, amount);
    }

    // Cut a transparent curved window in the intro to reveal real HTML controls.
    function open(t) {
      const u = phase(t, 4.61, 5.88);
      if (u <= 0 || u >= 1) return;
      const r = Math.pow(u, .87) * 460;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(382 - r * .90, 0);
      ctx.quadraticCurveTo(382 - r * 1.1, 283, 382 - r * .90, 566);
      ctx.lineTo(382 + r * .90, 566);
      ctx.quadraticCurveTo(382 + r * 1.1, 283, 382 + r * .90, 0);
      ctx.closePath();
      ctx.clip();
      ctx.clearRect(-32, -32, 828, 630);
      for (const d of [-1, 1]) {
        ctx.save();
        ctx.globalAlpha = .83 * Math.sin(Math.PI * u);
        ctx.beginPath();
        ctx.moveTo(382 + d * r * .90, 0);
        ctx.quadraticCurveTo(382 + d * r * 1.1, 283, 382 + d * r * .90, 566);
        ctx.strokeStyle = d === 1 ? '#cbf7ff' : '#fff6e2';
        ctx.lineWidth = 4;
        ctx.shadowBlur = 24;
        ctx.shadowColor = d === 1 ? '#69d0ff' : '#fce1ae';
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    return t => {
      ctx.setTransform(canvas.width / 828, 0, 0, canvas.height / 630, 0, 0);
      ctx.clearRect(0, 0, 828, 630);
      ctx.save();
      ctx.translate(32, 32);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.imageSmoothingQuality = 'high';
      if (t < 5.88) {
        puzzle(t);
        open(t);
      }
      ctx.restore();
    };
  }

  class RoommateCard extends HTMLElement {
    static get observedAttributes() { return ['value', 'motion']; }

    constructor() {
      super();
      const root = this.attachShadow({mode: 'open'});
      this.cover = node('slot');
      this.stage = node('div', 'stage');
      this.stage.hidden = true;
      this.stage.lang = 'en';
      this.group = node('div', 'choices');
      this.group.setAttribute('role', 'radiogroup');
      this.group.setAttribute('aria-label', 'Which sleep routine suits you?');
      this.inputs = [];
      this.photos = [];
      this.hovered = '';
      this.focused = '';
      this.done = false;
      this.ready = false;
      this.inView = false;
      this.elapsed = 0;
      this.tick = this.tick.bind(this);
      this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.layer = node('canvas', 'intro');
      this.layer.setAttribute('aria-hidden', 'true');
      this.layer.width = this.layer.height = 1;
      this.skip = node('button', 'skip', 'Skip to routine choices');
      this.skip.type = 'button';
      this.skip.addEventListener('click', e => {
        this.finish();
        if (!e.detail) (this.inputs.find(r => r.checked) || this.inputs[0]).focus();
      });
      for (const [key, title, description, file, icon] of choices) {
        const card = node('label', 'card');
        const input = node('input', 'radio');
        input.type = 'radio';
        input.name = 'routine';
        input.value = key;
        input.setAttribute('aria-label', title + ' — ' + description);
        const photo = node('img', 'photo');
        photo.alt = '';
        photo.draggable = false;
        this.photos.push([photo, file]);
        const mark = node('span', 'mark');
        const copy = node('span', 'copy');
        const emblem = node('img', 'emblem');
        emblem.alt = '';
        emblem.draggable = false;
        this.photos.push([emblem, icon]);
        copy.append(emblem, node('span', 'name', title), node('span', 'description', description));
        card.append(input, photo, node('span', 'shade'), copy, mark, node('span', 'outline'));
        this.group.append(card);
        this.inputs.push(input);

        const hover = e => {
          if (!this.done || e.pointerType !== 'mouse' || this.hovered === key) return;
          this.hovered = key;
          this.expand();
        };
        card.addEventListener('pointermove', hover);
        card.addEventListener('pointerleave', () => {
          if (this.hovered === key) {
            this.hovered = '';
            this.expand();
          }
        });
        input.addEventListener('focus', () => {
          if (!this.done) this.finish();
          if (input.matches(':focus-visible')) {
            this.focused = key;
            this.hovered = '';
            this.expand();
          }
        });
        input.addEventListener('blur', () => {
          this.focused = '';
          this.expand();
        });
        input.addEventListener('change', e => {
          e.stopPropagation();
          if (!input.checked || this.value === key) return;
          this.value = key;
          this.dispatchEvent(new CustomEvent('roommate-routine-change', {
            detail: {value: key}, bubbles: true, composed: true
          }));
        });
      }
      this.stage.append(this.group, this.layer, this.skip);
      const link = node('link');
      link.rel = 'stylesheet';
      this.styled = new Promise(resolve => {
        link.onload = () => resolve(true);
        link.onerror = () => resolve(false);
      });
      link.href = asset('roommate.css');
      root.append(link, this.cover, this.stage);
    }

    get value() { return valid(this.getAttribute('value')); }
    set value(v) {
      if (valid(v)) this.setAttribute('value', v);
      else this.removeAttribute('value');
    }
    get reduced() { return this.getAttribute('motion') === 'off' || this.motionQuery.matches; }

    attributeChangedCallback(name) {
      if (name === 'value') {
        for (const r of this.inputs) r.checked = r.value === this.value;
        this.expand();
      }
      if (this.ready && (this.value || this.reduced)) this.finish();
    }

    connectedCallback() {
      // Handle values written before the custom element definition arrived.
      if (Object.prototype.hasOwnProperty.call(this, 'value')) {
        const previous = this.value;
        delete this.value;
        this.value = previous;
      }
      this.events = new AbortController();
      const options = {signal: this.events.signal};
      this.motionQuery.addEventListener('change', () => this.sync(), options);
      document.addEventListener('visibilitychange', () => this.sync(), options);
      if ('ResizeObserver' in window) {
        this.sizeObserver = new ResizeObserver(() => this.resize());
        this.sizeObserver.observe(this);
      } else {
        window.addEventListener('resize', () => this.resize(), options);
      }
      if ('IntersectionObserver' in window) {
        this.visibility = new IntersectionObserver(entries => {
          const e = entries[entries.length - 1];
          if (e.isIntersecting) this.prepare();
          this.inView = e.isIntersecting && e.intersectionRatio >= .25;
          this.sync();
        }, {threshold: [0, .25]});
        this.visibility.observe(this);
      } else {
        this.inView = true;
        this.prepare();
        this.sync();
      }
    }

    disconnectedCallback() {
      this.events.abort();
      this.visibility?.disconnect();
      this.sizeObserver?.disconnect();
      this.inView = false;
      this.hovered = this.focused = '';
      this.expand();
      this.pause();
    }

    async prepare() {
      if (this.started) return;
      this.started = true;
      const puzzleImage = new Image();
      const [styled, imageOK, results] = await Promise.all([
        this.styled, loadImage(puzzleImage, 'roommates.png'),
        Promise.all(this.photos.map(([img, file]) => loadImage(img, file))),
        startFonts()
      ]);
      // Retain the host's original photo on critical failures.
      if (!styled || !imageOK || !results[0] || !results[2]) return;
      for (const [i, [img]] of this.photos.entries()) if (!results[i]) img.hidden = true;
      const ctx = this.layer.getContext('2d');
      if (imageOK && ctx?.roundRect && window.Path2D) this.paint = makePainter(this.layer, puzzleImage);
      this.ready = true;
      this.cover.hidden = true;
      this.stage.hidden = false;
      this.expand();
      this.resize();
      this.sync();
    }

    resize() {
      if (!this.ready || this.done || !this.paint) return;
      const scale = Math.min(2, Math.max(.5, this.clientWidth / 764 * (window.devicePixelRatio || 1)));
      this.layer.width = Math.round(828 * scale);
      this.layer.height = Math.round(630 * scale);
      this.paint(this.elapsed);
    }

    expand() {
      const target = this.hovered || this.focused || this.value;
      for (const radio of this.inputs) {
        radio.parentNode.classList.toggle('wide', radio.value === target);
        radio.parentNode.classList.toggle('narrow', !!target && radio.value !== target);
      }
    }

    sync() {
      if (!this.ready || !this.isConnected) return;
      if (this.done || !this.paint || this.reduced || this.value) return this.finish();
      if (!this.inView || document.hidden) return this.pause();
      if (!this.raf) this.raf = requestAnimationFrame(this.tick);
    }

    pause() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.last = null;
    }

    tick(now) {
      this.raf = 0;
      if (this.last != null) this.elapsed += (now - this.last) / 1000;
      this.last = now;
      if (this.elapsed >= 6.10) return this.finish();
      this.paint(this.elapsed);
      if (this.elapsed > 4.61) this.stage.classList.add('revealing');
      if (this.elapsed >= 5.50) this.stage.classList.add('labels');
      this.raf = requestAnimationFrame(this.tick);
    }

    finish() {
      this.pause();
      if (!this.ready || this.done) return;
      this.done = true;
      this.stage.classList.add('revealing', 'labels', 'interactive');
      this.layer.hidden = this.skip.hidden = true;
      this.layer.width = this.layer.height = 1;
    }

    // Only used by the bundled demo. Never invoked by page scroll or selection.
    replay() {
      if (!this.ready || !this.paint || this.reduced || this.value) return false;
      this.pause();
      this.done = false;
      this.elapsed = 0;
      this.hovered = this.focused = '';
      this.expand();
      this.stage.className = 'stage';
      this.layer.hidden = this.skip.hidden = false;
      this.resize();
      this.sync();
      return true;
    }
  }

  customElements.define(tag, RoommateCard);
})();
