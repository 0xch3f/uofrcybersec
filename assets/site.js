(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const root = document.documentElement, club = window.CLUB, top = $('.top'), note = $('.note'), canvas = $('#cipher');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- What comes from content.js ---------- */
  const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const next = club.upcoming.filter(e => day(e.date) >= today).sort((a, b) => day(a.date) - day(b.date));
  const when = e => day(e.date).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
  const where = e => [e.time, e.place].filter(Boolean).join(', ');

  function fill() {
    if ($('#kitchen') && next.length) {
      $('#kitchen h1').textContent = 'Dinner is ready.';
      $('#kitchen p').textContent = next.length === 1 ? 'One event is coming up. Details are below.' : `${next.length} events are coming up. Details are below.`;
      $('#kitchen .say').dataset.word = 'DINNER IS READY';
      $('#upcoming').hidden = false;
      for (const e of next) {
        const li = el('li'), t = el('time', '', when(e)), d = el('div'); t.dateTime = e.date;
        d.append(el('h3', '', e.title)); if (where(e)) d.append(el('p', '', where(e))); if (e.about) d.append(el('p', '', e.about));
        li.append(t, d); $('#upcoming .dates').append(li);
      }
    }
    if ($('#next') && next.length) {
      $('#next .big').textContent = next[0].title;
      $('#next .text').textContent = [when(next[0]), where(next[0])].filter(Boolean).join('. ');
    }
    if ($('.team')) for (const m of club.team) {
      const li = el('li'), plate = el('div', 'plate'), img = new Image(), names = m.name.split(' ');
      // Initials cut with the same strokes as the wheels, until there is a photo
      const G = Cipher.GLYPHS, [a, b] = [names[0][0], names[names.length - 1][0]].map(c => G[c.toUpperCase()] || G.X), x = 100 - (a[0] + 38 + b[0]) / 2;
      const cut = `<path transform="translate(${x})" d="${a[1]}"/><path transform="translate(${x + a[0] + 38})" d="${b[1]}"/>`;
      plate.innerHTML = `<svg viewBox="0 0 200 100" aria-hidden="true"><g class="lip" transform="translate(0 -2.2)">${cut}</g><g class="cut">${cut}</g></svg>`;
      img.alt = `Portrait of ${m.name}`; img.onload = () => plate.replaceChildren(img); img.src = 'assets/team/' + m.photo;
      li.append(plate, el('h2', '', m.name), el('p', 'role', m.role), el('p', 'does', m.does));
      $('.team').append(li);
    }
  }
  fill();

  /* ---------- Cylinder ---------- */
  let stage, story, says, words, cams, at;
  if (calm) root.classList.add('plain');
  const flat = () => root.classList.add('plain', 'flat');
  const find = () => { stage = $('.stage'); story = calm ? null : $('.story'); says = $$('.say'); words = says.map(s => s.dataset.word); };
  find();

  // The front view: cylinder between the header and the words, the same on every page
  const landscape = () => innerWidth > 820 || innerWidth > innerHeight * 1.2;
  function front() {
    const W = innerWidth, wide = landscape(), H = calm ? innerHeight : stage.clientHeight, head = top.offsetHeight;
    const text = Math.max(wide ? 92 : 230, calm ? 0 : says[0].offsetHeight), room = H - head - Math.min(text, H * .5) - 44;
    const px = wide ? Math.min(W * .455, room) : Math.min(W * .56, room), mid = head + (wide ? 6 + px / 2 : room / 2);
    // On screen the cylinder is 8.07 wheel-widths tall, which turns pixels into a camera distance
    return { az: 0, el: 0, span: Math.max(8.07 * W / px, wide ? 0 : 14.4), lens: 24, x: 0, y: 0, z: 1, sx: 0, sy: .5 - mid / H, blur: 0 };
  }
  // The home page: one camera per step
  function shots() {
    const asp = innerWidth / innerHeight, f = front();
    return landscape() ? [f,
      { az: 47, el: 11, span: 9.4 * asp, lens: 34, x: 2.6, y: 0, z: .45, sx: .05, sy: .07, blur: 0 },
      { az: -27, el: -9, span: 5.4 * asp, lens: 34, x: -2.6, y: 0, z: 1, sx: .02, sy: .1, blur: .010 },
      { ...f, span: f.span * 1.16, sy: f.sy + .015 }
    ] : [f,
      { az: 46, el: 12, span: 13.6, lens: 32, x: 1.7, y: 0, z: .5, sx: 0, sy: .19, blur: 0 },
      { az: -30, el: -8, span: 7.4, lens: 34, x: -3.5, y: 0, z: 1, sx: 0, sy: .17, blur: .010 },
      { ...f, span: 16.2 }
    ];
  }

  // What the wheels said, and where they were seen from, on the page we came from
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem('cipher')); } catch (e) {}
  if (calm || !from || !/^[A-Z_ ]+$/.test(from.word) || from.word.replace(/ /g, '').length !== 13 || !from.pose || !(from.pose.span > 0)) from = null;
  if (from) root.classList.add('seen');

  const ABC = 'ABCDEFGHIJKLMNOPRSTUVWXYZ', noise = () => Array.from({ length: 13 }, () => ABC[Math.random() * 25 | 0]).join('');
  const c = Cipher.mount(canvas, {
    from: calm ? words[0] : from ? from.word : noise(), view: from ? from.pose : front(),
    still: calm, bright: !!from, onfind: () => say('You found the second message.', 6)
  });
  if (!c) return flat();
  canvas.addEventListener('cipherfail', flat);
  window.cipher = c;

  function say(text, seconds) { note.textContent = text; note.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => note.classList.remove('on'), seconds * 1000); }
  const label = () => canvas.setAttribute('aria-label', `A black metal cipher cylinder. Its thirteen lettered wheels are turned to spell ${words[at].replace('_', ' ')}.`);

  // Scroll moves the camera. Passing the middle of a step rolls the wheels to its words.
  function track() {
    const n = says.length - 1, p = clamp((scrollY - story.offsetTop) / (story.offsetHeight - innerHeight)) * n, i = Math.min(n - 1, Math.floor(p)), f = smooth(.22, .8, p - i), v = {};
    for (const k in cams[i]) v[k] = cams[i][k] + (cams[i + 1][k] - cams[i][k]) * f;
    says.forEach((s, k) => {
      const d = p - k, o = 1 - smooth(.16, .34, Math.abs(d));
      s.style.opacity = o; s.style.visibility = o < .01 ? 'hidden' : 'visible'; s.style.translate = `0 ${(-d * 46).toFixed(1)}px`;
    });
    stage.style.setProperty('--shade', smooth(.2, .6, p) * (1 - .6 * smooth(2.4, 2.9, p)));
    return [v, Math.round(p)];
  }
  function update(instant) {
    top.classList.toggle('solid', scrollY > (story ? story.offsetHeight - innerHeight : 0) + 8);
    if (!story) return c.look(front(), instant);
    const [view, step] = track();
    if (step !== at) { c.spell(words[step], { dir: step > at ? 1 : -1, min: 7, step: 1, time: .8, lag: .045 }); at = step; label(); }
    c.look(view, instant);
  }
  function enter(first) {
    cams = shots(); at = story ? track()[1] : 0; label();
    if (!calm) c.spell(words[at], first ? { min: 26, step: 2.6, time: 1.15, lag: .1 } : { min: 9, step: 1.2, time: .85, lag: .05 });
    c.simmer = simmers = !calm && !!$('#kitchen') && !next.length;
    update(first);
  }
  let simmers = false, touched = performance.now(), hints = 0;
  enter(!from);

  addEventListener('scroll', () => { touched = performance.now(); update(); }, { passive: true });
  addEventListener('resize', () => { cams = shots(); update(); });
  document.fonts.ready.then(() => { cams = shots(); update(); });

  // Left alone, the wheels go round once in a while. On the events page they simmer.
  for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, () => { touched = performance.now(); if (simmers) c.simmer = true; }, { passive: true });
  let beat = 0;
  setInterval(() => {
    const idle = (performance.now() - touched) / 1000; beat++;
    if (calm || document.hidden) return;
    if (simmers && idle > 60) c.simmer = false;
    else if (simmers) { if (!c.busy && scrollY < innerHeight * .6) c.wave(Math.random() * 13 | 0); }
    else if (beat % 3 === 0 && !c.busy && scrollY < 40 && idle > 5 && idle < 90) c.wave();
  }, 3000);

  // Turning the cylinder by hand: the home page has something on the far side
  canvas.addEventListener('cipherturn', () => { if (words[at] === Cipher.FRONT && hints++ < 2) say('There is a second message on the far side.', 4); });

  $$('a[href="#results"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $('#results').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); }));
  addEventListener('pagehide', () => { try { sessionStorage.setItem('cipher', JSON.stringify({ word: c.word, pose: c.pose })); } catch (e) {} history.scrollRestoration = 'auto'; });

  /* ---------- Changing page ----------
     On a web server the next page is fetched and swapped in, so the cylinder never stops.
     Opened straight from a folder, or if anything goes wrong, links are just links. */
  if (calm || !/^http/.test(location.protocol)) return;
  const pages = {}, spots = {}, folder = location.pathname.replace(/[^/]*$/, ''), name = p => p.replace(/index\.html$/, '');
  const load = url => pages[url] = pages[url] || fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).catch(e => { delete pages[url]; throw e; });
  const ours = a => a && a.origin === location.origin && !a.target && !a.hash && a.pathname.replace(/[^/]*$/, '') === folder && /(\/|\.html|\/[\w-]+)$/.test(a.pathname);
  let here = name(location.pathname), key = history.state && history.state.key || Date.now(), trip = 0;
  try { history.replaceState({ key }, ''); history.scrollRestoration = 'manual'; } catch (e) { return; }

  async function go(url, y, id) {
    const mine = ++trip, faded = new Promise(r => setTimeout(r, 170));
    root.classList.remove('arriving'); root.classList.add('leaving');
    try {
      const doc = new DOMParser().parseFromString(await load(url), 'text/html'), main = $('main', doc), nav = $('.top nav', doc);
      await faded;
      if (mine !== trip) return;
      const spare = $('canvas', main), gone = Math.max(canvas.getBoundingClientRect().top, -innerHeight);
      if (!id) { id = Date.now(); history.pushState({ key: id }, '', url); }
      key = id; here = name(location.pathname);
      spare.replaceWith(canvas); $('main').replaceWith(main); $('.top nav').replaceWith(nav); document.title = doc.title;
      find(); fill(); scrollTo(0, y); enter();
      root.classList.replace('leaving', 'arriving'); setTimeout(() => { if (mine === trip) root.classList.remove('arriving'); }, 700);
      if (gone < -4) canvas.animate([{ translate: `0 ${gone}px` }, { translate: '0 0' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
      const h = $('h1', main); h.tabIndex = -1; h.focus({ preventScroll: true });
    } catch (e) { if (mine === trip) location.href = url; }
  }
  addEventListener('scroll', () => { if (!root.classList.contains('leaving')) spots[key] = scrollY; }, { passive: true });
  addEventListener('popstate', e => { if (name(location.pathname) !== here) { const id = e.state && e.state.key || Date.now(); go(location.href, spots[id] || 0, id); } });
  addEventListener('pointerover', e => { const a = e.target.closest && e.target.closest('a'); if (ours(a)) load(a.href).catch(() => {}); }, { passive: true });
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a');
    if (!ours(a) || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (name(a.pathname) === here && !root.classList.contains('leaving')) scrollTo({ top: 0, behavior: 'smooth' }); else go(a.href, 0);
  });
})();
