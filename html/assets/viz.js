/* Etkileşimli arayüzler: çekirdek.
   Oynatıcı kullanan bileşenler çözümü baştan sona yürütüp "kare" (frame) listesi üretir; ortak oynatıcı bu
   kareleri oynatır, ileri/geri sarar ve kod panelinde ilgili satırı vurgular. */
(function () {
  'use strict';
  const V = (window.BZV = { reg: {} });

  // ------------------------------------------------------------ küçük yardımcılar
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  V.esc = esc;
  V.el = el;

  // ------------------------------------------------------------ FLIP: anahtarlı öğeleri eski yerinden yeni yerine kaydır
  V.flip = function (box, html, dur) {
    const old = new Map();
    if (dur) box.querySelectorAll('[data-k]').forEach((e) => old.set(e.dataset.k, e.getBoundingClientRect()));
    box.innerHTML = html;
    if (!dur || !box.animate) return;
    box.querySelectorAll('[data-k]').forEach((e) => {
      const o = old.get(e.dataset.k);
      if (!o) {
        e.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: dur, easing: 'ease-out' });
        return;
      }
      const n = e.getBoundingClientRect();
      const dx = o.left - n.left;
      const dy = o.top - n.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
        e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], {
          duration: dur,
          easing: 'cubic-bezier(.25,.8,.25,1)',
        });
    });
  };

  // ------------------------------------------------------------ oynatıcı
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8];
  V.Player = function (host, cfg) {
    const P = this;
    P.cfg = cfg;
    P.frames = [];
    P.i = 0;
    P.timer = 0;
    P.speed = cfg.speed || 3;
    P.view = cfg.views ? cfg.views[0][0] : null;

    const card = el('div', 'viz-card');
    card.tabIndex = 0;
    const head = el('div', 'viz-head');
    P.msg = el('div', 'viz-msg');
    P.stats = el('div', 'viz-stats');
    head.append(P.msg, P.stats);
    if (cfg.views) {
      const seg = el('div', 'viz-seg');
      P.setView = (k) => {
        P.view = k;
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === k));
      };
      cfg.views.forEach(([k, label]) => {
        const b = el('button', k === P.view ? 'on' : '', esc(label));
        b.type = 'button';
        b.dataset.v = k;
        b.onclick = () => {
          P.setView(k);
          P.show(0);
        };
        seg.append(b);
      });
      head.append(seg);
    }
    P.stage = el('div', 'viz-stage');
    if (cfg.stageClass) P.stage.classList.add(...cfg.stageClass.split(' '));
    const legend = el('div', 'viz-legend');
    (cfg.legend || []).forEach(([c, label]) => legend.append(el('span', '', `<i class="sw ${c}"></i>${esc(label)}`)));

    const prog = el('div', 'viz-prog');
    P.slider = el('input');
    P.slider.type = 'range';
    P.slider.min = 0;
    P.slider.value = 0;
    P.slider.setAttribute('aria-label', 'Adım');
    P.pct = el('span', 'viz-pct', '0%');
    prog.append(P.slider, P.pct);
    P.slider.oninput = () => {
      P.pause();
      P.go(+P.slider.value, 0);
    };

    const ctrl = el('div', 'viz-ctrl');
    const left = el('div', 'viz-cl');
    P.playBtn = el('button', 'viz-btn primary', 'Oynat');
    P.playBtn.type = 'button';
    P.playBtn.onclick = () => (P.timer ? P.pause() : P.play());
    const prev = el('button', 'viz-btn sq', '‹');
    prev.type = 'button';
    prev.title = 'Önceki adım';
    prev.onclick = () => {
      P.pause();
      P.go(P.i - 1);
    };
    const next = el('button', 'viz-btn sq', '›');
    next.type = 'button';
    next.title = 'Sonraki adım';
    next.onclick = () => {
      P.pause();
      P.go(P.i + 1);
    };
    left.append(P.playBtn, prev, next);
    (cfg.buttons || []).forEach(([label, fn, title]) => {
      const b = el('button', 'viz-btn', esc(label));
      b.type = 'button';
      if (title) b.title = title;
      b.onclick = () => fn(P);
      left.append(b);
    });
    P.stepLbl = el('span', 'viz-step', 'Adım 0 / 0');
    left.append(P.stepLbl);
    const right = el('div', 'viz-cr');
    const sp = el('label', 'viz-rng', '<span>Hız <b></b></span>');
    const spIn = el('input');
    spIn.type = 'range';
    spIn.min = 0;
    spIn.max = SPEEDS.length - 1;
    spIn.value = P.speed;
    const spLbl = sp.querySelector('b');
    const setSp = () => {
      P.speed = +spIn.value;
      spLbl.textContent = SPEEDS[P.speed] + '×';
      if (P.timer) {
        P.pause();
        P.play();
      }
    };
    spIn.oninput = setSp;
    sp.append(spIn);
    right.append(sp);
    if (cfg.size) {
      const sz = el('label', 'viz-rng', '<span>Boyut <b></b></span>');
      const szIn = el('input');
      szIn.type = 'range';
      szIn.min = cfg.size.min;
      szIn.max = cfg.size.max;
      szIn.value = cfg.size.val;
      const szLbl = sz.querySelector('b');
      szLbl.textContent = szIn.value + ' eleman';
      szIn.oninput = () => (szLbl.textContent = szIn.value + ' eleman');
      szIn.onchange = () => cfg.size.onChange(+szIn.value, P);
      P.sizeIn = szIn;
      sz.append(szIn);
      right.append(sz);
    }
    ctrl.append(left, right);
    P.ops = el('div', 'viz-ops');
    const code = el('div', 'viz-code');
    code.append(el('div', 'viz-code-h', 'KOD <span></span>'));
    P.codeTitle = code.querySelector('.viz-code-h span');
    P.codeBox = el('pre', '');
    code.append(P.codeBox);
    P.codeKey = null;

    card.append(head, P.stage, legend, prog, ctrl, P.ops);
    if (cfg.code) card.append(code);
    host.append(card);
    host.bzPlayer = P;
    setSp();

    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'ArrowRight') {
        P.pause();
        P.go(P.i + 1);
        e.preventDefault();
      } else if (e.key === 'ArrowLeft') {
        P.pause();
        P.go(P.i - 1);
        e.preventDefault();
      } else if (e.key === ' ') {
        P.timer ? P.pause() : P.play();
        e.preventDefault();
      }
    });
    P.card = card;
  };
  const PP = V.Player.prototype;
  PP.delay = function () {
    return 900 / SPEEDS[this.speed];
  };
  PP.dur = function () {
    return reduced() ? 0 : Math.min(480, this.delay() * 0.8);
  };
  PP.load = function (frames, autoplay) {
    this.pause();
    this.frames = frames;
    this.slider.max = Math.max(0, frames.length - 1);
    this.i = 0;
    this.show(0);
    if (autoplay) this.play();
  };
  PP.go = function (i, dur) {
    if (!this.frames.length) return;
    i = Math.max(0, Math.min(this.frames.length - 1, i));
    this.i = i;
    this.show(dur == null ? this.dur() : dur);
  };
  PP.show = function (dur) {
    const f = this.frames[this.i];
    if (!f) return;
    const N = this.frames.length;
    this.slider.value = this.i;
    const pct = N > 1 ? Math.round((100 * this.i) / (N - 1)) : 100;
    this.pct.textContent = pct + '%';
    this.slider.style.setProperty('--p', pct + '%');
    this.stepLbl.textContent = `Adım ${this.i + 1} / ${N}`;
    this.msg.innerHTML = f.msg || '';
    const st = this.cfg.stats || [];
    this.stats.innerHTML = st
      .filter(([k]) => f.st && f.st[k] != null)
      .map(([k, label, tip]) => `<span${tip ? ` title="${esc(tip)}"` : ''}>${esc(label)}: <b>${f.st[k]}</b></span>`)
      .join('<i>·</i>');
    this.cfg.render(f, dur || 0, this);
    if (this.cfg.code) this.hl(f);
    if (this.i >= N - 1 && this.timer) this.pause();
    this.playBtn.textContent = this.timer ? 'Duraklat' : this.i >= N - 1 && N > 1 ? 'Tekrar oynat' : 'Oynat';
  };
  PP.hl = function (f) {
    const key = f.code || 'main';
    if (key !== this.codeKey) {
      const c = this.cfg.code[key] || [];
      this.codeKey = key;
      this.codeTitle.textContent = this.cfg.codeTitles ? this.cfg.codeTitles[key] || '' : '';
      this.codeBox.innerHTML = c
        .map((ln, k) => `<span class="ln" data-n="${k + 1}"><i>${k + 1}</i>${hlCode(ln)}</span>`)
        .join('');
    }
    const lines = [].concat(f.line || []);
    this.codeBox.querySelectorAll('.ln').forEach((e) => e.classList.toggle('on', lines.includes(+e.dataset.n)));
  };
  PP.play = function () {
    if (this.i >= this.frames.length - 1) {
      this.i = 0;
      this.show(0);
    }
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.i >= this.frames.length - 1) return this.pause();
      this.i++;
      this.show(this.dur());
    }, this.delay());
    this.playBtn.textContent = 'Duraklat';
  };
  PP.pause = function () {
    clearInterval(this.timer);
    this.timer = 0;
    const N = this.frames.length;
    this.playBtn.textContent = this.i >= N - 1 && N > 1 ? 'Tekrar oynat' : 'Oynat';
  };
  PP.say = function (html) {
    this.msg.innerHTML = html;
  };

  const KW = /\b(for|while|if|else|return|break|NULL|true|false|new|delete|void|int|double)\b/g;
  function hlCode(s) {
    let out = esc(s);
    const ci = out.indexOf('//');
    let tail = '';
    if (ci >= 0) {
      tail = '<span class="c">' + out.slice(ci) + '</span>';
      out = out.slice(0, ci);
    }
    out = out.replace(KW, '<span class="k">$1</span>').replace(/\b(\d+)\b/g, '<span class="n">$1</span>');
    return out + tail;
  }

  // ------------------------------------------------------------ kontrol satırı (giriş + düğmeler)
  V.opsRow = function (P, label, ph, hint, buttons, val) {
    const row = el('div', 'viz-row');
    if (label) row.append(el('span', 'viz-lbl', esc(label)));
    const inp = el('input', 'viz-in');
    inp.type = 'text';
    inp.placeholder = ph || '';
    if (val != null) inp.value = val;
    row.append(inp);
    buttons.forEach(([t, fn, cls]) => {
      const b = el('button', 'viz-btn' + (cls ? ' ' + cls : ''), esc(t));
      b.type = 'button';
      b.onclick = () => fn(inp.value, inp);
      row.append(b);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        buttons[0][1](inp.value, inp);
      }
    });
    if (hint) row.append(el('span', 'viz-hint', esc(hint)));
    P.ops.append(row);
    return inp;
  };
  V.btnRow = function (P, label, buttons) {
    const row = el('div', 'viz-row');
    if (label) row.append(el('span', 'viz-lbl', esc(label)));
    buttons.forEach(([t, fn, cls, title]) => {
      const b = el('button', 'viz-btn' + (cls ? ' ' + cls : ''), esc(t));
      b.type = 'button';
      if (title) b.title = title;
      b.onclick = () => fn(b);
      row.append(b);
    });
    P.ops.append(row);
    return row;
  };

  // ------------------------------------------------------------ başlatma (görünür olunca kur)
  V.init = function () {
    const boxes = document.querySelectorAll('.viz[data-viz]');
    const build = (box) => {
      if (box.dataset.ready) return;
      box.dataset.ready = '1';
      const f = V.reg[box.dataset.viz];
      if (!f) {
        box.textContent = 'Animasyon bulunamadı: ' + box.dataset.viz;
        return;
      }
      try {
        f(box, box.dataset.init || '');
      } catch (err) {
        box.textContent = 'Animasyon yüklenemedi.';
        console.error(err);
      }
    };
    if (!('IntersectionObserver' in window)) return boxes.forEach(build);
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            build(e.target);
          }
        }),
      { rootMargin: '400px 0px' }
    );
    boxes.forEach((b) => io.observe(b));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(V.init));
  else setTimeout(V.init);
})();

/* Bütün konuların kullandığı küçük arayüz yardımcıları: BZV.A
   kart(host, ad)                       çerçeve (div.viz-card.ak)
   kaydir(ust, ad, {min,max,step,val,yaz}, fn)  kaydırıcı; dönen nesne: .el .set(v) .ad(html)
   secim(ust, ad, [[k, yazı]...], ilk, fn)      yan yana seçenekler; dönen işlev seçimi sessizce değiştirir
   dugme(ust, yazı, fn, sınıf)          düğme
   canli()                              değişince ekran okuyucuya okunan açıklama kutusu
   say(x, basamak)                      1.5 -> "1,5", -2 -> "−2"
   vek([a,b,c])                         "(a, b, c)"; ondalık varsa ayraç noktalı virgül
   kok(n)                               √n'nin sade biçimi: kok(45) = "3√5"
   m("~u · ~v = 5")                     HTML matematik: ~u üstü oklu vektör, x^2 üs, a_1 alt indis */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = (V.A = {});
  A.azalt = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  A.kart = function (host, ad) {
    const c = el('div', 'viz-card ak');
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', ad);
    host.append(c);
    return c;
  };
  A.kaydir = function (ust, ad, o, fn) {
    const l = el('label', 'ak-kay', `<span><span class="ak-ad">${ad}</span> <output></output></span>`);
    const i = el('input');
    Object.assign(i, { type: 'range', min: o.min, max: o.max, step: o.step || 1 });
    i.value = o.val;
    l.append(i);
    ust.append(l);
    const cik = l.querySelector('output');
    const yazi = o.yaz || ((v) => A.say(v));
    const yaz = () => {
      cik.textContent = yazi(+i.value);
      i.setAttribute('aria-valuetext', cik.textContent);
      i.style.setProperty('--p', (100 * (i.value - i.min)) / (i.max - i.min) + '%');
    };
    i.oninput = () => {
      yaz();
      fn(+i.value);
    };
    yaz();
    return {
      el: l,
      set(v) {
        i.value = v;
        yaz();
      },
      ad(t) {
        l.querySelector('.ak-ad').innerHTML = t;
      },
    };
  };
  A.secim = function (ust, ad, liste, ilk, fn) {
    const s = el('div', 'viz-seg ak-seg');
    s.setAttribute('role', 'group');
    s.setAttribute('aria-label', ad);
    const sec = (k) =>
      s.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('on', b.dataset.v === k);
        b.setAttribute('aria-pressed', b.dataset.v === k);
      });
    liste.forEach(([k, t]) => {
      const b = el('button', '', V.esc(t));
      b.type = 'button';
      b.dataset.v = k;
      b.onclick = () => {
        sec(k);
        fn(k);
      };
      s.append(b);
    });
    ust.append(s);
    sec(ilk);
    return sec;
  };
  A.dugme = function (ust, t, fn, cls) {
    const b = el('button', 'viz-btn ' + (cls || ''), V.esc(t));
    b.type = 'button';
    b.onclick = fn;
    ust.append(b);
    return b;
  };
  A.canli = function () {
    const m = el('div', 'ak-acik');
    m.setAttribute('aria-live', 'polite');
    return m;
  };
  A.say = function (x, n) {
    const k = Math.pow(10, n == null ? 2 : n);
    const y = Math.round(x * k) / k;
    return String(y === 0 ? 0 : y).replace('-', '−').replace('.', ',');
  };
  A.vek = function (a, n) {
    const s = a.map((x) => A.say(x, n));
    return '(' + s.join(s.some((x) => x.includes(',')) ? '; ' : ', ') + ')';
  };
  A.par = (x) => (x < 0 ? '(' + A.say(x) + ')' : A.say(x)); // çarpımda eksi sayı parantezli
  A.kok = function (n) {
    if (!Number.isInteger(n)) return '√' + A.say(n);
    if (n === 0) return '0';
    let d = 1;
    for (let k = 2; k * k <= n; k++)
      while (n % (k * k) === 0) {
        n /= k * k;
        d *= k;
      }
    return n === 1 ? String(d) : (d === 1 ? '' : d) + '√' + n;
  };
  A.m = (s) =>
    s
      .replace(/~([a-zA-Z]+)/g, '<span class="vk">$1</span>')
      .replace(/\^(\w|\{[^}]*\})/g, (_, a) => `<sup>${a.replace(/[{}]/g, '')}</sup>`)
      .replace(/_(\w|\{[^}]*\})/g, (_, a) => `<sub>${a.replace(/[{}]/g, '')}</sub>`);
  // vektör hesabı
  A.nok = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0);
  A.carp = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  A.top = (a, b) => a.map((x, i) => x + b[i]);
  A.cik = (a, b) => a.map((x, i) => x - b[i]);
  A.kat = (k, a) => a.map((x) => k * x);
  A.boy = (a) => Math.sqrt(A.nok(a, a));
})();

/* Düzlemde bölge çizimi: BZV.Bolge. Eksen ölçekleri birbirinden bağımsızdır (y 16'ya, x 4'e giderken de okunur).
     const S = BZV.Bolge(host, { x:[-.5,4.5], y:[-1,17], xt:[[2,'2'],[4,'4']], yt:[[8,'8']], oran:.8, enCok:380, tut:(p)=>{} });
     S.kur({x, y, xt, yt});  S.ciz([...]);  S.aciklama('...');
   NESNELER (veri koordinatı; renk: mavi turuncu yesil kirmizi mor gri)
     {t:'alan', p:[[x,y]...], donuk}   {t:'egri', f:s=>[x,y], s:[a,b], kesik, ince, kalin}   {t:'cizgi', p:[...], kesik, ince}
     {t:'ok', a, b}   {t:'nokta', p, ad, yon, r}   {t:'etiket', p, ad, yon}          yon: [sağa, yukarı] tercih edilen yön
   adlar: eksen adları, varsayılan 'xy'; örneğin 'uv'
   tut: şekle basıp sürükleyince çağrılır.
   BZV.A.itg(alt, üst): HTML integral işareti (sınırlar HTML metni). */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const f1 = (x) => x.toFixed(1);
  V.A.itg = (alt, ust) => `<span class="itg"><i>∫</i><span><b>${ust}</b><b>${alt}</b></span></span>`;
  V.Bolge = function (host, o) {
    o = Object.assign({ xt: [], yt: [], oran: 0.8, enCok: 380 }, o);
    const kutu = el('div', 'uz uz2 bolge');
    kutu.setAttribute('role', 'img');
    kutu.innerHTML = '<svg aria-hidden="true"></svg>';
    const svg = kutu.firstChild;
    host.append(kutu);
    let W = 0;
    let H = 0;
    let liste = [];
    const PAY = 12;
    const X = (x) => PAY + ((W - 2 * PAY) * (x - o.x[0])) / (o.x[1] - o.x[0]);
    const Y = (y) => H - PAY - ((H - 2 * PAY) * (y - o.y[0])) / (o.y[1] - o.y[0]);
    const P = (p) => [X(p[0]), Y(p[1])];
    const yol = (e) => 'M' + e.map((p) => f1(p[0]) + ',' + f1(p[1])).join('L');
    function boya() {
      if (!W) return;
      const dolu = [];
      const kutular = [];
      let s = '';
      const say = (a, b, w) => {
        const n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 7));
        for (let i = 0; i <= n; i++) dolu.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, w || 1]);
      };
      liste.forEach((n) => {
        if (n && n.t === 'alan' && n.p.length > 2) s += `<path class="uz-y r-${n.renk || 'mavi'}" style="fill-opacity:${n.donuk || 0.16}" d="${yol(n.p.map(P))}Z"/>`;
      });
      const [ox, oy] = P([0, 0]);
      const ucx = W - 4;
      s += `<path class="uz-ek" d="M4,${f1(oy)}H${ucx}M${f1(ox)},${H - 4}V6"/><path class="uz-ok r-gri" d="M${W - 2},${f1(oy)}l-8,-3.5v7Z M${f1(ox)},3l-3.5,8h7Z"/>`;
      let sayilar = ''; // eksen sayıları en üste yazılır ki çizgi altında kalmasın
      const yazi = (x, y, t, c) => {
        sayilar += `<text class="uz-s ${c || ''}" x="${f1(x)}" y="${f1(y)}">${t}</text>`;
        const w = String(t).length * 3.5 + 3;
        kutular.push([x - w, y - 8, x + w, y + 8]);
      };
      say([4, oy], [ucx, oy], 0.7);
      say([ox, H - 4], [ox, 6], 0.7);
      yazi(W - 8, oy - 13, (o.adlar || 'xy')[0], 'uz-ea');
      yazi(ox + 13, 10, (o.adlar || 'xy')[1], 'uz-ea');
      o.xt.forEach(([v, t]) => {
        s += `<path class="uz-ek" d="M${f1(X(v))},${f1(oy - 3)}v6"/>`;
        yazi(X(v), oy + 13, t);
      });
      o.yt.forEach(([v, t]) => {
        s += `<path class="uz-ek" d="M${f1(ox - 3)},${f1(Y(v))}h6"/>`;
        yazi(ox - 8 - String(t).length * 3.2, Y(v), t);
      });
      const etk = [];
      liste.forEach((n) => {
        if (!n || n.t === 'alan') return;
        const r = `r-${n.renk || 'mavi'}`;
        const cls = `${r}${n.kesik ? ' kesik' : ''}${n.ince ? ' ince' : ''}${n.kalin ? ' kalin' : ''}`;
        if (n.t === 'egri' || n.t === 'cizgi') {
          let e = n.p;
          if (n.t === 'egri') {
            e = [];
            for (let i = 0; i <= 80; i++) e.push(n.f(n.s[0] + ((n.s[1] - n.s[0]) * i) / 80));
          }
          e = e.map(P);
          s += `<path class="uz-c ${cls}" d="${yol(e)}"/>`;
          for (let i = 1; i < e.length; i++) say(e[i - 1], e[i]);
        } else if (n.t === 'ok') {
          const a = P(n.a);
          const b = P(n.b);
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const [u, v] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
          const m = [b[0] - 11 * u, b[1] - 11 * v];
          s += `<path class="uz-c ${cls}" d="${yol([a, m])}"/><path class="uz-ok ${r}" d="M${f1(b[0])},${f1(b[1])}L${f1(m[0] - 5 * v)},${f1(m[1] + 5 * u)}L${f1(m[0] + 5 * v)},${f1(m[1] - 5 * u)}Z"/>`;
          say(a, b, 1.5);
        } else if (n.t === 'nokta') {
          const p = P(n.p);
          s += `<circle class="uz-n ${r}" cx="${f1(p[0])}" cy="${f1(p[1])}" r="${n.r || 5}"/>`;
          dolu.push([p[0], p[1], 3]);
          if (n.ad) etk.push(n);
        } else if (n.t === 'etiket') etk.push(n);
      });
      // etiketler: çizgilere ve birbirine en az binen yön
      etk.forEach((e) => {
        const [x, y] = P(e.p);
        const w = e.ad.length * 7.6 + 6;
        let iyi = null;
        for (const uz of [5, 12, 22, 34])
          for (let k = 0; k < 16; k++) {
            const dx = Math.cos((k * Math.PI) / 8);
            const dy = Math.sin((k * Math.PI) / 8);
            const cx = x + dx * (uz + w / 2);
            const cy = y + dy * (uz + 9);
            const b = [cx - w / 2, cy - 9, cx + w / 2, cy + 9];
            let c = uz * 0.12;
            if (e.yon) c += 2.5 * (1 - (dx * e.yon[0] - dy * e.yon[1]) / (Math.hypot(...e.yon) || 1));
            for (const q of dolu) if (q[0] > b[0] - 2 && q[0] < b[2] + 2 && q[1] > b[1] && q[1] < b[3]) c += 3 * q[2];
            for (const q of kutular) if (q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]) c += 60;
            if (b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2) c += 80;
            if (!iyi || c < iyi.c) iyi = { c, cx, cy, b };
          }
        kutular.push(iyi.b);
        s += `<g class="uz-e r-${e.renk || 'gri'}"><text x="${f1(iyi.cx)}" y="${f1(iyi.cy)}">${V.esc(e.ad)}</text></g>`;
      });
      svg.innerHTML = s + sayilar;
    }
    function olc() {
      const w = kutu.clientWidth;
      if (!w) return;
      W = w;
      H = Math.round(Math.min(o.enCok, W * o.oran));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('height', H);
      boya();
    }
    if (window.ResizeObserver) new ResizeObserver(() => kutu.clientWidth !== W && olc()).observe(kutu);
    if (o.tut) {
      let basili = false;
      const ver = (e) => {
        const b = svg.getBoundingClientRect();
        o.tut([o.x[0] + ((e.clientX - b.left - PAY) * (o.x[1] - o.x[0])) / (b.width - 2 * PAY), o.y[1] - ((e.clientY - b.top - PAY) * (o.y[1] - o.y[0])) / (b.height - 2 * PAY)]);
      };
      kutu.classList.add('surukle');
      kutu.addEventListener('pointerdown', (e) => {
        basili = true;
        kutu.setPointerCapture(e.pointerId);
        ver(e);
      });
      kutu.addEventListener('pointermove', (e) => basili && ver(e));
      const birak = () => (basili = false);
      kutu.addEventListener('pointerup', birak);
      kutu.addEventListener('pointercancel', birak);
    }
    return {
      kutu,
      kur: (n) => Object.assign(o, n),
      ciz(l) {
        liste = l;
        if (W) boya();
        else olc();
      },
      aciklama: (t) => kutu.setAttribute('aria-label', t),
    };
  };
})();

/* Bütün derste kullanılan çizim sahnesi: BZV.Uzay (üç boyut) ve BZV.Duzlem (iki boyut). Biçimleri konu01.css içinde (.uz).

   KULLANIM
     const S = BZV.Uzay(host, { kapsam: 5, oran: .8, eksen: 4, aciklama: 'Şekil: ...' });
     S.ciz([ {t:'vektor', u:[1,2,3], ad:'~u', renk:'mavi'}, {t:'nokta', p:[1,2,0], ad:'A'} ]);
     const D = BZV.Duzlem(host, { x:[-5,5], y:[-3,6], aciklama: '...' });      // aynı nesneler, noktalar [x,y]

   AYARLAR (Uzay)
     kapsam   ekranın yarısına sığan birim sayısı      merkez   ekranın ortasına gelen nokta [0,0,0]
     bakis    [yatay°, dikey°], varsayılan [32, 22]: x öne-sola, y sağa, z yukarı (sağ el sistemi)
     oran     yükseklik/genişlik, enCok: en büyük yükseklik (piksel)
     eksen    sayı | [x,y,z uzunluğu] | null           eksi     eksenlerin eksi kolu (varsayılan 0)
     izgara   xy düzlemi ızgarası (varsayılan true)     cetvel   eksen sayıları (varsayılan true)
     dugmeler görünüş düğmeleri (varsayılan true)
     adlar    yalnız Duzlem: eksen adları, varsayılan 'xy'; örneğin 'tg'
   S.kapsam, S.merkez, S.eksen sonradan değiştirilebilir; S.bak(yatay, dikey) yumuşak döndürür.
   Döndürme: fareyle sürükle; telefonda yana kaydır (dikey kaydırma sayfayı oynatır); klavyede ok tuşları, + - 0.

   NESNELER (renk: mavi turuncu yesil kirmizi mor gri; hepsinde ad ve renk isteğe bağlı)
     {t:'nokta', p, ad, izdus:true}          izdus: koordinat kutusunu kesik çizer
     {t:'vektor', u, a:[başlangıç], ad, kesik, ince, tut:fn}   tut: ucu sürüklenince fn([x,y]) (yalnız Duzlem)
     {t:'cizgi', p:[...noktalar], kesik, ince, kapali}
     {t:'dogru', a, v, s:[-3,3]}             a + s·v
     {t:'duzlem', p, n, boy} ya da {t:'duzlem', p, u, v, boy}   p'den geçen, normali n (ya da u ve v'yi içeren) kare parça
     {t:'cokgen', p:[...], donuk:.18}
     {t:'egri', f:s=>[x,y,z], s:[0,6.28], n:120}
     {t:'yuzey', f:(s,q)=>[x,y,z], s:[..], q:[..], ns:20, nq:20, dolu:true}
     {t:'aci', a:[köşe], u, v, r, ad}        u ile v arasındaki yay; {t:'dik', a, u, v, r} dik açı işareti
     {t:'etiket', p, ad, yon:[dx,dy]}
   Etikette ~u yazarsan u'nun üstüne ok konur. Etiketler birbirine ve çizgilere binmeyecek yönü kendileri arar. */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { nok, carp, top, cik, kat, boy } = A;
  const birim = (a) => kat(1 / (boy(a) || 1), a);
  const f1 = (x) => x.toFixed(1);
  const RAD = Math.PI / 180;

  function Sahne(host, o, iki) {
    const S = { kapsam: o.kapsam || 5, merkez: o.merkez || [0, 0, 0], eksen: o.eksen === undefined ? 4 : o.eksen, x: o.x, y: o.y, kutu: null };
    const ilk = o.bakis || [32, 22];
    let [yat, dik] = ilk;
    let yakin = 1;
    let liste = [];
    let W = 0;
    let H = 0;
    let bek = 0;
    const sar = el('div', 'uz-sar');
    const kutu = el('div', 'uz' + (iki ? ' uz2' : ''));
    kutu.setAttribute('role', 'img');
    kutu.setAttribute('aria-label', (o.aciklama || 'Şekil') + (iki ? '' : '. Ok tuşlarıyla döndürülür.'));
    kutu.innerHTML = '<svg aria-hidden="true"><g></g></svg>';
    const svg = kutu.firstChild;
    const g = svg.firstChild;
    sar.append(kutu);
    host.append(sar);
    S.kutu = kutu;

    // ------------------------------------------------------------ izdüşüm: [ekran x, ekran y, derinlik]
    let P;
    let olcek = 1;
    function kur() {
      if (iki) {
        const [x0, x1] = S.x;
        const [y0, y1] = S.y;
        olcek = Math.min(W / (x1 - x0), H / (y1 - y0));
        const ox = W / 2 - (olcek * (x0 + x1)) / 2;
        const oy = H / 2 + (olcek * (y0 + y1)) / 2;
        P = (p) => [ox + olcek * p[0], oy - olcek * p[1], 0];
        S.ters = (x, y) => [(x - ox) / olcek, (oy - y) / olcek];
        return;
      }
      const a = yat * RAD;
      const b = dik * RAD;
      const sag = [-Math.sin(a), Math.cos(a), 0];
      const yuk = [-Math.sin(b) * Math.cos(a), -Math.sin(b) * Math.sin(a), Math.cos(b)];
      const bana = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
      olcek = ((Math.min(W, H * 1.15) * 0.47) / S.kapsam) * yakin;
      P = (p) => {
        const q = cik(p, S.merkez);
        return [W / 2 + olcek * nok(q, sag), H / 2 - olcek * nok(q, yuk), nok(q, bana)];
      };
    }

    // ------------------------------------------------------------ nesneleri çizgi ve yüzeylere çevir
    function uret() {
      const ilkel = []; // {d: derinlik, s: svg}
      const etk = [];
      const dolu = []; // etiketlerin kaçacağı ekran noktaları
      const yuzlu = !iki && liste.some((n) => n && ['cokgen', 'duzlem', 'yuzey'].includes(n.t));
      const say = (a, b, w) => {
        const n = Math.max(1, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 7));
        for (let i = 0; i <= n; i++) dolu.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, w || 1]);
      };
      const cizgi = (a, b, cls, on) => {
        const n = yuzlu && !/kesik/.test(cls) ? 10 : 1;
        for (let i = 0; i < n; i++) {
          const p = P(top(a, kat(i / n, cik(b, a))));
          const q = P(top(a, kat((i + 1) / n, cik(b, a))));
          ilkel.push({ d: (p[2] + q[2]) / 2 + (on || 0.01), s: `<path class="uz-c ${cls}" d="M${f1(p[0])},${f1(p[1])}L${f1(q[0])},${f1(q[1])}"/>` });
        }
      };
      const kirik = (ps, cls) => {
        const e = ps.map(P);
        const d = e.reduce((t, x) => t + x[2], 0) / e.length;
        ilkel.push({ d: d + 0.01, s: `<path class="uz-c ${cls}" d="M${e.map((x) => f1(x[0]) + ',' + f1(x[1])).join('L')}"/>` });
        for (let i = 1; i < e.length; i++) say(e[i - 1], e[i]);
      };
      const yuz = (ps, cls, don) => {
        const e = ps.map(P);
        const d = e.reduce((t, x) => t + x[2], 0) / e.length;
        ilkel.push({ d, s: `<path class="uz-y ${cls}" style="fill-opacity:${don}" d="M${e.map((x) => f1(x[0]) + ',' + f1(x[1])).join('L')}Z"/>` });
      };
      const ok = (a, u, cls, n) => {
        const b = top(a, u);
        const p = P(a);
        const q = P(b);
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const r = `r-${n.renk || 'mavi'}`;
        if (L < 5) {
          if (boy(u) > 1e-9) ilkel.push({ d: q[2] + 0.05, s: `<g class="${r}"><circle class="uz-c" cx="${f1(q[0])}" cy="${f1(q[1])}" r="7"/><circle class="uz-n" cx="${f1(q[0])}" cy="${f1(q[1])}" r="2.6"/></g>` });
          return [p, q, L];
        }
        const h = Math.min(12, L * 0.5);
        const ux = (q[0] - p[0]) / L;
        const uy = (q[1] - p[1]) / L;
        cizgi(a, top(a, kat(1 - (h * 0.8) / L, u)), `${r} ${cls}`, 0.03);
        const m = [q[0] - ux * h, q[1] - uy * h];
        const w = h * 0.42;
        ilkel.push({ d: q[2] + 0.05, s: `<path class="uz-ok ${r}" d="M${f1(q[0])},${f1(q[1])}L${f1(m[0] - uy * w)},${f1(m[1] + ux * w)}L${f1(m[0] + uy * w)},${f1(m[1] - ux * w)}Z"/>` });
        say(p, q, 1.5);
        return [p, q, L];
      };
      const yaz = (p, ad, renk, yon, cls) => ad && etk.push({ p, ad, renk, yon, cls });

      // eksenler ve ızgara
      if (iki) {
        const [x0, x1] = S.x;
        const [y0, y1] = S.y;
        const ad = olcek < 17 ? 2 : 1;
        for (let x = Math.ceil(x0); x <= x1; x++) if (x % ad === 0) ilkel.push({ d: -9, s: `<path class="uz-iz" d="M${f1(P([x, y0])[0])},${f1(P([x, y0])[1])}V${f1(P([x, y1])[1])}"/>` });
        for (let y = Math.ceil(y0); y <= y1; y++) if (y % ad === 0) ilkel.push({ d: -9, s: `<path class="uz-iz" d="M${f1(P([x0, y])[0])},${f1(P([x0, y])[1])}H${f1(P([x1, y])[0])}"/>` });
        const s = P([0, 0]);
        ilkel.push({ d: -8, s: `<path class="uz-ek" d="M${f1(P([x0, 0])[0])},${f1(s[1])}H${f1(P([x1, 0])[0])}M${f1(s[0])},${f1(P([0, y0])[1])}V${f1(P([0, y1])[1])}"/>` });
        const sayi = (x, y, t, c) => ilkel.push({ d: -7, s: `<text class="uz-s ${c || ''}" x="${f1(x)}" y="${f1(y)}">${t}</text>` });
        const at = olcek < 17 ? 4 : olcek < 30 ? 2 : 1;
        for (let x = Math.ceil(x0) + 1; x < x1; x++) if (x && x % at === 0) sayi(P([x, 0])[0], s[1] + 11, A.say(x));
        for (let y = Math.ceil(y0) + 1; y < y1; y++) if (y && y % at === 0) sayi(s[0] - 11, P([0, y])[1], A.say(y));
        sayi(P([x1, 0])[0] - 8, s[1] - 12, (o.adlar || 'xy')[0], 'uz-ea');
        sayi(s[0] + 12, P([0, y1])[1] + 10, (o.adlar || 'xy')[1], 'uz-ea');
      } else if (S.eksen) {
        const L = Array.isArray(S.eksen) ? S.eksen : [S.eksen, S.eksen, S.eksen];
        const eksi = o.eksi || 0;
        if (o.izgara !== false) {
          for (let i = -eksi; i <= Math.max(L[0], L[1]); i++) {
            if (i <= L[0]) kirik2([i, -eksi, 0], [i, L[1], 0]);
            if (i <= L[1]) kirik2([-eksi, i, 0], [L[0], i, 0]);
          }
        }
        ['x', 'y', 'z'].forEach((ad, i) => {
          const e = [0, 0, 0];
          e[i] = 1;
          const uc = kat(L[i] + 0.6, e);
          if (eksi) cizgi(kat(-eksi, e), [0, 0, 0], 'r-eksen kesik ince', 0.005);
          ok([0, 0, 0], uc, 'ince', { renk: 'eksen' });
          const q = P(uc);
          const s = P([0, 0, 0]);
          const l = Math.hypot(q[0] - s[0], q[1] - s[1]);
          if (l > 12) yaz(uc, ad, 'eksen', [(q[0] - s[0]) / l, (q[1] - s[1]) / l], 'uz-ea');
          if (o.cetvel !== false && l > 40) {
            const px = l / (L[i] + 0.6);
            const ad2 = px < 11 ? 5 : px < 20 ? 2 : 1;
            for (let k = ad2; k <= L[i]; k += ad2) {
              const t = P(kat(k, e));
              const nx = i === 2 ? -10 : (-(q[1] - s[1]) / l) * (i ? -10 : 10);
              const ny = i === 2 ? 0 : (((q[0] - s[0]) / l) * (i ? -10 : 10)) || 10;
              ilkel.push({ d: t[2], s: `<circle class="uz-t" cx="${f1(t[0])}" cy="${f1(t[1])}" r="1.6"/><text class="uz-s" x="${f1(t[0] + nx)}" y="${f1(t[1] + Math.abs(ny))}">${k}</text>` });
            }
          }
        });
      }
      function kirik2(a, b) {
        const p = P(a);
        const q = P(b);
        ilkel.push({ d: -1e6, s: `<path class="uz-iz" d="M${f1(p[0])},${f1(p[1])}L${f1(q[0])},${f1(q[1])}"/>` });
      }

      const sifir = iki ? [0, 0] : [0, 0, 0];
      liste.forEach((n, no) => {
        if (!n) return;
        const r = `r-${n.renk || 'mavi'}`;
        const cls = `${r}${n.kesik ? ' kesik' : ''}${n.ince ? ' ince' : ''}`;
        if (n.t === 'nokta') {
          const p = P(n.p);
          if (n.izdus && !iki) {
            const [x, y, z] = n.p;
            const k = (a, b) => cizgi(a, b, 'r-gri kesik ince');
            k([x, 0, 0], [x, y, 0]);
            k([0, y, 0], [x, y, 0]);
            k([x, y, 0], [x, y, z]);
            k([0, 0, z], [x, y, z]);
          }
          ilkel.push({ d: p[2] + 0.1, s: `<circle class="uz-n ${r}" cx="${f1(p[0])}" cy="${f1(p[1])}" r="${n.r || 5}"/>` });
          dolu.push([p[0], p[1], 3]);
          yaz(n.p, n.ad, n.renk, n.yon);
        } else if (n.t === 'vektor') {
          const a = n.a || sifir;
          const [p, q, L] = ok(a, n.u, cls, n);
          if (n.tut) ilkel.push({ d: 1e6, s: `<circle class="uz-tut ${r}" data-tut="${no}" cx="${f1(q[0])}" cy="${f1(q[1])}" r="13"/>` });
          if (n.ad) yaz(n.orta ? top(a, kat(0.5, n.u)) : top(a, n.u), n.ad, n.renk || 'mavi', n.yon || (L > 4 && !n.orta ? [(q[0] - p[0]) / L, (q[1] - p[1]) / L] : null));
        } else if (n.t === 'cizgi') kirik(n.kapali ? [...n.p, n.p[0]] : n.p, cls);
        else if (n.t === 'dogru') {
          const s = n.s || [-3, 3];
          cizgi(top(n.a, kat(s[0], n.v)), top(n.a, kat(s[1], n.v)), cls);
          say(P(top(n.a, kat(s[0], n.v))), P(top(n.a, kat(s[1], n.v))));
          if (n.ad) yaz(top(n.a, kat(s[1], n.v)), n.ad, n.renk || 'mavi');
        } else if (n.t === 'duzlem') {
          let u = n.u;
          let v = n.v;
          if (n.n) {
            const e = birim(n.n);
            u = birim(carp(Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e));
            v = carp(e, u);
          } else {
            const e = birim(carp(u, v));
            u = birim(u);
            v = carp(e, u);
          }
          const b = (n.boy || 6) / 2;
          const k = 6; // küçük parçalar: öbür nesnelerle ön-arka sırası doğru çıksın
          const nk = (i, j) => top(n.p, top(kat(b * ((2 * i) / k - 1), u), kat(b * ((2 * j) / k - 1), v)));
          for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) yuz([nk(i, j), nk(i + 1, j), nk(i + 1, j + 1), nk(i, j + 1)], r + ' tel', n.donuk || 0.16);
          if (n.ad) yaz(nk(k, k), n.ad, n.renk || 'mavi');
        } else if (n.t === 'cokgen') yuz(n.p, r, n.donuk == null ? 0.2 : n.donuk);
        else if (n.t === 'egri') {
          const [s0, s1] = n.s || [0, 2 * Math.PI];
          const m = n.n || 120;
          const adim = yuzlu ? 4 : m;
          let ps = [];
          for (let i = 0; i <= m; i++) {
            ps.push(n.f(s0 + ((s1 - s0) * i) / m));
            if (ps.length > adim) {
              kirik(ps, cls);
              ps = [ps[ps.length - 1]];
            }
          }
          if (ps.length > 1) kirik(ps, cls);
        } else if (n.t === 'yuzey') {
          const ns = n.ns || 20;
          const nq = n.nq || 20;
          const nk = [];
          for (let i = 0; i <= ns; i++) for (let j = 0; j <= nq; j++) nk.push(n.f(n.s[0] + ((n.s[1] - n.s[0]) * i) / ns, n.q[0] + ((n.q[1] - n.q[0]) * j) / nq));
          const N = (i, j) => nk[i * (nq + 1) + j];
          for (let i = 0; i < ns; i++) for (let j = 0; j < nq; j++) yuz([N(i, j), N(i + 1, j), N(i + 1, j + 1), N(i, j + 1)], r + ' tel', n.dolu === false ? 0 : n.donuk || 0.1);
        } else if (n.t === 'aci' || n.t === 'dik') {
          const a = n.a || sifir;
          const u = birim(n.u);
          const w = birim(n.v);
          const R = n.r || 1;
          if (n.t === 'dik') return kirik([top(a, kat(R, u)), top(a, kat(R, top(u, w))), top(a, kat(R, w))], cls + ' ince');
          const c = Math.max(-1, Math.min(1, nok(u, w)));
          const t = Math.acos(c);
          let d = cik(w, kat(c, u)); // u'ya dik birim yön
          if (boy(d) < 1e-6) d = iki ? [-u[1], u[0]] : carp(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
          d = birim(d);
          const ps = [];
          for (let i = 0; i <= 24; i++) ps.push(top(a, top(kat(R * Math.cos((t * i) / 24), u), kat(R * Math.sin((t * i) / 24), d))));
          kirik(ps, cls + ' ince');
          if (n.ad) {
            const o1 = P(a);
            const m = P(ps[12]);
            const l = Math.hypot(m[0] - o1[0], m[1] - o1[1]) || 1;
            yaz(ps[12], n.ad, n.renk || 'mavi', [(m[0] - o1[0]) / l, (m[1] - o1[1]) / l]);
          }
        } else if (n.t === 'etiket') yaz(n.p, n.ad, n.renk, n.yon);
      });
      return { ilkel, etk, dolu };
    }

    // ------------------------------------------------------------ etiketleri boş yere koy
    function yerlestir(etk, dolu) {
      const kutular = [];
      let o1 = '';
      etk.forEach((e) => {
        const [x, y] = P(e.p);
        const n = e.ad.replace(/~/g, '').length;
        const w = n * 8 + 6;
        const h = 18;
        let iyi = null;
        for (const uz of [6, 14, 24])
          for (let k = 0; k < 16; k++) {
            const a = (k * Math.PI) / 8;
            const dx = Math.cos(a);
            const dy = Math.sin(a);
            const cx = x + dx * (uz + w / 2);
            const cy = y + dy * (uz + h / 2);
            const b = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
            let c = uz * 0.12;
            if (e.yon) c += 2.5 * (1 - (dx * e.yon[0] + dy * e.yon[1]) / (Math.hypot(...e.yon) || 1));
            for (const q of dolu) if (q[0] > b[0] - 2 && q[0] < b[2] + 2 && q[1] > b[1] && q[1] < b[3]) c += 3 * q[2];
            for (const q of kutular) if (q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]) c += 60;
            if (b[0] < 2 || b[1] < 2 || b[2] > W - 2 || b[3] > H - 2) c += 80;
            if (!iyi || c < iyi.c) iyi = { c, cx, cy, b };
          }
        kutular.push(iyi.b);
        o1 += `<g class="uz-e r-${e.renk || 'gri'} ${e.cls || ''}"><text x="${f1(iyi.cx)}" y="${f1(iyi.cy)}" data-ok="${[...e.ad].reduce((t, c, i, z) => (c === '~' ? [...t, i - z.slice(0, i).filter((q) => q === '~').length] : t), []).join(',')}">${V.esc(e.ad.replace(/~/g, ''))}</text></g>`;
      });
      return o1;
    }
    function oklar() {
      g.querySelectorAll('text[data-ok]').forEach((t) => {
        if (!t.dataset.ok) return;
        t.dataset.ok.split(',').forEach((i) => {
          try {
            const b = t.getExtentOfChar(+i);
            const y = b.y + 3.2;
            const x0 = b.x + 1;
            const x1 = b.x + b.width + 1.5;
            t.insertAdjacentHTML('afterend', `<path class="uz-vo" d="M${f1(x0)},${f1(y)}H${f1(x1)}m-3,-2.4l3,2.4l-3,2.4"/>`);
          } catch (e) {
            /* sahne henüz görünmüyor */
          }
        });
      });
    }

    function boya() {
      bek = 0;
      if (!W) return;
      kur();
      const { ilkel, etk, dolu } = uret();
      ilkel.forEach((x, i) => (x.i = i));
      ilkel.sort((a, b) => a.d - b.d || a.i - b.i);
      g.innerHTML = ilkel.map((x) => x.s).join('') + yerlestir(etk, dolu);
      oklar();
    }
    const iste = () => bek || (bek = requestAnimationFrame(boya));
    function olc() {
      const w = kutu.clientWidth;
      if (!w) return;
      W = w;
      H = Math.round(Math.min(o.enCok || 440, W * (o.oran || (iki ? (S.y[1] - S.y[0]) / (S.x[1] - S.x[0]) : 0.78))));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('height', H);
      boya();
    }
    if (window.ResizeObserver) new ResizeObserver(() => kutu.clientWidth !== W && olc()).observe(kutu);
    S.ciz = (l) => {
      liste = l;
      if (W) boya();
      else olc();
    };
    S.yenile = () => (W ? boya() : olc());
    S.aciklama = (t) => kutu.setAttribute('aria-label', t + (iki ? '' : '. Ok tuşlarıyla döndürülür.'));

    // ------------------------------------------------------------ etkileşim
    if (iki) {
      let ak = null;
      kutu.addEventListener('pointerdown', (e) => {
        const t = e.target.closest && e.target.closest('[data-tut]');
        if (!t) return;
        ak = +t.dataset.tut;
        kutu.setPointerCapture(e.pointerId);
        kutu.classList.add('tutuyor');
        e.preventDefault();
      });
      kutu.addEventListener('pointermove', (e) => {
        if (ak == null || !liste[ak] || !liste[ak].tut) return;
        const b = svg.getBoundingClientRect();
        liste[ak].tut(S.ters(((e.clientX - b.left) * W) / b.width, ((e.clientY - b.top) * H) / b.height));
      });
      const birak = () => {
        ak = null;
        kutu.classList.remove('tutuyor');
      };
      kutu.addEventListener('pointerup', birak);
      kutu.addEventListener('pointercancel', birak);
      return S;
    }
    kutu.tabIndex = 0;
    let son = null;
    let anim = 0;
    const sinir = () => (dik = Math.max(-89.9, Math.min(89.9, dik)));
    kutu.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(anim);
      son = [e.clientX, e.clientY];
      kutu.setPointerCapture(e.pointerId);
      kutu.classList.add('tutuyor');
    });
    kutu.addEventListener('pointermove', (e) => {
      if (!son) return;
      yat -= (e.clientX - son[0]) * 0.5;
      if (e.pointerType !== 'touch') dik += (e.clientY - son[1]) * 0.5;
      sinir();
      son = [e.clientX, e.clientY];
      iste();
    });
    const birak = () => {
      son = null;
      kutu.classList.remove('tutuyor');
    };
    kutu.addEventListener('pointerup', birak);
    kutu.addEventListener('pointercancel', birak);
    kutu.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = { ArrowLeft: () => (yat += 6), ArrowRight: () => (yat -= 6), ArrowUp: () => (dik += 6), ArrowDown: () => (dik -= 6), '+': () => (yakin = Math.min(3, yakin * 1.15)), '-': () => (yakin = Math.max(0.4, yakin / 1.15)), 0: () => ((yakin = 1), ([yat, dik] = ilk)) }[e.key];
      if (!k) return;
      k();
      sinir();
      e.preventDefault();
      e.stopPropagation();
      iste();
    });
    S.bak = (y, d) => {
      cancelAnimationFrame(anim);
      const [y0, d0] = [yat, dik];
      const fark = ((((y - y0) % 360) + 540) % 360) - 180;
      if (A.azalt()) {
        [yat, dik] = [y, d];
        sinir();
        return boya();
      }
      const t0 = performance.now();
      const adim = (t) => {
        const s = Math.max(0, Math.min(1, (t - t0) / 450));
        const k = s * s * (3 - 2 * s);
        yat = y0 + fark * k;
        dik = d0 + (d - d0) * k;
        sinir();
        boya();
        if (s < 1) anim = requestAnimationFrame(adim);
      };
      anim = requestAnimationFrame(adim);
    };
    if (o.dugmeler !== false) {
      const c = el('div', 'uz-cubuk');
      c.setAttribute('role', 'group');
      c.setAttribute('aria-label', 'Görünüş');
      const d = (t, ad, fn) => {
        const b = el('button', 'uz-b', t);
        b.type = 'button';
        b.title = ad;
        b.setAttribute('aria-label', ad);
        b.onclick = fn;
        c.append(b);
      };
      d('Eğik', 'Eğik görünüş', () => S.bak(...ilk));
      d('Üstten', 'z ekseninden aşağı bak', () => S.bak(0, 89.9));
      d('Önden', 'x ekseninden bak', () => S.bak(0, 0));
      d('Yandan', 'y ekseninden bak', () => S.bak(90, 0));
      d('−', 'Uzaklaştır', () => ((yakin = Math.max(0.4, yakin / 1.2)), boya()));
      d('+', 'Yakınlaştır', () => ((yakin = Math.min(3, yakin * 1.2)), boya()));
      c.append(el('span', 'uz-ip', 'Döndürmek için sürükle'));
      sar.append(c);
    }
    return S;
  }
  V.Uzay = (host, o) => Sahne(host, o || {}, false);
  V.Duzlem = (host, o) => Sahne(host, o || {}, true);
})();

/* Konu 1 arayüzleri: noktaKur, kureKare, bilesim, skalerIzdusum, dogrultuKos, determinant, vektorelUzay, hacimUzay */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, par, kok, m, nok, carp, top, kat, boy } = A;
  const isa = (x) => (x < 0 ? '− ' + say(-x) : '+ ' + say(x));
  const topla = (a) => a.map((x, i) => (i ? isa(x) : say(x))).join(' ');
  const uzunluk = (a) => {
    const k = nok(a, a);
    const s = kok(k);
    return /√/.test(s) ? `${s} ≈ ${say(Math.sqrt(k))}` : s;
  };
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };

  const kats = (x) => (x === 1 ? '' : x === -1 ? '−' : say(x));

  // ================================================================ 1) uzayda nokta
  V.reg.noktaKur = function (host) {
    const c = A.kart(host, 'Uzayda bir noktanın koordinatları');
    const s = [3, 4, 2];
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.4, merkez: [1.1, 1.1, 1.5], eksen: 5, eksi: 4 });
    const kay = satir(c, 'ak-kaylar uc');
    const K = ['x (apsis)', 'y (ordinat)', 'z (kot)'].map((ad, i) =>
      A.kaydir(kay, ad, { min: -4, max: 5, val: s[i] }, (v) => {
        s[i] = v;
        ciz(i);
      })
    );
    const r = satir(c);
    const git = (a, ne) => {
      a.forEach((v, i) => {
        s[i] = v;
        K[i].set(v);
      });
      ciz(-1, ne);
    };
    A.dugme(r, 'P(3, 4, 2)', () => git([3, 4, 2]));
    A.dugme(r, 'xy düzlemine indir (z = 0)', () => git([s[0], s[1], 0]), 'primary-soft');
    A.dugme(r, 'z eksenine taşı (x = y = 0)', () => git([0, 0, s[2]]), 'primary-soft');
    function ciz(i, ne) {
      const [x, y, z] = s;
      const Q = [x, y, 0];
      S.ciz([
        { t: 'vektor', u: [x, 0, 0], renk: 'mavi' },
        { t: 'vektor', a: [x, 0, 0], u: [0, y, 0], renk: 'yesil' },
        { t: 'vektor', a: Q, u: [0, 0, z], renk: 'turuncu' },
        { t: 'cizgi', p: [[0, 0, 0], Q], renk: 'gri', kesik: true, ince: true },
        z ? { t: 'nokta', p: Q, r: 3.5, renk: 'gri', ad: `Q${vek(Q)}` } : null,
        { t: 'nokta', p: s, renk: 'kirmizi', ad: `P${vek(s)}` },
      ]);
      S.aciklama(`P${vek(s)} noktası`);
      const git1 = (v, eksen, art, eks) => (v ? `${eksen} ekseni boyunca <b>${say(Math.abs(v))}</b> birim ${v > 0 ? art : eks}` : `${eksen} yönünde hiç gitme`);
      const sifir = [x, y, z].filter((v) => !v).length;
      const yer =
        sifir === 3 ? 'Üç koordinat da 0: bu nokta <b>orijindir</b>.' :
        sifir === 2 ? `İki koordinat 0: nokta <b>${x ? 'x' : y ? 'y' : 'z'} ekseninin üstünde</b>.` :
        sifir === 1 ? `${x ? (y ? 'z' : 'y') : 'x'} = 0: nokta <b>${!x ? 'yz' : !y ? 'xz' : 'xy'} düzleminin içinde</b>.` :
        `Hiçbir koordinat 0 değil: nokta hiçbir koordinat düzleminde değil. ${x > 0 && y > 0 && z > 0 ? 'Üçü de artı: <b>birinci bölgede</b>.' : ''}`;
      const d = ['x değişti: nokta yalnız x ekseni doğrultusunda kaydı, y ve z aynı kaldı.', 'y değişti: nokta yalnız y ekseni doğrultusunda kaydı.', 'z değişti: nokta dikey doğrultuda kaydı. xy düzlemindeki izdüşümü Q yerinden oynamadı.'][i];
      sag.innerHTML =
        `<p class="ak-buyuk">P${vek(s)}</p><p>Orijinden başla: ${git1(x, 'x', 'öne', 'arkaya')}, sonra ${git1(y, 'y', 'sağa', 'sola')}, sonra ${git1(z, 'z', 'yukarı', 'aşağı')}.</p><p>${yer}</p>` +
        `<p class="ak-h">Q = ${vek(Q)} : xy düzlemine izdüşüm<br>xy düzlemine uzaklık = |z| = ${say(Math.abs(z))}<br>Orijine uzaklık = √(${s.map((v) => par(v) + '²').join(' + ')}) = ${uzunluk(s)}</p>` +
        (d ? `<p class="ak-not">${d}</p>` : '');
    }
    ciz(-1);
  };

  // ================================================================ 2) tam kareye tamamlama
  const KURE = {
    s11: { ad: 'Soru 1.1', D: -2, E: -4, F: -6, G: -2 },
    s12: { ad: 'Soru 1.2', D: 4, E: -6, F: 2, G: -11 },
    ek2: { ad: 'Ek 2', D: 2, E: -4, F: 6, G: 20 },
  };
  const HARF = ['x', 'y', 'z'];
  const kt = (d, h) => (d ? `${d < 0 ? '−' : '+'} ${say(Math.abs(d))}${h}` : '');
  const tk = (d, h) => (d ? `(${h} ${isa(d / 2)})<sup>2</sup>` : h + '<sup>2</sup>');
  function kareCoz(q) {
    const d = [q.D, q.E, q.F];
    const y = d.map((x) => x / 2);
    const k = y.map((x) => x * x);
    return { d, y, k, r2: -q.G + k[0] + k[1] + k[2], M: y.map((x) => -x || 0) };
  }
  // alan resmi: x² + Dx neden tam kareden (D/2)² eksik
  function alanSvg(D, h) {
    const b = Math.abs(D / 2);
    const X = 130;
    const e = 34 + Math.min(16, b * 5);
    const bs = say(b);
    const t = (x, y, s, c) => `<text x="${x}" y="${y}" class="${c || ''}">${s}</text>`;
    let o = '';
    if (D > 0) {
      const T = X + e;
      o = `<rect class="a1" x="30" y="24" width="${X}" height="${X}"/><rect class="a2" x="${30 + X}" y="24" width="${e}" height="${X}"/><rect class="a2" x="30" y="${24 + X}" width="${X}" height="${e}"/><rect class="a3" x="${30 + X}" y="${24 + X}" width="${e}" height="${e}"/>`;
      o += t(30 + X / 2, 24 + X / 2, h + '²') + t(30 + X + e / 2, 24 + X / 2, bs + h) + t(30 + X / 2, 24 + X + e / 2, bs + h) + t(30 + X + e / 2, 24 + X + e / 2, bs + '²', 'kal');
      o += t(30 + X / 2, 13, h) + t(30 + X + e / 2, 13, bs) + t(16, 24 + X / 2, h) + t(16, 24 + X + e / 2, bs);
      return `<svg viewBox="0 0 ${T + 44} ${T + 34}" class="k1-alan" role="img" aria-label="Alan resmi">${o}</svg>`;
    }
    const i = X + 30 - e;
    o = `<rect class="a1" x="30" y="24" width="${i}" height="${i}"/><rect class="a2 cik" x="${30 + i}" y="24" width="${e}" height="${i}"/><rect class="a2 cik" x="30" y="${24 + i}" width="${i}" height="${e}"/><rect class="a3" x="${30 + i}" y="${24 + i}" width="${e}" height="${e}"/>`;
    o += t(30 + i / 2, 24 + i / 2, `(${h}−${bs})²`) + t(30 + i + e / 2, 24 + i + e / 2, bs + '²', 'kal') + t(30 + (i + e) / 2, 13, h) + t(16, 24 + (i + e) / 2, h) + t(30 + i + e + 12, 24 + i + e / 2, bs);
    return `<svg viewBox="0 0 ${i + e + 54} ${i + e + 34}" class="k1-alan" role="img" aria-label="Alan resmi">${o}</svg>`;
  }
  function kureKareler(q) {
    const z = kareCoz(q);
    const sol0 = HARF.map((h, i) => `${i ? '+ ' : ''}${h}<sup>2</sup>`).join(' ');
    const dogr = HARF.map((h, i) => kt(z.d[i], h)).join(' ');
    const S = [];
    const f = [];
    const it = (msg, ek) => f.push(Object.assign({ msg, sat: S.slice() }, ek));
    S.push([`${sol0} ${dogr} ${isa(q.G)} = 0`, 'verilen denklem']);
    it(`<b>${q.ad}.</b> Merkezi ve yarıçapı okuyabilmek için sol tarafı üç tam kareye çevireceğiz. İlerlemek için › düğmesine bas.`);
    const grup = (i) => `(${HARF[i]}<sup>2</sup> ${kt(z.d[i], HARF[i])})`;
    S.push([`${grup(0)} + ${grup(1)} + ${grup(2)} = ${say(-q.G)}`, 'harfleri grupla, sabiti karşıya geçir']);
    it(`<b>Grupla.</b> x'li terimler bir parantezde, y'liler bir parantezde, z'liler bir parantezde. ${isa(q.G)} karşıya geçerken işareti değişti: ${say(-q.G)}.`);
    const bitti = [0, 0, 0];
    HARF.forEach((h, i) => {
      const b = Math.abs(z.y[i]);
      it(
        `<b>${h} için eksik parça.</b> ${h}'in katsayısı ${say(z.d[i])}. Yarısı ${say(z.y[i])}. Yarısının karesi <b>${say(z.k[i])}</b>. ` +
          (z.d[i] > 0
            ? `Resimde ${h}² karesine ${say(b)} genişliğinde iki şerit eklendi. Büyük karenin tamamlanması için köşedeki ${say(z.k[i])} birimlik parça eksik.`
            : `Resimde ${h} kenarlı kareden ${say(b)} genişliğinde iki şerit çıkarılıyor. Köşe iki kez çıkarılmış oluyor, bu yüzden ${say(z.k[i])} geri eklenir.`),
        { alan: i }
      );
      bitti[i] = 1;
      const g = HARF.map((a, j) => (bitti[j] ? `(${a}<sup>2</sup> ${kt(z.d[j], a)} <mark>+ ${say(z.k[j])}</mark>)` : grup(j))).join(' + ');
      S.push([`${g} = ${say(-q.G)} ${z.k.filter((_, j) => bitti[j]).map((k) => `<mark>+ ${say(k)}</mark>`).join(' ')}`, `iki tarafa da ${say(z.k[i])} ekle`]);
      it(`<b>İki tarafa da ${say(z.k[i])} ekle.</b> Yalnız sola eklersen eşitlik bozulur. ${h}<sup>2</sup> ${kt(z.d[i], h)} + ${say(z.k[i])} artık tam kare: ${tk(z.d[i], h)}.`, { alan: i });
    });
    S.push([`${HARF.map((h, i) => tk(z.d[i], h)).join(' + ')} = ${say(z.r2)}`, 'tam kareleri yaz, sağ tarafı topla']);
    it(`<b>Tam kareleri yaz.</b> Sağ taraf: ${say(-q.G)} + ${z.k.map((k) => say(k)).join(' + ')} = ${say(z.r2)}.`);
    if (z.r2 > 0) it(`<b>Oku.</b> Parantez içindeki sayının <b>ters işaretlisi</b> merkezin koordinatıdır: M${vek(z.M)}. Sağ taraf r² = ${say(z.r2)}, buradan r = ${uzunluk([Math.sqrt(z.r2)])}.`, { kure: 1 });
    else it(`<b>Dur: sağ taraf eksi.</b> Solda üç kare toplanıyor ve kare hiçbir zaman eksi olmaz. Toplamları ${say(z.r2)} edemez. Bu denklemi sağlayan <b>hiçbir nokta yoktur</b>, denklem küre göstermez.`, { bos: 1 });
    return f;
  }
  V.reg.kureKare = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(KURE).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k1-kare',
      render(f, sure, P) {
        const q = KURE[P.view];
        const z = kareCoz(q);
        const dar = P.stage.clientWidth < 560;
        P.stage.innerHTML =
          `<div class="k1-kg"><ol class="k1-sat">${f.sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('')}</ol><div class="k1-yan"></div></div>`;
        const yan = P.stage.querySelector('.k1-yan');
        if (f.alan != null) yan.innerHTML = alanSvg(z.d[f.alan], HARF[f.alan]);
        else if (f.kure) {
          const r = Math.sqrt(z.r2);
          const e = z.M.map((x) => Math.max(x, 0) + r + 1);
          const S = V.Uzay(yan, { kapsam: r * 1.75, merkez: kat(0.75, z.M), eksen: e.map(Math.ceil), eksi: 2, dugmeler: !dar, izgara: false, enCok: 300, oran: 0.95, aciklama: `Merkezi M${vek(z.M)}, yarıçapı ${say(r)} olan küre` });
          S.ciz([
            { t: 'yuzey', renk: 'mavi', donuk: 0.05, ns: 16, nq: 24, s: [0, Math.PI], q: [0, 2 * Math.PI], f: (a, b) => [z.M[0] + r * Math.sin(a) * Math.cos(b), z.M[1] + r * Math.sin(a) * Math.sin(b), z.M[2] + r * Math.cos(a)] },
            { t: 'nokta', p: z.M, renk: 'kirmizi', ad: 'M' + vek(z.M) },
            { t: 'vektor', a: z.M, u: [0, r, 0], renk: 'turuncu', ad: 'r = ' + say(r), orta: true },
          ]);
        } else if (f.bos) yan.innerHTML = '<p class="ak-hukum ko">Küre değil</p><p>Yarıçap için √(−6) gerekirdi. Böyle bir gerçel sayı yok.</p>';
        else yan.innerHTML = `<p class="k1-kural">${HARF.map((h, i) => `${h}: katsayı ${say(z.d[i])} → yarısı ${say(z.y[i])} → karesi ${say(z.k[i])}`).join('<br>')}</p>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(kureKareler(KURE[k]));
    };
    P.load(kureKareler(KURE.s11));
  };
  function okuma() {
    return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
  }

  // ================================================================ 3) lineer bileşim, germe, taban
  const CIFT = {
    s15: { ad: 'Soru 1.5', u: [4, -3], v: [-3, 4], x: [1, 8] },
    s14: { ad: 'Soru 1.4', u: [-6, 9], v: [4, -6], x: [5, 5] },
    ij: { ad: 'i ve j', u: [1, 0], v: [0, 1], x: [4, 3] },
  };
  V.reg.bilesim = function (host) {
    const c = A.kart(host, 'İki vektörün lineer bileşimi');
    let k = 's15';
    let a = 1;
    let b = 1;
    let hedef = CIFT[k].x.slice();
    const sec = A.secim(c, 'Vektör çifti', Object.entries(CIFT).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      hedef = CIFT[k].x.slice();
      a = b = 1;
      ka.set(1);
      kb.set(1);
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-11, 11], y: [-10, 10], enCok: 420 });
    const kay = satir(c, 'ak-kaylar');
    const ka = A.kaydir(kay, 'α (~u kaç kez?)'.replace('~u', '<span class="vk">u</span>'), { min: -4, max: 6, step: 0.5, val: 1 }, (v) => ((a = v), ciz()));
    const kb = A.kaydir(kay, 'β (~v kaç kez?)'.replace('~v', '<span class="vk">v</span>'), { min: -4, max: 6, step: 0.5, val: 1 }, (v) => ((b = v), ciz()));
    const r = satir(c);
    A.dugme(r, 'Hedefe ulaşan α, β değerlerini göster', () => {
      const { u, v } = CIFT[k];
      const d = u[0] * v[1] - u[1] * v[0];
      if (!d) return ciz('yok');
      a = (hedef[0] * v[1] - hedef[1] * v[0]) / d;
      b = (u[0] * hedef[1] - u[1] * hedef[0]) / d;
      ka.set(a);
      kb.set(b);
      ciz('coz');
    }, 'primary-soft');
    A.dugme(r, 'Yeni hedef', () => {
      const { u, v } = CIFT[k];
      const [p, q] = [Math.floor(Math.random() * 5) - 2, Math.floor(Math.random() * 5) - 2];
      hedef = k === 's14' ? [Math.floor(Math.random() * 9) + 1, Math.floor(Math.random() * 7) + 1] : top(kat(p, u), kat(q || 1, v));
      if (Math.abs(hedef[0]) > 10 || Math.abs(hedef[1]) > 9) hedef = CIFT[k].x.slice();
      ciz();
    });
    function ciz(ne) {
      const { u, v } = CIFT[k];
      const d = u[0] * v[1] - u[1] * v[0];
      const au = kat(a, u);
      const bv = kat(b, v);
      const w = top(au, bv);
      const tam = Math.hypot(w[0] - hedef[0], w[1] - hedef[1]) < 1e-9;
      D.ciz([
        d ? null : { t: 'dogru', a: [0, 0], v: [2, -3], s: [-3.4, 3.4], renk: 'kirmizi', kesik: true, ince: true },
        { t: 'vektor', u: au, renk: 'mavi', ad: `${kats(a)}~u` },
        { t: 'vektor', a: au, u: bv, renk: 'yesil', ad: `${kats(b)}~v`, orta: true },
        { t: 'vektor', u: w, renk: 'turuncu' },
        { t: 'nokta', p: hedef, renk: 'kirmizi', ad: 'hedef ' + vek(hedef), r: 6 },
      ]);
      D.aciklama(`u=${vek(u)}, v=${vek(v)}, bileşim ${vek(w)}`);
      let y =
        `<p class="ak-h">${m('α~u + β~v')} = ${say(a)}·${vek(u)} + ${par(b)}·${vek(v)}<br>= ${vek(au)} + ${vek(bv)}<br>= <b>${vek(w)}</b></p>`;
      if (tam) y += `<p class="ak-hukum iyi">Hedefe ulaştın</p>`;
      if (d) {
        y += `<p>Bu iki vektör farklı doğrultuda (determinant ${say(d)}, sıfır değil). α ile bir doğrultuda, β ile öbür doğrultuda gidersin. <b>Düzlemdeki her noktaya</b> ulaşılır: çift ${m('R^2')}'yi gerer ve tabandır.</p>`;
        if (ne === 'coz') y += `<p class="ak-not">Hedef için tek bir çift var: α = ${say(a)}, β = ${say(b)}. Taban olmak bu demektir: her vektör <b>tek biçimde</b> yazılır.</p>`;
        else if (!tam) y += `<p>Turuncu okun ucunu kırmızı noktaya getirmeye çalış.</p>`;
      } else {
        const s = Math.abs(w[0]) + Math.abs(w[1]) < 1e-9 && (a || b);
        y += `<p>${m('~v = −(2/3)~u')}: ikisi aynı doğru üzerinde. α ve β ne olursa olsun turuncu ok kesik kırmızı doğrudan <b>çıkamaz</b>. Çift ${m('R^2')}'yi germez.</p>`;
        if (s) y += `<p class="ak-not">α = ${say(a)}, β = ${say(b)} ile sonuç (0, 0) oldu, ama katsayılar sıfır değil. <b>Lineer bağımlılığın tanımı tam olarak budur.</b></p>`;
        else if (ne === 'yok') y += `<p class="ak-not">Hedef ${vek(hedef)} bu doğrunun üzerinde değil. Ona ulaşan α, β <b>yoktur</b>.</p>`;
        else y += `<p>α = 2, β = 3 dene: sonuç ne oluyor?</p>`;
      }
      sag.innerHTML = y;
    }
    sec(k);
    ciz();
  };

  // ================================================================ 4) skaler çarpım, açı, izdüşüm
  V.reg.skalerIzdusum = function (host) {
    const c = A.kart(host, 'Skaler çarpım, açı ve izdüşüm');
    const s = { u: [2, 4], v: [6, 1] };
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-7, 7], y: [-5, 6], enCok: 420 });
    const kay = satir(c, 'ak-kaylar dort');
    const K = {};
    ['u', 'v'].forEach((n) =>
      [0, 1].forEach((i) => {
        K[n + i] = A.kaydir(kay, m(`~${n} ${i ? 'dikey' : 'yatay'}`), { min: i ? -5 : -6, max: i ? 5 : 6, val: s[n][i] }, (x) => {
          s[n][i] = x;
          ciz();
        });
      })
    );
    const koy = (u, v, not) => {
      s.u = u;
      s.v = v;
      ['u', 'v'].forEach((n) => [0, 1].forEach((i) => K[n + i].set(s[n][i])));
      ciz(not);
    };
    const r = satir(c);
    A.dugme(r, 'Soru 1.6: dik', () => koy([1, 2], [4, -2]));
    A.dugme(r, 'Soru 1.7: 45°', () => koy([1, 1], [1, 0]));
    A.dugme(r, 'Geniş açı', () => koy([-3, 3], [5, 1]));
    A.dugme(r, 'v yerine 2v', () => {
      if (Math.abs(s.v[0]) > 3 || Math.abs(s.v[1]) > 2) return koy([2, 4], [6, 1], 'Bu vektörün iki katı ekrana sığmaz. Başlangıç vektörlerine dönüldü; önce v\'yi küçült.');
      koy(s.u, kat(2, s.v), 'v iki katına çıktı. Skaler çarpım da iki katına çıktı, ama <b>açı ve izdüşüm vektörü değişmedi</b>: izdüşüm yalnız v\'nin doğrultusuna bağlıdır.');
    });
    const sikis = (p) => [Math.max(-6, Math.min(6, Math.round(p[0]))), Math.max(-5, Math.min(5, Math.round(p[1])))];
    const tut = (n) => (p) => {
      const q = sikis(p);
      if (q[0] === s[n][0] && q[1] === s[n][1]) return;
      s[n] = q;
      [0, 1].forEach((i) => K[n + i].set(q[i]));
      ciz();
    };
    function ciz(not) {
      const { u, v } = s;
      const uv = nok(u, v);
      const bu = boy(u);
      const bv = boy(v);
      const var2 = bu > 0 && bv > 0;
      const iz = bv ? kat(uv / (bv * bv), v) : [0, 0];
      const dik = var2 && uv === 0;
      const kos = var2 ? Math.max(-1, Math.min(1, uv / (bu * bv))) : 0;
      const der = (Math.acos(kos) * 180) / Math.PI;
      const birimV = bv ? kat(1 / bv, v) : [1, 0];
      D.ciz([
        bv ? { t: 'dogru', a: [0, 0], v: birimV, s: [-9, 9], renk: 'gri', kesik: true, ince: true } : null,
        var2 && !dik ? { t: 'cizgi', p: [u, iz], renk: 'gri', kesik: true } : null,
        var2 && !dik && boy(A.cik(u, iz)) > 0.6 ? { t: 'dik', a: iz, u: kat(uv > 0 ? -1 : 1, birimV), v: A.cik(u, iz), r: 0.35, renk: 'gri' } : null,
        dik ? { t: 'dik', u, v, r: 0.5, renk: 'kirmizi' } : var2 && der > 1 ? { t: 'aci', u, v, r: 0.95, renk: 'mor', ad: 'θ' } : null,
        { t: 'vektor', u: v, renk: 'yesil', ad: '~v', tut: tut('v') },
        var2 && !dik ? { t: 'vektor', u: iz, renk: 'turuncu', ad: 'izdüşüm' } : null,
        { t: 'vektor', u, renk: 'mavi', ad: '~u', tut: tut('u') },
      ]);
      D.aciklama(`u=${vek(u)}, v=${vek(v)}, skaler çarpım ${say(uv)}`);
      if (!var2) {
        sag.innerHTML = `<p class="ak-hukum">${m('~u · ~v')} = 0</p><p>Vektörlerden biri <b>sıfır vektörü</b>. Doğrultusu olmadığı için açı tanımsızdır, izdüşüm hesabı da yapılamaz ya da sıfırdır.</p>`;
        return;
      }
      sag.innerHTML =
        `<p class="ak-hukum ${uv > 0 ? 'iyi' : uv < 0 ? 'ko' : 'orta'}">${uv > 0 ? 'Artı: açı dar' : uv < 0 ? 'Eksi: açı geniş' : 'Sıfır: vektörler dik'}</p>` +
        `<p class="ak-h">${m('~u · ~v')} = ${par(u[0])}·${par(v[0])} + ${par(u[1])}·${par(v[1])} = ${topla([u[0] * v[0], u[1] * v[1]])} = <b>${say(uv)}</b><br>` +
        `${m('‖~u‖')} = ${uzunluk(u)}<br>${m('‖~v‖')} = ${uzunluk(v)}<br>cos θ = ${say(uv)} / (${kok(nok(u, u))} · ${kok(nok(v, v))}) ≈ ${say(kos, 3)}<br>θ ≈ <b>${say(der, 1)}°</b><br>` +
        `izdüşüm = (${say(uv)} / ${say(bv * bv)}) · ${vek(v)} = ${vek(iz)}</p>` +
        `<p>${
          uv > 0
            ? `${m('~u')}'nun gölgesi ${m('~v')} ile <b>aynı yöne</b> düşüyor, bu yüzden çarpım artı.`
            : uv < 0
              ? `${m('~u')}'nun gölgesi ${m('~v')}'nin <b>ters yönüne</b> düşüyor, bu yüzden çarpım eksi.`
              : `${m('~u')}, ${m('~v')} doğrultusunda hiç ilerlemiyor. Gölgesi tek bir nokta: izdüşüm sıfır vektörü.`
        }</p>` +
        (not ? `<p class="ak-not">${not}</p>` : '');
    }
    ciz();
    c.append(el('p', 'viz-hint', 'Okların ucundan tutup sürükleyebilir ya da kaydırıcıları kullanabilirsin.'));
  };

  // ================================================================ 5) doğrultu kosinüsleri
  V.reg.dogrultuKos = function (host) {
    const c = A.kart(host, 'Doğrultu açıları ve kosinüsleri');
    const s = [2, -1, 2];
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.6, merkez: [0.3, 0.3, 0.7], eksen: 3, eksi: 2 });
    const cub = satir(c, 'k1-cub');
    const kay = satir(c, 'ak-kaylar uc');
    const K = [0, 1, 2].map((i) =>
      A.kaydir(kay, m('~u') + ' ' + HARF[i] + ' bileşeni', { min: -3, max: 3, val: s[i] }, (v) => {
        s[i] = v;
        ciz();
      })
    );
    const r = satir(c);
    const koy = (a, n) => {
      a.forEach((v, i) => {
        s[i] = v;
        K[i].set(v);
      });
      ciz(n);
    };
    A.dugme(r, 'Ek 9: (2, −1, 2)', () => koy([2, -1, 2]));
    A.dugme(r, 'Ters çevir', () => koy(kat(-1, s), 'Vektör ters döndü: üç kosinüsün de işareti değişti, açılar 180°\'ye tamamlandı. Kareler toplamı aynı kaldı.'), 'primary-soft');
    A.dugme(r, 'z eksenine koy', () => koy([0, 0, 3], 'Vektör z ekseninin üstünde: γ = 0°, cos γ = 1. x ve y eksenlerine dik olduğu için α = β = 90°.'), 'primary-soft');
    const AD = ['α', 'β', 'γ'];
    const R = ['mavi', 'yesil', 'turuncu'];
    function ciz(not) {
      const b = boy(s);
      if (!b) {
        S.ciz([]);
        cub.innerHTML = '';
        sag.innerHTML = '<p class="ak-hukum orta">Sıfır vektörü</p><p>Boyu 0 olan vektörün doğrultusu yoktur. Kosinüs için ‖u‖ ile bölmek gerekirdi, 0 ile bölünmez.</p>';
        return;
      }
      const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const kos = s.map((x) => x / b);
      const der = kos.map((x) => (Math.acos(x) * 180) / Math.PI);
      S.ciz([
        ...e.map((x, i) => (der[i] > 1 && der[i] < 179 ? { t: 'aci', u: x, v: s, r: 0.75 + 0.22 * i, renk: R[i], ad: AD[i] } : null)),
        ...e.map((x, i) => ({ t: 'vektor', u: x, renk: R[i] })),
        { t: 'vektor', u: s, renk: 'kirmizi', ad: '~u' },
        { t: 'nokta', p: s, r: 2, renk: 'kirmizi', izdus: true },
      ]);
      S.aciklama(`u=${vek(s)} vektörünün eksenlerle yaptığı açılar`);
      const n2 = nok(s, s);
      sag.innerHTML =
        `<p class="ak-h">${m('‖~u‖')} = ${uzunluk(s)}</p><table class="k1-tb"><thead><tr><th scope="col">Eksen</th><th scope="col">Kosinüs</th><th scope="col">Açı</th></tr></thead><tbody>${s
          .map((x, i) => `<tr class="r-${R[i]}"><th scope="row">${HARF[i]}: ${AD[i]}</th><td>${say(x)} / ${kok(n2)} ≈ ${say(kos[i], 3)}</td><td>${say(der[i], 1)}°</td></tr>`)
          .join('')}</tbody></table>` +
        `<p>${s.map((x, i) => (x < 0 ? `${HARF[i]} bileşeni eksi, bu yüzden ${AD[i]} <b>geniş</b> açı.` : '')).filter(Boolean).join(' ') || 'Eksi bileşen yok, bu yüzden geniş açı da yok.'}</p>` +
        (not ? `<p class="ak-not">${not}</p>` : '');
      cub.innerHTML = `<div class="k1-cs" aria-label="Kosinüs kareleri toplamı 1"><span>cos²α + cos²β + cos²γ</span><div class="k1-ct">${s.map((x, i) => `<i class="r-${R[i]}" style="width:${(100 * x * x) / n2}%"></i>`).join('')}</div><b>${s.map((x) => say(x * x) + '/' + say(n2)).join(' + ')} = 1</b></div>`;
    }
    ciz();
  };

  // ================================================================ 6) determinant açılımı
  const DET = {
    s19: { ad: 'Soru 1.9: u × v', a: [null, [1, 2, 3], [2, 0, 1]] },
    e17: { ad: 'Ek 17: karma çarpım', a: [[1, 0, 2], [0, 3, 1], [2, 1, 0]] },
    ras: { ad: 'Yeni sayılar', a: [null, [2, -1, 1], [1, 3, -2]] },
  };
  const IJK = ['i', 'j', 'k'];
  function detKareler(q) {
    const f = [];
    const vp = !q.a[0];
    const [, u, v] = q.a;
    const bas = (j) => (vp ? m('~' + IJK[j]) : say(q.a[0][j]));
    const son = [];
    const sat = [];
    f.push({ msg: vp ? `<b>Determinantı kur.</b> İlk satıra ${m('~i, ~j, ~k')}, ikinci satıra ${m('~u')}, üçüncü satıra ${m('~v')}. Sıra önemli: önce ilk yazılan vektör.` : '<b>Determinantı kur.</b> Birinci satıra ilk vektör, ikinci satıra ikinci, üçüncü satıra üçüncü vektör.', sat: [] });
    IJK.forEach((_, j) => {
      const [p, r] = [[1, 2], [0, 2], [0, 1]][j];
      const x = u[p] * v[r];
      const y = u[r] * v[p];
      const is = j === 1 ? '−' : '+';
      f.push({ j, msg: `<b>${j + 1}. terim, işareti ${is}.</b> İlk satırın ${j + 1}. elemanı ${bas(j)}. Onun <b>satırını ve sütununu kapat</b>. Geriye 2×2'lik bir kutu kalır. ${j === 1 ? 'Ortadaki terimin önünde <b>eksi</b> var: işaretler +, −, + diye gider.' : ''}`, sat: sat.slice() });
      f.push({ j, cap: 1, p, r, msg: `<b>Sol üstten sağ alta çarp:</b> ${par(u[p])} · ${par(v[r])} = ${say(x)}.`, sat: [...sat, `${is} ${bas(j)} · (<mark>${say(x)}</mark> − …)`] });
      f.push({ j, cap: 2, p, r, msg: `<b>Sağ üstten sol alta çarp ve çıkar:</b> ${par(u[r])} · ${par(v[p])} = ${say(y)}. Fark: ${say(x)} − ${par(y)} = <b>${say(x - y)}</b>.`, sat: [...sat, `${is} ${bas(j)} · (${say(x)} − <mark>${par(y)}</mark>) = ${is} ${bas(j)} · ${par(x - y)}`] });
      sat.push(`${is} ${bas(j)} · (${say(x)} − ${par(y)}) = ${is} ${bas(j)} · ${par(x - y)}`);
      son.push((j === 1 ? -1 : 1) * (x - y) * (vp ? 1 : q.a[0][j]));
      if (j === 1 && vp) f.push({ j, msg: `<b>Eksiyi unutma.</b> Kutunun değeri ${say(x - y)}, önündeki eksiyle birlikte ${m('~j')} bileşeni −${par(x - y)} = <b>${say(son[1])}</b> olur.`, sat: sat.slice() });
    });
    if (vp) {
      f.push({ msg: `<b>Topla.</b> ${m('~u × ~v')} = ${vek(son)}. Sonuç bir <b>vektördür</b>.`, sat: [...sat, `= <b>${vek(son)}</b>`] });
      const k = (a) => a.map((x, i) => x * son[i]);
      f.push({ msg: `<b>Kontrol: iki vektöre de dik mi?</b> ${m('~u')} ile: ${topla(k(u))} = ${say(nok(u, son))}. ${m('~v')} ile: ${topla(k(v))} = ${say(nok(v, son))}. İkisi de 0, sonuç doğru.`, sat: [...sat, `= <b>${vek(son)}</b>`, `${m('~u · (~u × ~v)')} = ${say(nok(u, son))}, ${m('~v · (~u × ~v)')} = ${say(nok(v, son))}`] });
    } else {
      const t = son.reduce((a, b) => a + b, 0);
      f.push({ msg: `<b>Topla.</b> ${topla(son)} = <b>${say(t)}</b>. Sonuç bir <b>sayıdır</b>. Hacim mutlak değeridir: ${say(Math.abs(t))} birim küp.${t ? '' : ' Hacim 0: üç vektör aynı düzlemde.'}`, sat: [...sat, `= ${topla(son)} = <b>${say(t)}</b>`] });
    }
    return f;
  }
  V.reg.determinant = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(DET).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k1-dets',
      buttons: [['Sayıları değiştir', (P) => {
        const z = () => Math.floor(Math.random() * 9) - 4;
        do DET.ras.a = [null, [z(), z(), z()], [z(), z(), z()]];
        while (!boy(carp(DET.ras.a[1], DET.ras.a[2])));
        P.setView('ras');
      }, 'Rastgele iki vektörle yeni bir vektörel çarpım']],
      render(f, sure, P) {
        const q = DET[P.view];
        let h = '';
        q.a.forEach((s, i) =>
          [0, 1, 2].forEach((j) => {
            const t = s ? say(s[j]) : m('~' + IJK[j]);
            const c = [];
            if (f.j != null) {
              if (i === 0 && j === f.j) c.push('sec');
              else if (i === 0 || j === f.j) c.push('kap');
              else c.push('kutu');
              if (f.cap === 1 && ((i === 1 && j === f.p) || (i === 2 && j === f.r))) c.push('c1');
              if (f.cap === 2 && ((i === 1 && j === f.r) || (i === 2 && j === f.p))) c.push('c2');
            }
            h += `<span class="${c.join(' ')}">${t}</span>`;
          })
        );
        const isr = ['+', '−', '+'].map((x, j) => `<span class="${f.j === j ? 'on' : ''}">${x}</span>`).join('');
        P.stage.innerHTML = `<div class="k1-dg"><div><div class="k1-isr" aria-hidden="true">${isr}</div><div class="k1-det">${h}</div></div><div class="k1-ds">${f.sat.map((x) => `<p class="ak-h">${x}</p>`).join('') || '<p class="ak-h">Açılım burada satır satır yazılacak.</p>'}</div></div>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(detKareler(DET[k]));
    };
    P.load(detKareler(DET.s19));
  };

  // ================================================================ 7) vektörel çarpım 3B
  V.reg.vektorelUzay = function (host) {
    const c = A.kart(host, 'Vektörel çarpım ve paralelkenar alanı');
    let kip = 'aci';
    const s = { a: 3, b: 2, t: 60, u: [1, 2, 3], v: [2, 0, 1] };
    A.secim(c, 'Ayar biçimi', [['aci', 'Açıyla oyna'], ['bil', 'Bileşenlerle oyna']], 'aci', (k) => {
      kip = k;
      k1.hidden = k !== 'aci';
      k2.hidden = k !== 'bil';
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 6, eksen: 4, eksi: 0 });
    const k1 = satir(c, 'ak-kaylar uc');
    const k2 = satir(c, 'ak-kaylar uc');
    k2.hidden = true;
    A.kaydir(k1, m('‖~u‖'), { min: 1, max: 3, step: 0.5, val: 3 }, (v) => ((s.a = v), ciz()));
    A.kaydir(k1, m('‖~v‖'), { min: 1, max: 2, step: 0.5, val: 2 }, (v) => ((s.b = v), ciz()));
    const kac = A.kaydir(k1, m('~u\'dan ~v\'ye dönüş').replace('\'dan', '\'dan'), { min: 0, max: 360, step: 15, val: 60, yaz: (v) => say(v) + '°' }, (v) => ((s.t = v), ciz()));
    const K = {};
    ['u', 'v'].forEach((n) => [0, 1, 2].forEach((i) => (K[n + i] = A.kaydir(k2, m(`~${n}_${HARF[i]}`), { min: -3, max: 3, val: s[n][i] }, (x) => ((s[n][i] = x), ciz())))));
    const r = satir(c);
    A.dugme(r, 'u ile v\'nin yerini değiştir', () => {
      if (kip === 'aci') {
        s.t = (360 - s.t) % 360;
        kac.set(s.t);
      } else {
        [s.u, s.v] = [s.v, s.u];
        ['u', 'v'].forEach((n) => [0, 1, 2].forEach((i) => K[n + i].set(s[n][i])));
      }
      ciz('Sıra değişti: çarpım vektörü <b>ters yöne</b> döndü, uzunluğu aynı kaldı. ' + m('~v × ~u = −(~u × ~v)') + '.');
    }, 'primary-soft');
    const cub = satir(c, 'k1-cub');
    function kur() {
      if (kip === 'aci') Object.assign(S, { kapsam: 4.3, eksen: [3, 3, 4] });
      else Object.assign(S, { kapsam: 5, eksen: 3 });
    }
    function ciz(not) {
      const w0 = (s.t * Math.PI) / 180;
      const u = kip === 'aci' ? [s.a, 0, 0] : s.u;
      const v = kip === 'aci' ? [s.b * Math.cos(w0), s.b * Math.sin(w0), 0] : s.v;
      const w = carp(u, v).map((x) => (Math.abs(x) < 1e-9 ? 0 : x));
      const al = boy(w);
      const bos = !boy(u) || !boy(v);
      const k = Math.min(1, (kip === 'aci' ? 6 : 4.5) / (al || 1)); // çok uzun sonucu ekrana sığdır
      if (kip === 'aci') S.eksen = [3, 3, s.t > 180 ? 1 : 4];
      S.merkez = kip === 'aci' ? [0.7, 0.5, s.t > 180 ? -1.3 : 2] : kat(0.35, top(top(u, v), kat(k, w)));
      S.ciz([
        al ? { t: 'cokgen', p: [[0, 0, 0], u, top(u, v), v], renk: 'mor', donuk: 0.25 } : null,
        al ? { t: 'cizgi', p: [u, top(u, v), v], renk: 'gri', ince: true } : null,
        al ? { t: 'aci', u, v, r: 0.8, renk: 'mor', ad: 'θ' } : null,
        { t: 'vektor', u, renk: 'mavi', ad: '~u' },
        { t: 'vektor', u: v, renk: 'yesil', ad: '~v' },
        al ? { t: 'dik', u: w, v: u, r: 0.4, renk: 'gri' } : null,
        al ? { t: 'dik', u: w, v, r: 0.4, renk: 'gri' } : null,
        al ? { t: 'vektor', u: kat(k, w), renk: 'kirmizi', ad: '~u × ~v' } : null,
      ]);
      S.aciklama(`u=${vek(u)}, v=${vek(v)}, vektörel çarpım ${vek(w)}`);
      const uz = boy(u) * boy(v);
      cub.innerHTML = bos ? '' : `<div class="k1-cs"><span>Alan / en büyük alan = sin θ</span><div class="k1-ct"><i class="r-mor" style="width:${(100 * al) / uz}%"></i></div><b>${say(al)} / ${say(uz)} ≈ ${say(al / uz, 3)}</b></div>`;
      if (bos) return (sag.innerHTML = '<p class="ak-hukum orta">Sonuç sıfır vektörü</p><p>Vektörlerden birinin boyu 0. Paralelkenar oluşmaz, alan 0.</p>');
      if (kip === 'aci') {
        const th = s.t > 180 ? 360 - s.t : s.t;
        sag.innerHTML =
          `<p class="ak-hukum ${al ? 'iyi' : 'orta'}">${al ? 'Alan = ' + say(al) + ' birim kare' : 'Paralel: alan 0'}</p>` +
          `<p class="ak-h">${m('‖~u × ~v‖ = ‖~u‖ ‖~v‖ sin θ')}<br>= ${say(s.a)} · ${say(s.b)} · sin ${say(th)}°<br>= ${say(uz)} · ${say(Math.abs(Math.sin(w0)), 3)} ≈ <b>${say(al)}</b></p><p>` +
          (!al
            ? `Vektörler aynı doğru üzerinde. Paralelkenar ezildi, çarpım <b>sıfır vektörü</b>. Paralellik testi budur.`
            : th === 90
              ? `Açı 90°: sin θ = 1. Aynı uzunluklarla elde edilebilecek <b>en büyük alan</b> budur. Paralelkenar dikdörtgen oldu.`
              : s.t < 180
                ? `${m('~u')}'dan ${m('~v')}'ye dönüş yukarıdan bakınca saat yönünün tersine. Sağ elin parmakları bu dönüşü izlerse başparmak <b>yukarıyı</b> gösterir.`
                : `Dönüş 180°'yi geçti: kısa yoldan ${m('~u')}'dan ${m('~v')}'ye artık saat yönünde gidiliyor. Başparmak <b>aşağıyı</b> gösterir, çarpım vektörü de aşağı bakar. Aradaki açı θ = ${say(th)}°.`) +
          '</p>' + (not ? `<p class="ak-not">${not}</p>` : '');
        return;
      }
      sag.innerHTML =
        `<p class="ak-hukum ${al ? 'iyi' : 'orta'}">${al ? m('~u × ~v') + ' = ' + vek(w) : 'Paralel: sonuç (0, 0, 0)'}</p>` +
        `<p class="ak-h">${m('~i')}: ${par(u[1])}·${par(v[2])} − ${par(u[2])}·${par(v[1])} = ${say(w[0])}<br>${m('~j')}: −(${par(u[0])}·${par(v[2])} − ${par(u[2])}·${par(v[0])}) = ${say(w[1])}<br>${m('~k')}: ${par(u[0])}·${par(v[1])} − ${par(u[1])}·${par(v[0])} = ${say(w[2])}</p>` +
        `<p class="ak-h">${m('~u · (~u × ~v)')} = ${topla(u.map((x, i) => x * w[i]))} = <b>0</b><br>${m('~v · (~u × ~v)')} = ${topla(v.map((x, i) => x * w[i]))} = <b>0</b><br>Alan = ${m('‖~u × ~v‖')} = ${uzunluk(w)}</p>` +
        `<p>${al ? 'Sayıları nasıl seçersen seç iki skaler çarpım da 0 kalır: kırmızı ok her zaman ikisine de diktir.' : 'Bir vektör öbürünün katı. Paralelkenar oluşmuyor.'}${k < 1 ? ' Kırmızı ok ekrana sığsın diye kısaltılarak çizildi, yönü doğrudur.' : ''}</p>` + (not ? `<p class="ak-not">${not}</p>` : '');
    }
    kur();
    ciz();
  };

  // ================================================================ 8) paralelyüzlü hacmi
  V.reg.hacimUzay = function (host) {
    const c = A.kart(host, 'Karma çarpım ve paralelyüzlü hacmi');
    const ILK = { v: [3, 0, 0], w: [1, 2, 0], u: [1, 1, 3] };
    const s = { v: ILK.v, w: ILK.w, u: ILK.u.slice() };
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5, merkez: [1.8, 1.4, 1.2], eksen: 4 });
    const kay = satir(c, 'ak-kaylar uc');
    const K = [0, 1, 2].map((i) =>
      A.kaydir(kay, m(`~u_${HARF[i]}`) + (i === 2 ? ' (yükseklik)' : ' (yana yatır)'), { min: i === 2 ? -3 : -2, max: 3, step: 0.5, val: s.u[i] }, (x) => {
        s.u[i] = x;
        ciz(i === 2 ? 'z' : 'yan');
      })
    );
    const r = satir(c);
    const koy = (v, w, u, ne) => {
      Object.assign(s, { v, w, u: u.slice() });
      u.forEach((x, i) => K[i].set(x));
      ciz(ne);
    };
    A.dugme(r, 'Başlangıç', () => koy(ILK.v, ILK.w, ILK.u));
    A.dugme(r, 'Birim küp (i, j, k)', () => koy([0, 1, 0], [0, 0, 1], [1, 0, 0], 'kup'));
    A.dugme(r, 'u\'yu tabana yatır', () => koy(ILK.v, ILK.w, [2, 1, 0], 'z'), 'primary-soft');
    function ciz(ne) {
      const { u, v, w } = s;
      const n = carp(v, w);
      const kc = nok(u, n);
      const taban = boy(n);
      const h = Math.abs(kc) / taban;
      const O = [0, 0, 0];
      const vw = top(v, w);
      const uv = top(u, v);
      const uw = top(u, w);
      const uvw = top(u, vw);
      const kup = ne === 'kup' || (v[0] === 0 && v[1] === 1);
      Object.assign(S, kup ? { kapsam: 2.5, merkez: [0.4, 0.4, 0.75], eksen: 2 } : { kapsam: 5, merkez: [1.6, 1.4, u[2] < 0 ? 0 : 1.7], eksen: [4, 4, u[2] < 0 ? 2 : 4] });
      const nb = kat(1 / taban, n);
      const ayak = A.cik(u, kat(kc / taban, nb));
      S.ciz([
        { t: 'cokgen', p: [O, v, vw, w], renk: 'mor', donuk: 0.32 },
        ...(kc ? [[u, uv, uvw, uw], [O, v, uv, u], [O, w, uw, u], [v, vw, uvw, uv], [w, vw, uvw, uw]].map((p) => ({ t: 'cokgen', p, renk: 'gri', donuk: 0.08 })) : []),
        ...(kc ? [[v, vw], [w, vw], [u, uv], [u, uw], [uv, uvw], [uw, uvw], [v, uv], [w, uw], [vw, uvw]] : [[v, vw], [w, vw]]).map((p) => ({ t: 'cizgi', p, renk: 'gri', ince: true })),
        kc && !kup ? { t: 'cizgi', p: [u, ayak], renk: 'kirmizi', kesik: true } : null,
        kc && !kup ? { t: 'etiket', p: kat(0.5, top(u, ayak)), ad: 'h', renk: 'kirmizi' } : null,
        { t: 'vektor', u: v, renk: 'yesil', ad: '~v' },
        { t: 'vektor', u: w, renk: 'turuncu', ad: '~w' },
        { t: 'vektor', u, renk: 'mavi', ad: '~u' },
      ]);
      S.aciklama(`u=${vek(u)}, v=${vek(v)}, w=${vek(w)}, karma çarpım ${say(kc)}`);
      const not = {
        yan: `Yalnız yana yatırdın. Taban aynı, yükseklik aynı: <b>hacim değişmedi</b>. ${m('~v × ~w')} = ${vek(n)} yalnız z bileşeni taşıdığı için ${m('~u')}'nun x ve y'si hesaba girmiyor.`,
        z: kc ? 'Yükseklik değişti, taban aynı: hacim yükseklikle orantılı değişti.' : 'Yükseklik 0: cisim ezildi, üç vektör <b>aynı düzlemde</b>.',
        kup: `${m('~i, ~j, ~k')} üzerine kurulan cisim, kenarı 1 olan küptür. Determinant 1, hacim 1.`,
      }[ne];
      sag.innerHTML =
        `<p class="ak-hukum ${kc ? 'iyi' : 'orta'}">${kc ? 'Hacim = |' + say(kc) + '| = ' + say(Math.abs(kc)) : 'Karma çarpım 0: düzlemdeş'}</p>` +
        `<p class="ak-h">${m('~u')} = ${vek(u)}<br>${m('~v')} = ${vek(v)}, ${m('~w')} = ${vek(w)}<br>${m('~v × ~w')} = ${vek(n)}<br>${m('~u · (~v × ~w)')} = ${topla(u.map((x, i) => x * n[i]))} = <b>${say(kc)}</b></p>` +
        `<p class="ak-h">Taban alanı = ${say(taban)}<br>Yükseklik h = ${say(h)}<br>${say(taban)} · ${say(h)} = ${say(taban * h)}</p>` +
        (kc < 0 ? `<p>Karma çarpım eksi, çünkü ${m('~u')}, tabanın ${m('~v × ~w')} okunun ters tarafında. Hacim için mutlak değer alınır.</p>` : '') +
        (not ? `<p class="ak-not">${not}</p>` : '');
    }
    ciz();
  };

  V.k1 = { KURE, kareCoz, kureKareler, CIFT, DET, detKareler }; // tex/dogrula/konu01.py bunları okur
})();

/* Konu 2 arayüzleri: dogruKur, ikiDogru, noktaDogru, duzlemKur, noktaDuzlem, kesimAdim, arakesit, formulSec */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, par, kok, m, nok, carp, top, cik, kat, boy } = A;
  const HARF = ['x', 'y', 'z'];
  const O3 = [0, 0, 0];

  // ------------------------------------------------------------ yazı yardımcıları
  // tam sayı ya da küçük paydalı kesir; olmazsa ondalık
  const kr = (x) => {
    for (let q = 1; q <= 30; q++) {
      const p = Math.round(x * q);
      if (Math.abs(x * q - p) < 1e-9) return q === 1 ? say(p) : (p < 0 ? '−' : '') + Math.abs(p) + '/' + q;
    }
    return say(x);
  };
  const nk = (a) => {
    const s = a.map(kr);
    return '(' + s.join(s.some((x) => x.includes(',')) ? '; ' : ', ') + ')';
  };
  const kPar = (x) => (x < 0 ? '(' + kr(x) + ')' : kr(x));
  const uzunluk = (a) => {
    const k = nok(a, a);
    if (Math.abs(k - Math.round(k)) > 1e-9) return '≈ ' + say(Math.sqrt(k));
    const s = kok(Math.round(k));
    return /√/.test(s) ? `${s} ≈ ${say(Math.sqrt(k))}` : s;
  };
  // [[katsayı, harf]...] -> "2x − y + 3": 0 katsayılı terim yazılmaz
  const terim = (l) => {
    let o = '';
    l.forEach(([k, h]) => {
      if (Math.abs(k) < 1e-12) return;
      const b = Math.abs(k);
      const g = h && b === 1 ? h : kr(b) + (h || '');
      o += o ? (k < 0 ? ' − ' : ' + ') + g : (k < 0 ? '−' : '') + g;
    });
    return o || '0';
  };
  const lin = (n, D) => terim([[n[0], 'x'], [n[1], 'y'], [n[2], 'z'], [D || 0, '']]);
  const duz = (n, D) => lin(n, D) + ' = 0';
  const prm = (a, v) => terim([[a, ''], [v, 't']]);
  const topla = (l) => l.map((x, i) => (i ? (x < 0 ? '− ' : '+ ') + kr(Math.abs(x)) : kr(x))).join(' ');
  const kes = (p, q) => `<span class="k2-f"><span>${p}</span><span>${q}</span></span>`;
  function kartez(a, v) {
    const k = HARF.map((h, i) => (v[i] ? kes(terim([[1, h], [-a[i], '']]), kr(v[i])) : null)).filter(Boolean);
    const s = HARF.map((h, i) => (v[i] ? null : `${h} = ${kr(a[i])}`)).filter(Boolean);
    return [k.length > 1 ? k.join(' = ') : '', ...s].filter(Boolean).join(', &nbsp;');
  }
  const paralel = (u, v) => boy(carp(u, v)) < 1e-9;
  const der = (x) => (Math.acos(Math.max(-1, Math.min(1, x))) * 180) / Math.PI;

  // ------------------------------------------------------------ düzen yardımcıları
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const hukum = (t, c) => `<p class="ak-hukum ${c}">${t}</p>`;
  const not = (t) => (t ? `<p class="ak-not">${t}</p>` : '');

  // ================================================================ 1) nokta + doğrultman = doğru
  V.reg.dogruKur = function (host) {
    const c = A.kart(host, 'Bir nokta ve bir doğrultmanla doğru');
    const s = { A: [1, 2, 3], v: [2, 3, 0], t: 1 };
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 6.6, merkez: [0.8, 1.6, 1.4], eksen: [5, 6, 5], eksi: 2 });
    const kt = satir(c, 'ak-kaylar k2-tek');
    const Kt = A.kaydir(kt, 't (parametre)', { min: -2, max: 2, step: 0.25, val: 1 }, (x) => ((s.t = x), ciz('t')));
    const sec = satir(c, 'ak-sat');
    const kv = satir(c, 'ak-kaylar uc');
    const kA = satir(c, 'ak-kaylar uc');
    kA.hidden = true;
    A.secim(sec, 'Neyi değiştireyim?', [['v', 'Doğrultmanı değiştir'], ['A', 'Noktayı değiştir']], 'v', (k) => {
      kv.hidden = k !== 'v';
      kA.hidden = k !== 'A';
    });
    const K = { v: [], A: [] };
    [0, 1, 2].forEach((i) => {
      K.v.push(A.kaydir(kv, m('~v') + ' ' + HARF[i] + ' bileşeni', { min: -3, max: 3, val: s.v[i] }, (x) => {
        const e = s.v.slice();
        s.v[i] = x;
        ciz('v', e);
      }));
      K.A.push(A.kaydir(kA, 'A noktası ' + HARF[i], { min: -2, max: 4, val: s.A[i] }, (x) => {
        const e = s.A.slice();
        s.A[i] = x;
        ciz('A', e);
      }));
    });
    const koy = (a, v, t, n) => {
      Object.assign(s, { A: a.slice(), v: v.slice(), t });
      [0, 1, 2].forEach((i) => (K.v[i].set(v[i]), K.A[i].set(a[i])));
      Kt.set(t);
      ciz('', null, n);
    };
    const r = satir(c);
    A.dugme(r, 'Soru 2.1', () => koy([1, 2, 3], [2, 3, 0], 1));
    A.dugme(r, 'Soru 2.3', () => koy([0, 1, 2], [3, 0, -3], 1, 't = 1 iken P, sorudaki B(3, 1, −1) noktasıdır.'));
    A.dugme(r, 'v yerine −v', () => koy(s.A, kat(-1, s.v), s.t, 'Doğru <b>aynı doğru</b>. Yalnız aynı t değeri artık A\'nın öbür tarafını gösteriyor.'), 'primary-soft');
    A.dugme(r, 'z eksenine paralel yap', () => koy(s.A, [0, 0, 2], s.t, 'Yalnız z değişiyor. x ve y sabit: kartezyen denklem kesirsiz, iki eşitlikten oluşuyor.'), 'primary-soft');
    function ciz(ne, eski, ek) {
      const { A: a, v, t } = s;
      if (!boy(v)) {
        S.ciz([{ t: 'nokta', p: a, renk: 'kirmizi', ad: 'A' }]);
        sag.innerHTML = hukum('Doğrultman sıfır vektörü', 'orta') + '<p>(0, 0, 0) hiçbir yöne bakmaz. t ne olursa olsun A\'da kalırsın, doğru oluşmaz. Bir bileşeni 0\'dan farklı yap.</p>';
        return;
      }
      const p = top(a, kat(t, v));
      const L = 7.5 / boy(v);
      S.ciz([
        { t: 'dogru', a, v, s: [-L, L], renk: 'turuncu', ad: 'd' },
        ...[-2, -1, 1, 2].map((k) => ({ t: 'nokta', p: top(a, kat(k, v)), r: 2.6, renk: 'gri' })),
        { t: 'vektor', u: v, renk: 'mavi', ad: '~v' },
        t ? { t: 'vektor', a, u: kat(t, v), renk: 'yesil' } : null,
        { t: 'nokta', p: a, renk: 'kirmizi', ad: 'A' },
        t ? { t: 'nokta', p, renk: 'yesil', ad: 'P' } : null,
      ]);
      S.aciklama(`A${nk(a)} noktasından geçen, doğrultmanı ${nk(v)} olan doğru`);
      const sifir = [0, 1, 2].filter((i) => !v[i]);
      let n = ek;
      if (ne === 't') n = t === 0 ? 't = 0: P tam A\'nın üstünde.' : `A'dan ${m('~v')} okunun <b>${kr(Math.abs(t))} katı</b> kadar ${t > 0 ? 'ok yönünde' : 'ters yönde'} gittin. Doğru değişmedi, yalnız üstündeki nokta kaydı.`;
      if (ne === 'v') n = eski && boy(eski) && paralel(eski, v) ? 'Yeni doğrultman eskisinin katı: doğru <b>hiç değişmedi</b>.' : 'Doğrultman değişti: doğru A noktasının çevresinde <b>döndü</b>. A yerinde kaldı.';
      if (ne === 'A') n = paralel(cik(a, eski), v) ? 'A doğru boyunca kaydı: denklem farklı görünüyor ama <b>aynı doğru</b>.' : 'A değişti: doğru <b>kendine paralel</b> kaydı. Paydalar aynı kaldı.';
      sag.innerHTML =
        `<p class="ak-h"><small>Vektörel</small><br>${m('~AP')} = t · ${nk(v)}</p>` +
        `<p class="ak-h"><small>Parametrik</small><br>${HARF.map((h, i) => `${h} = ${prm(a[i], v[i])}`).join('<br>')}</p>` +
        `<p class="ak-h"><small>Kartezyen</small><br>${kartez(a, v)}</p>` +
        `<p class="ak-h">t = ${kr(t)} için P = <b>${nk(p)}</b></p>` +
        (sifir.length ? `<p>${sifir.map((i) => HARF[i]).join(' ve ')} doğrultmanı 0: ${sifir.map((i) => `<b>${HARF[i]} hep ${kr(a[i])}</b>`).join(', ')}. Paydaya 0 yazılmaz, ayrı eşitlik olur.</p>` : '') +
        not(n);
    }
    ciz();
  };

  // ================================================================ 2) iki doğrunun durumu
  const CIFT2 = {
    kes: { ad: 'Kesişen (Ek 4)', A: [1, 2, 3], v: [1, -1, 2], B: [1, -1, 6], u: [1, 2, -1] },
    ayk: { ad: 'Aykırı (Ek 5)', A: [1, -2, 4], v: [1, 3, -1], B: [0, 3, -3], u: [2, 1, 4] },
    par: { ad: 'Paralel (Ek 6)', A: [1, 0, -1], v: [2, 1, 2], B: [4, 3, -1], u: [4, 2, 4] },
    cak: { ad: 'Çakışık', A: [1, 0, -1], v: [2, 1, 2], B: [3, 1, 1], u: [-2, -1, -2] },
  };
  // durum, en yakın t ve s, uzaklık
  function ikiDurum(q) {
    const w = carp(q.v, q.u);
    const ab = cik(q.B, q.A);
    if (boy(w) < 1e-9) {
      const l = boy(carp(ab, q.v)) / boy(q.v);
      const t = nok(ab, q.v) / nok(q.v, q.v);
      return { durum: l < 1e-9 ? 'cak' : 'par', t, s: 0, l, w };
    }
    const w2 = nok(w, w);
    const t = nok(carp(ab, q.u), w) / w2;
    const s = nok(carp(ab, q.v), w) / w2;
    const l = Math.abs(nok(ab, w)) / Math.sqrt(w2);
    return { durum: l < 1e-9 ? 'kes' : 'ayk', t, s, l, w };
  }
  V.reg.ikiDogru = function (host) {
    const c = A.kart(host, 'İki doğrunun birbirine göre durumu');
    let k = 'ayk';
    let t = 0;
    let s = 0;
    A.secim(c, 'Doğru çifti', Object.entries(CIFT2).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      t = s = 0;
      Kt.set(0);
      Ks.set(0);
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 6.4, eksen: 3, eksi: 0 });
    const kay = satir(c, 'ak-kaylar');
    const Kt = A.kaydir(kay, 't (d₁ üstündeki nokta)', { min: -3, max: 3, step: 0.1, val: 0 }, (x) => ((t = x), ciz()));
    const Ks = A.kaydir(kay, 's (d₂ üstündeki nokta)', { min: -3, max: 3, step: 0.1, val: 0 }, (x) => ((s = x), ciz()));
    const r = satir(c);
    A.dugme(r, 'İki noktayı en yakın yere getir', () => {
      const d = ikiDurum(CIFT2[k]);
      t = d.t;
      s = d.s;
      Kt.set(t);
      Ks.set(s);
      ciz('en');
    }, 'primary-soft');
    A.dugme(r, 'Yanıltan yerden bak', () => {
      const q = CIFT2[k];
      let w = ikiDurum(q).w;
      if (boy(w) < 1e-9) w = carp(q.v, carp(q.v, cik(q.B, q.A)));
      if (boy(w) < 1e-9) w = [1, 1, 1];
      if (w[2] < 0) w = kat(-1, w);
      const b = boy(w);
      S.bak((Math.atan2(w[1], w[0]) * 180) / Math.PI, (Math.asin(w[2] / b) * 180) / Math.PI);
      ciz('bak');
    });
    function kur() {
      const q = CIFT2[k];
      const d = ikiDurum(q);
      S.merkez = kat(0.5, top(top(q.A, kat(d.t, q.v)), top(q.B, kat(d.s, q.u))));
      S.kapsam = k === 'par' || k === 'cak' ? 5.6 : 6.4;
    }
    function ciz(ne) {
      const q = CIFT2[k];
      const d = ikiDurum(q);
      const p = top(q.A, kat(t, q.v));
      const r2 = top(q.B, kat(s, q.u));
      const l = boy(cik(p, r2));
      const kol = (a, v, t0) => [t0 - 6 / boy(v), t0 + 6 / boy(v)];
      S.ciz([
        { t: 'dogru', a: q.A, v: q.v, s: kol(q.A, q.v, d.t), renk: 'mavi', ad: 'd₁' },
        { t: 'dogru', a: q.B, v: q.u, s: kol(q.B, q.u, d.s), renk: 'turuncu', kesik: k === 'cak', ad: 'd₂' },
        l > 1e-6 ? { t: 'cizgi', p: [p, r2], renk: 'kirmizi', kesik: true } : null,
        { t: 'nokta', p, renk: 'mavi', ad: l > 1e-6 ? 'P' : '' },
        { t: 'nokta', p: r2, renk: l > 1e-6 ? 'turuncu' : 'kirmizi', ad: l > 1e-6 ? 'R' : 'P = R' },
      ]);
      S.aciklama(`${q.ad}: P ${nk(p)}, R ${nk(r2)}, uzaklık ${say(l)}`);
      const DR = { kes: ['Kesişiyorlar', 'iyi'], ayk: ['Aykırılar', 'ko'], par: ['Paraleller', 'orta'], cak: ['Çakışıklar: aynı doğru', 'iyi'] }[d.durum];
      const or = q.v.map((x, i) => `${kr(x)}/${kPar(q.u[i])}`).join(', &nbsp;');
      let y = hukum(...DR) + `<p class="ak-h">${m('~v')} = ${nk(q.v)}, ${m('~u')} = ${nk(q.u)}<br>Oranlar: ${or}</p>`;
      if (d.durum === 'par' || d.durum === 'cak')
        y += `<p><b>1. Oranlar eşit</b> (${kr(q.v[0] / q.u[0])}): yön aynı.</p><p><b>2.</b> d₂'nin ${nk(q.B)} noktası d₁'de mi? ${d.durum === 'cak' ? 'Evet, t = ' + kr(d.t) + ' için. Bütün noktaları ortak.' : 'Hayır. Ortak noktaları hiç yok.'}</p>`;
      else {
        const f = d.t;
        // x ve y denklemlerinden bulunan t, s ile z'yi sına
        const D = -q.v[0] * q.u[1] + q.u[0] * q.v[1];
        const ab = cik(q.B, q.A);
        const t0 = (-ab[0] * q.u[1] + q.u[0] * ab[1]) / D;
        const s0 = (q.v[0] * ab[1] - q.v[1] * ab[0]) / D;
        const z1 = q.A[2] + t0 * q.v[2];
        const z2 = q.B[2] + s0 * q.u[2];
        y += `<p><b>1. Oranlar eşit değil:</b> paralel değiller.</p><p><b>2.</b> x ve y'yi eşitleyince t = ${kr(t0)}, s = ${kr(s0)} çıkıyor. z'yi sına: d₁'de ${kr(z1)}, d₂'de ${kr(z2)}. ${Math.abs(z1 - z2) < 1e-9 ? `<b>Eşit</b>, kesişiyorlar: ${nk(top(q.A, kat(f, q.v)))}.` : '<b>Eşit değil</b>, kesişmiyorlar.'}</p>`;
      }
      y += `<p class="ak-h">P = ${nk(p)}<br>R = ${nk(r2)}<br>|PR| = <b>${say(l)}</b></p>`;
      const n = {
        en: { kes: 'Uzaklık 0: iki nokta kesim noktasında buluştu.', ayk: `En yakın hâlleri bile <b>${say(d.l)}</b> birim. Bu kısa parça iki doğruya da diktir.`, par: `En kısa uzaklık <b>${say(d.l)}</b>. Paralel oldukları için bu değer doğru boyunca hiç değişmez.`, cak: 'Uzaklık 0. Bu çiftte d₂\'nin her noktası için d₁\'de bir karşılık bulunur.' }[d.durum],
        bak: { ayk: 'Buradan <b>kesişiyor gibi</b> görünüyorlar, çünkü tam aradaki boşluğun doğrultusundan bakıyorsun. Şekli biraz döndür: aralarındaki boşluk ortaya çıkar.', kes: 'Bu çift gerçekten kesişiyor: nereden bakarsan bak ortak nokta ayrılmaz.', par: 'Buradan <b>çakışık gibi</b> görünüyorlar. Döndürünce ayrıldıklarını görürsün.', cak: 'Nereden bakarsan bak tek doğru görürsün.' }[d.durum],
      }[ne];
      sag.innerHTML = y + not(n);
    }
    kur();
    ciz();
  };

  // ================================================================ 3) noktanın doğruya uzaklığı
  const ND = {
    ek6: { ad: 'Ek 6', A: [1, 0, -1], v: [2, 1, 2], P: [4, 3, -1], t: [-1, 3], kap: 5.4, ek: [4, 4, 4], mer: [1.8, 1, 0.9] },
    s27: { ad: 'Soru 2.7', A: [1, 2, 13], v: [1, 1, 4], P: [2, 3, -1], t: [-5, 1], kap: 10.5, ek: [3, 4, 14] },
    t13: { ad: 'Test 13', A: [1, 0, 2], v: [2, 2, 1], P: [6, 2, 6], t: [-1, 4], kap: 5.6, ek: [6, 5, 5] },
  };
  V.reg.noktaDogru = function (host) {
    const c = A.kart(host, 'Bir noktanın bir doğruya uzaklığı');
    let k = 'ek6';
    let t = 0;
    let kay = 0; // A noktasını doğru boyunca kaç v kaydırdık
    let alan = false;
    const ust = satir(c, 'ak-sat k2-ust');
    A.secim(ust, 'Soru', Object.entries(ND).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      kay = 0;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4.6 });
    const kt = satir(c, 'ak-kaylar k2-tek');
    let Kt;
    const graf = satir(c, 'k2-graf');
    const r = satir(c);
    A.dugme(r, 'Dik ayağa git', () => {
      t = ayak();
      Kt.set(t);
      ciz('dik');
    }, 'primary-soft');
    const bA = A.dugme(r, 'Paralelkenarı göster', () => {
      alan = !alan;
      bA.classList.toggle('on', alan);
      bA.setAttribute('aria-pressed', alan);
      ciz(alan ? 'alan' : '');
    });
    bA.setAttribute('aria-pressed', false);
    A.dugme(r, 'A yerine başka nokta al', () => {
      kay = kay === 1 ? -1 : kay + 1;
      if (!alan) bA.onclick();
      ciz('A');
    });
    const ayak = () => {
      const q = ND[k];
      return nok(cik(q.P, q.A), q.v) / nok(q.v, q.v);
    };
    function kur() {
      const q = ND[k];
      t = q.t[0];
      kt.innerHTML = '';
      Kt = A.kaydir(kt, 't (Q noktasını doğru boyunca gezdir)', { min: q.t[0], max: q.t[1], step: 0.25, val: t, yaz: kr }, (x) => ((t = x), ciz('t')));
      const Q = top(q.A, kat(ayak(), q.v));
      Object.assign(S, { kapsam: q.kap, eksen: q.ek, merkez: q.mer || kat(0.5, top(kat(0.5, top(Q, q.P)), q.A)) });
    }
    function ciz(ne) {
      const q = ND[k];
      const a = top(q.A, kat(kay, q.v));
      const Q = top(q.A, kat(t, q.v));
      const PQ = cik(Q, q.P);
      const nv = nok(PQ, q.v);
      const dik = Math.abs(nv) < 1e-9;
      const l = boy(PQ);
      const AP = cik(q.P, a);
      const w = carp(AP, q.v);
      const L = boy(w) / boy(q.v);
      S.ciz([
        alan ? { t: 'cokgen', p: [a, top(a, q.v), top(q.P, q.v), q.P], renk: 'mor', donuk: 0.24 } : null,
        alan ? { t: 'cizgi', p: [top(a, q.v), top(q.P, q.v), q.P], renk: 'mor', ince: true } : null,
        { t: 'dogru', a: q.A, v: q.v, s: [q.t[0] - 0.6, q.t[1] + 0.6], renk: 'gri', ad: 'd' },
        { t: 'vektor', a, u: q.v, renk: 'mavi', ad: '~v', orta: true },
        alan ? { t: 'vektor', a, u: AP, renk: 'mor' } : null,
        { t: 'vektor', a: q.P, u: PQ, renk: dik ? 'yesil' : 'turuncu' },
        dik ? { t: 'dik', a: Q, u: q.v, v: kat(-1, PQ), r: 0.1 * q.kap, renk: 'yesil' } : null,
        { t: 'nokta', p: a, renk: 'mavi', ad: 'A' },
        { t: 'nokta', p: q.P, renk: 'kirmizi', ad: 'P' },
        { t: 'nokta', p: Q, renk: dik ? 'yesil' : 'turuncu', ad: boy(cik(Q, a)) < 1e-9 ? '' : 'Q' },
      ]);
      S.aciklama(`P ile Q arası ${say(l)}`);
      // uzaklık grafiği
      const X = (x) => 34 + ((x - q.t[0]) / (q.t[1] - q.t[0])) * 440;
      const f = (x) => boy(cik(top(q.A, kat(x, q.v)), q.P));
      const M = Math.max(f(q.t[0]), f(q.t[1])) * 1.08;
      const Y = (y) => 96 - (y / M) * 82;
      let yol = '';
      for (let i = 0; i <= 80; i++) {
        const x = q.t[0] + ((q.t[1] - q.t[0]) * i) / 80;
        yol += (i ? 'L' : 'M') + X(x).toFixed(1) + ',' + Y(f(x)).toFixed(1);
      }
      graf.innerHTML = `<svg viewBox="0 -14 500 134" role="img" aria-label="Uzaklığın t'ye göre grafiği, en küçük değer ${say(L)}"><path class="e" d="M34,8V96H484"/><path class="k" d="M34,${Y(L).toFixed(1)}H484"/><path class="g" d="${yol}"/><circle cx="${X(t).toFixed(1)}" cy="${Y(l).toFixed(1)}" r="6" class="${dik ? 'd' : ''}"/><text x="26" y="1">|PQ|</text><text x="478" y="111">t</text><text x="${X(ayak()).toFixed(1)}" y="111">${kr(ayak())}</text><text x="488" y="${(Y(L) + 16).toFixed(1)}" class="s">en az ${kr(L)}</text></svg>`;
      let n = {
        dik: `${m('~PQ · ~v')} = 0 olduğu an ok doğruya <b>dik</b>. En kısa yol budur.`,
        alan: `Mor alan = ${m('‖~AP × ~v‖')} = ${uzunluk(w)}. Tabanı ${m('‖~v‖')} = ${uzunluk(q.v)}. Alan bölü taban = yükseklik = uzaklık.`,
        A: `A artık ${nk(a)}. Paralelkenar yana yattı ama tabanı da yüksekliği de aynı: çarpım yine ${nk(w)}, uzaklık yine <b>${kr(L)}</b>.`,
      }[ne];
      if (ne === 't' && !dik) n = nv < 0 ? `${m('~PQ · ~v')} eksi: dik ayak <b>ileride</b>. t'yi büyütürsen Q, P'ye yaklaşır.` : `${m('~PQ · ~v')} artı: dik ayağı <b>geçtin</b>. t'yi küçültürsen Q, P'ye yaklaşır.`;
      if (ne === 't' && dik) n = 'Tam dik ayaktasın. t\'yi ne yana oynatsan uzaklık <b>artar</b>.';
      sag.innerHTML =
        hukum(dik ? `En kısa uzaklık: ${kr(L)}` : `|PQ| ${/√/.test(uzunluk(PQ)) ? '≈' : '='} ${say(l)}, daha kısası var`, dik ? 'iyi' : 'orta') +
        `<p class="ak-h">P = ${nk(q.P)}<br>Q = ${nk(Q)} &nbsp;(t = ${kr(t)})<br>${m('~PQ')} = ${nk(PQ)}<br>${m('~PQ · ~v')} = ${topla(PQ.map((x, i) => x * q.v[i]))} = <b>${kr(nv)}</b></p>` +
        `<p class="ak-h"><small>Formülle, A = ${nk(a)}</small><br>${m('~AP')} = ${nk(AP)}<br>${m('~AP × ~v')} = ${nk(w)}<br>ℓ = ${kok(nok(w, w))} / ${kok(nok(q.v, q.v))} = <b>${kr(L)}</b></p>` +
        not(n);
    }
    kur();
    ciz();
  };

  // ================================================================ 4) normal ve D ile düzlem
  V.reg.duzlemKur = function (host) {
    const c = A.kart(host, 'Normal vektörü ve D ile düzlem');
    const s = { n: [1, 1, 1], D: -3 };
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 6, merkez: [0.8, 0.8, 1], eksen: 5, eksi: 3 });
    const kay = satir(c, 'ak-kaylar dort');
    const K = [0, 1, 2].map((i) => A.kaydir(kay, `${'ABC'[i]} (${HARF[i]} katsayısı)`, { min: -4, max: 6, val: s.n[i] }, (x) => {
      const e = s.n.slice();
      s.n[i] = x;
      ciz('n', e);
    }));
    const KD = A.kaydir(kay, 'D (sabit)', { min: -12, max: 12, val: s.D }, (x) => ((s.D = x), ciz('D')));
    const koy = (n, D, y) => {
      Object.assign(s, { n: n.slice(), D });
      n.forEach((x, i) => K[i].set(x));
      KD.set(D);
      ciz('', null, y);
    };
    const r = satir(c);
    A.dugme(r, 'Soru 2.11', () => koy([1, 1, 1], -1));
    A.dugme(r, 'Ek 7', () => koy([2, 3, 6], -12, 'Eksenleri 6, 4 ve 2\'de kesiyor. −D\'yi sırayla katsayılara böldüğünde bu sayılar çıkar.'));
    A.dugme(r, 'C = 0 yap', () => koy(s.n[0] || s.n[1] ? [s.n[0], s.n[1], 0] : [1, 1, 0], s.D, 'Denklemde z kalmadı. Bir noktayı istediğin kadar yukarı aşağı kaydır, denklem hâlâ sağlanır: düzlem <b>z eksenine paralel</b>.'), 'primary-soft');
    A.dugme(r, 'D = 0 yap', () => koy(s.n, 0, 'D = 0: (0, 0, 0) denklemi sağlıyor. Düzlem <b>orijinden geçer</b>.'), 'primary-soft');
    A.dugme(r, 'Denklemi −1 ile çarp', () => {
      const n = kat(-1, s.n);
      if (n.some((x) => x < -4 || x > 6)) return koy(s.n, s.D, 'Bu katsayıların ters işaretlisi kaydırıcıya sığmıyor. Ama sonuç belli: normal ters döner, <b>düzlem değişmez</b>.');
      koy(n, -s.D, 'Normal ters yöne döndü ama <b>düzlem aynı</b>. Bir denklemin iki tarafını aynı sayıyla çarpmak düzlemi değiştirmez.');
    }, 'primary-soft');
    function ciz(ne, eski, ek) {
      const { n, D } = s;
      const b = nok(n, n);
      if (!b) {
        S.ciz([]);
        sag.innerHTML = hukum('Düzlem yok', 'orta') + `<p>A = B = C = 0 olunca geriye ${kr(D)} = 0 kalır. Bu bir düzlem denklemi değildir. Normal sıfır vektörü olamaz.</p>`;
        return;
      }
      const f = kat(-D / b, n); // orijinden inen dikmenin ayağı
      const kesim = n.map((x, i) => (x ? -D / x : null));
      const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const uc = kesim.every((x) => x > 0 && x <= 6.5);
      const nb = kat(2.2 / Math.sqrt(b), n);
      S.ciz([
        uc ? { t: 'cokgen', p: e.map((x, i) => kat(kesim[i], x)), renk: 'mavi', donuk: 0.3 } : null,
        uc ? { t: 'cizgi', p: e.map((x, i) => kat(kesim[i], x)), renk: 'mavi', kapali: true, ince: true } : { t: 'duzlem', p: f, n, boy: 7, renk: 'mavi' },
        { t: 'vektor', a: f, u: nb, renk: 'kirmizi', ad: '~n' },
        ...kesim.map((x, i) => (x != null && D && Math.abs(x) <= 6.5 ? { t: 'nokta', p: kat(x, e[i]), r: 4, renk: 'turuncu', ad: kr(x) } : null)),
      ]);
      S.aciklama(`${duz(n, D)} düzlemi`);
      const sf = [0, 1, 2].filter((i) => !n[i]);
      let y = ek;
      if (ne === 'D') y = 'D değişti: düzlem <b>kendine paralel</b> kaydı. Normal aynı, duruş aynı.';
      if (ne === 'n') y = eski && nok(eski, eski) && paralel(eski, n) ? 'Yeni normal eskisinin katı: duruş aynı, yalnız D\'ye göre yer değişti.' : 'Katsayı değişti: normal döndü, düzlem de onunla birlikte <b>eğildi</b>.';
      const eks = kesim.map((x, i) => (x == null ? `${HARF[i]} ekseni: ${D ? 'kesmez (paralel)' : 'düzlemin içinde'}` : `${HARF[i]} = ${kr(x)}`));
      sag.innerHTML =
        `<p class="ak-buyuk k2-denk">${duz(n, D)}</p><p class="ak-h">Normal ${m('~n')} = <b>${nk(n)}</b><br><small>Katsayılar doğrudan normaldir.</small></p>` +
        `<p class="ak-h"><small>Eksenleri kestiği yer (öbür iki harfe 0 yaz)</small><br>${eks.join('<br>')}</p>` +
        `<p class="ak-h">Orijine uzaklık = |D| / ${m('‖~n‖')} = ${say(Math.abs(D))} / ${kok(b)} ≈ ${say(Math.abs(D) / Math.sqrt(b))}</p>` +
        (sf.length ? `<p>${sf.length === 2 ? `Yalnız ${HARF[[0, 1, 2].find((i) => n[i])]} var: düzlem <b>${HARF.filter((_, i) => !n[i]).join('')} düzlemine paralel</b>${D ? '' : ' (tam kendisi)'}.` : `${HARF[sf[0]]} yok: düzlem <b>${HARF[sf[0]]} eksenine paralel</b>${D ? '' : ', hatta o ekseni içeriyor'}.`}</p>` : '') +
        not(y);
    }
    ciz();
  };

  // ================================================================ 5) noktanın düzleme uzaklığı
  const NDZ = {
    ek12: { ad: 'Ek 12', n: [2, -1, 2], D: -1, P: [4, -1, 5], S0: [0, 1, 1], e: [[1, 2, 0], [1, 0, -1]], ab: [1, 1], kap: 5.4 },
    s214: { ad: 'Soru 2.14', n: [3, -4, 12], D: 10, P: [2, 3, 4], S0: [2, 4, 0], e: [[2, 1.5, 0], [-2, 0, 0.5]], ab: [1, 0], kap: 5 },
    s215: { ad: 'Soru 2.15', n: [1, 2, -2], D: 4, P: [1, 0, 2], S0: [0, 0, 2], e: [[2, -1, 0], [0, 1, 1]], ab: [1, 1], kap: 3.8 },
  };
  V.reg.noktaDuzlem = function (host) {
    const c = A.kart(host, 'Bir noktanın bir düzleme uzaklığı');
    let k = 'ek12';
    let ab = [1, 1];
    A.secim(c, 'Soru', Object.entries(NDZ).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.4, eksen: 3 });
    const kay = satir(c, 'ak-kaylar');
    const K = [0, 1].map((i) => A.kaydir(kay, `S noktasını kaydır, ${i + 1}. yön`, { min: -2, max: 2, step: 0.5, val: 1 }, (x) => ((ab[i] = x), ciz('S'))));
    const r = satir(c);
    A.dugme(r, 'S\'yi dik ayağa koy', () => {
      const q = NDZ[k];
      ciz('K', cik(q.P, kat((nok(q.n, q.P) + q.D) / nok(q.n, q.n), q.n)));
    }, 'primary-soft');
    A.dugme(r, 'Yandan bak (düzlem çizgi gibi)', () => {
      const q = NDZ[k];
      const e = q.e[0];
      S.bak((Math.atan2(e[1], e[0]) * 180) / Math.PI, (Math.asin(e[2] / boy(e)) * 180) / Math.PI);
    });
    function kur() {
      const q = NDZ[k];
      ab = q.ab.slice();
      ab.forEach((x, i) => K[i].set(x));
      const K0 = cik(q.P, kat((nok(q.n, q.P) + q.D) / nok(q.n, q.n), q.n));
      Object.assign(S, { kapsam: q.kap * 1.1, merkez: top(K0, kat(0.35, cik(q.P, K0))) });
    }
    function ciz(ne, ozel) {
      const q = NDZ[k];
      const pay = nok(q.n, q.P) + q.D;
      const b = nok(q.n, q.n);
      const K0 = cik(q.P, kat(pay / b, q.n));
      const s = ozel || top(q.S0, top(kat(ab[0], q.e[0]), kat(ab[1], q.e[1])));
      const PS = cik(s, q.P);
      const d = Math.abs(pay) / Math.sqrt(b);
      const l = boy(PS);
      const psn = nok(PS, q.n);
      const ayakta = boy(cik(s, K0)) < 1e-9;
      const yon = kat((pay > 0 ? 1 : -1) / Math.sqrt(b), q.n);
      const T = top(s, kat(d, yon));
      const kose = Math.abs(d) > 1;
      S.ciz([
        { t: 'duzlem', p: K0, n: q.n, boy: q.kap * 1.15, renk: 'mavi' },
        ayakta ? null : { t: 'cizgi', p: [K0, s], renk: 'gri', kesik: true, ince: true },
        ayakta ? null : { t: 'cizgi', p: [q.P, T], renk: 'gri', kesik: true, ince: true },
        ayakta ? null : { t: 'cizgi', p: [s, T], renk: 'yesil' },
        { t: 'cizgi', p: [q.P, K0], renk: 'yesil' },
        ayakta ? null : { t: 'vektor', a: q.P, u: PS, renk: 'turuncu' },
        !ayakta && kose ? { t: 'dik', a: K0, u: cik(s, K0), v: yon, r: 0.4, renk: 'gri' } : null,
        !ayakta && kose ? { t: 'aci', a: s, u: yon, v: kat(-1, PS), r: Math.max(1, 0.45 * d), renk: 'mor', ad: 'θ' } : null,
        { t: 'nokta', p: q.P, renk: 'kirmizi', ad: 'P' },
        { t: 'nokta', p: K0, renk: 'yesil', ad: ayakta ? 'S = K' : 'K' },
        ayakta ? null : { t: 'nokta', p: s, renk: 'turuncu', ad: 'S' },
        ayakta || !kose ? null : { t: 'nokta', p: T, r: 3.5, renk: 'yesil', ad: 'T' },
      ]);
      S.aciklama(`P${nk(q.P)} noktasının ${duz(q.n, q.D)} düzlemine uzaklığı ${say(d)}`);
      const n = {
        S: `S değişti, ${m('‖~PS‖')} değişti ama ${m('~PS · ~n')} <b>yine ${kr(psn)}</b>. S düzlemde kaldığı sürece bu sayı oynamaz, uzaklık da değişmez.`,
        K: `S tam dik ayakta: ${m('~PS')} normale paralel, θ = 0° ve ${m('‖~PS‖')} uzaklığın kendisi. Daha kısa bir yol yok.`,
      }[ne];
      sag.innerHTML =
        hukum(`d = ${kr(d)}`, 'iyi') +
        `<p class="ak-h">${duz(q.n, q.D)}<br>P = ${nk(q.P)}, S = ${nk(s)}<br>${m('~PS')} = ${nk(PS)}<br>${m('‖~PS‖')} ${l * l === Math.round(l * l) ? '= ' + uzunluk(PS) : '≈ ' + say(l)}<br>${m('~PS · ~n')} = <b>${kr(psn)}</b></p>` +
        `<p class="ak-h">d = |${kr(psn)}| / ${kok(b)} = <b>${kr(d)}</b><br><small>S'siz formül:</small><br>|${topla([...q.n.map((x, i) => x * q.P[i]), q.D])}| / ${kok(b)} = ${kr(Math.abs(pay))} / ${kok(b)} = <b>${kr(d)}</b></p>` +
        `<p class="ak-h">cos θ = d / ${m('‖~PS‖')} ≈ ${say(d / l, 3)}, &nbsp;θ ≈ ${say(der(d / l), 1)}°</p>` +
        not(n);
    }
    kur();
    ciz();
  };

  // ================================================================ 6) kesim noktası adım adım
  const KES = {
    s217: { ad: 'Soru 2.17', A: [1, 1, 0], v: [2, -1, 3], n: [2, 3, 1], D: 11 },
    s218: { ad: 'Soru 2.18', A: [2, 0, -1], v: [1, 2, -1], n: [1, -1, 2], D: -3, sag: 3 },
    e15a: { ad: 'Ek 15 (a)', A: [1, 2, 3], v: [1, -1, 2], n: [1, 3, 1], D: -10 },
    e15b: { ad: 'Ek 15 (b)', A: [1, 2, 3], v: [1, -1, 2], n: [1, 3, 1], D: -4 },
  };
  function kesimCoz(q) {
    const k = nok(q.n, q.v);
    const c = nok(q.n, q.A) + q.D;
    const t = k ? -c / k : null;
    return { k, c, t, K: t == null ? null : top(q.A, kat(t, q.v)), durum: k ? 'keser' : c ? 'paralel' : 'icinde' };
  }
  function kesimKareler(q) {
    const z = kesimCoz(q);
    const f = [];
    const S = [];
    const it = (msg, ek) => f.push(Object.assign({ msg, sat: S.slice(), t: 0 }, ek));
    const ekle = (a, b) => S.push([a, b]);
    const g = q.A.map((a, i) => prm(a, q.v[i]));
    ekle(`${kartez(q.A, q.v)} = t<br>${lin(q.n, q.sag != null ? 0 : q.D)} = ${kr(q.sag || 0)}`, 'verilenler');
    it(`<b>${q.ad}.</b> Kesim noktası hem doğruyu hem düzlemi sağlar. Doğrunun bütün noktalarını tek harfle, t ile yazacağız.`);
    ekle(g.map((x, i) => `${HARF[i]} = ${x}`).join(', &nbsp;'), 'doğruyu parametrik yaz');
    it('<b>Parametrik yaz.</b> Her kesri t\'ye eşitle, harfi yalnız bırak. Paydadaki sayı t\'nin katsayısı olur.');
    if (q.sag) {
      ekle(duz(q.n, q.D), `${kr(q.sag)}'ü sola geçir`);
      it(`<b>Düzlemi = 0 biçimine getir.</b> Sağdaki ${kr(q.sag)} sola geçince işareti değişti.`);
    }
    const yer = q.n
      .map((k, i) => {
        if (!k) return null;
        const b = Math.abs(k);
        const p = `${b === 1 ? '' : kr(b)}(${g[i]})`;
        return [k < 0, p];
      })
      .filter(Boolean)
      .map(([e, p], i) => (i ? (e ? ' − ' : ' + ') : e ? '−' : '') + p)
      .join('');
    ekle(`${yer} ${q.D < 0 ? '−' : '+'} ${kr(Math.abs(q.D))} = 0`, 'x, y, z yerine yaz');
    it('<b>Yerine yaz.</b> Düzlem denkleminde x, y, z gördüğün yere parantez içinde t\'li ifadeleri koy. Parantezi unutma: önündeki katsayı ikisini de çarpar.');
    const a = [];
    q.n.forEach((k, i) => a.push([k * q.A[i], ''], [k * q.v[i], 't']));
    a.push([q.D, '']);
    ekle(`${terim(a)} = 0`, 'parantezleri aç');
    it('<b>Parantezleri aç.</b> Her katsayıyı içerdeki iki terimle de çarp. Eksi varsa ikisinin de işareti değişir.');
    const tl = q.n.map((k, i) => k * q.v[i]).filter(Boolean);
    const sl = [...q.n.map((k, i) => k * q.A[i]), q.D].filter(Boolean);
    ekle(`${terim([[z.k, 't'], [z.c, '']])} = 0`, `t'ler: ${topla(tl)} = ${kr(z.k)}; sayılar: ${topla(sl)} = ${kr(z.c)}`);
    if (z.k) {
      it(`<b>Topla.</b> t'lerin katsayısı ${kr(z.k)}, sayıların toplamı ${kr(z.c)}.`);
      ekle(`t = ${kr(-z.c)} / ${kPar(z.k)} = <b>${kr(z.t)}</b>`, 't\'yi yalnız bırak');
      it(`<b>t = ${kr(z.t)}.</b> Bu daha cevap değil. t, doğru boyunca A'dan kaç ${m('~v')} gittiğimizi söylüyor: ${z.t < 0 ? 'ters yönde ' : ''}${kr(Math.abs(z.t))} adım.`, { t: z.t });
      ekle(q.A.map((x, i) => `${HARF[i]} = ${q.v[i] ? `${kr(x)} + ${kPar(q.v[i])}·${kPar(z.t)}` : kr(x)} = <b>${kr(z.K[i])}</b>`).join('<br>'), 't\'yi parametrik denklemlere geri yaz');
      it(`<b>Geri yaz.</b> Kesim noktası <b>${nk(z.K)}</b>.`, { t: z.t, son: 1 });
      ekle(`${topla([...q.n.map((k, i) => k * z.K[i]), q.D])} = 0`, 'kontrol: nokta düzlemi sağlıyor mu?');
      it('<b>Kontrol et.</b> Bulduğun noktayı düzlem denklemine yaz. 0 çıktıysa sonuç doğru.', { t: z.t, son: 1 });
    } else if (z.c) {
      it(`<b>t yok oldu!</b> Geriye ${kr(z.c)} = 0 kaldı. Bu <b>yanlış</b> bir eşitlik. Hiçbir t onu doğru yapamaz.`);
      ekle(`${m('~n · ~v')} = ${topla(tl)} = 0, &nbsp;${kr(z.c)} ≠ 0`, 'yorum');
      it(`<b>Ortak nokta yok.</b> Doğru düzleme <b>paralel</b>. Doğrultman normale dik olduğu için doğru düzleme hiç yaklaşmıyor. Uzaklığı: ${kr(Math.abs(z.c))} / ${kok(nok(q.n, q.n))} ≈ ${say(Math.abs(z.c) / boy(q.n))}.`, { gez: 1 });
    } else {
      it('<b>t yok oldu!</b> Geriye 0 = 0 kaldı. Bu <b>her zaman doğru</b> bir eşitlik. Her t onu sağlar.');
      ekle(`${m('~n · ~v')} = ${topla(tl)} = 0, &nbsp;0 = 0`, 'yorum');
      it('<b>Doğrunun bütün noktaları düzlemde.</b> Tek bir kesim noktası yok: doğru düzlemin <b>içinde</b> yatıyor.', { gez: 1 });
    }
    return f;
  }
  function okuma() {
    return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
  }
  V.reg.kesimAdim = function (host) {
    let sahne = null; // {view, S, sat}
    const P = new V.Player(host, {
      views: Object.entries(KES).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k2-kes',
      render(f, sure, P) {
        const q = KES[P.view];
        const z = kesimCoz(q);
        const son = z.K || q.A;
        const uz = z.K ? Math.max(3, boy(cik(z.K, q.A))) : 5;
        if (!sahne || sahne.view !== P.view) {
          P.stage.innerHTML = '<div class="k2-kg"><ol class="k2-sat"></ol><div class="k2-yan"></div></div>';
          const yan = P.stage.querySelector('.k2-yan');
          const S = V.Uzay(yan, { kapsam: uz * 0.75 + 1.4, merkez: kat(0.5, top(q.A, son)), eksen: 3, oran: 0.95, enCok: 360, izgara: false, cetvel: false, aciklama: 'Doğru ve düzlem' });
          sahne = { view: P.view, S, sat: P.stage.querySelector('.k2-sat') };
        }
        sahne.sat.innerHTML = f.sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('');
        const t1 = Math.min(0, z.t || -2) - 1.2;
        const t2 = Math.max(0, z.t || 2) + 1.2;
        const orta = z.K || cik(q.A, kat((nok(q.n, q.A) + q.D) / nok(q.n, q.n), q.n));
        const boya = (t, bitti) => {
          const p = top(q.A, kat(t, q.v));
          sahne.S.ciz([
            { t: 'duzlem', p: orta, n: q.n, boy: uz * 0.8 + 1.5, renk: 'mavi' },
            { t: 'dogru', a: q.A, v: q.v, s: [t1, t2], renk: 'turuncu', ad: 'd' },
            { t: 'vektor', a: orta, u: kat((uz * 0.28 + 0.6) / boy(q.n), q.n), renk: 'mavi', ad: '~n' },
            { t: 'nokta', p: q.A, renk: 'yesil', ad: Math.abs(t) < 1e-9 ? 't = 0' : 'A' },
            Math.abs(t) > 1e-9 ? { t: 'nokta', p, renk: 'kirmizi', r: 6, ad: bitti ? (f.son ? nk(z.K) : `t = ${kr(t)}`) : '' } : null,
          ]);
        };
        cancelAnimationFrame(sahne.a);
        const hedef = f.t || 0;
        if (f.t && !f.son && sure && !A.azalt()) {
          const t0 = performance.now();
          const adim = (n) => {
            const s = Math.max(0, Math.min(1, (n - t0) / 900));
            boya(hedef * s * s * (3 - 2 * s), s === 1);
            if (s < 1) sahne.a = requestAnimationFrame(adim);
          };
          sahne.a = requestAnimationFrame(adim);
        } else boya(f.gez ? 1.5 : hedef, true);
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(kesimKareler(KES[k]));
    };
    P.load(kesimKareler(KES.s217));
  };

  // ================================================================ 7) arakesit doğrusu
  const ARA = {
    s219: { ad: 'Soru 2.19', n1: [1, 1, 1], c1: 3, n2: [1, -1, 1], c2: 1 },
    e17: { ad: 'Ek 17', n1: [1, 1, 1], c1: 4, n2: [1, 1, -1], c2: 2 },
    e18: { ad: 'Ek 18\'in düzlemleri', n1: [1, 1, -1], c1: 1, n2: [2, -1, 3], c2: 4 },
  };
  // i. harfe k ver, kalan 2x2 sistemi çöz
  function araNokta(q, i, k) {
    const [a, b] = [0, 1, 2].filter((j) => j !== i);
    const [p, r] = [q.c1 - q.n1[i] * k, q.c2 - q.n2[i] * k];
    const D = q.n1[a] * q.n2[b] - q.n1[b] * q.n2[a];
    const o = { a, b, p, r, D };
    if (!D) {
      const x = q.n1[a] * r - q.n2[a] * p;
      const y = q.n1[b] * r - q.n2[b] * p;
      o.sonsuz = !x && !y;
      return o;
    }
    const N = [0, 0, 0];
    N[i] = k;
    N[a] = (p * q.n2[b] - q.n1[b] * r) / D;
    N[b] = (q.n1[a] * r - q.n2[a] * p) / D;
    o.N = N;
    return o;
  }
  const obeb = (a, b) => (b ? obeb(b, a % b) : Math.abs(a));
  const sade = (v) => {
    const g = v.reduce((t, x) => obeb(t, x), 0) || 1;
    const i = v.find((x) => x) < 0 ? -1 : 1;
    return v.map((x) => (i * x) / g || 0);
  };
  V.reg.arakesit = function (host) {
    const c = A.kart(host, 'İki düzlemin arakesit doğrusu');
    let k = 's219';
    let i = 2;
    let d = 0;
    A.secim(c, 'Düzlem çifti', Object.entries(ARA).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.2, eksen: 4, eksi: 0, izgara: false });
    const alt = satir(c, 'viz-row ak-sat');
    alt.append(el('span', 'viz-lbl', 'Değerini ben seçeyim:'));
    A.secim(alt, 'Hangi harfe değer verilsin?', HARF.map((h) => [h, h]), 'z', (h) => {
      i = HARF.indexOf(h);
      Kd.ad(`${h} için seçtiğin değer`);
      ciz('harf');
    });
    const kay = satir(c, 'ak-kaylar k2-tek');
    const Kd = A.kaydir(kay, 'z için seçtiğin değer', { min: -3, max: 3, val: 0 }, (x) => ((d = x), ciz('k')));
    function ciz(ne) {
      const q = ARA[k];
      const w = carp(q.n1, q.n2);
      const v = sade(w);
      // çizimin ortası: arakesitin seçilen aralıkta kalan bir noktası
      const j = [2, 0, 1].find((x) => w[x]);
      const M = araNokta(q, j, 1).N;
      const o = araNokta(q, i, d);
      S.merkez = kat(0.8, M);
      const uz = o.N ? boy(cik(o.N, M)) : 0;
      S.kapsam = Math.max(5.2, uz * 0.75 + 1.8);
      const b = S.kapsam * 1.25;
      S.ciz([
        { t: 'duzlem', p: M, u: v, v: carp(q.n1, v), boy: b, renk: 'mavi', ad: 'P₁' },
        { t: 'duzlem', p: M, u: v, v: carp(q.n2, v), boy: b, renk: 'turuncu', ad: 'P₂' },
        { t: 'dogru', a: M, v, s: [(-0.85 * S.kapsam) / boy(v), (0.85 * S.kapsam) / boy(v)], renk: 'kirmizi' },
        { t: 'vektor', a: M, u: kat(1.7 / boy(q.n1), q.n1), renk: 'mavi', ad: '~n₁' },
        { t: 'vektor', a: M, u: kat(1.7 / boy(q.n2), q.n2), renk: 'turuncu', ad: '~n₂' },
        o.N ? { t: 'nokta', p: o.N, renk: 'yesil', r: 6.5, ad: nk(o.N) } : null,
      ]);
      S.aciklama(`Arakesit doğrultmanı ${nk(v)}`);
      const den = (n, r) => `${terim([[n[o.a], HARF[o.a]], [n[o.b], HARF[o.b]]])} = ${kr(r)}`;
      let y =
        `<p class="ak-h">P₁: ${lin(q.n1)} = ${kr(q.c1)}<br>P₂: ${lin(q.n2)} = ${kr(q.c2)}<br>${m('~n₁ × ~n₂')} = ${nk(w)}, doğrultman <b>${nk(v)}</b></p>` +
        `<p class="ak-h"><small>${HARF[i]} = ${kr(d)} yazınca kalan sistem</small><br>${den(q.n1, o.p)}<br>${den(q.n2, o.r)}</p>`;
      let n = '';
      if (o.N) {
        y += hukum(`Nokta: ${nk(o.N)}`, 'iyi') + `<p class="ak-h">${kartez(o.N, v)}</p>`;
        if (ne === 'k') n = 'Başka değer seçtin, başka nokta buldun. Ama nokta <b>aynı kırmızı doğrunun</b> üstünde kaydı: denklem farklı görünür, doğru aynıdır.';
        else if (ne === 'harf') n = `${HARF[i]} harfine değer vermek de işe yarıyor, çünkü doğrultmanın ${HARF[i]} bileşeni (${kr(v[i])}) sıfır değil.`;
      } else if (o.sonsuz) {
        y += hukum('Tek çözüm yok', 'orta');
        n = `İki denklem aynı denklem oldu. Arakesit boyunca ${HARF[i]} zaten hep ${kr(d)}. Noktayı bulmak için <b>başka bir harfe</b> değer ver.`;
      } else {
        y += hukum('Çelişki: çözüm yok', 'ko');
        n = `Doğrultmanın ${HARF[i]} bileşeni <b>0</b>: doğru boyunca ${HARF[i]} hiç değişmiyor ve ${kr(d)} değerini hiç almıyor. Düzlemler kesişiyor, yalnız <b>yanlış harfi seçtin</b>. Başka harfe değer ver.`;
      }
      sag.innerHTML = y + not(n);
    }
    ciz();
  };

  // ================================================================ 8) hangi formül?
  const F = {
    pd: `ℓ = ${m('‖~AP × ~v‖ / ‖~v‖')}`,
    pz: `d = |Ax₀ + By₀ + Cz₀ + D| / ${m('‖~n‖')}`,
    pp: `d = |D₂ − D₁| / ${m('‖~n‖')}`,
    vn: m('~n = ~v'),
    nv: m('~v = ~n'),
    ab: m('~v = ~AB'),
    abc: m('~n = ~AB × ~AC'),
    nn: m('~v = ~n₁ × ~n₂'),
    ac: `cos θ = ${m('|~u · ~v| / (‖~u‖ ‖~v‖)')}`,
    sf: m('~n · ~v = 0') + ' mı?',
    or: m('~v ∥ ~n') + ' mi? (oranlar)',
    pa: 'Parametrik yaz, düzlemde yerine koy',
    nd: m('~n₁ · ~n₂ = 0'),
    no: m('~n₁ ∥ ~n₂') + ' (oranlar)',
  };
  const SORU = [
    { s: 'P(1, 0, 2) noktasının x + 2y − 2z + 4 = 0 düzlemine uzaklığı?', d: 'pz', y: { pd: 'Bu formül <b>doğruya</b> uzaklık içindir. Burada doğrultman yok, normal var.', pp: 'Bu formül iki düzlem ister. Elinde bir nokta ve bir düzlem var.', sf: 'Bu, paralellik testidir. Soru bir sayı istiyor.' }, n: 'Nokta + düzlem + uzaklık. Noktayı denklemin soluna yaz, mutlak değerini al, normalin boyuna böl.' },
    { s: 'A(1, 3, 5), B(4, 2, 1), C(−1, 2, −3) noktalarından geçen düzlem?', d: 'abc', y: { ab: 'Tek vektör yalnız bir <b>doğrunun</b> yönünü verir. Düzlem için ona dik bir normal gerekir.', nn: 'Elinde iki düzlem yok, üç nokta var. İki normalin çarpımı arakesit içindir.', vn: 'Verilen bir doğru yok, normali kendin üretmelisin.' }, n: 'Üç nokta → düzlemin içinden iki vektör → vektörel çarpım → normal.' },
    { s: 'P(2, 3, 5) noktasından geçen, (x−1)/4 = (y−2)/(−1) = (z+1)/6 doğrusuna dik düzlem?', d: 'vn', y: { sf: 'Bu şart doğru düzleme <b>paralelken</b> olur. Burada dik.', abc: 'Üç nokta yok. Normal zaten hazır: doğrunun yönü.', pa: 'Kesim noktası sorulmuyor.' }, n: 'Düzlem doğruya dikse doğrunun yönü düzlemin normalidir.' },
    { s: 'x + y + z = 3 ile x − y + z = 1 düzlemlerinin arakesit doğrusu?', d: 'nn', y: { nd: 'Bu, düzlemlerin <b>dik</b> olup olmadığını sınar. Doğruyu vermez.', pp: 'Bu düzlemler paralel değil, aralarında uzaklık yok.', ab: 'İki nokta verilmemiş. Yönü normallerden bulmalısın.' }, n: 'Arakesit iki normale de diktir. İki vektöre dik yön: vektörel çarpım. Nokta için z = 0 dene.' },
    { s: 'P(2, 3, −1) noktasının (x−1)/1 = (y−2)/1 = (z−13)/4 doğrusuna uzaklığı?', d: 'pd', y: { pz: 'Bu formül <b>düzleme</b> uzaklık içindir. Verilen şey üç kesirli, yani doğru.', ac: 'Açı sorulmuyor.', pa: 'Burada düzlem yok ki yerine koyasın.' }, n: 'Nokta + doğru + uzaklık. Doğrudan bir A noktası al, alanı tabana böl.' },
    { s: '(x−1)/2 = (y−1)/(−1) = z/3 doğrusu 2x + 3y + z + 11 = 0 düzlemini nerede keser?', d: 'pa', y: { sf: 'Bu yalnız paralel olup olmadığını söyler. Kesim <b>noktasını</b> vermez.', pz: 'Uzaklık sorulmuyor.', nn: 'Bir tek düzlem var. Arakesit için iki düzlem gerekir.' }, n: 'Doğrunun noktalarını t ile yaz, düzleme koy, t\'yi bul, geri yaz.' },
    { s: '(x−1)/2 = y/3 = (z+1)/(−1) doğrusu x − y − z + 7 = 0 düzlemine paralel mi?', d: 'sf', y: { or: 'Oranların eşit olması doğrunun düzleme <b>dik</b> olması demektir.', nd: 'Bu iki <b>düzlem</b> içindir. Burada bir doğru ve bir düzlem var.', ac: 'Bu iki doğrunun açısıdır.' }, n: 'Doğru düzleme paralel ⇔ doğrultman normale dik. 0 çıkarsa bir de noktayı dene: içinde de olabilir.' },
    { s: '(x−1)/2 = y/3 = (z+1)/(−1) doğrusu 4x + 6y − 2z + 5 = 0 düzlemine dik mi?', d: 'or', y: { sf: 'Skaler çarpımın 0 olması doğrunun düzleme <b>paralel</b> olması demektir.', no: 'Bu iki düzlemin paralelliğidir.', pa: 'Bu kesim noktasını bulur, dikliği söylemez.' }, n: 'Doğru düzleme dik ⇔ doğrultman normale paralel. 2/4 = 3/6 = −1/(−2), oranlar eşit: dik.' },
    { s: 'A(1, 3, −1) ve B(3, 5, 6) noktalarından geçen doğru?', d: 'ab', y: { abc: 'İki nokta bir <b>doğru</b> belirler. Vektörel çarpım düzlem için gerekir.', nv: 'Verilen bir düzlem yok.', pd: 'Uzaklık sorulmuyor.' }, n: 'Yön: bitiş eksi başlangıç. Nokta: A ya da B, ikisi de olur.' },
    { s: '10x + 2y − 2z = 5 ile 5x + y − z = 1 düzlemleri arasındaki uzaklık?', d: 'pp', y: { pd: 'Burada doğru yok, iki düzlem var.', nn: 'Bu, arakesitin yönüdür. Paralel düzlemlerin arakesiti yoktur.', nd: 'Bu, diklik testidir. Bu düzlemler paralel.' }, n: 'Paralel iki düzlem. <b>Önce katsayıları eşitle</b> (ikinciyi 2 ile çarp), sonra D\'leri çıkar.' },
    { s: '2x + my + 3z + 4 = 0 ile −nx + 4y + z + 2 = 0 dik ise m ile n bağıntısı?', d: 'nd', y: { no: 'Oranlar <b>paralel</b> düzlemler içindir.', sf: 'Bu doğru ile düzlem içindir. Burada iki düzlem var.', nn: 'Arakesit sorulmuyor.' }, n: 'Düzlemler dik ⇔ normaller dik ⇔ skaler çarpım 0: 4m − 2n + 3 = 0.' },
    { s: 'P(1, 0, −2) noktasından geçen, 3x − 2y + z = 5 düzlemine dik doğru?', d: 'nv', y: { sf: 'Bu şart düzleme <b>paralel</b> doğrular içindir.', ab: 'İkinci nokta verilmemiş. Yönü düzlem söylüyor.', pz: 'Uzaklık sorulmuyor.' }, n: 'Doğru düzleme dikse normalin yönünde gider: paydalara 3, −2, 1 yaz.' },
  ];
  V.reg.formulSec = function (host) {
    const c = A.kart(host, 'Hangi soruda hangi formül?');
    const ust = el('div', 'k2-qust');
    const govde = el('div', 'viz-stage ak-sahne k2-q');
    const sag = A.canli();
    const alt = satir(c);
    c.prepend(ust, govde, sag);
    let i = 0;
    const durum = SORU.map(() => null); // null | 'd' (ilk denemede) | 'y' (yanlıştan sonra)
    const tamam = SORU.map(() => false);
    const bG = A.dugme(alt, '‹ Önceki', () => git(i - 1));
    const bI = A.dugme(alt, 'Sonraki soru ›', () => git(i + 1), 'primary-soft');
    A.dugme(alt, 'İpucu', () => ipucu());
    A.dugme(alt, 'Baştan başla', () => {
      durum.fill(null);
      tamam.fill(false);
      git(0);
    });
    const git = (j) => {
      i = (j + SORU.length) % SORU.length;
      ciz();
    };
    function ozet() {
      const d = durum.filter((x) => x === 'd').length;
      const b = tamam.filter(Boolean).length;
      ust.innerHTML = `<span>Soru <b>${i + 1}</b> / ${SORU.length}</span><span class="k2-nk" aria-hidden="true">${SORU.map((_, j) => `<i class="${j === i ? 'on ' : ''}${tamam[j] ? durum[j] : ''}"></i>`).join('')}</span><span>İlk denemede doğru: <b>${d}</b> / ${b}</span>`;
    }
    function ciz() {
      const q = SORU[i];
      // doğru seçeneğin yeri soruya göre değişsin
      const l = Object.keys(q.y);
      l.splice((i * 7 + 2) % 4, 0, q.d);
      ozet();
      sag.innerHTML = '';
      govde.innerHTML = `<p class="k2-soru">${q.s}</p>`;
      const g = el('div', 'k2-sec');
      l.forEach((k) => {
        const b = el('button', 'k2-b', F[k]);
        b.type = 'button';
        if (tamam[i] && k === q.d) b.classList.add('dogru');
        b.onclick = () => {
          if (k === q.d) {
            b.classList.add('dogru');
            if (!tamam[i]) {
              tamam[i] = true;
              durum[i] = durum[i] || 'd';
            }
            const bitti = tamam.every(Boolean);
            sag.innerHTML = hukum('Doğru', 'iyi') + `<p>${q.n}</p>` + (bitti ? not(`Hepsini bitirdin. İlk denemede doğru: ${durum.filter((x) => x === 'd').length} / ${SORU.length}.`) : '');
          } else {
            b.classList.add('yanlis');
            if (!tamam[i]) durum[i] = 'y';
            sag.innerHTML = hukum('Bu değil', 'ko') + `<p>${q.y[k]}</p>`;
          }
          ozet();
        };
        g.append(b);
      });
      govde.append(g);
      if (tamam[i]) sag.innerHTML = `<p>${q.n}</p>`;
      bG.disabled = false;
      bI.disabled = false;
    }
    function ipucu() {
      const s = SORU[i].s;
      const kesirli = /\)\/|\/3|\/2 =/.test(s);
      const duzlem = /= 0|= 1|= 3|= 5|düzlem/.test(s);
      sag.innerHTML = not(
        `Üç şeyi sırayla sor. <b>1)</b> Ne verilmiş? ${kesirli ? 'Kesirli eşitlik var: bir <b>doğru</b>, paydaları yönü. ' : ''}${duzlem ? 'Düzlem geçiyor: katsayıları <b>normaldir</b>. ' : ''}${!kesirli && !duzlem ? 'Yalnız noktalar. ' : ''}<b>2)</b> Ne isteniyor: denklem mi, durum mu, sayı mı? <b>3)</b> Şart “dik” mi “paralel” mi?`
      );
    }
    ciz();
  };

  V.k2 = { CIFT2, ikiDurum, ND, NDZ, KES, kesimCoz, kesimKareler, ARA, araNokta, sade, SORU, F, kartez, duz }; // tex/dogrula/konu02.py bunları okur
})();

/* Konu 3 arayüzleri: silindirKur, kesitGez, isaretYuzey, yuzeyTani, tanimaTesti */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek } = A;
  const PI2 = 2 * Math.PI;
  const HARF = ['x', 'y', 'z'];
  const kr = (h) => h + '<sup>2</sup>';
  const fr = (a, b) => `<span class="k3-f"><span>${a}</span><span>${b}</span></span>`;
  const hukum = (t, c) => `<p class="ak-hukum ${c || ''}">${t}</p>`;
  const not = (t) => (t ? `<p class="ak-not">${t}</p>` : '');
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };

  // ================================================================ ortak: yüzeyler ve kesitler
  // Eksen e olan yüzeyde (u, v, w): w eksen boyunca, u ve v kalan iki harf (sırasıyla).
  const yer = (e, u, v, w) => (e === 2 ? [u, v, w] : e === 0 ? [w, u, v] : [u, w, v]);

  /* tip: elipsoid, tek, cift, koni, ep, hp, sile, silp, silh. a, b: u ve v yarı eksenleri, c: w yönü.
     M merkez, H eksen boyunca en çok, L yana doğru en çok. Dönen: {n: çizim nesneleri, kutu: [U, V, W] çizilen sınırlar} */
  function yuzey(tip, a, b, c, o) {
    o = Object.assign({ e: 2, M: [0, 0, 0], H: 4, L: 5.5, renk: 'mavi', donuk: 0.13, yon: 1 }, o);
    const m = Math.max(a, b);
    const n = [];
    let kutu = [o.L, o.L, o.H];
    const ekle = (f, s, q, ns, nq) =>
      n.push({ t: 'yuzey', renk: o.renk, donuk: o.donuk, s, q, ns: ns || 12, nq: nq || 24, f: (x, y) => A.top(o.M, yer(o.e, ...f(x, y))) });
    if (tip === 'elipsoid') {
      ekle((t, f) => [a * Math.sin(t) * Math.cos(f), b * Math.sin(t) * Math.sin(f), c * Math.cos(t)], [0, Math.PI], [0, PI2], 14);
      kutu = [a, b, c];
    } else if (tip === 'tek') {
      const t = Math.min(Math.asinh(o.H / c), Math.acosh(Math.max(1.05, o.L / m)));
      ekle((s, f) => [a * Math.cosh(s) * Math.cos(f), b * Math.cosh(s) * Math.sin(f), c * Math.sinh(s)], [-t, t], [0, PI2], 14);
      kutu = [a * Math.cosh(t), b * Math.cosh(t), c * Math.sinh(t)];
    } else if (tip === 'cift') {
      const t = Math.min(Math.acosh(Math.max(1.02, o.H / c)), Math.asinh(o.L / m));
      for (const y of [1, -1]) ekle((s, f) => [a * Math.sinh(s) * Math.cos(f), b * Math.sinh(s) * Math.sin(f), y * c * Math.cosh(s)], [0, t], [0, PI2], 8);
      kutu = [a * Math.sinh(t), b * Math.sinh(t), c * Math.cosh(t)];
    } else if (tip === 'koni') {
      const h = Math.min(o.H, (o.L * c) / m);
      for (const y of o.yari ? [1] : [1, -1]) ekle((s, f) => [(a * s * Math.cos(f)) / c, (b * s * Math.sin(f)) / c, y * s], [0, h], [0, PI2], 8);
      kutu = [(a * h) / c, (b * h) / c, h];
    } else if (tip === 'ep') {
      const r = Math.min(Math.sqrt(o.H), o.L / m);
      ekle((s, f) => [a * s * Math.cos(f), b * s * Math.sin(f), o.yon * s * s], [0, r], [0, PI2], 9);
      kutu = [a * r, b * r, r * r];
    } else if (tip === 'hp') {
      const x = Math.min(3, a * Math.sqrt(o.H / c));
      const y = Math.min(3, b * Math.sqrt(o.H / c));
      ekle((s, q) => [s, q, o.yon * c * ((s * s) / (a * a) - (q * q) / (b * b))], [-x, x], [-y, y], 16, 16);
      kutu = [x, y, o.H];
    } else if (tip === 'sile') {
      const h = o.h || 3;
      ekle((s, f) => [a * Math.cos(f), b * Math.sin(f), s], [-h, h], [0, PI2], 8, 28);
      kutu = [a, b, h];
    } else if (tip === 'silp') {
      const h = o.h || 3; // v = yon·u²/a²
      const u = a * Math.sqrt(o.H);
      ekle((s, x) => [x, (o.yon * x * x) / (a * a), s], [-h, h], [-u, u], 8, 20);
      kutu = [u, o.H, h];
    } else if (tip === 'silh') {
      const h = o.h || 3; // −u²/a² + v²/b² = 1
      const t = Math.min(Math.asinh(3.5 / a), Math.acosh(Math.max(1.05, 5.5 / b)));
      for (const y of [1, -1]) ekle((s, q) => [a * Math.sinh(q), y * b * Math.cosh(q), s], [-h, h], [-t, t], 8, 14);
      kutu = [a * Math.sinh(t), b * Math.cosh(t), h];
    }
    return { n, kutu };
  }

  // p·u² + q·v² + d·v = R eğrisi: türü ve [u, v] noktalarından yollar
  const SIFIR = 1e-9;
  const es = (x) => (Math.abs(x * 100 - Math.round(x * 100)) < 1e-7 ? '= ' : '≈ '); // yuvarlandıysa ≈
  function konik(p, q, d, R, L) {
    const s = (x) => (Math.abs(x) < SIFIR ? 0 : Math.sign(x));
    if (s(R) === 0) R = 0;
    const N = 96;
    const uzun = L * 3;
    if (d) {
      if (!p && !q) return { tur: 'dogru', yol: [[[-uzun, R / d], [uzun, R / d]]] };
      const y = []; // v = (R − p u²)/d
      for (let i = 0; i <= N; i++) {
        const u = -L + (2 * L * i) / N;
        y.push([u, (R - p * u * u) / d]);
      }
      return { tur: 'parabol', yon: s(-p / d), tepe: R / d, yol: [y] };
    }
    if (!p || !q) { // yalnız bir kare: paralel doğrular
      const k = p || q;
      const x = R / k;
      if (x < 0) return { tur: 'bos', yol: [] };
      const d1 = (t) => (p ? [[t, -uzun], [t, uzun]] : [[-uzun, t], [uzun, t]]);
      return x === 0 ? { tur: 'tekdogru', yol: [d1(0)], deger: 0 } : { tur: 'paralel', yol: [d1(Math.sqrt(x)), d1(-Math.sqrt(x))], deger: Math.sqrt(x) };
    }
    if (p * q > 0) {
      const S = R / p;
      const T = R / q;
      if (R === 0) return { tur: 'nokta', yol: [] };
      if (S < 0) return { tur: 'bos', yol: [] };
      const [a, b] = [Math.sqrt(S), Math.sqrt(T)];
      const y = [];
      for (let i = 0; i <= N; i++) y.push([a * Math.cos((PI2 * i) / N), b * Math.sin((PI2 * i) / N)]);
      return { tur: Math.abs(a - b) < 1e-9 ? 'cember' : 'elips', a, b, yol: [y] };
    }
    if (R === 0) {
      const g = Math.sqrt(-p / q);
      return { tur: 'kesisen', egim: g, yol: [[[-uzun, -uzun * g], [uzun, uzun * g]], [[-uzun, uzun * g], [uzun, -uzun * g]]] };
    }
    const uYon = R / p > 0; // hangi harfin eksenini keser
    const a = Math.sqrt(Math.abs(R / p));
    const b = Math.sqrt(Math.abs(R / q));
    const t = Math.asinh((3 * L) / Math.min(a, b));
    const kol = (y) => {
      const o = [];
      for (let i = 0; i <= N; i++) {
        const z = -t + (2 * t * i) / N;
        o.push(uYon ? [y * a * Math.cosh(z), b * Math.sinh(z)] : [a * Math.sinh(z), y * b * Math.cosh(z)]);
      }
      return o;
    };
    return { tur: 'hiperbol', uYon, a, b, yol: [kol(1), kol(-1)] };
  }
  // yolu |u| ≤ U, |v| ≤ W kutusunda tut; sınırda doğru parçasını kes
  function kirp(yol, U, W) {
    const o = [];
    yol.forEach((y) => {
      let p = [];
      const bitir = () => (p.length > 1 && o.push(p), (p = []));
      for (let i = 1; i < y.length; i++) {
        const [a, b] = [y[i - 1], y[i]];
        let [t0, t1] = [0, 1];
        const D = [b[0] - a[0], b[1] - a[1]];
        let ic = true;
        [[-D[0], a[0] + U], [D[0], U - a[0]], [-D[1], a[1] + W], [D[1], W - a[1]]].forEach(([g, h]) => {
          if (Math.abs(g) < 1e-12) ic = ic && h >= -1e-9;
          else if (g < 0) t0 = Math.max(t0, h / g);
          else t1 = Math.min(t1, h / g);
        });
        if (!ic || t0 > t1) {
          bitir();
          continue;
        }
        const nk = (t) => [a[0] + t * D[0], a[1] + t * D[1]];
        if (!p.length || t0 > 0) {
          bitir();
          p.push(nk(t0));
        }
        p.push(nk(t1));
        if (t1 < 1) bitir();
      }
      bitir();
    });
    return o;
  }

  // ================================================================ 1) silindir: doğru eğri boyunca kayar
  // u, v: denklemde bulunan iki harf (sırayla)
  const SIL = {
    cember: { ad: 'Çember', isim: 'dairesel silindir', s: [0, PI2], f: (t) => [[2 * Math.cos(t), 2 * Math.sin(t)]], den: (u, v) => `${kr(u)} + ${kr(v)} = 4`, koy: (p) => `${kare(p[0])} + ${kare(p[1])} = 4` },
    elips: { ad: 'Elips', isim: 'eliptik silindir', s: [0, PI2], f: (t) => [[3 * Math.cos(t), 1.5 * Math.sin(t)]], den: (u, v) => `${kr(u)} + 4${kr(v)} = 9`, koy: (p) => `${kare(p[0])} + 4·${kare(p[1])} = 9` },
    parabol: { ad: 'Parabol', isim: 'parabolik silindir', s: [-1.7, 1.7], f: (t) => [[t, t * t]], den: (u, v) => `${v} = ${kr(u)}`, koy: (p) => `${say(p[1])} = ${kare(p[0])}` },
    hiperbol: { ad: 'Hiperbol', isim: 'hiperbolik silindir', s: [-1.7, 1.7], f: (t) => [[Math.sinh(t), Math.cosh(t)], [Math.sinh(t), -Math.cosh(t)]], den: (u, v) => `−${kr(u)} + ${kr(v)} = 1`, koy: (p) => `−${kare(p[0])} + ${kare(p[1])} = 1` },
  };
  const kare = (x) => (x < 0 ? `(${say(x)})` : say(x)) + '<sup>2</sup>';
  V.reg.silindirKur = function (host) {
    const c = A.kart(host, 'Silindir: bir doğru eğri boyunca kayar');
    const s = { eg: 'cember', e: 2, t: 0.3, h: 1 };
    const ust = satir(c, 'viz-row k3-ust');
    A.secim(ust, 'Dayanak eğrisi', Object.entries(SIL).map(([k, q]) => [k, q.ad]), s.eg, (k) => ((s.eg = k), dur(), ciz('eg')));
    A.secim(ust, 'Denklemde olmayan harf', HARF.map((h, i) => [String(i), h + ' yok']), '2', (k) => ((s.e = +k), dur(), ciz('e')));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4.6, merkez: [0, 0, 0.3], eksen: 3, eksi: 3, bakis: [32, 20], cetvel: false });
    const kay = satir(c, 'ak-kaylar');
    const Kt = A.kaydir(kay, 'Doğrunun eğri üzerindeki yeri', { min: 0, max: 100, val: 30, yaz: (v) => '%' + v }, (v) => ((s.t = v / 100), dur(), ciz('t')));
    const Kh = A.kaydir(kay, 'Noktanın doğru üzerindeki yeri', { min: -2.5, max: 2.5, step: 0.5, val: 1 }, (v) => ((s.h = v), ciz('h')));
    const r = satir(c);
    let z = 0;
    const b = A.dugme(r, 'Doğruyu kaydır', () => (z ? dur() : oyna()), 'primary-soft');
    A.dugme(r, 'Yüzeyin tamamı', () => (dur(), (s.t = 1), Kt.set(100), ciz('t')));
    function dur() {
      if (!z) return;
      cancelAnimationFrame(z);
      z = 0;
      b.textContent = 'Doğruyu kaydır';
    }
    function oyna() {
      if (A.azalt()) return (s.t = 1), Kt.set(100), ciz('t');
      const t0 = performance.now();
      b.textContent = 'Durdur';
      const ad = (t) => {
        s.t = Math.max(0, Math.min(1, (t - t0) / 4500));
        Kt.set(Math.round(s.t * 100));
        ciz('t', s.t < 1);
        if (s.t < 1 && host.isConnected) z = requestAnimationFrame(ad);
        else dur();
      };
      z = requestAnimationFrame(ad);
    }
    function ciz(ne, sessiz) {
      const q = SIL[s.eg];
      const T = q.s[0] + (q.s[1] - q.s[0]) * s.t;
      const kol = q.f(0).length;
      const L = 2.6;
      const N = [];
      const K = [];
      for (let i = 0; i < kol; i++) {
        if (s.t > 0.01) N.push({ t: 'yuzey', renk: 'mavi', donuk: 0.16, ns: 5, nq: Math.max(2, Math.round(30 * s.t)), s: [-L, L], q: [q.s[0], T], f: (w, t) => yer(s.e, ...q.f(t)[i], w) });
        N.push({ t: 'egri', renk: 'kirmizi', s: q.s, n: 60, f: (t) => yer(s.e, ...q.f(t)[i], 0) });
        const p = q.f(T)[i];
        N.push({ t: 'cizgi', renk: 'turuncu', p: [yer(s.e, ...p, -L), yer(s.e, ...p, L)] });
        K.push(p);
      }
      const p = K[0].map((x) => Math.round(x * 100) / 100);
      N.push({ t: 'nokta', renk: 'yesil', p: yer(s.e, ...K[0], s.h), ad: 'P' });
      S.ciz(N);
      const [u, v] = HARF.filter((_, i) => i !== s.e);
      const w = HARF[s.e];
      S.aciklama(`${q.isim}, ${w} eksenine paralel`);
      if (sessiz) return;
      sag.innerHTML =
        `<p class="ak-buyuk">${q.den(u, v)}</p>` +
        hukum(`${q.isim[0].toLocaleUpperCase('tr') + q.isim.slice(1)}, ${w} eksenine paralel`, 'iyi') +
        `<p>Kırmızı eğri <b>${u}${v} düzleminde</b> duruyor. Turuncu doğru <b>${w} eksenine paralel</b> ve hiç eğilmeden kayıyor.</p>` +
        `<p class="ak-h">P = ${vek(yer(s.e, ...p, s.h))}<br>Yerine koy: ${q.koy(p)}${p.every((x) => Number.isInteger(x * 2)) ? ' ✓' : ' (yuvarlanmış)'}</p>` +
        not(
          ne === 'h'
            ? `Yalnız ${w} değişti. Yukarıdaki hesapta ${w} <b>hiç yok</b>, bu yüzden eşitlik bozulmadı: P hâlâ yüzeyde.`
            : ne === 'e'
              ? `Eksik harfi ${w} yaptın: yüzey ${w} eksenine paralel döndü. Dayanak eğrisi de kalan harflerin, ${u} ile ${v}'nin düzlemine geçti.`
              : ne === 'eg'
                ? `Eğri değişti, doğrunun yönü değişmedi. Silindirin adını <b>eğri</b>, yönünü <b>eksik harf</b> belirler.`
                : `Doğru, eğrinin her noktasından geçerek yüzeyi süpürüyor. Doğru eğrinin neresinde olursa olsun yönü aynı.`
        );
    }
    ciz('t');
  };

  // ================================================================ 2) kesit gezgini
  // isaret: x², y², z² katsayılarının işareti (0: yok), z1: z'nin birinci dereceden terimi
  const YUZ = {
    elipsoid: { ad: 'Elipsoid', i: [1, 1, 1], R: 1, v: [2, 3, 2] },
    tek: { ad: 'Tek kanatlı hiperboloid', i: [1, 1, -1], R: 1, v: [1, 1.5, 1.5] },
    cift: { ad: 'Çift kanatlı hiperboloid', i: [1, 1, -1], R: -1, v: [1.5, 2, 1.5] },
    koni: { ad: 'Koni', i: [1, 1, -1], R: 0, v: [1, 1.5, 1.5] },
    ep: { ad: 'Eliptik paraboloid', i: [1, 1, 0], z1: 1, R: 0, v: [1, 1.5, 1] },
    hp: { ad: 'Hiperbolik paraboloid (eyer)', i: [1, -1, 0], z1: 1, R: 0, v: [1.5, 1.5, 1] },
    sile: { ad: 'Eliptik silindir', i: [1, 1, 0], R: 1, v: [2, 3, 1] },
    silp: { ad: 'Parabolik silindir', i: [1, 0, 0], z1: 1, R: 0, v: [1, 1, 1] },
    silh: { ad: 'Hiperbolik silindir', i: [-1, 1, 0], R: 1, v: [1.5, 1, 1] },
  };
  const kat2 = (x) => say(x * x, 4); // payda
  const terim = (i, h, pay, ilk) => `${i < 0 ? '− ' : ilk ? '' : '+ '}${pay === 1 ? kr(h) : fr(kr(h), kat2(pay))}`;
  function denklem(q, v, atla) {
    const p = [];
    q.i.forEach((x, j) => x && j !== atla && p.push(terim(x, HARF[j], v[j], !p.length)));
    return p.join(' ');
  }
  const sagZ = (tip, v) => (tip === 'hp' && v[2] !== 1 ? fr('z', say(v[2])) : 'z');
  // yüzeyi HARF[d] = k ile kes: kalan harfler (u, v), p u² + q v² + e v = R
  function kesit(tip, v, d, k, L) {
    const q = YUZ[tip];
    const kats = q.i.map((x, j) => x / (v[j] * v[j]));
    const cz = tip === 'hp' ? v[2] : 1;
    const [a, b] = [0, 1, 2].filter((j) => j !== d);
    let R = q.R - kats[d] * k * k;
    if (q.z1 && d === 2) R += k / cz;
    R = Math.abs(R) < SIFIR ? 0 : R;
    const lin = q.z1 && d !== 2 ? -1 / cz : 0; // sol tarafa geçmiş −z/c
    return Object.assign({ R, u: HARF[a], w: HARF[b], ka: kats[a], kb: kats[b], cz }, konik(kats[a], kats[b], lin, R, L || 7));
  }
  const TUR = { elips: 'Elips', cember: 'Çember', hiperbol: 'Hiperbol', parabol: 'Parabol', kesisen: 'Kesişen iki doğru', paralel: 'Paralel iki doğru', tekdogru: 'Tek doğru', dogru: 'Tek doğru', nokta: 'Tek nokta', bos: 'Kesit yok' };
  function neden(K, k, hd) {
    const s = say(K.R);
    switch (K.tur) {
      case 'elips':
      case 'cember':
        return `Sol tarafta iki kare toplanıyor, sağ taraf artı (${s}). Yarı eksenler: ${K.u} yönünde <b>${say(K.a)}</b>, ${K.w} yönünde <b>${say(K.b)}</b>.`;
      case 'hiperbol':
        return `Kareler <b>ters işaretli</b>, sağ taraf ${s}, yani 0 değil. ${K.R < 0 ? 'Sağ taraf eksi olduğu için iki tarafı −1 ile çarp: işaretler döner. ' : ''}Hiperbol <b>${K.uYon ? K.u : K.w}</b> yönüne açılır, tepeleri ${K.uYon ? K.u : K.w} = ∓${say(K.uYon ? K.a : K.b)}.`;
      case 'kesisen':
        return `Kareler ters işaretli ve sağ taraf <b>0</b>: hiperbol iki doğruya büzüldü, ${K.w} = ∓${Math.abs(K.egim - 1) < 1e-9 ? '' : say(K.egim) + '·'}${K.u}.`;
      case 'parabol':
        return `${K.w} karesiz, ${K.u} kareli: parabol. ${K.yon > 0 ? '<b>Yukarı</b>' : '<b>Aşağı</b>'} açılıyor, tepesi ${K.w} = ${say(K.tepe)}.`;
      case 'paralel':
        return `Kesit denkleminde yalnız bir harf kaldı. Öbürü serbest: iki paralel doğru.`;
      case 'tekdogru':
        return `Sağ taraf 0: iki doğru birleşip tek doğru oldu.`;
      case 'dogru':
        return `${K.w} sabit kaldı, ${K.u} serbest: tek doğru, ${K.w} = ${say(K.yol[0][0][1])}.`;
      case 'nokta':
        return `İki karenin toplamı 0. İkisi de 0 olmak zorunda: tek nokta.`;
      default:
        return `Sol taraf en az 0, sağ taraf <b>eksi</b> (${s}). Hiçbir nokta sağlamaz: ${hd} = ${say(k)} düzlemi yüzeye değmiyor.`;
    }
  }
  V.reg.kesitGez = function (host) {
    const c = A.kart(host, 'Yüzey kesit gezgini');
    const s = { tip: 'elipsoid', v: YUZ.elipsoid.v.slice(), d: 2, k: 1 };
    const ust = satir(c, 'viz-row k3-ust');
    const sec = el('select', 'k3-sec');
    sec.setAttribute('aria-label', 'Yüzey');
    Object.entries(YUZ).forEach(([k, q]) => sec.append(new Option(q.ad, k)));
    sec.onchange = () => {
      s.tip = sec.value;
      s.v = YUZ[s.tip].v.slice();
      eski = '';
      ayar();
      ciz();
    };
    ust.append(sec);
    let eski = '';
    A.secim(ust, 'Kesen düzlem', [['2', 'z = k'], ['0', 'x = k'], ['1', 'y = k']], '2', (k) => {
      s.d = +k;
      eski = '';
      ayar();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.7, merkez: [0, 0, 0.2], eksen: 4, eksi: 4, cetvel: false, izgara: false, bakis: [32, 18] });
    const iciN = el('div', 'k3-duz');
    sol.append(iciN);
    const D = V.Duzlem(iciN, { x: [-6, 6], y: [-4.5, 4.5], enCok: 230, aciklama: 'Kesit eğrisi' });
    const kay = satir(c, 'ak-kaylar dort');
    const Kk = A.kaydir(kay, 'k', { min: -4, max: 4, step: 0.25, val: s.k }, (v) => ((s.k = v), ciz()));
    const Ka = ['a', 'b', 'c'].map((h, i) => A.kaydir(kay, h, { min: 1, max: 3, step: 0.5, val: s.v[i] }, (v) => ((s.v[i] = v), (eski = ''), ciz())));
    function ayar() {
      const q = YUZ[s.tip];
      Ka.forEach((K, i) => {
        K.set(s.v[i]);
        K.el.hidden = !(q.i[i] || (i === 2 && s.tip === 'hp'));
      });
      Kk.ad(`k <small>(${HARF[s.d]} = k)</small>`);
    }
    function ciz() {
      const q = YUZ[s.tip];
      const [a, b, cc] = s.v;
      // silp'te v harfi z'dir: eksen y. öbürlerinde eksen z
      const Y = s.tip === 'silp' ? yuzey('silp', a, 1, 1, { e: 1 }) : yuzey(s.tip, a, b, cc, {});
      const kut = s.tip === 'silp' ? [Y.kutu[0], Y.kutu[2], Y.kutu[1]] : Y.kutu;
      const K = kesit(s.tip, s.v, s.d, s.k);
      const [iu, iv] = [0, 1, 2].filter((j) => j !== s.d);
      const uc = (u, v) => {
        const p = [0, 0, 0];
        p[iu] = u;
        p[iv] = v;
        p[s.d] = s.k;
        return p;
      };
      const boyU = Math.min(4.6, kut[iu] + 0.6);
      const boyV = Math.min(4.6, kut[iv] + 0.6);
      const N = Y.n.slice();
      const kf = 6;
      for (let i = 0; i < kf; i++)
        for (let j = 0; j < kf; j++) {
          const g = (x, y) => uc(boyU * ((2 * x) / kf - 1), boyV * ((2 * y) / kf - 1));
          N.push({ t: 'cokgen', renk: 'turuncu', donuk: 0.13, p: [g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)] });
        }
      const goster = Math.abs(s.k) <= kut[s.d] + 1e-6;
      if (goster) kirp(K.yol, kut[iu] + 1e-6, kut[iv] + 1e-6).forEach((y) => {
        for (let i = 0; i + 1 < y.length; i += 4) N.push({ t: 'cizgi', renk: 'kirmizi', p: y.slice(i, i + 5).map(([u, v]) => uc(u, v)) });
      });
      if (K.tur === 'nokta') N.push({ t: 'nokta', renk: 'kirmizi', p: uc(0, 0) });
      S.ciz(N);
      const hd = HARF[s.d];
      S.aciklama(`${q.ad}, ${hd} = ${say(s.k)} düzlemiyle kesiti: ${TUR[K.tur]}`);
      const duz = kirp(K.yol, 6, 4.5);
      D.ciz(duz.map((p) => ({ t: 'cizgi', renk: 'kirmizi', p })).concat(K.tur === 'nokta' ? [{ t: 'nokta', renk: 'kirmizi', p: [0, 0] }] : []));
      D.aciklama(`${K.u}${K.w} düzleminde kesit: ${TUR[K.tur]}`);
      iciN.querySelectorAll('.uz-ea').forEach((t, i) => (t.textContent = i ? K.w : K.u));

      const sol1 = denklem(q, s.v);
      const den = q.z1 ? `${sagZ(s.tip, s.v)} = ${sol1}` : `${sol1} = ${say(q.R)}`;
      // kesit denklemi
      const solT = denklem(q, s.v, s.d);
      const kk = `${s.k < 0 ? `(${say(s.k)})` : say(s.k)}<sup>2</sup>`;
      let ks;
      if (q.z1 && s.d === 2) ks = `${solT} = ${s.tip === 'hp' && s.v[2] !== 1 ? `${fr(say(s.k), say(s.v[2]))} ${es(K.R)}` : ''}<b>${say(K.R)}</b>`;
      else if (!q.i[s.d]) ks = q.z1 ? den : `${solT} = <b>${say(K.R)}</b>`;
      else {
        const t = s.v[s.d] === 1 ? kk : fr(kk, kat2(s.v[s.d]));
        const deg = (s.k * s.k) / (s.v[s.d] * s.v[s.d]);
        if (q.z1) ks = `${sagZ(s.tip, s.v)} = ${solT ? solT + ' ' : ''}${q.i[s.d] < 0 ? '− ' : solT ? '+ ' : ''}${t}<br>${sagZ(s.tip, s.v)} = ${solT ? solT + ' ' : ''}${q.i[s.d] < 0 ? '− ' : solT ? '+ ' : ''}${say(deg)}${es(deg) === '= ' ? '' : ' (yaklaşık)'}`;
        else ks = `${solT} = ${say(q.R)} ${q.i[s.d] > 0 ? '−' : '+'} ${t}<br>${solT} = ${say(q.R)} ${q.i[s.d] > 0 ? '−' : '+'} ${say(deg)} ${es(K.R)}<b>${say(K.R)}</b>`;
      }
      const yeni = K.tur === 'cember' ? 'elips' : K.tur;
      const degisti = eski && eski !== yeni;
      const cls = K.tur === 'bos' ? 'ko' : ['nokta', 'kesisen', 'tekdogru'].includes(K.tur) ? 'orta' : 'iyi';
      sag.innerHTML =
        `<p class="ak-h k3-den">${den}</p>` +
        `<p class="ak-h"><small>${hd} yerine ${say(s.k)} yaz${q.i[s.d] || (q.z1 && s.d === 2) ? '' : ` (${hd} denklemde yok, hiçbir şey değişmez)`}</small><br>${ks}</p>` +
        hukum(TUR[K.tur], cls) +
        `<p>${neden(K, s.k, hd)}</p>` +
        (goster || K.tur === 'bos' ? '' : not(duz.length ? 'Yüzey sonsuza uzanıyor. 3B resimde bu kadar uzağı çizilmedi, kesit eğrisi düzlem resminde.' : 'Yüzey sonsuza uzanıyor. Bu kesit iki resmin de çizim alanının dışında kaldı, ama vardır: denklemi yukarıda.')) +
        (degisti ? not(`Kesitin türü değişti: <b>${TUR[eski].toLocaleLowerCase('tr')}</b> → <b>${TUR[yeni].toLocaleLowerCase('tr')}</b>. Sebebi sağ tarafın işareti: şimdi ${say(K.R)}.`) : '');
      eski = yeni;
    }
    ayar();
    ciz();
  };

  // ================================================================ 3) işaretleri değiştir, yüzey dönüşsün
  // i: üç karenin işareti, R: sağ taraf. Dönen: tip, eksen, açıklama adımları
  function sinifla(i, R) {
    const ad = [];
    let g = i.slice();
    if (R < 0) {
      g = g.map((x) => -x || 0);
      R = -R;
      ad.push('Sağ taraf eksi. Eksi saymadan önce iki tarafı −1 ile çarptık: <b>bütün işaretler döndü</b>.');
    }
    const say1 = (x) => g.filter((y) => y === x).length;
    const [art, eks, yok] = [say1(1), say1(-1), say1(0)];
    const tek = (x) => g.indexOf(x);
    const son = (tip, isim, e, t) => ({ tip, isim, e, g, R, ad: ad.concat(t) });
    if (yok === 3) return R ? son('bos', 'Boş küme', 2, 'Solda hiç harf kalmadı, eşitlik yanlış.') : son('hepsi', 'Bütün uzay', 2, '0 = 0: her nokta sağlar.');
    if (yok === 2) {
      const e = g.findIndex((x) => x);
      const h = HARF[e];
      if (!R) return son('duzlem', 'Tek düzlem', e, `${h}<sup>2</sup> = 0, yani ${h} = 0: bir koordinat düzlemi.`);
      return art ? son('ikiduzlem', 'Paralel iki düzlem', e, `Yalnız ${h} var: ${h} = ∓${A.kok(R)}. Öbür iki harf serbest.`) : son('bos', 'Boş küme', 2, `−${h}<sup>2</sup> artı bir sayıya eşit olamaz.`);
    }
    if (yok === 1) {
      const e = tek(0);
      const y = `${HARF[e]} yok: yüzey ${HARF[e]} eksenine paralel. `;
      if (art === 2) return R ? son('sile', 'Dairesel silindir', e, y + 'İki kare toplanıyor: dayanak eğrisi çember.') : son('dogru', 'Tek doğru', e, y + `İki karenin toplamı 0: yalnız ${HARF[e]} ekseni kalır.`);
      if (art === 1) return R ? son('silh', 'Hiperbolik silindir', e, y + `Kareler ters işaretli: dayanak eğrisi hiperbol. ${HARF[tek(1)]} eksenini keser.`) : son('kesduzlem', 'Kesişen iki düzlem', e, y + `Fark 0: çarpanlara ayrılır, iki düzlem çıkar.`);
      return R ? son('bos', 'Boş küme', e, 'Solda iki eksi kare, sağda artı sayı: olamaz.') : son('dogru', 'Tek doğru', e, y + `İki karenin toplamı 0: yalnız ${HARF[e]} ekseni kalır.`);
    }
    if (!R) {
      if (art === 3 || eks === 3) return son('nokta', 'Tek nokta', 2, 'Üç karenin toplamı 0: hepsi 0 olmak zorunda, yalnız orijin.');
      const e = art === 1 ? tek(1) : tek(-1);
      return son('koni', 'Koni', e, `Üç kare var, sağ taraf <b>0</b>. İşareti farklı olan harf ${HARF[e]}: eksen ${HARF[e]}.`);
    }
    if (art === 3) return son('elipsoid', 'Küre', 2, `Eksi yok: elipsoid ailesi. Üç katsayı da eşit olduğu için küre, yarıçapı ${A.kok(R)}. Katsayılar farklı olsaydı elipsoid olurdu.`);
    if (art === 2) return son('tek', 'Tek kanatlı hiperboloid', tek(-1), `Sağ taraf artı, <b>bir</b> eksi var. Eksi harf ${HARF[tek(-1)]}: eksen ${HARF[tek(-1)]}.`);
    if (art === 1) return son('cift', 'Çift kanatlı hiperboloid', tek(1), `Sağ taraf artı, <b>iki</b> eksi var. Artı harf ${HARF[tek(1)]}: eksen ${HARF[tek(1)]}.`);
    return son('bos', 'Boş küme', 2, 'Üç eksi kare artı bir sayı edemez. Hiçbir nokta sağlamaz.');
  }
  // sağ taraf z iken: i yalnız x², y²
  function siniflaZ(i) {
    const [a, b] = i;
    if (!a && !b) return { tip: 'duzlem', isim: 'Düzlem', e: 2, ad: ['z = 0: xy düzlemi.'] };
    if (!a || !b) {
      const j = a ? 0 : 1;
      const o = HARF[1 - j];
      return { tip: 'silp', isim: 'Parabolik silindir', e: 1 - j, yon: a || b, ad: [`${o} yok: yüzey ${o} eksenine paralel. Dayanak eğrisi z = ${a + b < 0 ? '−' : ''}${HARF[j]}<sup>2</sup> parabolü.`] };
    }
    if (a === b) return { tip: 'ep', isim: 'Eliptik paraboloid', e: 2, yon: a, ad: [`z karesiz, öbür iki kare <b>aynı</b> işaretli. ${a > 0 ? 'İkisi de artı: yukarı' : 'İkisi de eksi: aşağı'} açılan kâse. (Katsayılar eşit olduğu için kesitleri çember.)`] };
    return { tip: 'hp', isim: 'Hiperbolik paraboloid (eyer)', e: 2, yon: a, ad: [`z karesiz, öbür iki kare <b>ters</b> işaretli. Artı harf ${a > 0 ? 'x' : 'y'} boyunca yukarı, ${a > 0 ? 'y' : 'x'} boyunca aşağı.`] };
  }
  function cizYuzey(q) {
    const r = Math.sqrt(q.R || 1);
    const e = q.e;
    const kare1 = (n, p, b) => ({ t: 'duzlem', renk: 'mavi', n, p, boy: b || 5.5, donuk: 0.16 });
    const bir = (j) => [0, 1, 2].map((x) => (x === j ? 1 : 0));
    switch (q.tip) {
      case 'elipsoid': case 'tek': case 'cift': case 'sile': return yuzey(q.tip, r, r, r, { e, H: 3.4, L: 3.8 }).n;
      case 'koni': return yuzey('koni', 1, 1, 1, { e, H: 3.4 }).n;
      case 'ep': return yuzey('ep', 1, 1, 1, { yon: q.yon, H: 3.6 }).n;
      case 'hp': return yuzey('hp', 1, 1, 1, { yon: q.yon, H: 3.2 }).n;
      case 'silp': return yuzey('silp', 1, 1, 1, { e, yon: q.yon, H: 3.4 }).n;
      case 'silh': { // yuzey('silh') v harfini keser; artı harf u ise u ile v yer değiştirir
        const [u] = [0, 1, 2].filter((j) => j !== e);
        const n = yuzey('silh', r, r, 1, { e }).n;
        if (q.g[u] < 0) return n;
        const [i, j] = [0, 1, 2].filter((x) => x !== e);
        return n.map((s) => Object.assign({}, s, { f: (a, b) => { const p = s.f(a, b); [p[i], p[j]] = [p[j], p[i]]; return p; } }));
      }
      case 'duzlem': return [kare1(bir(e), [0, 0, 0])];
      case 'ikiduzlem': return [kare1(bir(e), A.kat(r, bir(e))), kare1(bir(e), A.kat(-r, bir(e)))];
      case 'kesduzlem': {
        const [i, j] = [0, 1, 2].filter((x) => x !== e);
        return [1, -1].map((s) => { const n = [0, 0, 0]; n[i] = 1; n[j] = s; return kare1(n, [0, 0, 0]); });
      }
      case 'dogru': return [{ t: 'dogru', renk: 'mavi', a: [0, 0, 0], v: bir(e), s: [-3.5, 3.5] }];
      case 'nokta': return [{ t: 'nokta', renk: 'kirmizi', p: [0, 0, 0], r: 6 }];
      default: return [];
    }
  }
  V.reg.isaretYuzey = function (host) {
    const c = A.kart(host, 'İşaretleri değiştir, yüzeyi izle');
    const s = { i: [1, 1, -1], R: 1, z: false };
    const ust = satir(c, 'viz-row k3-ust k3-isr');
    const secI = HARF.map((h, j) => {
      const k = el('div', 'k3-ik', `<span>${kr(h)}</span>`);
      ust.append(k);
      k.sec = A.secim(k, `${h} karenin işareti`, [['1', '+'], ['0', 'yok'], ['-1', '−']], String(s.i[j]), (v) => ((s.i[j] = +v), ciz()));
      return k;
    });
    const k2 = el('div', 'k3-ik', '<span>Sağ taraf</span>');
    ust.append(k2);
    const secZ = A.secim(k2, 'Sağ taraf', [['R', 'sayı (R)'], ['z', 'z']], 'R', (v) => ((s.z = v === 'z'), ciz()));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.2, eksen: 3.8, eksi: 3.8, cetvel: false, izgara: false, bakis: [32, 18] });
    const kay = satir(c, 'ak-kaylar k3-tek');
    const KR = A.kaydir(kay, 'R (sağ taraf)', { min: -4, max: 4, step: 0.5, val: 1 }, (v) => ((s.R = v), ciz()));
    const r = satir(c);
    const git = (i, R, z) => {
      s.i = i.slice();
      s.R = R;
      s.z = !!z;
      secI.forEach((k, j) => k.sec(String(i[j])));
      secZ(z ? 'z' : 'R');
      KR.set(R);
      ciz();
    };
    [['Tek kanatlı', [1, 1, -1], 1], ['Koni', [1, 1, -1], 0], ['Çift kanatlı', [1, 1, -1], -1], ['Eyer', [1, -1, 0], 1, 1], ['Ekseni x yap', [-1, 1, 1], 1]].forEach(([t, ...q]) => A.dugme(r, t, () => git(...q), 'primary-soft'));
    let once = null;
    function ciz() {
      secI[2].hidden = s.z;
      kay.hidden = s.z;
      const q = s.z ? siniflaZ(s.i) : sinifla(s.i, s.R);
      S.ciz(cizYuzey(q));
      S.aciklama(q.isim);
      const parca = s.i.slice(0, s.z ? 2 : 3).map((x, j) => [x, kr(HARF[j])]).filter(([x]) => x);
      const yaz = (l) => l.map(([x, h], j) => (x < 0 ? (j ? '− ' : '−') : j ? '+ ' : '') + h).join(' ') || '0';
      const den = s.z ? `z = ${yaz(parca)}` : `${yaz(parca)} = ${say(s.R)}`;
      const ters = !s.z && s.R < 0 ? `<p class="ak-h"><small>−1 ile çarp</small><br>${yaz(parca.map(([x, h]) => [-x, h]))} = ${say(-s.R)}</p>` : '';
      const renk = q.tip === 'bos' ? 'ko' : ['nokta', 'dogru', 'duzlem', 'ikiduzlem', 'kesduzlem', 'hepsi'].includes(q.tip) ? 'orta' : 'iyi';
      const eksenli = ['tek', 'cift', 'koni', 'ep', 'hp', 'sile', 'silp', 'silh'].includes(q.tip);
      sag.innerHTML =
        `<p class="ak-buyuk">${den}</p>${ters}` +
        hukum(q.isim + (eksenli ? `, ekseni ${HARF[q.e]}` : ''), renk) +
        q.ad.map((t) => `<p>${t}</p>`).join('') +
        (once && once !== q.isim ? not(`Önceki yüzey: ${once.toLocaleLowerCase('tr')}. ${GECIS[[once, q.isim].sort().join('|')] || 'Bir işaret ya da sağ taraf değişti, ad da değişti.'}`) : '');
      once = q.isim;
    }
    ciz();
  };
  const GECIS = {
    'Koni|Tek kanatlı hiperboloid': 'Sağ taraf 0 olunca bel bir noktaya büzülür, 0 değilken açılır.',
    'Koni|Çift kanatlı hiperboloid': 'Sağ taraf 0\'dan ayrılınca iki yarı tepeden koptu ya da yeniden birleşti.',
    'Tek kanatlı hiperboloid|Çift kanatlı hiperboloid': 'Sağ tarafın işareti tek parçayı iki parçaya ayırır. Arada koniden geçilir.',
    'Eliptik paraboloid|Hiperbolik paraboloid (eyer)': 'Tek bir eksi, kâseyi eyere çevirir.',
    'Küre|Tek kanatlı hiperboloid': 'Bir artı eksiye dönünce kapalı yüzey o harfin ekseni boyunca sonsuza açıldı.',
  };

  // ================================================================ 4) denklemden yüzeye, adım adım
  const X = kr('x');
  const Y = kr('y');
  const Z = kr('z');
  const TANI = {
    d1: {
      ad: 'Ek 7', cik: ['cift', 1, Math.SQRT2, 2, { e: 1, H: 4.4, L: 3.4 }], kap: 5,
      adim: [
        [`4${X} − ${Y} + 2${Z} + 4 = 0`, 'verilen denklem', 'Birinci dereceden terim yok, tam kare gerekmiyor. Üç harf de var ve üçü de kareli: silindir ya da paraboloid değil.'],
        [`4${X} − ${Y} + 2${Z} = −4`, 'sabiti sağa geçir', '+4 karşıya −4 olarak geçti. <b>Henüz eksi sayma:</b> sağ taraf 1 değil.'],
        [`−${X} + ${fr(Y, 4)} − ${fr(Z, 2)} = 1`, '−4\'e böl', 'Eksi bir sayıya böldük, soldaki üç işaret de döndü. Artık sağ taraf 1.'],
        [null, null, '<b>Eksileri say:</b> iki eksi var. Çift kanatlı hiperboloid. Artı işaretli tek harf y: ekseni <b>y</b>. Tepeleri y = ∓√4 = ∓2.'],
      ],
    },
    d2: {
      ad: 'Ek 6', cik: ['tek', Math.sqrt(3), Math.sqrt(1.5), 1, { H: 2.4, L: 4.6 }], kap: 4.8,
      adim: [
        [`${X} + 2${Y} − 3${Z} = 3`, 'verilen denklem', 'Üç harf de kareli, birinci dereceden terim yok, sabit zaten sağda.'],
        [`${fr(X, 3)} + ${fr('2' + Y, 3)} − ${Z} = 1`, '3\'e böl', 'Sağ taraf 3, sıfır değil: koni değil. 3\'e bölüp 1 yaptık. 3 artı olduğu için işaretler değişmedi.'],
        [`${fr(X, 3)} + ${fr(Y, '3/2')} − ${Z} = 1`, '2\'yi paydaya indir', '2/3 = 1/(3/2). Belin yarı eksenleri √3 ≈ 1,73 ve √(3/2) ≈ 1,22.'],
        [null, null, '<b>Eksileri say:</b> bir eksi var. Tek kanatlı hiperboloid. Eksi işaretli harf z: ekseni <b>z</b>.'],
      ],
    },
    d3: {
      ad: 'Ek 12', cik: ['elipsoid', 2, 1, 2, { M: [1, 2, 0] }], kap: 4.4, M: [1, 2, 0],
      adim: [
        [`${X} + 4${Y} + ${Z} − 2x − 16y + 13 = 0`, 'verilen denklem', '−2x ve −16y birinci dereceden. x ve y için tam kare gerekiyor.'],
        [`(${X} − 2x) + 4(${Y} − 4y) + ${Z} = −13`, 'grupla, 4\'ü dışarı al, sabiti sağa geçir', 'Tam kareden önce y grubunun katsayısı 4 parantezin dışına alındı: 16y = 4·4y.'],
        [`(x − 1)<sup>2</sup> − 1 + 4[(y − 2)<sup>2</sup> − 4] + ${Z} = −13`, 'x için 1, y için 4 ekle ve çıkar', 'Yarının karesi: (−2/2)² = 1 ve (−4/2)² = 4.'],
        [`(x − 1)<sup>2</sup> + 4(y − 2)<sup>2</sup> + ${Z} = −13 + 1 + 16`, '4\'ü dağıt, sayıları sağa geçir', '<b>Dikkat:</b> köşeli parantezdeki −4, dışarıdaki 4 ile çarpılıp <b>−16</b> oldu.'],
        [`${fr('(x − 1)<sup>2</sup>', 4)} + (y − 2)<sup>2</sup> + ${fr(Z, 4)} = 1`, 'sağ taraf 4, 4\'e böl', 'Sağ taraf artı çıktı, yüzey var.'],
        [null, null, '<b>Eksileri say:</b> hiç eksi yok. Elipsoid. Merkez (1, 2, 0), yarı eksenler 2, 1, 2.'],
      ],
    },
    d4: {
      ad: 'Ek 13', cik: ['koni', 1, 1, 1, { M: [2, -1, 1], H: 2.6 }], kap: 5, M: [2, -1, 1],
      adim: [
        [`${X} + ${Y} − ${Z} − 4x + 2y + 2z + 4 = 0`, 'verilen denklem', 'Üç harfin de birinci dereceden terimi var. Üç tam kare yapacağız.'],
        [`(${X} − 4x) + (${Y} + 2y) − (${Z} − 2z) = −4`, 'grupla; z\'lileri eksi parantezine al', '−z² + 2z = −(z² − 2z). Eksi dışarı çıkınca içerideki +2z, −2z oldu.'],
        [`[(x − 2)<sup>2</sup> − 4] + [(y + 1)<sup>2</sup> − 1] − [(z − 1)<sup>2</sup> − 1] = −4`, 'her grubu tamamla', 'Yarının kareleri 4, 1 ve 1.'],
        [`(x − 2)<sup>2</sup> + (y + 1)<sup>2</sup> − (z − 1)<sup>2</sup> − 4 − 1 + 1 = −4`, 'parantezleri aç', '<b>Dikkat:</b> son köşeli parantezin önünde eksi var, içindeki −1 <b>+1</b> olarak çıktı.'],
        [`(x − 2)<sup>2</sup> + (y + 1)<sup>2</sup> − (z − 1)<sup>2</sup> = 0`, 'iki tarafa 4 ekle', '−4 − 1 + 1 = −4 idi. İki taraftaki −4 birbirini götürdü.'],
        [null, null, '<b>Sağ taraf 0</b>, işaretler karışık: koni. 1 yapmaya çalışma, 0 bölerek 1 olmaz. Tepesi (2, −1, 1).'],
      ],
    },
    d5: {
      ad: 'Ek 14', cik: ['ep', 1, 1, 1, { M: [2, 3, 2], H: 3 }], kap: 5, M: [1.5, 2, 2],
      adim: [
        [`z = ${X} + ${Y} − 4x − 6y + 15`, 'verilen denklem', '<b>z karesiz.</b> Daha şimdiden paraboloid olduğu belli. Tepeyi bulmak için x ve y\'yi tamamlayacağız.'],
        [`z = (${X} − 4x) + (${Y} − 6y) + 15`, 'grupla', 'z solda yalnız kalsın. Sabiti sola geçirmeye gerek yok.'],
        [`z = [(x − 2)<sup>2</sup> − 4] + [(y − 3)<sup>2</sup> − 9] + 15`, 'her grubu tamamla', 'Yarının kareleri 4 ve 9. Eklediğimizi hemen çıkardık, eşitlik bozulmadı.'],
        [`z = (x − 2)<sup>2</sup> + (y − 3)<sup>2</sup> + 2`, '−4 − 9 + 15 = 2', 'Kareler en az 0. Demek ki z en az 2.'],
        [null, null, '<b>İki karenin işareti aynı:</b> eliptik (burada dairesel) paraboloid. Yukarı açılır, tepesi (2, 3, 2).'],
      ],
    },
    d6: {
      ad: 'Ek 3', cik: ['sile', 1, 1, 1, { M: [0, 1, 1.5], h: 1.5 }], kap: 3, M: [0, 0.8, 1.2],
      adim: [
        [`${X} + ${Y} = 2y`, 'verilen denklem', '<b>z yok.</b> Yüzey silindirdir ve z eksenine paraleldir. Geriye dayanak eğrisini bulmak kaldı.'],
        [`${X} + (${Y} − 2y) = 0`, '2y\'yi sola geçir', 'y\'nin birinci dereceden terimi var, tam kare gerekiyor.'],
        [`${X} + (${Y} − 2y + 1) = 1`, 'iki tarafa 1 ekle', 'Yarının karesi: (−2/2)² = 1.'],
        [`${X} + (y − 1)<sup>2</sup> = 1`, 'tam kareyi yaz', 'xy düzleminde merkezi (0, 1), yarıçapı 1 olan çember.'],
        [null, null, 'Eğri çember: <b>dairesel silindir</b>. Ekseni x = 0, y = 1 doğrusu, yarıçapı 1.'],
      ],
    },
  };
  const ADI = { elipsoid: 'Elipsoid', tek: 'Tek kanatlı hiperboloid', cift: 'Çift kanatlı hiperboloid', koni: 'Koni', ep: 'Eliptik paraboloid', hp: 'Hiperbolik paraboloid', sile: 'Dairesel silindir', silp: 'Parabolik silindir', silh: 'Hiperbolik silindir' };
  function taniKareler(q) {
    const sat = [];
    return q.adim.map(([d, ne, msg], i) => {
      if (d) sat.push([d, ne]);
      return { msg: (i ? '' : `<b>${q.ad}.</b> `) + msg, sat: sat.slice(), son: !d };
    });
  }
  V.reg.yuzeyTani = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(TANI).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k3-tani',
      render(f, sure, P) {
        const q = TANI[P.view];
        P.stage.innerHTML = `<div class="k3-kg"><ol class="k3-sat">${f.sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('')}</ol><div class="k3-yan"></div></div>`;
        const yan = P.stage.querySelector('.k3-yan');
        if (f.son) {
          const [tip, a, b, c, o] = q.cik;
          yan.innerHTML = hukum(ADI[tip], 'iyi');
          const S = V.Uzay(yan, { kapsam: q.kap, merkez: q.M ? A.kat(0.7, q.M) : [0, 0, 0], eksen: 3.6, eksi: q.M ? 1 : 3, izgara: false, dugmeler: false, enCok: 300, oran: 0.95, aciklama: ADI[tip] });
          S.ciz([...yuzey(tip, a, b, c, o).n, q.M && tip !== 'sile' ? { t: 'nokta', renk: 'kirmizi', p: o.M, ad: vek(o.M) } : null]);
        } else yan.innerHTML = `<ol class="k3-liste">${['Tam kare', 'Sabit sağa', 'Eksik harf?', 'Karesiz harf?', 'Sağ taraf 0 mı?', '1 yap, eksi say'].map((t) => `<li>${t}</li>`).join('')}</ol>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(taniKareler(TANI[k]));
    };
    P.load(taniKareler(TANI.d1));
  };

  // ================================================================ 5) tanıma testi
  const STD = {
    elipsoid: `Elipsoidde üç kare de artıdır: ${fr(X, 'a²')} + ${fr(Y, 'b²')} + ${fr(Z, 'c²')} = 1. Kapalıdır, her yönde kesiti elipstir.`,
    tek: `Tek kanatlıda sağ taraf 1 iken <b>bir</b> eksi olur ve yüzey tek parçadır.`,
    cift: `Çift kanatlıda sağ taraf 1 iken <b>iki</b> eksi olur ve arada boşluk vardır.`,
    koni: `Konide üç kare vardır ve sağ taraf <b>0</b>'dır. Kenarları düz, tepesi sivridir.`,
    ep: `Eliptik paraboloidde bir harf karesizdir, öbür iki kare <b>aynı</b> işaretlidir. Kâse gibidir.`,
    hp: `Hiperbolik paraboloidde bir harf karesizdir, öbür iki kare <b>ters</b> işaretlidir. Eyer gibidir.`,
    sile: `Dairesel silindirde bir harf eksiktir, kalan iki kare toplanır.`,
    silp: `Parabolik silindirde bir harf eksiktir. Kalanlardan biri kareli, biri karesizdir.`,
    silh: `Hiperbolik silindirde bir harf eksiktir. Kalan iki kare ters işaretlidir, sağ taraf 0 değildir.`,
  };
  const S1 = Math.SQRT2;
  const TEST = [
    { d: `${X} + ${Y} = 9`, t: 'sile', sec: ['elipsoid', 'sile', 'koni', 'ep'], y: ['sile', 3, 3, 1, { h: 2.6 }], n: 'z yok. Kalan eğri yarıçapı 3 olan çember. Uzayda dairesel silindir, z eksenine paralel.' },
    { r: ['ep', 1.1, 1.1, 1, { H: 3.8 }], t: 'ep', sec: ['koni', 'ep', 'cift', 'elipsoid'], n: 'Dibi yuvarlak, kenarları eğri, tek parça ve yukarı açık: paraboloid. Koni olsaydı dibi sivri, kenarları düz olurdu.' },
    { d: `${X} + 4${Y} + ${Z} = 4`, t: 'elipsoid', sec: ['tek', 'ep', 'elipsoid', 'sile'], y: ['elipsoid', 2, 1, 2, {}], n: '4\'e böl: üç kare de artı, sağ taraf 1. Yarı eksenler 2, 1, 2.' },
    { d: `z = ${Y} − ${X}`, t: 'hp', sec: ['ep', 'silh', 'koni', 'hp'], y: ['hp', 1, 1, 1, { yon: -1, H: 3.2 }], n: 'z karesiz, öbür iki kare ters işaretli. Artı harf y boyunca yukarı, x boyunca aşağı.' },
    { r: ['tek', 1, 1, 1.2, { H: 3.2, L: 4 }], t: 'tek', sec: ['cift', 'koni', 'tek', 'sile'], n: 'Tek parça ve ortasında bel var. Bel bir noktaya büzülseydi koni, kopsaydı çift kanatlı olurdu.' },
    { d: `z<sup>2</sup> = 4${X} + ${Y}`, t: 'koni', sec: ['ep', 'koni', 'tek', 'elipsoid'], y: ['koni', 0.5, 1, 1, { H: 3.4 }], n: '4x² + y² − z² = 0. Üç kare, sağ taraf 0: koni. z kareli olduğu için paraboloid değil.' },
    { d: `${X} − ${Y} − ${Z} = 1`, t: 'cift', sec: ['tek', 'cift', 'koni', 'hp'], y: ['cift', 1, 1, 1, { e: 0, H: 3.6, L: 3.4 }], n: 'Sağ taraf 1, iki eksi. Artı harf x: eksen x, tepeler (∓1, 0, 0).' },
    { d: `z = ${Y}`, t: 'silp', sec: ['ep', 'hp', 'silp', 'silh'], y: ['silp', 1, 1, 1, { e: 0, H: 3.4 }], n: 'x yok: x eksenine paralel. Kalan eğri z = y² parabolü. Final sorusundaki “z = y² silindiri” budur.' },
    { d: `${X} + ${Y} − ${Z} = −4`, t: 'cift', sec: ['tek', 'elipsoid', 'koni', 'cift'], y: ['cift', 2, 2, 2, { H: 4, L: 3.6 }], n: '−4\'e böl: −x²/4 − y²/4 + z²/4 = 1. İki eksi. Bölmeden önce eksi sayan “tek kanatlı” der.' },
    { r: ['silh', 1, 1, 1, { h: 2.4 }], t: 'silh', sec: ['cift', 'silh', 'hp', 'sile'], n: 'İki ayrı yaprak var ama yukarı doğru gidince hiç değişmiyor. Bir harf eksik demektir: hiperbolik silindir.' },
    { d: `z = √(4 − ${X} − ${Y})`, t: 'elipsoid', ozel: { elipsoid: 'Üst yarım küre', koni: 'Üst koni' }, sec: ['koni', 'ep', 'elipsoid', 'tek'], y: ['yarikure', 2], n: 'Karesini al: x² + y² + z² = 4, yarıçapı 2 olan küre. z ≥ 0 olduğu için yalnız üst yarısı.' },
    { d: `2${X} − ${Y} + ${Z} = 2`, t: 'tek', sec: ['cift', 'tek', 'elipsoid', 'hp'], y: ['tek', 1, S1, S1, { e: 1, H: 3.4, L: 4 }], n: '2\'ye böl: sağ taraf 1, bir eksi. Eksi harf y: eksen y.' },
  ];
  V.reg.tanimaTesti = function (host) {
    const c = A.kart(host, 'Yüzey tanıma testi');
    const ust = el('div', 'k3-qust');
    const govde = el('div', 'viz-stage ak-sahne k3-q');
    const sag = A.canli();
    sag.classList.add('k3-cvp');
    c.append(ust, govde, sag);
    const alt = satir(c);
    let i = 0;
    const durum = TEST.map(() => null);
    const tamam = TEST.map(() => false);
    A.dugme(alt, '‹ Önceki', () => git(i - 1));
    A.dugme(alt, 'Sonraki soru ›', () => git(i + 1), 'primary-soft');
    A.dugme(alt, 'Baştan başla', () => {
      durum.fill(null);
      tamam.fill(false);
      git(0);
    });
    const git = (j) => {
      i = (j + TEST.length) % TEST.length;
      ciz();
    };
    const sahne = (h, y) => {
      const S = V.Uzay(h, { kapsam: 4.7, eksen: 3.6, eksi: 3.6, cetvel: false, izgara: false, dugmeler: false, enCok: 280, oran: 0.7, bakis: [32, 18], aciklama: 'Sorudaki yüzey' });
      S.ciz(y[0] === 'yarikure' ? [{ t: 'yuzey', renk: 'mavi', donuk: 0.14, ns: 8, nq: 24, s: [0, Math.PI / 2], q: [0, PI2], f: (t, f) => [y[1] * Math.sin(t) * Math.cos(f), y[1] * Math.sin(t) * Math.sin(f), y[1] * Math.cos(t)] }] : yuzey(...y).n);
    };
    const adi = (q, k) => (q.ozel && q.ozel[k]) || ADI[k];
    function ozet() {
      ust.innerHTML = `<span>Soru <b>${i + 1}</b> / ${TEST.length}</span><span class="k3-nk" aria-hidden="true">${TEST.map((_, j) => `<i class="${j === i ? 'on ' : ''}${tamam[j] ? durum[j] : ''}"></i>`).join('')}</span><span>İlk denemede doğru: <b>${durum.filter((x) => x === 'd').length}</b> / ${tamam.filter(Boolean).length}</span>`;
    }
    function dogruYaz(q) {
      sag.innerHTML = hukum(durum[i] === 'd' ? 'Doğru' : 'Şimdi doğru', 'iyi') + `<p>${q.n}</p>`;
      if (q.y) {
        const h = el('div', 'k3-cs');
        sag.append(h);
        sahne(h, q.y);
      }
    }
    function ciz() {
      const q = TEST[i];
      ozet();
      govde.innerHTML = q.d ? `<p class="k3-soru">Bu denklem hangi yüzeyi gösterir?</p><p class="ak-buyuk k3-bd">${q.d}</p>` : '<p class="k3-soru">Şekildeki yüzeyin adı ne?</p><div class="k3-res"></div>';
      if (q.r) sahne(govde.querySelector('.k3-res'), q.r);
      const g = el('div', 'k3-secn');
      q.sec.forEach((k) => {
        const b = el('button', 'k3-b' + (tamam[i] && k === q.t ? ' dogru' : ''), adi(q, k));
        b.type = 'button';
        b.onclick = () => {
          if (k === q.t) {
            if (!tamam[i]) durum[i] = durum[i] || 'd';
            tamam[i] = true;
            b.classList.add('dogru');
            dogruYaz(q);
          } else {
            b.classList.add('yanlis');
            if (!tamam[i]) durum[i] = 'y';
            sag.innerHTML = hukum('Bu değil', 'ko') + `<p>${STD[k]}</p><p>${q.d ? 'Verilen denklemde önce harfleri, sonra kareleri, sonra sağ tarafı kontrol et.' : 'Şekle bak: kaç parça var, dibi sivri mi yuvarlak mı, bir yönde hiç değişmeden mi uzanıyor?'}</p>`;
          }
          ozet();
        };
        g.append(b);
      });
      govde.append(g);
      if (tamam[i]) dogruYaz(q);
      else sag.innerHTML = '<p>Bir seçenek seç. Yanlış seçersen o yüzeyin nasıl görünmesi gerektiği yazılır.</p>';
    }
    ciz();
  };

  V.k3 = { konik, kesit, neden, YUZ, sinifla, siniflaZ, TANI, taniKareler, TEST, yuzey, SIL, kirp, yer, ADI }; // tex/dogrula/konu03.py bunları okur
})();

/* Konu 4 arayüzleri: tanimKumesi, tamDeger, egriUzay, kirisTeget, katliNokta, integralSabit */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, m, top, cik, kat, boy, nok, par } = A;
  const { sin, cos, exp, sqrt, abs, PI } = Math;
  const INF = Infinity;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const temiz = (a) => a.map((x) => (abs(x) < 1e-9 ? 0 : x));
  const obeb = (a, b) => (b ? obeb(b, a % b) : a);
  // n·π/d yazımı: piYaz(6, 12) = "π/2"
  const piYaz = (n, d) => {
    if (!n) return '0';
    const g = obeb(abs(n), d);
    const p = abs(n) / g;
    const q = d / g;
    return (n < 0 ? '−' : '') + (p === 1 ? '' : p) + 'π' + (q === 1 ? '' : '/' + q);
  };

  // ================================================================ 1) tanım kümesi
  const HEP = [[-INF, INF, 0, 0]];
  // ad: yazılışı, k: koşul, T: tanım kümesi [sol, sağ, sol dahil, sağ dahil], h: t için hesap, n: takılma nedeni
  const BIL = {
    t1: { ad: 't + 1', k: 'polinom, koşul yok', T: HEP, f: (t) => t + 1, h: (t) => `${say(t)} + 1` },
    sin: { ad: 'sin t', k: 'sinüs, koşul yok', T: HEP, f: sin, h: (t) => `sin ${par(t)}` },
    ln1: { ad: 'ln(1 − t)', k: '1 − t > 0, yani t < 1', T: [[-INF, 1, 0, 0]], f: (t) => Math.log(1 - t), ic: (t) => 1 - t, tur: 'ln' },
    ln5: { ad: 'ln(5 − t)', k: '5 − t > 0, yani t < 5', T: [[-INF, 5, 0, 0]], f: (t) => Math.log(5 - t), ic: (t) => 5 - t, tur: 'ln' },
    lna: { ad: 'ln(t + 1)', k: 't + 1 > 0, yani t > −1', T: [[-1, INF, 0, 0]], f: (t) => Math.log(t + 1), ic: (t) => t + 1, tur: 'ln' },
    ln4: { ad: 'ln(t − 4)', k: 't − 4 > 0, yani t > 4', T: [[4, INF, 0, 0]], f: (t) => Math.log(t - 4), ic: (t) => t - 4, tur: 'ln' },
    k4: { ad: '√(4 − t²)', k: '4 − t² ≥ 0, yani −2 ≤ t ≤ 2', T: [[-2, 2, 1, 1]], f: (t) => sqrt(4 - t * t), ic: (t) => 4 - t * t, tur: 'kok' },
    k16: { ad: '√(16 − t²)', k: '16 − t² ≥ 0, yani −4 ≤ t ≤ 4', T: [[-4, 4, 1, 1]], f: (t) => sqrt(16 - t * t), ic: (t) => 16 - t * t, tur: 'kok' },
    ka: { ad: '√(t + 1)', k: 't + 1 ≥ 0, yani t ≥ −1', T: [[-1, INF, 1, 0]], f: (t) => sqrt(t + 1), ic: (t) => t + 1, tur: 'kok' },
    b2: { ad: '1/(t − 2)', k: 't − 2 ≠ 0, yani t ≠ 2', T: [[-INF, 2, 0, 0], [2, INF, 0, 0]], f: (t) => 1 / (t - 2), ic: (t) => t - 2, tur: 'bol' },
    b3: { ad: '1/(t − 3)', k: 't − 3 ≠ 0, yani t ≠ 3', T: [[-INF, 3, 0, 0], [3, INF, 0, 0]], f: (t) => 1 / (t - 3), ic: (t) => t - 3, tur: 'bol' },
    bk: { ad: '1/√(t + 2)', k: 't + 2 > 0, yani t > −2', T: [[-2, INF, 0, 0]], f: (t) => 1 / sqrt(t + 2), ic: (t) => t + 2, tur: 'bk' },
  };
  const TUR = {
    ln: { h: (x) => `ln ${par(x)}`, n: (x) => `ln ${par(x)} yok: logaritmanın içi artı olmalı${x === 0 ? ', sıfır da olmaz' : ''}` },
    kok: { h: (x) => `√${say(x)}`, n: (x) => `√(${say(x)}) yok: kökün içi eksi olamaz` },
    bol: { h: (x) => `1/${par(x)}`, n: () => '1/0 yok: payda sıfır olamaz' },
    bk: { h: (x) => `1/√${say(x)}`, n: (x) => (x === 0 ? '1/√0 = 1/0 yok: kök paydada, sıfır da olmaz' : `1/√(${say(x)}) yok: kökün içi eksi olamaz`) },
  };
  const icinde = (T, t) => T.some(([a, b, p, q]) => (t > a || (p && t === a)) && (t < b || (q && t === b)));
  const kesis = (S, T) => {
    const o = [];
    S.forEach(([a, b, p, q]) =>
      T.forEach(([c, d, r, s]) => {
        const x = Math.max(a, c);
        const y = Math.min(b, d);
        const xi = (a === x ? p : 1) && (c === x ? r : 1) ? 1 : 0;
        const yi = (b === y ? q : 1) && (d === y ? s : 1) ? 1 : 0;
        if (x < y || (x === y && xi && yi)) o.push([x, y, xi, yi]);
      })
    );
    return o.sort((u, v) => u[0] - v[0]);
  };
  const kume = (T) =>
    T.length ? T.map(([a, b, p, q]) => `${p ? '[' : '('}${a === -INF ? '−∞' : say(a)}, ${b === INF ? '+∞' : say(b)}${q ? ']' : ')'}`).join(' ∪ ') : '∅ (boş küme)';
  const ONTK = { s41: ['Soru 4.1', ['t1', 'ln1', 'k4']], ek1: ['Ek 1', ['ka', 'b2', 'ln5']], bos: ['Ortak kısmı olmayan', ['t1', 'k4', 'ln4']] };
  V.reg.tanimKumesi = function (host) {
    const c = A.kart(host, 'Tanım kümesi: üç kümenin arakesiti');
    let s = ONTK.s41[1].slice();
    let t = 0;
    const R = ['mavi', 'yesil', 'turuncu'];
    const AD = ['f', 'g', 'h'];
    const sec = A.secim(c, 'Hazır örnekler', Object.entries(ONTK).map(([k, q]) => [k, q[0]]), 's41', (k) => {
      s = ONTK[k][1].slice();
      kutular.forEach((x, i) => (x.value = s[i]));
      ciz();
    });
    const ust = satir(c, 'k4-secler');
    const kutular = AD.map((ad, i) => {
      const l = el('label', `k4-secl r-${R[i]}`, `<span>${ad}(t) =</span>`);
      const x = el('select', 'k4-sec');
      x.setAttribute('aria-label', `${ad}(t) bileşeni`);
      Object.entries(BIL).forEach(([k, b]) => {
        const o = el('option', '', b.ad);
        o.value = k;
        x.append(o);
      });
      x.value = s[i];
      x.onchange = () => {
        s[i] = x.value;
        sec('');
        ciz();
      };
      l.append(x);
      ust.append(l);
      return x;
    });
    const [sol, sag] = iki(c);
    const kutu = el('div', 'k4-dogru');
    kutu.setAttribute('role', 'img');
    sol.append(kutu);
    const kay = satir(c, 'ak-kaylar k4-tek');
    A.kaydir(kay, 't sayısını gezdir', { min: -5.5, max: 5.5, step: 0.5, val: 0 }, (v) => {
      t = v;
      ciz();
    });
    function ciz() {
      const B = s.map((k) => BIL[k]);
      const TF = B.reduce((T, b) => kesis(T, b.T), HEP);
      const W = Math.max(250, kutu.clientWidth || 520);
      const X = (x) => 12 + ((Math.max(-6, Math.min(6, x)) + 6) / 12) * (W - 24);
      const f = (x) => x.toFixed(1);
      const y0 = 214;
      let o = TF.map(([a, b]) => (a < b ? `<rect class="k4-bant" x="${f(X(a))}" y="4" width="${f(X(b) - X(a))}" height="${y0 - 4}"/>` : '')).join('');
      o += `<path class="uz-ek" d="M6,${y0}H${W - 6}"/>`;
      for (let k = -5; k <= 5; k++) o += `<path class="uz-ek" d="M${f(X(k))},${y0 - 4}v8"/><text class="uz-s" x="${f(X(k))}" y="${y0 + 16}">${say(k)}</text>`;
      const cizgi = (T, y, r, kal) =>
        T.map(([a, b, p, q]) => {
          const uc = (v, d) => (abs(v) === INF ? '' : `<circle class="k4-uc${d ? ' dolu' : ''}" cx="${f(X(v))}" cy="${y}" r="5"/>`);
          const oku = (v, d) => (abs(v) === INF ? `<path class="uz-ok ${r}" d="M${f(X(v) + d * 6)},${y}l${-d * 10},-5v10Z"/>` : '');
          return `<g class="${r}"><path class="uz-c" style="stroke-width:${kal}" d="M${f(X(a))},${y}H${f(X(b))}"/>${oku(a, -1)}${oku(b, 1)}${uc(a, p)}${uc(b, q)}</g>`;
        }).join('');
      const isr = (iyi, y) => `<g class="r-${iyi ? 'yesil' : 'kirmizi'}"><circle class="k4-is" cx="${f(X(t))}" cy="${y}" r="8"/><path class="k4-isc" d="${iyi ? `M${f(X(t) - 3.5)},${y}l2.6,3l4.4,-6` : `M${f(X(t) - 3)},${y - 3}l6,6m0,-6l-6,6`}"/></g>`;
      o += `<path class="k4-tc" d="M${f(X(t))},4V${y0}"/>`;
      const sat = [...B.map((b, i) => [b.T, `r-${R[i]}`, 3, `T_${AD[i]}`]), [TF, 'r-kirmizi', 5.5, 'T_F']];
      sat.forEach(([T, r, kal, ad], i) => {
        const y = 32 + i * 50;
        o += `<text class="k4-et ${r}" x="8" y="${y - 17}">T<tspan dy="4" font-size="10">${ad.slice(2)}</tspan><tspan dy="-4"> = ${kume(T)}</tspan></text>` + cizgi(T, y, r, kal) + isr(icinde(T, t), y);
      });
      kutu.innerHTML = `<svg viewBox="0 0 ${W} ${y0 + 28}" height="${y0 + 28}" aria-hidden="true">${o}</svg>`;
      const ok = B.map((b) => icinde(b.T, t));
      const yaz = ok.every(Boolean);
      kutu.setAttribute('aria-label', `${B.map((b, i) => `T${AD[i]} = ${kume(b.T)}`).join(', ')}. Ortak kısım ${kume(TF)}. t = ${say(t)} ${yaz ? 'içeride' : 'dışarıda'}.`);
      const kotu = AD.filter((_, i) => !ok[i]);
      const ucta = TF.some(([a, b]) => a === t || b === t) || (TF.length > 1 && TF[0][1] === t);
      sag.innerHTML =
        `<p class="ak-hukum ${yaz ? 'iyi' : 'ko'}">t = ${say(t)} ${yaz ? 'tanım kümesinde' : 'tanım kümesinde değil'}</p><ul class="k4-lis">` +
        B.map((b, i) => {
          const ic = b.ic ? b.ic(t) : 0;
          return `<li class="${ok[i] ? 'iyi' : 'ko'}"><b>${AD[i]}</b> = ${b.ad}<br><small>${b.k}</small><br>${ok[i] ? `${b.tur ? TUR[b.tur].h(ic) : b.h(t)} ${abs(b.f(t) * 100 - Math.round(b.f(t) * 100)) < 1e-9 ? '=' : '≈'} ${say(b.f(t))}` : TUR[b.tur].n(ic)}</li>`;
        }).join('') +
        '</ul><p>' +
        (!TF.length
          ? 'Üç çizginin <b>birlikte</b> bulunduğu hiçbir yer yok. Bu fonksiyon hiçbir t için hesaplanamaz.'
          : yaz
            ? `Üç bileşen de hesaplanıyor, bu yüzden vektör yazılabilir.${ucta ? ' Bu t bir uç nokta ve <b>dolu</b>: bütün kümeler onu içeriyor.' : ''}`
            : `${kotu.join(' ve ')} takıldı. ${kotu.length < 3 ? 'Öbürleri çalışsa da <b>tek takılan bileşen</b> bütün vektörü tanımsız yapar.' : 'Hiçbir bileşen hesaplanamıyor.'}${ucta ? ' Bu uç bu yüzden <b>boş</b> nokta ile gösterilir.' : ''}`) +
        `</p><p class="ak-h">Ortak kısım: <b>${kume(TF)}</b></p>`;
    }
    ciz();
    if (window.ResizeObserver) {
      let w = 0;
      new ResizeObserver(() => kutu.clientWidth !== w && ((w = kutu.clientWidth), ciz())).observe(kutu);
    }
  };

  // ================================================================ 2) tam değer ve süreklilik
  const tam = (t) => Math.floor(t + 1e-9);
  const TD = {
    carp: { ad: 't·⟦t⟧ (Soru 4.7)', f: (t) => t * tam(t), par: (n) => (t) => n * t },
    yalin: { ad: 'yalnız ⟦t⟧', f: tam, par: (n) => () => n },
  };
  V.reg.tamDeger = function (host) {
    const c = A.kart(host, 'Tam değer fonksiyonu ve süreklilik');
    let k = 'carp';
    let t0 = 0;
    let t = -0.3;
    const ust = satir(c, 'k4-ust');
    A.secim(ust, 'İkinci bileşen', Object.entries(TD).map(([n, q]) => [n, 'g(t) = ' + q.ad]), k, (n) => ((k = n), ciz()));
    A.secim(ust, 'İncelenen nokta', [['0', 't = 0'], ['1', 't = 1']], '0', (n) => {
      t0 = +n;
      t = t0 - 0.3;
      K.set(t);
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-1.7, 2.5], y: [-1.6, 2.5], enCok: 400, adlar: 'tg' });
    const kay = satir(c, 'ak-kaylar k4-tek');
    const K = A.kaydir(kay, 't', { min: -1, max: 1.95, step: 0.05, val: t }, (v) => ((t = Math.round(v * 100) / 100), ciz()));
    const r = satir(c);
    const git = (d) => {
      t = Math.round((t0 + d) * 100) / 100;
      K.set(t);
      ciz();
    };
    A.dugme(r, 'Soldan yaklaş', () => git(t < t0 - 0.06 ? Math.round(((t - t0) / 2) * 20) / 20 || -0.05 : -0.05), 'primary-soft');
    A.dugme(r, 'Tam üstüne koy', () => git(0));
    A.dugme(r, 'Sağdan yaklaş', () => git(t > t0 + 0.06 ? Math.round(((t - t0) / 2) * 20) / 20 || 0.05 : 0.05), 'primary-soft');
    function ciz() {
      const q = TD[k];
      const g = q.f(t);
      const L = q.par(t0 - 1)(t0);
      const S = q.par(t0)(t0);
      const n = tam(t);
      const renk = { '-1': 'yesil', 0: 'mavi', 1: 'turuncu' };
      const ps = [];
      [-1, 0, 1].forEach((i) => {
        const p = q.par(i);
        ps.push({ t: 'cizgi', p: [[i, p(i)], [i + 1, p(i + 1)]], renk: renk[i] });
      });
      [-1, 0, 1].forEach((i) => {
        const u = [i + 1, q.par(i)(i + 1)];
        if (i === 1 || q.par(i + 1)(i + 1) !== u[1]) ps.push({ t: 'nokta', p: u, r: 6, renk: renk[i] }, { t: 'nokta', p: u, r: 3.2, renk: 'bos' });
      });
      [-1, 0, 1].forEach((i) => ps.push({ t: 'nokta', p: [i, q.par(i)(i)], r: 5, renk: renk[i] }));
      if (L !== S) ps.push({ t: 'cizgi', p: [[t0 + 0.08, L + 0.12], [t0 + 0.08, S - 0.12]], renk: 'kirmizi', kesik: true }, { t: 'etiket', p: [t0 + 0.1, (L + S) / 2], ad: 'sıçrama', renk: 'kirmizi', yon: [1, 0] });
      ps.push({ t: 'cizgi', p: [[t, 0], [t, g]], renk: 'kirmizi', kesik: true, ince: true }, { t: 'nokta', p: [t, g], r: 6.5, renk: 'kirmizi', ad: `g = ${say(g)}`, yon: [-0.4, 1] });
      D.ciz(ps);
      D.aciklama(`g(t) grafiği, t = ${say(t)} için g = ${say(g)}`);
      const sat = [-0.1, -0.01, -0.001, 0, 0.001, 0.01, 0.1].map((d) => {
        const x = t0 + d;
        return `<tr class="${d ? '' : 'orta'}"><td>${say(x, 3)}</td><td>${say(tam(x))}</td><td>${say(q.f(x), 3)}</td></tr>`;
      });
      const yer = t < t0 ? 'solunda' : t > t0 ? 'sağında' : 'tam üstünde';
      sag.innerHTML =
        `<p class="ak-h">t = ${say(t)} → ⟦t⟧ = ${say(n)} → g = ${k === 'carp' ? `${par(t)}·${par(n)} = ` : ''}<b>${say(g)}</b><br>${m('~F(t)')} = ${vek([abs(t) + 1, g, 2 + t * t])}</p>` +
        `<p>Nokta ${say(t0)}'${t0 ? 'in' : 'ın'} ${yer}. ⟦t⟧, t'yi aşmayan en büyük tam sayıdır: burada ${say(n)}.</p>` +
        `<table class="k4-tb"><thead><tr><th scope="col">t</th><th scope="col">⟦t⟧</th><th scope="col">g(t)</th></tr></thead><tbody>${sat.join('')}</tbody></table>` +
        `<p class="ak-hukum ${L === S ? 'iyi' : 'ko'}">Sol limit ${say(L)}, sağ limit ${say(S)}: ${L === S ? 'sürekli' : 'sürekli değil'}</p><p>` +
        (k === 'carp'
          ? t0
            ? `Tam değer 0'dan 1'e sıçrıyor. Önündeki t çarpanı burada <b>1</b>: sıçrama aynen kalıyor. Bir bileşen bozulunca ${m('~F')} de bozulur.`
            : `Tam değer burada da sıçrıyor (−1'den 0'a). Ama önündeki t çarpanı <b>0'a gidiyor</b> ve sıçramayı yok ediyor. g(0) = 0 da aynı değer.`
          : `Çarpan yok. Tam değer her tam sayıda 1 birim sıçrar, bu yüzden t = ${t0}'${t0 ? 'de' : 'da'} sürekli olamaz.`) +
        '</p>';
    }
    ciz();
  };

  // ================================================================ 3) uzay eğrileri
  const ps = (n) => (n < 0 ? '− ' + say(-n) : '+ ' + say(n));
  const EGRI = {
    helis: {
      ad: 'Helis (Soru 4.11)', yazi: ['2 cos t', '2 sin t', '4t'], tyazi: ['−2 sin t', '2 cos t', '4'], N: 96, d: 24, zk: 1 / 8, k: 0.75,
      r: (t) => [2 * cos(t), 2 * sin(t), 4 * t], u: (t) => [-2 * sin(t), 2 * cos(t), 4],
      S: { kapsam: 4.6, merkez: [0, 0, 3], eksen: [3, 3, 6.6] }, sil: [2, 6.3],
      not: (t, r, ters) => `x² + y² = 4 hiç değişmiyor: nokta silindirin üstünde kalıyor. Şu ana kadar <b>${say(t / (2 * PI))} tur</b> attı ve ${say(4 * t)} birim ${ters ? 'indi' : 'yükseldi'}. Teğetin z bileşeni hep ${ters ? '−4: iniş' : '4: yükselme'} hızı sabit.`,
    },
    cember: {
      ad: 'Çember (Soru 4.12)', yazi: ['3 cos t', '3 sin t', '0'], tyazi: ['−3 sin t', '3 cos t', '0'], N: 48, d: 24, k: 0.6,
      r: (t) => [3 * cos(t), 3 * sin(t), 0], u: (t) => [-3 * sin(t), 3 * cos(t), 0], S: { kapsam: 4.8, merkez: [0, 0, 0.6], eksen: [4, 4, 2] },
      not: () => 'x² + y² = 9 ve z = 0. Teğet, yarıçapa her an diktir: skaler çarpımları 0 çıkıyor.',
    },
    hava: {
      ad: 'z = 3\'teki çember (Soru 4.10)', yazi: ['cos t', 'sin t', '3'], tyazi: ['−sin t', 'cos t', '0'], N: 48, d: 24, k: 1,
      r: (t) => [cos(t), sin(t), 3], u: (t) => [-sin(t), cos(t), 0], S: { kapsam: 2.7, merkez: [0, 0, 1.6], eksen: [2, 2, 3.6] }, sil: [1, 3],
      not: () => 'z hep 3: çember yukarı çıkmıyor, aşağı inmiyor. Teğetin z bileşeni bu yüzden 0.',
    },
    kendi: {
      ad: 'Kendi helisin', yazi: null, N: 96, d: 24, k: 0.7, ayar: true,
      S: { kapsam: 4.6, merkez: [0, 0, 1.6], eksen: [3, 3, 4] },
    },
    arakesit: {
      ad: 'Arakesit (Ek 6)', yazi: ['cos t', 'sin t', '2 − sin t'], tyazi: ['−sin t', 'cos t', '−cos t'], N: 48, d: 24, k: 0.9,
      r: (t) => [cos(t), sin(t), 2 - sin(t)], u: (t) => [-sin(t), cos(t), -cos(t)], S: { kapsam: 2.7, merkez: [0, 0, 1.6], eksen: [2, 2, 3.4] }, sil: [1, 3.2], duz: true,
      not: (t, r) => `Silindir: x² + y² = 1. Düzlem: y + z = ${say(r[1], 3)} ${ps(r[2])} = 2. Nokta <b>iki yüzeyde birden</b> duruyor.`,
    },
    dogru: {
      ad: 'Doğru (Soru 4.8)', yazi: ['2 + 3t', '4 + 5t', '6 + 4t'], tyazi: ['3', '5', '4'], N: 20, d: 0, k: 0.5,
      r: (t) => [2 + 3 * t, 4 + 5 * t, 6 + 4 * t], u: () => [3, 5, 4], S: { kapsam: 8.4, merkez: [2, 4.5, 4.4], eksen: [6, 10, 10] },
      not: (t, r, ters) => `Teğet vektör hiç değişmiyor: yön sabit, eğri bir <b>doğru</b>. Teğet, doğrultman vektörünün ${ters ? 'ters işaretlisidir' : 'kendisidir'}.`,
    },
  };
  const kendi = (a, b) => ({
    yazi: [`${a === 1 ? '' : say(a) + ' '}cos t`, `${a === 1 ? '' : say(a) + ' '}sin t`, b ? `${say(b)}t` : '0'],
    tyazi: [`−${a === 1 ? '' : say(a) + ' '}sin t`, `${a === 1 ? '' : say(a) + ' '}cos t`, say(b)],
    r: (t) => [a * cos(t), a * sin(t), b * t],
    u: (t) => [-a * sin(t), a * cos(t), b],
    not: (t, r, ters) =>
      b
        ? `Bir turda z değişimi ${ters ? '−' : ''}2π·${par(b)} ≈ <b>${say((ters ? -1 : 1) * 2 * PI * b)}</b>. ${ters ? 'Ters yönde yüründüğü için işareti değişti.' : b < 0 ? 'b eksi olduğu için helis aşağı iniyor.' : 'b büyüdükçe sarımlar açılır, a büyüdükçe silindir genişler.'}`
        : 'b = 0: z hiç değişmiyor, helis <b>çembere</b> dönüştü. Aynı çember iki kez dolaşılıyor.',
  });
  V.reg.egriUzay = function (host) {
    const c = A.kart(host, 'Uzay eğrisi üzerinde yürüme');
    let k = 'helis';
    let i = 14;
    let ters = false;
    let a = 2;
    let b = 0.3;
    let anim = 0;
    const se = el('label', 'k4-secl', '<span>Eğri:</span>');
    const sk = el('select', 'k4-sec');
    Object.entries(EGRI).forEach(([n, q]) => {
      const o = el('option', '', q.ad);
      o.value = n;
      sk.append(o);
    });
    sk.value = k;
    se.append(sk);
    c.append(se);
    sk.onchange = () => {
      dur();
      k = sk.value;
      i = Math.round(EGRI[k].N * 0.15);
      kayT();
      ka.hidden = !EGRI[k].ayar;
      ciz();
    };
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, Object.assign({ cetvel: false }, EGRI.helis.S));
    const graf = satir(c, 'k4-graf');
    const ka = satir(c, 'ak-kaylar');
    ka.hidden = true;
    A.kaydir(ka, 'a (silindirin yarıçapı)', { min: 1, max: 3, step: 0.5, val: a }, (v) => ((a = v), ciz()));
    A.kaydir(ka, 'b (yükselme katsayısı)', { min: -0.3, max: 0.5, step: 0.1, val: b }, (v) => ((b = Math.round(v * 10) / 10), ciz()));
    const kay = satir(c, 'ak-kaylar k4-tek');
    let K;
    const tYaz = (n) => (EGRI[k].d ? piYaz(+n, EGRI[k].d) : say(n / 20));
    function kayT() {
      kay.innerHTML = '';
      K = A.kaydir(kay, 't', { min: 0, max: EGRI[k].N, val: i, yaz: tYaz }, (v) => {
        dur();
        i = v;
        ciz();
      });
    }
    const r = satir(c);
    const oy = A.dugme(r, 'Yürüt', () => (anim ? dur() : basla()), 'primary-soft');
    const tb = A.dugme(r, 'Yönü ters çevir', () => {
      ters = !ters;
      tb.setAttribute('aria-pressed', ters);
      tb.classList.toggle('on', ters);
      ciz();
    });
    tb.setAttribute('aria-pressed', 'false');
    function dur() {
      clearInterval(anim);
      anim = 0;
      oy.textContent = 'Yürüt';
    }
    function basla() {
      if (i >= EGRI[k].N) i = 0;
      oy.textContent = 'Durdur';
      anim = setInterval(
        () => {
          if (!host.isConnected) return dur();
          i = Math.min(EGRI[k].N, i + (A.azalt() ? 6 : 1));
          K.set(i);
          ciz();
          if (i >= EGRI[k].N) dur();
        },
        A.azalt() ? 1200 : 90
      );
    }
    function ciz() {
      const q = EGRI[k].ayar ? Object.assign({}, EGRI[k], kendi(a, b)) : EGRI[k];
      const adim = q.d ? PI / q.d : 1 / q.N;
      const son = q.N * adim;
      const t = i * adim;
      const s = ters ? son - t : t;
      const P = temiz(q.r(s));
      const U = temiz(kat(ters ? -1 : 1, q.u(s)));
      const zk = q.zk || 1;
      const e = (p) => [p[0], p[1], p[2] * zk];
      Object.assign(S, q.S);
      if (q.ayar) S.merkez = [0, 0, b < 0 ? -1.2 : 0.6 + 4 * b], (S.eksen = [3, 3, b < 0 ? 1 : 2 + 9 * b]);
      const R = q.sil && q.sil[0];
      const cem = (z) => ({ t: 'egri', f: (x) => [R * cos(x), R * sin(x), z], renk: 'gri', ince: true, n: 48 });
      const ucA = e(q.r(ters ? son : 0));
      const ayak = [P[0], P[1], 0];
      S.ciz([
        ...(R ? [cem(0), cem(q.sil[1])] : []),
        q.duz ? { t: 'duzlem', p: [0, 0, 2], u: [1, 0, 0], v: [0, 1, -1], boy: 2.9, renk: 'turuncu', donuk: 0.1 } : null,
        { t: 'egri', f: (x) => e(q.r(x)), s: [0, son], renk: 'gri', kesik: true, ince: true, n: 160 },
        i ? { t: 'egri', f: (x) => e(q.r(ters ? son - x : x)), s: [0, t], renk: 'mavi', n: Math.max(4, i * 2) } : null,
        P[2] ? { t: 'cizgi', p: [ayak, e(P)], renk: 'gri', kesik: true, ince: true } : null,
        { t: 'vektor', u: e(P), renk: 'yesil', ad: '~r' },
        { t: 'vektor', a: e(P), u: kat(q.k, e(U)), renk: 'kirmizi', ad: '~r\u2009′' },
        i ? { t: 'nokta', p: ucA, r: 4, renk: 'gri', ad: 't = 0' } : null,
        { t: 'nokta', p: e(P), renk: 'mavi' },
      ]);
      const ty = tYaz(i);
      S.aciklama(`${q.ad}, t = ${ty}, nokta ${vek(P)}, teğet ${vek(U)}`);
      const ad = ['x', 'y', 'z'];
      const rk = ['mavi', 'turuncu', 'mor'];
      graf.innerHTML = ad
        .map((h, j) => {
          const d = [];
          for (let n = 0; n <= 60; n++) d.push(q.r(ters ? son - (son * n) / 60 : (son * n) / 60)[j]);
          const mn = Math.min(...d);
          const mx = Math.max(...d);
          const Y = (v) => (mx - mn < 1e-9 ? 32 : 56 - (48 * (v - mn)) / (mx - mn));
          const X = (n) => 6 + (188 * n) / 60;
          return `<figure class="k4-g r-${rk[j]}"><figcaption>${h}(t) = ${q.yazi[j]}${ters ? ' <small>(tersten)</small>' : ''}<b>${say(P[j])}</b></figcaption><svg viewBox="0 0 200 64" aria-hidden="true"><path class="uz-iz" d="M6,60H194"/><path class="uz-c" d="M${d.map((v, n) => X(n).toFixed(1) + ',' + Y(v).toFixed(1)).join('L')}"/><path class="k4-tc" d="M${X((60 * i) / q.N).toFixed(1)},2V60"/><circle class="uz-n" cx="${X((60 * i) / q.N).toFixed(1)}" cy="${Y(P[j]).toFixed(1)}" r="5"/></svg></figure>`;
        })
        .join('');
      const dn = nok(P, U);
      sag.innerHTML =
        `<p class="ak-h">t = <b>${ty}</b><br>${m('~r(t)')} = (${q.yazi.join('; ')})<br>nokta: ${ters ? `${m('~r')}(${tYaz(q.N)} − t) = ` : ''}${vek(P)}<br>${m('~r′(t)')} = (${q.tyazi.join('; ')})<br>teğet: ${ters ? `${m('−~r′')}(${tYaz(q.N)} − t) = ` : ''} ${vek(U)}${k === 'cember' ? `<br>${m('~r · ~r′')} = ${say(dn)}` : ''}</p>` +
        `<p>${q.not(t, P, ters)}</p>` +
        (ters
          ? `<p class="ak-not">Ters yön: t yerine <b>${tYaz(q.N)} − t</b> kondu. Geçilen noktalar aynı, gidiş yönü ve teğet okunun yönü ters.</p>`
          : `<p>Mavi çizgi, t = 0'dan bu ana kadar yürünen yol. Kırmızı ok, gidiş yönünü gösteriyor.</p>`) +
        `<p class="k4-kucuk">${zk !== 1 ? 'z ekseni ekrana sığsın diye 8 kat küçültülerek çizildi. ' : ''}${q.k !== 1 ? `Teğet oku ${say(q.k)} katı boyda çizildi, yönü doğrudur.` : ''}</p>`;
    }
    kayT();
    ciz();
  };

  // ================================================================ 4) kirişten teğete
  const DT = [1, 0.75, 0.5, 0.25, 0.1, 0.05, 0.01];
  const KT = {
    par: { ad: 'Parabol (t, t²)', r: (t) => [t, t * t], u: (t) => [1, 2 * t], uy: '(1, 2t)', t0: 1, ts: [0, 1, 0.25], x: [-1.4, 4.4], y: [-1, 4.8], s: [-1.4, 2.19], yaz: (t) => say(t), k: 1 },
    cem: { ad: 'Çember (3 cos t, 3 sin t)', r: (t) => [3 * cos(t), 3 * sin(t)], u: (t) => [-3 * sin(t), 3 * cos(t)], uy: '(−3 sin t, 3 cos t)', t0: PI / 6, ts: [0, 24, 1], x: [-5.6, 5.6], y: [-5.6, 5.6], s: [0, 2 * PI], yaz: (n) => piYaz(n, 12), k: PI / 12 },
  };
  V.reg.kirisTeget = function (host) {
    const c = A.kart(host, 'Kirişin teğete dönüşü');
    let k = 'par';
    let yon = 1;
    let j = 0;
    let n = 1;
    const ust = satir(c, 'k4-ust');
    A.secim(ust, 'Eğri', Object.entries(KT).map(([x, q]) => [x, q.ad]), k, (x) => {
      k = x;
      n = k === 'par' ? 1 : 2;
      D.x = KT[k].x;
      D.y = KT[k].y;
      kayT();
      ciz();
    });
    A.secim(ust, 'Yaklaşma tarafı', [['1', 'Δt > 0'], ['-1', 'Δt < 0']], '1', (x) => ((yon = +x), KD.set(j), ciz()));
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: KT.par.x, y: KT.par.y, enCok: 430 });
    const kay = satir(c, 'ak-kaylar');
    const KD = A.kaydir(kay, 'Δt (sağa çektikçe küçülür)', { min: 0, max: DT.length - 1, val: 0, yaz: (v) => say(yon * DT[v]) }, (v) => ((j = v), ciz()));
    const kt = el('div');
    kay.append(kt);
    function kayT() {
      const [mn, mx, st] = KT[k].ts;
      kt.innerHTML = '';
      A.kaydir(kt, 't (sabit nokta)', { min: mn, max: mx, step: st, val: n, yaz: KT[k].yaz }, (v) => ((n = v), ciz()));
    }
    const r = satir(c);
    A.dugme(r, 'Δt\'yi bir adım küçült', () => {
      j = Math.min(DT.length - 1, j + 1);
      KD.set(j);
      ciz();
    }, 'primary-soft');
    A.dugme(r, 'Başa al', () => {
      j = 0;
      KD.set(0);
      ciz();
    });
    function ciz() {
      const q = KT[k];
      const t = n * q.k;
      const d = yon * DT[j];
      const P = q.r(t);
      const Q = q.r(t + d);
      const dr = cik(Q, P);
      const o = kat(1 / d, dr);
      const u = temiz(q.u(t));
      const aci = (Math.acos(Math.max(-1, Math.min(1, nok(o, u) / (boy(o) * boy(u))))) * 180) / PI;
      const yakin = DT[j] < 0.2;
      D.ciz([
        { t: 'egri', f: q.r, s: q.s, renk: 'mavi', n: 120 },
        { t: 'vektor', u: P, renk: 'gri', ince: true, ad: boy(P) > 0.6 ? '~r(t)' : '', orta: true },
        yakin ? null : { t: 'vektor', u: Q, renk: 'gri', ince: true, ad: boy(Q) > 0.6 ? '~r(t+Δt)' : '', orta: true },
        { t: 'dogru', a: P, v: kat(1 / boy(dr), dr), s: [-9, 9], renk: 'turuncu', kesik: true, ince: true },
        { t: 'vektor', a: P, u, renk: 'kirmizi', ad: '~r\u2009′(t)' },
        aci > 2 ? { t: 'vektor', a: P, u: o, renk: 'mor', ad: 'Δ~r/Δt' } : null,
        { t: 'vektor', a: P, u: dr, renk: 'turuncu', ad: yakin || (aci > 2 && DT[j] === 1) ? '' : 'Δ~r', orta: true },
        { t: 'nokta', p: Q, renk: 'turuncu', r: 4.5 },
        { t: 'nokta', p: P, renk: 'mavi' },
      ]);
      D.aciklama(`Δt = ${say(d)}, oran ${vek(o, 3)}, türev ${vek(u, 3)}`);
      sag.innerHTML =
        `<p class="ak-h">Δt = <b>${say(d)}</b><br>${m('~r(t)')} = ${vek(P, 3)}<br>${m('~r(t + Δt)')} = ${vek(Q, 4)}<br>${m('Δ~r')} = ${vek(dr, 4)}<br>${m('Δ~r/Δt')} = <b>${vek(o, 3)}</b></p>` +
        `<p class="ak-h">${m('~r′(t)')} = ${q.uy} = <b>${vek(u, 3)}</b><br>Oran ile türev arasındaki açı: <b>${say(aci, 1)}°</b></p><p>` +
        (j === 0
          ? `İkinci nokta uzakta. Turuncu kesik doğru eğriyi <b>kesiyor</b>, teğet değil. Δt'yi küçült.`
          : !yakin
            ? `İkinci nokta yaklaştı, kesen doğru dönüyor. ${m('Δ~r')}'nin boyu küçülüyor, şimdi ${say(boy(dr), 3)}. ${m('Δ~r/Δt')}'nin boyu ise ${say(boy(o), 3)}: Δt'ye bölmek boyu korudu.`
            : `Mor oran artık kırmızı türevle neredeyse aynı. ${m('Δ~r')}'nin boyu yalnız ${say(boy(dr), 3)}, sıfıra gidiyor. ${m('Δ~r/Δt')} ise sıfıra değil <b>${m('~r′(t)')}'ye</b> gidiyor. Türev bu limittir.`) +
        '</p>' +
        (yon < 0 ? `<p class="ak-not">Δt eksi: ikinci nokta geride. ${m('Δ~r')} geriye bakıyor, ama eksi sayıya bölününce oran yine <b>gidiş yönüne</b> döner.</p>` : '');
    }
    kayT();
    ciz();
  };

  // ================================================================ 5) katlı nokta
  const KN = {
    dar: { ad: 'Soru 4.19: −2 ≤ t ≤ 2', r: (t) => [t * t - 4, t ** 3 - 4 * t], u: (t) => [2 * t, 3 * t * t - 4], a: -2, b: 2, st: 0.1, yaz: (t) => say(t), k: 1, cift: [-2, 2], bas: [-1.5, 1], tk: 0.25 },
    genis: { ad: 'Aynı kural, −2,5 ≤ t ≤ 2,5', r: (t) => [t * t - 4, t ** 3 - 4 * t], u: (t) => [2 * t, 3 * t * t - 4], a: -2.5, b: 2.5, st: 0.1, yaz: (t) => say(t), k: 1, cift: [-2, 2], bas: [-1.5, 1], tk: 0.25 },
    sekiz: { ad: 'Sekiz: (3 cos t, 2 sin 2t)', r: (t) => [3 * cos(t), 2 * sin(2 * t)], u: (t) => [-3 * sin(t), 4 * cos(2 * t)], a: 0, b: 24, st: 1, yaz: (n) => piYaz(n, 12), k: PI / 12, cift: [6, 18], bas: [2, 15], tk: 0.45 },
  };
  // iki anın ilişkisi: ayni an, uçlar, katlı nokta ya da ayrı noktalar
  function knDurum(q, x, y) {
    const d = boy(cik(q.r(x * q.k), q.r(y * q.k)));
    if (abs(x - y) < 1e-9) return 'ayni';
    if (d > 1e-9) return 'ayri';
    return (x === q.a && y === q.b) || (x === q.b && y === q.a) ? 'uc' : 'katli';
  }
  V.reg.katliNokta = function (host) {
    const c = A.kart(host, 'Katlı nokta arama');
    let k = 'dar';
    let t1 = KN.dar.bas[0];
    let t2 = KN.dar.bas[1];
    A.secim(c, 'Eğri', Object.entries(KN).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      [t1, t2] = KN[k].bas;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-6.4, 5.6], y: [-6, 6], enCok: 430 });
    const kay = satir(c, 'ak-kaylar');
    let K = [];
    const yuv = (v) => Math.round(v * 100) / 100;
    function kur() {
      const q = KN[k];
      kay.innerHTML = '';
      const o = (v) => ({ min: q.a, max: q.b, step: q.st, val: v, yaz: q.yaz });
      K = [A.kaydir(kay, m('t_1'), o(t1), (v) => ((t1 = yuv(v)), ciz())), A.kaydir(kay, m('t_2'), o(t2), (v) => ((t2 = yuv(v)), ciz()))];
    }
    const r = satir(c);
    const koy = (x, y) => {
      t1 = x;
      t2 = y;
      K[0].set(x);
      K[1].set(y);
      ciz();
    };
    A.dugme(r, 'Çakışan çifti göster', () => koy(...KN[k].cift), 'primary-soft');
    A.dugme(r, 'İki ucu koy', () => koy(KN[k].a, KN[k].b));
    function ciz() {
      const q = KN[k];
      const [P, Q] = [t1, t2].map((t) => temiz(q.r(t * q.k)));
      const [U, W] = [t1, t2].map((t) => temiz(q.u(t * q.k)));
      const d = knDurum(q, t1, t2);
      const cak = d === 'uc' || d === 'katli';
      const kapali = boy(cik(q.r(q.a * q.k), q.r(q.b * q.k))) < 1e-9;
      const paralel = abs(U[0] * W[1] - U[1] * W[0]) < 1e-9;
      D.ciz([
        { t: 'egri', f: (x) => q.r(x * q.k), s: [q.a, q.b], renk: 'mavi', n: 140 },
        cak ? { t: 'vektor', a: P, u: kat(q.tk, U), renk: 'yesil', ad: '~r\u2009′(t₁)' } : null,
        cak && !paralel ? { t: 'vektor', a: Q, u: kat(q.tk, W), renk: 'turuncu', ad: '~r\u2009′(t₂)' } : null,
        d === 'ayri' ? { t: 'cizgi', p: [P, Q], renk: 'gri', kesik: true, ince: true } : null,
        { t: 'nokta', p: P, r: cak || d === 'ayni' ? 8 : 6, renk: 'yesil', ad: cak ? '' : 't₁' },
        { t: 'nokta', p: Q, r: cak || d === 'ayni' ? 4.5 : 6, renk: 'turuncu', ad: cak || d === 'ayni' ? '' : 't₂' },
      ]);
      D.aciklama(`t1 = ${q.yaz(t1)} noktası ${vek(P)}, t2 = ${q.yaz(t2)} noktası ${vek(Q)}`);
      const [cls, bas, met] = {
        ayni: ['orta', 'Aynı an', 't₁ = t₂. Aynı an elbette aynı noktayı verir, bu bir kesişme <b>sayılmaz</b>. Farklı iki an ara.'],
        ayri: ['orta', 'Noktalar farklı', `Aralarındaki uzaklık ${say(boy(cik(P, Q)))}. ${abs(P[0] - Q[0]) < 1e-9 ? 'x\'ler eşit ama y\'ler değil: <b>iki bileşen birden</b> eşit olmalı.' : abs(P[1] - Q[1]) < 1e-9 ? 'y\'ler eşit ama x\'ler değil: <b>iki bileşen birden</b> eşit olmalı.' : 'Sürgülerle iki noktayı üst üste getirmeye çalış.'}`],
        uc: ['iyi', 'Uçlar çakıştı: eğri kapalı', 't₁ ve t₂ aralığın iki <b>ucu</b>. Bu çakışma katlı nokta sayılmaz, yalnız eğrinin kapandığını söyler.'],
        katli: ['ko', 'Katlı nokta: eğri kendini kesti', `t₁ ≠ t₂ ve ikisi birden uç değil. Eğri bu noktadan <b>iki ayrı anda</b> geçiyor. Eğri basit değil.`],
      }[d];
      const sonuc = { dar: 'Uçlardan başka çakışma yok: <b>basit kapalı eğri</b>.', genis: 'Uçlar (2,25; ∓5,625): kapalı değil. −2 ve 2 artık içeride: <b>basit de değil</b>.', sekiz: 'Kapalı, ama ortada kendini kesiyor: <b>kapalı, basit değil</b>.' }[k];
      sag.innerHTML =
        `<p class="ak-hukum ${cls}">${bas}</p><p class="ak-h">${m('~r(t_1)')} = ${m('~r')}(${q.yaz(t1)}) = ${vek(P)}<br>${m('~r(t_2)')} = ${m('~r')}(${q.yaz(t2)}) = ${vek(Q)}</p><p>${met}</p>` +
        (cak
          ? `<p class="ak-h">${m('~r′(t_1)')} = ${vek(U)}<br>${m('~r′(t_2)')} = ${vek(W)}</p><p>` +
            (d === 'uc' ? (paralel ? 'İki teğet aynı doğrultuda: eğri burada <b>düzgün kapanıyor</b>, köşe yok.' : 'Teğetler farklı doğrultuda: eğri kapanırken <b>köşe</b> yapıyor.') : 'İki teğet, eğrinin bu noktadan iki farklı yönde geçtiğini gösteriyor.') +
            '</p>'
          : '') +
        (cak ? `<p class="ak-not">${sonuc}</p>` : `<p>Uçlar: ${kapali ? 'başlangıç ve bitiş aynı yerde.' : 'başlangıç ve bitiş farklı yerde.'}</p>`);
    }
    kur();
    ciz();
  };

  // ================================================================ 6) integral sabiti
  const IS = { R: (t) => [t * t, -cos(t), exp(t)], r: (t) => [2 * t, sin(t), exp(t)], hedef: [2, 2, 0], C: [2, 3, -1] };
  V.reg.integralSabit = function (host) {
    const c = A.kart(host, 'İntegral sabiti eğriyi kaydırır');
    let C = [0, 0, 0];
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4, merkez: [1.4, 1.4, 1.5], eksen: [4, 4, 4], eksi: 1 });
    const kay = satir(c, 'ak-kaylar uc');
    const K = [0, 1, 2].map((i) =>
      A.kaydir(kay, m(`c_${i + 1}`) + ` (${['x', 'y', 'z'][i]} yönünde kaydırır)`, { min: -2, max: 4, val: 0 }, (v) => {
        C[i] = v;
        ciz();
      })
    );
    const r = satir(c);
    const koy = (a, n) => {
      C = a.slice();
      C.forEach((v, i) => K[i].set(v));
      ciz(n);
    };
    A.dugme(r, 'Sık hata: C = r(0) al', () => koy([2, 2, 0], 'hata'));
    A.dugme(r, 'Doğru C\'yi göster', () => koy(IS.C, 'dogru'), 'primary-soft');
    A.dugme(r, 'C = 0', () => koy([0, 0, 0]));
    function ciz(ne) {
      const f = (t) => top(IS.R(t), C);
      const p0 = temiz(f(0));
      const h = IS.hedef;
      const fark = temiz(cik(h, p0));
      const tamam = !boy(fark);
      const u = kat(0.55, IS.r(1));
      const kaydi = boy(C) > 0;
      S.ciz([
        kaydi ? { t: 'egri', f: IS.R, s: [0, 1.35], renk: 'gri', kesik: true, n: 60 } : null,
        kaydi ? { t: 'vektor', a: IS.R(1), u, renk: 'gri', ince: true } : null,
        kaydi ? { t: 'vektor', a: IS.R(0), u: C, renk: 'mor', ad: '~C', orta: true, ince: true } : null,
        { t: 'egri', f, s: [0, 1.35], renk: 'mavi', n: 60 },
        { t: 'vektor', a: f(1), u, renk: 'yesil', ad: '~r\u2009′(1)' },
        { t: 'nokta', p: h, renk: 'kirmizi', r: 6, ad: 'hedef (2, 2, 0)', izdus: true },
        { t: 'nokta', p: p0, renk: tamam ? 'yesil' : 'mavi', ad: tamam ? '' : '~r(0)' },
      ]);
      S.aciklama(`C = ${vek(C)}, r(0) = ${vek(p0)}, hedef (2, 2, 0)`);
      const ad = ['x', 'y', 'z'];
      sag.innerHTML =
        `<p class="ak-hukum ${tamam ? 'iyi' : 'orta'}">${tamam ? 'Eğri verilen noktadan başlıyor' : 'Başlangıç henüz (2, 2, 0) değil'}</p>` +
        `<p class="ak-h">${m('~r(t) = (t^2 + c_1; −cos t + c_2; e^t + c_3)')}<br>${m('~C')} = ${vek(C)}<br>${m('~r(0)')} = (0 ${ps(C[0])}; −1 ${ps(C[1])}; 1 ${ps(C[2])}) = <b>${vek(p0)}</b></p><p>` +
        (tamam
          ? `${m('~C')} = (2, 3, −1) tek doğru seçimdir. Verilen ${m('~r(0)')} = (2, 2, 0) ile aynı <b>değil</b>, çünkü ilkel t = 0'da (0, −1, 1) veriyor.`
          : `Eksik kalan: ${fark.map((v, i) => (v ? `${ad[i]} yönünde ${say(v)}` : '')).filter(Boolean).join(', ')}.`) +
        `</p><p>Yeşil teğet ile gri teğet <b>eşit</b>: ${m('~C')} sabit olduğu için türevi sıfırdır. Eğrinin biçimi değişmez, yalnız yeri kayar.</p>` +
        (ne === 'hata' ? `<p class="ak-not">${m('~C = ~r(0)')} yazınca başlangıç ${vek(p0)} oldu. −cos 0 = −1 ve ${m('e^0')} = 1 hesaba katılmadığı için y'de 1 eksik, z'de 1 fazla.</p>` : '');
    }
    ciz();
  };

  V.k4 = { BIL, kesis, kume, icinde, ONTK, TD, tam, EGRI, kendi, KT, DT, KN, knDurum, IS, piYaz }; // tex/dogrula/konu04.py bunları okur
})();

/* Konu 5 arayüzleri: yayKiris, helisAc, yayAdim, frenetUzay, egrilikCemberi, ivmeAyir */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, m, top, cik, kat, boy, nok, carp } = A;
  const { sin, cos, exp, sqrt, abs, PI, min, max, round } = Math;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const temiz = (a) => a.map((x) => (abs(x) < 1e-9 ? 0 : x));
  const obeb = (a, b) => (b ? obeb(b, a % b) : a);
  const piYaz = (n, d) => {
    if (!n) return '0';
    const g = obeb(abs(n), d);
    const p = abs(n) / g;
    const q = d / g;
    return (n < 0 ? '−' : '') + (p === 1 ? '' : p) + 'π' + (q === 1 ? '' : '/' + q);
  };
  const birim = (a) => kat(1 / boy(a), a);
  function acilir(ust, ad, liste, ilk, fn) {
    const l = el('label', 'k5-secl', `<span>${ad}</span>`);
    const s = el('select', 'k5-sec');
    liste.forEach(([k, t]) => {
      const o = el('option', '', V.esc(t));
      o.value = k;
      s.append(o);
    });
    s.value = ilk;
    s.onchange = () => fn(s.value);
    l.append(s);
    ust.append(l);
    return s;
  }
  // kendi kendine ilerleyen kaydırıcı: düğme basılınca oynar, bitince durur
  function oynatici(host, ust, yazi, adim, bitti, ms) {
    let id = 0;
    const b = A.dugme(ust, yazi, () => (id ? dur() : basla()), 'primary-soft');
    function dur() {
      clearInterval(id);
      id = 0;
      b.textContent = yazi;
    }
    function basla() {
      adim(true);
      b.textContent = 'Durdur';
      id = setInterval(() => {
        if (!host.isConnected || bitti()) return dur();
        adim(false);
        if (bitti()) dur();
      }, ms);
    }
    return dur;
  }

  // ================================================================ 1) kirişlerle ölçme
  const KIR = {
    cember: { ad: 'Yarım çember, yarıçap 3', r: (t) => [3 * cos(t), 3 * sin(t)], h: () => 3, a: 0, b: PI, L: 3 * PI, tam: '3π', x: [-3.7, 3.7], y: [-0.7, 3.7] },
    sikloid: { ad: 'Sikloid kemeri, a = 1 (Ek 3)', r: (t) => [t - sin(t), 1 - cos(t)], h: (t) => 2 * abs(sin(t / 2)), a: 0, b: 2 * PI, L: 8, tam: '8a = 8', x: [-0.5, 6.8], y: [-1.1, 3.2] },
    kubik: { ad: '(t², t³), 0 ≤ t ≤ 2', r: (t) => [t * t, t * t * t], h: (t) => t * sqrt(4 + 9 * t * t), a: 0, b: 2, L: (40 * sqrt(40) - 8) / 27, tam: '(40√40 − 8)/27', x: [-3, 9], y: [-0.7, 8.4] },
  };
  const kirisler = (q, n) => {
    const p = [];
    for (let i = 0; i <= n; i++) p.push(temiz(q.r(q.a + ((q.b - q.a) * i) / n)));
    const d = p.slice(1).map((x, i) => boy(cik(x, p[i])));
    return { p, d, T: d.reduce((a, b) => a + b, 0) };
  };
  V.reg.yayKiris = function (host) {
    const c = A.kart(host, 'Eğriyi kirişlerle ölçme');
    let k = 'cember';
    let n = 2;
    const ust = satir(c, 'k5-ust');
    acilir(ust, 'Eğri:', Object.entries(KIR).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), ciz()));
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: KIR.cember.x, y: KIR.cember.y, oran: 0.62 });
    const kay = satir(c, 'ak-kaylar k5-tek');
    const K = A.kaydir(kay, 'Kiriş sayısı n', { min: 1, max: 32, val: n }, (v) => ((n = v), ciz()));
    const r = satir(c);
    A.dugme(r, 'n’yi iki katına çıkar', () => ((n = n >= 32 ? 1 : n * 2), K.set(n), ciz()), 'primary-soft');
    A.dugme(r, 'Baştan (n = 1)', () => ((n = 1), K.set(1), ciz()));
    function ciz() {
      const q = KIR[k];
      const s = kirisler(q, n);
      const dt = (q.b - q.a) / n;
      const orta = q.h(q.a + dt / 2);
      Object.assign(D, { x: q.x, y: q.y });
      D.ciz([
        { t: 'egri', f: q.r, s: [q.a, q.b], renk: 'mavi', n: 160 },
        { t: 'cizgi', p: s.p, renk: 'turuncu' },
        ...s.p.map((p) => ({ t: 'nokta', p, r: n > 16 ? 2.6 : 4, renk: 'turuncu' })),
      ]);
      D.aciklama(`${q.ad}, ${n} kirişle ölçüldü, toplam ${say(s.T)}`);
      const fark = q.L - s.T;
      const on = [1, 2, 4, 8, 16, 32];
      const dz = on.includes(n) ? on : [...on, n].sort((a, b) => a - b);
      const sat = dz.map((i) => [i, kirisler(q, i).T]);
      const eski = n > 1 && n % 2 === 0 ? q.L - kirisler(q, n / 2).T : null;
      sag.innerHTML =
        (n <= 4 ? `<p class="ak-h">${s.d.map((x) => say(x)).join(' + ')}${n > 1 ? ' = ' + say(s.T) : ''}</p>` : `<p class="ak-h">${n} kirişin toplamı: <b>${say(s.T, 3)}</b></p>`) +
        `<table class="k5-tb"><thead><tr><th>n</th><th>toplam</th><th>eksiği</th></tr></thead><tbody>${sat.map(([i, T]) => `<tr${i === n ? ' class="on"' : ''}><td>${i}</td><td>${say(T, 3)}</td><td>${say(q.L - T, 3)}</td></tr>`).join('')}</tbody></table>` +
        `<p>Gerçek uzunluk: <b>${q.tam}${/^\d/.test(q.tam) && k !== 'cember' ? '' : ' ≈ ' + say(q.L, 3)}</b>. ` +
        (n === 1
          ? 'Tek kiriş yalnız iki ucu birleştiriyor. Bu, yol değil yer değiştirmedir.'
          : `Her kiriş kendi yayından kısadır, bu yüzden toplam ${say(fark, 3)} eksik.${eski ? ` n = ${n / 2} iken eksik ${say(eski, 3)} idi, parçalar küçülünce kiriş yaya yapıştı.` : ''}`) +
        '</p>' +
        `<p class="ak-not">İntegralle bağlantı: ilk kirişin boyu ${say(s.d[0], 3)}. O parçanın ortasında ${m('‖~r′(t)‖ · Δt')} = ${say(orta, 3)} · ${say(dt, 3)} = ${say(orta * dt, 3)}. n büyüdükçe ikisi eşitlenir, toplam da ${m('∫ ‖~r′(t)‖ dt')} olur.</p>`;
    }
    ciz();
  };

  // ================================================================ 2) silindiri aç
  // w: çember boyunca yol (0..2πa), u: açılma oranı. u = 0'da (a cos t, a sin t), u = 1'de düz.
  const acNokta = (a, w, u) => {
    const f = w - PI * a;
    if (u > 0.999) return [-a, -f];
    const R = a / (1 - u);
    const q = f / R;
    return [-a + R * (1 - cos(q)), -R * sin(q)];
  };
  V.reg.helisAc = function (host) {
    const c = A.kart(host, 'Silindiri açınca helis');
    let a = 5;
    let b = 12;
    let u = 0;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.4, eksen: null, izgara: false, bakis: [205, 14], oran: 0.95 });
    const kay = satir(c, 'ak-kaylar uc');
    const Ka = A.kaydir(kay, 'a (yarıçap)', { min: 1, max: 8, val: a }, (v) => ((a = v), ciz()));
    const Kb = A.kaydir(kay, 'b (yükselme)', { min: 0, max: 15, val: b }, (v) => ((b = v), ciz()));
    const Ku = A.kaydir(kay, 'Açılma', { min: 0, max: 100, step: 5, val: 0, yaz: (v) => '%' + v }, (v) => (dur(), (u = v / 100), ciz()));
    const r = satir(c);
    let yon = 1;
    const dur = oynatici(
      host,
      r,
      'Aç / kapat',
      (ilk) => {
        if (ilk) {
          yon = u >= 0.5 ? -1 : 1;
          S.bak(yon > 0 ? 184 : 205, yon > 0 ? 5 : 14);
        }
        u = max(0, min(1, round((u + yon * (A.azalt() ? 1 : 0.05)) * 100) / 100));
        Ku.set(u * 100);
        ciz();
      },
      () => (yon > 0 ? u >= 1 : u <= 0),
      60
    );
    const hazir = (t, x, y) => A.dugme(r, t, () => ((a = x), (b = y), Ka.set(x), Kb.set(y), ciz()));
    hazir('Soru 5.1', 5, 12);
    hazir('Test 1', 8, 15);
    hazir('Ek 5', 3, 4);
    function ciz() {
      const ol = 8 / max(2 * PI * a, 2 * PI * b); // sahneye sığdır
      const ra = a * ol;
      const h = 2 * PI * b * ol;
      const n = (w, z) => [...acNokta(ra, w, u), z];
      const son = 2 * PI * ra;
      S.merkez = [-ra * u, 0, h / 2];
      S.ciz([
        b ? { t: 'yuzey', f: (w, z) => n(w, z), s: [0, son], q: [0, h], ns: 28, nq: 6, renk: 'gri', donuk: 0.07 } : null,
        { t: 'egri', f: (w) => n(w, 0), s: [0, son], renk: 'turuncu', n: 60 },
        b ? { t: 'cizgi', p: [n(son, 0), n(son, h)], renk: 'yesil' } : null,
        b ? { t: 'egri', f: (w) => n(w, (h * w) / son), s: [0, son], renk: 'kirmizi', n: 80 } : null,
        { t: 'etiket', p: n(son / 2, 0), ad: '2πa', renk: 'turuncu', yon: [0, 1] },
        b ? { t: 'etiket', p: n(son, h / 2), ad: '2πb', renk: 'yesil', yon: [1, 0] } : null,
        b ? { t: 'etiket', p: n(son * 0.42, h * 0.42), ad: 'ℓ', renk: 'kirmizi', yon: [-1, -1] } : null,
        { t: 'nokta', p: n(0, 0), renk: 'mavi', r: 4 },
      ]);
      const k = a * a + b * b;
      const kk = A.kok(k);
      const tam = !/√/.test(kk);
      const L = tam ? `${2 * +kk}π` : `2π${kk}`;
      S.aciklama(`Yarıçapı ${a}, yükselme katsayısı ${b} olan helisin sarılı olduğu silindir, yüzde ${round(u * 100)} açılmış`);
      sag.innerHTML =
        `<p class="ak-h">${m('~r(t)')} = (${a} cos t; ${a} sin t; ${b}t), 0 ≤ t ≤ 2π</p>` +
        `<table class="k5-tb"><tbody><tr class="r-turuncu"><td>taban (çevre) <b>2πa</b></td><td>${2 * a}π</td></tr><tr class="r-yesil"><td>yükseklik <b>2πb</b></td><td>${2 * b}π</td></tr><tr class="r-kirmizi"><td>köşegen <b>ℓ</b></td><td>${L} ≈ ${say(2 * PI * sqrt(k))}</td></tr></tbody></table>` +
        `<p>${
          b === 0
            ? 'b = 0: yükselme yok, helis kapanıp çember oldu. Uzunluk yalnız çevre kadar.'
            : u > 0.95
              ? `Yüzey düzleşti. Helis eğri görünüyordu ama açılınca <b>düz bir köşegen</b> oldu. Pisagor: √((${2 * a}π)² + (${2 * b}π)²) = ${L}.`
              : u > 0.02
                ? 'Yüzey açılırken esnemiyor, bu yüzden kırmızı çizginin uzunluğu değişmiyor.'
                : 'Silindir kapalı. “Aç / kapat” düğmesine bas: uzunluk değişmeden helisin düz bir köşegene döndüğünü göreceksin.'
        }</p>` +
        `<p class="ak-not">İntegral aynı sayıyı verir: ${m('‖~r′(t)‖')} = √(${a}² + ${b}²) = ${kk}${tam ? '' : ' ≈ ' + say(sqrt(k))}, bu sabit 2π ile çarpılır. ${b > 2 * a ? 'Yükseklik tabandan çok büyük, köşegen neredeyse yükseklik kadar.' : b && a > 2 * b ? 'Taban yükseklikten çok büyük, köşegen neredeyse çevre kadar.' : ''}</p>`;
    }
    ciz();
  };

  // ================================================================ 3) yay uzunluğu adımları
  const YAY = {
    helis: {
      ad: 'Soru 5.1', b: 'Helis', L: 26 * PI,
      s: [
        ['~r(t) = (5 cos t; 5 sin t; 12t),  0 ≤ t ≤ 2π', 'verilen eğri', 'Uzunluk isteniyor. Önce türev, sonra norm, en son integral.'],
        ['~r′(t) = (−5 sin t; 5 cos t; 12)', 'bileşen bileşen türev', 'Neden türev? ‖~r′(t)‖ birim zamanda alınan yoldur.'],
        ['‖~r′(t)‖ = √(25 sin^2 t + 25 cos^2 t + 144)', 'kareleri topla, kök al', 'Eksi işareti karede kaybolur: (−5 sin t)^2 = 25 sin^2 t.'],
        ['= √(25(sin^2 t + cos^2 t) + 144) = √(25 + 144)', 'sin² t + cos² t = 1', 'Sinüs ile kosinüsün önünde aynı sayı var. 25 ortak çarpan olunca parantez 1 olur ve t kaybolur.'],
        ['= √169 = 13', 'sabit sürat', 'Norm t’ye bağlı değil: helis boyunca sürat hep 13.'],
        ['ℓ = ∫_0^{2π} 13 dt = [13t]_0^{2π}', 'sabitin ilkeli', '13’ün ilkeli 13t.'],
        ['ℓ = 13 · 2π − 13 · 0 = 26π', 'üst sınır eksi alt sınır', 'Sonuç 26π. Uçlar arası uzaklık 24π, yol bundan uzun: tutarlı.'],
      ],
    },
    kare: {
      ad: 'Ek 1', b: 'Tam kare', L: exp(2),
      s: [
        ['~r(t) = (2t; t^2; ln t),  1 ≤ t ≤ e', 'verilen eğri', 'Aynı yol: türev, norm, integral.'],
        ['~r′(t) = (2; 2t; 1/t)', 'bileşen bileşen türev', '(ln t)′ = 1/t.'],
        ['‖~r′(t)‖^2 = 4 + 4t^2 + 1/t^2', 'kareleri topla', 'Ortada sabit bir sayı var: 4. Bu, tam kare olabileceğinin işareti.'],
        ['(2t + 1/t)^2 = 4t^2 + 2 · 2t · (1/t) + 1/t^2 = 4t^2 + 4 + 1/t^2', 'tam kare denemesi', 'Çift çarpım 2 · 2t · (1/t) = 4 tam olarak o sabit sayı. Tuttu.'],
        ['‖~r′(t)‖ = |2t + 1/t| = 2t + 1/t', 't ≥ 1 olduğu için artı', 'Kökten çıkan şey mutlak değerdir. Aralıkta içerisi artı, mutlak değer kalkar.'],
        ['ℓ = ∫_1^e (2t + 1/t) dt = [t^2 + ln t]_1^e', 'ilkel', '2t’nin ilkeli t^2, 1/t’nin ilkeli ln t.'],
        ['üst: e^2 + 1,  alt: 1 + 0 = 1', 'sınırları ayrı ayrı koy', 'ln e = 1 ve ln 1 = 0.'],
        ['ℓ = (e^2 + 1) − 1 = e^2 ≈ 7,39', 'çıkar', 'Uçlar arası uzaklık yaklaşık 7,32. Yol biraz daha uzun: tutarlı.'],
      ],
    },
    degis: {
      ad: 'Ek 2', b: 'Değişken değiştirme', L: (13 * sqrt(13) - 8) / 27,
      s: [
        ['~r(t) = (t^2; t^3),  0 ≤ t ≤ 1', 'verilen eğri', 'Düzlem eğrisi, z bileşeni yok.'],
        ['~r′(t) = (2t; 3t^2)', 'bileşen bileşen türev', 'Üs başa iner, üs bir azalır.'],
        ['‖~r′(t)‖ = √(4t^2 + 9t^4) = √(t^2(4 + 9t^2))', 't² ortak çarpan', 'Tam kare değil. t^2’yi dışarı almayı dene.'],
        ['= t √(4 + 9t^2)', '0 ≤ t ≤ 1, |t| = t', 'Dışarıdaki t, içerinin türevine (18t) benziyor. Değişken değiştirme işareti bu.'],
        ['u = 4 + 9t^2,  du = 18t dt,  t dt = du/18', 'değişken değiştir', 'Sınırlar da değişir: t = 0 için u = 4, t = 1 için u = 13.'],
        ['ℓ = (1/18) ∫_4^{13} u^{1/2} du', 'yeni sınırlarla yaz', 'Artık t yok, sınırlar da u’nun.'],
        ['= (1/18) · (2/3) [u^{3/2}]_4^{13} = (1/27) [u^{3/2}]_4^{13}', 'ilkel', 'Üs bir artar, yeni üsse bölünür: 3/2’ye bölmek 2/3 ile çarpmaktır.'],
        ['ℓ = (13√13 − 8)/27 ≈ 1,44', '4^(3/2) = 2³ = 8', 'Uçlar arası uzaklık √2 ≈ 1,41. Yol biraz daha uzun: tutarlı.'],
      ],
    },
    sikloid: {
      ad: 'Ek 3', b: 'Yarım açı', L: 8,
      s: [
        ['~r(t) = (a(t − sin t); a(1 − cos t)),  0 ≤ t ≤ 2π', 'verilen eğri', 'Sikloidin bir kemeri.'],
        ['~r′(t) = (a(1 − cos t); a sin t)', 'bileşen bileşen türev', 'a sabit çarpan.'],
        ['‖~r′(t)‖^2 = a^2(1 − 2 cos t + cos^2 t + sin^2 t)', 'kareyi aç, topla', 'Kareyi açınca cos^2 t ortaya çıkar, sin^2 t ile birleşecek.'],
        ['= 2a^2(1 − cos t)', 'cos² t + sin² t = 1', '1 + 1 = 2. Geriye 1 − cos t kaldı. Kökü nasıl alacağız?'],
        ['= 2a^2 · 2 sin^2(t/2) = 4a^2 sin^2(t/2)', '1 − cos t = 2 sin²(t/2)', 'Yarım açı özdeşliği, içeriyi tam kareye çevirir.'],
        ['‖~r′(t)‖ = 2a sin(t/2)', '0 ≤ t/2 ≤ π, sinüs eksi olmaz', 'Mutlak değer bu aralıkta kalkar.'],
        ['ℓ = 2a [−2 cos(t/2)]_0^{2π}', 'ilkel', 'sin(t/2)’nin ilkeli −2 cos(t/2).'],
        ['ℓ = 2a (2 − (−2)) = 8a', 'cos π = −1, cos 0 = 1', 'İki eksi yan yana: 2 − (−2) = 4. Uçlar arası 2πa ≈ 6,28a, yol 8a.'],
      ],
    },
  };
  V.reg.yayAdim = function (host) {
    let k = 'helis';
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k5-ad',
      render(f, sure, P) {
        P.stage.innerHTML = `<ol class="k5-lis">${f.sat.map(([a, b], i) => `<li${i === f.sat.length - 1 ? ' class="son"' : ''}>${m(a)}<small>${b}</small></li>`).join('')}${Array.from({ length: f.top - f.sat.length }, (_, i) => `<li class="bek">${f.sat.length + i + 1}. adım</li>`).join('')}</ol>`;
      },
    });
    const row = V.btnRow(
      P,
      'Örnek',
      Object.entries(YAY).map(([n, q]) => [`${q.ad}: ${q.b}`, () => ((k = n), yukle())])
    );
    function yukle() {
      row.querySelectorAll('button').forEach((b, i) => {
        const on = Object.keys(YAY)[i] === k;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on);
      });
      const q = YAY[k];
      P.load(q.s.map((x, i) => ({ msg: `<b>${q.ad}, ${i + 1}. adım.</b> ${m(x[2])}`, sat: q.s.slice(0, i + 1), top: q.s.length })));
    }
    yukle();
  };

  // ================================================================ 4) T, N, B çatısı
  const KOK2 = sqrt(2);
  const EGRI = {
    cember: { ad: 'Çember, a = 2 (Soru 5.2)', yazi: '2 cos t; 2 sin t; 0', r: (t) => [2 * cos(t), 2 * sin(t), 0], u: (t) => [-2 * sin(t), 2 * cos(t), 0], w: (t) => [-2 * cos(t), -2 * sin(t), 0], a: 0, N: 48, pi: 24, i0: 5, k: 1.5, ka: 0.8, S: { kapsam: 3.3, merkez: [0, 0, 0.4], eksen: 2.6 },
      not: () => `${m('~B')} hiç değişmiyor, hep (0, 0, 1). Çember düzlemden çıkmıyor.` },
    helis: { ad: 'Helis, a = 3, b = 4 (Ek 5)', yazi: '3 cos t; 3 sin t; 4t', r: (t) => [3 * cos(t), 3 * sin(t), 4 * t], u: (t) => [-3 * sin(t), 3 * cos(t), 4], w: (t) => [-3 * cos(t), -3 * sin(t), 0], a: 0, N: 48, pi: 24, i0: 22, k: 4, ka: 1.4, S: { kapsam: 13.5, merkez: [0, 0, 12], eksen: [4, 4, 25] },
      not: () => `${m('~N')}’nin üçüncü bileşeni hep 0: ok yatay ve hep eksene bakıyor. Eğrilik her noktada 3/25.` },
    ustel: { ad: '(eᵗ, e⁻ᵗ, √2 t) (Soru 5.3)', yazi: 'eᵗ; e⁻ᵗ; √2 t', r: (t) => [exp(t), exp(-t), KOK2 * t], u: (t) => [exp(t), -exp(-t), KOK2], w: (t) => [exp(t), exp(-t), 0], a: -1.2, N: 48, ad1: 0.05, i0: 24, k: 1.3, ka: 0.6, S: { kapsam: 3.7, merkez: [1.4, 1.4, 0.2], eksen: 3 },
      not: (t) => (abs(t) < 1e-9 ? 'Soru 5.3’ün cevabı bu ekranda. Aşağıdaki sayıları çözümle karşılaştır.' : 'Soru 5.3 için kaydırıcıyı t = 0’a getir.') },
    kubik: { ad: '(t, t², t³) (Ek 6, Ek 13)', yazi: 't; t²; t³', r: (t) => [t, t * t, t * t * t], u: (t) => [1, 2 * t, 3 * t * t], w: (t) => [0, 2, 6 * t], a: -1.2, N: 48, ad1: 0.05, i0: 24, k: 0.9, ka: 0.22, S: { kapsam: 2.3, merkez: [0, 0.7, 0], eksen: 1.6 },
      not: (t) => (abs(t) < 1e-9 ? `t = 0’da çatı, eksenlerle aynı: ${m('~T = ~i, ~N = ~j, ~B = ~k')}.` : abs(t - 1) < 1e-9 ? 'Ek 13’ün anı: κ ≈ 0,166.' : `${m('~B')}’nin yönü sürekli değişiyor: eğri tek bir düzlemde kalmıyor.`) },
    s56: { ad: '(5 cos t, 5 sin t, 6t²) (Soru 5.6)', yazi: '5 cos t; 5 sin t; 6t²', r: (t) => [5 * cos(t), 5 * sin(t), 6 * t * t], u: (t) => [-5 * sin(t), 5 * cos(t), 12 * t], w: (t) => [-5 * cos(t), -5 * sin(t), 12], a: -1.2, N: 48, ad1: 0.05, i0: 24, k: 3.2, ka: 0.4, S: { kapsam: 8, merkez: [1.5, 0, 4], eksen: [6, 6, 9] },
      not: (t) => (abs(t) < 1e-9 ? 'Soru 5.6’nın cevabı: tam bu anda hız ile ivme dik.' : 'Hız ile ivmenin dik olduğu anı görmek için kaydırıcıyı t = 0’a getir.') },
    s57: { ad: '(e⁻ᵗ, 2 cos 3t, 2 sin 3t) (Soru 5.7)', yazi: 'e⁻ᵗ; 2 cos 3t; 2 sin 3t', r: (t) => [exp(-t), 2 * cos(3 * t), 2 * sin(3 * t)], u: (t) => [-exp(-t), -6 * sin(3 * t), 6 * cos(3 * t)], w: (t) => [exp(-t), -18 * cos(3 * t), -18 * sin(3 * t)], a: 0, N: 50, ad1: 0.05, i0: 0, k: 1.4, ka: 0.09, S: { kapsam: 3.2, merkez: [0.3, 0, 0], eksen: 2.5 },
      not: (t) => (t < 1e-9 ? 'Soru 5.7 ve Ek 12’nin anı.' : `Cisim x = e⁻ᵗ ile yavaş yavaş yz düzlemine yaklaşıyor. Geriye neredeyse yalnız dönme kalıyor.`) },
    dogru: { ad: 'Doğru: (t, 1 + t, 2 + t)', yazi: 't; 1 + t; 2 + t', r: (t) => [t, 1 + t, 2 + t], u: () => [1, 1, 1], w: () => [0, 0, 0], a: -1.2, N: 48, ad1: 0.05, i0: 24, k: 1.5, ka: 1, S: { kapsam: 3.4, merkez: [0.3, 1, 1.6], eksen: 3 }, not: () => '' },
  };
  const tDeger = (q, i) => (q.pi ? (i * PI) / q.pi : round((q.a + i * q.ad1) * 1000) / 1000);
  function frenet(q, t) {
    const u = q.u(t);
    const w = q.w(t);
    const v = boy(u);
    const x = carp(u, w);
    const X = boy(x);
    const kap = X / v ** 3;
    const T = birim(u);
    const var1 = kap > 1e-9;
    const B = var1 ? birim(x) : null;
    const N = var1 ? carp(B, T) : null;
    const aT = nok(u, w) / v;
    return { u, w, v, x, X, kap, T, B, N, aT, aN: X / v };
  }
  V.reg.frenetUzay = function (host) {
    const c = A.kart(host, 'Eğri boyunca T, N, B çatısı');
    let k = 'helis';
    let kip = 'cati';
    let i = EGRI.helis.i0;
    const ust = satir(c, 'k5-ust');
    acilir(ust, 'Eğri:', Object.entries(EGRI).map(([a, q]) => [a, q.ad]), k, (v) => {
      dur();
      k = v;
      i = EGRI[k].i0;
      kayT();
      ciz();
    });
    A.secim(ust, 'Ne gösterilsin', [['cati', 'T, N, B'], ['cember', 'Eğrilik çemberi'], ['ivme', 'İvmeyi ayır']], kip, (v) => ((kip = v), ciz()));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, Object.assign({ cetvel: false, izgara: false, oran: 0.92 }, EGRI.helis.S));
    const kay = satir(c, 'ak-kaylar k5-tek');
    let K;
    const tYaz = (n) => (EGRI[k].pi ? piYaz(+n, EGRI[k].pi) : say(tDeger(EGRI[k], +n)));
    function kayT() {
      kay.innerHTML = '';
      K = A.kaydir(kay, 't', { min: 0, max: EGRI[k].N, val: i, yaz: tYaz }, (v) => (dur(), (i = v), ciz()));
    }
    const r = satir(c);
    const dur = oynatici(
      host,
      r,
      'Yürüt',
      (ilk) => {
        if (ilk) i = i >= EGRI[k].N ? 0 : i;
        else i = min(EGRI[k].N, i + (A.azalt() ? 6 : 1));
        K.set(i);
        ciz();
      },
      () => i >= EGRI[k].N,
      A.azalt() ? 1200 : 140
    );
    function ciz() {
      const q = EGRI[k];
      const t = tDeger(q, i);
      const P = temiz(q.r(t));
      const f = frenet(q, t);
      const son = tDeger(q, q.N);
      Object.assign(S, q.S);
      const rho = 1 / f.kap;
      const cz = kip === 'cember' && f.N && rho < 4 * q.S.kapsam;
      const M = f.N && top(P, kat(rho, f.N));
      const n = [
        { t: 'egri', f: q.r, s: [q.a, son], renk: 'gri', ince: true, n: 160 },
        i ? { t: 'egri', f: q.r, s: [q.a, t], renk: 'mavi', n: max(4, i * 3) } : null,
      ];
      if (kip === 'ivme') {
        const aT = kat(f.aT * q.ka, f.T);
        const a = kat(q.ka, f.w);
        if (f.N) {
          const aN = kat(f.aN * q.ka, f.N);
          if (abs(f.aT * q.ka) > 0.04 * q.S.kapsam) {
            n.push({ t: 'cizgi', p: [top(P, aT), top(P, a), top(P, aN)], renk: 'gri', kesik: true, ince: true });
            n.push({ t: 'vektor', a: P, u: aT, renk: 'kirmizi', ad: 'aᴛ' });
          }
          n.push({ t: 'vektor', a: P, u: aN, renk: 'yesil', ad: 'aɴ' });
          if (abs(f.aT * q.ka) > 0.04 * q.S.kapsam) n.push({ t: 'vektor', a: P, u: a, renk: 'turuncu', ad: '~a' });
        }
      } else {
        n.push({ t: 'vektor', a: P, u: kat(q.k, f.T), renk: 'kirmizi', ad: '~T' });
        if (f.N) {
          n.push({ t: 'vektor', a: P, u: kat(q.k, f.N), renk: 'yesil', ad: '~N' });
          if (kip === 'cati') n.push({ t: 'vektor', a: P, u: kat(q.k, f.B), renk: 'turuncu', ad: '~B' });
        }
        if (cz) {
          n.push({ t: 'egri', f: (x) => top(M, top(kat(-rho * cos(x), f.N), kat(rho * sin(x), f.T))), s: [-PI, PI], renk: 'mor', n: 90 });
          n.push({ t: 'cizgi', p: [P, M], renk: 'mor', kesik: true, ince: true });
          n.push({ t: 'nokta', p: M, r: 3.5, renk: 'mor', ad: 'M' });
        }
      }
      n.push({ t: 'nokta', p: P, renk: 'mavi' });
      S.ciz(n);
      S.aciklama(`${q.ad}, t = ${tYaz(i)}, nokta ${vek(P)}`);
      const t2 = tDeger(q, min(q.N, i + 1));
      const kap2 = frenet(q, t2).kap;
      const yonK = i >= q.N ? '' : abs(kap2 - f.kap) < 1e-7 ? '' : kap2 > f.kap ? 'Biraz ileride eğrilik artacak: viraj keskinleşiyor.' : 'Biraz ileride eğrilik azalacak: viraj açılıyor.';
      const hiz = abs(f.aT) < 1e-9 ? 0 : f.aT;
      const kisa = hiz && abs(f.aT * q.ka) <= 0.04 * q.S.kapsam ? ' Bu anda a<sub>T</sub> çok küçük: kırmızı ok bir nokta kadar kısa kaldığı için çizilmedi, ivme neredeyse yeşil okla aynı.' : '';
      let h = `<p class="ak-h">t = <b>${tYaz(i)}</b>, nokta ${vek(P)}<br>${m('~r′')} = ${vek(temiz(f.u))}<br>${m('~r″')} = ${vek(temiz(f.w))}<br>`;
      if (!f.N) {
        h += `${m('~T')} = ${vek(temiz(f.T))}<br>κ = 0</p><p class="ak-hukum orta">${m('~N')} ve ${m('~B')} tanımsız.</p><p>Doğruda teğet hiç dönmüyor: ${m('~T′ = ~0')}. Sıfır vektörünün yönü olmadığı için “virajın içi” diye bir yön yok. Eğrilik 0, eğrilik yarıçapı sonsuz${kip === 'ivme' ? '. İvme de sıfır' : ''}.</p>`;
      } else if (kip === 'ivme') {
        h += `${m('~r′ · ~r″')} = ${say(nok(f.u, f.w))}, sürat ${say(f.v)}</p><table class="k5-tb"><tbody><tr class="r-kirmizi"><td><b>a<sub>T</sub></b> = ${say(nok(f.u, f.w))} / ${say(f.v)}</td><td>${say(f.aT)}</td></tr><tr class="r-yesil"><td><b>a<sub>N</sub></b> = κv² = ${say(f.kap, 3)} · ${say(f.v * f.v)}</td><td>${say(f.aN)}</td></tr><tr class="r-turuncu"><td><b>‖${m('~a')}‖</b> = √(a<sub>T</sub>² + a<sub>N</sub>²)</td><td>${say(boy(f.w))}</td></tr></tbody></table>` +
          `<p class="ak-hukum ${hiz > 0 ? 'iyi' : hiz < 0 ? 'ko' : 'orta'}">${hiz > 0 ? 'Hızlanıyor' : hiz < 0 ? 'Yavaşlıyor' : 'Sürat o an değişmiyor'}</p>` +
          `<p>${hiz > 0 ? 'Kırmızı ok gidiş yönünde: ivmenin hıza paralel parçası onu ileri itiyor.' : hiz < 0 ? 'Kırmızı ok gidiş yönünün tersinde: ivmenin o parçası fren yapıyor.' : `Kırmızı ok yok: ${m('~r′ · ~r″')} = 0. İvmenin tamamı ${m('~N')} yönünde, yalnız yön değişiyor.`} Yeşil ok hep virajın içine bakar.${kisa}</p><p>${q.not(t)}</p>`;
      } else {
        h += `${m('~r′ × ~r″')} = ${vek(temiz(f.x))}</p><table class="k5-tb"><tbody><tr class="r-kirmizi"><td><b>${m('~T')}</b></td><td>${vek(temiz(f.T), 3)}</td></tr><tr class="r-yesil"><td><b>${m('~N')}</b></td><td>${vek(temiz(f.N), 3)}</td></tr><tr class="r-turuncu"><td><b>${m('~B')}</b></td><td>${vek(temiz(f.B), 3)}</td></tr></tbody></table>` +
          `<p class="ak-h">κ = ${say(f.X)} / ${say(f.v)}³ = <b>${say(f.kap, 3)}</b>, ρ = ${say(rho)}</p>` +
          (kip === 'cember'
            ? `<p>Mor çember eğriye bu noktada en iyi oturan çember. Merkezi, ${m('~N')} yönünde ρ = ${say(rho)} uzakta.${cz ? '' : ' Yarıçap çok büyük, sahneye sığmıyor: eğri burada neredeyse düz.'} ${yonK}</p>`
            : `<p>${q.not(t)}</p>${yonK ? `<p>${yonK}</p>` : ''}`);
      }
      const kn = kip === 'ivme' ? q.ka : q.k;
      h += `<p class="k5-kucuk">Oklar görünsün diye ${say(kn)} katı boyda çizildi, yönleri doğrudur.</p>`;
      sag.innerHTML = h;
    }
    kayT();
    ciz();
  };

  // ================================================================ 5) eğrilik çemberi (düzlem)
  const DUZ = {
    parabol: { ad: 'y = x² (Ek 9)', r: (t) => [t, t * t], u: (t) => [1, 2 * t], w: () => [0, 2], a: -2, b: 2, N: 40, i0: 30, x: [-5.6, 4.4], y: [-0.9, 5.3], ek: 'x', oz: [['Tepe (0, 0)', 20], ['(1, 1)', 30]], f: 1 },
    elips: { ad: 'x²/9 + y²/4 = 1 (Ek 8)', r: (t) => [3 * cos(t), 2 * sin(t)], u: (t) => [-3 * sin(t), 2 * cos(t)], w: (t) => [-3 * cos(t), -2 * sin(t)], a: 0, b: 2 * PI, N: 48, i0: 0, x: [-5, 5], y: [-3.1, 3.1], ek: 't', oz: [['(3, 0)', 0], ['(0, 2)', 12]] },
    sinus: { ad: 'y = sin x', r: (t) => [t, sin(t)], u: (t) => [1, cos(t)], w: (t) => [0, -sin(t)], a: 0, b: 2 * PI, N: 48, i0: 12, x: [-0.6, 6.9], y: [-2.3, 2.35], ek: 'x', oz: [['Tepe', 12], ['Büküm x = π', 24]], f: 1 },
    ln: { ad: 'y = ln x (Ek 10)', r: (t) => [t, Math.log(t)], u: (t) => [1, 1 / t], w: (t) => [0, -1 / (t * t)], a: 0.2, b: 4.2, N: 80, i0: 10, x: [-1.2, 5.6], y: [-2.7, 1.5], ek: 'x', oz: [['En keskin yer', 10], ['(1, 0)', 16]], f: 1 },
  };
  const egr2 = (q, t) => {
    const u = q.u(t);
    const w = q.w(t);
    const c = u[0] * w[1] - u[1] * w[0];
    const v = boy(u);
    const T = kat(1 / v, u);
    return { u, w, c, v, kap: abs(c) / v ** 3, T, N: kat(c < 0 ? -1 : 1, [-T[1], T[0]]) };
  };
  V.reg.egrilikCemberi = function (host) {
    const c = A.kart(host, 'Eğrilik çemberi');
    let k = 'parabol';
    let i = DUZ.parabol.i0;
    let onc = null;
    const ust = satir(c, 'k5-ust');
    acilir(ust, 'Eğri:', Object.entries(DUZ).map(([a, q]) => [a, q.ad]), k, (v) => {
      k = v;
      i = DUZ[k].i0;
      onc = null;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: DUZ.parabol.x, y: DUZ.parabol.y, oran: 0.62 });
    const g = satir(sol, 'k5-graf');
    const kay = satir(c, 'ak-kaylar k5-tek');
    const r = satir(c);
    let K;
    const deg = (q, n) => q.a + ((q.b - q.a) * n) / q.N;
    function git(v) {
      onc = i === v ? onc : i;
      i = v;
      ciz();
    }
    function kur() {
      const q = DUZ[k];
      kay.innerHTML = '';
      r.innerHTML = '';
      const yaz = (n) => (k === 'elips' || k === 'sinus' ? piYaz(+n, 24) : say(deg(q, +n)));
      K = A.kaydir(kay, q.ek, { min: 0, max: q.N, val: i, yaz }, git);
      q.oz.forEach(([t, n]) => A.dugme(r, t, () => (K.set(n), git(n))));
    }
    function ciz() {
      const q = DUZ[k];
      const t = deg(q, i);
      const P = temiz(q.r(t));
      const e = egr2(q, t);
      const duz = e.kap < 1e-6;
      const rho = 1 / e.kap;
      const M = duz ? null : top(P, kat(rho, e.N));
      const ac = min(PI, 14 / rho);
      Object.assign(D, { x: q.x, y: q.y });
      const icte = M && M[0] > q.x[0] && M[0] < q.x[1] && M[1] > q.y[0] && M[1] < q.y[1];
      D.ciz([
        { t: 'egri', f: q.r, s: [q.a, q.b], renk: 'mavi', n: 160 },
        duz ? { t: 'dogru', a: P, v: e.T, s: [-2.5, 2.5], renk: 'mor', kesik: true } : { t: 'egri', f: (x) => top(M, top(kat(-rho * cos(x), e.N), kat(rho * sin(x), e.T))), s: [-ac, ac], renk: 'mor', n: 100 },
        icte ? { t: 'cizgi', p: [P, M], renk: 'mor', kesik: true, ince: true } : null,
        icte ? { t: 'nokta', p: M, r: 3.5, renk: 'mor', ad: 'M' } : null,
        { t: 'vektor', a: P, u: e.T, renk: 'kirmizi', ad: '~T' },
        duz ? null : { t: 'vektor', a: P, u: e.N, renk: 'yesil', ad: '~N' },
        { t: 'nokta', p: P, renk: 'mavi' },
      ]);
      const ks = [];
      for (let n = 0; n <= 120; n++) ks.push(egr2(q, q.a + ((q.b - q.a) * n) / 120).kap);
      const mx = max(...ks);
      const X = (n) => 4 + 292 * n;
      const Y = (v) => 74 - (66 * v) / mx;
      g.innerHTML = `<p>κ grafiği (yatayda ${q.ek}). En büyük değer: ${say(mx, 2)}</p><svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path class="uz-iz" d="M4,74H296"/><path class="k5-eg" d="M${ks.map((v, n) => X(n / 120).toFixed(1) + ',' + Y(v).toFixed(1)).join('L')}"/><path class="k5-tc" d="M${X(i / q.N).toFixed(1)},4V76"/></svg>`;
      D.aciklama(`${q.ad}, nokta ${vek(P)}, eğrilik ${say(e.kap, 3)}`);
      const f1 = say(e.u[1], 3);
      const f2 = say(e.w[1], 3);
      const hesap = q.f
        ? `y′ = ${f1}, y″ = ${f2}<br>κ = |${f2}| / (1 + (${f1})²)<sup>3/2</sup> = <b>${say(e.kap, 3)}</b>`
        : `x′ = ${say(e.u[0])}, y′ = ${say(e.u[1])}, x″ = ${say(e.w[0])}, y″ = ${say(e.w[1])}<br>κ = |x′y″ − y′x″| / (x′² + y′²)<sup>3/2</sup> = ${say(abs(e.c))} / ${say(e.v ** 3)} = <b>${say(e.kap, 3)}</b>`;
      let ne;
      if (duz) ne = `Burada κ = 0. Eğri bir yana bükülmeyi bırakıp öbür yana geçiyor (büküm noktası). Çember yok, yerine mor teğet doğru çizildi. ${m('~N')} de tanımsız.`;
      else if (onc != null && onc !== i) {
        const ko = egr2(q, deg(q, onc)).kap;
        const d = e.kap - ko;
        ne = abs(d) < 1e-6 ? 'Eğrilik önceki noktadakiyle aynı. Eğrinin simetrisinden.' : `Önceki noktada κ = ${say(ko, 3)} idi, ${d > 0 ? 'büyüdü. Yol burada daha sert dönüyor, ona oturan çember <b>küçüldü</b>.' : 'küçüldü. Yol burada daha yayvan, ona oturan çember <b>büyüdü</b>.'}`;
      } else ne = 'Mor çember, eğriye bu noktada en iyi oturan çember. Kaydırıcıyı oynat: eğri düzleştikçe çember büyür.';
      if (!duz && q.f && abs(e.u[1]) > 1.5) ne += ` Eğimin büyük olması paydayı büyütüyor, bu yüzden κ, |y″| = ${say(abs(e.w[1]), 3)} değerinden epey küçük.`;
      if (!duz && q.f && abs(e.u[1]) < 1e-9) ne += ' Burada eğim 0, payda 1. Yalnız böyle bir noktada κ = |y″| olur.';
      sag.innerHTML = `<p class="ak-h">nokta ${vek(P)}<br>${hesap}${duz ? '' : `<br>ρ = 1/κ = <b>${say(rho, 3)}</b><br>merkez M = ${vek(M)}`}</p><p>${ne}</p>`;
    }
    kur();
    ciz();
  };

  // ================================================================ 6) ivmeyi bileşenlerine ayırma: virajda araba
  const ivme = (v, d, ro) => ({ aT: d, aN: ro ? (v * v) / ro : 0, a: Math.hypot(d, ro ? (v * v) / ro : 0) });
  V.reg.ivmeAyir = function (host) {
    const c = A.kart(host, 'Virajdaki arabanın ivmesi');
    const q = { v: 15, d: 3, ro: 50 };
    let duzYol = false;
    let ned = '';
    const [sol, sag] = iki(c);
    const kut = el('div');
    sol.append(kut);
    const kay = satir(c, 'ak-kaylar uc');
    const br = { v: ' m/s', d: ' m/s²', ro: ' m' };
    const ad = { v: 'sürat v', d: 'dv/dt', ro: 'yarıçap ρ' };
    const deg = (k) => (yeni) => {
      const e = Object.assign({}, q);
      q[k] = yeni;
      anlat(k, e);
      ciz();
    };
    const K = {
      v: A.kaydir(kay, 'Sürat v', { min: 5, max: 20, val: q.v, yaz: (x) => x + br.v }, deg('v')),
      d: A.kaydir(kay, 'Süratin değişimi dv/dt', { min: -6, max: 6, val: q.d, yaz: (x) => say(x) + br.d }, deg('d')),
      ro: A.kaydir(kay, 'Viraj yarıçapı ρ', { min: 20, max: 100, step: 5, val: q.ro, yaz: (x) => x + br.ro }, deg('ro')),
    };
    const r = satir(c);
    const koy = (o, t) => {
      Object.assign(q, o);
      Object.keys(K).forEach((k) => K[k].set(q[k]));
      ned = t || '';
      ciz();
    };
    A.dugme(r, 'Ek 14: virajda fren', () => (yol(false), koy({ v: 15, d: -3, ro: 50 }, 'Ek 14’ün sayıları.')));
    A.dugme(r, 'Test 14: v = 10', () => (yol(false), koy({ v: 10, d: 0, ro: 50 }, 'Test 14’ün ilk durumu. Şimdi sürati 20 yap.')));
    const sd = A.dugme(r, 'Sürati 2 katına çıkar', () => {
      if (q.v > 10) return koy({ v: 10 }, 'Önce sürat 10’a indi (kaydırıcı en çok 20). Düğmeye bir kez daha bas.');
      const e = Object.assign({}, q);
      q.v *= 2;
      anlat('v', e);
      const n = ned;
      koy({}, n);
    }, 'primary-soft');
    sd.title = 'Normal ivmeye ne olduğuna bak';
    const db = A.dugme(r, 'Düz yol', () => (yol(!duzYol), (ned = duzYol ? 'Yol düz: ρ sonsuz, v²/ρ = 0. Direksiyon çevrilmeyince yana savrulma da yok.' : 'Yol yeniden viraj, normal bileşen geri geldi.'), ciz()));
    function yol(x) {
      duzYol = x;
      db.classList.toggle('on', x);
      db.setAttribute('aria-pressed', x);
    }
    yol(false);
    function anlat(k, e) {
      const o = ivme(e.v, e.d, duzYol ? 0 : e.ro);
      const y = ivme(q.v, q.d, duzYol ? 0 : q.ro);
      if (e[k] === q[k]) return;
      const cek = (x) => say(x) + br[k];
      const bas = `<b>${ad[k]}: ${cek(e[k])} → ${cek(q[k])}.</b> `;
      if (k === 'd') ned = bas + `Yalnız a<sub>T</sub> değişti. a<sub>N</sub> süratin <b>kendisine</b> bağlı, değişme hızına değil.`;
      else if (duzYol) ned = bas + 'Yol düz olduğu için a<sub>N</sub> yine 0.';
      else if (k === 'v') ned = bas + `Sürat ${say(q.v / e.v)} katı oldu, a<sub>N</sub> bunun karesi kadar, ${say((q.v / e.v) ** 2)} katı oldu: ${say(o.aN)} → ${say(y.aN)}. a<sub>T</sub> aynı kaldı.`;
      else ned = bas + `Yarıçap ${say(q.ro / e.ro)} katı oldu, a<sub>N</sub> = v²/ρ ters orantılı: ${say(o.aN)} → ${say(y.aN)}. ${q.ro < e.ro ? 'Keskin viraj daha çok savurur.' : 'Yayvan viraj daha az savurur.'}`;
    }
    function ciz() {
      const z = ivme(q.v, q.d, duzYol ? 0 : q.ro);
      const B = 11.5; // m/s² başına piksel
      const x0 = 210;
      const y0 = 286;
      const R = 70 + q.ro * 3.2;
      const ok = (x, y, renk, w) => {
        const L = Math.hypot(x, y);
        if (L < 2) return '';
        const h = min(13, L * 0.6);
        const ux = x / L;
        const uy = y / L;
        const X = x0 + x;
        const Y = y0 + y;
        return `<g class="r-${renk}"><path class="uz-c" style="stroke-width:${w || 3}" d="M${x0},${y0}L${(X - ux * h * 0.8).toFixed(1)},${(Y - uy * h * 0.8).toFixed(1)}"/><path class="uz-ok" d="M${X.toFixed(1)},${Y.toFixed(1)}L${(X - ux * h - uy * h * 0.45).toFixed(1)},${(Y - uy * h + ux * h * 0.45).toFixed(1)}L${(X - ux * h + uy * h * 0.45).toFixed(1)},${(Y - uy * h - ux * h * 0.45).toFixed(1)}Z"/></g>`;
      };
      const yaz = (x, y, t, renk, an) => `<text class="k5-et r-${renk}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${an}">${t}</text>`;
      const alt = (s) => `a<tspan class="alt" dy="4">${s}</tspan>`;
      const tx = q.d * B;
      const ny = -z.aN * B;
      const yold = duzYol ? `M-20,${y0}H440` : `M${x0 - R},-30V${y0 - R}A${R},${R} 0 0 0 ${x0 + R},${y0 - R}V-30`;
      const s = q.d < 0 ? -1 : 1;
      let e = '';
      if (z.aT && z.aN > 0.2) e += `<path class="k5-tc" d="M${x0 + tx},${y0}V${y0 + ny}H${x0}"/>`;
      e += ok(tx, 0, 'kirmizi') + ok(0, ny, 'yesil') + (z.aT && z.aN ? ok(tx, ny, 'turuncu', 3.4) : '');
      if (z.aT) e += yaz(x0 + tx + s * 8, y0 + 24, `${alt('T')}<tspan dy="-4"> = ${say(z.aT)}</tspan>`, 'kirmizi', s > 0 ? 'start' : 'end');
      if (z.aN) e += yaz(x0 - s * 10, y0 + ny - 2, `${alt('N')}<tspan dy="-4"> = ${say(z.aN)}</tspan>`, 'yesil', s > 0 ? 'end' : 'start');
      if (z.aT && z.aN) e += yaz(x0 + tx + s * 9, y0 + ny - 8, `‖a‖ = ${say(z.a)}`, 'turuncu', s > 0 ? 'start' : 'end');
      kut.innerHTML = `<svg class="k5-yol" viewBox="0 0 420 340" role="img" aria-label="Virajdaki araba: teğet ivme ${say(z.aT)}, normal ivme ${say(z.aN)}, toplam ${say(z.a)} metre bölü saniye kare"><path class="k5-asf" d="${yold}"/><path class="k5-sr" d="${yold}"/><rect class="k5-ar" x="${x0 - 21}" y="${y0 - 10}" width="42" height="20" rx="6"/><rect class="k5-cam" x="${x0 + 5}" y="${y0 - 7}" width="8" height="14" rx="2"/>${e}</svg>`;
      const hk = z.aT > 0 ? ['iyi', 'Hızlanıyor'] : z.aT < 0 ? ['ko', 'Yavaşlıyor'] : ['orta', 'Sürati sabit'];
      sag.innerHTML =
        `<p class="ak-hukum ${hk[0]}">${hk[1]}${duzYol ? ', düz gidiyor' : ', dönüyor'}</p>` +
        `<table class="k5-tb"><tbody><tr class="r-kirmizi"><td><b>a<sub>T</sub></b> = dv/dt</td><td>${say(z.aT)}</td></tr><tr class="r-yesil"><td><b>a<sub>N</sub></b> = v²/ρ = ${duzYol ? 'v²/∞' : `${q.v}²/${q.ro}`}</td><td>${say(z.aN)}</td></tr><tr class="r-turuncu"><td><b>‖${m('~a')}‖</b> = √(${say(z.aT * z.aT)} + ${say(z.aN * z.aN)})</td><td>${say(z.a)}</td></tr></tbody></table>` +
        (ned ? `<p class="ak-not">${ned}</p>` : `<p>Araba sağa doğru gidiyor. Kırmızı ok <b>gaz ve fren</b>, yeşil ok <b>direksiyon</b>. Bir kaydırıcıyı oynat, hangi okun neden değiştiği burada yazacak.</p>`) +
        `<p>${!z.aT && !z.aN ? `İki bileşen de 0: sabit süratle dümdüz gidiyor. ${m('~a = ~0')} yalnız bu durumda olur.` : !z.aT ? 'Sürat sabit ama ivme sıfır değil: yön değişiyor.' : z.aN > abs(z.aT) * 3 ? 'İvmenin büyük kısmı dönmeye gidiyor.' : ''}</p>` +
        '<p class="k5-kucuk">Bütün ivmeler m/s² cinsindendir.</p>';
    }
    ciz();
  };

  V.k5 = { KIR, kirisler, acNokta, YAY, EGRI, tDeger, frenet, DUZ, egr2, ivme };
})();

/* Konu 6 arayüzleri: tanimTara, seviye, epsDelta, yolTesti, yontemSec */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, par } = A;
  const kart = (h, ad) => {
    const c = A.kart(h, ad);
    c.classList.add('k6');
    return c;
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const iki = (c, sagSahne) => {
    const g = el('div', 'ak-iki' + (sagSahne ? ' k6-esit' : ''));
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = sagSahne ? el('div', 'viz-stage ak-sahne') : A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const kes = (a, b) => `<span class="k6-kes"><span>${a}</span><span class="k6-sl">/</span><span>${b}</span></span>`;
  const kare = (x) => par(x) + '²';
  const yay = (R, a, b, n) => Array.from({ length: (n || 48) + 1 }, (_, i) => {
    const t = ((a + ((b - a) * i) / (n || 48)) * Math.PI) / 180;
    return [R * Math.cos(t), R * Math.sin(t)];
  });
  const cizgiPt = (f, a, b, n) => Array.from({ length: (n || 40) + 1 }, (_, i) => {
    const x = a + ((b - a) * i) / (n || 40);
    return [x, f(x)];
  });
  const K3 = Math.cbrt(3);

  // ================================================================ 1) tanım kümesi taraması
  // kos: t '>=' ya da '>' ; u: koşulun sol tarafı
  const TK = {
    s1: {
      ad: 'Soru 6.1', f: '√(4 − x² − y²)', x: [-3, 3], adim: 0.5, p: [1, 1],
      kos: [{ ad: '4 − x² − y² ≥ 0', t: '>=', u: (x, y) => 4 - x * x - y * y, yaz: (x, y) => `4 − ${kare(x)} − ${kare(y)}`, ne: 'kök içi eksi olamaz' }],
      deger: (x, y) => Math.sqrt(4 - x * x - y * y),
      bolge: [yay(2, 0, 360)],
      sinir: [{ p: yay(2, 0, 360) }],
      son: 'Bölge: yarıçapı 2 olan kapalı disk.',
    },
    s2: {
      ad: 'Soru 6.2', f: 'arccos(x − y)', x: [-3, 3], adim: 0.5, p: [0.5, 1],
      kos: [
        { ad: 'x − y ≥ −1', t: '>=', u: (x, y) => x - y + 1, sol: (x, y) => x - y, s: -1, yaz: (x, y) => `${say(x)} − ${par(y)}`, ne: 'arccos içi en az −1' },
        { ad: 'x − y ≤ 1', t: '>=', u: (x, y) => 1 - x + y, sol: (x, y) => x - y, s: 1, yaz: (x, y) => `${say(x)} − ${par(y)}`, ne: 'arccos içi en çok 1' },
      ],
      deger: (x, y) => Math.acos(x - y),
      bolge: [[[-3, -3], [-3, -2], [2, 3], [3, 3], [3, 2], [-2, -3]]],
      sinir: [{ p: [[-3, -2], [2, 3]] }, { p: [[-2, -3], [3, 2]] }],
      son: 'Bölge: iki paralel doğru arasındaki şerit.',
    },
    s3: {
      ad: 'Soru 6.3', f: '√(xy) + log(1 − x² − y²)', x: [-1.5, 1.5], adim: 0.25, p: [0.5, 0.5],
      kos: [
        { ad: 'xy ≥ 0', t: '>=', u: (x, y) => x * y, yaz: (x, y) => `${par(x)} · ${par(y)}`, ne: 'kök içi eksi olamaz' },
        { ad: '1 − x² − y² > 0', t: '>', u: (x, y) => 1 - x * x - y * y, yaz: (x, y) => `1 − ${kare(x)} − ${kare(y)}`, ne: 'logaritmanın içi artı olmalı' },
      ],
      deger: (x, y) => Math.sqrt(x * y) + Math.log10(1 - x * x - y * y),
      bolge: [[[0, 0], ...yay(1, 0, 90, 20)], [[0, 0], ...yay(1, 180, 270, 20)]],
      sinir: [{ p: yay(1, 0, 360), kesik: true }, { p: [[-1, 0], [1, 0]] }, { p: [[0, -1], [0, 1]] }],
      son: 'Bölge: birim dairenin I. ve III. bölgedeki parçaları.',
      not: 'Değer 10 tabanıyla hesaplandı. Taban tanım kümesini değiştirmez.',
    },
    s4b: {
      ad: 'Soru 6.4 (b)', f: '√(xy − x⁴) + xy', x: [-3, 3], adim: 0.5, p: [1, 2],
      kos: [{ ad: 'xy − x⁴ ≥ 0', t: '>=', u: (x, y) => x * y - x ** 4, yaz: (x, y) => `${par(x)} · ${par(y)} − ${par(x)}⁴`, ne: 'kök içi eksi olamaz' }],
      deger: (x, y) => Math.sqrt(x * y - x ** 4) + x * y,
      bolge: [[...cizgiPt((x) => x ** 3, 0, K3), [0, 3]], [...cizgiPt((x) => x ** 3, 0, -K3), [0, -3]]],
      sinir: [{ p: cizgiPt((x) => x ** 3, -K3, K3, 60) }, { p: [[0, -3], [0, 3]] }],
      son: 'Bölge: sağda eğrinin üstü, solda eğrinin altı.',
    },
    s4c: {
      ad: 'Soru 6.4 (c)', f: '√(x² − y) + x² + y² + 1', x: [-3, 3], adim: 0.5, p: [1, -1],
      kos: [{ ad: 'x² − y ≥ 0', t: '>=', u: (x, y) => x * x - y, yaz: (x, y) => `${kare(x)} − ${par(y)}`, ne: 'kök içi eksi olamaz' }],
      deger: (x, y) => Math.sqrt(x * x - y) + x * x + y * y + 1,
      bolge: [[[-3, -3], [-3, 3], ...cizgiPt((x) => x * x, -Math.sqrt(3), Math.sqrt(3)), [3, 3], [3, -3]]],
      sinir: [{ p: cizgiPt((x) => x * x, -Math.sqrt(3), Math.sqrt(3), 60) }],
      son: 'Bölge: y = x² parabolünün altı ve kendisi.',
    },
    e1: {
      ad: 'Ek 1', f: 'ln(y − x) / √(9 − x² − y²)', x: [-3.5, 3.5], adim: 0.5, p: [-1, 1],
      kos: [
        { ad: 'y − x > 0', t: '>', u: (x, y) => y - x, yaz: (x, y) => `${say(y)} − ${par(x)}`, ne: 'logaritmanın içi artı olmalı' },
        { ad: '9 − x² − y² > 0', t: '>', u: (x, y) => 9 - x * x - y * y, yaz: (x, y) => `9 − ${kare(x)} − ${kare(y)}`, ne: 'paydadaki kökün içi artı olmalı' },
      ],
      deger: (x, y) => Math.log(y - x) / Math.sqrt(9 - x * x - y * y),
      bolge: [yay(3, 45, 225)],
      sinir: [{ p: yay(3, 0, 360), kesik: true }, { p: [[-3.4, -3.4], [3.4, 3.4]], kesik: true }],
      son: 'Bölge: doğrunun üstünde kalan yarım daire, sınırlar hariç.',
    },
  };
  const sagla = (k, x, y) => (k.t === '>' ? k.u(x, y) > 1e-9 : k.u(x, y) > -1e-9);
  const icerde = (q, x, y) => q.kos.every((k) => sagla(k, x, y));
  V.reg.tanimTara = function (host) {
    const c = kart(host, 'Tanım kümesini nokta nokta sınama');
    let k = 's1';
    let p = TK.s1.p.slice();
    let tara = false;
    let bolge = true;
    A.secim(c, 'Fonksiyon', Object.entries(TK).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      p = TK[n].p.slice();
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-3, 3], y: [-3, 3], oran: 0.95, enCok: 420 });
    const kay = satir(c, 'ak-kaylar');
    let K = [];
    const r = satir(c);
    const bt = A.dugme(r, 'Izgarayı tara', () => ((tara = !tara), ciz()), 'primary-soft');
    const bb = A.dugme(r, 'Bölgeyi gizle', () => ((bolge = !bolge), ciz()));
    A.dugme(r, 'Sınıra koy', () => {
      const s = { s1: [2, 0], s2: [0, 1], s3: [1, 0], s4b: [1, 1], s4c: [1, 1], e1: [1, 1] }[k];
      p = s.slice();
      K.forEach((a, i) => a.set(p[i]));
      ciz();
    });
    function kur() {
      const q = TK[k];
      D.x = q.x;
      D.y = q.x;
      kay.innerHTML = '';
      K = ['x', 'y'].map((ad, i) => A.kaydir(kay, ad, { min: q.x[0], max: q.x[1], step: q.adim, val: p[i] }, (v) => ((p[i] = v), ciz())));
    }
    const tut = (z) => {
      const q = TK[k];
      const y = z.map((v) => Math.max(q.x[0], Math.min(q.x[1], Math.round(v / q.adim) * q.adim)));
      if (y[0] === p[0] && y[1] === p[1]) return;
      p = y;
      K.forEach((a, i) => a.set(p[i]));
      ciz();
    };
    function ciz() {
      const q = TK[k];
      const [x, y] = p;
      const ic = icerde(q, x, y);
      const n = [];
      if (bolge) {
        q.bolge.forEach((b) => n.push({ t: 'cokgen', p: b, renk: 'mavi', donuk: 0.22 }));
        q.sinir.forEach((s) => n.push({ t: 'cizgi', p: s.p, renk: 'mavi', kesik: s.kesik }));
      }
      let say1 = 0;
      let top1 = 0;
      if (tara)
        for (let a = q.x[0] + q.adim; a < q.x[1] - 1e-9; a += q.adim)
          for (let b = q.x[0] + q.adim; b < q.x[1] - 1e-9; b += q.adim) {
            const i = icerde(q, a, b);
            top1++;
            if (i) say1++;
            n.push({ t: 'nokta', p: [a, b], r: i ? 4 : 2, renk: i ? 'yesil' : 'gri' });
          }
      n.push({ t: 'nokta', p, r: 7, renk: ic ? 'yesil' : 'kirmizi', ad: vek(p) });
      n.push({ t: 'vektor', a: p, u: [0, 0], renk: ic ? 'yesil' : 'kirmizi', tut });
      D.ciz(n);
      D.aciklama(`${q.f} fonksiyonu, sınanan nokta ${vek(p)}, ${ic ? 'tanım kümesinde' : 'tanım kümesinde değil'}`);
      bt.textContent = tara ? 'Taramayı kaldır' : 'Izgarayı tara';
      bb.textContent = bolge ? 'Bölgeyi gizle' : 'Bölgeyi göster';
      const sat = q.kos.map((z) => {
        const ok = sagla(z, x, y);
        const v = z.sol ? z.sol(x, y) : z.u(x, y);
        const sifir = Math.abs(z.u(x, y)) < 1e-9;
        return `<li class="${ok ? 'iyi' : 'ko'}"><b>${z.ad}</b><small>${z.ne}</small><span class="ak-h">${z.yaz(x, y)} = ${say(v, 4)} ${ok ? '✓ sağlıyor' : '✗ sağlamıyor'}</span>${sifir ? `<small>Tam sınırdasın. ${z.t === '>' ? 'Burada 0 yasak: sınır <b>hariç</b>, çizgi kesikli.' : 'Eşitliğe izin var: sınır <b>dahil</b>, çizgi düz.'}</small>` : ''}</li>`;
      });
      sag.innerHTML =
        `<p class="ak-h">f(x, y) = ${q.f}</p><p class="ak-hukum ${ic ? 'iyi' : 'ko'}">${ic ? 'Nokta tanım kümesinde' : 'Nokta tanım kümesinde değil'}</p><ul class="k6-kos">${sat.join('')}</ul>` +
        (ic ? `<p>f${vek(p)} ≈ <b>${say(q.deger(x, y), 3)}</b> hesaplanabiliyor.</p>` : `<p>${q.kos.length > 1 ? 'Koşulların <b>hepsi</b> birden sağlanmalı. Biri bozulunca' : 'Koşul bozulunca'} f${vek(p)} hesaplanamaz.</p>`) +
        (q.not && ic ? `<p class="k6-kucuk">${q.not}</p>` : '') +
        (tara ? `<p class="ak-not">${top1} ızgara noktasından ${say1} tanesi koşulları sağladı (büyük yeşil). ${q.son}</p>` : '');
    }
    kur();
    ciz();
    c.append(el('p', 'viz-hint', 'Noktayı sürükleyebilir ya da kaydırıcıları kullanabilirsin.'));
  };

  // ================================================================ 2) seviye eğrisi ve yüzey
  const TAU = 2 * Math.PI;
  const cember = (R, z) => ({ f: (s) => (z == null ? [R * Math.cos(s), R * Math.sin(s)] : [R * Math.cos(s), R * Math.sin(s), z]) });
  const SV = {
    par: {
      ad: 'x² + y²', min: -1, max: 6, step: 0.5, c: 4, ek: [1, 2.5, 5],
      sahne: { kapsam: 4.6, merkez: [0, 0, 2.6], eksen: [3, 3, 6] },
      yuzey: { s: [0, Math.sqrt(6)], q: [0, TAU], ns: 9, nq: 28, f: (a, b) => [a * Math.cos(b), a * Math.sin(b), a * a] },
      egri: (c) => (c > 0 ? [{ s: [0, TAU], p: (t) => [Math.sqrt(c) * Math.cos(t), Math.sqrt(c) * Math.sin(t)] }] : []),
      nokta: (c) => (c === 0 ? [0, 0] : null),
      anlat: (c) =>
        c > 0 ? `x² + y² = ${say(c)}: merkezi orijin, yarıçapı √${say(c)} ≈ <b>${say(Math.sqrt(c))}</b> olan çember. Yarıçap c değil, <b>c'nin karekökü</b>.`
          : c === 0 ? 'x² + y² = 0 yalnız x = y = 0 iken olur. Seviye eğrisi tek bir <b>nokta</b>: kâsenin dibi.'
            : `x² + y² = ${say(c)} olamaz, kareler toplamı eksi değildir. Kesen düzlem yüzeyin altında kaldı: <b>boş küme</b>.`,
      genel: 'c büyüdükçe çemberler büyür ama birbirine yaklaşır: yüzey yukarı doğru dikleşir.',
    },
    kub: {
      ad: '√(4 − x² − y²)', min: 0, max: 2.5, step: 0.25, c: 1, ek: [0.5, 1.5, 0],
      sahne: { kapsam: 3.2, merkez: [0, 0, 0.8], eksen: [3, 3, 3] },
      yuzey: { s: [0, Math.PI / 2], q: [0, TAU], ns: 9, nq: 28, f: (a, b) => [2 * Math.sin(a) * Math.cos(b), 2 * Math.sin(a) * Math.sin(b), 2 * Math.cos(a)] },
      egri: (c) => (c < 2 ? [{ s: [0, TAU], p: (t) => [Math.sqrt(4 - c * c) * Math.cos(t), Math.sqrt(4 - c * c) * Math.sin(t)] }] : []),
      nokta: (c) => (c === 2 ? [0, 0] : null),
      anlat: (c) =>
        c < 2 ? `√(4 − x² − y²) = ${say(c)}. Karesini al: x² + y² = 4 − ${say(c * c, 4)} = ${say(4 - c * c, 4)}. Yarıçap ≈ <b>${say(Math.sqrt(4 - c * c))}</b>.`
          : c === 2 ? 'x² + y² = 4 − 4 = 0: yalnız orijin. Kubbenin tepesi.' : `${say(c)} değeri hiç alınmaz, en büyük değer 2'dir. <b>Boş küme</b>.`,
      genel: 'c yalnız 0 ile 2 arasında iken eğri var. Bu aralık fonksiyonun <b>görüntü kümesidir</b>: [0, 2].',
    },
    duz: {
      ad: '6 − 3x − 2y', min: 0, max: 6, step: 1, c: 3, ek: [0, 1, 2, 4, 5],
      sahne: { kapsam: 4.6, merkez: [0.6, 1, 2.6], eksen: [3, 4, 6] },
      yuzey: { s: [0, 1], q: [0, 1], ns: 8, nq: 8, f: (a, b) => { const x = 2 * a; const y = (3 - 1.5 * x) * b; return [x, y, 6 - 3 * x - 2 * y]; } },
      egri: (c) => (c < 6 ? [{ s: [0, 1], p: (t) => [((6 - c) / 3) * t, ((6 - c) / 2) * (1 - t)] }] : []),
      nokta: (c) => (c === 6 ? [0, 0] : null),
      anlat: (c) => `6 − 3x − 2y = ${say(c)}, yani 3x + 2y = ${say(6 - c)}. ` + (c < 6 ? `Eğimi −3/2 olan <b>doğru</b>. Eksenleri x = ${say((6 - c) / 3)} ve y = ${say((6 - c) / 2)} noktalarında keser.` : 'Birinci bölgede yalnız orijin.'),
      genel: 'Grafiğin yalnız x ≥ 0, y ≥ 0, z ≥ 0 parçası çizildi. Doğrular paralel ve eşit aralıklı: yüzeyin eğimi her yerde aynı, yani bir düzlem.',
    },
    eyer: {
      ad: 'xy', min: -3, max: 3, step: 0.5, c: 1, ek: [-2, -1, 1, 2],
      sahne: { kapsam: 5.4, merkez: [0, 0, 0], eksen: [3, 3, 3] },
      yuzey: { s: [-2, 2], q: [-2, 2], ns: 14, nq: 14, f: (a, b) => [a, b, a * b] },
      egri: (c) => (c ? [1, -1].map((i) => ({ s: [Math.abs(c) / 2, 2], p: (t) => [i * t, (i * c) / t] })) : [{ s: [-2, 2], p: (t) => [t, 0] }, { s: [-2, 2], p: (t) => [0, t] }]),
      nokta: () => null,
      anlat: (c) => (c ? `xy = ${say(c)}, yani y = ${say(c)}/x: <b>hiperbol</b>. c ${c > 0 ? 'artı: x ile y aynı işaretli, kollar I. ve III. bölgede' : 'eksi: x ile y ters işaretli, kollar II. ve IV. bölgede'}.` : 'xy = 0 iken x = 0 ya da y = 0: iki <b>eksen</b>.'),
      genel: 'Yüzey iki bölgede yükselir, iki bölgede alçalır. Bu bir eyer yüzeyidir.',
    },
  };
  V.reg.seviye = function (host) {
    const c = kart(host, 'Yüzey ve seviye eğrileri');
    let k = 'par';
    let h = SV.par.c;
    A.secim(c, 'Fonksiyon', Object.entries(SV).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      h = SV[n].c;
      kur();
      ciz();
    });
    const [a, b] = iki(c, true);
    const S = V.Uzay(a, { kapsam: 4.6, merkez: [0, 0, 2.6], eksen: [3, 3, 6], bakis: [32, 26], enCok: 380 });
    const D = V.Duzlem(b, { x: [-3, 3], y: [-3, 3], oran: 0.95, enCok: 380 });
    b.append(el('p', 'k6-kucuk', 'Düzleme inmiş hâli. İnce çizgiler başka c değerleridir.'));
    const kay = satir(c, 'ak-kaylar k6-tek');
    const yazi = A.canli();
    yazi.classList.add('k6-yazi');
    c.append(yazi);
    function kur() {
      const q = SV[k];
      Object.assign(S, q.sahne);
      kay.innerHTML = '';
      A.kaydir(kay, 'c: kesme yüksekliği', { min: q.min, max: q.max, step: q.step, val: h }, (v) => ((h = v), ciz()));
    }
    function ciz() {
      const q = SV[k];
      const eg = q.egri(h);
      const nk = q.nokta(h);
      const B = k === 'duz' ? [[0, 0], [2.4, 0], [2.4, 3.4], [0, 3.4]] : [[-2.7, -2.7], [2.7, -2.7], [2.7, 2.7], [-2.7, 2.7]];
      S.ciz([
        Object.assign({ t: 'yuzey', renk: 'mavi', donuk: 0.12 }, q.yuzey),
        { t: 'cokgen', p: B.map((p) => [...p, h]), renk: 'gri', donuk: 0.13 },
        { t: 'cizgi', p: B.map((p) => [...p, h]), kapali: true, renk: 'gri', ince: true },
        ...eg.map((e) => ({ t: 'egri', s: e.s, n: 80, f: (t) => [...e.p(t), h], renk: 'kirmizi' })),
        ...(h ? eg.map((e) => ({ t: 'egri', s: e.s, n: 80, f: (t) => [...e.p(t), 0], renk: 'turuncu', kesik: true })) : []),
        nk ? { t: 'nokta', p: [...nk, h], renk: 'kirmizi' } : null,
      ]);
      S.aciklama(`z = ${q.ad} yüzeyi ve z = ${say(h)} düzlemi`);
      D.ciz([
        ...q.ek.filter((z) => z !== h).flatMap((z) => q.egri(z).map((e) => ({ t: 'egri', s: e.s, f: e.p, n: 80, renk: 'gri', ince: true }))),
        ...eg.map((e) => ({ t: 'egri', s: e.s, f: e.p, n: 80, renk: 'turuncu' })),
        nk ? { t: 'nokta', p: nk, renk: 'turuncu', ad: 'c = ' + say(h) } : null,
        eg.length ? { t: 'etiket', p: eg[0].p(eg[0].s[0] + (eg[0].s[1] - eg[0].s[0]) * (k === 'eyer' ? 0.6 : 0.13)), ad: 'c = ' + say(h), renk: 'turuncu' } : null,
      ]);
      D.aciklama(`c = ${say(h)} seviye eğrisi`);
      yazi.innerHTML = `<p class="ak-hukum ${eg.length || nk ? 'iyi' : 'ko'}">f(x, y) = ${say(h)}</p><p>${q.anlat(h)}</p><p>${q.genel}</p><p class="k6-kucuk">Kırmızı: yüzeyin z = ${say(h)} yüksekliğindeki kesiti. Turuncu: aynı eğrinin xy düzlemine inmiş hâli, yani seviye eğrisi.</p>`;
    }
    kur();
    ciz();
  };

  // ------------------------------------------------ sayı doğrusu şeridi
  // araliklar: [{a, b, renk, y}], isaret: [{x, ad, renk}]
  function serit(m, araliklar, isaret, ad) {
    const ust = araliklar.length ? 0 : 38; // aralık yoksa üstteki boşluğu kırp
    const W = 320;
    const X = (x) => 14 + ((W - 28) * (Math.max(-m, Math.min(m, x)) + m)) / (2 * m);
    let o = `<path class="k6-eks" d="M8,52H${W - 8}"/>`;
    const bol = m > 4 ? 2 : m > 1.5 ? 1 : 0.5;
    for (let t = -Math.floor(m / bol) * bol; t <= m + 1e-9; t += bol) o += `<path class="k6-eks" d="M${X(t).toFixed(1)},48v8"/><text class="k6-s" x="${X(t).toFixed(1)}" y="68">${say(t, 1)}</text>`;
    araliklar.forEach((z) => (o += `<rect class="r-${z.renk}" x="${X(z.a).toFixed(1)}" y="${z.y}" width="${Math.max(2, X(z.b) - X(z.a)).toFixed(1)}" height="${z.h || 10}" rx="3"/>`));
    isaret.forEach((z) => (o += `<g class="r-${z.renk}"><circle cx="${X(z.x).toFixed(1)}" cy="52" r="${z.r || 6}"/>${z.ad ? `<text class="k6-et" x="${Math.max(26, Math.min(W - 26, X(z.x))).toFixed(1)}" y="${z.y || 34}">${z.ad}</text>` : ''}</g>`));
    return `<svg class="k6-serit" viewBox="0 ${ust} ${W} ${76 - ust}" role="img" aria-label="${ad}">${o}</svg>`;
  }

  // ================================================================ 3) epsilon-delta oyunu
  const ED = {
    var1: { ad: 'Ek 5: limiti var', f: kes('3x²y', 'x² + y²'), alt: (d) => (-2 * d) / Math.sqrt(3), ust: (d) => (2 * d) / Math.sqrt(3), oner: (e) => e / 3, onerAd: 'δ = ε/3 seç' },
    kare: { ad: 'x² + y²', f: 'x² + y²', alt: () => 0, ust: (d) => d * d, oner: (e) => Math.sqrt(e), onerAd: 'δ = √ε seç' },
    yok: { ad: 'Soru 6.13: limiti yok', f: kes('2xy', 'x² + y²'), alt: () => -1, ust: () => 1, oner: null, onerAd: 'En küçük δ\'yı dene' },
  };
  const uyar = (q, e, d) => Math.max(-q.alt(d), q.ust(d)) <= e * (1 + 1e-9);
  V.reg.epsDelta = function (host) {
    const c = kart(host, 'Epsilon ve delta oyunu');
    let k = 'var1';
    let e = 0.9;
    let d = 1.2;
    A.secim(c, 'Fonksiyon', Object.entries(ED).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      b.textContent = ED[n].onerAd;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-1.7, 1.7], y: [-1.7, 1.7], oran: 0.9, enCok: 360 });
    const kay = satir(c, 'ak-kaylar');
    A.kaydir(kay, 'ε: hata payı (karşı taraf söyler)', { min: 0.1, max: 1.5, step: 0.1, val: e }, (v) => ((e = v), ciz()));
    const kd = A.kaydir(kay, 'δ: yakınlık (sen seçersin)', { min: 0.03, max: 1.5, step: 0.01, val: d }, (v) => ((d = v), ciz()));
    const r = satir(c);
    const b = A.dugme(r, ED[k].onerAd, () => {
      const q = ED[k];
      d = q.oner ? Math.max(0.03, Math.floor(q.oner(e) * 100 + 1e-9) / 100) : 0.03;
      kd.set(d);
      ciz();
    }, 'primary-soft');
    function ciz() {
      const q = ED[k];
      const ok = uyar(q, e, d);
      D.ciz([
        { t: 'cokgen', p: yay(d, 0, 360), renk: ok ? 'yesil' : 'turuncu', donuk: 0.2 },
        { t: 'cizgi', p: yay(d, 0, 360), renk: ok ? 'yesil' : 'turuncu', kesik: true },
        { t: 'vektor', u: [d * Math.cos(2.4), d * Math.sin(2.4)], renk: ok ? 'yesil' : 'turuncu', ad: 'δ', orta: true },
        { t: 'nokta', p: [0, 0], r: 4, renk: 'gri' },
      ]);
      D.aciklama(`Orijinin δ = ${say(d)} komşuluğu`);
      const [a, u] = [q.alt(d), q.ust(d)];
      let y = `<p class="ak-h">f(x, y) = ${q.f}, &nbsp;aday L = 0</p>` +
        serit(2, [{ a: -e, b: e, renk: 'mavi', y: 14 }, { a, b: u, renk: ok ? 'yesil' : 'turuncu', y: 30 }], [{ x: 0, renk: 'gri', r: 3.5 }], 'İzin verilen aralık ve diskteki değerler') +
        `<p class="k6-kucuk"><span class="k6-ren r-mavi"></span>izin verilen aralık: −${say(e)} ile ${say(e)} arası<br><span class="k6-ren r-${ok ? 'yesil' : 'turuncu'}"></span>diskteki değerler: ${say(a)} ile ${say(u)} arası</p>` +
        `<p class="ak-hukum ${ok ? 'iyi' : 'ko'}">${ok ? 'Bu δ işe yarıyor' : 'Bu δ yetmiyor'}</p>`;
      if (k === 'yok')
        y += ok
          ? `<p>ε = ${say(e)} için tutuyor, çünkü bu fonksiyonun bütün değerleri −1 ile 1 arasında. Ama tanım <b>her</b> ε için ister. ε'u 1'in altına indir.</p>`
          : `<p>δ'yı istediğin kadar küçült: disk küçülür, ama değerler yine −1 ile 1 arasını doldurur. y = x doğrusu merkeze kadar 1 değerini taşır. Bu ε için <b>hiçbir δ yok</b>, o hâlde limit 0 değildir.</p>`;
      else if (ok) y += `<p>Diskteki bütün değerler izin verilen aralığın içinde. Şimdi ε'u küçült: δ'yı da küçültmen gerekecek, ama her seferinde bir tane <b>bulunur</b>. Limitin var olması budur.</p>`;
      else y += `<p>Diskte izin verilen aralığın dışına çıkan değerler var. δ'yı küçült: noktalar orijine yaklaşınca değerler de 0'a yaklaşır.</p>`;
      if (k === 'var1' && ok && d > e / 3 + 0.011) y += `<p class="ak-not">Ek 5'te δ = ε/3 seçildi. Daha büyük δ'lar da işe yarayabilir. Tanım en büyüğünü değil, <b>bir tanesini</b> ister.</p>`;
      sag.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 4) yol testi
  const sn = (t) => { const s = Math.sin((t * Math.PI) / 180); return Math.abs(s) < 1e-12 ? 0 : s; };
  const cs = (t) => sn(t + 90);
  const YT = {
    s13: {
      ad: 'Soru 6.13', html: kes('2xy', 'x² + y²'), f: (x, y) => (2 * x * y) / (x * x + y * y), m: 1.2,
      dogru: ['2m / (1 + m²)', (m) => (2 * m) / (1 + m * m)], parabol: ['2ax / (1 + a²x²)', () => 0], kutup: ['2 cos θ sin θ', (t) => 2 * cs(t) * sn(t)],
      ip: 'Doğrunun eğimini değiştir.',
    },
    s14: {
      ad: 'Soru 6.14', html: kes('x⁴ − y²', 'x⁴ + y²'), f: (x, y) => (x ** 4 - y * y) / (x ** 4 + y * y), m: 1.2,
      dogru: ['(x² − m²) / (x² + m²)', (m) => (m ? -1 : 1)], parabol: ['(1 − a²) / (1 + a²)', (a) => (1 - a * a) / (1 + a * a)], kutup: ['(r² cos⁴θ − sin²θ) / (r² cos⁴θ + sin²θ)', (t) => (sn(t) ? -1 : 1)],
      ip: 'Paydada x⁴ ile y² var. Parabol yolunu dene.',
    },
    s15: {
      ad: 'Soru 6.15', html: kes('x − y', 'x + y'), f: (x, y) => (x - y) / (x + y), m: 6,
      dogru: ['(1 − m) / (1 + m)', (m) => (m === -1 ? null : (1 - m) / (1 + m))], parabol: ['(1 − ax) / (1 + ax)', () => 1], kutup: ['(cos θ − sin θ) / (cos θ + sin θ)', (t) => (Math.abs(cs(t) + sn(t)) < 1e-9 ? null : (cs(t) - sn(t)) / (cs(t) + sn(t)))],
      ip: 'Doğrunun eğimini değiştir.',
    },
    s16: {
      ad: 'Soru 6.16', html: kes('x', '√(x² + y²)'), f: (x, y) => x / Math.hypot(x, y), m: 1.2,
      dogru: ['1 / √(1 + m²), x > 0 tarafından', (m) => 1 / Math.sqrt(1 + m * m)], parabol: ['1 / √(1 + a²x²), x > 0 tarafından', () => 1], kutup: ['cos θ', (t) => cs(t)],
      ip: 'Kutupsal yolda açıyı değiştir.',
    },
    e7: {
      ad: 'Ek 7', html: kes('x²y', 'x⁴ + y²'), f: (x, y) => (x * x * y) / (x ** 4 + y * y), m: 1.2,
      dogru: ['mx / (x² + m²)', () => 0], parabol: ['a / (1 + a²)', (a) => a / (1 + a * a)], kutup: ['r cos²θ sin θ / (r² cos⁴θ + sin²θ)', () => 0],
      ip: 'Bütün doğrular 0 verir. Şimdi parabol yolunu dene.',
    },
    s18: {
      ad: 'Soru 6.18', html: kes('xy²', 'x² + y²'), f: (x, y) => (x * y * y) / (x * x + y * y), m: 1.2,
      dogru: ['m²x / (1 + m²)', () => 0], parabol: ['a²x³ / (1 + a²x²)', () => 0], kutup: ['r cos θ sin²θ', () => 0],
      ip: 'Burada hangi yolu denersen dene 0 çıkar. Kanıt yollardan değil sınırdan gelir: |f| = |r cos θ sin²θ| ≤ r → 0. Bu yüzden limit <b>gerçekten</b> 0\'dır.', var: true,
    },
  };
  const YOL = {
    dogru: { ad: 'y = mx', kay: ['m (eğim)', -3, 3, 0.5, 1], p: (m, x) => [x, m * x], bas: (m) => Math.min(1.8, 1.55 / Math.max(Math.abs(m), 0.01)), et: (m) => (m === 0 ? 'y = 0' : `y = ${m === 1 ? '' : m === -1 ? '−' : say(m)}x`) },
    parabol: { ad: 'y = ax²', kay: ['a', -3, 3, 0.5, 1], p: (a, x) => [x, a * x * x], bas: (a) => Math.min(1.8, Math.sqrt(1.55 / Math.max(Math.abs(a), 0.01))), et: (a) => (a === 0 ? 'y = 0' : `y = ${a === 1 ? '' : a === -1 ? '−' : say(a)}x²`) },
    kutup: { ad: 'Kutupsal', kay: ['θ (açı)', 0, 345, 15, 45], p: (t, r) => [r * cs(t), r * sn(t)], bas: () => 1.5, et: (t) => `θ = ${say(t)}°` },
  };
  const ORAN = [1, 0.6, 0.3, 0.1, 0.03, 0.01];
  const zemin = {};
  function zeminKur(k) {
    if (zemin[k]) return zemin[k];
    const o = [];
    const h = 0.2;
    for (let i = -10; i < 10; i++)
      for (let j = -8; j < 8; j++) {
        const [x, y] = [(i + 0.5) * h, (j + 0.53) * h];
        const v = Math.max(-1, Math.min(1, YT[k].f(x, y)));
        const [a, b] = [i * h, j * h];
        if (Math.abs(v) > 0.04) o.push({ t: 'cokgen', p: [[a, b], [a + h, b], [a + h, b + h], [a, b + h]], renk: v > 0 ? 'turuncu' : 'mavi', donuk: 0.04 + 0.34 * Math.abs(v) });
      }
    return (zemin[k] = o);
  }
  V.reg.yolTesti = function (host) {
    const c = kart(host, 'Orijine farklı yollardan yaklaşma');
    let k = 's13';
    let yol = 'dogru';
    const par1 = { dogru: 1, parabol: 1, kutup: 45 };
    let adim = 0;
    let bul = [];
    A.secim(c, 'Fonksiyon', Object.entries(YT).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      bul = [];
      adim = 0;
      ciz();
    });
    const ust = satir(c);
    A.secim(ust, 'Yol', Object.entries(YOL).map(([n, q]) => [n, q.ad]), yol, (n) => {
      yol = n;
      adim = 0;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-2, 2], y: [-1.6, 1.6], enCok: 400 });
    sol.append(el('p', 'k6-kucuk', 'Zemin rengi fonksiyonun değeri: turuncu artı, mavi eksi, koyu olan 0\'dan uzak.'));
    const kay = satir(c, 'ak-kaylar k6-tek');
    const r = satir(c);
    const ileri = A.dugme(r, 'Bir adım yaklaş', () => ((adim = adim < ORAN.length - 1 ? adim + 1 : 0), ciz()), 'primary-soft');
    A.dugme(r, 'Sonuna kadar yaklaş', () => ((adim = ORAN.length - 1), ciz()));
    A.dugme(r, 'Denediklerimi sil', () => ((bul = []), (adim = 0), ciz()));
    const alt = A.canli();
    alt.classList.add('k6-yazi');
    c.append(alt);
    function kur() {
      const [ad, min, max, step] = YOL[yol].kay;
      kay.innerHTML = '';
      A.kaydir(kay, ad, { min, max, step, val: par1[yol], yaz: yol === 'kutup' ? (v) => say(v) + '°' : undefined }, (v) => ((par1[yol] = v), ciz()));
    }
    function ciz() {
      const q = YT[k];
      const Y = YOL[yol];
      const v = par1[yol];
      const [formul, lim] = q[yol];
      const L = lim(v);
      const x0 = Y.bas(v);
      const son = adim === ORAN.length - 1;
      const et = Y.et(v);
      if (son && L != null && !bul.some((z) => z.et === et)) bul = [...bul, { et, L }].slice(-6);
      const s = x0 * ORAN[adim];
      const p = Y.p(v, s);
      const eg = [];
      for (let i = 0; i <= 40; i++) eg.push(Y.p(v, (yol === 'kutup' ? 0 : -x0) + ((yol === 'kutup' ? x0 : 2 * x0) * i) / 40));
      D.ciz([
        ...zeminKur(k),
        { t: 'cizgi', p: eg, renk: 'yesil' },
        L == null ? null : { t: 'nokta', p, r: 6, renk: 'kirmizi', ad: 'f ≈ ' + say(q.f(...p), 3) },
        { t: 'nokta', p: [0, 0], r: 3.5, renk: 'gri' },
      ]);
      D.aciklama(`${et} yolu, nokta ${vek(p, 4)}`);
      const tb = ORAN.slice(0, adim + 1).map((o, i) => {
        const z = Y.p(v, x0 * o);
        return `<tr class="${i === adim ? 'on' : ''}">${yol === 'kutup' ? `<td>${say(x0 * o, 4)}</td>` : ''}<td>${say(z[0], 4)}</td><td>${say(z[1], 4)}</td><td>${L == null ? 'yok' : say(q.f(...z), 4)}</td></tr>`;
      });
      sag.innerHTML =
        `<p class="ak-h">f(x, y) = ${q.html}</p><p>Yol: <b>${et}</b>. Yerine yazınca:<br><span class="ak-h">${formul}</span></p>` +
        (L == null
          ? '<p class="ak-hukum ko">Bu yol kullanılamaz</p><p>Bu doğrunun üzerinde payda hep 0. Fonksiyon tanımsız, başka bir yol seç.</p>'
          : `<table class="k6-tb"><thead><tr>${yol === 'kutup' ? '<th scope="col">r</th>' : ''}<th scope="col">x</th><th scope="col">y</th><th scope="col">f(x, y)</th></tr></thead><tbody>${tb.join('')}</tbody></table>` +
            (son ? `<p class="ak-hukum iyi">Bu yolda limit: ${say(L, 3)}</p>` : '<p>Noktayı orijine yaklaştır, son sütunun nereye gittiğine bak.</p>'));
      const ayri = bul.some((z) => Math.abs(z.L - bul[0].L) > 1e-6);
      alt.innerHTML =
        serit(q.m, [], bul.map((z) => ({ x: z.L, renk: ayri ? 'kirmizi' : 'yesil' })), 'Yolların verdiği limit değerleri') +
        (bul.length ? `<ul class="k6-bul">${bul.map((z) => `<li><span>${z.et}</span><b>${say(z.L, 3)}</b></li>`).join('')}</ul>` : '<p>Bir yolda sonuna kadar yaklaştığında bulduğun limit burada birikir.</p>') +
        (ayri
          ? '<p class="ak-hukum ko">İki farklı yol, iki farklı değer: limit yok</p>'
          : bul.length > 1
            ? `<p class="ak-hukum orta">Şimdilik hep aynı değer. Bu bir kanıt değil.</p><p>${q.ip}</p>`
            : bul.length ? `<p>Tek yol bir şey söylemez. ${q.var ? 'Başka bir yol dene.' : q.ip}</p>` : '');
      ileri.textContent = son ? 'Baştan yaklaş' : 'Bir adım yaklaş';
    }
    kur();
    ciz();
  };

  // ================================================================ 5) hangi yöntem?
  const LIM = (alt, x) => `<span class="k6-lim"><span>lim</span><small>${alt}</small></span> ${x}`;
  const O = '(x, y) → (0, 0)';
  const S0 = 'Yerine koyunca payda 0 mı?';
  const S1 = 'Sadeleşen bir şey var mı? (çarpan, eşlenik, sin u / u)';
  const S2 = 'Dereceler ne söylüyor?';
  const S3 = 'Yol testi farklı değer veriyor mu?';
  const S4 = 'θ\'dan bağımsız bir sınır var mı?';
  const YS = {
    a: { ad: 'Soru 6.7', x: LIM(O, kes('2x² + y² + 1', 'x² + y² + 3')), ad1: [[S0, 'Hayır: 0 + 0 + 3 = 3', 'Payda 3, sıfır değil. Bölüm kuralı kullanılır.', 1]], son: ['1/3', 'Yerine koymak yetti. Yol denemek gereksizdi.'] },
    b: { ad: 'Soru 6.8', x: LIM(O, kes('2 − √(xy + 4)', 'xy')), ad1: [[S0, 'Evet: 0/0', 'Üst satır 2 − √4 = 0, payda 0. Belirsizlik.'], [S1, 'Evet: köklü fark', 'Eşlenik 2 + √(xy + 4). Çarpınca üst satır 4 − (xy + 4) = −xy olur ve xy sadeleşir.', 1]], son: ['−1/4', 'Kalan ifade −1 / (2 + √(xy + 4)). Artık yerine koyabilirsin: −1 / (2 + 2).'] },
    c: { ad: 'Soru 6.9', x: LIM(O, kes('sin(xy)', 'x')), ad1: [[S0, 'Evet: 0/0', 'sin 0 = 0, payda 0.'], [S1, 'Evet: sinüs', 'Sinüsün içi xy, paydada yalnız x var. y ile genişlet: y · sin(xy) / (xy).', 1]], son: ['0', 'sin(xy) / (xy) → 1 ve y → 0. Çarpım 1 · 0 = 0.'] },
    d: { ad: 'Soru 6.13', x: LIM(O, kes('2xy', 'x² + y²')), ad1: [[S0, 'Evet: 0/0', 'Üst satır da payda da 0\'a gidiyor.'], [S1, 'Hayır', 'x² + y² çarpanlarına ayrılmaz, kök ya da sinüs yok.'], [S2, 'Üst satır 2, payda 2: eşit', 'Dereceler eşitse r tamamen sadeleşir. Limitin olmamasını bekle, y = mx dene.'], [S3, 'Evet: 2m / (1 + m²)', 'm = 0 için 0, m = 1 için 1.', 1]], son: ['Limit yok', 'İki yol iki farklı değer verdi.'] },
    e: { ad: 'Soru 6.14', x: LIM(O, kes('x⁴ − y²', 'x⁴ + y²')), ad1: [[S0, 'Evet: 0/0', 'Üst satır da payda da 0\'a gidiyor.'], [S1, 'Hayır', 'Üst satır (x² − y)(x² + y) olur ama paydada bu çarpanlar yok.'], [S2, 'Paydada dengesiz: x⁴ ile y²', 'İkisini eşitleyen yol y = ax². O zaman y² = a²x⁴.'], [S3, 'Evet: (1 − a²) / (1 + a²)', 'a = 0 için 1, a = 1 için 0.', 1]], son: ['Limit yok', 'Sonuç a\'ya bağlı.'] },
    f: { ad: 'Ek 9 (b)', x: LIM(O, kes('x³ − y³', 'x² + y²')), ad1: [[S0, 'Evet: 0/0', 'Üst satır da payda da 0\'a gidiyor.'], [S1, 'Hayır', 'x³ − y³ = (x − y)(x² + xy + y²). Paydayla ortak çarpan yok.'], [S2, 'Üst satır 3, payda 2: üst büyük', 'Bir r artar. Limitin 0 olmasını bekle, ama göstermen gerekir.'], [S3, 'Hayır: y = mx ile hep 0', 'x(1 − m³) / (1 + m²) → 0. Bu 0\'ı kanıtlamaz, yalnız adayı söyler.'], [S4, 'Evet: |f| ≤ 2r', 'Kutupsal: r(cos³θ − sin³θ). Parantez en çok 1 + 1 = 2. Sınırda θ yok.', 1]], son: ['0', '2r → 0 olduğu için f de 0\'a sıkışır.'] },
    g: { ad: 'Ek 7', x: LIM(O, kes('x²y', 'x⁴ + y²')), ad1: [[S0, 'Evet: 0/0', 'Üst satır da payda da 0\'a gidiyor.'], [S1, 'Hayır', 'Ortak çarpan yok.'], [S2, 'Paydada dengesiz: x⁴ ile y²', 'Hızlı derece kuralı burada kullanılamaz, o kural yalnız x² + y² paydası içindir. y = ax² dene.'], [S3, 'Evet, ama yalnız parabolle', 'y = mx hep 0 verir. y = ax² ise a / (1 + a²) verir: a = 1 için 1/2.', 1]], son: ['Limit yok', 'Yalnız doğruları deneseydin yanlışlıkla 0 derdin.'] },
  };
  function yontemKareler(q) {
    const f = [{ msg: `<b>${q.ad}.</b> Her limit sorusunda aynı soruları aynı sırayla sor. Önce kendin tahmin et, sonra › ile ilerle.`, n: 0, sor: 1 }];
    q.ad1.forEach(([s, y, n], i) => {
      if (i) f.push({ msg: `<b>${s}</b> Önce sen cevapla.`, n: i, sor: 1 });
      f.push({ msg: `<b>${y}.</b> ${n}`, n: i + 1 });
    });
    f.push({ msg: `<b>Sonuç: ${q.son[0]}.</b> ${q.son[1]}`, n: q.ad1.length, son: 1 });
    return f;
  }
  V.reg.yontemSec = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(YS).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k6-ys',
      render(f, sure, P) {
        const q = YS[P.view];
        const li = q.ad1.slice(0, f.n + (f.sor ? 1 : 0)).map(([s, y, n, dur], i) => {
          const bek = f.sor && i === f.n;
          return `<li class="${bek ? 'bek' : ''}${dur && !bek ? ' dur' : ''}"><span class="k6-no">${i + 1}</span><div><span>${s}</span><b>${bek ? '?' : y}</b>${bek ? '' : `<small>${dur ? 'Burada dur: yöntem bulundu.' : 'Sonraki soruya geç.'}</small>`}</div></li>`;
        });
        P.stage.innerHTML = `<p class="k6-soru">${q.x}</p><ol class="k6-adim">${li.join('')}</ol>${f.son ? `<p class="k6-cev">Sonuç: ${q.son[0]}</p>` : ''}`;
      },
    });
    P.card.classList.add('ak', 'k6');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(yontemKareler(YS[k]));
    };
    P.load(yontemKareler(YS.a));
  };

  V.k6 = { TK, icerde, SV, ED, uyar, YT, YOL, ORAN, YS, yontemKareler }; // tex/dogrula/konu06.py bunları okur
})();

/* Konu 7 arayüzleri: kesitEgim, turevYolu, tegetYakin, hataSiniri, silindirDif */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, par, m } = A;
  const isa = (x, n) => (x < 0 ? '− ' + say(-x, n) : '+ ' + say(x, n));
  const nk = (x, y, n) => A.vek([x, y], n);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const sikis = (x, a, b) => Math.max(a, Math.min(b, x));

  // ================================================================ 1) yüzeyi kes, eğimi oku
  const YUZ = {
    tepe: { ad: '4 − x² − 2y²', f: (x, y) => 4 - x * x - 2 * y * y, fx: (x) => -2 * x, fy: (x, y) => -4 * y, tx: '−2x', ty: '−4y', X: 1.6, Y: 1.2, a: 1, b: 1, not: 'Yüzey y yönünde x yönündekinden daha hızlı dikleşir: y² teriminin katsayısı 2.' },
    carpim: { ad: 'xy + 2', f: (x, y) => x * y + 2, fx: (x, y) => y, fy: (x) => x, tx: 'y', ty: 'x', X: 1.6, Y: 1.2, a: 1, b: 0.5, not: 'Kesitler doğru çıktı, çünkü öbür harf sabitken xy birinci derecedendir. Doğrunun eğimi, sabit tutulan harfin kendisidir.' },
    eyer: { ad: 'x² − y² + 2', f: (x, y) => x * x - y * y + 2, fx: (x) => 2 * x, fy: (x, y) => -2 * y, tx: '2x', ty: '−2y', X: 1.6, Y: 1.2, a: 1, b: 0.5, not: 'Aynı noktada bir yönde yükselip öbür yönde alçalabilirsin. İki kısmi türevin işareti farklı olabilir.' },
  };
  V.reg.kesitEgim = function (host) {
    const c = A.kart(host, 'Yüzeyi düzlemle kes, kesitin eğimini oku');
    const ust = satir(c, 'k7-ust');
    let k = 'tepe';
    let yon = 'x';
    let a = 1;
    let b = 1;
    let h = 0.5;
    A.secim(ust, 'Yüzey', Object.entries(YUZ).map(([n, q]) => [n, 'z = ' + q.ad]), k, (n) => {
      k = n;
      a = YUZ[n].a;
      b = YUZ[n].b;
      Ka.set(a);
      Kb.set(b);
      ciz();
    });
    A.secim(ust, 'Kesen düzlem', [['x', 'y = b ile kes'], ['y', 'x = a ile kes']], yon, (n) => {
      yon = n;
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.7, merkez: [0, 0, 1.6], eksen: [2, 2, 4], eksi: 2, izgara: false, cetvel: false, bakis: [38, 24] });
    const kes = el('div', 'k7-kes');
    const met = el('div');
    sag.append(kes, met);
    const dAyar = { x: [-2, 2.4], y: [-1.6, 4.6], enCok: 250, oran: 0.8, adlar: 'xz' }; // eksen adı kesitle değişir
    const D = V.Duzlem(kes, dAyar);
    const kay = satir(c, 'ak-kaylar uc');
    const Ka = A.kaydir(kay, 'a (noktanın x\'i)', { min: -1.5, max: 1.5, step: 0.1, val: a }, (v) => ((a = v), ciz('a')));
    const Kb = A.kaydir(kay, 'b (noktanın y\'si)', { min: -1.1, max: 1.1, step: 0.1, val: b }, (v) => ((b = v), ciz('b')));
    const HL = [1, 0.5, 0.2, 0.1, 0.01, 0.001];
    A.kaydir(kay, 'h (kesenin adımı)', { min: 0, max: 5, step: 1, val: 1, yaz: (i) => say(HL[i], 3) }, (i) => ((h = HL[i]), ciz('h')));
    function ciz(ne) {
      const q = YUZ[k];
      const x = yon === 'x';
      const R = x ? q.X : q.Y;
      const s0 = x ? a : b;
      const g = (t) => (x ? q.f(t, b) : q.f(a, t));
      const e = x ? q.fx(a, b) : q.fy(a, b);
      const z0 = q.f(a, b);
      const P3 = (t, z) => (x ? [t, b, z] : [a, t, z]);
      const kesen = (g(s0 + h) - z0) / h;
      const renk = x ? 'turuncu' : 'yesil';
      const dz = Math.min(0.9, 1.7 / Math.max(1, Math.abs(e)));
      const w = R + 0.15;
      S.ciz([
        { t: 'yuzey', renk: 'mavi', donuk: 0.1, ns: 14, nq: 12, s: [-q.X, q.X], q: [-q.Y, q.Y], f: (u, v) => [u, v, q.f(u, v)] },
        { t: 'yuzey', renk, donuk: 0.1, ns: 8, nq: 8, s: [-w, w], q: [-1.4, 4.3], f: (u, v) => P3(u, v) },
        { t: 'egri', renk, s: [-R, R], n: 60, f: (t) => P3(t, g(t)) },
        { t: 'cizgi', renk: 'kirmizi', p: [P3(s0 - dz, z0 - e * dz), P3(s0 + dz, z0 + e * dz)] },
        { t: 'nokta', p: [a, b, z0], renk: 'kirmizi', ad: 'P' },
      ]);
      S.aciklama(`z = ${q.ad} yüzeyi, ${x ? 'y = ' + say(b) : 'x = ' + say(a)} düzlemiyle kesilmiş`);
      const kir = (eg, u) => {
        // çerçevenin dışına taşmayan doğru parçası
        const ps = [];
        for (let i = 0; i <= 80; i++) {
          const t = s0 - u + (2 * u * i) / 80;
          const z = z0 + eg * (t - s0);
          if (z > -1.55 && z < 4.55 && t > -1.95 && t < 2.35) ps.push([t, z]);
        }
        return ps.length > 1 ? [ps[0], ps[ps.length - 1]] : [[s0, z0], [s0, z0]];
      };
      const uc = [s0 + h, g(s0 + h)];
      const icer = uc[0] < 2.4 && uc[1] > -1.6 && uc[1] < 4.6;
      dAyar.adlar = x ? 'xz' : 'yz';
      D.ciz([
        { t: 'egri', renk, s: [-R, R], n: 60, f: (t) => [t, g(t)] },
        { t: 'cizgi', renk: 'mor', kesik: true, p: kir(kesen, 1.5) },
        { t: 'cizgi', renk: 'kirmizi', p: kir(e, 1.2) },
        icer && h >= 0.1 ? { t: 'nokta', p: uc, renk: 'mor', r: 4 } : null,
        { t: 'nokta', p: [s0, z0], renk: 'kirmizi', ad: 'P' },
      ]);
      D.aciklama(`Kesit eğrisi, teğet eğimi ${say(e)}, kesen eğimi ${say(kesen, 3)}`);
      const ad = x ? 'f_x' : 'f_y';
      const sabit = x ? `y = ${say(b)}` : `x = ${say(a)}`;
      const harf = x ? 'x' : 'y';
      const yer = x ? `f(a + h, b)` : `f(a, b + h)`;
      let y = `<p class="k7-kucuk">Yatay eksen: ${harf}. Dikey eksen: z. Kesit: ${sabit}.</p>`;
      y += `<p class="ak-h">${m(ad)} = ${x ? q.tx : q.ty}<br>${m(ad)}${nk(a, b)} = <b>${say(e)}</b> <span class="k7-r kir">teğet</span><br>[${yer} − f(a, b)] / h = <b>${say(kesen, 4)}</b> <span class="k7-r mor">kesen</span></p>`;
      y += e > 0 ? `<p>${harf} artınca yüzey <b>yükseliyor</b>, ${sabit} sabitken.</p>` : e < 0 ? `<p>${harf} artınca yüzey <b>alçalıyor</b>, ${sabit} sabitken.</p>` : `<p>Teğet <b>yatay</b>: bu yönde ne yükseliş ne alçalış var.</p>`;
      if (ne === 'h') y += Math.abs(kesen - e) < 1e-9 ? '<p class="ak-not">Kesit bir doğru, kesen ile teğet aynı. Oran her h için eğime eşit.</p>' : `<p class="ak-not">Kesenin eğimi ile teğetin eğimi arasındaki fark ${say(Math.abs(kesen - e), 4)}. h sıfıra giderken bu fark da sıfıra gider. <b>Limit tanımı budur.</b></p>`;
      else if ((ne === 'a' && !x) || (ne === 'b' && x)) y += `<p class="ak-not">Sabit tutulan harfi değiştirdin: <b>kesen düzlem kaydı</b>, yeni bir kesit eğrisi çıktı.</p>`;
      else if (ne) y += `<p class="ak-not">Düzlem yerinde, nokta aynı eğrinin üstünde kaydı. Eğim noktaya bağlıdır.</p>`;
      else y += `<p class="ak-not">${q.not}</p>`;
      met.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 2) türev yolu: polinomda art arda türev
  // terim: [katsayı, x üssü, y üssü]
  const POL = {
    s71: { ad: 'x²y³ + 3x', t: [[1, 2, 3], [3, 1, 0]] },
    s78: { ad: 'x³ + 5xy² + 3xy + 4x − 3y + 5', t: [[1, 3, 0], [5, 1, 2], [3, 1, 1], [4, 1, 0], [-3, 0, 1], [5, 0, 0]] },
    s77: { ad: 'x²y', t: [[1, 2, 1]] },
  };
  const us = (h, n) => (n === 0 ? '' : n === 1 ? h : `${h}<sup>${n}</sup>`);
  const terim = ([c, i, j], ilk) => {
    const k = Math.abs(c);
    const g = (k === 1 && (i || j) ? '' : say(k)) + us('x', i) + us('y', j);
    return ilk ? (c < 0 ? '−' : '') + g : (c < 0 ? ' − ' : ' + ') + g;
  };
  const pol = (t) => (t.length ? t.map((q, i) => terim(q, !i)).join('') : '0');
  const birTurev = ([c, i, j], h) => (h === 'x' ? (i ? [c * i, i - 1, j] : null) : j ? [c * j, i, j - 1] : null);
  const turev = (t, h) => t.map((q) => birTurev(q, h)).filter(Boolean);
  const yolla = (t, yol) => [...yol].reduce(turev, t);
  const neden = (q, h) => {
    const o = h === 'x' ? 'y' : 'x';
    const n = h === 'x' ? q[1] : q[2];
    const d = h === 'x' ? q[2] : q[1];
    if (!n) return `içinde ${h} yok, sabit: türevi 0`;
    return `${us(h, n)} → ${n === 1 ? '1' : say(n) + us(h, n - 1)}` + (d ? `, ${us(o, d)} çarpanı kalır` : '');
  };
  const fad = (yol) => (yol ? `f<sub>${yol}</sub>` : 'f');
  const leib = (yol) => {
    if (!yol) return '';
    const ters = [...yol].reverse();
    const alt = [];
    ters.forEach((h) => (alt.length && alt[alt.length - 1][0] === h ? alt[alt.length - 1][1]++ : alt.push([h, 1])));
    return `∂${yol.length > 1 ? `<sup>${yol.length}</sup>` : ''}f / ${alt.map(([h, n]) => '∂' + us(h, n)).join('')}`;
  };
  V.reg.turevYolu = function (host) {
    const c = A.kart(host, 'Art arda kısmi türev');
    let k = 's71';
    let yol = 'xy';
    A.secim(c, 'Fonksiyon', Object.entries(POL).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      ciz();
    });
    const r = satir(c);
    const bx = A.dugme(r, 'x\'e göre türet', () => ekle('x'), 'primary-soft');
    const by = A.dugme(r, 'y\'ye göre türet', () => ekle('y'), 'primary-soft');
    const bg = A.dugme(r, 'Son adımı geri al', () => ((yol = yol.slice(0, -1)), ciz()));
    const bs = A.dugme(r, 'Baştan', () => ((yol = ''), ciz()));
    const sah = el('div', 'viz-stage ak-sahne k7-yol');
    const met = A.canli();
    met.classList.add('k7-alt');
    c.append(sah, met);
    const ekle = (h) => {
      if (yol.length < 4) yol += h;
      ciz();
    };
    function ciz() {
      const t = POL[k].t;
      let o = `<div class="k7-ad"><b>f</b> = ${pol(t)}</div>`;
      [...yol].forEach((h, i) => {
        const once = yolla(t, yol.slice(0, i));
        const son = turev(once, h);
        const y = yol.slice(0, i + 1);
        o += `<div class="k7-ok ${h}">↓ ${h}'e göre türet, ${h === 'x' ? 'y' : 'x'} sabit</div>`.replace("y'e", "y'ye");
        o += `<div class="k7-tr">${once.length ? once.map((q) => { const d = birTurev(q, h); return `<span class="${d ? '' : 'sif'}"><b>${terim(q, true)}</b> → <b>${d ? terim(d, true) : '0'}</b><small>${neden(q, h)}</small></span>`; }).join('') : '<span class="sif"><b>0</b> → <b>0</b><small>sabitin türevi 0</small></span>'}</div>`;
        o += `<div class="k7-ad ${i === yol.length - 1 ? 'son' : ''}"><b>${fad(y)}</b> = ${pol(son)}</div>`;
      });
      sah.innerHTML = o;
      bx.disabled = by.disabled = yol.length > 3;
      bg.disabled = bs.disabled = !yol;
      const son = yolla(t, yol);
      let y = '';
      if (!yol) y = '<p>Bir türev düğmesine bas. Her terime ne olduğu tek tek yazılacak.</p>';
      else {
        y = `<p class="ak-h">${fad(yol)} = ${leib(yol)} = <b>${pol(son)}</b></p>`;
        if (yol.length > 1) {
          y += `<p>Alt indisi soldan sağa oku: ${[...yol].map((h) => 'önce ' + h).join(', ').replace(/, önce /g, ', sonra ')}. Kesirli yazımı ise sağdan sola.</p>`;
          const nx = [...yol].filter((h) => h === 'x').length;
          const ny = yol.length - nx;
          if (nx && ny) {
            const duz = 'x'.repeat(nx) + 'y'.repeat(ny);
            const diger = yol === duz ? 'y'.repeat(ny) + 'x'.repeat(nx) : duz;
            const s2 = yolla(t, diger);
            y += `<p class="ak-not">Aynı harfler, başka sıra: ${fad(diger)} = ${pol(s2)}. <b>${pol(s2) === pol(son) ? 'Aynı sonuç.' : 'Farklı!'}</b> Polinomların bütün türevleri süreklidir, Schwarz teoremi geçerli.</p>`;
          } else y += `<p class="ak-not">Hep aynı harf. Karma türev görmek için öbür düğmeye bas.</p>`;
        } else y += `<p class="ak-not">Kırmızı terimler yok oldu: içlerinde ${yol} yoktu. Çarpan olarak duran ${yol === 'x' ? 'y' : 'x'} ise yerinde kaldı.</p>`;
        if (!son.length) y += '<p><b>Türev 0 oldu.</b> Bundan sonraki bütün türevler de 0.</p>';
        if (yol.length > 3) y += '<p>Dört türev yeter. Geri al ya da baştan başla.</p>';
      }
      met.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 3) teğet düzleme yakınlaş
  const kup = Math.cbrt;
  const YAK = {
    ek11: { ad: '2x² + y²', yer: 'Ek 11', p: [1, 1], f: (x, y) => 2 * x * x + y * y, g: [4, 2], L: '4x + 2y − 3', olc: 0.3, iyi: 1 },
    s75: { ad: 'x² − 3xy + y²', yer: 'Soru 7.5', p: [1, 2], f: (x, y) => x * x - 3 * x * y + y * y, g: [-4, 1], L: '−4x + y + 1', olc: 0.3, iyi: 1 },
    ek10: { ad: '∛(x³ + y³)', yer: 'Ek 10', p: [0, 0], f: (x, y) => kup(x * x * x + y * y * y), g: [1, 1], L: 'x + y', olc: 0.8, iyi: 0 },
  };
  function enBuyukHata(q, w) {
    let e = 0;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
      const dx = (w * i) / 20;
      const dy = (w * j) / 20;
      e = Math.max(e, Math.abs(q.f(q.p[0] + dx, q.p[1] + dy) - q.f(...q.p) - q.g[0] * dx - q.g[1] * dy));
    }
    return e;
  }
  V.reg.tegetYakin = function (host) {
    const c = A.kart(host, 'Teğet düzleme yakınlaş');
    const WL = [1, 0.5, 0.25, 0.125, 0.0625];
    let k = 'ek11';
    let i = 0;
    let onceki = 0;
    A.secim(c, 'Yüzey', Object.entries(YAK).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      onceki = i = 0;
      K.set(0);
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.9, merkez: [0, 0, 0], eksen: null, bakis: [28, 14] });
    const kay = satir(c, 'ak-kaylar');
    const K = A.kaydir(kay, 'Yakınlaşma: pencerenin yarı genişliği w', { min: 0, max: 4, step: 1, val: 0, yaz: (v) => say(WL[v], 4) }, (v) => {
      onceki = i;
      i = v;
      ciz();
    });
    const r = satir(c);
    A.dugme(r, 'Pencereyi yarıya indir', () => {
      onceki = i;
      i = Math.min(4, i + 1);
      K.set(i);
      ciz();
    }, 'primary-soft');
    A.dugme(r, 'Başa dön', () => {
      onceki = i = 0;
      K.set(0);
      ciz();
    });
    function ciz() {
      const q = YAK[k];
      const w = WL[i];
      const f0 = q.f(...q.p);
      const B = 1.7;
      const F = (u, v) => [B * u, B * v, ((q.f(q.p[0] + w * u, q.p[1] + w * v) - f0) / w) * q.olc * B * 0.75];
      const T = (u, v) => [B * u, B * v, (q.g[0] * u + q.g[1] * v) * q.olc * B * 0.75];
      S.ciz([
        { t: 'yuzey', renk: 'turuncu', donuk: 0.13, ns: 8, nq: 8, s: [-1, 1], q: [-1, 1], f: T },
        { t: 'yuzey', renk: 'mavi', donuk: 0.13, ns: 14, nq: 14, s: [-1, 1], q: [-1, 1], f: F },
        { t: 'nokta', p: [0, 0, 0], renk: 'kirmizi', ad: `P${nk(...q.p)}` },
      ]);
      S.aciklama(`z = ${q.ad} yüzeyi ve teğet düzlemi, pencere yarı genişliği ${say(w, 4)}`);
      const E = WL.map((v) => enBuyukHata(q, v));
      let y = `<p class="ak-h"><span class="k7-r mav">yüzey</span> z = ${q.ad}<br><span class="k7-r tur">düzlem</span> L = ${q.L} <small>(${q.yer})</small></p>`;
      y += `<table class="k7-tab"><thead><tr><th>w</th><th>en büyük |E|</th><th>|E| / w</th></tr></thead><tbody>${WL.map((v, n) => `<tr class="${n === i ? 'on' : ''}"><td>${say(v, 4)}</td><td>${say(E[n], 4)}</td><td>${say(E[n] / v, 4)}</td></tr>`).join('')}</tbody></table>`;
      if (q.iyi) {
        y += i === 0 ? '<p>Geniş pencerede mavi yüzey turuncu düzlemden açıkça ayrılıyor. Yalnız P\'de değiyorlar.</p>' : i < 3 ? '<p>Yüzey düzleşiyor, düzleme yaslanıyor.</p>' : '<p>İki yüzey neredeyse üst üste. Bu ölçekte f yerine <b>L kullanmak</b> güvenli.</p>';
        y += '<p class="ak-not">Pencere <b>yarıya</b> inince hata <b>dörtte bire</b> iniyor. Hata formülündeki kare budur. |E| / w sıfıra gidiyor: fonksiyon türevlenebilir.</p>';
      } else {
        y += `<p>${i > onceki ? 'Yakınlaştın ama <b>şekil hiç değişmedi</b>.' : 'Yakınlaş ve şekle bak.'} Yüzeydeki kıvrım hep aynı keskinlikte.</p>`;
        y += '<p class="ak-not">Pencere yarıya inince hata da yalnız <b>yarıya</b> iniyor. |E| / w hep aynı sayıda kalıyor, sıfıra gitmiyor. Kısmi türevler var (ikisi de 1), ama fonksiyon <b>türevlenemez</b>.</p>';
      }
      y += '<p class="k7-kucuk">Her adımda pencere aynı boya büyütülür. Dikey ölçek üç yüzeyde de küçültülmüştür.</p>';
      sag.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 4) hata sınırı oynatıcısı
  const HATA = {
    s74: {
      ad: 'Soru 7.4', f: 'x² + 3xy + 2y² + 4', F: (x, y) => x * x + 3 * x * y + 2 * y * y + 4, p: [2, 1], h: [0.01, 0.01], v: 16, g: [7, 10],
      f0: '4 + 6 + 2 + 4', gx: '2x + 3y', gy: '3x + 4y', L: '7x + 10y − 8', ik: ['2', '3', '4'], M3: [2, 3, 4], sinir: ['|2| = 2', '|3| = 3', '|4| = 4'], LF: (x, y) => 7 * x + 10 * y - 8,
    },
    s75: {
      ad: 'Soru 7.5', f: 'x² − 3xy + y²', F: (x, y) => x * x - 3 * x * y + y * y, p: [1, 2], h: [0.1, 0.1], v: -1, g: [-4, 1],
      f0: '1 − 6 + 4', gx: '2x − 3y', gy: '−3x + 2y', L: '−4x + y + 1', ik: ['2', '−3', '2'], M3: [2, 3, 2], sinir: ['|2| = 2', '|−3| = 3', '|2| = 2'], LF: (x, y) => -4 * x + y + 1,
    },
    s76: {
      ad: 'Soru 7.6', f: '1 + y + x cos y', F: (x, y) => 1 + y + x * Math.cos(y), p: [0, 0], h: [0.2, 0.2], v: 1, g: [1, 1],
      f0: '1 + 0 + 0·1', gx: 'cos y', gy: '1 − x sin y', L: '1 + x + y', ik: ['0', '−sin y', '−x cos y'], M3: [0, 0.2, 0.2], sinir: ['0', '|sin y| ≤ |y| ≤ 0,2', '|x|·|cos y| ≤ 0,2·1 = 0,2'], LF: (x, y) => 1 + x + y,
    },
  };
  function hataCoz(q) {
    const M = Math.max(...q.M3);
    const top = q.h[0] + q.h[1];
    let e = 0;
    for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) {
      const x = q.p[0] + (q.h[0] * i) / 40;
      const y = q.p[1] + (q.h[1] * j) / 40;
      e = Math.max(e, Math.abs(q.F(x, y) - q.LF(x, y)));
    }
    return { M, top, sinir: 0.5 * M * top * top, gercek: e };
  }
  function hataKareler(q) {
    const z = hataCoz(q);
    const [x0, y0] = q.p;
    const fark = (h, a) => (a ? `(${h} ${isa(-a)})` : h);
    const mut = (h, a) => `|${a ? `${h} ${isa(-a)}` : h}|`;
    const S = [];
    const K = [];
    const it = (msg, ek) => K.push(Object.assign({ msg, sat: S.slice() }, ek));
    const P = `(${say(x0)}, ${say(y0)})`;
    S.push([`f = ${q.f}, &nbsp; P${P}`, 'verilen']);
    it(`<b>${q.ad}.</b> Bölge B: ${mut('x', x0)} ≤ ${say(q.h[0])} ve ${mut('y', y0)} ≤ ${say(q.h[1])}. Noktanın çevresinde küçük bir kare. İlerlemek için › düğmesine bas.`, { b: 1 });
    S.push([`f${P} = ${q.f0} = <mark>${say(q.v)}</mark>`, 'noktadaki değer']);
    it('<b>1. adım: başlangıç değeri.</b> L\'nin ilk sayısı budur.', { b: 1 });
    S.push([`f<sub>x</sub> = ${q.gx} ⇒ <mark>${say(q.g[0])}</mark><br>f<sub>y</sub> = ${q.gy} ⇒ <mark>${say(q.g[1])}</mark>`, `türevi al, sonra ${P} noktasını koy`]);
    it('<b>2. adım: iki eğim.</b> Önce türev, sonra nokta. Sırayı değiştirirsen sabitin türevi 0 çıkar.', { b: 1 });
    S.push([`L = ${say(q.v)} ${isa(q.g[0])}·${fark('x', x0)} ${isa(q.g[1])}·${fark('y', y0)} = <mark>${q.L}</mark>`, 'değer + iki katkı']);
    it(`<b>3. adım: lineerleştirme.</b> P noktasını koyunca L = ${say(q.LF(x0, y0))} çıkmalı. f${P} ile aynı.`, { b: 1 });
    S.push([`f<sub>xx</sub> = ${q.ik[0]}, &nbsp; f<sub>xy</sub> = ${q.ik[1]}, &nbsp; f<sub>yy</sub> = ${q.ik[2]}`, 'ikinci türevler: yüzeyin eğriliği']);
    it('<b>4. adım: ikinci türevler.</b> Düzlem dümdüz, yüzey eğri. Hata eğrilikten doğar, eğriliği ikinci türevler ölçer.', { m: 0 });
    S.push([`M = max{${q.M3.map((a) => say(a)).join('; ')}} = <mark>${say(z.M)}</mark>`, 'mutlak değerlerin en büyüğü']);
    it(`<b>5. adım: M.</b> Üç sayının <b>mutlak değerine</b> bak, B üzerinde alabilecekleri en büyük değeri yaz. En uzun çubuk M'dir: ${say(z.M)}.`, { m: 1 });
    S.push([`${mut('x', x0)} + ${mut('y', y0)} ≤ ${say(q.h[0])} + ${say(q.h[1])} = <mark>${say(z.top)}</mark>`, 'B içinde en uzak yer: köşe']);
    it('<b>6. adım: en büyük uzaklık.</b> İki farkı topla. Toplam köşelerde en büyüktür. Kareyi <b>topladıktan sonra</b> alacağız.', { b: 2 });
    S.push([`|E| ≤ ½ · ${say(z.M)} · (${say(z.top)})<sup>2</sup> = ½ · ${say(z.M)} · ${say(z.top * z.top, 4)} = <mark>${say(z.sinir, 4)}</mark>`, 'hata formülü']);
    it(`<b>Sonuç: |E| ≤ ${say(z.sinir, 4)}.</b> B'nin neresine gidersen git, L ile f arasındaki fark bunu geçemez.`, { son: 0 });
    it(`<b>Sınır doğru mu?</b> B'deki gerçek en büyük hata ${say(z.gercek, 4)}. Üst sınırdan küçük. Sınır biraz fazla olabilir, çünkü üç ikinci türevin yerine de en büyüğünü (M) yazdık.`, { son: 1 });
    return K;
  }
  function bolgeSvg(q, kose) {
    const [x0, y0] = q.p;
    const t = (x, y, s, c) => `<text x="${x}" y="${y}" class="${c || ''}">${s}</text>`;
    let o = '<rect class="b" x="70" y="30" width="140" height="140"/><path class="k" d="M70,100H210M140,30V170"/>';
    o += `<circle class="p" cx="140" cy="100" r="5"/>` + t(140, 188, say(x0)) + t(52, 100, say(y0)) + t(70, 188, say(x0 - q.h[0])) + t(210, 188, say(x0 + q.h[0]));
    o += t(46, 170, say(y0 - q.h[1])) + t(46, 30, say(y0 + q.h[1])) + t(122, 88, 'P', 'kal') + t(88, 46, 'B', 'kal');
    if (kose) o += '<path class="d1" d="M140,100H210"/><path class="d2" d="M210,100V30"/><circle class="u" cx="210" cy="30" r="5"/>' + t(176, 113, say(q.h[0]), 't1') + t(232, 66, say(q.h[1]), 't2');
    return `<svg viewBox="0 0 260 200" class="k7-svg" role="img" aria-label="B bölgesi, merkezi P">${o}</svg>`;
  }
  const cubuk = (l, en) => `<div class="k7-cub">${l.map(([ad, d, cls, yazi]) => `<div class="${cls || ''}"><span>${ad}</span><i style="width:${Math.max(1.5, (100 * Math.abs(d)) / en)}%"></i><em>${yazi}</em></div>`).join('')}</div>`;
  V.reg.hataSiniri = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(HATA).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k7-hata',
      render(f, sure, P) {
        const q = HATA[P.view];
        const z = hataCoz(q);
        P.stage.innerHTML = `<div class="k7-kg"><ol class="k7-sat">${f.sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('')}</ol><div class="k7-yan"></div></div>`;
        const yan = P.stage.querySelector('.k7-yan');
        if (f.b) yan.innerHTML = bolgeSvg(q, f.b === 2);
        else if (f.m != null) {
          yan.innerHTML = f.m
            ? cubuk(['xx', 'xy', 'yy'].map((h, i) => [`|f<sub>${h}</sub>|`, q.M3[i], q.M3[i] === z.M ? 'en' : '', say(q.M3[i])]), z.M) + `<p class="ak-h">${['xx', 'xy', 'yy'].map((h, i) => `f<sub>${h}</sub>: ${q.sinir[i]}`).join('<br>')}</p>`
            : `<p class="ak-h">f<sub>x</sub> = ${q.gx}<br>&nbsp;→ x'e göre: ${q.ik[0]}<br>&nbsp;→ y'ye göre: ${q.ik[1]}</p><p class="ak-h">f<sub>y</sub> = ${q.gy}<br>&nbsp;→ y'ye göre: ${q.ik[2]}</p>`;
        } else yan.innerHTML = cubuk([['üst sınır', z.sinir, 'en', say(z.sinir, 4)], ...(f.son ? [['gerçek en büyük', z.gercek, 'ger', say(z.gercek, 4)]] : [])], z.sinir) + (f.son ? '' : '<p>Bu çubuk bir güvence: hata bundan uzun olamaz.</p>');
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(hataKareler(HATA[k]));
    };
    P.load(hataKareler(HATA.s74));
  };

  // ================================================================ 5) silindir: kabuk ve kapak
  const SIL = { s710: ['Soru 7.10', 3, 10, 0.01, -0.1], s711: ['Soru 7.11', 10, 30, -0.1, 0.3], s712: ['Soru 7.12', 1, 5, 0.03, -0.1] };
  function silindirCoz(r, h, dr, dh) {
    const kabuk = 2 * r * h * dr;
    const kapak = r * r * dh;
    const V0 = r * r * h;
    return { kabuk, kapak, dV: kabuk + kapak, V0, gercek: (r + dr) ** 2 * (h + dh) - V0 }; // hepsi π'nin katı
  }
  V.reg.silindirDif = function (host) {
    const c = A.kart(host, 'Silindir hacminde kabuk ve kapak');
    let k = 's710';
    let [, r, h, dr, dh] = SIL[k];
    A.secim(c, 'Problem', Object.entries(SIL).map(([n, q]) => [n, q[0]]), k, (n) => {
      k = n;
      [, r, h, dr, dh] = SIL[n];
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.6, merkez: [0, 0, 1.5], eksen: null, bakis: [30, 18], enCok: 360 });
    const kay = satir(c, 'ak-kaylar');
    // adımlar r ve h'nin yüzdesi olarak kayar; böylece üç problemde de aynı ölçek
    const Kr = A.kaydir(kay, 'dr (yarıçaptaki değişim)', { min: -50, max: 50, step: 1, val: 0, yaz: () => say(dr, 4) }, (v) => ((dr = +((r * v) / 1000).toFixed(6)), Kr.set(v), ciz('r')));
    const Kh = A.kaydir(kay, 'dh (yükseklikteki değişim)', { min: -50, max: 50, step: 1, val: 0, yaz: () => say(dh, 4) }, (v) => ((dh = +((h * v) / 1000).toFixed(6)), Kh.set(v), ciz('h')));
    const b = satir(c);
    A.dugme(b, 'Sorudaki değerlere dön', () => {
      [, r, h, dr, dh] = SIL[k];
      kur();
      ciz();
    });
    A.dugme(b, 'dV = 0 yapan dh\'yi bul', () => {
      dh = +((-2 * h * dr) / r).toFixed(6);
      if (Math.abs(dh / h) > 0.05) {
        dr = +(0.02 * r * Math.sign(dr || 1)).toFixed(6);
        dh = +((-2 * h * dr) / r).toFixed(6);
      }
      kur();
      ciz('sifir');
    }, 'primary-soft');
    function kur() {
      Kr.set(Math.round((1000 * dr) / r));
      Kh.set(Math.round((1000 * dh) / h));
    }
    function ciz(ne) {
      const z = silindirCoz(r, h, dr, dh);
      // resim temsilî: r = 1, h = 3 boyunda; iki yüzde de 12 kat büyütülür
      const R0 = 1;
      const H0 = 3;
      const R1 = R0 * (1 + sikis((12 * dr) / r, -0.6, 0.6));
      const H1 = H0 * (1 + sikis((12 * dh) / h, -0.6, 0.6));
      const N = 28;
      const cem = (R, H) => Array.from({ length: N }, (_, i) => [R * Math.cos((2 * Math.PI * i) / N), R * Math.sin((2 * Math.PI * i) / N), H]);
      const sil = (R, H, renk, don) => {
        const alt = cem(R, 0);
        const ust = cem(R, H);
        return [...alt.map((q, i) => ({ t: 'cokgen', renk, donuk: don, p: [q, alt[(i + 1) % N], ust[(i + 1) % N], ust[i]] })), { t: 'cizgi', renk, p: alt, kapali: true, ince: true }, { t: 'cizgi', renk, p: ust, kapali: true }, ...[0, 7, 14, 21].map((i) => ({ t: 'cizgi', renk, ince: true, p: [alt[i], ust[i]] }))];
      };
      S.ciz([...sil(R0, H0, 'mavi', 0.13), ...sil(R1, H1, 'turuncu', 0.07), { t: 'cokgen', renk: 'yesil', donuk: 0.28, p: cem(R1, H1) }, { t: 'etiket', p: [0, -R0, 0.1], ad: 'eski', renk: 'mavi', yon: [-1, 0.6] }, dr || dh ? { t: 'etiket', p: [0, R1, H1], ad: 'yeni', renk: 'turuncu', yon: [1, -0.6] } : null]);
      S.aciklama('Eski ve yeni silindir, değişimler büyütülerek çizilmiştir');
      const en = Math.max(Math.abs(z.kabuk), Math.abs(z.kapak), Math.abs(z.dV), Math.abs(z.gercek), 1e-9);
      const p = (x) => say(x, 4) + 'π';
      const yz = (x) => (x < 0 ? '−%' : '%') + say(Math.abs(100 * x), 2);
      const cls = (x) => (x < 0 ? 'eksi' : 'arti');
      let y = `<p class="ak-h">r = ${say(r)}, h = ${say(h)}<br>kabuk: 2π·${say(r)}·${say(h)}·${par4(dr)} = <b>${p(z.kabuk)}</b><br>kapak: π·${say(r)}²·${par4(dh)} = <b>${p(z.kapak)}</b><br>dV = ${p(z.kabuk)} ${isa(z.kapak, 4)}π = <b>${p(z.dV)}</b></p>`;
      y += cubuk([['kabuk', z.kabuk, cls(z.kabuk), p(z.kabuk)], ['kapak', z.kapak, cls(z.kapak), p(z.kapak)], ['dV', z.dV, 'en ' + cls(z.dV), p(z.dV)], ['gerçek ΔV', z.gercek, 'ger', p(z.gercek)]], en);
      const a1 = Math.abs(z.kabuk);
      const a2 = Math.abs(z.kapak);
      const es = Math.abs(a1 - a2) < 1e-9;
      if (!dr && !dh) y += '<p>Hiçbir şey değişmedi.</p>';
      else if (Math.abs(z.dV) < 1e-9) y += `<p><b>dV = 0.</b> Kabuktan gelen kapaktan gideni tam karşıladı. Yine de gerçek ΔV tam sıfır değil: diferansiyel yaklaşıktır.</p>`;
      else y += `<p>${es ? 'Kabuk ve kapak eşit büyüklükte.' : a1 > a2 ? '<b>Kabuk baskın</b>, hacmi yarıçap belirliyor.' : '<b>Kapak baskın</b>, hacmi yükseklik belirliyor.'} Hacim ${z.dV > 0 ? 'artıyor' : 'azalıyor'}.</p>`;
      y += `<p class="ak-not">Yüzdeyle: 2·(${yz(dr / r)}) + (${yz(dh / h)}) = <b>${yz(z.dV / z.V0)}</b>. Yarıçapın yüzdesi 2 ile çarpılır, çünkü formülde r'nin <b>karesi</b> var.${ne === 'r' ? ' dr\'yi değiştirince yalnız kabuk çubuğu oynadı.' : ne === 'h' ? ' dh\'yi değiştirince yalnız kapak çubuğu oynadı.' : ''}</p>`;
      y += '<p class="k7-kucuk">Mavi eski, turuncu yeni silindir, yeşil yeni kapak. İki değişim de 12 kat büyütülerek çizildi, silindirin oranı temsilîdir.</p>';
      sag.innerHTML = y;
    }
    function par4(x) {
      return x < 0 ? '(' + say(x, 4) + ')' : say(x, 4);
    }
    kur();
    ciz();
  };

  V.k7 = { YUZ, POL, YAK, HATA, SIL, turev, yolla, pol, hataCoz, hataKareler, enBuyukHata, silindirCoz };
})();

/* Konu 8 arayüzleri: agacYurut, katkiToplami, dalSec, adimlar (euler | kapali), kapaliEgim */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, par } = A;
  // M("z_x = {∂z|∂x}"): üs, alt indis ve {pay|payda} kesirleri
  const M = (s) => A.m(s.replace(/ {2,}/g, ' &ensp;')).replace(/\{([^{}|]*)\|([^{}|]*)\}/g, '<span class="k8-f"><span>$1</span><span>$2</span></span>');
  const duz = (d) => d.replace('|', '/');
  const isa = (x, n) => (x < 0 ? '− ' + say(-x, n) : '+ ' + say(x, n));
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  // F_x gibi alt indisli düğme yazısı
  const dugmeM = (ust, t, fn, cls) => {
    const b = A.dugme(ust, t, fn, cls);
    b.innerHTML = M(V.esc(t));
  };
  // tam sayı ya da iki basamakta biten sonuçta =, yuvarlanmışta ≈
  const es = (v, n) => (Math.abs(v * 10 ** (n || 2) - Math.round(v * 10 ** (n || 2))) < 1e-7 ? '= ' : '≈ ') + say(v, n);
  const okuma = function () {
    return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
  };

  // ================================================================ ağaç çizimi
  // q.ara = [{ad, d:'∂z|∂x', yap:[{ad, d:'∂x|∂u'}]}]; yap boşsa ara harf aynı zamanda yapraktır (kapalı fonksiyon)
  // dal kimliği: "0" üst dal, "0-1" o harfin ikinci alt dalı
  const dallar = (q) => q.ara.flatMap((a, i) => [String(i), ...(a.yap || []).map((_, j) => i + '-' + j)]);
  // h ile biten yollar: her yol bir dal listesi
  const yollar = (q, h) =>
    q.ara.flatMap((a, i) => ((a.yap || []).length ? a.yap.flatMap((y, j) => (y.ad === h ? [[String(i), i + '-' + j]] : [])) : a.ad === h ? [[String(i)]] : []));
  const dalBul = (q, k) => {
    const [i, j] = k.split('-');
    return j == null ? q.ara[i] : q.ara[i].yap[j];
  };
  function agacSvg(q, dar, o) {
    const W = dar ? 340 : 640;
    const kat2 = q.ara.some((a) => (a.yap || []).length);
    const Y = [24, dar ? 104 : 112, dar ? 200 : 214];
    const n = q.ara.length;
    const g = W / n;
    const kx = W / 2;
    const ax = q.ara.map((_, i) => (n === 1 ? kx : g * (i + 0.5)));
    let D = '';
    let N = '';
    const dal = (k, x1, y1, x2, y2, d, yan, yer) => {
      const s = o.sinif(k);
      const u = Math.hypot(x2 - x1, y2 - y1); // etiket dalın dışına, dal boyuna dik yönde itilir
      const it = dar ? 10 : 12;
      const tx = x1 + (x2 - x1) * yer + (yan * it * Math.abs(y2 - y1)) / u;
      const ty = y1 + (y2 - y1) * yer - (it * Math.abs(x2 - x1)) / u * (Math.sign(x2 - x1) === yan ? 1 : 0);
      const c = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text x="${tx}" y="${ty}" text-anchor="${yan < 0 ? 'end' : 'start'}"${dar ? ' style="font-size:11.5px"' : ''}>${duz(d)}</text>`;
      D += o.sec
        ? `<g class="dal sec ${s}" data-d="${k}" tabindex="0" role="button" aria-pressed="${s !== ''}" aria-label="${duz(d)} dalı"><line class="vur" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${c}</g>`
        : `<g class="dal ${s}">${c}</g>`;
    };
    const dug = (x, y, t, s) => (N += `<g class="dug ${s || ''}"><circle cx="${x}" cy="${y}" r="${dar ? 13 : 16}"/><text x="${x}" y="${y}">${t}</text></g>`);
    q.ara.forEach((a, i) => {
      const yan = ax[i] < kx - 1 ? -1 : 1;
      dal(String(i), kx, Y[0], ax[i], Y[1], a.d, n === 1 ? -1 : yan, n === 3 && i === 1 ? 0.6 : 0.52);
      const yp = a.yap || [];
      const ac = yp.length === 1 ? 0 : dar ? 27 : Math.min(52, g / 4);
      yp.forEach((y, j) => {
        const x = ax[i] + (yp.length === 1 ? 0 : j ? ac : -ac) * (n === 1 ? 2 : 1);
        dal(i + '-' + j, ax[i], Y[1], x, Y[2], y.d, yp.length === 1 ? yan : j ? 1 : -1, 0.52);
        dug(x, Y[2], y.ad, o.hedef ? (y.ad === o.hedef ? 'hed' : 'sol') : '');
      });
      dug(ax[i], Y[1], a.ad, !yp.length && o.hedef ? (a.ad === o.hedef ? 'hed' : 'sol') : '');
    });
    dug(kx, Y[0], q.kok);
    return `<svg class="k8-ag" viewBox="0 0 ${W} ${kat2 ? Y[2] + 22 : Y[1] + 22}" role="${o.sec ? 'group' : 'img'}" aria-label="${q.kok} için ağaç diyagramı">${D}${N}</svg>`;
  }

  // ================================================================ 1) ağacı dal dal yürüt
  const YUR = {
    s81: {
      ad: 'Durum 1 (Soru 8.1)', kok: 'z', tanim: 'z = {1|x^2 + y^2},  x = cos 2t,  y = sin 2t',
      ara: [
        { ad: 'x', d: '∂z|∂x', v: '−2x', n: 'z, x ve y\'ye bağlı: kıvrık ∂. Türev {−2x|(x^2+y^2)^2}. Çember üzerinde x^2+y^2 = 1 olduğu için −2x kalır.', yap: [{ ad: 't', d: 'dx|dt', v: '−2 sin 2t', n: 'x yalnız t\'ye bağlı: düz d. İçteki 2t\'nin türevi 2 çarpan olarak geldi.' }] },
        { ad: 'y', d: '∂z|∂y', v: '−2y', n: 'Aynı kesrin y\'li hâli: {−2y|(x^2+y^2)^2}, payda yine 1.', yap: [{ ad: 't', d: 'dy|dt', v: '2 cos 2t', n: 'sin 2t\'nin türevi cos 2t, içteki 2 çarpan.' }] },
      ],
      son: { t: [['4x sin 2t − 4y cos 2t', 'sayıları çarp'], ['4 cos 2t sin 2t − 4 sin 2t cos 2t', 'x ve y yerine t\'li hâllerini yaz'], ['0', 'iki terim aynı büyüklükte, işaretleri ters']] },
      kon: { t: 'z = {1|cos^2 2t + sin^2 2t} = 1, sabit. Türevi 0.' },
    },
    ek2: {
      ad: 'Durum 2 (Ek 2)', kok: 'w', tanim: 'w = x^2 + y^2 + z^2,  x = cos t,  y = sin t,  z = t',
      ara: [
        { ad: 'x', d: '∂w|∂x', v: '2x', n: 'y ve z sabit.', yap: [{ ad: 't', d: 'dx|dt', v: '−sin t', n: 'cos t\'nin türevi.' }] },
        { ad: 'y', d: '∂w|∂y', v: '2y', n: 'x ve z sabit.', yap: [{ ad: 't', d: 'dy|dt', v: 'cos t', n: 'sin t\'nin türevi.' }] },
        { ad: 'z', d: '∂w|∂z', v: '2z', n: 'x ve y sabit.', yap: [{ ad: 't', d: 'dz|dt', v: '1', n: 'z = t, türevi 1.' }] },
      ],
      son: { t: [['−2 cos t sin t + 2 sin t cos t + 2t', 'x, y, z yerine t\'li hâllerini yaz'], ['2t', 'ilk iki terim götürdü']] },
      kon: { t: 'w = cos^2 t + sin^2 t + t^2 = 1 + t^2. Türevi 2t.' },
    },
    s84: {
      ad: 'İki ara, iki bağımsız (Soru 8.4)', kok: 'z', tanim: 'z = ln(x^2 + y^2),  x = e^v cos u,  y = e^v sin u',
      ara: [
        { ad: 'x', d: '∂z|∂x', v: '{2x|e^{2v}}', n: 'Türev {2x|x^2 + y^2}. Payda: x^2+y^2 = e^{2v}(cos^2 u + sin^2 u) = e^{2v}.', yap: [
          { ad: 'u', d: '∂x|∂u', v: '−e^v sin u', n: 'v sabit, e^v sayı gibi durur. cos u → −sin u.' },
          { ad: 'v', d: '∂x|∂v', v: 'e^v cos u', n: 'u sabit, cos u sayı gibi durur. e^v → e^v.' }] },
        { ad: 'y', d: '∂z|∂y', v: '{2y|e^{2v}}', n: 'Payda aynı, pay bu kez 2y.', yap: [
          { ad: 'u', d: '∂y|∂u', v: 'e^v cos u', n: 'v sabit. sin u → cos u.' },
          { ad: 'v', d: '∂y|∂v', v: 'e^v sin u', n: 'u sabit. e^v → e^v.' }] },
      ],
      son: {
        u: [['{−2e^{2v} sin u cos u + 2e^{2v} sin u cos u|e^{2v}}', 'x = e^v cos u, y = e^v sin u yaz'], ['0', 'pay 0']],
        v: [['{2e^{2v} cos^2 u + 2e^{2v} sin^2 u|e^{2v}}', 'x = e^v cos u, y = e^v sin u yaz'], ['2', 'cos^2 u + sin^2 u = 1, e^{2v} sadeleşti']],
      },
      kon: { u: 'z = ln(e^{2v}) = 2v. İçinde u yok, türev 0.', v: 'z = ln(e^{2v}) = 2v. v\'ye göre türev 2.' },
    },
    s85: {
      ad: 'Durum 3 (Soru 8.5)', kok: 's', tanim: 's = ln(x^2 + y^2 + z^2),  x = u − v,  y = u + v,  z = 2√(uv)',
      ara: [
        { ad: 'x', d: '∂s|∂x', v: '{2x|2(u+v)^2}', n: 'Türev {2x|x^2+y^2+z^2} ve payda x^2+y^2+z^2 = 2(u+v)^2.', yap: [{ ad: 'u', d: '∂x|∂u', v: '1', n: 'x = u − v, v sabit.' }, { ad: 'v', d: '∂x|∂v', v: '−1', n: 'x = u − v, u sabit. Eksiyi kaybetme.' }] },
        { ad: 'y', d: '∂s|∂y', v: '{2y|2(u+v)^2}', n: 'Aynı payda.', yap: [{ ad: 'u', d: '∂y|∂u', v: '1', n: 'y = u + v, v sabit.' }, { ad: 'v', d: '∂y|∂v', v: '1', n: 'y = u + v, u sabit.' }] },
        { ad: 'z', d: '∂s|∂z', v: '{2z|2(u+v)^2}', n: 'Aynı payda.', yap: [{ ad: 'u', d: '∂z|∂u', v: '{v|√(uv)}', n: 'Kökün türevi: 2·{v|2√(uv)}. v sabit.' }, { ad: 'v', d: '∂z|∂v', v: '{u|√(uv)}', n: 'Kökün türevi: 2·{u|2√(uv)}. u sabit.' }] },
      ],
      son: {
        u: [['{2(u−v) + 2(u+v) + 4v|2(u+v)^2}', 'x, y, z yerine yaz, √(uv) sadeleşir'], ['{4(u+v)|2(u+v)^2}', 'payı topla'], ['{2|u+v}', 'bir (u+v) sadeleşti']],
        v: [['{−2(u−v) + 2(u+v) + 4u|2(u+v)^2}', 'x, y, z yerine yaz, √(uv) sadeleşir'], ['{4(u+v)|2(u+v)^2}', 'payı topla'], ['{2|u+v}', 'bir (u+v) sadeleşti']],
      },
      kon: { u: 's = ln 2 + 2 ln(u+v). u\'ya göre türev {2|u+v}.', v: 's = ln 2 + 2 ln(u+v). v\'ye göre türev {2|u+v}.' },
    },
    s86: {
      ad: 'Durum 4 (Soru 8.6)', kok: 'y', tanim: 'y = sin x,  x = u^2v',
      ara: [
        { ad: 'x', d: 'dy|dx', v: 'cos x', n: 'y\'den aşağı tek dal iniyor: düz d.', yap: [{ ad: 'u', d: '∂x|∂u', v: '2uv', n: 'x\'ten iki dal iniyor: kıvrık ∂. v sabit.' }, { ad: 'v', d: '∂x|∂v', v: 'u^2', n: 'u sabit.' }] },
      ],
      son: { u: [['cos(u^2v) · 2uv', 'x yerine u^2v yaz']], v: [['cos(u^2v) · u^2', 'x yerine u^2v yaz']] },
      kon: { u: 'y = sin(u^2v) yazıp u\'ya göre türev alınca da aynısı çıkar.', v: 'y = sin(u^2v) yazıp v\'ye göre türev alınca da aynısı çıkar.' },
    },
  };
  const hedefler = (q) => [...new Set(q.ara.flatMap((a) => a.yap.map((y) => y.ad)))];
  const turevAdi = (q, h) => (hedefler(q).length > 1 ? `∂${q.kok}|∂${h}` : `d${q.kok}|d${h}`);
  function yurKareler(q, h) {
    const Yl = yollar(q, h);
    const f = [];
    const k = Yl.length;
    const son = q.son[h];
    const ad = `{${turevAdi(q, h)}}`;
    const obur = hedefler(q).filter((x) => x !== h);
    f.push({ msg: M(`<b>Çiz.</b> En üstte ${q.kok}, altında ara değişkenler, en altta bağımsız değişkenler. Aradığımız: ${ad}`), n: 0, sad: 0 });
    f.push({ msg: M(`<b>İşaretle.</b> ${h} ile biten ${k} yaprak var, demek ki formülde ${k} terim olacak.${obur.length ? ` ${obur[0]} ile biten dallar kullanılmaz, çünkü ${obur[0]} sabit tutuluyor.` : ''}`), n: 0, sad: 0, isaret: 1 });
    Yl.forEach((y, i) => {
      const a = dalBul(q, y[0]);
      const b = dalBul(q, y[1]);
      f.push({ msg: M(`<b>${i + 1}. yol, üst dal:</b> {${a.d}} = ${a.v}. ${a.n}`), n: 2 * i + 1, sad: 0, isaret: 1 });
      f.push({ msg: M(`<b>${i + 1}. yol, alt dal:</b> {${b.d}} = ${b.v}. ${b.n} Aynı yolun iki dalı <b>çarpılır</b>.${i < k - 1 ? '' : k > 1 ? ' Bütün yollar bitti, terimler <b>toplanır</b>.' : ' Başka yol yok, toplama da yok.'}`), n: 2 * i + 2, sad: 0, isaret: 1 });
    });
    son.forEach(([s, n], i) => f.push({ msg: M(`<b>${i === son.length - 1 ? 'Sonuç' : 'Sadeleştir'}.</b> ${n}: ${s}`), n: 2 * k, sad: i + 1, isaret: 1 }));
    f.push({ msg: M(`<b>Kontrol (yerine koyarak).</b> ${q.kon[h]}`), n: 2 * k, sad: son.length, isaret: 1 });
    return f;
  }
  const parla = (v) => (/^[−-]|[+]| − /.test(v) && !v.startsWith('{') ? `(${v})` : v);
  V.reg.agacYurut = function (host) {
    let h = 't';
    let sec = null;
    const P = new V.Player(host, {
      views: Object.entries(YUR).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = YUR[P.view];
        const Yl = yollar(q, h);
        const sira = Yl.flat();
        const dar = P.stage.clientWidth < 520;
        const sinif = (d) => {
          const i = sira.indexOf(d);
          if (!f.isaret) return '';
          if (i < 0) return 'sol';
          return i === f.n - 1 && !f.sad ? 'on' : i < f.n ? 'gec' : '';
        };
        const carpan = (i, c) => (i < f.n ? `<span class="${i === f.n - 1 && !f.sad ? 'yeni' : ''}">${M(c)}</span>` : '<span class="bos">?</span>');
        const terim = (fn) => Yl.map((y, i) => y.map((d, j) => carpan(2 * i + j, fn(dalBul(q, d)))).join(' · ')).join(' + ');
        let r = '';
        if (f.isaret) {
          r = `<div>${M(`{${turevAdi(q, h)}}`)} = ${terim((d) => `{${d.d}}`)}</div><div>= ${terim((d) => parla(d.v))}</div>`;
          q.son[h].slice(0, f.sad).forEach(([s, n], i) => (r += `<div class="${i === q.son[h].length - 1 ? 'son' : ''}">= ${M(s)} <small>${M(n)}</small></div>`));
        }
        P.stage.innerHTML = `<p class="k8-tanim">${M(q.tanim)}</p>${agacSvg(q, dar, { sinif, hedef: f.isaret ? h : '' })}${r ? `<div class="k8-fr">${r}</div>` : ''}`;
      },
    });
    P.card.classList.add('ak');
    P.card.querySelector('.viz-seg').style.flexWrap = 'wrap';
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const kur = () => P.load(yurKareler(YUR[P.view], h));
    const r = el('div', 'viz-row');
    const eski = P.setView;
    const hedefKur = () => {
      const H = hedefler(YUR[P.view]);
      if (!H.includes(h)) h = H[0];
      r.innerHTML = '';
      if (H.length < 2) return void (r.innerHTML = `<span class="viz-hint">Tek bağımsız değişken var, tek türev sorulur: ${duz(turevAdi(YUR[P.view], h))}.</span>`);
      r.append(el('span', 'viz-lbl', 'İstenen'));
      sec = A.secim(r, 'İstenen türev', H.map((x) => [x, duz(turevAdi(YUR[P.view], x))]), h, (x) => {
        h = x;
        kur();
      });
    };
    P.setView = (k) => {
      eski(k);
      hedefKur();
      kur();
    };
    P.ops.append(r);
    hedefKur();
    kur();
    window.addEventListener('resize', () => P.show(0));
  };

  // ================================================================ 2) iki katkının toplamı
  const YOLK = {
    cember: { ad: 'Soru 8.2: çember', t: 'x = cos t + sin t, y = cos t − sin t', f: (t) => [Math.cos(t) + Math.sin(t), Math.cos(t) - Math.sin(t)], g: (t) => [Math.cos(t) - Math.sin(t), -Math.sin(t) - Math.cos(t)] },
    elips: { ad: 'Elips', t: 'x = 2 cos t, y = sin t', f: (t) => [2 * Math.cos(t), Math.sin(t)], g: (t) => [-2 * Math.sin(t), Math.cos(t)] },
    dogru: { ad: 'Yatay doğru', t: 'x = t/2 − 1,5, y = 1', f: (t) => [t / 2 - 1.5, 1], g: () => [0.5, 0] },
  };
  const katki = (q, t) => {
    const [x, y] = q.f(t);
    const [a, b] = q.g(t);
    return { x, y, a, b, k1: 2 * x * a, k2: 2 * y * b, top: 2 * x * a + 2 * y * b, z: x * x + y * y };
  };
  V.reg.katkiToplami = function (host) {
    const c = A.kart(host, 'z = x² + y² için iki yoldan gelen katkı');
    let k = 'cember';
    let t = Math.PI / 6;
    const ust = satir(c, 'k8-ust');
    A.secim(ust, 'Yol', Object.entries(YOLK).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-2.7, 2.7], y: [-2.3, 2.3], enCok: 380 });
    const kay = satir(c, 'ak-kaylar k8-tek');
    const K = A.kaydir(kay, 't (parametre)', { min: 0, max: 6.28, step: 0.01, val: t }, (v) => {
      t = v;
      ciz();
    });
    const r = satir(c);
    const git = (v) => () => {
      t = v;
      K.set(v);
      ciz();
    };
    A.dugme(r, 't = 0', git(0));
    A.dugme(r, 't = π/6', git(Math.PI / 6));
    A.dugme(r, 't = π/4', git(Math.PI / 4), 'primary-soft');
    A.dugme(r, 't = π/2', git(Math.PI / 2));
    A.dugme(r, 't = 3', git(3));
    const cub = (cls, ad, v) => {
      const g = Math.min(50, (Math.abs(v) / 4.2) * 50);
      return `<div class="${cls}"><span>${ad}</span><i><u style="width:${g}%;left:${v < 0 ? 50 - g : 50}%"></u></i><b>${say(v)}</b></div>`;
    };
    function ciz() {
      const q = YOLK[k];
      const s = katki(q, t);
      const O = 0.6;
      const cem = (R, renk, ince) => ({ t: 'egri', f: (a) => [R * Math.cos(a), R * Math.sin(a)], s: [0, 2 * Math.PI], n: 90, renk, ince, kesik: true });
      D.ciz([
        cem(1, 'gri', true),
        cem(Math.sqrt(2), 'gri', true),
        cem(2, 'gri', true),
        { t: 'egri', f: q.f, s: [0, 2 * Math.PI], n: 120, renk: 'mavi' },
        Math.abs(s.a) > 0.04 ? { t: 'vektor', a: [s.x, s.y], u: [O * s.a, 0], renk: 'turuncu', ad: "x'" } : null,
        Math.abs(s.b) > 0.04 ? { t: 'vektor', a: [s.x, s.y], u: [0, O * s.b], renk: 'yesil', ad: "y'" } : null,
        { t: 'nokta', p: [s.x, s.y], renk: 'kirmizi', r: 6 },
      ]);
      D.aciklama(`Nokta (${say(s.x)}; ${say(s.y)}), dz/dt = ${say(s.top)}`);
      const yon = (v, ad) => (Math.abs(v) < 0.005 ? `${ad} yolundan şu an katkı yok` : `${ad} yolu z'yi ${v > 0 ? 'artırıyor' : 'azaltıyor'}`);
      let y;
      const e = Math.abs(s.top) < 0.005;
      if (k === 'cember') y = 'Nokta yarıçapı √2 olan kesikli çemberin üstünden hiç ayrılmıyor. Orada z hep 2. Bu yüzden iki katkı <b>her t için</b> eşit ve ters işaretli.';
      else if (k === 'elips') y = e ? 'Bu anda iki katkı da 0: nokta elipsin tepe noktasında. Orijine uzaklık bir an için ne artıyor ne azalıyor.' : `Elips, kesikli çemberleri keserek geçiyor. Şu anda nokta orijine ${s.top > 0 ? 'uzaklaşan' : 'yaklaşan'} yönde gidiyor, z ${s.top > 0 ? 'artıyor' : 'azalıyor'}.`;
      else y = "y sabit olduğu için y' = 0. Yeşil yol tamamen kapandı, yalnız x yolu kaldı.";
      sag.innerHTML =
        `<p class="ak-h">${q.t}<br>t = ${say(t)} &nbsp; nokta (${say(s.x)}; ${say(s.y)}) &nbsp; z = ${say(s.z)}</p>` +
        `<div class="k8-cubuk">${cub('tur', M("z_x·x'"), s.k1)}${cub('yes', M("z_y·y'"), s.k2)}${cub('mav', 'toplam', s.top)}</div>` +
        `<p class="ak-h">${M("z_x·x' = 2x·x'")} = 2·${par(s.x)}·${par(s.a)} ≈ ${say(s.k1)}<br>${M("z_y·y' = 2y·y'")} = 2·${par(s.y)}·${par(s.b)} ≈ ${say(s.k2)}<br><b>${M('{dz|dt}')} ≈ ${say(s.k1)} ${isa(s.k2)} = ${say(s.top)}</b></p>` +
        `<p>${yon(s.k1, 'x')}, ${yon(s.k2, 'y')}. ${y}</p><p class="ak-not">Kesikli çemberlerin üzerinde z sabittir (z = 1, 2, 4). Hız okları 0,6 ölçeğinde çizildi.</p>`;
    }
    ciz();
  };

  // ================================================================ 3) dalları kendin seç
  const uv = (h) => [{ ad: 'u', d: `∂${h}|∂u` }, { ad: 'v', d: `∂${h}|∂v` }];
  const SORU = [
    { m: 'z = f(x, y), x = x(t), y = y(t)', kok: 'z', h: 't', ist: 'dz|dt', ara: [{ ad: 'x', d: '∂z|∂x', yap: [{ ad: 't', d: 'dx|dt' }] }, { ad: 'y', d: '∂z|∂y', yap: [{ ad: 't', d: 'dy|dt' }] }], son: 'Her dal kullanıldı, çünkü en altta yalnız t var.' },
    { m: 'z = f(x, y), x = x(u, v), y = y(u, v)', kok: 'z', h: 'v', ist: '∂z|∂v', ara: [{ ad: 'x', d: '∂z|∂x', yap: uv('x') }, { ad: 'y', d: '∂z|∂y', yap: uv('y') }], son: 'Üst dallar ∂z/∂u ile aynı, yalnız alt dallar değişti.' },
    { m: 'y = f(x), x = g(u, v)', kok: 'y', h: 'u', ist: '∂y|∂u', ara: [{ ad: 'x', d: 'dy|dx', yap: uv('x') }], son: 'Tek ara değişken, tek yol. Toplama yok.' },
    { m: 'w = f(x, y, z), her biri u ve v\'ye bağlı', kok: 'w', h: 'u', ist: '∂w|∂u', ara: ['x', 'y', 'z'].map((a) => ({ ad: a, d: '∂w|∂' + a, yap: uv(a) })), son: 'Üç ara değişken, üç terim.' },
    { m: 'z = f(x, y), x = x(u, v), y = y(v)', kok: 'z', h: 'u', ist: '∂z|∂u', ara: [{ ad: 'x', d: '∂z|∂x', yap: uv('x') }, { ad: 'y', d: '∂z|∂y', yap: [{ ad: 'v', d: 'dy|dv' }] }], son: 'y, u\'ya bağlı değil. İki ara değişken olduğu hâlde tek terim çıktı: saymadan önce ağaca bak.' },
    { m: 'F(x, y, z) = 0, z = z(x, y)', kok: 'F', h: 'x', ist: '∂F|∂x', ek: ' = 0', ara: [{ ad: 'x', d: 'F_x' }, { ad: 'y', d: 'F_y' }, { ad: 'z', d: 'F_z', yap: [{ ad: 'x', d: '∂z|∂x' }, { ad: 'y', d: '∂z|∂y' }] }], son: 'F_x + F_z·z_x = 0. Buradan z_x = −{F_x|F_z}. Kapalı türev formülü bu ağaçtan çıkar.' },
  ];
  function dalDenetle(q, S) {
    const Yl = yollar(q, q.h);
    const ger = new Set(Yl.flat());
    const fazla = [...S].filter((d) => !ger.has(d));
    const eksik = [...ger].filter((d) => !S.has(d));
    return { fazla, eksik, tamam: !fazla.length && !eksik.length, terim: Yl.length };
  }
  const YON = { x: "x'e", y: "y'ye", z: "z'ye", u: "u'ya", v: "v'ye", t: "t'ye" };
  const CIK = { x: "x'ten", y: "y'den", z: "z'den" };
  const kes = (d) => (d.includes('|') ? `{${d}}` : d);
  V.reg.dalSec = function (host) {
    const c = A.kart(host, 'Ağaçta doğru dalları seç');
    let n = 0;
    let S = new Set();
    let bak = null;
    const bitti = new Set();
    const ust = satir(c, 'k8-ust');
    const sec = A.secim(ust, 'Soru', SORU.map((_, i) => [String(i), String(i + 1)]), '0', (i) => ac(+i));
    const bas = el('div');
    const sah = el('div', 'viz-stage ak-sahne');
    sah.style.marginTop = '10px';
    const msg = A.canli();
    msg.style.marginTop = '10px';
    c.append(bas, sah, msg);
    const r = satir(c);
    A.dugme(r, 'Kontrol et', () => {
      bak = dalDenetle(SORU[n], S);
      if (bak.tamam) bitti.add(n);
      ciz();
      yaz();
    }, 'primary');
    A.dugme(r, 'Temizle', () => ac(n));
    A.dugme(r, 'Doğrusunu göster', () => {
      S = new Set(yollar(SORU[n], SORU[n].h).flat());
      bak = dalDenetle(SORU[n], S);
      ciz();
      yaz('goster');
    });
    A.dugme(r, 'Sonraki soru', () => {
      const i = (n + 1) % SORU.length;
      sec(String(i));
      ac(i);
    }, 'primary-soft');
    const formul = (q) => {
      const T = [];
      q.ara.forEach((a, i) => {
        const yp = (a.yap || []).map((y, j) => [i + '-' + j, y]).filter(([d]) => S.has(d));
        const u = S.has(String(i));
        if (!(a.yap || []).length) return u && T.push(kes(a.d));
        if (!yp.length) return u && T.push(kes(a.d) + ' · <span class="bos">?</span>');
        yp.forEach(([, y]) => T.push((u ? kes(a.d) : '<span class="bos">?</span>') + ' · ' + kes(y.d)));
      });
      return T.length ? T.join(' + ') : '<span class="bos">dal seç</span>';
    };
    function ciz(odak) {
      const q = SORU[n];
      const dar = sah.clientWidth < 520;
      bas.innerHTML = `<p class="k8-tanim"><b>Soru ${n + 1}.</b> ${q.m}. İstenen: ${M(kes(q.ist))} &nbsp;<span class="viz-hint">Doğru çözülen: ${bitti.size} / ${SORU.length}</span></p>`;
      sah.innerHTML =
        agacSvg(q, dar, { sec: true, hedef: q.h, sinif: (d) => (!S.has(d) ? '' : bak && bak.fazla.includes(d) ? 'kotu' : bak ? 'gec' : 'on') }).replace(/>F_(\w)</g, '>F<tspan dy="4" font-size="10">$1</tspan><') +
        `<div class="k8-fr"><div>${M(`${kes(q.ist)} = ${formul(q)}${q.ek || ''}`)}</div></div>`;
      if (odak) sah.querySelector(`[data-d="${odak}"]`).focus();
    }
    const cevir = (d) => {
      S.has(d) ? S.delete(d) : S.add(d);
      bak = null;
      ciz(d);
      const q = SORU[n];
      const b = dalBul(q, d);
      const alt = d.includes('-') || !(b.yap || []).length;
      msg.innerHTML = S.has(d)
        ? `<p>${M(kes(b.d))} seçildi. ${alt ? `Bu dal ${b.ad} harfinde bitiyor.` : `Bu dal ${b.ad} ara değişkenine iniyor. Yolu tamamlamak için ${CIK[b.ad]} aşağı bir dal daha gerekir.`}</p>`
        : `<p>${M(kes(b.d))} bırakıldı.</p>`;
    };
    sah.addEventListener('click', (e) => {
      const g = e.target.closest('[data-d]');
      if (g) cevir(g.dataset.d);
    });
    sah.addEventListener('keydown', (e) => {
      const g = e.target.closest('[data-d]');
      if (g && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        cevir(g.dataset.d);
      }
    });
    function yaz(ne) {
      const q = SORU[n];
      if (!S.size) return void (msg.innerHTML = '<p>Hiç dal seçmedin. Tepeden başla, istenen harfe inen yolu izle. Dallara tıkla ya da Tab ile gelip Enter\'a bas.</p>');
      if (bak.tamam) {
        msg.innerHTML = `<p class="ak-hukum iyi">${ne ? 'Doğru yollar' : 'Doğru'}: ${bak.terim} yol, ${bak.terim} terim</p><p>${M(q.son)}</p>`;
        return;
      }
      const L = [];
      bak.fazla.forEach((d) => {
        const b = dalBul(q, d);
        const ad = M(kes(b.d));
        if (d.includes('-') || !(b.yap || []).length) L.push(`${ad} fazla. Bu dal ${b.ad} ile bitiyor. ${YON[q.h]} göre türevde ${b.ad} <b>sabittir</b>, oradan değişim gelmez.`);
        else L.push(`${ad} fazla. ${CIK[b.ad]} ${YON[q.h]} inen dal yok: ${b.ad}, ${YON[q.h]} bağlı değil.`);
      });
      bak.eksik.forEach((d) => {
        const b = dalBul(q, d);
        const i = d.split('-')[0];
        const es = d.includes('-') ? S.has(i) : (b.yap || []).some((_, j) => S.has(i + '-' + j));
        L.push(es ? `Yarım yol: ${M(kes(b.d))} eksik. Bir yolda tepeden yaprağa kadar bütün dallar çarpılır.` : d.includes('-') ? '' : `${q.ara[i].ad} üzerinden geçen yol hiç alınmadı.`);
      });
      msg.innerHTML = `<p class="ak-hukum ko">Henüz değil</p><ul>${L.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>`;
    }
    function ac(i) {
      n = i;
      S = new Set();
      bak = null;
      ciz();
      msg.innerHTML = `<p>Turuncu halkalı harfe inen yolları seç. Dallara tıkla ya da Tab ile gelip Enter'a bas.</p>`;
    }
    ac(0);
    window.addEventListener('resize', () => ciz());
  };

  // ================================================================ 4) çözüm satırlarını oynat
  // satır: [ifade, küçük not, mesaj, kural, sık hata]
  const Yt = '{dy|dt}';
  const Ytt = '{d^2y|dt^2}';
  const Yx = '{dy|dx}';
  const Yxx = '{d^2y|dx^2}';
  const donusum = [
    ['x = e^t  ⇒  t = ln x,  {dt|dx} = {1|x} = e^{−t}', 'ln x\'in türevi, sonra x = e^t', '<b>Önce {dt|dx}.</b> Zincirde t\'den x\'e inen dal budur. {1|x} yerine {1|e^t} = e^{−t} yazılır.', 'Ağaç: y → t → x', '{dx|dt} = e^t ile karıştırmak'],
    [`${Yx} = ${Yt} · {dt|dx} = e^{−t}${Yt}`, 'zincir kuralı', '<b>Birinci türev.</b> y, t\'ye bağlı; t, x\'e bağlı. İki dalı çarp.', `${Yx} = ${Yt} · {dt|dx}`, ''],
    [`${Yxx} = {d|dt}(e^{−t}${Yt}) · {dt|dx}`, 'parantez t cinsinden', '<b>İkinci türev.</b> Birinci türevin x\'e göre türevi gerekiyor. Ama elimizdeki ifade t ile yazılı. Önce t\'ye göre türet, sonra {dt|dx} ile çarp.', '{d|dx}( ) = {d|dt}( ) · {dt|dx}', '{dt|dx} ile ikinci kez çarpmayı unutmak'],
    [`{d|dt}(e^{−t}${Yt}) = −e^{−t}${Yt} + e^{−t}${Ytt}`, 'çarpım kuralı', `<b>Çarpım kuralı.</b> Parantezde iki fonksiyon var: e^{−t} ve ${Yt}. Birincinin türevi −e^{−t}, ikincinin türevi ${Ytt}.`, "(gh)' = g'h + gh'", `−${Yt} terimini kaçırmak. En sık yapılan hata budur.`],
    [`${Yxx} = e^{−2t}(${Ytt} − ${Yt})`, 'e^{−t} · e^{−t} = e^{−2t}', '<b>{dt|dx} = e^{−t} ile çarp</b> ve ortak çarpanı dışarı al.', 'e^a · e^b = e^{a+b}', ''],
    [`x^2${Yxx} = ${Ytt} − ${Yt},   x${Yx} = ${Yt}`, 'e^{2t}e^{−2t} = 1,  e^te^{−t} = 1', '<b>Katsayılarla çarp.</b> x^2 = e^{2t} ve x = e^t. Üsteller tam olarak sadeleşti. Dönüşümün amacı buydu.', 'Bu iki satır her Euler–Cauchy sorusunda aynıdır', `x^2${Yxx} = ${Ytt} yazmak`],
  ];
  const ADIM = {
    euler: {
      s87: { ad: 'Soru 8.7', bas: `x^2${Yxx} + x${Yx} + y = 0`, sat: [...donusum, [`(${Ytt} − ${Yt}) + ${Yt} + y = 0`, 'denkleme koy', '<b>Yerine koy.</b> Birinci türevler −1 + 1 = 0 katsayısıyla yok oluyor.', 'a = 1 olduğu için a − 1 = 0', ''], [`${Ytt} + y = 0`, 'sonuç', '<b>Sonuç.</b> Katsayılar artık sabit. Denklemi y = cos t ve y = sin t sağlar.', '', '']] },
      ek11: { ad: 'Ek 11', bas: `x^2${Yxx} − 2x${Yx} + 2y = 0`, sat: [...donusum, [`(${Ytt} − ${Yt}) − 2${Yt} + 2y = 0`, 'denkleme koy', '<b>Yerine koy.</b> Birinci türevin katsayısı −1 − 2 = −3.', 'a = −2 olduğu için a − 1 = −3', 'a − 1 yerine a yazmak: −2'], [`${Ytt} − 3${Yt} + 2y = 0`, 'sonuç', '<b>Sonuç.</b> Kontrol: y = x^2 eski denklemi, y = e^{2t} yeni denklemi sağlar: 4 − 6 + 2 = 0.', '', '']] },
    },
    kapali: {
      s88: { ad: 'Soru 8.8', bas: '2x^4z^3 + 3xy^2 + 4xz + 3y + 5x − 23 = 0,  (x, y) = (1, 2)', sat: [
        ['2z^3 + 12 + 4z + 6 + 5 − 23 = 0', 'x = 1, y = 2 koy', '<b>Önce z.</b> Noktanın üçüncü koordinatı verilmemiş. x = 1, y = 2 yazınca yalnız z kalır.', 'Nokta (1, 2, z)', 'z\'yi bulmadan formüle geçmek'],
        ['2z^3 + 4z = 0  ⇒  2z(z^2 + 2) = 0  ⇒  z = 0', 'sayılar 0 oldu, çarpanlara ayır', '<b>Kökü bul.</b> z^2 + 2 = 0 olamaz, kare eksi çıkmaz. Tek seçenek z = 0. Nokta (1, 2, 0).', 'Çarpım 0 ise çarpanlardan biri 0', ''],
        ['F_x = 8x^3z^3 + 3y^2 + 4z + 5', 'y ve z sabit', '<b>F_x.</b> z burada sabit sayılır. z\'nin x\'e bağlı olduğu bilgisi formülün içinde zaten var.', 'Üç harf birbirinden bağımsız', 'F_x içinde z_x yazmak'],
        ['F_y = 6xy + 3', 'x ve z sabit', '<b>F_y.</b> 2x^4z^3 ve 4xz içinde y yok, türevleri 0.', '', ''],
        ['F_z = 6x^4z^2 + 4x', 'x ve y sabit', '<b>F_z.</b> Paydaya bu gelecek. 3xy^2, 3y ve 5x içinde z yok.', '', ''],
        ['F_x = 17,  F_y = 15,  F_z = 4', '(1, 2, 0) koy', '<b>Noktayı koy.</b> F_x = 0 + 12 + 0 + 5, F_y = 12 + 3, F_z = 0 + 4. F_z ≠ 0, formül kullanılabilir.', 'Koşul: F_z ≠ 0', ''],
        ['z_x = −{F_x|F_z} = −{17|4},   z_y = −{F_y|F_z} = −{15|4}', 'sonuç', '<b>Formül.</b> Aranan harf z olduğu için paydada F_z var. Eksi, terimi karşıya geçirmekten gelir.', 'F_x + F_z·z_x = 0', 'Eksiyi unutmak ya da kesri ters yazmak']] },
      ek12: { ad: 'Ek 12', bas: 'x^3 + y^3 = 6xy,  nokta (3, 3)', sat: [
        ['F = x^3 + y^3 − 6xy = 0', 'hepsini sola topla', '<b>Sola topla.</b> 6xy karşıya eksi olarak geçer.', 'F(x, y) = 0', '6xy\'yi sağda unutmak'],
        ['F_x = 3x^2 − 6y', 'y sabit', '<b>F_x.</b> y^3\'ün türevi 0, −6xy\'nin türevi −6y.', '', ''],
        ['F_y = 3y^2 − 6x', 'x sabit', '<b>F_y.</b> x^3\'ün türevi 0, −6xy\'nin türevi −6x.', '', ''],
        ['{dy|dx} = −{3x^2 − 6y|3y^2 − 6x} = {2y − x^2|y^2 − 2x}', 'eksiyi paya dağıt, 3 ile sadeleştir', '<b>Formül.</b> Eksi paya dağılınca 6y − 3x^2 olur. Her terim 3\'e bölünür.', '{dy|dx} = −{F_x|F_y}', 'Eksiyi yalnız ilk terime vermek'],
        ['{dy|dx} = {6 − 9|9 − 6} = −1', '(3, 3) koy', '<b>Eğim.</b> Pay 2·3 − 3^2 = −3, payda 3^2 − 2·3 = 3.', '', ''],
        ['y − 3 = −(x − 3)  ⇒  x + y = 6', 'teğet doğru', '<b>Teğet.</b> Nokta (3, 3), eğim −1.', '', '']] },
      ek13: { ad: 'Ek 13', bas: 'e^z = xyz', sat: [
        ['F = xyz − e^z = 0', 'hepsini bir tarafa topla', '<b>Topla.</b> Hangi tarafa topladığın fark etmez. İşaretler F_x ve F_z\'de birlikte değişir, oran aynı kalır.', 'F(x, y, z) = 0', ''],
        ['F_x = yz,  F_y = xz', 'öbür harfler sabit', '<b>F_x ve F_y.</b> e^z\'de x ve y yok, türevi 0.', '', 'e^z\'nin x\'e göre türevine e^z yazmak'],
        ['F_z = xy − e^z', 'x ve y sabit', '<b>F_z.</b> xyz\'nin z\'ye göre türevi xy, e^z\'ninki e^z.', '', ''],
        ['z_x = −{yz|xy − e^z} = {yz|e^z − xy}', 'eksiyi paydaya dağıt', '<b>z_x.</b> Paydanın önündeki eksi, iki terimin işaretini değiştirir.', '−{A|B} = {A|−B}', ''],
        ['z_y = −{xz|xy − e^z} = {xz|e^z − xy}', 'aynı payda', '<b>z_y.</b> Payda aynı, yalnız pay değişti.', '', ''],
        ['z_x = {z|x(z − 1)},   z_y = {z|y(z − 1)}', 'e^z = xyz koy, sadeleştir', '<b>Öbür biçim.</b> e^z − xy = xyz − xy = xy(z − 1). Seçeneklerde bu biçim de çıkabilir.', 'Denklemi geri kullan', '']] },
    },
  };
  function adimKareler(q) {
    const f = [{ msg: `<b>${q.ad}.</b> Verilen satırın altına adımlar birer birer gelecek. İlerlemek için › düğmesine bas.`, n: 0 }];
    q.sat.forEach((s, i) => f.push({ msg: M(s[2]), n: i + 1 }));
    return f;
  }
  V.reg.adimlar = function (host, veri) {
    const T = ADIM[veri || 'euler'];
    const P = new V.Player(host, {
      views: Object.entries(T).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = T[P.view];
        const s = q.sat[f.n - 1];
        const sat = [[q.bas, 'verilen'], ...q.sat.slice(0, f.n)];
        const yan = !s
          ? '<p class="kur">Her adımda burada kullanılan kural ve sık yapılan hata görünür.</p>'
          : (s[3] ? `<p class="kur"><b>Kural:</b> ${M(s[3])}</p>` : '') + (s[4] ? `<p class="hat"><b>Sık hata:</b> ${M(s[4])}</p>` : '');
        P.stage.innerHTML = `<div class="k8-kg"><ol class="k8-sat">${sat.map(([a, b], i) => `<li class="${i === sat.length - 1 ? 'son' : ''}">${M(a)}<small>${M(b)}</small></li>`).join('')}</ol><div class="k8-yan">${yan}</div></div>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(adimKareler(T[k]));
    };
    P.load(adimKareler(T[P.view]));
  };

  // ================================================================ 5) kapalı eğride eğim
  const rad = Math.PI / 180;
  const EGR = {
    cember: {
      ad: 'x² + y² = 25', x: [-7.6, 7.6], y: [-6.6, 6.6], s: [0, 360], ilk: Math.atan2(4, 3) / rad, fx: '2x', fy: '2y',
      p: (d) => [5 * Math.cos(d * rad), 5 * Math.sin(d * rad)], F: (x, y) => x * x + y * y - 25, Fx: (x) => 2 * x, Fy: (x, y) => 2 * y,
      dug: [['(3, 4)', Math.atan2(4, 3) / rad], ['(5, 0): F_y = 0', 0], ['(0, 5): F_x = 0', 90], ['(−4, 3)', Math.atan2(3, -4) / rad]],
    },
    yaprak: {
      ad: 'x³ + y³ = 6xy', x: [-3.6, 5.4], y: [-3.4, 4.6], s: [-26, 116], ilk: 45, fx: '3x² − 6y', fy: '3y² − 6x',
      p: (d) => {
        const c = Math.cos(d * rad);
        const s = Math.sin(d * rad);
        const k = c * c * c + s * s * s;
        return [(6 * s * c * c) / k, (6 * s * s * c) / k];
      },
      F: (x, y) => x ** 3 + y ** 3 - 6 * x * y, Fx: (x, y) => 3 * x * x - 6 * y, Fy: (x, y) => 3 * y * y - 6 * x,
      dug: [['(3, 3)', 45], ['F_y = 0 noktası', Math.atan(Math.cbrt(0.5)) / rad], ['F_x = 0 noktası', Math.atan(Math.cbrt(2)) / rad], ['(0, 0)', 0]],
    },
    egik: {
      ad: 'x² + xy + y² = 7', x: [-4.6, 4.6], y: [-3.9, 3.9], s: [0, 360], ilk: null, fx: '2x + y', fy: 'x + 2y',
      p: (d) => {
        const a = Math.sqrt(14 / 3) * Math.cos(d * rad);
        const b = Math.sqrt(14) * Math.sin(d * rad);
        return [(a + b) / Math.SQRT2, (a - b) / Math.SQRT2];
      },
      F: (x, y) => x * x + x * y + y * y - 7, Fx: (x, y) => 2 * x + y, Fy: (x, y) => x + 2 * y, dug: [],
    },
  };
  // egik elips: verilen (x, y) noktasının parametresi
  const egikD = (x, y) => (Math.atan2((x - y) / Math.sqrt(28), (x + y) / Math.sqrt(28 / 3)) / rad + 360) % 360;
  EGR.egik.ilk = egikD(1, 2);
  const kk = Math.sqrt(7 / 3);
  EGR.egik.dug = [['(1, 2)', egikD(1, 2)], ['(2, 1)', egikD(2, 1)], ['F_y = 0 noktası', egikD(2 * kk, -kk)], ['F_x = 0 noktası', egikD(-kk, 2 * kk)]];
  function egimCoz(q, d) {
    const [x, y] = q.p(d);
    const a = q.Fx(x, y);
    const b = q.Fy(x, y);
    const s0 = (v) => Math.abs(v) < 1e-6;
    return { x, y, a, b, tur: s0(a) && s0(b) ? 'cift' : s0(b) ? 'dikey' : 'normal', m: s0(b) ? null : -a / b };
  }
  V.reg.kapaliEgim = function (host) {
    const c = A.kart(host, 'Kapalı eğride F_x, F_y ve eğim');
    let k = 'cember';
    let d = EGR.cember.ilk;
    const ust = satir(c, 'k8-ust');
    A.secim(ust, 'Eğri', Object.entries(EGR).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      kur();
    });
    const [sol, sag] = iki(c);
    let D;
    const kay = satir(c, 'ak-kaylar k8-tek');
    const r = satir(c);
    function kur() {
      const q = EGR[k];
      d = q.ilk;
      sol.innerHTML = '';
      D = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 400 });
      kay.innerHTML = '';
      const K = A.kaydir(kay, 'Noktayı eğri boyunca yürüt', { min: q.s[0], max: q.s[1], step: 1, val: d, yaz: (v) => say(v, 0) + '°' }, (v) => {
        d = v;
        ciz();
      });
      r.innerHTML = '';
      q.dug.forEach(([t, v]) => dugmeM(r, t, () => {
        d = v;
        K.set(v);
        ciz();
      }));
      ciz();
    }
    function ciz() {
      const q = EGR[k];
      const s = egimCoz(q, d);
      const v = s.tur === 'dikey' ? [0, 1] : [1, s.m || 0];
      const L = Math.hypot(...v);
      const B = (q.x[1] - q.x[0]) * 0.27;
      D.ciz([
        { t: 'egri', f: q.p, s: q.s, n: 200, renk: 'mavi' },
        s.tur === 'cift' ? null : { t: 'dogru', a: [s.x, s.y], v: [v[0] / L, v[1] / L], s: [-B, B], renk: s.tur === 'dikey' ? 'kirmizi' : 'turuncu' },
        { t: 'nokta', p: [s.x, s.y], renk: 'kirmizi', r: 6, ad: `(${say(s.x)}; ${say(s.y)})` },
      ]);
      D.aciklama(`${q.ad} eğrisi, nokta (${say(s.x)}; ${say(s.y)})`);
      const z = (a) => (Math.abs(a) < 1e-6 ? 0 : a);
      let y = `<p class="ak-h">Nokta (${say(s.x)}; ${say(s.y)})<br>${M('F_x')} = ${q.fx} ${es(z(s.a))}<br>${M('F_y')} = ${q.fy} ${es(z(s.b))}</p>`;
      if (s.tur === 'cift') y += `<p class="ak-hukum ko">0/0: formül susuyor</p><p>Eğri orijinde <b>kendini kesiyor</b>. Aynı noktadan iki dal geçiyor, iki ayrı teğet var. ${M('F_x')} ve ${M('F_y')} birlikte 0 olunca tek bir eğim beklenemez.</p>`;
      else if (s.tur === 'dikey') y += `<p class="ak-hukum ko">${M('F_y = 0')}: teğet dikey</p><p>${M('−{F_x|F_y}')} için 0'a bölmek gerekirdi. Bu noktanın yakınında bir x değerine iki y düşer. y, burada x'in fonksiyonu olarak yazılamaz.</p>`;
      else {
        y += `<p class="ak-buyuk">${M('{dy|dx} = −{F_x|F_y}')} ${es(z(s.m))}</p>`;
        const dy = z(s.m) * 0.1;
        if (Math.abs(s.m) > 12) y += `<p>${M('F_y')} sıfıra çok yakın, eğim çok büyüdü. Teğet dikleşiyor.</p>`;
        else if (Math.abs(z(s.m)) < 1e-6) y += `<p>${M('F_x = 0')}: pay sıfır, eğim 0, teğet <b>yatay</b>. Sorun yok, formül çalışır.</p>`;
        else
          y += `<p class="ak-not"><b>Eksi nereden geliyor?</b> x'i 0,1 artır: F yaklaşık ${say(s.a)}·0,1 = ${say(s.a * 0.1, 3)} değişir. Eğrinin üstünde kalmak için F yine 0 olmalı. y bu değişimi <b>geri almalı</b>: y yaklaşık ${say(dy, 3)} değişir ve F'ye ${say(s.b * dy, 3)} ekler.</p>`;
      }
      sag.innerHTML = y;
    }
    kur();
  };

  V.k8 = { YUR, SORU, YOLK, EGR, ADIM, yollar, dallar, yurKareler, dalDenetle, katki, egimCoz, adimKareler, M, hedefler };
})();

/* Konu 9 arayüzleri: birimHata, limitYol, yonDondur, yuzeyEgri, tegetYuzey, cozum9 */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, par, kok, m, nok, top, cik, kat, boy } = A;
  const isa = (x) => (x < 0 ? '− ' + say(-x) : '+ ' + say(x));
  const RAD = Math.PI / 180;
  const iki = (c, cls) => {
    const g = el('div', 'ak-iki' + (cls ? ' ' + cls : ''));
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };

  // iki ekseni ayrı ölçekli küçük grafik; ciz(fn): fn(X, Y) svg metni döndürür
  function Grafik(host, o) {
    const k = el('div', 'k9-gr');
    k.setAttribute('role', 'img');
    host.append(k);
    let W = 0;
    let son = null;
    const S = { x: o.x, y: o.y };
    function boya() {
      if (!W || !son) return;
      const H = o.yuk || 260;
      const [sl, sg, us, al] = [o.sol || 44, 14, 22, 28];
      const X = (v) => sl + ((v - S.x[0]) / (S.x[1] - S.x[0])) * (W - sl - sg);
      const Y = (v) => H - al - ((v - S.y[0]) / (S.y[1] - S.y[0])) * (H - al - us);
      let s = '';
      (o.xt || []).forEach(([v, t]) => (s += `<path class="iz" d="M${X(v)},${us}V${H - al}"/><text class="ek" x="${X(v)}" y="${H - al + 15}">${t}</text>`));
      (S.yt || o.yt || []).forEach(([v, t]) => (s += `<path class="iz" d="M${sl},${Y(v)}H${W - sg}"/><text class="ek son" x="${sl - 6}" y="${Y(v)}">${t}</text>`));
      s += `<path class="eks" d="M${sl},${Y(Math.max(S.y[0], 0))}H${W - sg}M${X(Math.max(S.x[0], 0))},${us - 6}V${H - al}"/>`;
      s += `<text class="ek ad son" x="${W - sg}" y="${Y(Math.max(S.y[0], 0)) - 11}">${o.xad}</text><text class="ek ad bas" x="${X(Math.max(S.x[0], 0)) + 6}" y="${us - 11}">${o.yad}</text>`;
      k.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" aria-hidden="true">${s}${son(X, Y, W, H)}</svg>`;
    }
    const olc = () => {
      if (k.clientWidth && k.clientWidth !== W) {
        W = k.clientWidth;
        boya();
      }
    };
    if (window.ResizeObserver) new ResizeObserver(olc).observe(k);
    S.ciz = (fn, ad) => {
      son = fn;
      if (ad) k.setAttribute('aria-label', ad);
      olc();
      boya();
    };
    return S;
  }
  const egri = (f, a, b, X, Y, cls, n = 80) => {
    let d = '';
    for (let i = 0; i <= n; i++) {
      const t = a + ((b - a) * i) / n;
      d += (i ? 'L' : 'M') + X(t).toFixed(1) + ',' + Y(f(t)).toFixed(1);
    }
    return `<path class="${cls}" d="${d}"/>`;
  };

  // ================================================================ 1) birim vektöre geçmeyi unutma
  const G0 = [2, 4]; // f = x² + y², P(1, 2)
  V.reg.birimHata = function (host) {
    const c = A.kart(host, 'Birim vektöre geçmezsen ne olur?');
    c.append(el('p', 'k9-tanim', `${m('f = x^2 + y^2')}, P(1, 2), ∇f(P) = (2, 4). Yönü gösteren ${m('~v')} okunun boyunu ve yönünü değiştir.`));
    let v = [3, 4];
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-8, 10], y: [-7, 11], enCok: 420 });
    const kay = satir(c, 'ak-kaylar');
    const K = [0, 1].map((i) =>
      A.kaydir(kay, m(`~v ${i ? 'dikey' : 'yatay'} bileşen`), { min: -8, max: 8, step: 0.5, val: v[i] }, (x) => {
        v[i] = x;
        ciz();
      })
    );
    const git = (w, not) => {
      if (Math.max(...w.map(Math.abs)) > 8 || boy(w) < 0.5) return ciz(boy(w) < 0.5 ? 'Ok daha da küçülürse görünmez. Şimdi iki katına çıkarmayı dene.' : 'Okun iki katı ekrana sığmaz. Şimdi yarıya indirmeyi dene.');
      v = w;
      K.forEach((k, i) => k.set(v[i]));
      ciz(not);
    };
    const r = satir(c);
    A.dugme(r, 'v = (3, 4)', () => git([3, 4]));
    A.dugme(r, 'v yerine 2v', () => git(kat(2, v), 'Ok iki katına çıktı. Bölünmemiş sayı da iki katına çıktı. <b>Bölünmüş sonuç yerinden oynamadı</b>, çünkü yön aynı.'), 'primary-soft');
    A.dugme(r, 'v yerine v/2', () => git(kat(0.5, v), 'Ok yarıya indi. Yalnız bölünmemiş sayı değişti.'), 'primary-soft');
    A.dugme(r, 'Yönü ters çevir', () => git(kat(-1, v), 'Yön ters döndü: iki sonucun da <b>işareti</b> değişti, büyüklükleri aynı kaldı.'));
    const tut = (p) => {
      const q = [0, 1].map((i) => Math.max(-8, Math.min(8, Math.round((p[i] - [1, 2][i]) * 2) / 2)));
      if (q[0] === v[0] && q[1] === v[1]) return;
      v = q;
      K.forEach((k, i) => k.set(v[i]));
      ciz();
    };
    function ciz(not) {
      const n = boy(v);
      const ham = nok(G0, v);
      const u = n ? kat(1 / n, v) : [0, 0];
      const d = nok(G0, u);
      D.ciz([
        { t: 'vektor', a: [1, 2], u: v, renk: 'mavi', ad: n > 1.6 ? '~v' : '', tut },
        { t: 'vektor', a: [1, 2], u: G0, renk: 'turuncu', ad: '∇f', ince: true },
        n ? { t: 'vektor', a: [1, 2], u, renk: 'kirmizi', ad: '~u' } : null,
        { t: 'nokta', p: [1, 2], renk: 'gri', ad: 'P', yon: [-1, -1] },
      ]);
      D.aciklama(`v = ${vek(v)}, bölünmemiş sonuç ${say(ham)}, yönlü türev ${say(d)}`);
      if (!n) {
        sag.innerHTML = `<p class="ak-hukum ko">${m('~v')} = (0, 0)</p><p>Sıfır vektörünün yönü yoktur. Hangi yöne gidileceği belli değil, yönlü türev sorulamaz.</p>`;
        return;
      }
      const cub = (ad, x, renk) =>
        `<div class="k9-cb r-${renk}"><span>${ad}</span><div class="k9-iz"><i style="left:${x < 0 ? 50 + (50 * x) / 48 : 50}%;width:${(50 * Math.abs(x)) / 48}%"></i></div><b>${say(x)}</b></div>`;
      sag.innerHTML =
        `<p class="ak-h">${m('‖~v‖')} = √(${v.map((x) => par(x) + '²').join(' + ')}) = ${say(n)}<br>${m('~u = ~v/‖~v‖')} = ${vek(u)}<br>` +
        `∇f · ${m('~v')} = 2·${par(v[0])} + 4·${par(v[1])} = ${say(ham)}<br>${m('D_{u}f')} = ${say(ham)} / ${say(n)} = <b>${say(d)}</b></p>` +
        cub('bölmeden (yanlış)', ham, 'gri') + cub('birim vektörle (doğru)', d, 'kirmizi') +
        `<p>${Math.abs(n - 1) < 1e-9 ? `Bu okun boyu zaten 1. Yalnız bu durumda iki sonuç aynıdır.` : `Bölmeyi unutursan sonuç tam ${m('‖~v‖')} = ${say(n)} katı çıkar.`} ${Math.abs(d) < 1e-9 ? '<b>Dik yön:</b> ∇f · v = 0, değişim yok.' : d > 0 ? 'Sonuç artı: bu yönde f artar.' : 'Sonuç eksi: bu yönde f azalır.'}</p>` +
        (not ? `<p class="ak-not">${not}</p>` : '');
    }
    ciz();
  };

  // ================================================================ 2) limit tanımı: kiriş teğete yatar
  const LY = {
    a: { ad: '(3, 4) yönü', u: '(3/5, 4/5)', m: 4.4, mt: '22/5' },
    b: { ad: 'ters yön', u: '(−3/5, −4/5)', m: -4.4, mt: '−22/5' },
    c: { ad: '(−2, 1) yönü', u: '(−2/√5, 1/√5)', m: 0, mt: '0' },
  };
  const HS = [-1.2, -1, -0.5, -0.2, -0.1, -0.01, 0.01, 0.1, 0.2, 0.5, 1, 1.2];
  V.reg.limitYol = function (host) {
    const c = A.kart(host, 'Limit tanımı: kirişin eğimi yönlü türeve yaklaşır');
    c.append(el('p', 'k9-tanim', `${m('f = x^2 + y^2')}, P(1, 2). Yatay eksen ${m('~u')} yönünde gidilen yol h, dikey eksen o noktadaki f değeri.`));
    let k = 'a';
    let i = 10;
    A.secim(c, 'Yön', Object.entries(LY).map(([n, q]) => [n, q.ad]), k, (n) => ((k = n), ciz()));
    const [sol, sag] = iki(c);
    const Gr = Grafik(sol, { x: [-1.35, 1.45], y: [0, 13], xad: 'h', yad: m('f(P + h~u)').replace(/<[^>]*>/g, ''), xt: [[-1, '−1'], [1, '1']], yt: [[5, '5'], [10, '10']], yuk: 300, sol: 30 });
    const kay = satir(c, 'ak-kaylar');
    const K = A.kaydir(kay, 'h (gidilen yol)', { min: 0, max: HS.length - 1, val: i, yaz: (v) => say(HS[v]) }, (v) => ((i = v), ciz()));
    const r = satir(c);
    const git = (j) => {
      i = j;
      K.set(i);
      ciz();
    };
    A.dugme(r, 'h = 1', () => git(10));
    A.dugme(r, "h'yi sıfıra yaklaştır", () => git(i > 5 ? Math.max(6, i - 1) : Math.min(5, i + 1)), 'primary-soft');
    A.dugme(r, 'Eksi h dene', () => git(HS.length - 1 - i));
    function ciz() {
      const q = LY[k];
      const h = HS[i];
      const g = (t) => 5 + q.m * t + t * t;
      const e = q.m + h;
      Gr.ciz((X, Y) => {
        const dog = (s, a, b, cls) => `<path class="${cls}" d="M${X(a)},${Y(5 + s * a)}L${X(b)},${Y(5 + s * b)}"/>`;
        return (
          `<path class="kes" d="M${X(h)},${Y(0)}V${Y(g(h))}"/>` + egri(g, -1.3, 1.35, X, Y, 'c r-mavi') + dog(e, -1.1, 1.3, 'c kesik r-turuncu') + dog(q.m, -1.1, 1.3, 'c r-kirmizi') +
          `<circle class="n r-mavi" cx="${X(0)}" cy="${Y(5)}" r="5"/><circle class="n r-turuncu" cx="${X(h)}" cy="${Y(g(h))}" r="5"/>`
        );
      }, `Yükseklik profili; h = ${say(h)}, kiriş eğimi ${say(e)}, teğet eğimi ${say(q.m)}`);
      const yakin = Math.abs(h) <= 0.011;
      sag.innerHTML =
        `<p class="k9-lej"><span class="r-mavi">profil</span><span class="r-turuncu">kiriş</span><span class="r-kirmizi">teğet</span></p>` +
        `<p class="ak-h">${m('~u')} = ${q.u}, f(P) = 5<br>f(P + h${m('~u')}) = 5 ${q.m ? isa(q.m) + 'h ' : ''}+ h² = ${say(g(h), 4)}<br>` +
        `kiriş eğimi = (${say(g(h), 4)} − 5) / ${par(h)} = <b>${say(e, 3)}</b><br>teğet eğimi = ${m('D_{u}f')} = <b>${q.mt}${q.m ? ' = ' + say(q.m) : ''}</b></p>` +
        `<p>İkisinin farkı tam <b>h = ${say(h)}</b>. ${yakin ? 'h artık çok küçük: turuncu kiriş kırmızı teğetin üstüne yattı. Limit bu demektir.' : "h'yi küçült, kiriş teğete yatsın."}</p>` +
        `<p class="ak-not">${k === 'c' ? 'Bu yön ∇f = (2, 4) vektörüne dik: 2·(−2) + 4·1 = 0. Profil tam P\'de düz, teğet yatay.' : k === 'b' ? 'Ters yönde profil sağa sola aynalanır. Çıkış iniş olur, eğimin yalnız işareti değişir.' : 'h eksi olsa da limit aynı sayıdır: P\'ye arkadan da yaklaşabilirsin.'}</p>`;
    }
    ciz();
  };

  // ================================================================ 3) seviye eğrileri üzerinde dönen u
  const elips = (d) => ({ f: (t) => [Math.sqrt(d) * Math.cos(t), Math.sqrt(d / 2) * Math.sin(t)], s: [0, 2 * Math.PI] });
  const hip = (d) => ({ f: (t) => [-t, d / t], s: [d / 5.5, 5.2] });
  const YD = {
    cukur: { ad: 'Çukur: x² + 2y²', yaz: 'f = x² + 2y²', P: [2, 1], g: [4, 4], f: (x, y) => x * x + 2 * y * y, x: [-1.2, 5], y: [-2, 4], eg: [1.2, 3.2, 6, 10, 15.5, 22].map((d) => [elips(d), d]) },
    tepe: { ad: 'Tepe: 12 − x² − 2y²', yaz: 'f = 12 − x² − 2y²', P: [2, 1], g: [-4, -4], f: (x, y) => 12 - x * x - 2 * y * y, x: [-1.2, 5], y: [-2, 4], eg: [1.2, 3.2, 6, 10, 15.5, 22].map((d) => [elips(d), 12 - d]) },
    eyer: { ad: 'Eyer: xy', yaz: 'f = xy', P: [-2, 2], g: [2, -2], f: (x, y) => x * y, x: [-5, 1.2], y: [-1.2, 4.8], eg: [0.6, 2, 4, 7, 11].map((d) => [hip(d), -d]) },
  };
  V.reg.yonDondur = function (host) {
    const c = A.kart(host, 'Seviye eğrileri üzerinde yönü döndür');
    let k = 'cukur';
    let th = 10;
    A.secim(c, 'Fonksiyon', Object.entries(YD).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      D.x = YD[k].x;
      D.y = YD[k].y;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: YD[k].x, y: YD[k].y, enCok: 430 });
    const grk = el('div', 'k9-alt');
    const yazi = el('div');
    sag.append(yazi, grk);
    const Gr = Grafik(grk, { x: [0, 360], y: [-6.4, 6.4], xad: 'φ', yad: 'Yönlü türev', xt: [[90, '90°'], [180, '180°'], [270, '270°'], [360, '360°']], yuk: 190, sol: 42 });
    const kay = satir(c, 'ak-kaylar');
    const K = A.kaydir(kay, `θ: ${m('~u')} ile x ekseni arasındaki açı`, { min: 0, max: 360, val: th, yaz: (v) => v + '°' }, (v) => ((th = v), ciz()));
    const git = (a) => {
      th = ((Math.round(a) % 360) + 360) % 360;
      K.set(th);
      ciz();
    };
    const ga = () => Math.atan2(YD[k].g[1], YD[k].g[0]) / RAD;
    const r = satir(c);
    A.dugme(r, 'En hızlı artış', () => git(ga()), 'primary-soft');
    A.dugme(r, 'En hızlı azalış', () => git(ga() + 180), 'primary-soft');
    A.dugme(r, 'Değişim yok', () => git(ga() + (Math.abs((((th - ga()) % 360) + 360) % 360 - 90) < 1 ? 270 : 90)), 'primary-soft');
    A.dugme(r, 'x yönü (θ = 0°)', () => git(0));
    A.dugme(r, 'y yönü (θ = 90°)', () => git(90));
    function ciz() {
      const q = YD[k];
      const { P, g } = q;
      const G = boy(g);
      const u = [Math.cos(th * RAD), Math.sin(th * RAD)];
      const ph = (((th - ga()) % 360) + 360.0001) % 360;
      const d = Math.abs(nok(g, u)) < 1e-9 ? 0 : nok(g, u);
      const e = kat(1 / G, g);
      const t = [-e[1], e[0]];
      const yay = (s) => Array.from({ length: 25 }, (_, i) => top(P, kat(1, top(kat(Math.cos((i / 24) * Math.PI), t), kat(s * Math.sin((i / 24) * Math.PI), e)))));
      D.ciz([
        ...q.eg.map(([z, d2], i) => ({ t: 'egri', f: z.f, s: z.s, renk: Math.abs(d2 - q.f(...P)) < 1e-9 ? 'mavi' : 'gri', ince: Math.abs(d2 - q.f(...P)) > 1e-9 })),
        { t: 'cokgen', p: yay(1), renk: 'yesil', donuk: 0.2 },
        { t: 'cokgen', p: yay(-1), renk: 'kirmizi', donuk: 0.2 },
        { t: 'dogru', a: P, v: t, s: [-2.2, 2.2], renk: 'gri', kesik: true, ince: true },
        ph > 4 && ph < 356 ? { t: 'aci', a: P, u: g, v: u, r: 0.55, renk: 'mor', ad: 'φ' } : null,
        { t: 'vektor', a: P, u: kat(1.9, e), renk: 'turuncu', ad: '∇f' },
        { t: 'vektor', a: P, u, renk: d > 1e-9 ? 'yesil' : d < -1e-9 ? 'kirmizi' : 'mavi', ad: '~u', tut: (p) => {
          const w = cik(p, P);
          if (boy(w) > 0.15) git(Math.atan2(w[1], w[0]) / RAD);
        } },
        { t: 'nokta', p: P, renk: 'mavi', ad: 'P' + vek(P) },
      ]);
      const aci = ph > 180 ? 360 - ph : ph;
      D.aciklama(`${q.yaz}, θ = ${th}°, φ = ${say(aci, 0)}°, yönlü türev ${say(d)}`);
      Gr.yt = [[G, say(G)], [0, '0'], [-G, say(-G)]];
      Gr.y = [-G * 1.15, G * 1.15];
      Gr.ciz((X, Y) => egri((a) => G * Math.cos(a * RAD), 0, 360, X, Y, 'c r-mavi') + `<path class="kes" d="M${X(ph)},${Y(0)}V${Y(d)}"/><circle class="n ${d < 0 ? 'r-kirmizi' : 'r-yesil'}" cx="${X(ph)}" cy="${Y(d)}" r="6.5"/>`, `Yönlü türevin φ açısına göre grafiği, nokta ${say(d)} değerinde`);
      const s = 0.1;
      const ger = q.f(P[0] + s * u[0], P[1] + s * u[1]) - q.f(...P);
      const h =
        aci < 0.6 ? ['iyi', 'En hızlı artış', `${m('~u')}, ∇f ile aynı yönde: φ = 0°, cos φ = 1. Değer en büyüğüne, ‖∇f‖ sayısına ulaştı. ${m('~u')} seviye eğrisine dik.`] :
        aci > 179.4 ? ['ko', 'En hızlı azalış', `${m('~u')}, −∇f yönünde: φ = 180°, cos φ = −1. Değer en küçüğü: −‖∇f‖.`] :
        d === 0 ? ['orta', 'Değişim yok', `${m('~u')}, ∇f vektörüne dik ve seviye eğrisine <b>teğet</b>: cos 90° = 0. Eğri boyunca f aynı kaldığı için hız 0.`] :
        d > 0 ? ['iyi', 'f artıyor', `${m('~u')} yeşil tarafta: ∇f ile dar açı yapıyor, cos φ > 0. Ucu daha yüksek değerli eğriye doğru.`] :
        ['ko', 'f azalıyor', `${m('~u')} kırmızı tarafta: ∇f ile geniş açı yapıyor, cos φ < 0.`];
      const eks = th === 0 || th === 360 ? `θ = 0°: bu değer ${m('f_x')} = ${say(g[0])} ile aynı.` : th === 90 ? `θ = 90°: bu değer ${m('f_y')} = ${say(g[1])} ile aynı.` : '';
      yazi.innerHTML =
        `<p class="ak-hukum ${h[0]}">${h[1]}</p><p class="ak-h">${q.yaz}, ∇f(P) = ${vek(g)}<br>‖∇f‖ = ${kok(nok(g, g))} ≈ ${say(G)}, φ = ${say(aci, 0)}°<br>${m('D_{u}f')} = ‖∇f‖ cos φ = <b>${say(d)}</b></p>` +
        `<p>${h[2]} ${eks}</p><p class="ak-h">0,1 birim gidersen: df = ${say(d)}·0,1 = ${say(d * s, 3)}; gerçek değişim ${say(ger, 3)}.</p>`;
    }
    ciz();
  };

  // ================================================================ 4) yüzeydeki eğriler ve teğetleri (elipsoid, P0(1,2,3))
  const P0 = [1, 2, 3];
  const NF = [4, 4, 6];
  const TEG = [[1, -1, 0], [4, -1, -2], [3, 0, -2], [2, 1, -2], [1, 2, -2], [0, 3, -2], [-1, 4, -2], [-1, 1, 0]];
  // P0'dan geçen, normali ve T'yi içeren düzlemin elipsoidle arakesiti; ölçek x -> √2x elipsoidi küre yapar
  function kesitEgri(T) {
    const S = (a) => [Math.SQRT2 * a[0], a[1], a[2]];
    const b1 = (a) => kat(1 / boy(a), a);
    const p = b1(S(T));
    const n = S(NF);
    const q = b1(cik(n, kat(nok(n, p), p)));
    const s = S(P0);
    const [a, b] = [nok(s, p), nok(s, q)];
    const o = cik(s, top(kat(a, p), kat(b, q)));
    const R = Math.hypot(a, b);
    const t0 = Math.atan2(b, a);
    return (t) => {
      const w = top(o, top(kat(R * Math.cos(t0 - t), p), kat(R * Math.sin(t0 - t), q)));
      return [w[0] / Math.SQRT2, w[1], w[2]];
    };
  }
  const ELIPS = { t: 'yuzey', renk: 'mavi', donuk: 0.06, ns: 9, nq: 14, s: [0, Math.PI], q: [0, 2 * Math.PI], f: (a, b) => [Math.sqrt(7.5) * Math.sin(a) * Math.cos(b), Math.sqrt(15) * Math.sin(a) * Math.sin(b), Math.sqrt(15) * Math.cos(a)] };
  V.reg.yuzeyEgri = function (host) {
    const c = A.kart(host, 'Yüzeydeki her eğrinin teğeti gradyana diktir');
    let i = 0;
    let iz = [0];
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 5.6, merkez: [0.3, 0.8, 1], eksen: [4, 5, 5], bakis: [14, 18], enCok: 430, cetvel: false });
    const kay = satir(c, 'ak-kaylar');
    const K = A.kaydir(kay, 'Eğri (yüzeyde başka bir yol)', { min: 0, max: TEG.length - 1, val: 0, yaz: (v) => v + 1 + '. eğri' }, (v) => {
      i = v;
      if (!iz.includes(i)) iz.push(i);
      ciz();
    });
    const r = satir(c);
    A.dugme(r, 'Bütün teğetleri göster', () => {
      iz = TEG.map((_, j) => j);
      ciz('hep');
    }, 'primary-soft');
    A.dugme(r, 'İzleri temizle', () => {
      iz = [i];
      ciz();
    });
    function ciz(ne) {
      const T = TEG[i];
      const tam = iz.length >= 5;
      const b = (a, k) => kat(k / boy(a), a);
      S.ciz([
        ELIPS,
        tam ? { t: 'duzlem', p: P0, n: NF, boy: 4.4, renk: 'turuncu', donuk: 0.12 } : null,
        ...iz.filter((j) => j !== i).map((j) => ({ t: 'dogru', a: P0, v: b(TEG[j], 1), s: [-2, 2], renk: 'gri', ince: true })),
        { t: 'egri', f: kesitEgri(T), s: [-1.5, 1.5], n: 60, renk: 'yesil' },
        { t: 'vektor', a: P0, u: b(T, 2), renk: 'turuncu', ad: '~r′' },
        { t: 'vektor', a: P0, u: b(NF, 2.2), renk: 'kirmizi', ad: '∇F' },
        { t: 'dik', a: P0, u: T, v: NF, r: 0.35, renk: 'gri' },
        { t: 'nokta', p: P0, renk: 'mavi', ad: 'P₀' },
      ]);
      S.aciklama(`Elipsoid üzerinde ${i + 1}. eğri, teğeti ${vek(T)}, gradyanla skaler çarpımı 0`);
      sag.innerHTML =
        `<p>Yüzey: ${m('2x^2 + y^2 + z^2 = 15')}, P₀(1, 2, 3).<br>Yeşil eğri tamamen yüzeyde kalıyor.</p>` +
        `<p class="ak-h">∇F(P₀) = (4, 4, 6)<br>teğet yönü ${m('~r′')} = ${vek(T)}<br>∇F · ${m('~r′')} = 4·${par(T[0])} + 4·${par(T[1])} + 6·${par(T[2])}<br>= ${say(4 * T[0])} ${isa(4 * T[1])} ${isa(6 * T[2])} = <b>0</b></p>` +
        `<p class="ak-hukum iyi">Dik</p><p>${iz.length > 1 ? 'Eğri değişti, teğet değişti, ama kırmızı ok <b>yerinden oynamadı</b> ve sonuç yine 0.' : 'Teğet ile gradyanın skaler çarpımı 0.'} Nedeni: eğri üzerinde F hep 15, sabitin türevi 0.</p>` +
        (tam ? `<p class="ak-not">${ne ? 'Bütün' : 'Gezdiğin'} teğetler tek bir düzlemde toplandı: <b>teğet düzlem</b>. Hepsine dik olan ∇F de bu düzlemin normali.</p>` : `<p class="ak-not">Birkaç eğri daha gez. Gri çizgiler önceki teğetler. Nerede toplanıyorlar?</p>`);
    }
    ciz();
  };

  // ================================================================ 5) teğet düzlem ve normal: üç yüzey
  const obeb = (a, b) => (b ? obeb(b, a % b) : Math.abs(a));
  const sade = (n) => {
    if (!n.every((x) => Number.isInteger(2 * x))) return n.map((x) => x || 0);
    const t = n.map((x) => Math.round(2 * x));
    const g = t.reduce((a, b) => obeb(a, b), 0) || 1;
    const ilk = t.find((x) => x);
    return t.map((x) => (x / g) * (ilk < 0 ? -1 : 1) || 0);
  };
  const duzlemYaz = (n, d) => {
    let s = '';
    n.forEach((a, i) => {
      if (Math.abs(a) < 1e-9) return;
      const k = Math.abs(Math.abs(a) - 1) < 1e-9 ? '' : say(Math.abs(a));
      s += (s ? (a < 0 ? ' − ' : ' + ') : a < 0 ? '−' : '') + k + 'xyz'[i];
    });
    return `${s} = ${say(d)}`;
  };
  const dogruYaz = (n, p) => {
    const tek = (i) => ('xyz'[i] + (p[i] ? ' ' + isa(-p[i]) : ''));
    const o = [0, 1, 2].filter((i) => Math.abs(n[i]) > 1e-9).map((i) => `<span class="k9-f"><span>${tek(i)}</span><span>${say(n[i])}</span></span>`);
    const sb = [0, 1, 2].filter((i) => Math.abs(n[i]) <= 1e-9).map((i) => `${'xyz'[i]} = ${say(p[i])}`);
    return o.length > 1 ? o.join(' = ') + (sb.length ? ', ' + sb.join(', ') : '') : sb.join(', ');
  };
  const kr = (x) => Math.sqrt(Math.max(0, x));
  const YUZ = {
    par: { ad: 'z = 4 − x² − y²', soru: 'Soru 9.7', k: [['x₀', -1.5, 1.5, 1], ['y₀', -1.5, 1.5, 1]], P: (a, b) => [a, b, 4 - a * a - b * b], n: (p) => [-2 * p[0], -2 * p[1], -1], nad: '(−2x, −2y, −1)', c: null,
      s: { kapsam: 4, merkez: [0, 0, 2.2], eksen: [3, 3, 5], boy: 2.6 },
      yz: { t: 'yuzey', renk: 'mavi', donuk: 0.09, ns: 8, nq: 24, s: [0, 2.1], q: [0, 2 * Math.PI], f: (r, t) => [r * Math.cos(t), r * Math.sin(t), 4 - r * r] },
      d: [['x eksenine paralel yap', 0, null], ['y eksenine paralel yap', null, 0], ['Yatay yap', 0, 0]] },
    eli: { ad: '2x² + y² + z² = 15', soru: 'Soru 9.6', k: [['x₀', -2, 2, 1], ['y₀', -2, 2, 2]], P: (a, b) => [a, b, kr(15 - 2 * a * a - b * b)], n: (p) => [4 * p[0], 2 * p[1], 2 * p[2]], nad: '(4x, 2y, 2z)',
      s: { kapsam: 5.6, merkez: [0.3, 0.6, 1], eksen: [4, 5, 5], boy: 4 }, yz: ELIPS,
      d: [['x eksenine paralel yap', 0, null], ['y eksenine paralel yap', null, 0], ['Yatay yap', 0, 0]] },
    hip: { ad: 'x² + 2y² − 3z² = 3', soru: 'İkiz 9.3', k: [['y₀', -1, 1, 1], ['z₀', -1.5, 1.5, 1]], P: (a, b) => [kr(3 + 3 * b * b - 2 * a * a), a, b], n: (p) => [2 * p[0], 4 * p[1], -6 * p[2]], nad: '(2x, 4y, −6z)',
      s: { kapsam: 4.6, merkez: [0.6, 0.2, 0], eksen: [4, 4, 3], boy: 2.8 },
      yz: { t: 'yuzey', renk: 'mavi', donuk: 0.07, ns: 10, nq: 24, s: [-1.8, 1.8], q: [0, 2 * Math.PI], f: (h, t) => [Math.sqrt(3 + 3 * h * h) * Math.cos(t), Math.sqrt((3 + 3 * h * h) / 2) * Math.sin(t), h] },
      d: [['y eksenine paralel yap', 0, null], ['z eksenine paralel yap', null, 0]] },
  };
  V.reg.tegetYuzey = function (host) {
    const c = A.kart(host, 'Teğet düzlem ve normal');
    let k = 'par';
    let s = YUZ[k].k.map((q) => q[3]);
    let K = [];
    A.secim(c, 'Yüzey', Object.entries(YUZ).map(([n, q]) => [n, q.ad]), k, (n) => {
      k = n;
      kur();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4, eksen: 3, bakis: [12, 20], enCok: 440, cetvel: false });
    const kay = satir(c, 'ak-kaylar');
    const r = satir(c);
    const git = (a) => {
      s = a;
      K.forEach((q, i) => q.set(s[i]));
      ciz();
    };
    function kur() {
      const q = YUZ[k];
      s = q.k.map((z) => z[3]);
      kay.innerHTML = r.innerHTML = '';
      K = q.k.map(([ad, a, b, v], i) => A.kaydir(kay, ad, { min: a, max: b, step: 0.5, val: v }, (x) => ((s[i] = x), ciz())));
      A.dugme(r, q.soru + ' noktası', () => git(q.k.map((z) => z[3])));
      q.d.forEach(([t, a, b]) => A.dugme(r, t, () => git([a == null ? s[0] || 1 : a, b == null ? s[1] || 1 : b]), 'primary-soft'));
      Object.assign(S, { kapsam: q.s.kapsam, merkez: q.s.merkez, eksen: q.s.eksen });
      ciz();
    }
    function ciz() {
      const q = YUZ[k];
      const p = q.P(...s).map((x) => Math.round(x * 1e9) / 1e9 || 0);
      const n = q.n(p).map((x) => x || 0);
      const nd = sade(n);
      const d = nok(nd, p);
      const pr = [0, 1, 2].filter((i) => Math.abs(n[i]) < 1e-9);
      const e = (i) => [0, 1, 2].map((j) => (i === j ? 1 : 0));
      const yon = kat((n[2] < 0 && k !== 'hip' ? -1 : 1) * (q.s.boy * 0.55) / boy(n), n);
      S.ciz([
        q.yz,
        { t: 'duzlem', p, n, boy: q.s.boy, renk: 'turuncu', donuk: 0.16 },
        ...pr.map((i) => ({ t: 'dogru', a: p, v: e(i), s: [-q.s.boy * 0.6, q.s.boy * 0.6], renk: 'yesil', ad: 'xyz'[i] + ' yönü' })),
        { t: 'dogru', a: p, v: kat(1 / boy(n), n), s: [-q.s.boy * 0.7, q.s.boy * 0.7], renk: 'kirmizi', kesik: true, ince: true },
        { t: 'vektor', a: p, u: yon, renk: 'kirmizi', ad: 'normal' },
        { t: 'nokta', p, renk: 'mavi', ad: 'P₀' },
      ]);
      S.aciklama(`${q.ad} yüzeyi, P0 = ${vek(p)}, teğet düzlem ${duzlemYaz(nd, d)}`);
      const yatay = pr.includes(0) && pr.includes(1);
      const neden = pr.map((i) => `normalin ${'xyz'[i]} bileşeni 0`).join(' ve ');
      sag.innerHTML =
        `<p class="ak-h">P₀ = ${vek(p)}<br>normal = ${q.nad} = <b>${vek(n)}</b>${nd.some((x, i) => Math.abs(x - n[i]) > 1e-9) ? `<br>sadeleşmiş: ${vek(nd)}` : ''}</p>` +
        `<p>Teğet düzlem:<br><b class="k9-buyuk">${duzlemYaz(nd, d)}</b></p><p class="k9-dogru">Normal doğru:<br>${dogruYaz(nd, p)}</p>` +
        (yatay
          ? `<p class="ak-hukum orta">Yatay düzlem</p><p>Çünkü ${neden}. Yalnız z bileşeni kaldı, normal dimdik.</p>`
          : pr.length
          ? `<p class="ak-hukum iyi">${pr.map((i) => 'xyz'[i]).join(' ve ')} eksenine paralel</p><p>Çünkü ${neden}: normal bu eksene dik. Denklemde de ${pr.map((i) => 'xyz'[i]).join(', ')} harfi yok. Düzlemdeki yeşil çizgi o eksen yönünde.</p>`
          : `<p>Normalin üç bileşeni de sıfırdan farklı. Düzlem hiçbir eksene paralel değil, üç eksenle de kesişir.</p>`) +
        `<p class="ak-not">Kontrol: P₀ düzlemi sağlar, ${nd.map((a, i) => `${par(a)}·${par(p[i])}`).join(' + ')} = ${say(d)}.${p.concat(nd).some((x) => !Number.isInteger(x * 100)) ? ' (Sayılar iki basamağa yuvarlandı.)' : ''}</p>`;
    }
    kur();
  };

  // ================================================================ 6) kaynak sorularının çözüm oynatıcısı
  // her adım: [satır, satırın yanındaki kısa not, neden yapıldığı]
  const COZ = {
    s1: { ad: '9.1', soru: m('f = xy + yz + xz, ~v = (2, 3, 6), P(1, 0, 4). Yönlü türev?'), a: [
      ['‖v‖ = √(4 + 9 + 36) = 7', 'norm', 'Yön bir vektörle verilmiş. Boyu 1 mi? Önce normunu bul.'],
      ['u = (2/7, 3/7, 6/7)', 'her bileşeni 7’ye böl', 'Boyu 7 olan oku 7’ye bölünce boyu 1 olur, yönü değişmez.'],
      ['∇f = (y + z, x + z, x + y)', 'üç kısmi türev', 'Her türevde öbür iki harf sabit. Örneğin f_x: xy → y, yz → 0, xz → z.'],
      ['D = [2(y + z) + 3(x + z) + 6(x + y)] / 7', 'skaler çarpım', 'Karşılıklı bileşenleri çarp, topla. 1/7 ortak çarpan.'],
      ['D = (9x + 8y + 5z) / 7', 'parantezleri aç, topla', 'x: 3 + 6 = 9. y: 2 + 6 = 8. z: 2 + 3 = 5.'],
      ['D(1, 0, 4) = (9 + 0 + 20) / 7 = 29/7', 'noktayı yaz', 'Sonuç artı: bu yönde f, birim yol başına 29/7 artar.']] },
    s2: { ad: '9.2', soru: m('f = xy^2 + yz^2, P(4, 5, 8) noktasından Q(1, 1, −4) noktasına doğru yönlü türev?'), a: [
      ['PQ = (1 − 4, 1 − 5, −4 − 8) = (−3, −4, −12)', 'bitiş eksi başlangıç', 'Yön iki noktayla verilmiş. Gidilen yer Q, o yüzden Q − P.'],
      ['‖PQ‖ = √(9 + 16 + 144) = √169 = 13', 'norm', 'Eksilerin karesi artı olur.'],
      ['u = −(1/13)(3, 4, 12)', 'norma böl', 'Üç bileşen de eksi, eksiyi dışarı almak hesabı kolaylaştırır.'],
      ['∇f = (y², 2xy + z², 2yz)', 'kısmi türevler', 'f_y içinde iki terim var: xy² → 2xy ve yz² → z².'],
      ['∇f(4, 5, 8) = (25, 104, 80)', 'P noktasını yaz', 'Gradyan başlangıç noktasında alınır, Q’da değil. 40 + 64 = 104.'],
      ['D = −(75 + 416 + 960) / 13 = −1451/13', 'skaler çarpım', 'Baştaki −1/13 çarpanını düşürme. Eksi: Q’ya doğru f azalır.']] },
    s3: { ad: '9.3', soru: m('f = xy^2e^z. Doğrultu x ekseniyle 60°, y ekseniyle 120° açı yapıyor. Yönlü türev?'), a: [
      ['cos α = 1/2, cos β = −1/2', 'verilen açılar', 'Birim vektörün bileşenleri bu kosinüslerdir. Üçüncüsü eksik.'],
      ['cos²γ = 1 − 1/4 − 1/4 = 1/2', 'kareler toplamı 1', 'Birim vektörün boyu 1 olduğu için üç karenin toplamı 1’dir.'],
      ['cos γ = ±√2/2', 'karekök', 'İki işaret de olur: γ = 45° ya da 135°. Soru ayırmıyor, ikisini de taşı.'],
      ['u = (1/2, −1/2, ±√2/2)', 'birim vektör', 'Norma bölmeye gerek yok, boyu zaten 1.'],
      ['∇f = (y²e<sup>z</sup>, 2xye<sup>z</sup>, xy²e<sup>z</sup>)', 'kısmi türevler', 'e üssü z’nin z’ye göre türevi kendisidir.'],
      ['D = (ye<sup>z</sup>/2)(y − 2x ± √2 xy)', 'çarp, ortak çarpana al', 'Üç terimde de ye üssü z ve 1/2 var. İki doğrultu, iki cevap.']] },
    s4: { ad: '9.4', soru: m('f = 4xy + 6x^3y, P(1, 2), θ = π/4. Yönlü türev?'), a: [
      ['u = (cos π/4, sin π/4) = (√2/2, √2/2)', 'düzlemde açı', 'İki değişken, tek açı. Bu vektörün boyu zaten 1.'],
      ['f_x = 4y + 18x²y → 8 + 36 = 44', 'y sabit, sonra (1, 2)', 'x³ türevi 3x², 6 ile çarpınca 18x².'],
      ['f_y = 4x + 6x³ → 4 + 6 = 10', 'x sabit, sonra (1, 2)', 'y’nin türevi 1, yanındaki çarpanlar kalır.'],
      ['D = 44·√2/2 + 10·√2/2', 'f_x cos θ + f_y sin θ', 'x türevi kosinüsle, y türevi sinüsle çarpılır.'],
      ['D = 22√2 + 5√2 = 27√2', 'topla', 'Kontrol: 27√2 ≈ 38,2; gradyanın boyu 45,1. Boyu geçmedi, olabilir.']] },
    s5: { ad: '9.5', soru: m('f = xy + xz + yz, P(1, 0, 2), yön (2, 3, 6), ds = 0,1. f yaklaşık ne kadar değişir?'), a: [
      ['u = (2, 3, 6) / 7', 'norm 7', 'Defterde bu vektörün adı u, ama boyu 7. Yine de bölmek gerekir.'],
      ['∇f = (y + z, x + z, x + y) → (2, 3, 1)', '(1, 0, 2) noktasında', '0 + 2 = 2, 1 + 2 = 3, 1 + 0 = 1.'],
      ['D = (4 + 9 + 6) / 7 = 19/7', 'skaler çarpım', 'Payda 7. Defterde 17 yazılmış, yazım hatası.'],
      ['df = (19/7)·0,1 = 19/70 ≈ 0,271', 'hız çarpı yol', 'Birim yolda 19/7 değişiyorsa 0,1 birimde onda biri kadar değişir.']] },
    s6: { ad: '9.6', soru: m('2x^2 + y^2 + z^2 = 15, P_0(1, 2, 3). Teğet düzlem ve normal doğru?'), a: [
      ['2·1 + 4 + 9 = 15 ✓', 'nokta yüzeyde mi?', 'Nokta yüzeyde değilse teğet düzlem sorusu anlamsızdır.'],
      ['∇F = (4x, 2y, 2z)', 'F = 2x² + y² + z² − 15', 'Sabitin türevi 0. Üç kısmi türev normalin üç bileşenidir.'],
      ['n = (4, 4, 6), sadeleşmiş (2, 2, 3)', 'noktayı yaz, 2’ye böl', 'Sadeleştirme yönü değiştirmez, düzlemi de değiştirmez.'],
      ['2(x − 1) + 2(y − 2) + 3(z − 3) = 0', 'nokta ve normal', 'Düzlemdeki her yön normale diktir: skaler çarpım 0.'],
      ['2x + 2y + 3z = 15', 'aç, sabitleri topla', '−2 − 4 − 9 = −15, karşıya geçince +15.'],
      ['(x − 1)/2 = (y − 2)/2 = (z − 3)/3', 'normal doğru', 'Aynı normal, bu kez doğrunun doğrultmanı.']] },
    s7: { ad: '9.7', soru: m('z = 4 − x^2 − y^2. (1, 1, 2) noktasındaki teğet düzlem? Teğet düzlem hangi noktalarda x eksenine paralel?'), a: [
      ['F = 4 − x² − y² − z = 0', 'z’yi karşıya geçir', 'Yüzey z = f(x, y) biçiminde. F = 0 biçimine çevirince önceki yöntem işler.'],
      ['n = (−2x, −2y, −1) → (−2, −2, −1)', '(1, 1, 2) noktasında', 'Üçüncü bileşen −z’nin türevi: −1. Bunu unutma.'],
      ['−2(x − 1) − 2(y − 1) − (z − 2) = 0', 'nokta ve normal', 'Formülde yerine yaz.'],
      ['2x + 2y + z = 6', 'aç, −1 ile çarp', '2 + 2 + 2 = 6. Kontrol: (1, 1, 2) → 2 + 2 + 2 = 6.'],
      ['n · i = 0 → −2x = 0 → x = 0', 'x eksenine paralel', 'Düzlem x eksenine paralelse normal x eksenine diktir. y serbest kaldı.'],
      ['(0, a, 4 − a²), a ∈ ℝ', 'z’yi yüzeyden bul', 'x = 0, y = a yaz: z = 4 − a². Bu bir parabol.']] },
  };
  function cozKareler(q) {
    const f = [{ msg: `<b>Soru ${q.ad}.</b> ${q.soru} İlk adımın ne olduğunu söyle, sonra › düğmesine bas.`, n: 0 }];
    q.a.forEach(([, , y], i) => f.push({ msg: y.replace(/f_([xyz])/g, 'f<sub>$1</sub>'), n: i + 1 }));
    return f;
  }
  V.reg.cozum9 = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(COZ).map(([k, q]) => [k, 'Soru ' + q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = COZ[P.view];
        P.stage.innerHTML =
          `<p class="k9-soru">${q.soru}</p><ol class="k1-sat">` +
          q.a.map(([a, b], i) => `<li class="${i === f.n - 1 ? 'son' : ''}${i >= f.n ? ' gizli' : ''}"><span class="ak-h">${i < f.n ? a.replace(/f_([xyz])/g, 'f<sub>$1</sub>') : `${i + 1}. adım`}</span><small>${i < f.n ? b.replace(/f_([xyz])/g, 'f<sub>$1</sub>') : ' '}</small></li>`).join('') + '</ol>';
      },
    });
    P.card.classList.add('ak', 'k9-oyn');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5000 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(cozKareler(COZ[k]));
    };
    P.load(cozKareler(COZ.s1));
  };

  V.k9 = { COZ, TEG, YUZ, YD, LY, kesitEgri, sade, duzlemYaz };
})();

/* Konu 10 arayüzleri: taylorYuzey, acilimAdim, komsuluk, testKur, kritikKarar */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, par, m } = A;
  const TAU = 2 * Math.PI;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const vir = (x, y) => (/,/.test(say(x) + say(y)) ? `(${say(x)}; ${say(y)})` : `(${say(x)}, ${say(y)})`);
  const lej = (c, l) => c.append(el('div', 'k10-lej', l.map(([r, t]) => `<span class="r-${r}"><i></i><b>${t}</b></span>`).join('')));
  // bir noktanın çevresindeki daireyi küçük dörtgenlere böl; renk(h,k) null dönerse çizme
  const daire = (r0, r1, nr, na, nk, renk, donuk) => {
    const o = [];
    for (let i = 0; i < nr; i++)
      for (let j = 0; j < na; j++) {
        const a = r0 + ((r1 - r0) * i) / nr;
        const b = r0 + ((r1 - r0) * (i + 1)) / nr;
        const s = (TAU * j) / na;
        const t = (TAU * (j + 1)) / na;
        const q = (a + b) / 2;
        const w = (s + t) / 2;
        o.push({ t: 'cokgen', renk: renk(q * Math.cos(w), q * Math.sin(w)), donuk, p: [[a, s], [b, s], [b, t], [a, t]].map(([r, u]) => nk(r * Math.cos(u), r * Math.sin(u))) });
      }
    return o;
  };
  const isaretRenk = (v) => (v > 1e-9 ? 'yesil' : v < -1e-9 ? 'kirmizi' : 'gri');

  // ================================================================ 1) Taylor yüzeyi asıl yüzeye yaklaşıyor
  const TAY = {
    s101: {
      ad: 'Soru 10.1', f: (h, k) => Math.exp(h + k), a: 0, b: 0, R: 0.8, sz: 0.6, mz: 0.7, yaz: 'e^{x+y}',
      T: [() => 1, (h, k) => h + k, (h, k) => (h + k) ** 2 / 2, (h, k) => (h + k) ** 3 / 6],
      Y: ['1', '+ (x + y)', '+ (x + y)²/2!', '+ (x + y)³/3!'],
    },
    s102: {
      ad: 'Soru 10.2', a: 1, b: -1, R: 1, sz: 0.35, mz: 0, yaz: 'x²y + 3xy + xy² + 3x − y + 1',
      f: (h, k) => { const x = 1 + h; const y = -1 + k; return x * x * y + 3 * x * y + x * y * y + 3 * x - y + 1; },
      T: [() => 2, (h, k) => k - h, (h, k) => -h * h + 3 * h * k + k * k, (h, k) => h * h * k + h * k * k],
      Y: ['2', '− (x−1) + (y+1)', '− (x−1)² + 3(x−1)(y+1) + (y+1)²', '+ (x−1)²(y+1) + (x−1)(y+1)²'],
    },
    ek1: {
      ad: 'Ek 1', f: (h, k) => Math.exp(h) * Math.sin(k), a: 0, b: 0, R: 1.4, sz: 0.55, mz: 0, yaz: 'e^{x} sin y',
      T: [() => 0, (h, k) => k, (h, k) => h * k, (h, k) => (h * h * k) / 2 - k ** 3 / 6],
      Y: ['0', '+ y', '+ xy', '+ x²y/2 − y³/6'],
    },
  };
  const tay = (q, n, h, k) => { let t = 0; for (let i = 0; i <= n; i++) t += q.T[i](h, k); return t; };
  V.reg.taylorYuzey = function (host) {
    const c = A.kart(host, 'Taylor polinomunun yüzeye yaklaşması');
    let kod = 's101';
    let q = TAY[kod];
    let n = 1;
    let o = [0.8, 0.8]; // R'nin katı olarak uzaklık
    const us = satir(c);
    A.secim(us, 'Fonksiyon', Object.entries(TAY).map(([k, v]) => [k, v.ad]), kod, (k) => { kod = k; q = TAY[k]; o = [0.8, 0.8]; kur(); ciz(); });
    const mr = satir(c);
    mr.append(el('span', 'viz-lbl', 'Mertebe'));
    A.secim(mr, 'Taylor mertebesi', [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], '1', (k) => { n = +k; ciz(); });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3, eksen: null, bakis: [-8, 20], oran: 0.86 });
    lej(sol, [['mavi', 'asıl yüzey'], ['turuncu', 'Taylor polinomu'], ['kirmizi', 'aradaki fark']]);
    const kay = satir(c, 'ak-kaylar');
    let K = [];
    const kur = () => {
      kay.innerHTML = '';
      K = ['x', 'y'].map((ad, i) => A.kaydir(kay, ad, { min: q[i ? 'b' : 'a'] - q.R, max: q[i ? 'b' : 'a'] + q.R, step: q.R / 40, val: q[i ? 'b' : 'a'] + o[i] * q.R, yaz: (v) => say(v, 3) }, (v) => { o[i] = (v - q[i ? 'b' : 'a']) / q.R; ciz(); }));
    };
    const r = satir(c);
    A.dugme(r, 'Uzaklığı yarıya indir', () => {
      if (Math.max(Math.abs(o[0]), Math.abs(o[1])) < 0.06) return ciz('Nokta zaten açılım noktasının dibinde. Kaydırıcıyla uzaklaştırıp yeniden dene.');
      const e0 = Math.abs(fark());
      o = o.map((x) => x / 2);
      K.forEach((z, i) => z.set(q[i ? 'b' : 'a'] + o[i] * q.R));
      const e1 = Math.abs(fark());
      const bek = 2 ** (n + 1);
      if (e0 < 1e-10) return ciz('Fark zaten 0 idi, 0 kaldı.');
      if (e1 < 1e-12) return ciz('Fark 0 oldu.');
      const o1 = e0 / e1;
      ciz(`Uzaklık yarıya indi, fark <b>${say(o1, 1)} kat</b> küçüldü. ${n}. mertebede duran açılımda atılan ilk terimler ${n + 1}. mertebedendir. Uzaklık 2'ye bölününce onlar 2${'¹²³⁴'[n]} = ${bek}'e bölünür.${Math.abs(o1 / bek - 1) > 0.3 ? ' Nokta uzakken sonraki mertebeler de karışır, yaklaştıkça oran bu sayıya gider.' : ''}`);
    }, 'primary-soft');
    A.dugme(r, 'Uzağa al', () => { o = [0.8, 0.8]; K.forEach((z, i) => z.set(q[i ? 'b' : 'a'] + o[i] * q.R)); ciz(); });
    const fark = () => q.f(o[0] * q.R, o[1] * q.R) - tay(q, n, o[0] * q.R, o[1] * q.R);
    function ciz(not) {
      const L = 2.1;
      const f0 = q.f(0, 0);
      const z = (v) => (v - f0) * q.sz;
      const [h, k] = [o[0] * q.R, o[1] * q.R];
      const nok = (g) => (s, t) => [s * L, t * L, z(g(s * q.R, t * q.R))];
      const F = q.f(h, k);
      const T = tay(q, n, h, k);
      const X = [o[0] * L, o[1] * L];
      S.merkez = [0, 0, q.mz];
      S.ciz([
        { t: 'vektor', u: [L + 0.8, 0, 0], renk: 'gri', ince: true, ad: 'x' },
        { t: 'vektor', u: [0, L + 0.8, 0], renk: 'gri', ince: true, ad: 'y' },
        { t: 'vektor', u: [0, 0, 2.5], renk: 'gri', ince: true, ad: 'z' },
        { t: 'yuzey', renk: 'mavi', donuk: 0.2, ns: 14, nq: 14, s: [-1, 1], q: [-1, 1], f: nok(q.f) },
        { t: 'yuzey', renk: 'turuncu', donuk: 0.26, ns: 14, nq: 14, s: [-1, 1], q: [-1, 1], f: nok((a, b) => tay(q, n, a, b)) },
        { t: 'cizgi', p: [[...X, z(F)], [...X, z(T)]], renk: 'kirmizi' },
        { t: 'nokta', p: [...X, z(T)], renk: 'turuncu' },
        { t: 'nokta', p: [...X, z(F)], renk: 'mavi' },
        { t: 'nokta', p: [0, 0, 0], renk: 'kirmizi', ad: vir(q.a, q.b) },
      ]);
      S.aciklama(`${q.ad} yüzeyi ve ${n}. mertebe Taylor polinomu`);
      const son = Math.abs(F - T) < 1e-9 && n === 3 && kod === 's102';
      const neden = [
        '<b>0. mertebe:</b> yatay bir düzlem. Yalnız açılım noktasındaki yükseklik doğru.',
        '<b>1. mertebe:</b> teğet düzlem. Yükseklik ve iki yöndeki eğim doğru, ama yüzeyin bükülmesi yok.',
        '<b>2. mertebe:</b> bükülmeler de eklendi. Açılım noktasının çevresinde iki yüzey neredeyse yapışık.',
        son ? '<b>3. mertebe:</b> fark her yerde tam 0. Fonksiyon üçüncü dereceden bir polinom, açılımı burada bitiyor.' : '<b>3. mertebe:</b> bükülmenin değişimi de eklendi. Yapışık bölge genişledi, kenarlarda yine de ayrılıyor.',
      ][n];
      sag.innerHTML =
        `<p class="ak-h">f(x, y) = ${m(q.yaz)}</p><p class="ak-h k10-pol">${q.Y.map((t, i) => `<span class="${i > n ? 'yok' : ''}">${t}</span>`).join(' ')}</p>` +
        `<p class="ak-h">Nokta: ${vir(q.a + h, q.b + k)}<br>Asıl değer: <b>${say(F, 5)}</b><br>Taylor: <b>${say(T, 5)}</b><br>Fark: <b class="k10-kir">${say(F - T, 6)}</b></p><p>${neden}</p>` +
        (not ? `<p class="ak-not">${not}</p>` : '');
    }
    kur();
    ciz();
    c.append(el('p', 'viz-hint', 'Eksenler açılım noktasından geçiyor. Dikey ölçek, yüzey sığsın diye değiştirildi. Soluk yazılan terimler seçilen mertebede henüz eklenmedi.'));
  };

  // ================================================================ 2) açılımı adım adım kur
  const SIRA = ['f', 'x', 'y', 'xx', 'xy', 'yy', 'xxx', 'xxy', 'xyy', 'yyy'];
  const ON = [['f'], ['x', 'y'], ['xx', 'xy', 'yy'], ['xxx', 'xxy', 'xyy', 'yyy']];
  const KAT = { x: 1, y: 1, xx: 1, xy: 2, yy: 1, xxx: 1, xxy: 3, xyy: 3, yyy: 1 };
  const ACI = {
    s101: {
      ad: 'Soru 10.1', f: 'e^{x+y}', nk: '(0, 0)', h: 'x', k: 'y', hp: 'x', kp: 'y',
      D: Object.fromEntries(SIRA.map((s) => [s, ['e^{x+y}', 1]])),
      sade: ['1', 'x + y', '(x² + 2xy + y²)/2! = (x + y)²/2!', '(x³ + 3x²y + 3xy² + y³)/3! = (x + y)³/3!'],
      son: 'e^{x+y} = 1 + (x + y) + (x + y)²/2! + (x + y)³/3! + ⋯',
      not: 'Bütün türevler aynı çıktığı için kural görünüyor: n. mertebe (x + y)ⁿ/n!. Seri bitmez, sondaki üç nokta şart.',
    },
    s102: {
      ad: 'Soru 10.2', f: 'x²y + 3xy + xy² + 3x − y + 1', nk: '(1, −1)', h: '(x−1)', k: '(y+1)', hp: '(x−1)', kp: '(y+1)',
      D: { f: ['x²y + 3xy + xy² + 3x − y + 1', 2], x: ['2xy + 3y + y² + 3', -1], y: ['x² + 3x + 2xy − 1', 1], xx: ['2y', -2], xy: ['2x + 3 + 2y', 3], yy: ['2x', 2], xxx: ['0', 0], xxy: ['2', 2], xyy: ['2', 2], yyy: ['0', 0] },
      sade: ['2', '− (x−1) + (y+1)', '− (x−1)² + 3(x−1)(y+1) + (y+1)²', '(x−1)²(y+1) + (x−1)(y+1)²'],
      son: 'f = 2 − (x−1) + (y+1) − (x−1)² + 3(x−1)(y+1) + (y+1)² + (x−1)²(y+1) + (x−1)(y+1)²',
      not: '4. mertebeden bütün türevler 0. Bu yüzden üç nokta yok: sonuç tam eşitlik.',
    },
    ek1: {
      ad: 'Ek 1', f: 'e^{x} sin y', nk: '(0, 0)', h: 'x', k: 'y', hp: 'x', kp: 'y',
      D: { f: ['e^{x} sin y', 0], x: ['e^{x} sin y', 0], y: ['e^{x} cos y', 1], xx: ['e^{x} sin y', 0], xy: ['e^{x} cos y', 1], yy: ['−e^{x} sin y', 0], xxx: ['e^{x} sin y', 0], xxy: ['e^{x} cos y', 1], xyy: ['−e^{x} sin y', 0], yyy: ['−e^{x} cos y', -1] },
      sade: ['0', 'y', '(2xy)/2 = xy', '(3x²y − y³)/6 = x²y/2 − y³/6'],
      son: 'e^{x} sin y = y + xy + x²y/2 − y³/6 + ⋯',
      not: 'Değeri 0 olan türevlerin terimleri düştü. Yine de tabloya yazmak, atlanan türev olmadığını gösterir.',
    },
  };
  const fad = (s) => (s === 'f' ? 'f' : `f<sub>${s}</sub>`);
  const usl = (q, s) => {
    const a = (s.match(/x/g) || []).length;
    const b = (s.match(/y/g) || []).length;
    const u = ['', '', '²', '³'];
    return (a ? q.h + u[a] : '') + (b ? q.k + u[b] : '');
  };
  function aciKareler(q) {
    const f = [{ msg: `<b>${q.ad}.</b> f = ${m(q.f)}, açılım noktası ${q.nk}. Mertebe kalıplarında boş yerler var. Türevleri sırayla bulup yerine koyacağız.`, n: 0, s: null, sd: 0 }];
    SIRA.forEach((s, i) => {
      const [y, d] = q.D[s];
      const ust = s.length > 1 ? s.slice(0, -1) : 'f';
      const g = s.slice(-1);
      f.push({
        msg: s === 'f'
          ? `<b>Fonksiyonun değeri.</b> ${q.nk} noktasını f'de yerine koy: <b>${say(d)}</b>. Bu, 0. mertebedir.`
          : `<b>${fad(s)}</b>: ${fad(ust)} ifadesinin ${g}'${g === 'x' ? 'e' : 'ye'} göre türevi, ${g === 'x' ? 'y' : 'x'} sabit. Harfli sonuç ${m(y)}, noktada <b>${say(d)}</b>. Kalıpta ${m(usl(q, s))} teriminin önüne gider${KAT[s] > 1 ? `, <b>${KAT[s]} ile çarpılarak</b> (${KAT[s]} ayrı türev sırası aynı sonucu verir)` : ''}.`,
        n: i + 1, s, sd: 0,
      });
    });
    [1, 2, 3].forEach((i) => f.push({ msg: `<b>${i}. mertebeyi sadeleştir.</b> ${i === 1 ? 'Bölen 1! = 1, bir şey değişmez.' : `Köşeli parantezin tamamını ${i}! = ${i === 2 ? 2 : 6} sayısına böl.`}`, n: 10, s: null, sd: i }));
    f.push({ msg: `<b>Topla.</b> ${q.not}`, n: 10, s: null, sd: 3, son: true });
    return f;
  }
  V.reg.acilimAdim = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(ACI).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne k10-aci',
      render(f, sure, P) {
        const q = ACI[P.view];
        const tab = SIRA.map((s, i) => `<tr class="${f.s === s ? 'son' : ''} ${i >= f.n ? 'bos' : ''}"><th scope="row">${fad(s)}</th><td>${i < f.n ? m(q.D[s][0]) : '?'}</td><td>${i < f.n ? say(q.D[s][1]) : '?'}</td></tr>`).join('');
        const yer = (s) => {
          const i = SIRA.indexOf(s);
          const d = i < f.n ? (s === 'f' ? say(q.D[s][1]) : par(q.D[s][1])) : fad(s);
          return `<span class="yer ${f.s === s ? 'son' : ''} ${i < f.n ? 'dolu' : ''}">${KAT[s] > 1 ? KAT[s] + '·' : ''}${d}${s === 'f' ? '' : '·' + usl(q, s)}</span>`;
        };
        const kal = ON.map((g, i) => `<li><small>${i}. mertebe</small><div class="ak-h">${i > 1 ? `<span class="k10-kes"><span>1</span><span>${i}!</span></span> [ ` : ''}${g.map(yer).join(' + ')}${i > 1 ? ' ]' : ''}</div>${i && f.sd >= i ? `<div class="ak-h k10-sade">= ${q.sade[i]}</div>` : ''}</li>`).join('');
        P.stage.innerHTML = `<div class="k10-acg"><table class="k10-tab"><thead><tr><th>Türev</th><th>Harfli</th><th>${q.nk}</th></tr></thead><tbody>${tab}</tbody></table><ol class="k10-kal">${kal}</ol></div>${f.son ? `<p class="ak-h k10-son">${m(q.son)}</p>` : ''}`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () { return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed]; };
    const eski = P.setView;
    P.setView = (k) => { eski(k); P.load(aciKareler(ACI[k])); };
    P.load(aciKareler(ACI.s101));
  };

  // ================================================================ 3) komşuluk ve tanımlar
  const KOM = {
    tepe: { ad: 'Tepe', yaz: '−x² − y²', f: (h, k) => -h * h - k * k, sz: 0.8, mz: -0.7 },
    cukur: { ad: 'Çukur', yaz: 'x² + y²', f: (h, k) => h * h + k * k, sz: 0.8, mz: 0.7 },
    eyer: { ad: 'Eyer', yaz: 'x² − y²', f: (h, k) => h * h - k * k, sz: 0.6, mz: 0 },
    yerel: { ad: 'Yalnız yerel', yaz: 'x² + y² + x³', f: (h, k) => h * h + k * k + h ** 3, sz: 0.45, mz: 0.5 },
    oluk: { ad: 'Oluk', yaz: '(x + 2y)²', f: (h, k) => (h + 2 * k) ** 2, sz: 0.22, mz: 0.8 },
  };
  function komSay(f, e) {
    let [a, b, s] = [0, 0, 0];
    for (let i = 1; i <= 40; i++) for (let j = 0; j < 180; j++) {
      const r = (e * (i - 0.5)) / 40;
      const v = f(r * Math.cos((j * TAU) / 180), r * Math.sin((j * TAU) / 180));
      if (v > 1e-12) a += r; else if (v < -1e-12) b += r;
      s += r;
    }
    return [a / s, b / s];
  }
  V.reg.komsuluk = function (host) {
    const c = A.kart(host, 'Komşulukta yüksek ve alçak noktalar');
    let q = KOM.eyer;
    let kod = 'eyer';
    let e = 1;
    A.secim(satir(c), 'Yüzey', Object.entries(KOM).map(([k, v]) => [k, v.ad]), kod, (k) => { kod = k; q = KOM[k]; ciz(); });
    const [sol, sag] = iki(c);
    const R = 1.6;
    const O = 1.5;
    const S = V.Uzay(sol, { kapsam: 3.4, eksen: null, bakis: [35, 26], oran: 0.8 });
    lej(sol, [['yesil', 'f(x, y) > f(0, 0)'], ['kirmizi', 'f(x, y) < f(0, 0)'], ['gri', 'daire dışı']]);
    const kay = satir(c, 'ak-kaylar');
    const E = A.kaydir(kay, 'ε (dairenin yarıçapı)', { min: 0.1, max: R, step: 0.05, val: e }, (v) => { e = v; ciz(); });
    const r = satir(c);
    A.dugme(r, 'ε değerini yarıya indir', () => { e = Math.max(0.1, Math.round(e * 10) / 20); E.set(e); ciz(); }, 'primary-soft');
    A.dugme(r, 'ε = 1,6', () => { e = R; E.set(e); ciz(); });
    function ciz() {
      const nk = (h, k) => [h * O, k * O, q.f(h, k) * q.sz * O];
      S.merkez = [0, 0, q.mz * O * 0.6];
      const cem = [];
      for (let i = 0; i <= 72; i++) cem.push(nk(e * Math.cos((i * TAU) / 72), e * Math.sin((i * TAU) / 72)));
      S.ciz([
        ...(e < R - 1e-6 ? daire(e, R, 4, 40, nk, () => 'gri', 0.13) : []),
        ...daire(0, e, 6, 40, nk, (h, k) => isaretRenk(q.f(h, k)), 0.42),
        { t: 'cizgi', p: cem, renk: 'mavi' },
        { t: 'nokta', p: [0, 0, 0], renk: 'mavi', ad: '(0, 0)' },
      ]);
      S.aciklama(`${q.ad}: z = ${q.yaz}, yarıçap ${say(e)}`);
      const [a, b] = komSay(q.f, e);
      const yz = (x) => (x > 0 && x < 0.005 ? '%1\'den az' : '%' + say(100 * x, 0));
      const H = {
        tepe: ['iyi', 'Yerel maksimum', 'Dairedeki her nokta (0, 0)\'dan alçak. Eşitsizlik f(x, y) ≤ f(0, 0) sağlanıyor. Tek bir uygun daire yeterdi, burada bütün daireler uygun: mutlak maksimum da burası.'],
        cukur: ['iyi', 'Yerel minimum', 'Dairedeki her nokta (0, 0)\'dan yüksek. f(x, y) ≥ f(0, 0) sağlanıyor. Bütün daireler uygun: mutlak minimum da burası.'],
        eyer: ['orta', 'Eyer noktası', `ε = ${say(e)} iken iki renk de var. Küçült: oran hiç değişmiyor, iki renk de kalıyor. Tanımdaki "her komşuluk" sözü budur.`],
        yerel: b > 0
          ? ['ko', 'Bu ε uygun değil', 'Dairenin x < −1 tarafında kırmızı noktalar var. Bu, yerel minimum olmadığı anlamına gelmez, yalnız daire fazla büyük. ε değerini 1\'e ya da altına indir.']
          : ['iyi', 'Yerel minimum', `ε = ${say(e)} uygun bir daire: içinde hiç alçak nokta yok. "Bir" daire bulmak yettiği için karar verildi. Ama ε büyüyünce kırmızı çıkıyor: mutlak minimum değil.`],
        oluk: ['iyi', 'Yerel minimum (eşitlikle)', 'Alçak nokta yok, o hâlde f(x, y) ≥ f(0, 0) sağlanıyor. x = −2y doğrusu boyunca yükseklik eşit kalıyor. Tanımdaki "≥" eşitliğe izin verir.'],
      }[kod];
      sag.innerHTML = `<p class="ak-h">f(x, y) = ${q.yaz}, &nbsp; f(0, 0) = 0</p><p class="ak-h">Dairenin yüksek kısmı: <b>${yz(a)}</b><br>Dairenin alçak kısmı: <b>${yz(b)}</b></p><p class="ak-hukum ${H[0]}">${H[1]}</p><p>${H[2]}</p>`;
    }
    ciz();
  };

  // ================================================================ 4) ikinci türev testi: A, B, C
  function karar(a, b, c) {
    const d = a * c - b * b;
    return { d, k: d > 1e-9 ? (a > 0 ? 'min' : 'maks') : d < -1e-9 ? 'eyer' : 'yok' };
  }
  const KAD = { min: 'Yerel minimum', maks: 'Yerel maksimum', eyer: 'Eyer noktası', yok: 'Test sonuç vermez' };
  V.reg.testKur = function (host) {
    const c = A.kart(host, 'İkinci türevlerden karar');
    let [a, b, d2] = [2, 3, 2];
    let yon = 135;
    const Q = (h, k) => a * h * h + 2 * b * h * k + d2 * k * k;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.2, eksen: null, bakis: [30, 28], oran: 0.8 });
    lej(sol, [['yesil', 'Q > 0: komşu yüksek'], ['kirmizi', 'Q < 0: komşu alçak'], ['mavi', 'seçilen yön']]);
    const kay = satir(c, 'ak-kaylar');
    const kk = (ad, ilk, fn) => A.kaydir(kay, ad, { min: -4, max: 4, step: 0.5, val: ilk }, (v) => { fn(v); ciz(); });
    const K = [kk(m('f_{xx}'), a, (v) => (a = v)), kk(m('f_{yy}'), d2, (v) => (d2 = v)), kk(m('f_{xy}'), b, (v) => (b = v))];
    const Y = A.kaydir(kay, 'Yön (x ekseninden açı)', { min: 0, max: 180, step: 5, val: yon, yaz: (v) => say(v) + '°' }, (v) => { yon = v; ciz(); });
    const r = satir(c);
    const git = (x, y, z, w) => { [a, b, d2] = [x, y, z]; yon = w; K[0].set(x); K[1].set(z); K[2].set(y); Y.set(w); ciz(); };
    A.dugme(r, 'Tuzak: x² + 3xy + y²', () => git(2, 3, 2, 135), 'primary-soft');
    A.dugme(r, 'Minimum', () => git(2, 1, 2, 135));
    A.dugme(r, 'Maksimum', () => git(-3, 1, -2, 45));
    A.dugme(r, 'Δ = 0', () => git(2, 2, 2, 135));
    A.dugme(r, 'En alçak yöne dön', () => {
      let iyi = 0;
      let en = Infinity;
      for (let t = 0; t < 180; t += 5) {
        const v = Q(Math.cos((t * Math.PI) / 180), Math.sin((t * Math.PI) / 180));
        if (v < en - 1e-9) { en = v; iyi = t; }
      }
      yon = iyi; Y.set(yon); ciz();
    });
    function ciz() {
      const O = 1.7;
      const sz = 1.9 / Math.max(2, ...[...Array(36)].map((_, i) => Math.abs(Q(Math.cos((i * Math.PI) / 36), Math.sin((i * Math.PI) / 36)))));
      const nk = (h, k) => [h * O, k * O, Q(h, k) * sz];
      const w = (yon * Math.PI) / 180;
      const [ch, ck] = [Math.cos(w), Math.sin(w)].map((x) => (Math.abs(x) < 1e-9 ? 0 : x));
      const v = Q(ch, ck);
      const { d, k } = karar(a, b, d2);
      S.merkez = [0, 0, k === 'min' ? 0.7 : k === 'maks' ? -0.7 : a + d2 > 0 ? 0.5 : a + d2 < 0 ? -0.5 : 0];
      S.ciz([
        { t: 'vektor', u: [2.6, 0, 0], renk: 'gri', ince: true, ad: 'x' },
        { t: 'vektor', u: [0, 2.6, 0], renk: 'gri', ince: true, ad: 'y' },
        ...daire(0, 1, 6, 48, nk, (h, s) => isaretRenk(Q(h, s)), 0.34),
        { t: 'egri', f: (s) => nk(s * ch, s * ck), s: [-1, 1], n: 40, renk: 'mavi' },
        { t: 'nokta', p: [0, 0, 0], renk: 'kirmizi' },
      ]);
      S.aciklama(`İkinci mertebe yüzeyi, ${KAD[k]}`);
      const kt = (x, h) => (x ? `${x < 0 ? '−' : '+'} ${Math.abs(x) === 1 ? '' : say(Math.abs(x))}${h}` : '');
      const bas = (x, h) => (x === 1 ? h : x === -1 ? '−' + h : say(x) + h);
      const kr = a
        ? `f<sub>xx</sub>·Q = (${bas(a, 'h')} ${kt(b, 'k')})² ${kt(d, 'k²')}`
        : `f<sub>xx</sub> = 0: Q = ${b ? `${bas(2 * b, 'hk')} ${kt(d2, 'k²')}` : d2 ? bas(d2, 'k²') : '0'}`;
      const ned = {
        min: 'Δ > 0: sağdaki iki terim de eksi olamaz. Q\'nun işareti f<sub>xx</sub> ile aynı, yani her yönde artı. Hangi yöne dönersen dön eğri yukarı açılır.',
        maks: 'Δ > 0: sağdaki iki terim de eksi olamaz. f<sub>xx</sub> eksi olduğundan Q her yönde eksi. Hangi yöne dönersen dön eğri aşağı açılır.',
        eyer: `Δ < 0: bir terim artı, öteki eksi. Yöne göre biri baskın çıkar, Q işaret değiştirir.${a > 0 && d2 > 0 ? ' <b>İki eksende de çukur</b> olmasına rağmen çapraz yönde aşağı iniyor.' : a < 0 && d2 < 0 ? ' <b>İki eksende de tepe</b> olmasına rağmen çapraz yönde yukarı çıkıyor.' : ''}`,
        yok: a || b || d2 ? 'Δ = 0: kareli tek terim kaldı. Bir doğru boyunca Q = 0. O yönde kararı 3. ve daha yüksek mertebeler verir.' : 'Üç ikinci türev de 0. İkinci mertebe hiçbir yönde bilgi vermiyor.',
      }[k];
      sag.innerHTML =
        `<p class="ak-h">Δ = f<sub>xx</sub>·f<sub>yy</sub> − f<sub>xy</sub>²<br>= ${par(a)}·${par(d2)} − ${par(b)}²<br>= ${say(a * d2)} − ${say(b * b)} = <b>${say(d)}</b></p>` +
        `<p class="ak-hukum ${k === 'eyer' ? 'orta' : k === 'yok' ? 'ko' : 'iyi'}">${KAD[k]}</p><p class="ak-h">${kr}</p><p>${ned}</p>` +
        `<p class="ak-not">${say(yon)}° yönünde Q = <b>${say(v)}</b>: ${Math.abs(v) < 1e-9 ? 'bu yönde ikinci mertebe sıfır.' : v > 0 ? 'bu yönde yürürsen <b>yükselirsin</b>.' : 'bu yönde yürürsen <b>alçalırsın</b>.'}</p>`;
    }
    ciz();
    c.append(el('p', 'viz-hint', m('Q = f_{xx}h² + 2f_{xy}hk + f_{yy}k², birim uzaklıkta hesaplanır (h = cos θ, k = sin θ). Dikey ölçek her seçimde şekle sığacak biçimde ayarlanır.')));
  };

  // ================================================================ 5) kritik noktada kararı sen ver
  const FN = {
    s103: {
      ad: 'Soru 10.3', yaz: 'x³ + y³ + 3x² − 3y² − 8', x: [-3.5, 1.7], y: [-1.5, 3.5],
      f: (x, y) => x ** 3 + y ** 3 + 3 * x * x - 3 * y * y - 8, T: ['6x + 6', '6y − 6', '0'], H: (x, y) => [6 * x + 6, 6 * y - 6, 0],
      fx: [[(s) => [0, s], 'x = 0'], [(s) => [-2, s], 'x = −2']], fy: [[(s) => [s, 0], 'y = 0'], [(s) => [s, 2], 'y = 2']], N: [[0, 0], [0, 2], [-2, 0], [-2, 2]],
    },
    i101: {
      ad: 'İkiz 10.1', yaz: 'x² + xy + y² − 3x', x: [-1.2, 4.4], y: [-3.4, 1.8],
      f: (x, y) => x * x + x * y + y * y - 3 * x, T: ['2', '2', '1'], H: () => [2, 2, 1],
      fx: [[(s) => [s, 3 - 2 * s], '2x + y = 3']], fy: [[(s) => [s, -s / 2], 'x + 2y = 0']], N: [[2, -1]],
    },
    ek5: {
      ad: 'Ek 5', yaz: 'x³ + y³ − 3xy', x: [-1.6, 2.4], y: [-1.6, 2.2],
      f: (x, y) => x ** 3 + y ** 3 - 3 * x * y, T: ['6x', '6y', '−3'], H: (x, y) => [6 * x, 6 * y, -3],
      fx: [[(s) => [s, s * s], 'y = x²']], fy: [[(s) => [s * s, s], 'x = y²']], N: [[0, 0], [1, 1]],
    },
    ek6: {
      ad: 'Ek 6', yaz: '4xy − x⁴ − y⁴', x: [-2, 2], y: [-1.9, 1.9],
      f: (x, y) => 4 * x * y - x ** 4 - y ** 4, T: ['−12x²', '−12y²', '4'], H: (x, y) => [-12 * x * x, -12 * y * y, 4],
      fx: [[(s) => [s, s ** 3], 'y = x³']], fy: [[(s) => [s ** 3, s], 'x = y³']], N: [[0, 0], [1, 1], [-1, -1]],
    },
    ek7: {
      ad: 'Ek 7', yaz: 'xy(3 − x − y)', x: [-1.3, 4.3], y: [-1.3, 4.1],
      f: (x, y) => x * y * (3 - x - y), T: ['−2y', '−2x', '3 − 2x − 2y'], H: (x, y) => [-2 * y, -2 * x, 3 - 2 * x - 2 * y],
      fx: [[(s) => [s, 0], 'y = 0'], [(s) => [s, 3 - 2 * s], '2x + y = 3']], fy: [[(s) => [0, s], 'x = 0'], [(s) => [s, (3 - s) / 2], 'x + 2y = 3']], N: [[0, 0], [3, 0], [0, 3], [1, 1]],
    },
    e10a: {
      ad: 'Ek 10 a', yaz: 'x⁴ + y⁴', x: [-2, 2], y: [-1.8, 1.8], f: (x, y) => x ** 4 + y ** 4, T: ['12x²', '12y²', '0'], H: (x, y) => [12 * x * x, 12 * y * y, 0],
      fx: [[(s) => [0, s], 'x = 0']], fy: [[(s) => [s, 0], 'y = 0']], N: [[0, 0]], ek: 'Tanıma dön: x⁴ + y⁴ ≥ 0 = f(0, 0). Bu nokta minimumdur, ama bunu test değil eşitsizlik söyledi.',
    },
  };
  // eğrinin pencerede kalan parçası
  const kirp = (q, g) => {
    const p = [];
    for (let i = 0; i <= 600; i++) {
      const z = g(-5 + i / 60);
      if (z[0] >= q.x[0] - 1e-9 && z[0] <= q.x[1] + 1e-9 && z[1] >= q.y[0] - 1e-9 && z[1] <= q.y[1] + 1e-9) p.push(z);
    }
    return p;
  };
  V.reg.kritikKarar = function (host) {
    const c = A.kart(host, 'Kritik noktanın türüne karar ver');
    let kod = 's103';
    let q = FN[kod];
    let no = 0;
    let sec = null;
    let biten = {};
    A.secim(satir(c), 'Fonksiyon', Object.entries(FN).map(([k, v]) => [k, v.ad]), kod, (k) => { kod = k; q = FN[k]; no = 0; sec = null; kur(); });
    const ns = satir(c);
    const [sol, sag] = iki(c);
    const kr = satir(c);
    kr.classList.add('k10-kr');
    kr.append(el('span', 'viz-lbl', 'Kararın'));
    ['maks', 'min', 'eyer', 'yok'].forEach((k) => {
      const b = A.dugme(kr, KAD[k], () => { sec = k; if (k === dogru().k) biten[kod + no] = 1; ciz(); });
      b.dataset.k = k;
    });
    let D;
    const dogru = () => { const h = q.H(...q.N[no]); return Object.assign(karar(h[0], h[2], h[1]), { h }); };
    function kur() {
      ns.innerHTML = '';
      ns.append(el('span', 'viz-lbl', 'Kritik nokta'));
      A.secim(ns, 'Kritik nokta', q.N.map((p, i) => [String(i), vir(...p)]), String(no), (k) => { no = +k; sec = null; ciz(); });
      sol.innerHTML = '';
      D = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 380 });
      lej(sol, [['mavi', m('f_x = 0')], ['turuncu', m('f_y = 0')], ['yesil', 'yüksek komşu'], ['kirmizi', 'alçak komşu']]);
      ciz();
    }
    function ciz() {
      const p = q.N[no];
      const s = dogru();
      const [a, b, x] = s.h;
      const f0 = q.f(...p);
      const nk = (h, k) => [p[0] + h, p[1] + k];
      D.ciz([
        ...(sec ? daire(0, 0.42, 3, 40, nk, (h, k) => isaretRenk(q.f(p[0] + h, p[1] + k) - f0), 0.5) : []),
        ...q.fx.map(([g]) => ({ t: 'cizgi', p: kirp(q, g), renk: 'mavi' })),
        ...q.fy.map(([g]) => ({ t: 'cizgi', p: kirp(q, g), renk: 'turuncu' })),
        ...q.N.map((n, i) => ({ t: 'nokta', p: n, renk: i === no ? 'kirmizi' : 'gri', r: i === no ? 7 : 4.5, ad: i === no ? vir(...n) : null })),
      ]);
      D.aciklama(`${q.ad}: kritik noktalar ve seçili nokta ${vir(...p)}`);
      kr.querySelectorAll('button').forEach((z) => {
        z.classList.toggle('dogru', !!sec && z.dataset.k === s.k);
        z.classList.toggle('yanlis', sec === z.dataset.k && sec !== s.k);
        z.setAttribute('aria-pressed', sec === z.dataset.k);
      });
      let o = `<p class="ak-h">f = ${q.yaz}</p><p class="ak-h">Çizgiler: ${[...q.fx, ...q.fy].map((z) => z[1]).join(', &nbsp;')}</p>` +
        `<p class="ak-h">f<sub>xx</sub> = ${q.T[0]}, &nbsp; noktada <b>${say(a)}</b><br>f<sub>yy</sub> = ${q.T[1]}, &nbsp; noktada <b>${say(b)}</b><br>f<sub>xy</sub> = ${q.T[2]}, &nbsp; noktada <b>${say(x)}</b></p>`;
      if (!sec) o += '<p class="ak-not">Δ değerini kafandan ya da kâğıtta hesapla, sonra aşağıdan kararını işaretle.</p>';
      else {
        const ok = sec === s.k;
        const ipucu = ok ? '' :
          s.k === 'yok' ? 'Δ = 0 iken test hiçbir şey söylemez. ' :
          s.k === 'eyer' ? `Δ eksi çıktı. Δ < 0 ise f<sub>xx</sub>'in işaretine bakılmaz. ` :
          sec === 'eyer' ? 'Eyer için Δ < 0 olmalıydı. ' :
          sec === 'yok' ? 'Sonuçsuz durum yalnız Δ = 0 iken olur. ' :
          `Δ > 0 kısmı doğru, işareti ters okudun: f<sub>xx</sub> ${a > 0 ? '> 0 çukur' : '< 0 tepe'} demektir. `;
        o += `<p class="ak-hukum ${ok ? 'iyi' : 'ko'}">${ok ? 'Doğru:' : 'Olmadı. Doğrusu:'} ${KAD[s.k].toLocaleLowerCase('tr')}</p>` +
          `<p class="ak-h">Δ = ${par(a)}·${par(b)} − ${par(x)}² = ${say(a * b)} − ${say(x * x)} = <b>${say(s.d)}</b></p>` +
          `<p>${ipucu}${s.k === 'yok' ? q.ek || '' : s.k === 'eyer' ? 'Haritada noktanın çevresinde iki renk de var.' : `Haritada noktanın çevresi tek renk. Değer: f${vir(...p)} = <b>${say(f0)}</b>.`}</p>`;
        const kal = q.N.length - q.N.filter((_, i) => biten[kod + i]).length;
        o += `<p class="ak-not">${kal ? `Bu fonksiyonda ${kal} nokta kaldı.` : 'Bu fonksiyonun bütün noktalarını bitirdin.'}</p>`;
      }
      sag.innerHTML = o;
    }
    kur();
  };

  // doğrulama betiği için
  V.k10 = { TAY, tay, ACI, KOM, komSay, FN, karar, SIRA, aciKareler };
})();

/* Konu 11 arayüzleri: sinirGez, yuzeyUzak, kanal, lagrangeGez, tankBoyut */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, m } = A;
  const TAU = 2 * Math.PI;
  const f1 = (x) => x.toFixed(1);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = el('div', 'k11-sag');
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const vir = (x, y, n) => (/,/.test(say(x, n) + say(y, n)) ? `(${say(x, n)}; ${say(y, n)})` : `(${say(x, n)}, ${say(y, n)})`);
  const lej = (c, l) => c.append(el('div', 'k11-lej', l.map(([r, t]) => `<span class="r-${r}"><i></i><b>${t}</b></span>`).join('')));
  const sifir = (x, e) => Math.abs(x) < (e || 1e-6);

  // ---------------------------------------------------------------- küçük fonksiyon grafiği
  // o: {x:[a,b], y:[a,b], ad:'yatay eksen', dik:'düşey eksen', cizgi:[{f,renk,x}], nokta:[{p,renk,ad,yon}], dikey:[{x,ad}]}
  function graf(kutu, o) {
    const W = 360;
    const H = 216;
    const [L, R, T, B] = [14, 12, 24, 36];
    const X = (x) => L + ((W - L - R) * (x - o.x[0])) / (o.x[1] - o.x[0]);
    const Y = (y) => H - B - ((H - T - B) * (y - o.y[0])) / (o.y[1] - o.y[0]);
    let s = `<line class="k11-ek" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/><line class="k11-ek" x1="${L}" y1="${H - B}" x2="${L}" y2="${T - 8}"/>`;
    s += `<text class="k11-et" x="${L}" y="11" text-anchor="start">${o.dik}</text><text class="k11-et" x="${W - R}" y="${H - 5}" text-anchor="end">${o.ad}</text>`;
    (o.dikey || []).forEach((d) => {
      s += `<line class="k11-iz" x1="${f1(X(d.x))}" y1="${T}" x2="${f1(X(d.x))}" y2="${H - B}"/>`;
      if (d.ad) s += `<text class="k11-et" x="${f1(X(d.x))}" y="${H - B + 14}" text-anchor="middle">${d.ad}</text>`;
    });
    o.cizgi.forEach((c) => {
      const [a, b] = c.x || o.x;
      let p = '';
      let acik = false;
      for (let i = 0; i <= 160; i++) {
        const x = a + ((b - a) * i) / 160;
        const y = c.f(x);
        if (y > o.y[1] || y < o.y[0]) {
          acik = false;
          continue;
        }
        p += `${acik ? 'L' : 'M'}${f1(X(x))},${f1(Y(y))}`;
        acik = true;
      }
      s += `<path class="uz-c r-${c.renk}${c.kesik ? ' kesik ince' : ''}" d="${p}"/>`;
    });
    (o.teget || []).forEach((t) => {
      const e = t.m * ((Y(1) - Y(0)) / (X(1) - X(0)));
      const u = 34 / Math.hypot(1, e);
      s += `<line class="uz-c ince r-${t.renk}" x1="${f1(X(t.p[0]) - u)}" y1="${f1(Y(t.p[1]) - u * e)}" x2="${f1(X(t.p[0]) + u)}" y2="${f1(Y(t.p[1]) + u * e)}"/>`;
    });
    (o.nokta || []).forEach((n) => {
      const x = X(n.p[0]);
      const y = Y(n.p[1]);
      s += `<circle class="uz-n r-${n.renk}" cx="${f1(x)}" cy="${f1(y)}" r="${n.r || 4}"/>`;
      if (n.ad) {
        const sol = x > W - 70;
        s += `<g class="uz-e r-${n.renk}"><text style="text-anchor:${sol ? 'end' : x < 60 ? 'start' : 'middle'}" x="${f1(sol ? x + 6 : x < 60 ? x + 2 : x)}" y="${f1(y - 13 < 14 ? y + 15 : y - 13)}">${n.ad}</text></g>`;
      }
    });
    kutu.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.aciklama}">${s}</svg>`;
  }

  // ================================================================ 1) Sınırda gez, adayları topla
  // f = (x-a)² + k(y-b)² + c ; kenar: başlangıç, bitiş; aday s: çevre boyunca konum (kenar no + oran)
  const BOL = {
    ucgen: {
      ad: 'Üçgen (Soru 11.1)', yaz: 'x^2 + y^2 − 2x', a: 1, b: 0, k: 1, c: -1, x: [-1.7, 3.7], y: [-2.6, 2.6],
      kose: [[0, -2], [2, 0], [0, 2]],
      kenar: [['Alt kenar', 'y = x − 2', '2x^2 − 6x + 4'], ['Üst kenar', 'y = 2 − x', '2x^2 − 6x + 4'], ['Sol kenar', 'x = 0', 'y^2']],
      aday: [[1, 0, 'içeride', null], [0, -2, 'köşe', 0], [1.5, -0.5, 'alt kenar', 0.75], [2, 0, 'köşe', 1], [1.5, 0.5, 'üst kenar', 1.25], [0, 2, 'köşe', 2], [0, 0, 'sol kenar', 2.5]],
    },
    dikdortgen: {
      ad: 'Dikdörtgen (İkiz 11.1)', yaz: 'x^2 + 2y^2 − 4x − 4y + 6', a: 2, b: 1, k: 2, c: 0, x: [-0.9, 4.9], y: [-1.3, 3.3],
      kose: [[0, 0], [3, 0], [3, 2], [0, 2]],
      kenar: [['Alt kenar', 'y = 0', 'x^2 − 4x + 6'], ['Sağ kenar', 'x = 3', '2y^2 − 4y + 3'], ['Üst kenar', 'y = 2', 'x^2 − 4x + 6'], ['Sol kenar', 'x = 0', '2y^2 − 4y + 6']],
      aday: [[2, 1, 'içeride', null], [0, 0, 'köşe', 0], [2, 0, 'alt kenar', 2 / 3], [3, 0, 'köşe', 1], [3, 1, 'sağ kenar', 1.5], [3, 2, 'köşe', 2], [2, 2, 'üst kenar', 2 + 1 / 3], [0, 2, 'köşe', 3], [0, 1, 'sol kenar', 3.5]],
    },
    disk: {
      ad: 'Disk (İkiz 11.2)', yaz: 'x^2 + y^2 − 4x', a: 2, b: 0, k: 1, c: -4, x: [-3.9, 5.6], y: [-3.8, 3.8], r: 3,
      kenar: [['Çember', 'x^2 + y^2 = 9', '9 − 4x']],
      aday: [[2, 0, 'içeride', null], [3, 0, 'çember, x = 3 ucu', 0], [-3, 0, 'çember, x = −3 ucu', 0.5]],
    },
  };
  const bolF = (q, x, y) => (x - q.a) ** 2 + q.k * (y - q.b) ** 2 + q.c;
  const bolN = (q) => (q.r ? 1 : q.kose.length);
  // çevredeki konum -> nokta ve yürüyüş yönü
  const bolNk = (q, s) => {
    if (q.r) return { p: [q.r * Math.cos(TAU * s), q.r * Math.sin(TAU * s)], d: [-Math.sin(TAU * s), Math.cos(TAU * s)], i: 0 };
    const n = q.kose.length;
    const i = Math.min(n - 1, Math.floor(s + 1e-9));
    const [a, b] = [q.kose[i], q.kose[(i + 1) % n]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { p: [a[0] + (s - i) * (b[0] - a[0]), a[1] + (s - i) * (b[1] - a[1])], d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], i };
  };
  V.reg.sinirGez = function (host) {
    const c = A.kart(host, 'Bölgenin sınırında gezen nokta ve aday tablosu');
    let q = BOL.ucgen;
    let mod = 'gez';
    let s = 0.3;
    let sv = 0; // seviye kaydırıcısı
    let gor = new Set();
    let ic = false; // içerideki noktaya bakılıyor
    const us = satir(c);
    A.secim(us, 'Bölge', Object.entries(BOL).map(([k, v]) => [k, v.ad]), 'ucgen', (k) => { q = BOL[k]; sifirla(); });
    const us2 = satir(c);
    const modSec = A.secim(us2, 'Bakış', [['gez', 'Sınırda gez'], ['sev', 'Seviye eğrisini büyüt']], 'gez', (k) => { mod = k; ic = false; sv = q.c + 0.3; kur(); ciz(); });
    const [sol, sag] = iki(c);
    let S;
    const yazi = A.canli();
    const g = el('div', 'k11-graf');
    const kay = el('div', 'ak-kaylar k11-tek');
    c.append(kay);
    sag.append(yazi, g);
    const r = satir(c);
    A.dugme(r, 'Sonraki aday', () => {
      if (mod !== 'gez') { mod = 'gez'; modSec('gez'); kur(); }
      const n = q.aday.findIndex((_, i) => !gor.has(i));
      if (n < 0) return ciz();
      gor.add(n);
      ic = q.aday[n][3] === null;
      if (!ic) { s = q.aday[n][3]; K.set(s); }
      ciz();
    }, 'primary-soft');
    A.dugme(r, 'Tabloyu boşalt', () => { gor = new Set(); ic = false; ciz(); });
    const tab = el('div', 'k11-tabsar');
    c.append(tab);
    let K;
    const uc = () => q.aday.map((a) => bolF(q, a[0], a[1]));
    const kur = () => {
      kay.innerHTML = '';
      const mx = Math.max(...uc());
      K = mod === 'gez'
        ? A.kaydir(kay, 'Sınırdaki yer', { min: 0, max: bolN(q), step: bolN(q) / 600, val: s, yaz: (v) => vir(...bolNk(q, v).p) }, (v) => {
            // geçilen adayları topla
            const [a, b] = [Math.min(s, v), Math.max(s, v)];
            q.aday.forEach((k, i) => { if (k[3] !== null && k[3] >= a - 1e-6 && k[3] <= b + 1e-6) gor.add(i); });
            s = v;
            ic = false;
            ciz();
          })
        : A.kaydir(kay, 'Seviye c', { min: q.c - (mx - q.c) * 0.1, max: mx + (mx - q.c) * 0.2, step: (mx - q.c) / 200, val: sv }, (v) => { sv = v; ciz(); });
    };
    const sifirla = () => {
      s = q.r ? 0.12 : 0.3;
      sv = q.c + 0.3;
      gor = new Set();
      ic = false;
      sol.innerHTML = '';
      S = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 400, aciklama: `${q.ad}: bölge, seviye eğrisi ve gezen nokta` });
      lej(sol, [['mavi', 'bölge'], ['turuncu', 'seviye eğrisi'], ['mor', 'gezen nokta']]);
      kur();
      ciz();
    };
    const elips = (c0) => {
      const R = Math.sqrt(Math.max(0, c0 - q.c));
      return { t: 'egri', renk: 'turuncu', kesik: true, f: (t) => [q.a + R * Math.cos(t), q.b + (R / Math.sqrt(q.k)) * Math.sin(t)] };
    };
    function ciz() {
      const F = uc();
      const mn = Math.min(...F);
      const mx = Math.max(...F);
      const tam = gor.size === q.aday.length;
      const cevre = q.r ? Array.from({ length: 90 }, (_, i) => bolNk(q, i / 90).p) : q.kose;
      const N = [{ t: 'cokgen', p: cevre, renk: 'mavi', donuk: 0.13 }, { t: 'cizgi', p: cevre, kapali: true, renk: 'mavi' }];
      gor.forEach((i) => {
        const [x, y] = q.aday[i];
        const renk = tam && sifir(F[i] - mx) ? 'kirmizi' : tam && sifir(F[i] - mn) ? 'yesil' : 'gri';
        // değer etiketi noktanın dış yanına: merkezden uzağa
        const yon = [x - q.a, y - q.b];
        const L = Math.hypot(...yon);
        const kay2 = ((q.x[1] - q.x[0]) * 0.04) / (L || 1);
        N.push({ t: 'nokta', p: [x, y], renk }, { t: 'etiket', p: L ? [x + kay2 * yon[0], y + kay2 * yon[1]] : [x, y], ad: say(F[i]), renk, yon: L ? yon : [0, 1] });
      });
      if (mod === 'sev') {
        const R2 = sv - q.c;
        if (R2 > 0) N.push(elips(sv));
        S.ciz(N);
        const e = (mx - mn) / 150;
        const h = R2 < -e ? `c = ${say(sv)} seviyesi hiçbir yerde yok. f en az ${say(q.c)} olabilir.`
          : R2 < e ? `<b>c = ${say(mn)}:</b> seviye eğrisi tek noktaya indi. Orası ${vir(q.a, q.b)}, bölgenin içinde. <b>Mutlak minimum ${say(mn)}.</b>`
          : sv < mx - e ? 'Eğrinin bir parçası bölgenin içinde. Demek ki f bu değeri bölgede alıyor. Biraz daha büyütebilirsin.'
          : sv <= mx + e ? `<b>c = ${say(mx)}:</b> eğri bölgeye son kez değiyor. <b>Mutlak maksimum ${say(mx)}.</b> ${q.r ? 'Burada eğri çembere teğet.' : 'Değdiği yerler köşe. Köşeden geçiyor, kenara teğet değil.'}`
          : 'Eğri bölgenin tamamen dışına çıktı. f bu değeri bölgede hiç almıyor.';
        yazi.innerHTML = `<p class="ak-h">f = ${m(q.yaz)} = <b>${say(sv)}</b></p><p>${h}</p><p>Seviye eğrisi ${q.k === 1 ? 'çemberdir' : 'elipstir'}, merkezi içerideki kritik nokta. Büyüdükçe f artar.</p>`;
        g.innerHTML = '';
      } else {
        const { p, d, i } = bolNk(q, s);
        const [x, y] = ic ? [q.a, q.b] : p;
        const f = bolF(q, x, y);
        if (f - q.c > 1e-6) N.push(elips(f));
        N.push({ t: 'nokta', p: [x, y], renk: 'mor', r: 6.5 });
        S.ciz(N);
        const n = bolN(q);
        const tv = 2 * (x - q.a) * d[0] + 2 * q.k * (y - q.b) * d[1];
        const kose = !q.r && sifir(s - Math.round(s), 1e-3);
        const [kad, kde, kf] = q.kenar[i];
        const uzak = 0.02 * (mx - mn);
        const h = ic
          ? '<b>İçerideki kritik nokta.</b> İki kısmi türev de 0. Seviye eğrisi burada tek noktaya iner.'
          : kose
            ? '<b>Köşe.</b> İki kenar burada birleşiyor. Grafik kırılıyor, türevin 0 olması gerekmez. Köşe bu yüzden ayrıca aday olur.'
            : Math.abs(tv) < uzak
              ? '<b>Türev 0.</b> Grafik burada yatay, seviye eğrisi sınıra teğet. Bu nokta aday.'
              : tv > 0 ? 'Yürüdükçe f <b>artıyor</b>. Seviye eğrisi kenarı kesiyor, ilerisi daha büyük. Burası aday değil.' : 'Yürüdükçe f <b>azalıyor</b>. Seviye eğrisi kenarı kesiyor, gerisi daha büyük. Burası aday değil.';
        yazi.innerHTML = `<p class="ak-h">${ic ? 'İçerisi' : `${kad}: ${m(kde)}<br>${q.r ? 'Çemberin üstünde' : 'Bu kenarda'} f = ${m(kf)}`}<br>Nokta ${vir(x, y)}, &nbsp;f = <b>${say(f)}</b></p><p>${h}</p>`;
        const pay = (mx - mn) * 0.12;
        graf(g, {
          x: [0, n], y: [mn - pay, mx + pay], ad: 'sınır boyunca yer', dik: 'f', aciklama: 'Sınır boyunca f grafiği',
          dikey: q.r ? [] : Array.from({ length: n + 1 }, (_, k) => ({ x: k, ad: k === 0 || k === n ? '' : 'köşe' })),
          cizgi: [{ f: (t) => bolF(q, ...bolNk(q, t).p), renk: 'turuncu' }],
          nokta: [
            ...[...gor].filter((k) => q.aday[k][3] !== null).map((k) => ({ p: [q.aday[k][3], F[k]], renk: 'gri', r: 3.4 })),
            ...(ic ? [] : [{ p: [s, f], renk: 'mor', r: 5.5, ad: say(f) }]),
          ],
        });
      }
      tab.innerHTML =
        `<table class="k11-tab"><thead><tr><th>Aday</th><th>Nereden?</th><th>f</th></tr></thead><tbody>${q.aday
          .map(([x, y, t], k) => (gor.has(k) ? `<tr class="${tam && sifir(F[k] - mx) ? 'mx' : tam && sifir(F[k] - mn) ? 'mn' : ''}"><td>${vir(x, y)}</td><td>${t}</td><td>${say(F[k])}</td></tr>` : `<tr class="bos"><td>?</td><td>${t.replace(/,.*/, '')}</td><td></td></tr>`))
          .join('')}</tbody></table>` +
        `<p class="viz-hint">${tam ? `Tablo tamam. En büyük değer <b>${say(mx)}</b>, en küçük değer <b>${say(mn)}</b>.` : `${gor.size} / ${q.aday.length} aday bulundu. Nokta bir adayın üstünden geçince tabloya yazılır.`}</p>`;
    }
    sifirla();
  };

  // ================================================================ 2) Yüzeyde gezen nokta, uzaklık
  const YUZ = {
    koni: {
      ad: 'Koni (Soru 11.2)', yaz: 'z = √(x^2 + y^2)', P: [1, 1, 0], x: [-1, 2], y: [-1, 2], ilk: [1.4, -0.4], en: [0.5, 0.5], kapsam: 2.5, merkez: [0.2, 0.2, 0.9], eksen: 2.2, bakis: [-38, 14],
      z: (x, y) => Math.hypot(x, y), g: (x, y) => [4 * x - 2, 4 * y - 2], n: (x, y) => [x, y, -Math.hypot(x, y)],
      yuz: { f: (r, t) => [r * Math.cos(t), r * Math.sin(t), r], s: [0, 2.1], q: [0, TAU], ns: 8, nq: 28 },
      son: 'Q(1/2, 1/2, √2/2), d = 1',
    },
    duzlem: {
      ad: 'Düzlem (İkiz 11.3)', yaz: '2x + y + 2z = 9', P: [0, 0, 0], x: [0, 4], y: [-1, 3], ilk: [0.6, 2.4], en: [2, 1], kapsam: 4.6, merkez: [1.3, 0.8, 1.7], eksen: 4, bakis: [-30, 14],
      z: (x, y) => (9 - 2 * x - y) / 2, g: (x, y) => [4 * x + y - 9, x + 2.5 * y - 4.5], n: () => [2, 1, 2],
      yuz: { f: (x, y) => [x, y, (9 - 2 * x - y) / 2], s: [0, 4], q: [-1, 3], ns: 8, nq: 8 },
      son: 'Q(2, 1, 2), d = 3',
    },
    parab: {
      ad: 'Paraboloid (İkiz 11.4)', yaz: 'z = x^2 + y^2', P: [0, 0, 2], x: [-1.6, 1.6], y: [-1.6, 1.6], ilk: [0.4, 0.3], en: [Math.sqrt(0.75), Math.sqrt(0.75)], kapsam: 2.6, merkez: [0, 0, 1.35], eksen: 2, bakis: [30, 14],
      z: (x, y) => x * x + y * y, g: (x, y) => [2 * x * (2 * x * x + 2 * y * y - 3), 2 * y * (2 * x * x + 2 * y * y - 3)], n: (x, y) => [2 * x, 2 * y, -1],
      yuz: { f: (r, t) => [r * Math.cos(t), r * Math.sin(t), r * r], s: [0, 1.65], q: [0, TAU], ns: 8, nq: 28 },
      cember: Math.sqrt(1.5), son: 'x² + y² = 3/2 çemberinin her noktası, d = √7/2 ≈ 1,323',
    },
  };
  const yuzD2 = (q, x, y) => (x - q.P[0]) ** 2 + (y - q.P[1]) ** 2 + (q.z(x, y) - q.P[2]) ** 2;
  V.reg.yuzeyUzak = function (host) {
    const c = A.kart(host, 'Yüzeydeki noktanın verilen noktaya uzaklığı');
    let q = YUZ.koni;
    let o = q.ilk.slice();
    let S;
    let K = [];
    let enk; // görülen en kısa
    const us = satir(c);
    A.secim(us, 'Yüzey', Object.entries(YUZ).map(([k, v]) => [k, v.ad]), 'koni', (k) => { q = YUZ[k]; kur(); });
    const [sol, sag] = iki(c);
    const yazi = A.canli();
    sag.append(yazi);
    const kay = satir(c, 'ak-kaylar');
    const r = satir(c);
    const git = (a) => { o = a.slice(); K.forEach((k, i) => k.set(o[i])); ciz(); };
    A.dugme(r, 'En yakın noktaya git', () => git(q.en), 'primary-soft');
    A.dugme(r, 'Başa dön', () => { enk = Infinity; git(q.ilk); });
    const kur = () => {
      sol.innerHTML = '';
      S = V.Uzay(sol, { kapsam: q.kapsam, merkez: q.merkez, eksen: q.eksen, bakis: q.bakis, oran: 0.86, enCok: 420, cetvel: false, aciklama: `${q.ad}: yüzey, P noktası ve yüzeydeki Q` });
      lej(sol, [['mavi', 'yüzey'], ['kirmizi', 'verilen nokta P'], ['turuncu', 'uzaklık PQ']]);
      kay.innerHTML = '';
      o = q.ilk.slice();
      enk = Infinity;
      K = ['x', 'y'].map((ad, i) => A.kaydir(kay, `Q'nun ${ad} koordinatı`, { min: q[ad][0], max: q[ad][1], step: 0.05, val: o[i] }, (v) => { o[i] = v; ciz(); }));
      ciz();
    };
    function ciz() {
      const [x, y] = o;
      const z = q.z(x, y);
      const Q = [x, y, z];
      const d2 = yuzD2(q, x, y);
      const d = Math.sqrt(d2);
      const [gx, gy] = q.g(x, y);
      enk = Math.min(enk, d);
      const N = [{ t: 'yuzey', renk: 'mavi', donuk: 0.13, ...q.yuz }];
      if (q.cember) N.push({ t: 'egri', renk: 'yesil', kesik: true, f: (t) => [q.cember * Math.cos(t), q.cember * Math.sin(t), 1.5] });
      N.push({ t: 'cizgi', p: [q.P, Q], renk: 'turuncu' }, { t: 'nokta', p: q.P, ad: 'P', renk: 'kirmizi' }, { t: 'nokta', p: Q, ad: 'Q', renk: 'mor' });
      S.ciz(N);
      const n = q.n(x, y);
      const pq = A.cik(Q, q.P);
      const co = Math.abs(A.nok(n, pq)) / ((A.boy(n) || 1) * (A.boy(pq) || 1));
      const aci = (Math.asin(Math.min(1, co)) * 180) / Math.PI; // PQ ile yüzey arasındaki açı
      const e = 0.13;
      const yon = (t, ad) => (Math.abs(t) < e ? `f<sub>${ad}</sub> ≈ 0: ${ad} yönünde düzelecek bir şey yok.` : t > 0 ? `f<sub>${ad}</sub> &gt; 0: ${ad}'i <b>küçültürsen</b> yaklaşırsın.` : `f<sub>${ad}</sub> &lt; 0: ${ad}'i <b>büyütürsen</b> yaklaşırsın.`).replace("y'i", "y'yi");
      const son = Math.abs(gx) < e && Math.abs(gy) < e;
      const tepe = q.cember && x * x + y * y < 0.01;
      yazi.innerHTML =
        `<p class="ak-h">${m(q.yaz)}<br>Q = ${A.vek(Q)}<br>d^2 = f(x, y) = <b>${say(d2, 3)}</b><br>d = <b>${say(d, 3)}</b> <small>(şimdiye kadarki en kısa: ${say(enk, 3)})</small></p>`.replace('d^2', 'd<sup>2</sup>') +
        (son
          ? tepe
            ? '<p><b>İki kısmi türev de 0, ama en yakın yer burası değil.</b> Tepe noktasında d = 2. Hangi yöne gitsen uzaklık kısalıyor. Bu yüzden kritik nokta bulunca durma, değerleri karşılaştır.</p>'
            : `<p><b>İki kısmi türev de 0: en yakın nokta.</b> ${q.son}.</p>`
          : `<p>${yon(gx, 'x')}<br>${yon(gy, 'y')}</p>`) +
        `<p>PQ ile yüzey arasındaki açı: <b>${tepe || d < 1e-6 ? '90' : say(aci, 0)}°</b>. ${tepe ? '' : aci > 88.5 ? 'Bağlantı yüzeye dik.' : 'Dik değil, demek ki daha kısa bir yol var.'}</p>`;
    }
    kur();
  };

  // ================================================================ 3) İki nehir: iki uç da hareketli
  const KAN = {
    nehir: { ad: 'İki nehir (Soru 11.3)', c0: 0, M: 1, n: -2, u: [-1.2, 1.4], v: [0.2, 3], ilk: [-0.6, 2.4], en: [0.5, 1.375], x: [-1.9, 3.4], y: [-1.9, 2.3], yaz: ['y = x^2', 'x − y = 2'], son: 'P(1/2, 1/4), Q(11/8, −5/8), |PQ| = 7√2/8 ≈ 1,237' },
    ikiz: { ad: 'İkiz 11.5', c0: 1, M: 2, n: -2, u: [-1, 1.7], v: [0.6, 2.8], ilk: [-0.4, 2.4], en: [1, 1.8], x: [-1.9, 3.7], y: [-1, 3.9], yaz: ['y = x^2 + 1', 'y = 2x − 2'], son: 'P(1, 2), Q(9/5, 8/5), |PQ| = 2√5/5 ≈ 0,894' },
  };
  const kanD2 = (q, u, v) => (u - v) ** 2 + (u * u + q.c0 - q.M * v - q.n) ** 2;
  const kanG = (q, u, v) => { const w = u * u + q.c0 - q.M * v - q.n; return [2 * (u - v) + 4 * u * w, -2 * (u - v) - 2 * q.M * w]; };
  const kanV = (q, u) => (u + q.M * (u * u + q.c0 - q.n)) / (1 + q.M * q.M); // P sabitken en iyi v: dikme ayağı
  const kanU = (q, v) => {
    let iyi = q.u[0];
    for (let i = 0; i <= 400; i++) { const t = q.u[0] + ((q.u[1] - q.u[0]) * i) / 400; if (kanD2(q, t, v) < kanD2(q, iyi, v)) iyi = t; }
    for (let i = 0; i < 20; i++) { const w = iyi * iyi + q.c0 - q.M * v - q.n; const tt = 2 + 4 * w + 8 * iyi * iyi; if (tt > 1e-6) iyi -= kanG(q, iyi, v)[0] / tt; }
    return Math.max(q.u[0], Math.min(q.u[1], iyi));
  };
  V.reg.kanal = function (host) {
    const c = A.kart(host, 'İki eğri arasındaki bağlantı');
    let q = KAN.nehir;
    let [u, v] = q.ilk;
    let S;
    let K = [];
    let not = '';
    const us = satir(c);
    A.secim(us, 'Soru', Object.entries(KAN).map(([k, x]) => [k, x.ad]), 'nehir', (k) => { q = KAN[k]; kur(); });
    const [sol, sag] = iki(c);
    const yazi = A.canli();
    sag.append(yazi);
    const kay = satir(c, 'ak-kaylar');
    const r = satir(c);
    const koy = (a, b, t) => { u = a; v = b; not = t || ''; K[0].set(u); K[1].set(v); ciz(); };
    A.dugme(r, 'P sabit, en iyi Q', () => koy(u, kanV(q, u), 'P yerinde kaldı, Q dikme ayağına kaydı. f<sub>v</sub> = 0 oldu.'), 'primary-soft');
    A.dugme(r, 'Q sabit, en iyi P', () => koy(kanU(q, v), v, 'Q yerinde kaldı, P parabolde Q\'ya en yakın yere kaydı. f<sub>u</sub> = 0 oldu.'), 'primary-soft');
    A.dugme(r, 'En kısa kanala git', () => koy(...q.en));
    A.dugme(r, 'Başa dön', () => koy(...q.ilk));
    c.append(el('p', 'viz-hint', 'İlk iki düğmeye sırayla bas. Her basışta kanal kısalır ve iki uç, iki türevin birlikte 0 olduğu yere yaklaşır.'));
    const kur = () => {
      sol.innerHTML = '';
      S = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 420, aciklama: `${q.ad}: iki eğri ve PQ bağlantısı` });
      lej(sol, [['mavi', m(q.yaz[0])], ['yesil', q.yaz[1]], ['turuncu', 'kanal PQ'], ['gri', "parabolün P'deki teğeti"]]);
      kay.innerHTML = '';
      [u, v] = q.ilk;
      not = '';
      K = [["u (P'nin apsisi)", 'u'], ["v (Q'nun apsisi)", 'v']].map(([ad, k]) => A.kaydir(kay, ad, { min: q[k][0], max: q[k][1], step: 0.005, val: k === 'u' ? u : v, yaz: (t) => say(t, 3) }, (t) => { if (k === 'u') u = t; else v = t; not = ''; ciz(); }));
      ciz();
    };
    function ciz() {
      const P = [u, u * u + q.c0];
      const Q = [v, q.M * v + q.n];
      const d = Math.sqrt(kanD2(q, u, v));
      const [fu, fv] = kanG(q, u, v);
      const y0 = (y) => (y - q.n) / q.M;
      const L = Math.hypot(1, 2 * u);
      const w = [Q[0] - P[0], Q[1] - P[1]];
      const e = 0.04;
      const N = [
        { t: 'egri', renk: 'mavi', s: [-Math.sqrt(q.y[1] - q.c0), Math.sqrt(q.y[1] - q.c0)], f: (t) => [t, t * t + q.c0] },
        { t: 'cizgi', renk: 'yesil', p: [[y0(q.y[0]), q.y[0]], [Math.min(q.x[1], y0(q.y[1])), q.M * Math.min(q.x[1], y0(q.y[1])) + q.n]] },
        { t: 'cizgi', renk: 'gri', kesik: true, ince: true, p: [[P[0] - 1.1 / L, P[1] - (2.2 * u) / L], [P[0] + 1.1 / L, P[1] + (2.2 * u) / L]] },
        { t: 'cizgi', renk: 'turuncu', p: [P, Q] },
      ];
      if (Math.abs(fv) < e) N.push({ t: 'dik', a: Q, u: [-w[0], -w[1]], v: [1, q.M], r: 0.14, renk: 'turuncu' });
      if (Math.abs(fu) < e) N.push({ t: 'dik', a: P, u: w, v: [1, 2 * u], r: 0.14, renk: 'turuncu' });
      N.push({ t: 'nokta', p: P, ad: 'P', renk: 'kirmizi', yon: [-w[0], -w[1]] }, { t: 'nokta', p: Q, ad: 'Q', renk: 'kirmizi', yon: w });
      S.ciz(N);
      const yon = (t, h, uc) => (Math.abs(t) < e ? `<b>f<sub>${h}</sub> ≈ 0.</b> Kanal ${uc} ucunda ${h === 'v' ? 'doğruya' : 'parabole'} dik.` : `f<sub>${h}</sub> = ${say(t)}: ${h}'yu <b>${t > 0 ? 'küçült' : 'büyüt'}</b>, kanal kısalır.`).replace("v'yu", "v'yi");
      const tamam = Math.abs(fu) < e && Math.abs(fv) < e;
      yazi.innerHTML =
        `<p class="ak-h">P = ${vir(...P, 3)}<br>Q = ${vir(...Q, 3)}<br>|PQ| = <b class="ak-buyuk">${say(d, 3)}</b></p>` +
        `<p>${yon(fu, 'u', 'P')}<br>${yon(fv, 'v', 'Q')}</p>` +
        `<p>Teğetin eğimi 2u = <b>${say(2 * u)}</b>, doğrunun eğimi <b>${q.M}</b>.${tamam ? '' : ' En kısa kanalda bu ikisi eşit olmalı.'}</p>` +
        (tamam ? `<p class="ak-not"><b>İki türev de 0: en kısa kanal.</b> ${q.son}. Teğet doğruya paralel.</p>` : not ? `<p class="ak-not">${not}</p>` : '');
    }
    kur();
  };

  // ================================================================ 4) Lagrange: kısıtta yürü, gradyanlar paralelleşsin
  const cos = (t) => Math.cos((t * Math.PI) / 180);
  const sin = (t) => Math.sin((t * Math.PI) / 180);
  const hip = (k, x0, x1) => (k === 0 ? [] : [1, -1].map((i) => ({ t: 'egri', renk: 'turuncu', kesik: true, s: [x0, x1], n: 90, f: (s) => [i * s, (i * k) / s] })));
  const LAG = {
    cember: {
      ad: 'Çember (Soru 11.4)', u: 'x^2 + y^2', phi: 'x^2 + y^2 + 2x − 2y + 1 = 0', x: [-3.1, 1.3], y: [-1, 2.9], t: [0, 360], ilk: 60, ok: 0.95,
      nk: (t) => [-1 + cos(t), 1 + sin(t)], tg: (t) => [-sin(t), cos(t)],
      f: (x, y) => x * x + y * y, gu: (x, y) => [2 * x, 2 * y], gp: (x, y) => [2 * x + 2, 2 * y - 2],
      sev: (k) => [{ t: 'egri', renk: 'turuncu', kesik: true, f: (s) => [Math.sqrt(k) * Math.cos(s), Math.sqrt(k) * Math.sin(s)] }],
      aday: [[135, 'en büyük: 3 + 2√2 ≈ 5,828'], [315, 'en küçük: 3 − 2√2 ≈ 0,172']],
    },
    elips: {
      ad: 'Elips (İkiz 11.6)', u: 'xy', phi: 'x^2/8 + y^2/2 − 1 = 0', x: [-4.2, 4.2], y: [-2.8, 2.8], t: [0, 360], ilk: 15, ok: 1.25,
      nk: (t) => [2 * Math.SQRT2 * cos(t), Math.SQRT2 * sin(t)], tg: (t) => [-2 * sin(t), cos(t)],
      f: (x, y) => x * y, gu: (x, y) => [y, x], gp: (x, y) => [x / 4, y],
      sev: (k) => (Math.abs(k) < 0.02 ? [{ t: 'cizgi', kesik: true, renk: 'turuncu', p: [[-4, 0], [4, 0]] }, { t: 'cizgi', kesik: true, renk: 'turuncu', p: [[0, -2.7], [0, 2.7]] }] : hip(k, Math.max(0.02, Math.abs(k) / 2.7), 4.1)),
      aday: [[45, 'en büyük: 2'], [135, 'en küçük: −2'], [225, 'en büyük: 2'], [315, 'en küçük: −2']],
    },
    dogru: {
      ad: 'Doğru: x + y = 10', u: 'xy', phi: 'x + y − 10 = 0', x: [-0.6, 11.4], y: [-0.6, 10.6], t: [0.5, 9.5], ilk: 2, ok: 2.4, adim: 0.1, eks: 'x',
      nk: (t) => [t, 10 - t], tg: () => [1, -1],
      f: (x, y) => x * y, gu: (x, y) => [y, x], gp: () => [1, 1],
      sev: (k) => hip(k, k / 10.4, 11.2).slice(0, 1),
      aday: [[5, 'en büyük: 25']],
    },
    ek6: {
      ad: 'Ek 6', u: 'x^2 + 2y^2', phi: 'x^2 + y^2 − 1 = 0', x: [-2.2, 2.2], y: [-1.75, 1.75], t: [0, 360], ilk: 35, ok: 0.62,
      nk: (t) => [cos(t), sin(t)], tg: (t) => [-sin(t), cos(t)],
      f: (x, y) => x * x + 2 * y * y, gu: (x, y) => [2 * x, 4 * y], gp: (x, y) => [2 * x, 2 * y],
      sev: (k) => [{ t: 'egri', renk: 'turuncu', kesik: true, f: (s) => [Math.sqrt(k) * Math.cos(s), Math.sqrt(k / 2) * Math.sin(s)] }],
      aday: [[0, 'en küçük: 1'], [90, 'en büyük: 2'], [180, 'en küçük: 1'], [270, 'en büyük: 2']],
    },
  };
  const birim = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  V.reg.lagrangeGez = function (host) {
    const c = A.kart(host, 'Kısıt eğrisinde yürüyüş ve iki gradyan');
    let q = LAG.cember;
    let t = q.ilk;
    let S;
    let K;
    let iz = [];
    const us = satir(c);
    A.secim(us, 'Soru', Object.entries(LAG).map(([k, x]) => [k, x.ad]), 'cember', (k) => { q = LAG[k]; kur(); });
    const [sol, sag] = iki(c);
    const yazi = A.canli();
    const g = el('div', 'k11-graf');
    sag.append(yazi, g);
    const kay = el('div', 'ak-kaylar k11-tek');
    c.append(kay);
    const r = satir(c);
    const adim = (y) => {
      const l = q.aday.map((a) => a[0]);
      const n = y > 0 ? l.find((a) => a > t + 1e-6) : [...l].reverse().find((a) => a < t - 1e-6);
      t = n === undefined ? (y > 0 ? l[0] : l[l.length - 1]) : n;
      K.set(t);
      ciz();
    };
    A.dugme(r, 'Önceki aday', () => adim(-1));
    A.dugme(r, 'Sonraki aday', () => adim(1), 'primary-soft');
    A.dugme(r, 'Başa dön', () => { iz = []; t = q.ilk; K.set(t); ciz(); });
    const kur = () => {
      sol.innerHTML = '';
      S = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 420, aciklama: `${q.ad}: kısıt eğrisi, seviye eğrisi ve iki gradyan` });
      lej(sol, [['mavi', 'kısıt eğrisi'], ['turuncu', '∇u ve u\'nun seviye eğrisi'], ['kirmizi', '∇φ'], ['yesil', "∇u'nun yürüyüş yönündeki parçası"]]);
      kay.innerHTML = '';
      t = q.ilk;
      iz = [];
      K = A.kaydir(kay, 'Kısıt eğrisi üzerindeki yer', { min: q.t[0], max: q.t[1], step: q.adim || 1, val: t, yaz: (s) => (q.eks ? `x = ${say(s)}` : say(s, 0) + '°') }, (s) => { t = s; ciz(); });
      ciz();
    };
    function ciz() {
      const p = q.nk(t);
      const T = birim(q.tg(t));
      const gu = q.gu(...p);
      const gp = q.gp(...p);
      const k = q.f(...p);
      const [bu, bp] = [birim(gu), birim(gp)];
      const par = A.nok(bu, T); // ∇u yönünün teğet üzerindeki payı
      const u1 = A.kat(q.ok, bu);
      const p1 = A.kat(q.ok * 0.72, bp);
      const aday = q.aday.find((a) => sifir(a[0] - t, 1e-6) || sifir(Math.abs(a[0] - t) - 360, 1e-6));
      if (aday && !iz.includes(aday[0])) iz.push(aday[0]);
      const egri = q.eks ? { t: 'cizgi', renk: 'mavi', p: [[0, 10], [10, 0]] } : { t: 'egri', renk: 'mavi', s: q.t, f: q.nk };
      const N = [...q.sev(k), egri];
      if (Math.abs(par) > 0.03) N.push({ t: 'cizgi', p: [A.top(p, u1), A.top(p, A.kat(par * q.ok, T))], renk: 'gri', ince: true, kesik: true }, { t: 'vektor', a: p, u: A.kat(par * q.ok, T), renk: 'yesil' });
      N.push({ t: 'vektor', a: p, u: u1, renk: 'turuncu', ad: '∇u' }, { t: 'vektor', a: p, u: p1, renk: 'kirmizi', ad: '∇φ' }, { t: 'nokta', p, renk: 'mor', r: 6 });
      S.ciz(N);
      const lam = -A.nok(gu, gp) / A.nok(gp, gp);
      const aci = (Math.acos(Math.max(-1, Math.min(1, A.nok(bu, bp)))) * 180) / Math.PI;
      yazi.innerHTML =
        `<p class="ak-h">u = ${m(q.u)}<br>Kısıt: ${m(q.phi)}<br>Nokta ${vir(...p)}, &nbsp;u = <b>${say(k, 3)}</b><br>∇u = ${vir(...gu)}, &nbsp;∇φ = ${vir(...gp)}<br>Aradaki açı: <b>${say(aci, 0)}°</b></p>` +
        (aday
          ? `<p class="ak-not"><b>Gradyanlar paralel.</b> λ = ${say(lam, 3)} ile ∇u = −λ∇φ. Seviye eğrisi kısıta teğet, yürüyüş yönünde değişim 0. Aday: ${aday[1]}.</p>`
          : Math.abs(par) < 0.06
            ? '<p>Neredeyse paralel. Aday çok yakında, bir iki adım daha kaydır.</p>'
            : `<p>Yeşil ok, ∇u'nun yürüyüş doğrultusundaki parçası. Sıfır değil: ${par > 0 ? 'ileri gidersen u <b>artar</b>' : 'ileri gidersen u <b>azalır</b>'}, ters yönde ise ${par > 0 ? 'azalır' : 'artar'}. Burası ekstremum olamaz.</p>`);
      const de = [];
      for (let i = 0; i <= 90; i++) de.push(q.f(...q.nk(q.t[0] + ((q.t[1] - q.t[0]) * i) / 90)));
      const [a, b] = [Math.min(...de), Math.max(...de)];
      graf(g, {
        x: q.t, y: [a - 0.12 * (b - a), b + 0.16 * (b - a)], ad: q.eks ? 'x' : 'eğri boyunca yer', dik: 'u', aciklama: 'Kısıt eğrisi boyunca u grafiği',
        cizgi: [{ f: (s) => q.f(...q.nk(s)), renk: 'turuncu' }],
        nokta: [...iz.map((s) => ({ p: [s, q.f(...q.nk(s))], renk: 'gri', r: 3.6 })), { p: [t, k], renk: 'mor', r: 5.5, ad: say(k) }],
      });
    }
    kur();
  };

  // ================================================================ 5) Tank: hacim sabit, boyutu değiştir
  const PI = Math.PI;
  const TNK = {
    depo: {
      ad: 'Sıcak su tankı (Soru 11.5)', h: 'R', H: 'H', V: 'V = 400 m³', birim: 'm', alan: 'm²', r: [1.8, 5.7], ilk: 2.4, en: Math.cbrt(240 / PI), ust: 520,
      yuk: (r) => 400 / (PI * r * r) - (2 * r) / 3,
      par: [['Taban', 'yesil', (r) => PI * r * r], ['Yan yüz', 'mavi', (r, h) => 2 * PI * r * h], ['Yarım küre', 'turuncu', (r) => 2 * PI * r * r]],
      art: ['taban ile kubbe', (r) => 6 * PI * r], son: 'R = H ≈ 4,243 m', oran: (r, h) => `H / R = ${say(h / r)}`,
    },
    acik: {
      ad: 'Üstü açık tank (İkiz 11.7)', h: 'x', H: 'y', V: 'V = 32 m³', birim: 'm', alan: 'm²', r: [1.6, 7], ilk: 2.2, en: 4, ust: 90,
      yuk: (r) => 32 / (r * r),
      par: [['Taban', 'yesil', (r) => r * r], ['Dört yan yüz', 'mavi', (r, h) => 4 * r * h]],
      art: ['taban', (r) => 2 * r], son: 'x = 4 m, y = 2 m, yani x = 2y', oran: (r, h) => `x / y = ${say(r / h)}`, kare: true,
    },
    kutu: {
      ad: 'Kapaklı kutu (Ek 8)', h: 'R', H: 'H', V: 'V = 54π cm³', birim: 'cm', alan: 'cm²', r: [1.4, 6], ilk: 1.8, en: 3, ust: 290,
      yuk: (r) => 54 / (r * r),
      par: [['İki kapak', 'yesil', (r) => 2 * PI * r * r], ['Yan yüz', 'mavi', (r, h) => 2 * PI * r * h]],
      art: ['kapaklar', (r) => 4 * PI * r], son: 'R = 3 cm, H = 6 cm, yani H = 2R', oran: (r, h) => `H / R = ${say(h / r)}`,
    },
  };
  const tnkA = (q, r) => q.par.reduce((s, p) => s + p[2](r, q.yuk(r)), 0);
  const tnkT = (q, r) => (tnkA(q, r + 1e-4) - tnkA(q, r - 1e-4)) / 2e-4;
  V.reg.tankBoyut = function (host) {
    const c = A.kart(host, 'Hacmi sabit tankın boyutu ve alanı');
    let q = TNK.depo;
    let r = q.ilk;
    let K;
    const us = satir(c);
    A.secim(us, 'Tank', Object.entries(TNK).map(([k, x]) => [k, x.ad]), 'depo', (k) => { q = TNK[k]; r = q.ilk; kur(); });
    const [sol, sag] = iki(c);
    const res = el('div', 'k11-tank');
    const cub = el('div', 'k11-cub');
    sol.append(res, cub);
    const yazi = A.canli();
    const g = el('div', 'k11-graf');
    sag.append(yazi, g);
    const kay = el('div', 'ak-kaylar k11-tek');
    c.append(kay);
    const sat = satir(c);
    A.dugme(sat, 'En az alana git', () => { r = q.en; K.set(r); ciz(); }, 'primary-soft');
    A.dugme(sat, 'Başa dön', () => { r = q.ilk; K.set(r); ciz(); });
    const kur = () => {
      kay.innerHTML = '';
      K = A.kaydir(kay, q.kare ? 'Taban kenarı x' : 'Yarıçap R', { min: q.r[0], max: q.r[1], step: 0.05, val: r, yaz: (s) => `${say(s, 3)} ${q.birim}` }, (s) => { r = s; ciz(); });
      ciz();
    };
    function sekil(h) {
      const W = 360;
      const Y = 250;
      const boy = (s) => q.yuk(s) + (q === TNK.depo ? s : 0);
      const en = q.kare ? 1 : 2;
      const ol = Math.min(190 / (1.5 * boy(q.en)), 250 / (en * q.r[1]));
      const olc = Math.min(ol, 200 / boy(r));
      const w = (en * r * olc) / 2;
      const hh = h * olc;
      const x = W / 2;
      const t = Y - 24;
      const ey = q.kare ? 0 : w * 0.2;
      let s = '';
      if (q.kare) {
        const k = w * 0.55;
        s += `<path class="k11-y r-mavi" d="M${f1(x - w)},${f1(t)}v${f1(-hh)}h${f1(2 * w)}v${f1(hh)}z"/><path class="k11-y r-mavi" d="M${f1(x + w)},${f1(t)}v${f1(-hh)}l${f1(k)},${f1(-k * 0.6)}v${f1(hh)}z"/>`;
        s += `<path class="k11-c r-yesil" d="M${f1(x - w)},${f1(t)}h${f1(2 * w)}l${f1(k)},${f1(-k * 0.6)}"/><path class="k11-c kes r-mavi" d="M${f1(x - w)},${f1(t - hh)}l${f1(k)},${f1(-k * 0.6)}h${f1(2 * w)}"/>`;
      } else {
        s += `<path class="k11-y r-mavi" d="M${f1(x - w)},${f1(t)}v${f1(-hh)}h${f1(2 * w)}v${f1(hh)}a${f1(w)},${f1(ey)} 0 0 1 ${f1(-2 * w)},0z"/><path class="k11-c r-yesil" d="M${f1(x - w)},${f1(t)}a${f1(w)},${f1(ey)} 0 0 0 ${f1(2 * w)},0"/>`;
        if (q === TNK.depo) s += `<path class="k11-y r-turuncu" d="M${f1(x - w)},${f1(t - hh)}a${f1(w)},${f1(w)} 0 0 1 ${f1(2 * w)},0a${f1(w)},${f1(ey)} 0 0 1 ${f1(-2 * w)},0z"/>`;
        else s += `<ellipse class="k11-y r-yesil" cx="${x}" cy="${f1(t - hh)}" rx="${f1(w)}" ry="${f1(ey)}"/>`;
      }
      s += `<line class="k11-olc" x1="${f1(x - w - 12)}" y1="${f1(t)}" x2="${f1(x - w - 12)}" y2="${f1(t - hh)}"/><text class="k11-ol" text-anchor="end" x="${f1(x - w - 18)}" y="${f1(t - hh / 2 + 4)}">${q.H} = ${say(h)}</text>`;
      s += `<line class="k11-olc" x1="${f1(q.kare ? x - w : x)}" y1="${f1(t + ey + 7)}" x2="${f1(x + w)}" y2="${f1(t + ey + 7)}"/><text class="k11-ol" text-anchor="start" x="${f1(x + w + 7)}" y="${f1(t + ey + 11)}">${q.h} = ${say(r)}</text>`;
      res.innerHTML = `<svg viewBox="0 0 ${W} ${Y + 22}" role="img" aria-label="Tankın yandan görünüşü">${s}</svg>`;
    }
    function ciz() {
      const h = q.yuk(r);
      const P = q.par.map(([ad, renk, f]) => [ad, renk, f(r, h)]);
      const top = P.reduce((s, p) => s + p[2], 0);
      const tv = tnkT(q, r);
      const ar = q.art[1](r);
      const az = ar - tv;
      const mn = tnkA(q, q.en);
      sekil(h);
      const mx = Math.max(...[q.r[0], q.r[1]].map((s) => tnkA(q, s)));
      cub.innerHTML = P.map(([ad, renk, a]) => `<div class="r-${renk}"><span>${ad}</span><b>${say(a, 1)}</b><i style="width:${f1(Math.min(100, (100 * a) / mx))}%"></i></div>`).join('');
      const son = Math.abs(r - q.en) < 0.026;
      yazi.innerHTML =
        `<p class="ak-h">${q.V} <small>(hep aynı)</small><br>${q.h} = ${say(r, 3)} ${q.birim}, &nbsp;${q.H} = ${say(h, 3)} ${q.birim}, &nbsp;${q.oran(r, h)}<br>Toplam alan: <b class="ak-buyuk">${say(top, 1)}</b> ${q.alan}</p>` +
        (son
          ? `<p class="ak-not"><b>En az malzeme.</b> ${q.son}. ${q.h} artınca bir yandan kazandığın, öbür yandan kaybettiğine eşit: türev 0.</p>`
          : tv < 0
            ? `<p><b>${q.h}'${q.h === 'R' ? 'yi' : 'i'} büyüt.</b> Tank ince uzun, alanın çoğu yan yüzde. ${q.h} biraz artınca yan yüz birim başına ${say(az, 0)} ${q.alan} azalıyor, ${q.art[0]} yalnız ${say(ar, 0)} ${q.alan} artıyor.</p>`
            : `<p><b>${q.h}'${q.h === 'R' ? 'yi' : 'i'} küçült.</b> Tank geniş ve basık. ${q.h} biraz artınca ${q.art[0]} birim başına ${say(ar, 0)} ${q.alan} artıyor, yan yüz yalnız ${say(az, 0)} ${q.alan} azalıyor.</p>`) +
        (son ? '' : `<p>En iyisinden ${say(top - mn, 1)} ${q.alan} fazla.</p>`);
      graf(g, {
        x: q.r, y: [mn - (q.ust - mn) * 0.15, q.ust], ad: q.h, dik: 'Toplam alan A', aciklama: 'Boyuta göre toplam alan grafiği',
        cizgi: [{ f: (s) => tnkA(q, s), renk: 'turuncu' }],
        teget: [{ p: [r, top], m: tv, renk: 'mor' }],
        nokta: [{ p: [r, top], renk: 'mor', r: 5.5, ad: say(top, 1) }],
      });
    }
    kur();
  };

  V.k11 = { BOL, bolF, bolNk, YUZ, yuzD2, KAN, kanD2, kanG, kanV, kanU, LAG, TNK, tnkA, tnkT }; // tex/dogrula/konu11.py sınar
})();

/* Konu 12 arayüzleri: riemannKutu, dilimFubini, bolgeTara, sinirKur, siraDegis */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say } = A;
  const K = (x) => Math.sqrt(Math.max(0, x));
  const rk = (r, t) => `<span class="rk r-${r}">${t}</span>`;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  // kaydırıcıyı a'dan b'ye yürüt; hareket azaltılmışsa doğrudan sona git
  function yurut(a, b, ms, fn) {
    let id = 0;
    const dur = () => {
      cancelAnimationFrame(id);
      id = 0;
    };
    if (A.azalt()) fn(b);
    else {
      const t0 = performance.now();
      const adim = (t) => {
        const s = Math.max(0, Math.min(1, (t - t0) / ms));
        fn(a + (b - a) * s);
        id = s < 1 ? requestAnimationFrame(adim) : 0;
      };
      id = requestAnimationFrame(adim);
    }
    return dur;
  }

  // ================================================================ 1) Riemann toplamı, 3B kutular
  const RIE = {
    a: { ad: 'f = x² + y', f: (x, y) => x * x + y, g: 28 / 3, gy: '28/3', yon: 'büyüyor', en: ['en alçak', 'en yüksek'] },
    b: { ad: 'f = 6 − x² − y', f: (x, y) => 6 - x * x - y, g: 44 / 3, gy: '44/3', yon: 'küçülüyor', en: ['en yüksek', 'en alçak'] },
  };
  const NOK = { sol: ['Sol alt köşe', 0], orta: ['Orta nokta', 0.5], sag: ['Sağ üst köşe', 1] };
  const rieT = (q, n, e) => {
    const d = 2 / n;
    let t = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) t += q.f((i + e) * d, (j + e) * d);
    return t * d * d;
  };
  V.reg.riemannKutu = function (host) {
    const c = A.kart(host, 'Riemann toplamı: kutular ve yüzey');
    let k = 'a';
    let no = 'orta';
    let n = 2;
    let yuz = true;
    let eski = null;
    const ust = satir(c, 'k12-ust');
    A.secim(ust, 'Fonksiyon', Object.entries(RIE).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), (eski = null), ciz()));
    A.secim(ust, 'Seçilen nokta', Object.entries(NOK).map(([a, q]) => [a, q[0]]), no, (v) => ((no = v), (eski = null), ciz()));
    const [sol, sag] = iki(c);
    const XY = 1.9; // taban genişliği ekranda büyütülür, yükseklik küçültülür
    const Z = 0.62;
    const M = (x, y, z) => [x * XY, y * XY, z * Z];
    const S = V.Uzay(sol, { kapsam: 3.7, merkez: [1.8, 1.8, 1.35], eksen: [4.4, 4.4, 4.1], cetvel: false, izgara: false, oran: 0.86, bakis: [38, 24] });
    const kay = satir(c, 'ak-kaylar k12-tek');
    const kn = A.kaydir(kay, 'Bir yöndeki parça sayısı n', { min: 1, max: 10, val: n }, (v) => {
      eski = [n, Math.abs(rieT(RIE[k], n, NOK[no][1]) - RIE[k].g)];
      n = v;
      ciz();
    });
    const r = satir(c);
    const by = A.dugme(r, 'Yüzeyi gizle', () => {
      yuz = !yuz;
      by.textContent = yuz ? 'Yüzeyi gizle' : 'Yüzeyi göster';
      ciz();
    });
    A.dugme(r, 'n = 1', () => (kn.set(1), (n = 1), (eski = null), ciz()));
    A.dugme(r, 'n = 10', () => (kn.set(10), (n = 10), (eski = null), ciz()));
    function ciz() {
      const q = RIE[k];
      const e = NOK[no][1];
      const d = 2 / n;
      const L = [];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const [x0, x1, y0, y1] = [i * d, (i + 1) * d, j * d, (j + 1) * d];
          const z = q.f((i + e) * d, (j + e) * d);
          if (z < 1e-9) {
            L.push({ t: 'cokgen', p: [M(x0, y0, 0), M(x1, y0, 0), M(x1, y1, 0), M(x0, y1, 0)], renk: 'mavi k12-t', donuk: 0.35 });
            continue;
          }
          const yan = (a, b, cls) => L.push({ t: 'cokgen', p: [M(a[0], a[1], 0), M(b[0], b[1], 0), M(b[0], b[1], z), M(a[0], a[1], z)], renk: 'mavi ' + cls, donuk: 0.92 });
          yan([x1, y0], [x1, y1], 'k12-y1');
          yan([x0, y0], [x0, y1], 'k12-y1');
          yan([x0, y1], [x1, y1], 'k12-y2');
          yan([x0, y0], [x1, y0], 'k12-y2');
          L.push({ t: 'cokgen', p: [M(x0, y0, z), M(x1, y0, z), M(x1, y1, z), M(x0, y1, z)], renk: 'mavi k12-t', donuk: 0.95 });
          if (n <= 4) L.push({ t: 'nokta', p: M((i + e) * d, (j + e) * d, z), renk: 'kirmizi', r: 3.5 });
        }
      if (yuz) L.push({ t: 'yuzey', renk: 'turuncu', donuk: 0.22, ns: 12, nq: 12, s: [0, 2], q: [0, 2], f: (x, y) => M(x, y, q.f(x, y)) });
      L.push({ t: 'etiket', p: M(2, 0, 0), ad: '2', renk: 'gri', yon: [-1, 0.2] }, { t: 'etiket', p: M(0, 2, 0), ad: '2', renk: 'gri', yon: [0.3, 1] });
      S.ciz(L);
      const T = rieT(q, n, e);
      const h = T - q.g;
      S.aciklama(`${q.ad}, ${n * n} kutu, toplam ${say(T, 3)}`);
      let y = `<table class="k12-tab"><tbody><tr><td>Parça sayısı n · n</td><td>${n * n}</td></tr><tr><td>Bir parçanın alanı ΔA</td><td>${say(d, 3)} · ${say(d, 3)} = ${say(d * d, 3)}</td></tr><tr><td>Norm ‖P‖ (köşegen)</td><td>${say(d * Math.SQRT2, 3)}</td></tr><tr class="vur"><td>Kutuların toplam hacmi</td><td>${say(T, 3)}</td></tr><tr><td>Gerçek değer ${q.gy}</td><td>${say(q.g, 3)}</td></tr><tr><td>Fark</td><td>${say(h, 3)}</td></tr></tbody></table>`;
      const neden = no === 'orta' ? 'Orta nokta seçilince kutunun bir yanı yüzeyin üstüne taşar, öbür yanı altında kalır. Fazlalık ile eksiklik büyük ölçüde birbirini götürür. Bu yüzden hata küçük.' : `Bu fonksiyon sağa ve yukarı gittikçe ${q.yon}. ${NOK[no][0]} her karenin <b>${q.en[no === 'sol' ? 0 : 1]}</b> noktasıdır. Bütün kutular ${h > 0 ? 'yüzeyin üstüne taşar, toplam gerçek değerden büyük' : 'yüzeyin altında kalır, toplam gerçek değerden küçük'} çıkar.`;
      y += `<p>${neden}</p>`;
      if (eski && eski[0] !== n) y += `<p class="ak-not">n ${eski[0]} iken fark ${say(eski[1], 3)} idi, şimdi ${say(Math.abs(h), 3)}. ${n > eski[0] ? 'Norm küçüldü, kutular yüzeye daha iyi oturdu.' : 'Norm büyüdü, kutular kabalaştı.'}</p>`;
      sag.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 2) Fubini: dilimle ve topla
  const FUB = {
    f: (x, y) => 1 + (x * y) / 2,
    x: { ad: 'x sabit, önce dy', son: 3, ic: 2, A: (s) => 2 + s, V: (s) => 2 * s + (s * s) / 2, yaz: 'A(x) = 2 + x', i1: '∫ (1 + xy/2) dy, y: 0 → 2' },
    y: { ad: 'y sabit, önce dx', son: 2, ic: 3, A: (s) => 3 + (9 * s) / 4, V: (s) => 3 * s + (9 * s * s) / 8, yaz: 'A(y) = 3 + 9y/4', i1: '∫ (1 + xy/2) dx, x: 0 → 3' },
  };
  V.reg.dilimFubini = function (host) {
    const c = A.kart(host, 'Fubini: cismi dilimle, dilimleri topla');
    let k = 'x';
    let s = 1.5;
    let dur = null;
    const sec = A.secim(c, 'Dilim yönü', [['x', FUB.x.ad], ['y', FUB.y.ad]], k, (v) => git(v));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.25, merkez: [1.5, 1.1, 1.5], eksen: [3, 2, 4], eksi: 0, oran: 0.86, bakis: [40, 24] });
    const met = el('div');
    const gk = el('div', 'k12-graf');
    sag.append(met, gk);
    const G = V.Bolge(gk, { x: [-0.3, 3.4], y: [-1, 8.4], xt: [[3, '3']], yt: [[2, '2'], [5, '5']], oran: 0.62, enCok: 210 });
    const kay = satir(c, 'ak-kaylar k12-tek');
    let ks;
    const r = satir(c);
    const olustur = () => {
      kay.innerHTML = '';
      ks = A.kaydir(kay, `Dilimin yeri: ${k}`, { min: 0, max: FUB[k].son, step: 0.05, val: s }, (v) => {
        if (dur) dur();
        s = v;
        ciz();
      });
    };
    const git = (v) => {
      if (dur) dur();
      k = v;
      s = FUB[k].son / 2;
      olustur();
      ciz();
    };
    A.dugme(r, 'Dilimleri topla', () => {
      if (dur) dur();
      dur = yurut(0, FUB[k].son, 3200, (v) => {
        s = v;
        ks.set(v);
        ciz();
      });
    }, 'primary');
    A.dugme(r, 'Öbür yönde dilimle', () => {
      const v = k === 'x' ? 'y' : 'x';
      sec(v);
      git(v);
    });
    function ciz() {
      const q = FUB[k];
      const p = (a, b, z) => (k === 'x' ? [a, b, z] : [b, a, z]); // a: dilimin yeri, b: dilim boyunca
      const f = (a, b) => (k === 'x' ? FUB.f(a, b) : FUB.f(b, a));
      const L = [{ t: 'yuzey', renk: 'mavi', donuk: 0.1, ns: 10, nq: 8, s: [0, 3], q: [0, 2], f: (x, y) => [x, y, FUB.f(x, y)] }];
      [[3, 0], [0, 2], [3, 2], [0, 0]].forEach(([x, y]) => L.push({ t: 'cizgi', p: [[x, y, 0], [x, y, FUB.f(x, y)]], renk: 'gri', ince: true }));
      const ns = 14;
      if (s > 0.01)
        for (let i = 0; i < ns; i++) {
          const [a0, a1] = [(s * i) / ns, (s * (i + 1)) / ns];
          [0, q.ic].forEach((b) => L.push({ t: 'cokgen', p: [p(a0, b, 0), p(a1, b, 0), p(a1, b, f(a1, b)), p(a0, b, f(a0, b))], renk: 'yesil', donuk: 0.3 }));
          for (let j = 0; j < 4; j++) {
            const [b0, b1] = [(q.ic * j) / 4, (q.ic * (j + 1)) / 4];
            L.push({ t: 'cokgen', p: [p(a0, b0, f(a0, b0)), p(a1, b0, f(a1, b0)), p(a1, b1, f(a1, b1)), p(a0, b1, f(a0, b1))], renk: 'yesil', donuk: 0.34 });
          }
        }
      L.push({ t: 'cokgen', p: [p(s, 0, 0), p(s, q.ic, 0), p(s, q.ic, f(s, q.ic)), p(s, 0, f(s, 0))], renk: 'turuncu', donuk: 0.72 });
      L.push({ t: 'cizgi', kapali: true, p: [p(s, 0, 0), p(s, q.ic, 0), p(s, q.ic, f(s, q.ic)), p(s, 0, f(s, 0))], renk: 'turuncu' });
      S.ciz(L);
      const bit = Math.abs(s - q.son) < 1e-9;
      S.aciklama(`${k} = ${say(s)} dilimi, alanı ${say(q.A(s))}, toplanan hacim ${say(q.V(s))}`);
      const o = k === 'x' ? 'y' : 'x';
      met.innerHTML =
        `<p><b>1. ${rk('turuncu', 'Dilimin alanı')}.</b> ${k} = ${say(s)} sabit, ${o} değişiyor:</p><p class="ak-h">${q.i1}<br>${q.yaz} = <b>${say(q.A(s))}</b></p>` +
        `<p><b>2. ${rk('yesil', 'Toplanan hacim')}.</b> 0'dan ${say(s)}'${ek(s)} kadar olan dilimler: <b>${say(q.V(s))}</b>. Grafikte bu sayı, ${q.yaz.slice(0, 4)} çizgisinin altındaki yeşil alandır.</p>` +
        (bit ? `<p class="ak-not">Bütün dilimler toplandı: <b>10,5 = 21/2</b>. ${k === 'x' ? 'Şimdi öbür yönde dilimle, sayı değişecek mi?' : 'x yönünde de 21/2 çıkıyor. Cisim aynı, yalnız kesme yönü değişti.'}</p>` : '');
      G.kur({ x: [-0.09 * q.son * 1.2, q.son * 1.13], xt: [[q.son, String(q.son)]], yt: k === 'x' ? [[2, '2'], [5, '5']] : [[3, '3'], [7.5, '7,5']] });
      G.ciz([
        { t: 'alan', p: [[0, 0], [s, 0], [s, q.A(s)], [0, q.A(0)]], renk: 'yesil', donuk: 0.35 },
        { t: 'cizgi', p: [[0, q.A(0)], [q.son, q.A(q.son)]], renk: 'mavi' },
        { t: 'cizgi', p: [[s, 0], [s, q.A(s)]], renk: 'turuncu', kalin: true },
        { t: 'etiket', p: [q.son * 0.35, q.A(q.son * 0.35)], ad: q.yaz, renk: 'mavi', yon: [-0.3, 1] },
      ]);
      G.aciklama(`Dilim alanı grafiği, ${q.yaz}`);
      // yatay eksenin adı yöne göre
      const t = G.kutu.querySelectorAll('.uz-ea');
      if (t[0]) t[0].textContent = k;
      if (t[1]) t[1].textContent = 'A';
    }
    olustur();
    ciz();
  };
  // sayıdan sonra yönelme eki: 1,5'e  2'ye  3'e
  function ek(x) {
    const y = say(x);
    const d = y[y.length - 1];
    return { 0: 'a', 1: 'e', 2: 'ye', 3: 'e', 4: 'e', 5: 'e', 6: 'ya', 7: 'ye', 8: 'e', 9: 'a' }[d];
  }

  // ================================================================ bölgeler
  // egri: ad -> [renk, f, s aralığı, yazı, etiket yeri, yön]; d (düşey) ve y (yatay) parçaları: [baş, son, 'baş', 'son', alt/sol eğri, f, yazı, üst/sağ eğri, f, yazı]
  const BOL = {
    s4: {
      ad: 'Soru 12.4', x: [-0.18, 1.3], yr: [-0.16, 1.25], xt: [[1, '1']], yt: [[1, '1']], alan: 1 / 3,
      egri: { p: ['yesil', (t) => [t, t * t], [0, 1.1], 'y = x²', [0.75, 0.5625], [1, -0.6]], q: ['mavi', (t) => [t * t, t], [0, 1.12], 'x = y²', [0.36, 0.6], [-0.6, 1]] },
      d: [[0, 1, '0', '1', 'p', (x) => x * x, 'x²', 'q', K, '√x']],
      y: [[0, 1, '0', '1', 'q', (y) => y * y, 'y²', 'p', K, '√y']],
    },
    s1: {
      ad: 'Soru 12.1', x: [-0.5, 4], yr: [-0.7, 5], xt: [[1, '1'], [3, '3']], yt: [[4, '4']], alan: 8,
      egri: { a: ['yesil', (t) => [t, 0], [1, 3], 'y = 0', [1.6, 0], [0, 1]], b: ['mavi', (t) => [t, 4], [1, 3], 'y = 4', [2, 4], [0, 1]], c: ['turuncu', (t) => [1, t], [0, 4], 'x = 1', [1, 2.8], [-1, 0]], d: ['mor', (t) => [3, t], [0, 4], 'x = 3', [3, 2.8], [1, 0]] },
      d: [[1, 3, '1', '3', 'a', () => 0, '0', 'b', () => 4, '4']],
      y: [[0, 4, '0', '4', 'c', () => 1, '1', 'd', () => 3, '3']],
    },
    s2: {
      ad: 'Soru 12.2', x: [-0.6, 4.1], yr: [-7, 11.4], xt: [[3, '3']], yt: [[1, '1'], [10, '10'], [-6, '−6']], alan: 21,
      egri: { p: ['mavi', (t) => [t, t * t + 1], [0, 3], 'y = x² + 1', [2, 5], [-1, 0.6]], l: ['yesil', (t) => [t, -2 * t], [0, 3], 'y = −2x', [1.6, -3.2], [-1, -0.6]], u: ['turuncu', (t) => [3, t], [-6, 10], 'x = 3', [3, 3], [1, 0]], e: ['mor', (t) => [0, t], [0, 1], 'x = 0', [0, 0.5], [-1, 0]] },
      d: [[0, 3, '0', '3', 'l', (x) => -2 * x, '−2x', 'p', (x) => x * x + 1, 'x² + 1']],
      y: [[-6, 0, '−6', '0', 'l', (y) => -y / 2, '−y/2', 'u', () => 3, '3'], [0, 1, '0', '1', 'e', () => 0, '0', 'u', () => 3, '3'], [1, 10, '1', '10', 'p', (y) => K(y - 1), '√(y−1)', 'u', () => 3, '3']],
    },
    s3: {
      ad: 'Soru 12.3', x: [-0.18, 1.3], yr: [-0.16, 1.25], xt: [[0.5, '1/2'], [1, '1']], yt: [[1, '1']], alan: 1 / 3,
      egri: { p: ['yesil', (t) => [t, 4 * t * t], [0, 0.55], 'y = 4x²', [0.38, 0.5776], [-1, 0.4]], q: ['mavi', (t) => [t, t * t], [0, 1.1], 'y = x²', [0.8, 0.64], [1, -0.5]], u: ['turuncu', (t) => [t, 1], [0, 1.2], 'y = 1', [0.75, 1], [0, 1]] },
      d: [[0, 0.5, '0', '1/2', 'q', (x) => x * x, 'x²', 'p', (x) => 4 * x * x, '4x²'], [0.5, 1, '1/2', '1', 'q', (x) => x * x, 'x²', 'u', () => 1, '1']],
      y: [[0, 1, '0', '1', 'p', (y) => K(y) / 2, '√y/2', 'q', K, '√y']],
    },
    s5: {
      ad: 'Soru 12.5', x: [-0.8, 5.2], yr: [-2.8, 2.2], xt: [[1, '1'], [4, '4']], yt: [[1, '1'], [-2, '−2']], alan: 4.5,
      egri: { p: ['yesil', (t) => [t * t, t], [-2.15, 1.5], 'x = y²', [2.1, 1.45], [0.5, 0.6]], l: ['mavi', (t) => [t, 2 - t], [0.2, 4.5], 'x + y = 2', [2.6, -0.6], [1, 1]] },
      d: [[0, 1, '0', '1', 'p', (x) => -K(x), '−√x', 'p', K, '√x'], [1, 4, '1', '4', 'p', (x) => -K(x), '−√x', 'l', (x) => 2 - x, '2 − x']],
      y: [[-2, 1, '−2', '1', 'p', (y) => y * y, 'y²', 'l', (y) => 2 - y, '2 − y']],
    },
    s6: {
      ad: 'Soru 12.6', x: [-0.6, 5], yr: [-1.8, 18], xt: [[2, '2'], [4, '4']], yt: [[8, '8'], [16, '16']], alan: 8,
      egri: { p: ['yesil', (t) => [t, t * t], [0, 4.1], 'y = x²', [3.4, 11.56], [1, -0.5]], q: ['turuncu', (t) => [t, 2 * t * t], [0, 2.7], 'y = 2x²', [2.55, 13], [-1, 0.4]], l: ['mavi', (t) => [t, 4 * t], [0, 4.3], 'y = 4x', [3.5, 14], [-1, 0.7]] },
      d: [[0, 2, '0', '2', 'p', (x) => x * x, 'x²', 'q', (x) => 2 * x * x, '2x²'], [2, 4, '2', '4', 'p', (x) => x * x, 'x²', 'l', (x) => 4 * x, '4x']],
      y: [[0, 8, '0', '8', 'q', (y) => K(y / 2), '√(y/2)', 'p', K, '√y'], [8, 16, '8', '16', 'l', (y) => y / 4, 'y/4', 'p', K, '√y']],
    },
  };
  const parBul = (P, s) => {
    const i = P.findIndex((p) => s < p[1] - 1e-9);
    return i < 0 ? P.length - 1 : i;
  };
  const adim = (L) => (L <= 1 ? 0.01 : L <= 5 ? 0.05 : 0.1); // okun değerleri yuvarlak çıksın
  // [baş..s] arasında taranan alan (Simpson, parça parça)
  const taranan = (P, s) =>
    P.reduce((t, p) => {
      const b = Math.min(s, p[1]);
      if (b <= p[0]) return t;
      const n = 200;
      const h = (b - p[0]) / n;
      let a = 0;
      // kök fonksiyonların ucunda da doğru kalsın diye orta nokta kuralı
      for (let i = 0; i < n; i++) a += p[8](p[0] + (i + 0.5) * h) - p[5](p[0] + (i + 0.5) * h);
      return t + a * h;
    }, 0);
  const cevre = (P, dusey, s) => {
    const alt = [];
    const ust = [];
    P.forEach((p) => {
      const b = s == null ? p[1] : Math.min(s, p[1]);
      if (b < p[0]) return;
      for (let i = 0; i <= 40; i++) {
        const t = p[0] + ((b - p[0]) * i) / 40;
        alt.push(dusey ? [t, p[5](t)] : [p[5](t), t]);
        ust.push(dusey ? [t, p[8](t)] : [p[8](t), t]);
      }
    });
    return alt.concat(ust.reverse());
  };
  const egriler = (q, on) =>
    Object.entries(q.egri).flatMap(([a, e]) => [
      { t: 'egri', f: e[1], s: e[2], renk: e[0], kalin: on && on.includes(a) },
      { t: 'etiket', p: e[4], ad: e[3], renk: e[0], yon: e[5] },
    ]);

  // ================================================================ 3) bölgeyi okla tara
  V.reg.bolgeTara = function (host) {
    const c = A.kart(host, 'Bölgeyi düşey ya da yatay okla tara');
    let k = 's4';
    let y = 'd';
    let s = 0.4;
    let dur = null;
    const ust = satir(c, 'k12-ust');
    A.secim(ust, 'Bölge', Object.entries(BOL).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), kur()));
    A.secim(ust, 'Ok yönü', [['d', 'Düşey ok (dy dx)'], ['y', 'Yatay ok (dx dy)']], y, (v) => ((y = v), kur()));
    const [sol, sag] = iki(c);
    const q0 = BOL[k];
    const D = V.Bolge(sol, { x: q0.x, y: q0.yr, xt: q0.xt, yt: q0.yt, oran: 0.86, enCok: 430, tut: (p) => {
      if (dur) dur();
      const P = BOL[k][y];
      s = Math.max(P[0][0], Math.min(P[P.length - 1][1], y === 'd' ? p[0] : p[1]));
      ks.set(s);
      ciz();
    } });
    const kay = satir(c, 'ak-kaylar k12-tek');
    let ks;
    const r = satir(c);
    A.dugme(r, 'Baştan sona tara', () => {
      if (dur) dur();
      const P = BOL[k][y];
      dur = yurut(P[0][0], P[P.length - 1][1], 4000, (v) => {
        s = v;
        ks.set(v);
        ciz();
      });
    }, 'primary');
    A.dugme(r, 'Eğrinin değiştiği yere git', () => {
      if (dur) dur();
      const P = BOL[k][y];
      if (P.length < 2) return ciz('yok');
      const i = parBul(P, s);
      s = P[i === P.length - 1 ? 1 : i + 1][0];
      ks.set(s);
      ciz();
    });
    function kur() {
      if (dur) dur();
      const q = BOL[k];
      const P = q[y];
      const [a, b] = [P[0][0], P[P.length - 1][1]];
      s = a + Math.round(((b - a) * 0.4) / adim(b - a)) * adim(b - a);
      D.kur({ x: q.x, y: q.yr, xt: q.xt, yt: q.yt });
      D.kutu.classList.toggle('yatay', y === 'y');
      kay.innerHTML = '';
      ks = A.kaydir(kay, `Okun yeri: ${y === 'd' ? 'x' : 'y'}`, { min: a, max: b, step: adim(b - a), val: s }, (v) => {
        if (dur) dur();
        s = v;
        ciz();
      });
      ciz();
    }
    function ciz(ne) {
      const q = BOL[k];
      const P = q[y];
      const d = y === 'd';
      const i = parBul(P, s);
      const p = P[i];
      const [g, u] = [p[5](s), p[8](s)];
      const nk = (t) => (d ? [s, t] : [t, s]);
      const eks = d ? q.yr : q.x;
      const pay = (eks[1] - eks[0]) * 0.07;
      const [ig, iu] = d ? ['alt', 'üst'] : ['sol', 'sağ'];
      const [dis, ic] = d ? ['x', 'y'] : ['y', 'x'];
      const [rg, ru] = [q.egri[p[4]][0], q.egri[p[7]][0]];
      D.ciz([
        { t: 'alan', p: cevre(P, d), renk: 'mavi', donuk: 0.12 },
        { t: 'alan', p: cevre(P, d, s), renk: 'mavi', donuk: 0.24 },
        ...egriler(q, [p[4], p[7]]),
        ...P.slice(1).map((w) => ({ t: 'cizgi', p: d ? [[w[0], q.yr[0]], [w[0], q.yr[1]]] : [[q.x[0], w[0]], [q.x[1], w[0]]], renk: 'gri', kesik: true, ince: true })),
        { t: 'ok', a: nk(Math.max(eks[0], g - pay)), b: nk(Math.min(eks[1], u + pay * 1.4)), renk: 'kirmizi' },
        { t: 'nokta', p: nk(g), renk: rg, r: 6 },
        { t: 'nokta', p: nk(u), renk: ru, r: 6 },
      ]);
      D.aciklama(`${q.ad} bölgesi, ${dis} = ${say(s)}: ok ${ic} = ${p[6]} eğrisinden girer, ${ic} = ${p[9]} eğrisinden çıkar`);
      const yaz = (w, j) => `<span class="pr ${j === i ? 'on' : P.length > 1 ? 'sonuk' : ''}">${A.itg(w[2], w[3])}${A.itg(rk(q.egri[w[4]][0], w[6]), rk(q.egri[w[7]][0], w[9]))} f d${ic} d${dis}</span>`;
      const T = taranan(P, s);
      const sbt = (t) => !/[xy]/.test(t);
      let m = `<p><b>${dis} = ${say(s)}</b> iken ok:</p><p>Girdiği yer (${ig} sınır): ${rk(rg, `<b>${ic} = ${p[6]}</b>`)}${sbt(p[6]) ? '' : ` = ${say(g)}`}<br>Çıktığı yer (${iu} sınır): ${rk(ru, `<b>${ic} = ${p[9]}</b>`)}${sbt(p[9]) ? '' : ` = ${say(u)}`}</p>`;
      m += `<p class="k12-int">${P.map(yaz).join(' + ')}</p>`;
      m += `<p>Dış sınırlar okun gittiği yoldan: ${dis}, ${P[0][2]} ile ${P[P.length - 1][3]} arasında. Taranan alan <b>${say(T, 3)}</b> (tamamı ${say(q.alan, 3)}).</p>`;
      if (P.length > 1) {
        const w = P.slice(1).map((z) => `${dis} = ${z[2]}`).join(' ve ');
        const kac = q[d ? 'y' : 'd'].length;
        m += `<p class="ak-not"><b>Eğri değişiyor.</b> ${w} çizgisinde ok başka bir eğriden ${P[1][4] !== P[0][4] ? 'giriyor' : 'çıkıyor'}. Bu yönde <b>${P.length} integral</b> gerekir. ${kac === 1 ? 'Öbür yönü dene, orada tek integral yetiyor.' : `Öbür yönde de ${kac} integral gerekiyor.`}</p>`;
      } else m += `<p class="ak-not">${ne === 'yok' ? 'Değişen yer yok: ' : ''}Ok baştan sona aynı iki eğri arasında kalıyor. Bu yönde <b>tek integral</b> yeter.${P[0][6].match(/[xy]/) || P[0][9].match(/[xy]/) ? '' : ' Dört sınır da sayı, çünkü bölge dikdörtgen.'}</p>`;
      sag.innerHTML = m;
    }
    kur();
  };

  // ================================================================ 4) sınırları sen seç
  const IF = {
    0: () => 0, '1/2': () => 0.5, 1: () => 1, x: (t) => t, 'x²': (t) => t * t, '√x': K, '4x²': (t) => 4 * t * t,
    y: (t) => t, 'y²': (t) => t * t, '√y': K, '√y/2': (t) => K(t) / 2,
  };
  const HED = {
    p2: { ad: 'İki parabol (Soru 12.4)', b: 's4', d: ['0', '1', 'x²', '√x'], y: ['0', '1', 'y²', '√y'] },
    p3: { ad: 'Soru 12.3', b: 's3', d: null, y: ['0', '1', '√y/2', '√y'] },
  };
  const DIS = { d: ['0', '1/2', '1', 'x²', '√x'], y: ['0', '1/2', '1', 'x²', '√x', 'y²'] };
  const IC = { d: ['0', '1', 'x', 'x²', '√x', '4x²', 'y²'], y: ['0', '1', 'y', 'y²', '√y', '√y/2', 'x²'] };
  // seçimi yargıla: kod ve taranan işaretli alan
  function yargi(h, yon, v) {
    const [dis, ic] = yon === 'd' ? ['x', 'y'] : ['y', 'x'];
    const har = (t, a) => t.includes(a);
    if (/[xy]/.test(v[0] + v[1])) return { kod: 'dis' };
    if (har(v[2], ic) || har(v[3], ic)) return { kod: 'ic' };
    const [a, b] = [IF[v[0]](0), IF[v[1]](0)];
    if (a === b) return { kod: 'bos' };
    let art = 0;
    let eks = 0;
    let al = 0;
    for (let i = 0; i < 400; i++) {
      const t = a + ((b - a) * (i + 0.5)) / 400;
      const f = IF[v[3]](t) - IF[v[2]](t);
      if (f > 1e-12) art++;
      if (f < -1e-12) eks++;
      al += (f * (b - a)) / 400;
    }
    const z = { a, b, alan: al, dis, ic };
    const H = HED[h][yon];
    if (H && H.every((t, i) => t === v[i])) return { kod: 'dogru', ...z };
    if (H && ((v[0] === H[1] && v[1] === H[0] && v[2] === H[2] && v[3] === H[3]) || (v[0] === H[0] && v[1] === H[1] && v[2] === H[3] && v[3] === H[2]))) return { kod: 'ters', ...z };
    if (!art && !eks) return { kod: 'bos', ...z };
    if ((art && eks) || eks || b < a) return { kod: art && eks ? 'karisik' : 'eksi', ...z };
    return { kod: 'baska', ...z };
  }
  V.reg.sinirKur = function (host) {
    const c = A.kart(host, 'Sınırları sen seç, arayüz denetlesin');
    let h = 'p2';
    let yon = 'y';
    let v = ['x²', '√x', '0', '1']; // defterdeki geçersiz yazılış
    const ust = satir(c, 'k12-ust');
    A.secim(ust, 'Bölge', Object.entries(HED).map(([a, q]) => [a, q.ad]), h, (z) => ((h = z), ciz()));
    const ys = A.secim(ust, 'Sıra', [['d', 'dy dx'], ['y', 'dx dy']], yon, (z) => git(z, ['0', '1', '0', '1']));
    const kur = satir(c, 'k12-kur');
    const [sol, sag] = iki(c);
    const D = V.Bolge(sol, { x: BOL.s4.x, y: BOL.s4.yr, oran: 0.84, enCok: 400 });
    const r = satir(c);
    A.dugme(r, 'Defterdeki yazılış', () => ((h = 'p2'), ust.querySelector('[data-v=p2]').click(), ys('y'), git('y', ['x²', '√x', '0', '1'])));
    A.dugme(r, 'Doğrusunu göster', () => {
      const H = HED[h][yon];
      if (H) return git(yon, H.slice());
      ys('y');
      git('y', HED[h].y.slice(), 'Düşey sırada bu bölge tek integralle yazılamaz: çıkış eğrisi x = 1/2\'de değişir. Bu yüzden sıra dx dy yapıldı.');
    }, 'primary-soft');
    function git(z, w, not) {
      yon = z;
      v = w;
      sec();
      ciz(not);
    }
    function sec() {
      kur.innerHTML = '';
      const ad = yon === 'd' ? ['x', 'y'] : ['y', 'x'];
      [[1, 0, DIS, 'Dış'], [3, 2, IC, 'İç']].forEach(([u, a, L, t], j) => {
        const k = el('span', 'k12-si', '<i aria-hidden="true">∫</i>');
        const g = el('span');
        [[u, 'üst'], [a, 'alt']].forEach(([n, w]) => {
          const s = el('select', '', L[yon].map((o) => `<option${o === v[n] ? ' selected' : ''}>${o}</option>`).join(''));
          s.setAttribute('aria-label', `${t} integralin ${w} sınırı (${ad[j]} için)`);
          s.onchange = () => {
            v[n] = s.value;
            ciz();
          };
          g.append(s);
        });
        k.append(g);
        kur.append(k);
      });
      kur.append(el('span', 'k12-son', `d${ad[1]} d${ad[0]}`));
    }
    function ciz(not) {
      const q = BOL[HED[h].b];
      const z = yargi(h, yon, v);
      const d = yon === 'd';
      const L = [{ t: 'alan', p: cevre(q[d ? 'd' : 'y'], d), renk: 'gri', donuk: 0.2 }];
      const F = [IF[v[2]], IF[v[3]]];
      if (z.b != null) {
        const uc = [[], []];
        for (let i = 0; i <= 60; i++) {
          const t = z.a + ((z.b - z.a) * i) / 60;
          [0, 1].forEach((j) => uc[j].push(d ? [t, F[j](t)] : [F[j](t), t]));
        }
        const renk = z.kod === 'dogru' ? 'yesil' : 'turuncu';
        L.push({ t: 'alan', p: uc[0].concat(uc[1].slice().reverse()), renk, donuk: 0.34 });
        L.push(...egriler(q));
        const t = z.a + (z.b - z.a) * 0.55;
        const [m, n] = [F[0](t), F[1](t)];
        if (Math.abs(m - n) > 0.02) L.push({ t: 'ok', a: d ? [t, m] : [m, t], b: d ? [t, n] : [n, t], renk: 'kirmizi' });
      } else L.push(...egriler(q));
      D.kur({ x: h === 'p3' ? q.x : BOL.s4.x, y: q.yr, xt: q.xt, yt: q.yt });
      D.ciz(L);
      const [dis, ic] = d ? ['x', 'y'] : ['y', 'x'];
      const yer = d ? ['aşağıdan yukarı', 'alttaki', 'üstteki'] : ['soldan sağa', 'soldaki', 'sağdaki'];
      const Y = {
        dis: ['ko', 'Geçersiz', `Dış sınırda harf var: <b>${v.slice(0, 2).filter((t) => /[xy]/.test(t)).join(', ')}</b>. Dış integral en son alınır, ondan sonra bu harfi yok edecek başka integral kalmaz. Sonuç sayı olmaz. Dış sınırlar <b>sayı</b> olmalı.`],
        ic: ['ko', 'Geçersiz', `İç integral d${ic}, ama sınırında yine <b>${ic}</b> var. ${ic}, kendi kendisiyle sınırlanamaz. İç sınırlarda yalnız dış harf <b>${dis}</b> bulunabilir. Eğriyi ${ic} için çöz.`],
        bos: ['ko', 'Boş bölge', 'Alt ve üst sınır aynı. Taranan alan 0.'],
        dogru: ['iyi', 'Doğru', `Ok ${yer[0]} gidiyor, ${rk(q.egri[q[yon][0][4]][0], `${ic} = ${v[2]}`)} eğrisinden girip ${rk(q.egri[q[yon][0][7]][0], `${ic} = ${v[3]}`)} eğrisinden çıkıyor. Dış sınırlar sayı. f = 1 için sonuç alandır: <b>1/3</b>.`],
        ters: ['orta', 'Bölge doğru, sıra ters', `Doğru bölgeyi buldun, ama alt ve üst sınır yer değiştirmiş. Sonucun işareti ters çıkar: f = 1 için <b>${say(z.alan, 3)}</b>. Alt sınır, ${yer[1]} eğridir.`],
        eksi: ['orta', 'Üst sınır alttan küçük', `f = 1 için sonuç <b>${say(z.alan, 3)}</b>, eksi çıktı. Alan eksi olamaz. ${ic} için ${yer[2]} eğri üste yazılır.`],
        karisik: ['orta', 'Sınırlar yolda yer değiştiriyor', `Ok yolun bir kısmında ters yöne bakıyor: ${ic} = ${v[2]} ile ${ic} = ${v[3]} kesişiyor. Artı ve eksi parçalar birbirini götürür, sonuç ne alan ne de doğru integral olur.`],
        baska: ['orta', 'Yazılış geçerli, bölge başka', `Bu integral bir sayı verir, ama turuncu bölgeyi tarar (alanı ${say(z.alan, 3)}). İstenen gri bölgenin alanı ${say(1 / 3, 3)}.${Math.abs(z.alan - 1 / 3) < 0.005 ? ' Alanların eşit çıkması aldatmasın, bölgeler farklı.' : ''} Oku ${yer[0]} çiz: gri bölgeye hangi eğriden giriyor, hangisinden çıkıyor?`],
      }[z.kod];
      let m = `<p class="ak-hukum ${Y[0]}">${Y[1]}</p><p>${Y[2]}</p>`;
      if (!HED[h][yon] && z.kod !== 'dis' && z.kod !== 'ic') m += '<p class="ak-not">Bu sırada tek integral yetmez. Düşey ok x &lt; 1/2 iken y = 4x²\'den, x &gt; 1/2 iken y = 1\'den çıkar. Sırayı <b>dx dy</b> yap.</p>';
      if (typeof not === 'string') m += `<p class="ak-not">${not}</p>`;
      sag.innerHTML = m;
      D.aciklama(`${HED[h].ad}: ${Y[1]}`);
    }
    sec();
    ciz();
  };

  // ================================================================ 5) sıra değiştirme oynatıcısı
  const I = A.itg;
  const SIRA = {
    or: {
      ad: 'Örnek', x: [-0.5, 2.8], yr: [-0.7, 4.8], xt: [[2, '2']], yt: [[4, '4']], ver: 'd',
      egri: { l: ['mavi', (t) => [t, 2 * t], [0, 2.2], 'y = 2x', [1, 2], [-1, 0.5]], p: ['yesil', (t) => [t, t * t], [0, 2.12], 'y = x²', [1.55, 2.4], [1, -0.5]] },
      d: [[0, 2, '0', '2', 'p', (x) => x * x, 'x²', 'l', (x) => 2 * x, '2x']], y: [[0, 4, '0', '4', 'l', (y) => y / 2, 'y/2', 'p', K, '√y']],
      f: 'f', esit: ['0 ≤ x ≤ 2', 'x² ≤ y ≤ 2x'],
      cizim: 'Altta y = x² parabolü, üstte y = 2x doğrusu. x² = 2x eşitliğinden x = 0 ve x = 2.',
      coz: ['y = 2x → x = y/2 (giriş)', 'y = x² → x = √y (çıkış, artı kök)'], dis: '0 ≤ y ≤ 4', disN: 'Bölgenin en alçak noktası (0, 0), en yüksek noktası (2, 4).',
      hesap: [['f = 1 ile denetle: ' + I('0', '2') + '(2x − x²) dx = 4 − 8/3 = 4/3', 'verilen sıra'], [I('0', '4') + '(√y − y/2) dy = 16/3 − 4 = 4/3', 'yeni sıra']],
      hesN: 'İki sıra da aynı alanı verdi: 4/3. Sınırlar doğru.', deger: 4 / 3,
    },
    i4: {
      ad: 'İkiz 12.4', x: [-0.22, 1.35], yr: [-0.18, 1.3], xt: [[1, '1']], yt: [[1, '1']], ver: 'd',
      egri: { l: ['yesil', (t) => [t, t], [0, 1.2], 'y = x', [0.72, 0.72], [1, -1]], u: ['mavi', (t) => [t, 1], [0, 1.2], 'y = 1', [0.7, 1], [0, 1]], e: ['mor', (t) => [0, t], [0, 1], 'x = 0', [0, 0.35], [-1, 0]] },
      d: [[0, 1, '0', '1', 'l', (x) => x, 'x', 'u', () => 1, '1']], y: [[0, 1, '0', '1', 'e', () => 0, '0', 'l', (y) => y, 'y']],
      f: 'e<sup>y²</sup>', esit: ['0 ≤ x ≤ 1', 'x ≤ y ≤ 1'], neden: 'İç integral ∫ e<sup>y²</sup> dy. Bu ilkel bilinen fonksiyonlarla yazılamaz. Verilen sırada takıldık.',
      cizim: 'Sınırlar x = 0, y = x ve y = 1. Bölge y = x doğrusunun üstündeki üçgen.',
      coz: ['x = 0 (giriş, y ekseni)', 'y = x → x = y (çıkış)'], dis: '0 ≤ y ≤ 1', disN: 'En alçak nokta (0, 0), en yüksek kenar y = 1.',
      hesap: [[I('0', 'y') + 'e<sup>y²</sup> dx = y e<sup>y²</sup>', 'e<sup>y²</sup>, x\'e göre sabit'], ['w = y², y dy = dw/2 → ½ ' + I('0', '1') + 'e<sup>w</sup> dw', 'değişken değiştir'], ['½ (e − 1) ≈ 0,859', 'sonuç']],
      hesN: 'İçeride e<sup>y²</sup> sabit kaldı ve önüne y çarpanı geldi. w = y² dönüşümü tam bunu istiyordu.', deger: (Math.E - 1) / 2,
    },
    e8: {
      ad: 'Ek 8', x: [-0.7, 5], yr: [-0.35, 2.6], xt: [[4, '4']], yt: [[2, '2']], ver: 'd',
      egri: { p: ['yesil', (t) => [t * t, t], [0, 2.12], 'y = √x', [2.4, 1.55], [1, -1]], u: ['mavi', (t) => [t, 2], [0, 4.6], 'y = 2', [2.2, 2], [0, 1]], e: ['mor', (t) => [0, t], [0, 2], 'x = 0', [0, 0.8], [-1, 0]] },
      d: [[0, 4, '0', '4', 'p', K, '√x', 'u', () => 2, '2']], y: [[0, 2, '0', '2', 'e', () => 0, '0', 'p', (y) => y * y, 'y²']],
      f: '1/(y³+1)', esit: ['0 ≤ x ≤ 4', '√x ≤ y ≤ 2'], neden: 'İç integral ∫ dy/(y³+1). İlkeli var ama çok uzun. Sırayı değiştirmeyi dene.',
      cizim: 'y = √x eğrisinin üstü, y = 2 doğrusunun altı, y ekseninin sağı.',
      coz: ['x = 0 (giriş, y ekseni)', 'y = √x → x = y² (çıkış)'], dis: '0 ≤ y ≤ 2', disN: 'En alçak nokta (0, 0), en yüksek kenar y = 2. Dikkat: x 4\'e, y 2\'ye kadar gidiyor.',
      hesap: [[I('0', 'y²') + 'dx/(y³+1) = y²/(y³+1)', 'kesir x\'e göre sabit'], ['w = y³+1, y² dy = dw/3 → ⅓ ' + I('1', '9') + 'dw/w', 'değişken değiştir'], ['ln 9 / 3 ≈ 0,732', 'sonuç']],
      hesN: 'İç integral paydanın türevine benzeyen y² çarpanını getirdi. Bu yüzden logaritma çıktı.', deger: Math.log(9) / 3,
    },
    e9: {
      ad: 'Ek 9', x: [-0.25, 1.7], yr: [-0.3, 2.5], xt: [[1, '1']], yt: [[1, '1'], [2, '2']], ver: 'y',
      egri: { l: ['yesil', (t) => [t, t], [0, 1.25], 'y = x', [0.6, 0.6], [1, -1]], u: ['mavi', (t) => [t, 2 - t], [0, 1.25], 'y = 2 − x', [0.5, 1.5], [1, 1]], e: ['mor', (t) => [0, t], [0, 2], 'x = 0', [0, 0.7], [-1, 0]] },
      d: [[0, 1, '0', '1', 'l', (x) => x, 'x', 'u', (x) => 2 - x, '2 − x']], y: [[0, 1, '0', '1', 'e', () => 0, '0', 'l', (y) => y, 'y'], [1, 2, '1', '2', 'e', () => 0, '0', 'u', (y) => 2 - y, '2 − y']],
      f: 'x', esit: ['0 ≤ y ≤ 1, 0 ≤ x ≤ y', '1 ≤ y ≤ 2, 0 ≤ x ≤ 2 − y'], neden: 'İki integral var, çünkü yatay ok y = 1\'de çıkış eğrisini değiştiriyor.',
      cizim: 'Alttaki üçgen ile üstteki üçgen y = 1 çizgisinde birleşip tek üçgen oluyor.',
      coz: ['y = x (giriş)', 'x = 2 − y → y = 2 − x (çıkış)'], dis: '0 ≤ x ≤ 1', disN: 'En soldaki kenar x = 0, en sağdaki nokta (1, 1).',
      hesap: [[I('x', '2 − x') + 'x dy = x(2 − 2x) = 2x − 2x²', 'x sabit'], [I('0', '1') + '(2x − 2x²) dx = 1 − 2/3', 'x\'e göre'], ['1/3', 'sonuç']],
      hesN: 'Düşey ok eğri değiştirmediği için iki integral tek integrale indi.', deger: 1 / 3,
    },
  };
  const yazI = (q, y) => {
    const [dis, ic] = y === 'd' ? ['x', 'y'] : ['y', 'x'];
    return q[y].map((w) => `<span class="pr">${I(w[2], w[3])}${I(rk(q.egri[w[4]][0], w[6]), rk(q.egri[w[7]][0], w[9]))} ${q.f} d${ic} d${dis}</span>`).join(' + ');
  };
  function siraKareler(q) {
    const S = [];
    const F = [];
    const yeni = q.ver === 'd' ? 'y' : 'd';
    const ad = { d: 'düşey', y: 'yatay' };
    const [dis, ic] = yeni === 'd' ? ['x', 'y'] : ['y', 'x'];
    const it = (msg, e) => F.push(Object.assign({ msg, sat: S.slice() }, e));
    S.push([`<span class="k12-int">${yazI(q, q.ver)}</span>`, 'verilen']);
    it(`<b>${q.ad}. Verilen integral.</b> ${q.neden || 'Sırayı değiştireceğiz: iç harf y yerine x olacak.'}`, {});
    S.push([q.esit.join('<br>'), 'eşitsizlik olarak']);
    it('<b>1. Eşitsizlik yaz.</b> İç sınırlar iç harfe, dış sınırlar dış harfe aittir. Bunu karıştırırsan çizim yanlış olur.', {});
    it(`<b>2. Çiz.</b> Her sınır bir eğri ya da doğrudur. ${q.cizim}`, { egri: 1 });
    it(`<b>Bölge.</b> Verilen sıra ${ad[q.ver]} ok demektir. Kırmızı ok ${q[q.ver].length > 1 ? 'her parçada bölgeye girer ve çıkar' : 'verilen iç sınırlar arasında gider'}.`, { egri: 1, alan: 1, ok: q.ver });
    it(`<b>3. Oku döndür.</b> Bölge aynı, yalnız ok artık ${ad[yeni]}. ${yeni === 'y' ? 'Soldan sağa' : 'Aşağıdan yukarı'} çiz ve hangi eğriden girip hangisinden çıktığına bak.`, { egri: 1, alan: 1, ok: yeni });
    S.push([q.coz.join('<br>'), `${ic} için çöz`]);
    it(`<b>Eğrileri ${ic} için çöz.</b> Yeni iç harf ${ic}. Sınırlar ${ic} = … biçiminde olmalı.`, { egri: 1, alan: 1, ok: yeni });
    S.push([q.dis, 'yeni dış sınırlar']);
    it(`<b>4. Dış sınırları oku.</b> ${q.disN} Bunlar sayı.`, { egri: 1, alan: 1, ok: yeni, dis: yeni });
    S.push([`<span class="k12-int">${yazI(q, yeni)}</span>`, 'yeni sıra']);
    it('<b>5. Yeni integrali yaz.</b> Fonksiyon değişmedi. Sınırların yeri değiştirilmedi, şekilden yeniden okundu.', { egri: 1, alan: 1, ok: yeni, dis: yeni });
    q.hesap.forEach((h, i) => {
      S.push(h);
      it(i === q.hesap.length - 1 ? `<b>Sonuç.</b> ${q.hesN}` : `<b>Hesapla:</b> ${h[1]}.`, { egri: 1, alan: 1, ok: yeni });
    });
    return F;
  }
  V.reg.siraDegis = function (host) {
    let D = null;
    const P = new V.Player(host, {
      views: Object.entries(SIRA).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = SIRA[P.view];
        if (!D) {
          P.stage.innerHTML = '<div class="k12-sd"><div></div><ol class="k12-sat"></ol></div>';
          D = V.Bolge(P.stage.querySelector('.k12-sd > div'), { x: q.x, y: q.yr, oran: 0.86, enCok: 360 });
        }
        P.stage.querySelector('.k12-sat').innerHTML = P.frames[P.frames.length - 1].sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"${i >= f.sat.length ? ' style="visibility:hidden"' : ''}>${a}<small>${b}</small></li>`).join('');
        D.kur({ x: q.x, y: q.yr, xt: q.xt, yt: q.yt });
        const L = [];
        if (f.alan) q[f.ok].forEach((w, i) => L.push({ t: 'alan', p: cevre([w], f.ok === 'd'), renk: i ? 'turuncu' : 'mavi', donuk: 0.18 }));
        if (f.egri) L.push(...egriler(q));
        if (f.dis) {
          const [a, b] = [q[f.dis][0][0], q[f.dis][q[f.dis].length - 1][1]];
          [a, b].forEach((t) => L.push({ t: 'cizgi', p: f.dis === 'y' ? [[q.x[0], t], [q.x[1], t]] : [[t, q.yr[0]], [t, q.yr[1]]], renk: 'kirmizi', kesik: true, ince: true }));
        }
        if (f.ok)
          q[f.ok].forEach((w) => {
            const d = f.ok === 'd';
            const t = w[0] + (w[1] - w[0]) * (q[f.ok].length > 1 ? 0.5 : 0.45);
            const [g, u] = [w[5](t), w[8](t)];
            const e = d ? q.yr : q.x;
            const pay = (e[1] - e[0]) * 0.08;
            const nk = (z) => (d ? [t, z] : [z, t]);
            L.push({ t: 'ok', a: nk(g - pay), b: nk(u + pay), renk: 'kirmizi' }, { t: 'nokta', p: nk(g), renk: q.egri[w[4]][0] }, { t: 'nokta', p: nk(u), renk: q.egri[w[7]][0] });
          });
        D.ciz(L);
        D.aciklama(`${q.ad}: ${f.ok ? (f.ok === 'd' ? 'düşey' : 'yatay') + ' ok bölgede' : f.egri ? 'sınır eğrileri' : 'henüz çizim yok'}`);
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(siraKareler(SIRA[k]));
    };
    P.load(siraKareler(SIRA.or));
  };

  V.k12 = { RIE, NOK, rieT, FUB, BOL, taranan, SIRA, siraKareler, HED, DIS, IC, yargi }; // tex/dogrula/konu12.py sınar
})();

/* Konu 13 arayüzleri: jakobiyenAdim, jakIzgara, kutupsalEleman, kutupsalSinir, donusumSec */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say } = A;
  const PI = Math.PI;
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  // iki eksende eşit ölçek veren aralık (Bolge oran 0.9 iken genişlik/yükseklik 1,12)
  const kare = (cx, cy, dx) => ({ x: [cx - dx / 2, cx + dx / 2], y: [cy - dx / 2.24, cy + dx / 2.24] });
  const SAHNE = { oran: 0.9, enCok: 420 };
  // çember üstüne denk gelen eksen sayıları: işaret kalır, yazı boş yere konur
  const bos = (t) => t.map((x) => [x, '']);
  const etik = (t, d) => t.map((x) => ({ t: 'etiket', p: d ? [0, x] : [x, 0], ad: say(x), renk: 'gri', yon: d ? [-Math.sign(x), Math.sign(x)] : [Math.sign(x), -1] }));
  const cs = (a, r) => [r * Math.cos(a), r * Math.sin(a)];
  const orn = (f, a, b, n) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n));
  const renkli = (r, t) => `<span class="k13-nk r-${r}">${t}</span>`;
  const tablo = (s) => `<table class="k13-tab"><tbody>${s.map(([a, b, v]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const sahne2 = (c, bas) => {
    const g = el('div', 'k13-iki');
    c.append(g);
    return bas.map((t) => {
      const k = el('div', '', `<p class="k13-b">${t}</p>`);
      const s = el('div', 'viz-stage ak-sahne');
      k.append(s);
      g.append(k);
      return s;
    });
  };

  // ================================================================ 1) Jakobiyen adım adım
  const d2 = (a, b) => `∂${a}/∂${b}`;
  const JAK = {
    kut: {
      ad: 'Soru 13.1',
      fn: 'x = u·cos v<br>y = u·sin v',
      sat: ['x', 'y'], sut: ['u', 'v'],
      h: [
        ['cos v', 'cos v sabit çarpan, u\'nun türevi 1'], ['−u·sin v', 'u sabit çarpan, cos v\'nin türevi −sin v'],
        ['sin v', 'sin v sabit çarpan, u\'nun türevi 1'], ['u·cos v', 'u sabit çarpan, sin v\'nin türevi cos v'],
      ],
      son: [
        [[0, 3], [], 'cos v · u·cos v = u·cos²v', 'sol üst × sağ alt', 'Yeşil köşegeni çarp: <b>sol üst × sağ alt</b>. Bu çarpımın işareti artı.'],
        [[], [1, 2], '− (−u·sin v)·sin v = + u·sin²v', 'eksi (sağ üst × sol alt)', 'Kırmızı köşegeni çarp ve <b>çıkar</b>. İçeride bir eksi daha var: eksi eksi artı eder.'],
        [[], [], 'J = u(cos²v + sin²v) = u', 'u ortak çarpan, cos²v + sin²v = 1', '<b>Topla.</b> J = u. Kutupsal koordinattaki r çarpanı budur.'],
      ],
    },
    hip: {
      ad: 'Soru 13.2',
      fn: 'u = x·y<br>v = x² − y²',
      sat: ['u', 'v'], sut: ['x', 'y'],
      h: [
        ['y', 'y sabit çarpan, x\'in türevi 1'], ['x', 'x sabit çarpan, y\'nin türevi 1'],
        ['2x', 'x²\'nin türevi 2x, y² sabit'], ['−2y', '−y²\'nin türevi −2y, x² sabit'],
      ],
      not: 'Dikkat: bu kez <b>u ve v</b> verilmiş. Satırlar u ve v, sütunlar x ve y. Bulacağımız determinant ∂(u,v)/∂(x,y), yani aradığımızın <b>tersi</b>.',
      son: [
        [[0, 3], [], 'y·(−2y) = −2y²', 'sol üst × sağ alt', 'Yeşil köşegen: <b>y × (−2y)</b>.'],
        [[], [1, 2], '− x·2x = −2x²', 'eksi (sağ üst × sol alt)', 'Kırmızı köşegen çıkarılır: <b>x × 2x</b>.'],
        [[], [], '∂(u,v)/∂(x,y) = −2(x² + y²)', '−2 ortak çarpan', 'Topla ve ortak çarpanı al. <b>Henüz bitmedi</b>: bu, ters yöndeki Jakobiyen.'],
        [[], [], 'J = 1 / (−2(x² + y²))', 'çarpımları 1, tersini al', 'İki Jakobiyenin çarpımı 1. Aradığımız <b>J = ∂(x,y)/∂(u,v)</b> bulduğumuzun çarpmaya göre tersi.'],
        [[], [], '|J| = 1 / (2(x² + y²))', 'integralde kullanılacak', 'İntegrale girecek olan mutlak değerdir. Eksi gitti.'],
      ],
    },
    lin: {
      ad: 'Soru 13.4',
      fn: 'x = 2u + v<br>y = 3u − v',
      sat: ['x', 'y'], sut: ['u', 'v'],
      h: [
        ['2', '2u\'nun türevi 2, v sabit'], ['1', 'v\'nin türevi 1, 2u sabit'],
        ['3', '3u\'nun türevi 3, v sabit'], ['−1', '−v\'nin türevi −1, 3u sabit'],
      ],
      son: [
        [[0, 3], [], '2·(−1) = −2', 'sol üst × sağ alt', 'Yeşil köşegen: <b>2 × (−1)</b>.'],
        [[], [1, 2], '− 1·3 = −3', 'eksi (sağ üst × sol alt)', 'Kırmızı köşegen çıkarılır: <b>1 × 3</b>.'],
        [[], [], 'J = −2 − 3 = −5', 'topla', 'Dönüşüm lineer olduğu için J <b>her noktada aynı sayı</b>.'],
        [[], [], '|J| = 5', 'integralde kullanılacak', 'Defterde yuvarlak içine alınan adım: <b>|J| = 5</b>. Eksi işaret yalnız dönüş yönünün ters çevrildiğini söyler.'],
      ],
    },
    uc: {
      ad: 'Ek 2 (3×3)',
      fn: 'x = u·v<br>y = v·w<br>z = u·w',
      sat: ['x', 'y', 'z'], sut: ['u', 'v', 'w'],
      h: [
        ['v', 'v sabit çarpan'], ['u', 'u sabit çarpan'], ['0', 'x içinde w yok'],
        ['0', 'y içinde u yok'], ['w', 'w sabit çarpan'], ['v', 'v sabit çarpan'],
        ['w', 'w sabit çarpan'], ['0', 'z içinde v yok'], ['u', 'u sabit çarpan'],
      ],
      son: [
        [[0], [], '+ v·(w·u − v·0) = uvw', '1. satır, 1. sütun kapalı', 'Birinci satırın ilk elemanı <b>v</b>. Onun satırını ve sütununu kapat, kalan 2×2 determinantla çarp.', [4, 5, 7, 8]],
        [[], [1], '− u·(0·u − v·w) = + uvw', '1. satır, 2. sütun kapalı', 'Ortadaki terim <b>eksi</b> işaretlidir. İçerideki sonuç da −vw, eksi eksi artı eder.', [3, 5, 6, 8]],
        [[2], [], '+ 0·(0·0 − w·w) = 0', '1. satır, 3. sütun kapalı', 'Çarpan 0 olduğu için bu terim gider. Sıfırın bol olduğu satır işi kısaltır.', [3, 4, 6, 7]],
        [[], [], 'J = uvw + uvw = 2uvw', 'topla', 'Üç terimi topla: <b>J = 2uvw</b>. Hacmin kaç kat büyüdüğü noktadan noktaya değişir.'],
      ],
    },
  };
  const IN = { x: 'in', y: 'nin', z: 'nin', u: 'nun', v: 'nin' };
  const YE = { x: 'e', y: 'ye', u: 'ya', v: 'ye', w: 'ye' };
  function jakKareler(q) {
    const f = [];
    const n = q.sut.length;
    const ad = `∂(${q.sat.join(',')})/∂(${q.sut.join(',')})`;
    const it = (o) => f.push(Object.assign({ dolu: 0, sat: 0, arti: [], eksi: [] }, o));
    it({ msg: `<b>${q.ad}.</b> ${ad} tablosunu kuracağız. ${q.not || `Satırlar ${q.sat.join(', ')}; sütunlar ${q.sut.join(', ')}.`} İlerlemek için › düğmesine bas.` });
    q.h.forEach(([v, neden], i) => {
      const [a, b] = [q.sat[Math.floor(i / n)], q.sut[i % n]];
      it({ dolu: i + 1, yeni: i, msg: `<b>${a} satırı, ${b} sütunu:</b> ${a}'${IN[a]} ${b}'${YE[b]} göre kısmi türevi. ${neden}. Sonuç <b>${v}</b>.` });
    });
    q.son.forEach(([arti, eksi, , , msg, acik], i) => it({ dolu: q.h.length, arti, eksi, acik, sat: i + 1, msg }));
    return f;
  }
  V.reg.jakobiyenAdim = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(JAK).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = JAK[P.view];
        const n = q.sut.length;
        let t = '<span class="bas"></span>' + q.sut.map((s) => `<span class="bas">∂/∂${s}</span>`).join('');
        q.h.forEach(([v], i) => {
          if (i % n === 0) t += `<span class="bas">${q.sat[i / n]}</span>`;
          const bas = f.arti.includes(i) || f.eksi.includes(i);
          const c = i >= f.dolu ? 'bos' : f.yeni === i ? 'yeni' : f.arti.includes(i) ? 'arti' : f.eksi.includes(i) ? 'eksi' : f.acik && !bas && !f.acik.includes(i) ? 'kapali' : '';
          t += `<span class="${c}">${i < f.dolu ? v : d2(q.sat[Math.floor(i / n)], q.sut[i % n])}</span>`;
        });
        P.stage.innerHTML =
          `<div class="k13-jg"><div><p class="k13-fn">${q.fn}</p><div class="k13-mat" style="grid-template-columns:minmax(18px,.25fr) repeat(${n},minmax(0,1fr))">${t}</div></div>` +
          `<ol class="k12-sat">${q.son.map(([, , a, b], i) => `<li class="${i === f.sat - 1 ? 'son' : ''}"${i >= f.sat ? ' style="visibility:hidden"' : ''}>${a}<small>${b}</small></li>`).join('')}</ol></div>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(jakKareler(JAK[k]));
    };
    P.load(jakKareler(JAK.kut));
  };

  // ================================================================ 2) uv ızgarası → xy
  const daire = (r) => orn((a) => cs(a, r), 0, 2 * PI, 72);
  const dik = (a, b, c, d) => [...orn((t) => [t, c], a, b, 24), ...orn((t) => [b, t], c, d, 24), ...orn((t) => [t, d], b, a, 24), ...orn((t) => [a, t], d, c, 24)];
  const DON = {
    lin: { ad: '13.4: x = 2u + v, y = 3u − v', kisa: 'x = 2u + v, y = 3u − v', T: (u, v) => [2 * u + v, 3 * u - v], J: () => -5, Tu: () => [2, 3], Tv: () => [1, -1], D: daire(1), disk: 1, D0: kare(0, 0, 3), B0: kare(0, 0, 8.6), ut: [1], vt: [1], xt: [2], yt: [3], u: [-0.6, 0.3], v: [-0.6, 0.3], h: 0.4, sabit: 1 },
    olc: { ad: 'İkiz 13.3: x = 2u, y = 3v', kisa: 'x = 2u, y = 3v', T: (u, v) => [2 * u, 3 * v], J: () => 6, Tu: () => [2, 0], Tv: () => [0, 3], D: daire(1), disk: 1, D0: kare(0, 0, 3), B0: kare(0, 0, 8), ut: [1], vt: [1], xt: [2], yt: [3], u: [-0.6, 0.3], v: [-0.6, 0.3], h: 0.4, sabit: 1 },
    par: { ad: 'İkiz 13.1: u = x + y, v = x − y', kisa: 'u = x + y, v = x − y', T: (u, v) => [(u + v) / 2, (u - v) / 2], J: () => -0.5, Tu: () => [0.5, 0.5], Tv: () => [0.5, -0.5], D: dik(1, 3, 0, 2), iz: [1, 3, 0, 2], D0: kare(1.6, 1.1, 4), B0: kare(1.4, 0.5, 3.6), ut: [1, 3], vt: [2], xt: [1, 2], yt: [1], u: [1, 2.5], v: [0, 1.5], h: 0.5, sabit: 1 },
    kut: { ad: 'Kutupsal: çeyrek halka', kisa: 'x = u cos v, y = u sin v', T: (u, v) => [u * Math.cos(v), u * Math.sin(v)], J: (u) => u, Tu: (u, v) => [Math.cos(v), Math.sin(v)], Tv: (u, v) => [-u * Math.sin(v), u * Math.cos(v)], D: dik(1, 2, 0, PI / 2), iz: [1, 2, 0, PI / 2], D0: kare(1.1, 0.85, 2.8), B0: kare(1, 0.95, 2.9), ut: [1, 2], vt: [1], xt: [1, 2], yt: [1, 2], u: [1, 1.5], v: [0, 1], h: 0.5 },
    hip: { ad: '13.2: u = xy, v = x² − y²', kisa: 'u = xy, v = x² − y²', T: (u, v) => { const s = Math.hypot(v, 2 * u); return [Math.sqrt((s + v) / 2), Math.sqrt((s - v) / 2)]; }, J: (u, v) => -1 / (2 * Math.hypot(v, 2 * u)), D: dik(1, 2, 1, 4), iz: [1, 2, 1, 4], D0: kare(1.6, 2.3, 5.6), B0: kare(1.15, 0.85, 2.7), ut: [1, 2], vt: [1, 4], xt: [1, 2], yt: [1], u: [1, 1.5], v: [1, 3.5], h: 0.5 },
  };
  DON.hip.Tu = (u, v) => { const [x, y] = DON.hip.T(u, v); const s = x * x + y * y; return [y / s, x / s]; };
  DON.hip.Tv = (u, v) => { const [x, y] = DON.hip.T(u, v); const s = x * x + y * y; return [x / (2 * s), -y / (2 * s)]; };
  const ayak = (p) => p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);
  const kareUV = (u, v, h) => dik(u, u + h, v, v + h);
  function alanlar(k, u, v, h) {
    const q = DON[k];
    const B = kareUV(u, v, h).map((p) => q.T(...p));
    const isaretli = ayak(B);
    return { B, alan: Math.abs(isaretli), yon: Math.sign(isaretli), oran: Math.abs(isaretli) / (h * h), J: q.J(u, v) };
  }
  function izgara(q) {
    const L = [];
    if (q.disk) {
      for (let c = -0.75; c < 1; c += 0.25) {
        const w = Math.sqrt(1 - c * c);
        L.push(['turuncu', [[c, -w], [c, w]]], ['mor', [[-w, c], [w, c]]]);
      }
    } else {
      const [a, b, c, d] = q.iz;
      for (let i = 1; i < 4; i++) L.push(['turuncu', orn((t) => [a + ((b - a) * i) / 4, t], c, d, 24)]);
      for (let i = 1; i < 4; i++) L.push(['mor', orn((t) => [t, c + ((d - c) * i) / 4], a, b, 24)]);
    }
    return L;
  }
  V.reg.jakIzgara = function (host) {
    const c = A.kart(host, 'Küçük karenin alanı kaç kat büyür?');
    let k = 'lin';
    const s = { u: 0.3, v: 0, h: 0.4 };
    const sec = satir(c, 'k13-seg');
    A.secim(sec, 'Dönüşüm', Object.entries(DON).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      const q = DON[k];
      Object.assign(s, { h: q.h, u: q.u[1], v: (q.v[0] + q.v[1]) / 2 });
      ciz();
    });
    const [sD, sB] = sahne2(c, ['uv düzlemi: D bölgesi ve küçük kare', 'xy düzlemi: B bölgesi ve karenin görüntüsü']);
    const D = V.Bolge(sD, Object.assign({}, SAHNE, DON.lin.D0, { adlar: 'uv', tut: (p) => { s.u = p[0] - s.h / 2; s.v = p[1] - s.h / 2; ciz(); } }));
    const B = V.Bolge(sB, Object.assign({}, SAHNE, DON.lin.B0));
    const kay = satir(c, 'ak-kaylar uc');
    const oran = (r, t) => r[0] + (r[1] - r[0]) * t;
    const Ku = A.kaydir(kay, 'u: kareyi yatay kaydır', { min: 0, max: 100, step: 5, val: 100, yaz: () => say(s.u) }, (t) => { s.u = oran(DON[k].u, t / 100); ciz(); });
    const Kv = A.kaydir(kay, 'v: kareyi dikey kaydır', { min: 0, max: 100, step: 5, val: 50, yaz: () => say(s.v) }, (t) => { s.v = oran(DON[k].v, t / 100); ciz(); });
    const Kh = A.kaydir(kay, 'h: karenin kenarı', { min: 0.05, max: 0.5, step: 0.05, val: 0.4 }, (h) => { const e = s.h; s.h = Math.min(h, DON[k].h); ciz(e); });
    const r = satir(c);
    A.dugme(r, 'Kareyi yarıya küçült', () => { const e = s.h; s.h = Math.max(0.05, s.h / 2); ciz(e); }, 'primary-soft');
    A.dugme(r, 'En büyük kareye dön', () => { const e = s.h; s.h = DON[k].h; ciz(e); });
    const ac = A.canli();
    ac.classList.add('k13-acik');
    c.append(ac);
    function ciz(eskiH) {
      const q = DON[k];
      ['u', 'v'].forEach((a) => (s[a] = Math.max(q[a][0], Math.min(q[a][1], s[a]))));
      Ku.set((100 * (s.u - q.u[0])) / (q.u[1] - q.u[0]));
      Kv.set((100 * (s.v - q.v[0])) / (q.v[1] - q.v[0]));
      Kh.set(s.h);
      const { u, v, h } = s;
      const z = alanlar(k, u, v, h);
      const t2 = (a) => a.map((x) => [x, say(x)]);
      D.kur(Object.assign(q.disk ? { xt: bos(q.ut), yt: bos(q.vt) } : { xt: t2(q.ut), yt: t2(q.vt) }, q.D0));
      B.kur(Object.assign(k === 'olc' ? { xt: bos(q.xt), yt: bos(q.yt) } : { xt: t2(q.xt), yt: t2(q.yt) }, q.B0));
      const iz = izgara(q);
      const cz = (f) => iz.map(([renk, p]) => ({ t: 'cizgi', p: p.map(f), renk, ince: true }));
      const son = (o) => (h * (q.D0.x[1] - q.D0.x[0] > 5 ? 75 : 130) > 18 ? o : Object.assign(o, { t: 'cizgi', p: [o.a, o.b] }));
      const kenar = (a, ea, eb) => [son({ t: 'ok', a, b: ea, renk: 'turuncu' }), son({ t: 'ok', a, b: eb, renk: 'mor' })];
      D.ciz([{ t: 'alan', p: q.D, renk: 'yesil', donuk: 0.1 }, { t: 'alan', p: kareUV(u, v, h), renk: 'kirmizi', donuk: 0.4 }, ...cz((p) => p), { t: 'cizgi', p: [...q.D, q.D[0]], renk: 'yesil' }, ...kenar([u, v], [u + h, v], [u, v + h]), ...(q.disk ? [...etik(q.ut), ...etik(q.vt, 1)] : [])]);
      const p0 = q.T(u, v);
      const [a, b] = [q.Tu(u, v), q.Tv(u, v)].map((w) => [p0[0] + h * w[0], p0[1] + h * w[1]]);
      const kose = [a[0] + b[0] - p0[0], a[1] + b[1] - p0[1]];
      B.ciz([{ t: 'alan', p: q.D.map((p) => q.T(...p)), renk: 'mavi', donuk: 0.1 }, { t: 'alan', p: z.B, renk: 'kirmizi', donuk: 0.4 }, ...cz((p) => q.T(...p)), { t: 'cizgi', p: [...q.D, q.D[0]].map((p) => q.T(...p)), renk: 'mavi' }, q.sabit ? null : { t: 'cizgi', p: [a, kose, b], renk: 'gri', kesik: true }, ...kenar(p0, a, b), ...(k === 'olc' ? [...etik(q.xt), ...etik(q.yt, 1)] : [])]);
      D.aciklama(`uv düzleminde kenarı ${say(h)} olan kare, köşesi (${say(u)}; ${say(v)})`);
      B.aciklama(`xy düzleminde görüntü, alanı ${say(z.alan, 4)}`);
      const ayni = Math.abs(z.oran - Math.abs(z.J)) < 5e-4;
      const fark = Math.abs(z.oran - Math.abs(z.J));
      let y = q.sabit
        ? `<p>Dönüşüm <b>lineer</b>: J her noktada aynı. Kareyi nereye koyarsan koy, ne kadar küçültürsen küçült, oran hep <b>${say(Math.abs(z.J))}</b> kalır.</p>`
        : `<p>J noktadan noktaya <b>değişiyor</b>. Kare büyükken görüntüsü eğri kenarlı, oran da yalnız yaklaşık |J|. Kesik çizgi, türevlerle kurulan paralelkenardır.</p>`;
      if (k === 'kut') y += `<p>Kareyi sağa kaydır: u, yani orijine uzaklık büyür ve parça da büyür. J = u budur.</p>`;
      if (k === 'hip') y += `<p>Kareyi yukarı kaydır: x² + y² büyür, |J| = 1/(2(x² + y²)) küçülür, görüntü daralır.</p>`;
      if (k === 'par') y += `<p>Burada alan <b>küçülüyor</b>: |J| = 1/2. u ve v'nin determinantı −2 idi, tersi −1/2.</p>`;
      y += z.J < 0
        ? `<p>${renkli('turuncu', 'Turuncu')} oktan ${renkli('mor', 'mor')} oka dönüş solda saat yönünün tersine, sağda <b>saat yönünde</b>. J'nin eksi olması bunu söyler. Alan yine artıdır, bu yüzden |J|.</p>`
        : `<p>${renkli('turuncu', 'Turuncu')} oktan ${renkli('mor', 'mor')} oka dönüş iki düzlemde de saat yönünün tersine. Yön korunduğu için J artı.</p>`;
      if (eskiH && !q.sabit && Math.abs(eskiH - h) > 1e-9) {
        const e = alanlar(k, u, v, eskiH);
        y += `<p class="ak-not">h ${say(eskiH, 3)} → ${say(h, 3)}: oran ile |J| arasındaki fark ${say(Math.abs(e.oran - Math.abs(e.J)), 4)} iken ${say(fark, 4)} oldu. ${h < eskiH ? 'Kare küçüldükçe oran |J|\'ye yaklaşır. İntegralde parçalar sonsuz küçük olduğu için eşitlik tamdır.' : 'Kare büyüyünce yaklaşıklık bozulur.'}</p>`;
      }
      ac.innerHTML =
        `<div><p class="ak-h"><b>${q.kisa}</b></p>${tablo([
          ['Karenin alanı h²', say(h * h, 4)],
          ['Görüntünün alanı', say(z.alan, 4)],
          ['Oran = görüntü ÷ kare', say(z.oran, 3), 1],
          [`J, köşede (${say(u)}; ${say(v)})`, say(z.J, 3)],
          ['|J|', say(Math.abs(z.J), 3), 1],
        ])}<p class="ak-hukum ${ayni ? 'iyi' : 'orta'}">${ayni ? 'Oran = |J|' : 'Oran ≈ |J|'}</p></div><div>${y}</div>`;
    }
    ciz();
  };

  // ================================================================ 3) kutupsal alan elemanı
  const parca = (r, dr, t, dt) => ({ tam: ((r + dr) ** 2 - r * r) * dt / 2, yak: r * dr * dt });
  const dilim = (r1, r2, a, b) => [...orn((t) => cs(t, r1), a, b, 40), ...orn((t) => cs(t, r2), b, a, 40)];
  const PI_AD = [[0, '0'], [30, 'π/6'], [45, 'π/4'], [60, 'π/3'], [90, 'π/2'], [120, '2π/3'], [135, '3π/4'], [150, '5π/6'], [180, 'π'], [270, '3π/2'], [360, '2π']];
  const aciYaz = (d) => {
    const e = PI_AD.find(([x]) => x === Math.abs(d));
    return `${say(d)}°${e && d ? ` (${d < 0 ? '−' : ''}${e[1]})` : ''}`;
  };
  V.reg.kutupsalEleman = function (host) {
    const c = A.kart(host, 'Kutupsal alan elemanı');
    const s = { r: 2.5, dr: 0.6, dt: 20 };
    const T0 = 0.35;
    const [s1, s2] = sahne2(c, ['rθ düzlemi: kenarları dr ve dθ', 'xy düzlemi: kenarları dr ve r·dθ']);
    const D = V.Bolge(s1, { adlar: 'rθ', oran: 0.9, enCok: 420, x: [-0.5, 5.2], y: [-0.2, 1.75], xt: [1, 2, 3, 4].map((x) => [x, x]), yt: [[PI / 4, 'π/4'], [PI / 2, 'π/2']] });
    const B = V.Bolge(s2, Object.assign({}, SAHNE, kare(2.25, 2, 5.6), { xt: [1, 2, 3, 4].map((x) => [x, x]), yt: [1, 2, 3, 4].map((x) => [x, x]) }));
    const kay = satir(c, 'ak-kaylar uc');
    const K = {
      r: A.kaydir(kay, 'r: orijine uzaklık', { min: 0, max: 3.6, step: 0.1, val: s.r }, (v) => { s.r = v; ciz('r'); }),
      dr: A.kaydir(kay, 'dr', { min: 0.05, max: 0.8, step: 0.05, val: s.dr }, (v) => { s.dr = v; ciz('dr'); }),
      dt: A.kaydir(kay, 'dθ (derece)', { min: 2, max: 45, val: s.dt, yaz: (v) => v + '°' }, (v) => { s.dt = v; ciz('dt'); }),
    };
    const koy = (o, ne) => {
      Object.assign(s, o);
      Object.keys(K).forEach((a) => K[a].set(s[a]));
      ciz(ne);
    };
    const r = satir(c);
    A.dugme(r, 'r = 1,5', () => koy({ r: 1.5 }, 'r'));
    A.dugme(r, 'r = 3 (iki katı)', () => koy({ r: 3 }, 'r'), 'primary-soft');
    A.dugme(r, 'Parçayı küçült', () => koy({ dr: 0.1, dt: 5 }, 'kucuk'), 'primary-soft');
    A.dugme(r, 'r = 0: merkezde', () => koy({ r: 0 }, 'sifir'));
    const ac = A.canli();
    ac.classList.add('k13-acik');
    c.append(ac);
    function ciz(ne) {
      const dt = (s.dt * PI) / 180;
      const { r, dr } = s;
      const z = parca(r, dr, T0, dt);
      const g = parca(1, dr, T0, dt);
      D.ciz([
        { t: 'alan', p: [[r, T0], [r + dr, T0], [r + dr, T0 + dt], [r, T0 + dt]], renk: 'turuncu', donuk: 0.45 },
        { t: 'cizgi', p: [[r, T0], [r, T0 + dt]], renk: 'kirmizi', kalin: true }, { t: 'cizgi', p: [[r + dr, T0], [r + dr, T0 + dt]], renk: 'kirmizi' },
        { t: 'cizgi', p: [[r, T0], [r + dr, T0]], renk: 'mavi', kalin: true }, { t: 'cizgi', p: [[r, T0 + dt], [r + dr, T0 + dt]], renk: 'mavi' },
        { t: 'etiket', p: [r + dr / 2, T0], ad: 'dr', renk: 'mavi', yon: [0, -1] }, { t: 'etiket', p: [r + dr, T0 + dt / 2], ad: 'dθ', renk: 'kirmizi', yon: [1, 0] },
      ]);
      B.ciz([
        { t: 'alan', p: dilim(1, 1 + dr, T0, T0 + dt), renk: 'gri', donuk: 0.25 },
        { t: 'alan', p: dilim(r, r + dr, T0, T0 + dt), renk: 'turuncu', donuk: 0.45 },
        { t: 'cizgi', p: [[0, 0], cs(T0, r)], renk: 'gri', kesik: true, ince: true }, { t: 'cizgi', p: [[0, 0], cs(T0 + dt, r)], renk: 'gri', kesik: true, ince: true },
        r ? { t: 'egri', f: (t) => cs(t, r), s: [T0, T0 + dt], renk: 'kirmizi', kalin: true } : null,
        { t: 'egri', f: (t) => cs(t, r + dr), s: [T0, T0 + dt], renk: 'kirmizi' },
        { t: 'cizgi', p: [cs(T0, r), cs(T0, r + dr)], renk: 'mavi', kalin: true }, { t: 'cizgi', p: [cs(T0 + dt, r), cs(T0 + dt, r + dr)], renk: 'mavi' },
        { t: 'etiket', p: cs(T0, r + dr / 2), ad: 'dr', renk: 'mavi', yon: [0.4, -1] },
        r > 0.3 ? { t: 'etiket', p: cs(T0 + dt / 2, r), ad: 'r·dθ', renk: 'kirmizi', yon: [-1, -0.5] } : null,
      ]);
      const hata = z.tam ? (100 * (z.tam - z.yak)) / z.tam : 0;
      D.aciklama(`rθ düzleminde dr = ${say(dr)}, dθ = ${s.dt}° olan dikdörtgen`);
      B.aciklama(`xy düzleminde orijinden ${say(r)} uzaktaki parça, alanı ${say(z.tam, 4)}`);
      const m = {
        r: `Yalnız r değişti. Soldaki dikdörtgen <b>aynı boyda</b> kaydı, sağdaki parça ${r > 1 ? 'büyüdü' : 'değişti'}. Merkezden uzaklaştıkça yay uzar, çünkü yay = r·dθ. r iki katına çıkınca r·dr·dθ da tam iki katına çıkar.`,
        dr: 'dr değişti: mavi düz kenar uzadı ya da kısaldı. Bu kenar iki düzlemde de aynı uzunluktadır.',
        dt: 'dθ değişti: kırmızı yay uzadı ya da kısaldı. Yayın boyu açı değil, <b>yarıçap × açıdır</b> (açı radyan).',
        kucuk: `Parça küçüldü. r·dr·dθ ile tam alan arasındaki fark artık yalnız %${say(hata, 1)}. İntegralde parça sonsuz küçüktür, hata kaybolur.`,
        sifir: `r = 0'da r·dr·dθ = 0. Parça bir pasta diliminin ucudur, bir kenarı noktaya iner. J'nin tek bir noktada sıfır olması integrali bozmaz.`,
      }[ne] || 'Gri parça, aynı dr ve dθ ile r = 1\'de duran parçadır. Turuncu ile karşılaştır.';
      ac.innerHTML =
        `<div>${tablo([
          ['Düz kenar dr', say(dr)],
          [`Yay r·dθ = ${say(r)} · ${say(dt, 3)}`, say(r * dt, 3)],
          ['r·dr·dθ', say(z.yak, 4), 1],
          ['Parçanın tam alanı', say(z.tam, 4), 1],
          ['Aradaki fark', '%' + say(hata, 1)],
          ['r = 1\'deki gri parçanın kaç katı?', say(z.yak / g.yak, 2)],
        ])}</div><div><p>${m}</p><p>Yalnız dr·dθ = ${say(dr * dt, 4)} yazsaydın r'yi unutmuş olurdun: bu sayı r = ${say(r)} için ${r > 1.001 ? 'gerçek alandan <b>küçük</b>' : r < 0.999 ? 'r·dr·dθ\'dan <b>büyük</b>' : 'r·dr·dθ ile rastlantıyla aynı'}.</p></div>`;
    }
    ciz();
  };

  // ================================================================ 4) ışınla sınır yazma
  const RAD = PI / 180;
  const SIN = {
    daire: { ad: 'Daire', tarif: 'x² + y² ≤ 4', a: 0, b: 360, r: () => [0, 2], y: ['0', '2', '0', '2π'], g: kare(0, 0, 5.4), t: [-2, 2], not: () => 'Işın her açıda aynı yerden çıkıyor. İki sınır da <b>sayı</b>. Tam tur için 0\'dan 2π\'ye.' },
    halka: { ad: 'Halka', tarif: '1 ≤ x² + y² ≤ 4', a: 0, b: 360, r: () => [1, 2], y: ['1', '2', '0', '2π'], g: kare(0, 0, 5.4), t: [-2, 1, 2], not: () => 'Işın önce deliği geçer, <b>r = 1\'de girer</b>, r = 2\'de çıkar. Alt sınır 0 değildir.' },
    yarim: { ad: 'Yarım daire', tarif: 'x² + y² ≤ 9, y ≥ 0', a: 0, b: 180, r: () => [0, 3], y: ['0', '3', '0', 'π'], g: kare(0, 1.2, 8), t: [-3, 3], not: () => 'y ≥ 0 yalnız açıyı sınırlar: 0\'dan π\'ye. r\'nin sınırı tam dairedekiyle aynı. x² + y² = 9 için <b>r = 3</b>, 9 değil.' },
    dilim: { ad: 'Dilim', tarif: '1 ≤ x² + y² ≤ 4, 0 ≤ y ≤ x', a: 0, b: 45, r: () => [1, 2], y: ['1', '2', '0', 'π/4'], g: kare(1.1, 0.7, 3.4), t: [1, 2], not: () => 'y = 0 doğrusu θ = 0, y = x doğrusu tan θ = 1, yani θ = π/4. Doğrular <b>açının</b> sınırı oldu.' },
    kaymis: { ad: 'Kaymış daire', tarif: 'x² + y² ≤ 2x', a: -90, b: 90, r: (t) => [0, 2 * Math.cos(t)], y: ['0', '2cos θ', '−π/2', 'π/2'], g: kare(0.9, 0, 3.6), t: [1, 2], not: (d, r) => `Çıkış uzaklığı açıyla <b>değişiyor</b>: 2cos(${say(d)}°) = ${say(r[1])}. Üst sınır sayı değil, 2cos θ'dır. İç integral bu yüzden dr olmalı.` },
    kare: { ad: 'Kare', tarif: '0 ≤ x ≤ 2, 0 ≤ y ≤ 2', a: 0, b: 90, r: (t) => [0, t < PI / 4 + 1e-9 ? 2 / Math.cos(t) : 2 / Math.sin(t)], g: kare(1.2, 1.2, 4.2), t: [2], not: (d) => `Işın ${d <= 45 ? '<b>x = 2</b> kenarından çıkıyor: r cos θ = 2, r = 2/cos θ' : '<b>y = 2</b> kenarından çıkıyor: r sin θ = 2, r = 2/sin θ'}. 45°'de çıkış kenarı değişiyor, integral ikiye bölünür. Karede kutupsal işi <b>zorlaştırır</b>, x ve y ile dört sınır da sayıdır.` },
  };
  const bolgeNok = (q, a, b) => {
    const n = Math.max(2, Math.round((b - a) / 3));
    const ic = orn((d) => cs(d * RAD, q.r(d * RAD)[0]), a, b, n);
    const di = orn((d) => cs(d * RAD, Math.max(0, q.r(d * RAD)[1])), b, a, n);
    return [...ic, ...di];
  };
  V.reg.kutupsalSinir = function (host) {
    const c = A.kart(host, 'Işını döndürerek kutupsal sınır yazma');
    let k = 'halka';
    let d = 50;
    const sec = satir(c, 'k13-seg');
    A.secim(sec, 'Bölge', Object.entries(SIN).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      const q = SIN[k];
      d = Math.round(q.a + (q.b - q.a) * 0.3);
      ciz();
    });
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne k13-tek');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    const S = V.Bolge(sol, Object.assign({}, SAHNE, SIN.halka.g, {
      tut: (p) => {
        const q = SIN[k];
        let x = Math.round(Math.atan2(p[1], p[0]) / RAD);
        const [a, b] = aralik(q);
        while (x < a) x += 360;
        if (x > b) x = x - b < a + 360 - x ? b : a;
        d = x;
        ciz();
      },
    }));
    const aralik = (q) => (q.b - q.a >= 360 ? [q.a, q.b] : [q.a - 30, q.b + 30]);
    const kay = satir(c, 'ak-kaylar');
    kay.style.gridTemplateColumns = 'minmax(0, 1fr)';
    const K = A.kaydir(kay, 'θ: ışının açısı', { min: 0, max: 100, step: 0.5, val: 50, yaz: () => aciYaz(d) }, (t) => { const [a, b] = aralik(SIN[k]); d = Math.round(a + ((b - a) * t) / 100); ciz(); });
    const r = satir(c);
    A.dugme(r, 'İlk değdiği açı', () => { d = SIN[k].a; ciz(); });
    A.dugme(r, '15° döndür', () => { const [a, b] = aralik(SIN[k]); d = d + 15 > b ? a : d + 15; ciz(); }, 'primary-soft');
    A.dugme(r, 'Son değdiği açı', () => { d = SIN[k].b; ciz(); });
    function ciz() {
      const q = SIN[k];
      const [a, b] = aralik(q);
      K.set((100 * (d - a)) / (b - a));
      const ic = d >= q.a && d <= q.b;
      const R = ic ? q.r(d * RAD).map((x) => (Math.abs(x) < 1e-9 ? 0 : x)) : null;
      S.kur(Object.assign({ xt: bos(q.t), yt: [] }, q.g));
      const uz = Math.max(...q.t) * 1.32;
      const tum = bolgeNok(q, q.a, q.b);
      const cev = q.b - q.a >= 360 ? [[...orn((t) => cs(t, q.r(0)[1]), 0, 2 * PI, 90)], q.r(0)[0] ? orn((t) => cs(t, q.r(0)[0]), 0, 2 * PI, 90) : null] : [[...tum, tum[0]]];
      const L = [{ t: 'alan', p: tum, renk: 'mavi', donuk: 0.1 }];
      const son = Math.min(d, q.b);
      if (son > q.a) L.push({ t: 'alan', p: bolgeNok(q, q.a, son), renk: 'turuncu', donuk: 0.32 });
      cev.forEach((p) => p && L.push({ t: 'cizgi', p, renk: 'mavi' }));
      if (d) L.push({ t: 'egri', f: (t) => cs(t, uz * 0.17), s: [0, d * RAD], renk: 'gri', ince: true });
      L.push({ t: 'ok', a: [0, 0], b: cs(d * RAD, k === 'kare' ? 3 : uz), renk: ic ? 'kirmizi' : 'gri' });
      if (R) {
        L.push({ t: 'nokta', p: cs(d * RAD, R[0]), renk: 'yesil', ad: R[1] - R[0] > 0.3 ? 'giriş' : '', yon: [-0.6, -1] });
        L.push({ t: 'nokta', p: cs(d * RAD, R[1]), renk: 'kirmizi', ad: R[1] - R[0] > 0.3 ? 'çıkış' : '' });
      }
      S.ciz([...L, ...etik(q.t)]);
      S.aciklama(`${q.ad}, ışın ${d} derecede${R ? `, giriş ${say(R[0])}, çıkış ${say(R[1])}` : ', bölgeye değmiyor'}`);
      const itg = (alt, ust, f) => A.itg(alt, ust) + f;
      const I = k === 'kare'
        ? `${itg('0', 'π/4', '')}${itg('0', '2/cos θ', '')} f·r dr dθ + ${itg('π/4', 'π/2', '')}${itg('0', '2/sin θ', '')} f·r dr dθ`
        : `${itg(q.y[2], q.y[3], '')}${itg(q.y[0], q.y[1], '')} f·r dr dθ`;
      sag.innerHTML =
        `<p class="ak-buyuk">${q.tarif}</p>` +
        (R
          ? tablo([['Işının açısı θ', aciYaz(d)], [renkli('yesil', 'Giriş') + ' uzaklığı', 'r = ' + say(R[0])], [renkli('kirmizi', 'Çıkış') + ' uzaklığı', 'r = ' + say(R[1])]]) + `<p>${q.not(d, R)}</p>`
          : `<p class="ak-hukum orta">Işın bölgeye değmiyor</p><p>θ = ${aciYaz(d)} bölgenin açı aralığında değil. Işın bölgeye ilk ${aciYaz(q.a)} açısında değer, son ${aciYaz(q.b)} açısında değer. θ'nın sınırları bu iki açıdır.</p>`) +
        `<p class="k13-int">${I}</p>`;
    }
    ciz();
  };

  // ================================================================ 5) hangi dönüşüm?
  const SECENEK = { kut: 'Kutupsal koordinat', lin: 'u ve v = birinci dereceden ifadeler (x + y gibi)', hip: 'u = xy ve onunla uyumlu bir v', elips: 'Önce daireye çevir, sonra kutupsal', yok: 'Dönüşüm gerekmez' };
  const YANLIS = {
    cember: { lin: 'Birinci dereceden bir dönüşüm çemberi düz doğrulara çeviremez, bölge yine eğri kalır.', hip: 'xy sabit eğrileri hiperboldür. Burada sınırlar çember, u = xy hiçbir sınırı sadeleştirmez.', elips: 'Bölge zaten daireli. Çevirecek elips yok, doğrudan kutupsala geç.', yok: 'x ve y ile sınırlar √ içerir, integrand da x² + y² içerir. Kutupsal ikisini birden düzeltir.' },
    paralel: { kut: 'Sınırlar düz doğrular. Işınla tararsan r\'nin sınırında sin θ ve cos θ\'lı kesirler çıkar.', hip: 'Sınırlarda ya da integrandda xy yok. u = xy doğruları düzleştirmez, eğriltir.', elips: 'İkinci dereceden bir sınır yok, elips yok.', yok: 'Doğrudan da kurulabilir ama bölgeyi parçalamak ya da zor bir integrand almak gerekir. Tekrar eden iki ifade daha kısa yolu gösteriyor.' },
    hiper: { kut: 'Kutupsalda xy = 1 eğrisi r² = 1/(sin θ cos θ) olur. Sınır daha da karışır.', lin: 'Birinci dereceden dönüşüm hiperbolü düz doğruya çeviremez.', elips: 'Sınırda x² ve y²\'nin artı işaretli toplamı yok, elips değil.', yok: 'x ve y ile bölgeyi üç parçaya bölmek gerekir. Oysa sınırlar xy ve y/x\'in sabit değerleri.' },
    elips: { kut: 'Doğrudan kutupsalda r\'nin sınırı θ\'ya bağlı ve köklü çıkar. Elipste r sabit değildir.', lin: 'Yaklaştın: ilk adım gerçekten lineer. Ama x + y gibi bir ifade değil, x = au ve y = bv ölçeklemesi. Ardından kutupsal gelir.', hip: 'Sınırda xy yok, sınır kapalı bir eğri. u = xy uymaz.', yok: 'x ve y ile sınırlar köklüdür. Ölçekleme elipsi daireye çevirip kökleri yok eder.' },
    duz: { kut: 'Bölgede çember, integrandda x² + y² yok. Kutupsal, düz ve basit sınırları kesirli hâle getirir.', lin: 'Sınırlar zaten sayı ya da basit eğri. Yeni harf yalnız ek iş getirir.', hip: 'Sınırlarda xy ailesi yok.', elips: 'Bölge elips değil.' },
  };
  const cz = (p, renk, o) => Object.assign({ t: 'cizgi', p, renk: renk || 'mavi' }, o);
  const al = (p) => ({ t: 'alan', p, renk: 'mavi', donuk: 0.22 });
  const cok = (p) => [al(p), cz([...p, p[0]])];
  const eg = (f, a, b) => ({ t: 'egri', f, s: [a, b] });
  const hipT = (u, v) => [Math.sqrt(u / v), Math.sqrt(u * v)];
  const PROB = [
    { b: '1 ≤ x² + y² ≤ 9', f: '1/√(x² + y²)', tip: 'cember', d: 'kut', g: kare(0, 0, 8), t: [1, 3], c: [al(dilim(1, 3, 0, 2 * PI)), cz(daire(3)), cz(daire(1))], n: '1 ≤ r ≤ 3, 0 ≤ θ ≤ 2π, |J| = r. İntegrand (1/r)·r = 1 olur. Test 5\'te sonucu 4π bulmuştuk.' },
    { b: 'x + y = 1, x + y = 2, x − 2y = 0, x − 2y = 3', f: '(x − 2y)·(x + y)', tip: 'paralel', d: 'lin', g: kare(1.4, 0.1, 3.6), t: [1, 2], c: cok([[2 / 3, 1 / 3], [4 / 3, 2 / 3], [7 / 3, -1 / 3], [5 / 3, -2 / 3]]), n: 'u = x + y, v = x − 2y. D: 1 ≤ u ≤ 2, 0 ≤ v ≤ 3. Determinant 1·(−2) − 1·1 = −3, |J| = 1/3.' },
    { b: 'x²/16 + y²/4 ≤ 1', f: 'x²', tip: 'elips', d: 'elips', g: kare(0, 0, 10), t: [-4, 4], c: [al(daire(1).map(([x, y]) => [4 * x, 2 * y])), cz(daire(1).map(([x, y]) => [4 * x, 2 * y]))], n: 'x = 4u, y = 2v ile birim daire, |J| = 8. Sonra u = ρ cos φ, v = ρ sin φ, bir de ρ çarpanı gelir.' },
    { b: '0 ≤ x ≤ 2, 0 ≤ y ≤ 1', f: 'x·e^y', tip: 'duz', d: 'yok', g: kare(1, 0.6, 3.4), t: [1, 2], c: cok([[0, 0], [2, 0], [2, 1], [0, 1]]), n: 'Dört sınır da sayı, integrand çarpım. Konu 12\'deki gibi iki tek katlı integrale ayır.' },
    { b: 'xy = 1, xy = 4, y = x, y = 3x (birinci bölge)', f: 'xy', tip: 'hiper', d: 'hip', g: kare(1.4, 1.75, 4.8), t: [1, 2], c: [al(dik(1, 4, 1, 3).map((p) => hipT(...p))), eg((x) => [x, 1 / x], 0.35, 2.6), eg((x) => [x, 4 / x], 1.1, 3.4), cz([[0, 0], [2.6, 2.6]], 'turuncu'), cz([[0, 0], [1.25, 3.75]], 'turuncu')], n: 'u = xy, v = y/x. y = x ve y = 3x için y/x = 1 ve 3. D: 1 ≤ u ≤ 4, 1 ≤ v ≤ 3, |J| = 1/(2v).' },
    { b: 'x² + y² ≤ 4, x ≥ 0, y ≥ 0', f: 'cos(x² + y²)', tip: 'cember', d: 'kut', g: kare(0.95, 0.9, 3.2), t: [1, 2], c: cok([[0, 0], ...orn((a) => cs(a, 2), 0, PI / 2, 40)]), n: '0 ≤ r ≤ 2, 0 ≤ θ ≤ π/2. cos(r²)·r için w = r² yeter. r çarpanı olmasa ilkel yazılamazdı.' },
    { b: 'x = 0, y = 0, x + y = 2', f: '((x − y)/(x + y))²', tip: 'paralel', d: 'lin', g: kare(0.95, 0.9, 3.2), t: [1, 2], c: cok([[0, 0], [2, 0], [0, 2]]), n: 'Bu kez ipucu bölgede değil integrandda: x − y ve x + y tekrar ediyor. u = x − y, v = x + y, |J| = 1/2. D: −v ≤ u ≤ v, 0 ≤ v ≤ 2.' },
    { b: 'y = x² ile y = x + 2 arası', f: 'y', tip: 'duz', d: 'yok', g: kare(0.4, 1.9, 6), t: [-1, 2], c: [al([...orn((x) => [x, x * x], -1, 2, 40)]), eg((x) => [x, x * x], -1.7, 2.12), cz([[-2.2, -0.2], [2.5, 4.5]], 'turuncu')], n: 'Düşey bölge: −1 ≤ x ≤ 2, x² ≤ y ≤ x + 2. Tek ardışık integral yetiyor.' },
  ];
  V.reg.donusumSec = function (host) {
    const c = A.kart(host, 'Hangi dönüşüm?');
    let i = 0;
    const cev = PROB.map(() => null); // ilk seçim
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne k13-tek');
    const sag = el('div');
    g.append(sol, sag);
    c.append(g);
    const S = V.Bolge(sol, Object.assign({}, SAHNE, PROB[0].g));
    const bas = el('div', 'k13-soru');
    const sec = el('div', 'k13-sec');
    sec.setAttribute('role', 'group');
    sec.setAttribute('aria-label', 'Dönüşüm seçenekleri');
    const ac = A.canli();
    sag.append(bas, sec, ac);
    const dug = {};
    Object.entries(SECENEK).forEach(([k, t]) => (dug[k] = A.dugme(sec, t, () => cevapla(k))));
    const r = satir(c);
    A.dugme(r, '‹ Önceki', () => git(i - 1));
    A.dugme(r, 'Sonraki ›', () => git(i + 1), 'primary-soft');
    const sayac = el('span', 'viz-hint');
    r.append(sayac);
    function git(n) {
      i = (n + PROB.length) % PROB.length;
      const q = PROB[i];
      S.kur(Object.assign({ xt: bos(q.t), yt: [] }, q.g));
      S.ciz([...q.c, ...etik(q.t)]);
      S.aciklama('Bölge: ' + q.b);
      bas.innerHTML = `<b>${i + 1}.</b> Bölge B: ${q.b}<br>İntegrand: f = ${q.f.replace('e^y', 'e<sup>y</sup>')}`;
      Object.values(dug).forEach((b) => b.classList.remove('dogru', 'yanlis'));
      ac.innerHTML = '<p>Önce sınıra, sonra integranda bak. Hangi yol en kısa?</p>';
      yaz();
    }
    const yaz = () => (sayac.textContent = `Soru ${i + 1} / ${PROB.length} · ilk denemede doğru: ${PROB.filter((q, j) => cev[j] === q.d).length}`);
    function cevapla(k) {
      const q = PROB[i];
      if (!cev[i]) cev[i] = k;
      Object.values(dug).forEach((b) => b.classList.remove('dogru', 'yanlis'));
      dug[k].classList.add(k === q.d ? 'dogru' : 'yanlis');
      ac.innerHTML = k === q.d ? `<p class="ak-hukum iyi">Doğru</p><p>${q.n}</p>` : `<p class="ak-hukum ko">Bu yol uymuyor</p><p>${YANLIS[q.tip][k]}</p><p>Bir seçenek daha dene.</p>`;
      yaz();
    }
    git(0);
  };

  V.k13 = { JAK, jakKareler, DON, alanlar, parca, SIN, PROB, SECENEK, YANLIS }; // tex/dogrula/konu13.py sınar
})();

/* Konu 14 arayüzleri: isaretliAlan, kutupsalCiz, cisimHacim, yogunlukLevha. Hesap işlevleri V.k14 içinde, tex/dogrula/konu14.py sınar. */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say } = A;
  const PI = Math.PI;
  const RAD = PI / 180;
  const cs = (t, r) => [r * Math.cos(t), r * Math.sin(t)];
  const orn = (f, a, b, n) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n));
  const kare = (cx, cy, b) => ({ x: [cx - b / 2, cx + b / 2], y: [cy - b / 2, cy + b / 2] });
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const sahne = (c, cls) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne ' + (cls || ''));
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const secici = (c, ad, l, ilk, fn) => {
    const r = satir(c, 'k14-seg');
    return A.secim(r, ad, l, ilk, fn);
  };
  const tablo = (l) => `<table class="k14-tab"><tbody>${l.map(([a, b, v]) => `<tr class="${v ? 'vur' : ''}"><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const renkli = (r, t) => `<span class="k14-nk r-${r}">${t}</span>`;
  // Simpson: düzgün fonksiyonlarda yeterince kesin
  const simpson = (f, a, b, n) => {
    if (b <= a) return 0;
    n = n || 400;
    const h = (b - a) / n;
    let t = f(a) + f(b);
    for (let i = 1; i < n; i++) t += (i % 2 ? 4 : 2) * f(a + i * h);
    return (t * h) / 3;
  };

  // ================================================================ 1) işaretli toplam ile gerçek alan
  const EGRI = {
    kup: { ad: 'Soru 14.2: y = x³ ve y = x', u: (x) => x, a: (x) => x * x * x, un: 'y = x', an: 'y = x³', x: [-1, 1], kok: [0], k: { x: [-1.35, 1.35], y: [-1.35, 1.35] }, xt: [[-1, '−1'], [1, '1']], F: (x) => (x * x) / 2 - x ** 4 / 4, adim: 0.02 },
    par: { ad: 'Soru 14.1: parabol ve doğru', u: (x) => x, a: (x) => (x * x) / 2 - 2 * x, un: 'y = x', an: '2y = x² − 4x', x: [0, 6], kok: [], k: { x: [-0.9, 7], y: [-2.7, 7] }, xt: [[2, '2'], [4, '4'], [6, '6']], F: (x) => (3 * x * x) / 2 - x ** 3 / 6, adim: 0.1 },
    alt: { ad: 'Ek 1: x² − 4 ve x ekseni', u: (x) => x * x - 4, a: () => 0, un: 'y = x² − 4', an: 'y = 0', x: [-2, 2], kok: [], k: { x: [-2.7, 2.7], y: [-4.7, 1.6] }, xt: [[-2, '−2'], [2, '2']], F: (x) => x ** 3 / 3 - 4 * x, adim: 0.05 },
  };
  // işaretli: ∫(u − a); gerçek: ∫|u − a|, köklerde bölünerek ilkelden
  function toplamlar(q, x) {
    const [x0] = q.x;
    const uc = [x0, ...q.kok.filter((k) => k < x), x];
    let ger = 0;
    for (let i = 1; i < uc.length; i++) ger += Math.abs(q.F(uc[i]) - q.F(uc[i - 1]));
    return { isa: q.F(x) - q.F(x0), ger };
  }
  V.reg.isaretliAlan = function (host) {
    const c = A.kart(host, 'İşaretli toplam ile gerçek alan');
    let k = 'kup';
    let x = -0.5;
    secici(c, 'Eğri çifti', Object.entries(EGRI).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      const q = EGRI[k];
      x = q.x[0] + (q.x[1] - q.x[0]) * 0.3;
      kur();
    });
    const [sol, sag] = sahne(c);
    const S = V.Bolge(sol, {
      x: [-1, 1], y: [-1, 1], oran: 0.86, enCok: 400,
      tut: (p) => {
        x = Math.max(EGRI[k].x[0], Math.min(EGRI[k].x[1], p[0]));
        ciz();
      },
    });
    const kay = satir(c, 'ak-kaylar');
    kay.style.gridTemplateColumns = 'minmax(0, 1fr)';
    const K = A.kaydir(kay, 'Taramanın geldiği x', { min: 0, max: 100, step: 1, val: 25, yaz: () => say(x) }, (t) => {
      const q = EGRI[k];
      x = q.x[0] + ((q.x[1] - q.x[0]) * t) / 100;
      ciz();
    });
    const r = satir(c);
    A.dugme(r, 'Başa al', () => ((x = EGRI[k].x[0]), ciz()));
    const orta = A.dugme(r, 'x = 0’a kadar', () => ((x = 0), ciz()), 'primary-soft');
    A.dugme(r, 'Sonuna kadar', () => ((x = EGRI[k].x[1]), ciz()), 'primary-soft');
    function kur() {
      const q = EGRI[k];
      S.kur(Object.assign({ xt: q.xt, yt: [] }, q.k));
      orta.hidden = k === 'par';
      ciz();
    }
    function ciz() {
      const q = EGRI[k];
      const [a, b] = q.x;
      x = Math.round(x * 100) / 100;
      K.set((100 * (x - a)) / (b - a));
      const L = [];
      const alan = (s, t, don, zorla) => {
        if (t - s < 1e-6) return;
        const o = (s + t) / 2;
        const arti = q.u(o) > q.a(o);
        L.push({ t: 'alan', p: [...orn((z) => [z, q.a(z)], s, t, 40), ...orn((z) => [z, q.u(z)], t, s, 40)], renk: zorla || (arti ? 'yesil' : 'kirmizi'), donuk: don });
      };
      const uc = [a, ...q.kok, b];
      for (let i = 1; i < uc.length; i++) {
        alan(uc[i - 1], uc[i], 0.12, 'gri');
        alan(uc[i - 1], Math.min(uc[i], x), 0.42);
      }
      const yu = q.u(x);
      const ya = q.a(x);
      L.push({ t: 'egri', f: (z) => [z, q.a(z)], s: k === 'alt' ? [q.k.x[0], q.k.x[1]] : [Math.max(q.k.x[0], a - 0.1 * (b - a)), b + (k === 'par' ? 0.18 : 0.05) * (b - a) * (k === 'par' ? 0.3 : 1)], renk: 'mavi' });
      L.push({ t: 'egri', f: (z) => [z, q.u(z)], s: [a - 0.1 * (b - a), b + 0.1 * (b - a)], renk: 'turuncu' });
      if (Math.abs(yu - ya) > 1e-3) L.push({ t: 'cizgi', p: [[x, ya], [x, yu]], renk: yu > ya ? 'yesil' : 'kirmizi', kalin: true });
      L.push({ t: 'nokta', p: [x, yu], renk: 'turuncu', r: 4 }, { t: 'nokta', p: [x, ya], renk: 'mavi', r: 4 });
      const e = { kup: [[0.62, 0.62, -1, 0.4], [0.8, 0.512, 1, -0.7]], par: [[4.4, 4.4, -1, 0.6], [0.9, -1.395, -0.6, -1]], alt: [[1.55, -1.6, 1, -0.4], [-1, 0, 0, 1]] }[k];
      L.push({ t: 'etiket', p: [e[0][0], e[0][1]], ad: q.un, renk: 'turuncu', yon: [e[0][2], e[0][3]] }, { t: 'etiket', p: [e[1][0], e[1][1]], ad: q.an, renk: 'mavi', yon: [e[1][2], e[1][3]] });
      S.ciz(L);
      const z = toplamlar(q, x);
      const fark = yu - ya;
      const bitti = x >= b - 1e-9;
      S.aciklama(`Tarama x = ${say(x)}. İşaretli toplam ${say(z.isa, 3)}, gerçek alan ${say(z.ger, 3)}`);
      let y;
      if (Math.abs(fark) < 1e-3) y = x <= a + 1e-9 ? 'Tarama başlamadı. Kaydırıcıyı sağa çek ya da şeklin üstünde sürükle.' : `x = ${say(x)}’de iki eğri <b>kesişiyor</b>, şeridin boyu 0. ${q.kok.length && !bitti ? 'Üst ile alt tam burada yer değiştirir. İntegral burada bölünür.' : ''}`;
      else if (fark > 0) y = `Bu x’te ${renkli('turuncu', q.un)} üstte. Fark artı, şerit toplama <b>eklenir</b>.`;
      else y = `Bu x’te ${renkli('mavi', q.an)} üstte. Yazdığımız fark (${q.un.replace('y = ', '')}) − (${q.an === '2y = x² − 4x' ? 'x²/2 − 2x' : q.an.replace('y = ', '')}) <b>eksi</b> çıkıyor, şerit toplamdan <b>düşülür</b>.`;
      let son = '';
      if (bitti) {
        son = k === 'kup' ? 'Sol parça −1/4, sağ parça +1/4 sayıldı. İşaretli toplam <b>0</b>, gerçek alan <b>1/2</b>. Bu yüzden bölge ikiye ayrılır ve her parçada üst eksi alt yazılır.'
          : k === 'par' ? 'Doğru hep üstte kaldı. İki toplam <b>aynı</b>: 18. Bölmeye gerek yok.'
          : 'Üstteki eğri hep y = 0 idi, ama fark ters yazıldı. İşaretli toplam −32/3 çıktı. Farkı <b>üst eksi alt</b> yazınca, yani 0 − (x² − 4), alan 32/3 olur.';
      }
      sag.innerHTML =
        tablo([['Şeridin yeri', 'x = ' + say(x)], ['Yazılan fark', say(fark, 3)], ['İşaretli toplam ∫(fark) dx', say(z.isa, 3), Math.abs(z.isa - z.ger) > 1e-9], ['Gerçek alan', say(z.ger, 3), 1]]) +
        `<p>${y}</p>` + (son ? `<p class="ak-not">${son}</p>` : '');
    }
    kur();
  };

  // ================================================================ 2) kutupsal eğriyi çiz, alanı tara
  const KUTUP = {
    kard: { ad: 'Kardioid', f: 'r = 2(1 + cos θ)', r: (t) => 2 * (1 + Math.cos(t)), son: 360, g: kare(1.35, 0, 6.6), t: [2, 4], tum: 6 * PI, tumY: '6π' },
    yonca4: { ad: 'Yonca, n = 2', f: 'r = 2cos 2θ', r: (t) => 2 * Math.cos(2 * t), son: 360, g: kare(0, 0, 4.9), t: [-2, 2], tum: 2 * PI, tumY: '2π' },
    yonca3: { ad: 'Yonca, n = 3', f: 'r = 2sin 3θ', r: (t) => 2 * Math.sin(3 * t), son: 360, g: kare(0, -0.2, 4.7), t: [-2, 2], tum: PI, tumY: 'π' },
    hilal: { ad: 'Çemberin dışı, kardioidin içi', f: '2 ≤ r ≤ 2(1 + cos θ)', r: (t) => 2 * (1 + Math.cos(t)), ic: () => 2, bas: -180, son: 180, g: kare(1, 0, 6.8), t: [2, 4], tum: 8 + PI, tumY: '8 + π' },
  };
  const temiz = (v) => (Math.abs(v) < 1e-9 ? 0 : v);
  // θ = d dereceye kadar taranan ½∫(r² − r₁²)dθ; hilalde yalnız kardioidin dışarıda olduğu açılar
  function taranan(q, d) {
    const a = (q.bas || 0) * RAD;
    if (q.ic) return simpson((t) => (q.r(t) ** 2 - 4) / 2, -PI / 2, Math.min(d * RAD, PI / 2));
    return simpson((t) => q.r(t) ** 2 / 2, a, d * RAD);
  }
  // aynı işaretli açı aralıkları (derece): r = 0 noktalarında bölünür
  function parcalar(q, d) {
    if (q.ic) return d > -90 ? [[-90, Math.min(d, 90)]] : [];
    const g = q === KUTUP.yonca4 ? 90 : q === KUTUP.yonca3 ? 60 : 360;
    const ilk = q === KUTUP.yonca4 ? 45 : g;
    const l = [];
    for (let s = 0, e = ilk; s < d; s = e, e += g) l.push([s, Math.min(e, d)]);
    return l;
  }
  const PI_AD = [[0, '0'], [30, 'π/6'], [45, 'π/4'], [60, 'π/3'], [90, 'π/2'], [120, '2π/3'], [135, '3π/4'], [150, '5π/6'], [180, 'π'], [225, '5π/4'], [240, '4π/3'], [270, '3π/2'], [300, '5π/3'], [315, '7π/4'], [360, '2π']];
  const aciYaz = (d) => {
    const e = PI_AD.find(([x]) => x === Math.abs(d));
    return `${say(d)}°${e && d ? ` (${d < 0 ? '−' : ''}${e[1]})` : ''}`;
  };
  function kutupYorum(k, d) {
    const r = temiz(KUTUP[k].r(d * RAD));
    if (k === 'kard') {
      if (d === 0) return 'Işın sağa bakıyor, r = 4: eğrinin en uzak noktası. Oynat ya da θ’yı ilerlet.';
      if (d === 90) return 'cos 90° = 0, r = 2. İlk çeyrekte alanın büyük bölümü toplandı.';
      if (d < 180) return d < 90 ? 'cos θ küçülüyor, r de küçülüyor. Eğri orijine yaklaşıyor.' : 'cos θ artık eksi, r 2’den küçük. Üst yarı <b>burada bitmez</b>, π’ye kadar sürer.';
      if (d === 180) return 'cos 180° = −1, r = 0. Kalbin çukuru. <b>Üst yarı tamam:</b> alan 3π. Alt yarı aynısı, 2 ile çarpman yeter.';
      if (d < 360) return 'Alt yarı çiziliyor. cos(−θ) = cos θ olduğu için üst yarının aynadaki görüntüsü.';
      return 'Tam tur: 6π. Üst yarının iki katı.';
    }
    if (k === 'yonca4') {
      if (d === 0) return 'r = 2: sağ yaprağın <b>ucu</b>. Yarım yaprak buradan başlar.';
      if (d < 45) return 'Sağ yaprağın <b>üst yarısı</b> taranıyor.';
      if (d === 45) return 'r = 0. Yalnız <b>yarım</b> yaprak bitti: alan π/4. Dört yaprakta 8 yarım var, toplam 8·π/4 = 2π.';
      if (d === 360) return 'Tam tur, 4 yaprak, toplam 2π. Her yaprak bir kez çizildi.';
      if (r < 0) return `cos 2θ eksi, <b>r = ${say(r)}</b>. Işın ${aciYaz(d)} yönüne bakıyor ama nokta <b>karşı yönde</b>. Bu yaprak böyle çiziliyor. İntegralde bu aralığı değil, r ≥ 0 olan eş yaprağı kullan.`;
      if (r === 0) return 'r = 0: bir yaprak bitti, öbürü başlıyor.';
      return 'cos 2θ artı, nokta ışının üstünde.';
    }
    if (k === 'yonca3') {
      if (d === 0) return 'r = 0: burada θ = 0 yaprağın ucu değil, <b>başlangıcı</b>.';
      if (d < 60) return d === 30 ? 'r = 2: yaprağın ucu aralığın tam ortasında.' : 'İlk yaprak taranıyor.';
      if (d === 60) return 'r = 0. <b>Tam bir yaprak</b> bitti: alan π/3. Üç yaprak: π.';
      if (d < 120) return `r = ${say(r)}, eksi. Nokta karşı yönde, <b>alttaki yaprak</b> çiziliyor.`;
      if (d < 180) return 'Soldaki yaprak çiziliyor.';
      if (d === 180) return 'Üç yaprak da tamam, alan <b>π</b>. Eğri burada bitti.';
      if (d < 360) return '<b>Dikkat:</b> eğri aynı yaprakların üstünden ikinci kez geçiyor. Şekil değişmiyor ama toplam büyümeye devam ediyor.';
      return 'Toplam 2π oldu, gerçek alan ise π. n tekse 0’dan 2π’ye integral alan her yaprağı <b>iki kez</b> sayar.';
    }
    if (d < -90 || d > 90) return `Bu yönde kardioid (r = ${say(r)}) çemberin (r = 2) <b>içinde</b>. Çemberin dışında kardioidin içi yok, alan birikmez.`;
    if (d === -90) return 'İki eğri burada kesişiyor: 2(1 + cos θ) = 2, cos θ = 0. Tarama <b>buradan</b> başlar.';
    if (d === 90) return 'İkinci kesişim. Toplam 8 + π. Işın her açıda çemberde girdi, kardioidde çıktı.';
    return `Işın önce çembere varır: <b>giriş r = 2</b>. Sonra kardioide: <b>çıkış r = ${say(r)}</b>. 0’dan başlasaydın çemberin içini de sayardın.`;
  }
  V.reg.kutupsalCiz = function (host) {
    const c = A.kart(host, 'Kutupsal eğriyi çizme ve alanı tarama');
    let k = 'kard';
    let d = 60;
    let zam = 0;
    const dur = () => {
      clearInterval(zam);
      zam = 0;
      oyna.textContent = 'Oynat';
    };
    secici(c, 'Eğri', Object.entries(KUTUP).map(([a, q]) => [a, q.ad]), k, (a) => {
      dur();
      k = a;
      d = { kard: 60, yonca4: 30, yonca3: 45, hilal: 40 }[k];
      ciz();
    });
    const [sol, sag] = sahne(c, 'k14-tek');
    const S = V.Bolge(sol, Object.assign({ oran: 1, enCok: 440 }, KUTUP.kard.g));
    const kay = satir(c, 'ak-kaylar');
    kay.style.gridTemplateColumns = 'minmax(0, 1fr)';
    const K = A.kaydir(kay, 'θ: ışının açısı', { min: 0, max: 360, step: 1, val: d, yaz: () => aciYaz(d) }, (v) => {
      dur();
      d = v + (KUTUP[k].bas || 0);
      ciz();
    });
    const r = satir(c);
    const oyna = A.dugme(r, 'Oynat', () => {
      if (zam) return dur();
      const q = KUTUP[k];
      if (d >= q.son) d = q.bas || 0;
      if (A.azalt()) {
        d = Math.min(q.son, d + 45); // azaltılmış hareket: tek tıkta tek adım
        return ciz();
      }
      oyna.textContent = 'Duraklat';
      zam = setInterval(() => {
        if (!c.isConnected || d >= q.son) return dur();
        d += 3;
        ciz();
      }, 60);
    }, 'primary');
    A.dugme(r, 'Bir yaprak / parça', () => {
      dur();
      d = { kard: 180, yonca4: 45, yonca3: 60, hilal: 90 }[k];
      ciz();
    }, 'primary-soft');
    A.dugme(r, 'Tam tur', () => {
      dur();
      d = KUTUP[k].son;
      ciz();
    });
    A.dugme(r, 'Başa al', () => {
      dur();
      d = KUTUP[k].bas || 0;
      ciz();
    });
    function ciz() {
      const q = KUTUP[k];
      const b0 = q.bas || 0;
      if (d > q.son) d = q.son;
      K.set(d - b0);
      S.kur(Object.assign({ xt: q.t.map((v) => [v, say(v)]), yt: [] }, q.g));
      const N = (t) => cs(t, q.r(t));
      const L = [];
      parcalar(q, d).forEach(([s, e]) => {
        const p = orn(N, s * RAD, e * RAD, Math.max(4, Math.round((e - s) / 3)));
        const eksi = q.r(((s + Math.min(e, s + 2)) / 2) * RAD) < -1e-9 && !q.ic;
        const ikinci = k === 'yonca3' && s >= 180;
        L.push({ t: 'alan', p: q.ic ? [...p, ...orn((t) => cs(t, 2), e * RAD, s * RAD, 40)] : [[0, 0], ...p], renk: ikinci ? 'kirmizi' : eksi ? 'mor' : 'turuncu', donuk: 0.3 });
      });
      L.push({ t: 'cizgi', p: orn(N, 0, 2 * PI, 240), renk: 'gri', ince: true, kesik: true });
      if (q.ic) L.push({ t: 'cizgi', p: orn((t) => cs(t, 2), 0, 2 * PI, 120), renk: 'kirmizi' });
      if (d > b0) L.push({ t: 'cizgi', p: orn(N, b0 * RAD, d * RAD, Math.max(6, Math.round((d - b0) / 1.5))), renk: 'mavi' });
      const rr = temiz(q.r(d * RAD));
      const uz = (q.g.x[1] - q.g.x[0]) * 0.4;
      const boy = q.ic || k === 'kard' ? Math.min(uz, 2.9) : 2.25;
      L.push({ t: 'ok', a: [0, 0], b: cs(d * RAD, boy), renk: 'gri' });
      if (rr < 0) L.push({ t: 'cizgi', p: [[0, 0], cs(d * RAD, rr)], renk: 'mor', kesik: true });
      else if (rr > 0) L.push({ t: 'cizgi', p: [[0, 0], cs(d * RAD, rr)], renk: 'mavi' });
      if (q.ic && d >= -90 && d <= 90) L.push({ t: 'nokta', p: cs(d * RAD, 2), renk: 'yesil', ad: rr > 2.6 ? 'giriş' : '', yon: [-1, -0.4] });
      L.push({ t: 'nokta', p: cs(d * RAD, rr), renk: rr < 0 ? 'mor' : 'kirmizi', ad: q.ic ? (rr > 2.6 ? 'çıkış' : '') : 'r = ' + say(rr) });
      S.ciz(L);
      const T = taranan(q, d);
      S.aciklama(`${q.f}, ışın ${say(d)} derecede, r = ${say(rr)}, taranan alan ${say(T)}`);
      sag.innerHTML =
        `<p class="ak-buyuk k14-f">${q.f}</p>` +
        tablo([['Işının açısı θ', aciYaz(d)], ['r', say(rr)], [q.ic ? '½(r² − 2²): dilimin payı' : '½r²: dilimin payı', q.ic && rr < 2 ? 'yok' : say(q.ic ? (rr * rr - 4) / 2 : (rr * rr) / 2)], ['Şimdiye kadar toplanan', say(T), 1], ['Bölgenin gerçek alanı', `${q.tumY} ≈ ${say(q.tum)}`]]) +
        `<p>${kutupYorum(k, d)}</p>`;
    }
    ciz();
  };

  // ================================================================ 3) hacim: çatı, duvar, zemin
  // a: silindirin yarıçapı. gercek: z ≥ 0 olan cisim; duz: ∫∫(9 − r²) r dr dθ
  const parab = (a) => {
    const F = (r) => 2 * PI * ((9 * r * r) / 2 - r ** 4 / 4);
    return { duz: F(a), gercek: F(Math.min(a, 3)), kenar: 9 - a * a };
  };
  const piYaz = (v) => say(v / PI, 3) + 'π';
  V.reg.cisimHacim = function (host) {
    const c = A.kart(host, 'Yüzeyin altındaki cisim: taban, duvar, çatı');
    let k = 'par';
    let a = 2;
    let h = 1.2;
    let yy = 0.7;
    let cati = true;
    secici(c, 'Cisim', [['par', 'Soru 14.5: 9 − x² − y²'], ['sil', 'Soru 14.6: z = y²']], k, (n) => {
      k = n;
      k1.hidden = k !== 'par';
      k2.hidden = k === 'par';
      r1.hidden = k !== 'par';
      kur();
    });
    const [sol, sag] = sahne(c);
    let S;
    const k1 = satir(c, 'ak-kaylar');
    const Ka = A.kaydir(k1, 'Silindirin yarıçapı a', { min: 1, max: 3.4, step: 0.1, val: a }, (v) => { a = v; if (h > a) { h = a; Kh.set(h); } ciz('a'); });
    const Kh = A.kaydir(k1, 'Halkanın yarıçapı r', { min: 0, max: 3.4, step: 0.1, val: h }, (v) => { h = Math.min(v, a); Kh.set(h); ciz('h'); });
    const k2 = satir(c, 'ak-kaylar');
    k2.style.gridTemplateColumns = 'minmax(0, 1fr)';
    k2.hidden = true;
    A.kaydir(k2, 'Kesitin yeri y', { min: -1, max: 1, step: 0.05, val: yy }, (v) => { yy = v; ciz('y'); });
    const r1 = satir(c);
    const git = (v) => { a = v; h = Math.min(h, a); Ka.set(a); Kh.set(h); ciz('a'); };
    A.dugme(r1, 'a = 2 (soru)', () => git(2));
    A.dugme(r1, 'a = 3: duvar biter', () => git(3), 'primary-soft');
    A.dugme(r1, 'a = 3,4: çatı zeminin altında', () => git(3.4), 'primary-soft');
    const bc = A.dugme(r1, 'Çatıyı kaldır', () => { cati = !cati; bc.textContent = cati ? 'Çatıyı kaldır' : 'Çatıyı koy'; bc.setAttribute('aria-pressed', !cati); ciz(); });
    function kur() {
      sol.innerHTML = '';
      S = k === 'par'
        ? V.Uzay(sol, { kapsam: 4.3, merkez: [0, 0, 2], eksen: [4, 4, 4.7], izgara: false, cetvel: false, oran: 0.95, enCok: 440, bakis: [32, 18] })
        : V.Uzay(sol, { kapsam: 1.75, merkez: [0.45, 0, 0.45], eksen: [1.2, 1.2, 1.2], izgara: false, cetvel: false, oran: 0.85, enCok: 420, bakis: [38, 24] });
      ciz();
    }
    const cember = (r, z, renk, o) => Object.assign({ t: 'egri', f: (t) => [r * Math.cos(t), r * Math.sin(t), z], n: 72, renk }, o);
    function ciz(ne) {
      if (k === 'par') paraboloid(ne);
      else silindir();
    }
    const ZO = 0.5; // z ekseni yarı ölçekte: cisim ince uzun görünmesin
    function paraboloid(ne) {
      const v = parab(a);
      const R = Math.min(a, 3);
      const z = 9 - h * h;
      const f = (r) => ZO * (9 - r * r);
      const tur = { q: [0, 2 * PI], nq: 24 };
      const L = [
        Object.assign({ t: 'yuzey', renk: 'gri', donuk: 0.12, ns: 2, s: [0, R], f: (r, t) => [...cs(t, r), 0] }, tur),
        a < 3 ? Object.assign({ t: 'yuzey', renk: 'mavi', donuk: 0.16, ns: 2, s: [0, ZO * v.kenar], f: (q, t) => [...cs(t, a), q] }, tur) : null,
        cati ? Object.assign({ t: 'yuzey', renk: 'turuncu', donuk: 0.2, ns: 6, s: [0, R], f: (r, t) => [...cs(t, r), f(r)] }, tur) : null,
        a > 3 ? Object.assign({ t: 'yuzey', renk: 'kirmizi', donuk: 0.3, ns: 2, s: [3, a], f: (r, t) => [...cs(t, r), f(r)] }, tur) : null,
        cember(R, 0, 'mavi'),
        a < 3 ? cember(a, ZO * v.kenar, 'mavi') : null,
        a > 3 ? cember(a, 0, 'gri', { kesik: true, ince: true }) : null,
        { t: 'nokta', p: [0, 0, ZO * 9], r: 3, renk: 'turuncu', ad: 'z = 9', yon: [1, -0.4] },
        a < 2.95 ? { t: 'etiket', p: [0, a, ZO * v.kenar], ad: 'z = ' + say(v.kenar), renk: 'mavi', yon: [1, 0] } : null,
        { t: 'etiket', p: [0, R, 0], ad: 'r = ' + say(R), renk: 'mavi', yon: [1, 0.8] },
      ];
      if (h > 0.05) {
        const renk = z < 0 ? 'kirmizi' : 'yesil';
        L.push(cember(h, 0, renk), cember(h, ZO * z, renk), Math.abs(z) > 0.05 ? Object.assign({ t: 'yuzey', renk, donuk: 0.32, ns: 1, s: [Math.min(0, ZO * z), Math.max(0, ZO * z)], f: (q, t) => [...cs(t, h), q] }, tur) : null);
      }
      S.ciz(L);
      S.aciklama(`Yarıçapı ${say(a)} olan silindirin içinde, paraboloidin altındaki cisim. Hacim ${piYaz(v.gercek)}`);
      const cev = 2 * PI * h;
      let y;
      if (a > 3.0001) y = `Kenarda yükseklik 9 − ${say(a)}² = <b>${say(v.kenar)}</b>, eksi. Kırmızı bölümde çatı zeminin <b>altına</b> indi. Düz integral oradan ${piYaz(v.gercek - v.duz)} düşer ve gerçek hacmi vermez. “Yükseklik artı mı?” kontrolü bunun içindir. Taban r ≤ 3 alınmalı.`;
      else if (Math.abs(a - 3) < 1e-9) y = 'Kenarda yükseklik tam <b>0</b>. Duvar kalmadı, çatı zemine kendisi değiyor. İkiz 14.2’deki durum budur: tabanı silindir değil, çatının kendisi belirler.';
      else y = `Kenarda yükseklik 9 − ${say(a)}² = <b>${say(v.kenar)}</b>, artı. ${renkli('mavi', 'Duvar')} bu boyda. Silindirin denkleminde z yok, bu yüzden dik duvardır ve yalnız r’nin sınırını verir.`;
      const y2 = ne === 'h' || h > 0.05
        ? `<p class="ak-not">${renkli(z < 0 ? 'kirmizi' : 'yesil', 'Halka')}: çevre 2πr = ${say(cev)}, boy 9 − r² = ${say(z)}, ikisinin çarpımı ${say(cev * z)}. ${h < 0.8 ? 'Ortada çatı yüksek ama halka <b>kısa</b>, payı küçük.' : 'Dışa gittikçe boy azalır ama halka uzar.'} İntegraldeki <b>r çarpanı</b> bu çevreden gelir.</p>`
        : '<p class="ak-not">r = 0: çatı en yüksek yerinde (9), ama halkanın çevresi 0. Hacme payı yok. r çarpanı bunu söyler.</p>';
      sag.innerHTML =
        `<p class="k14-int">${A.itg('0', '2π')}${A.itg('0', say(a))} (9 − r²)·r dr dθ</p>` +
        tablo([['İntegralin değeri', `${piYaz(v.duz)} ≈ ${say(v.duz)}`, a <= 3], ['Cismin hacmi', `${piYaz(v.gercek)} ≈ ${say(v.gercek)}`, 1]]) + `<p>${y}</p>${y2}<p class="viz-hint">Şekilde z ekseni yarı ölçekte çizildi.</p>`;
    }
    function silindir() {
      const z = yy * yy;
      const yuz = (y0, y1, x) => [[x, y0, 0], ...orn((s) => [x, s, s * s], y0, y1, 16), [x, y1, 0]];
      S.ciz([
        { t: 'cokgen', p: [[0, -1, 0], [1, -1, 0], [1, 1, 0], [0, 1, 0]], renk: 'gri', donuk: 0.14 },
        { t: 'yuzey', renk: 'turuncu', donuk: 0.2, ns: 4, nq: 16, s: [0, 1], q: [-1, 1], f: (x, s) => [x, s, s * s] },
        { t: 'cokgen', p: [[0, -1, 0], [1, -1, 0], [1, -1, 1], [0, -1, 1]], renk: 'mavi', donuk: 0.1 },
        { t: 'cokgen', p: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], renk: 'mavi', donuk: 0.1 },
        { t: 'cokgen', p: yuz(-1, 1, 1), renk: 'mavi', donuk: 0.12 },
        { t: 'cizgi', p: yuz(-1, 1, 1), kapali: true, renk: 'mavi' }, { t: 'cizgi', p: yuz(-1, 1, 0), kapali: true, renk: 'mavi', ince: true },
        { t: 'cizgi', p: [[0, -1, 1], [1, -1, 1]], renk: 'mavi' }, { t: 'cizgi', p: [[0, 1, 1], [1, 1, 1]], renk: 'mavi' }, { t: 'cizgi', p: [[0, 1, 0], [1, 1, 0]], renk: 'mavi', ince: true }, { t: 'cizgi', p: [[0, -1, 0], [1, -1, 0]], renk: 'mavi', ince: true },
        z > 1e-4 ? { t: 'cokgen', p: [[0, yy, 0], [1, yy, 0], [1, yy, z], [0, yy, z]], renk: 'yesil', donuk: 0.55 } : null,
        { t: 'cizgi', p: [[0, yy, 0], [1, yy, 0], [1, yy, z], [0, yy, z]], kapali: true, renk: 'yesil' },
      ]);
      S.aciklama(`z = y kare çatısının altındaki cisim, y = ${say(yy)} kesitinin alanı ${say(z, 3)}`);
      const F = (yy ** 3 + 1) / 3;
      sag.innerHTML =
        `<p class="k14-int">${A.itg('0', '1')}${A.itg('−1', '1')} y² dy dx</p>` +
        tablo([['Kesitin yeri', 'y = ' + say(yy)], ['Kesitin alanı: 1 · y²', say(z, 3)], ['y = −1’den buraya kadar hacim', say(F, 3), 1], ['Bütün cisim', '2/3 ≈ 0,667']]) +
        `<p>${Math.abs(yy) < 1e-9 ? 'y = 0’da çatı zemine <b>değiyor</b>, kesit yok oldu. Çatı zeminin altına inmediği için integral yine doğrudan hacmi verir.' : `${renkli('yesil', 'Kesit')} 1 birim uzunluğunda, y² = ${say(z, 3)} yüksekliğinde bir dikdörtgendir. y = ${say(-yy)}’de de aynısı var, çünkü (−y)² = y². Yarısını hesaplayıp 2 ile çarpabilirsin.`}</p>` +
        (yy >= 1 ? '<p class="ak-not">Tarama bitti: 1/3 + 1/3 = 2/3.</p>' : '');
    }
    kur();
  };

  // ================================================================ 4) yoğunluk haritası
  const YOG = {
    sabit: { ad: 'δ = k (homojen)', f: () => 1, soz: 'Yoğunluk her yerde aynı' },
    r: { ad: 'δ = kr', f: (x, y) => Math.hypot(x, y), soz: 'Orijine uzaklıkla orantılı' },
    r2: { ad: 'δ = kr²', f: (x, y) => x * x + y * y, soz: 'Orijine uzaklığın karesiyle orantılı' },
    y: { ad: 'δ = k|y|', f: (x, y) => Math.abs(y), soz: 'x eksenine uzaklıkla orantılı' },
  };
  const kr = (t) => 2 * (1 + Math.cos(t));
  const LEV = {
    kare: { ad: 'Kare [0, 3] × [0, 3]', g: kare(1.35, 1.35, 4.1), t: [3], A: 9, Ay: '9', m: { sabit: '9k', r: '9(√2 + ln(1 + √2))k', r2: '54k', y: '(27/2)k' }, enb: { sabit: 1, r: 3 * Math.SQRT2, r2: 18, y: 3 } },
    daire: { ad: 'Daire, yarıçap 2', g: kare(0, 0, 5), t: [-2, 2], A: 4 * PI, Ay: '4π', m: { sabit: '4πk', r: '(16π/3)k', r2: '8πk', y: '(32/3)k' }, enb: { sabit: 1, r: 2, r2: 4, y: 2 } },
    kard: { ad: 'Kardioidin üst yarısı', g: { x: [-1.1, 4.7], y: [-1.3, 3.7] }, t: [2, 4], A: 3 * PI, Ay: '3π', m: { sabit: '3πk', r: '(20π/3)k', r2: '(35π/2)k', y: '(32/3)k' }, enb: { sabit: 1, r: 4, r2: 16, y: (3 * Math.sqrt(3)) / 2 } },
  };
  // kütle (k = 1): yazılan tam değerden bağımsız sayısal toplam
  function kutle(b, y) {
    const f = YOG[y].f;
    if (b === 'kare') return simpson((q) => simpson((x) => f(x, q), 0, 3, 200), 0, 3, 200);
    const son = b === 'daire' ? 2 * PI : PI;
    const R = b === 'daire' ? () => 2 : kr;
    return simpson((t) => simpson((r) => f(...cs(t, r)) * r, 0, R(t), 40), 0, son, 720);
  }
  const icinde = (b, x, y) => (b === 'kare' ? x >= 0 && x <= 3 && y >= 0 && y <= 3 : b === 'daire' ? Math.hypot(x, y) <= 2 : y >= 0 && Math.hypot(x, y) <= kr(Math.atan2(y, x)));
  function hucreler(b) {
    const h = [];
    if (b === 'kare') {
      for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) h.push({ m: [(i + 0.5) / 4, (j + 0.5) / 4], p: [[i / 4, j / 4], [(i + 1) / 4, j / 4], [(i + 1) / 4, (j + 1) / 4], [i / 4, (j + 1) / 4]] });
      return h;
    }
    const son = b === 'daire' ? 2 * PI : PI;
    const nt = b === 'daire' ? 36 : 24;
    const R = b === 'daire' ? () => 2 : kr;
    for (let j = 0; j < nt; j++) {
      const [t0, t1] = [(son * j) / nt, (son * (j + 1)) / nt];
      for (let i = 0; i < 8; i++) {
        const q = (s, t) => cs(t, (R(t) * s) / 8);
        h.push({ m: q(i + 0.5, (t0 + t1) / 2), p: [q(i, t0), q(i + 1, t0), q(i + 1, (t0 + t1) / 2), q(i + 1, t1), q(i, t1)] });
      }
    }
    return h;
  }
  V.reg.yogunlukLevha = function (host) {
    const c = A.kart(host, 'Yoğunluk haritası ve levhanın kütlesi');
    let b = 'kare';
    let y = 'r2';
    const P = { kare: [2, 1.5], daire: [1, 1], kard: [2, 1.4] };
    const secB = secici(c, 'Levha', Object.entries(LEV).map(([a, q]) => [a, q.ad]), b, (a) => ((b = a), kur()));
    const secY = secici(c, 'Yoğunluk', Object.entries(YOG).map(([a, q]) => [a, q.ad]), y, (a) => ((y = a), ciz()));
    const [sol, sag] = sahne(c, 'k14-tek');
    const gez = (p) => {
      if (!icinde(b, p[0], p[1])) return;
      P[b] = p;
      KX.set(p[0]);
      KY.set(p[1]);
      ciz();
    };
    const S = V.Bolge(sol, Object.assign({ oran: 1, enCok: 430, tut: gez }, LEV.kare.g));
    S.kutu.classList.add('k14-gez');
    const kay = satir(c, 'ak-kaylar');
    const oyna = (i, v) => {
      const p = P[b].slice();
      p[i] = v;
      if (icinde(b, p[0], p[1])) {
        P[b] = p;
        ciz();
      } else {
        (i ? KY : KX).set(P[b][i]);
        ciz('Nokta levhanın <b>dışına</b> çıkamaz. Orada yoğunluk tanımlı değil.');
      }
    };
    const KX = A.kaydir(kay, 'Noktanın x’i', { min: -2, max: 4, step: 0.1, val: 2 }, (v) => oyna(0, v));
    const KY = A.kaydir(kay, 'Noktanın y’si', { min: -2, max: 3, step: 0.1, val: 1.5 }, (v) => oyna(1, v));
    const r = satir(c);
    const git = (bb, yy) => {
      b = bb;
      y = yy;
      secB(b);
      secY(y);
      kur();
    };
    A.dugme(r, 'Soru 14.7', () => git('kare', 'r2'), 'primary-soft');
    A.dugme(r, 'İkiz 14.3', () => git('daire', 'r'), 'primary-soft');
    A.dugme(r, 'Soru 14.8', () => git('kard', 'r'), 'primary-soft');
    let H = [];
    function kur() {
      H = hucreler(b);
      KX.set(P[b][0]);
      KY.set(P[b][1]);
      ciz();
    }
    function ciz(uyari) {
      const q = LEV[b];
      const g = YOG[y];
      const [px, py] = P[b];
      S.kur(Object.assign({ xt: q.t.map((v) => [v, say(v)]), yt: b === 'kare' ? [[3, '3']] : b === 'daire' ? [[-2, '−2'], [2, '2']] : [[2, '2']] }, q.g));
      const enb = q.enb[y];
      const L = H.map((h) => ({ t: 'alan', p: h.p, renk: 'mavi', donuk: 0.05 + 0.8 * (y === 'sabit' ? 0.45 : g.f(...h.m) / enb) }));
      const cev = b === 'kare' ? [[0, 0], [3, 0], [3, 3], [0, 3], [0, 0]] : b === 'daire' ? orn((t) => cs(t, 2), 0, 2 * PI, 90) : [...orn((t) => cs(t, kr(t)), 0, PI, 90), [4, 0]];
      L.push({ t: 'cizgi', p: cev, renk: 'mavi' });
      if (y === 'y') L.push({ t: 'cizgi', p: [[px, 0], [px, py]], renk: 'turuncu', kalin: true });
      else if (y !== 'sabit') L.push({ t: 'cizgi', p: [[0, 0], [px, py]], renk: 'turuncu', kalin: true });
      L.push({ t: 'nokta', p: [px, py], renk: 'kirmizi', r: 6 });
      S.ciz(L);
      const dn = g.f(px, py);
      const m = kutle(b, y);
      S.aciklama(`${q.ad}, ${g.soz}. Noktadaki yoğunluk ${say(dn)}k, kütle ${say(m)}k`);
      const nere = y === 'sabit' ? 'Noktayı gezdir: yoğunluk hiç değişmiyor. İntegrale gerek yok, <b>m = k·A</b>.'
        : y === 'y' ? `${renkli('turuncu', 'Turuncu çizgi')} x eksenine uzaklık: |y| = ${say(Math.abs(py))}. x’i değiştirince yoğunluk <b>değişmez</b>.`
        : `${renkli('turuncu', 'Turuncu çizgi')} orijine uzaklık: √(${say(px)}² + ${say(py)}²) = ${say(Math.hypot(px, py))}. ${y === 'r2' ? 'Yoğunluk bunun <b>karesi</b> ile büyür, kenarlar çok ağırlaşır.' : 'Yoğunluk bununla aynı oranda büyür.'}`;
      const koor = b === 'kare'
        ? y === 'r' ? 'Bölge kare, δ köklü. Sınavda gelmesi zor bir birleşim: kartezyende kök, kutupsalda 3/cos θ sınırı çıkar.' : 'Bölge kare: <b>kartezyen</b>. Dört sınır da sayı.'
        : `Bölge ${b === 'daire' ? 'daire' : 'kardioid'}: <b>kutupsal</b>. İçeride δ·r = ${{ sabit: 'k·r', r: 'kr·r = kr²', r2: 'kr²·r = kr³', y: 'kr|sin θ|·r = kr²|sin θ|' }[y]}.`;
      const o = m / q.A;
      sag.innerHTML =
        `<p class="ak-hukum">${g.soz}</p>` +
        tablo([['Noktadaki yoğunluk', say(dn) + 'k'], ['Alan', `${q.Ay}${b === 'kare' ? '' : ' ≈ ' + say(q.A)}`], ['Kütle m', `${q.m[y]}`, 1], ['Sayı olarak', '≈ ' + say(m) + 'k'], ['Ortalama yoğunluk m/A', '≈ ' + say(o) + 'k']]) +
        `<p>${nere}</p><p>${koor}</p>` +
        `<p class="ak-not">${uyari || (y === 'sabit' ? 'Ortalama yoğunluk k’nın kendisi.' : `Kontrol: yoğunluk 0 ile ${say(enb)}k arasında. Ortalama ${say(o)}k bu aralıkta.`)}</p>`;
    }
    kur();
  };

  V.k14 = { EGRI, KUTUP, LEV, YOG, toplamlar, taranan, parcalar, parab, kutle, icinde, kutupYorum };
})();

/* Konu 15 arayüzleri: tahterevalli, levhaDenge, pappusUzay, eylemsizlik, hesap15. Hesap işlevleri V.k15 içinde, tex/dogrula/konu15.py sınar. */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, itg } = A;
  const PI = Math.PI;
  const RAD = PI / 180;
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const sahne = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'k15-seg'), ad, l, ilk, fn);
  const tablo = (l) => `<table class="k15-tab"><tbody>${l.map(([a, b, v]) => `<tr class="${v ? 'vur' : ''}"><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const renkli = (r, t) => `<span class="k15-nk r-${r}">${t}</span>`;
  const kes = (a, b) => `<span class="k15-kes"><span>${a}</span><span>${b}</span></span>`;
  // cubuk([[ad, [[renk, değer]...], yazı]], en büyük)
  const cubuk = (l, enb) =>
    `<div class="k15-ct">${l.map(([ad, p, y]) => `<div><span>${ad}</span><i aria-hidden="true">${p.map(([r, d]) => `<b class="r-${r}" style="width:${((100 * Math.max(0, d)) / (enb || 1)).toFixed(1)}%"></b>`).join('')}</i><output>${y}</output></div>`).join('')}</div>`;
  const K = (V.k15 = {});

  // ================================================================ 1) tahterevalli
  K.denge = (l, p) => {
    const m = l.reduce((t, [a]) => t + a, 0);
    const et = (f) => l.reduce((t, [a, x]) => t + a * Math.max(0, f(x)), 0);
    return { m, G: l.reduce((t, [a, x]) => t + a * x, 0) / m, sol: et((x) => p - x), sag: et((x) => x - p) };
  };
  V.reg.tahterevalli = function (host) {
    const c = A.kart(host, 'Tahterevalli: iki kütle ve bir destek');
    const s = { m1: 3, x1: 1, m2: 1, x2: 5, p: 3 };
    const [sol, sag] = sahne(c);
    const kutu = el('div', 'uz uz2');
    kutu.setAttribute('role', 'img');
    kutu.innerHTML = '<svg aria-hidden="true"></svg>';
    const svg = kutu.firstChild;
    sol.append(kutu);
    let W = 0;
    const kay = satir(c, 'ak-kaylar');
    const ek = (ad, k, o) => A.kaydir(kay, ad, Object.assign({ val: s[k] }, o), (v) => ((s[k] = v), ciz()));
    const KY = {
      m1: ek('Turuncu kütle (kg)', 'm1', { min: 1, max: 6 }),
      x1: ek('Turuncunun yeri', 'x1', { min: 0, max: 8, step: 0.5 }),
      m2: ek('Yeşil kütle (kg)', 'm2', { min: 1, max: 6 }),
      x2: ek('Yeşilin yeri', 'x2', { min: 0, max: 8, step: 0.5 }),
      p: ek('Desteğin yeri', 'p', { min: 0, max: 8, step: 0.05 }),
    };
    const r = satir(c);
    const git = (y) => {
      Object.assign(s, y);
      Object.entries(y).forEach(([k, v]) => KY[k].set(v));
      ciz();
    };
    A.dugme(r, 'Desteği denge noktasına koy', () => git({ p: K.denge([[s.m1, s.x1], [s.m2, s.x2]], 0).G }), 'primary-soft');
    A.dugme(r, 'Metindeki örnek', () => git({ m1: 3, x1: 1, m2: 1, x2: 5, p: 3 }));
    function ciz() {
      const d = K.denge([[s.m1, s.x1], [s.m2, s.x2]], s.p);
      const net = d.sag - d.sol;
      const den = Math.abs(net) < 0.03 * d.m;
      const aci = den ? 0 : Math.sign(net) * Math.min(9, 2 + Math.abs(net) * 0.8);
      if (W) {
        const H = 210;
        const X = (x) => 26 + ((W - 52) * x) / 8;
        const y0 = 118;
        const px = X(s.p);
        const don = (x, h) => {
          const a = aci * RAD;
          const dx = X(x) - px;
          return [px + dx * Math.cos(a) + h * Math.sin(a), y0 + dx * Math.sin(a) - h * Math.cos(a)];
        };
        const top = (m, x, renk) => {
          const R = 9 + 2.6 * Math.sqrt(m) * 1.6;
          const [cx, cy] = don(x, R + 3);
          return `<circle class="uz-n r-${renk}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${R.toFixed(1)}"/><text class="k15-yaz" x="${cx.toFixed(1)}" y="${cy.toFixed(1)}">${m}</text>`;
        };
        const [a, b] = [don(0, 0), don(8, 0)];
        let o = `<path class="uz-ek" d="M10,176H${W - 10}"/>`;
        for (let i = 0; i <= 8; i++) o += `<path class="uz-ek" d="M${X(i).toFixed(1)},172v8"/><text class="uz-s" x="${X(i).toFixed(1)}" y="192">${i}</text>`;
        o += `<path class="uz-c r-gri kesik ince" d="M${X(d.G).toFixed(1)},176V60"/><text class="uz-s uz-ea" x="${Math.max(20, Math.min(W - 20, X(d.G))).toFixed(1)}" y="48">x̄</text>`;
        o += `<path class="uz-ok r-kirmizi" d="M${px.toFixed(1)},${y0 + 3}L${(px - 17).toFixed(1)},172H${(px + 17).toFixed(1)}Z"/>`;
        o += `<path class="k15-kir r-mavi" d="M${a.map((q) => q.toFixed(1)).join(',')}L${b.map((q) => q.toFixed(1)).join(',')}"/>`;
        o += top(s.m1, s.x1, 'turuncu') + top(s.m2, s.x2, 'yesil');
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.setAttribute('height', H);
        svg.innerHTML = o;
      }
      kutu.setAttribute('aria-label', `Destek ${say(s.p)} noktasında. Denge noktası ${say(d.G)}.`);
      const yan = (m, x) => (x === s.p ? 'desteğin tam üstünde, etkisi 0' : `${say(m)} · ${say(Math.abs(x - s.p))} = ${say(m * Math.abs(x - s.p))} (${x < s.p ? 'sol' : 'sağ'})`);
      sag.innerHTML =
        `<p class="ak-hukum ${den ? 'iyi' : 'ko'}">${den ? 'Dengede' : net > 0 ? 'Sağa devriliyor' : 'Sola devriliyor'}</p>` +
        cubuk([['Sol etki', [['turuncu', d.sol]], say(d.sol)], ['Sağ etki', [['yesil', d.sag]], say(d.sag)]], Math.max(d.sol, d.sag, 1)) +
        `<p class="ak-h">${renkli('turuncu', 'turuncu')}: ${yan(s.m1, s.x1)}<br>${renkli('yesil', 'yeşil')}: ${yan(s.m2, s.x2)}</p>` +
        `<p class="ak-h">x̄ = ${kes(`${s.m1}·${say(s.x1)} + ${s.m2}·${say(s.x2)}`, `${s.m1} + ${s.m2}`)} = <b>${say(d.G)}</b></p>` +
        `<p class="ak-not">${den ? 'İki yandaki kütle × uzaklık çarpımları eşit. Kütleler eşit olmasa da denge kuruldu.' : `Desteği ${d.G > s.p ? 'sağa' : 'sola'} kaydır: o tarafın uzaklığı kısalır, etkisi azalır, öbür tarafınki artar.`}</p>`;
    }
    const olc = () => {
      if (kutu.clientWidth && kutu.clientWidth !== W) {
        W = kutu.clientWidth;
        ciz();
      }
    };
    if (window.ResizeObserver) new ResizeObserver(olc).observe(kutu);
    ciz();
    olc();
  };

  // ================================================================ 2) levhayı bir noktada tut
  const kok = (x) => Math.sqrt(Math.max(0, x));
  const orn = (f, a, b, n) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n));
  // ara(x): x'teki düşey kesitin y aralıkları; p: çevre
  const LEVHA = {
    par2: { ad: 'Soru 15.1: iki parabol', x: [-1, 2], ara: (x) => (x <= 0 ? [[-kok(4 * x + 4), kok(4 * x + 4)]] : [[-kok(4 - 2 * x), kok(4 - 2 * x)]]), p: [...orn((y) => [(y * y - 4) / 4, y], -2, 2, 40), ...orn((y) => [(4 - y * y) / 2, y], 2, -2, 40)], k: { x: [-1.7, 2.8], y: [-2.7, 2.7], xt: [[-1, '−1'], [1, '1'], [2, '2']], yt: [[-2, '−2'], [2, '2']] }, b: [1.5, 1], G: '(2/5, 0)' },
    par1: { ad: 'İkiz 15.1: y = 4 − x²', x: [-2, 2], ara: (x) => [[0, 4 - x * x]], p: orn((x) => [x, 4 - x * x], -2, 2, 60), k: { x: [-2.8, 2.8], y: [-0.8, 4.8], xt: [[-2, '−2'], [2, '2']], yt: [[4, '4']] }, b: [-1, 2.5], G: '(0, 8/5)' },
    ucgen: { ad: 'Dik üçgen', x: [0, 3], ara: (x) => [[0, 3 - x]], p: [[0, 0], [3, 0], [0, 3]], k: { x: [-0.8, 3.8], y: [-0.8, 3.8], xt: [[3, '3']], yt: [[3, '3']] }, b: [1.5, 1], G: '(1, 1)' },
    el: { ad: 'Ek 5: L levha', x: [0, 4], ara: (x) => (x < 1 ? [[0, 5]] : [[0, 1]]), p: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 5], [0, 5]], k: { x: [-0.9, 5], y: [-0.7, 5.7], xt: [[1, '1'], [4, '4']], yt: [[1, '1'], [5, '5']] }, b: [0.5, 2.5], G: '(5/4, 7/4)' },
  };
  // yoğunluk 1 + s·(x − x0)/(x1 − x0); [m, ∬xδ, ∬yδ] ve p noktasına göre sol/sağ/alt/üst etkiler
  K.levha = (ad, s, p) => {
    const q = LEVHA[ad];
    const [a, b] = q.x;
    const n = 2400;
    const h = (b - a) / n;
    const t = { m: 0, x: 0, y: 0, sol: 0, sag: 0, alt: 0, ust: 0 };
    const [px, py] = p || [0, 0];
    for (let i = 0; i < n; i++) {
      const x = a + (i + 0.5) * h;
      const d = (1 + (s * (x - a)) / (b - a)) * h;
      q.ara(x).forEach(([u, v]) => {
        const dm = d * (v - u);
        t.m += dm;
        t.x += dm * x;
        t.y += (d * (v * v - u * u)) / 2;
        if (x < px) t.sol += dm * (px - x);
        else t.sag += dm * (x - px);
        const o = Math.max(u, Math.min(v, py));
        t.ust += d * ((v * v - o * o) / 2 - py * (v - o));
        t.alt += d * (py * (o - u) - (o * o - u * u) / 2);
      });
    }
    t.G = [t.x / t.m, t.y / t.m];
    return t;
  };
  V.reg.levhaDenge = function (host) {
    const c = A.kart(host, 'Levhayı denge noktasında tutma');
    let k = 'par2';
    let s = 0;
    let p = LEVHA[k].b.slice();
    secici(c, 'Levha', Object.entries(LEVHA).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      p = LEVHA[k].b.slice();
      kur();
    });
    const [sol, sag] = sahne(c);
    const S = V.Bolge(sol, Object.assign({ oran: 0.95, enCok: 380, tut: (q) => { p = sik(q); koy(); ciz(); } }, LEVHA[k].k));
    S.kutu.style.cursor = 'crosshair';
    const sik = (q) => q.map((v, i) => {
      const [a, b] = LEVHA[k].k[i ? 'y' : 'x'];
      return Math.max(a, Math.min(b, Math.round(v * 20) / 20));
    });
    const kay = satir(c, 'ak-kaylar uc');
    let KX;
    let KYY;
    const kaylar = () => {
      kay.innerHTML = '';
      const q = LEVHA[k].k;
      const u = (v) => Math.ceil(v * 10) / 10;
      KX = A.kaydir(kay, 'Destek x', { min: u(q.x[0]), max: q.x[1], step: 0.05, val: p[0] }, (v) => ((p = [v, p[1]]), ciz()));
      KYY = A.kaydir(kay, 'Destek y', { min: u(q.y[0]), max: q.y[1], step: 0.05, val: p[1] }, (v) => ((p = [p[0], v]), ciz()));
      A.kaydir(kay, 'Sağa doğru ağırlaşma', { min: 0, max: 4, step: 0.5, val: s, yaz: (v) => (v ? `sağ kenar ${say(1 + v)} kat` : 'homojen') }, (v) => ((s = v), ciz()));
    };
    const koy = () => {
      KX.set(p[0]);
      KYY.set(p[1]);
    };
    const r = satir(c);
    A.dugme(r, 'Desteği G noktasına koy', () => {
      p = K.levha(k, s).G;
      koy();
      ciz();
    }, 'primary-soft');
    const kur = () => {
      S.kur(LEVHA[k].k);
      kaylar();
      ciz();
    };
    function ciz() {
      const q = LEVHA[k];
      const t = K.levha(k, s, p);
      const G = t.G;
      const [a, b] = q.x;
      const n = 28;
      const l = [];
      for (let i = 0; i < n; i++) {
        const x0 = a + ((b - a) * i) / n;
        const x1 = a + ((b - a) * (i + 1)) / n;
        const xo = (x0 + x1) / 2;
        const yg = (1 + (s * (xo - a)) / (b - a)) / (1 + s);
        const e = 1e-9;
        const A0 = q.ara(x0 + e);
        const A1 = q.ara(x1 - e);
        A0.forEach((u, j) => {
          const bol = p[0] > x0 && p[0] < x1 ? [[x0, p[0]], [p[0], x1]] : [[x0, x1]];
          const yy = (x, m) => u[m] + ((A1[j][m] - u[m]) * (x - x0)) / (x1 - x0);
          bol.forEach(([c0, c1]) => l.push({ t: 'alan', renk: (c0 + c1) / 2 < p[0] ? 'turuncu' : 'yesil', donuk: 0.1 + 0.42 * yg, p: [[c0, yy(c0, 0)], [c1, yy(c1, 0)], [c1, yy(c1, 1)], [c0, yy(c0, 1)]] }));
        });
      }
      const f = Math.hypot(G[0] - p[0], G[1] - p[1]);
      const den = f < 0.06;
      l.push({ t: 'cizgi', p: [...q.p, q.p[0]], renk: 'mavi' });
      l.push({ t: 'cizgi', p: [[p[0], q.k.y[0]], [p[0], q.k.y[1]]], renk: 'gri', kesik: true, ince: true });
      if (f > 0.28) l.push({ t: 'ok', a: p, b: G, renk: 'mor' });
      l.push({ t: 'nokta', p: G, renk: 'kirmizi', ad: 'G', r: 6 });
      l.push({ t: 'nokta', p, renk: 'mavi', ad: den ? '' : 'destek', r: 6 });
      S.ciz(l);
      S.aciklama(`${q.ad}. Destek (${say(p[0])}; ${say(p[1])}), ağırlık merkezi (${say(G[0])}; ${say(G[1])})`);
      const yon = [];
      if (Math.abs(G[0] - p[0]) > 0.04) yon.push(G[0] > p[0] ? 'sağa' : 'sola');
      if (Math.abs(G[1] - p[1]) > 0.04) yon.push(G[1] > p[1] ? 'üst kenara' : 'alt kenara');
      const enb = Math.max(t.sol, t.sag, t.alt, t.ust);
      const kap = q.ara(G[0]).some(([u, v]) => G[1] >= u && G[1] <= v);
      sag.innerHTML =
        `<p class="ak-hukum ${den ? 'iyi' : 'ko'}">${den ? 'Dengede' : `Devriliyor: ${yon.join(' ve ') || 'çok az'} doğru`}</p>` +
        cubuk([['Sol etki', [['turuncu', t.sol]], say(t.sol)], ['Sağ etki', [['yesil', t.sag]], say(t.sag)], ['Alt etki', [['gri', t.alt]], say(t.alt)], ['Üst etki', [['gri', t.ust]], say(t.ust)]], enb) +
        tablo([['kütle m', say(t.m)], ['∬ x δ dA', say(t.x)], ['∬ y δ dA', say(t.y)], ['G = (x̄; ȳ)', `(${say(G[0])}; ${say(G[1])})`, 1]]) +
        `<p class="ak-not">${
          den && !kap ? 'G levhanın <b>dışında</b>. Hesap doğru, ama gerçekte oraya parmağını koyamazsın.' :
          den ? 'Sol ile sağ, alt ile üst etkiler eşitlendi. Bu nokta G’dir.' :
          s ? `Rengi daha belirgin taraf ağır. Yoğunluk arttıkça G sağa kayıyor. Homojen levhada G = ${q.G} idi.` :
          `Mor ok destekten G’ye gider: levha o yana devrilir. ${t.sol > t.sag ? 'Turuncu' : 'Yeşil'} tarafın kütle × uzaklık toplamı daha büyük.`
        }</p>`;
    }
    kur();
  };

  // ================================================================ 3) Pappus: bölgeyi döndür
  // d: merkezin eksene uzaklığı; kenar(q): merkeze göre çevre, q 0..1; L: merkezin solunda kalan en
  const cok = (l) => (q) => {
    const i = Math.min(l.length - 2, Math.floor(q * (l.length - 1)));
    const u = q * (l.length - 1) - i;
    return [l[i][0] + u * (l[i + 1][0] - l[i][0]), l[i][1] + u * (l[i + 1][1] - l[i][1])];
  };
  const DON = {
    koni: { ad: 'Soru 15.2: üçgen', L: 1, y: 4 / 3, nq: 12, A: 6, Ay: '6', d: 1, kenar: cok([[-1, -4 / 3], [2, -4 / 3], [-1, 8 / 3], [-1, -4 / 3]]), cisim: (d) => (d === 1 ? 'koni (R = 3, H = 4)' : 'ortası delik cisim') },
    torus: { ad: 'İkiz 15.2: daire', L: 1, y: 0, nq: 20, A: PI, Ay: 'π', d: 3, kenar: (q) => [Math.cos(2 * PI * q), Math.sin(2 * PI * q)], cisim: () => 'simit (torus)' },
    dik: { ad: 'Dikdörtgen örneği', L: 1, y: 1.5, nq: 8, A: 6, Ay: '6', d: 3, kenar: cok([[-1, -1.5], [1, -1.5], [1, 1.5], [-1, 1.5], [-1, -1.5]]), cisim: (d) => (d === 1 ? 'dolu silindir' : 'ortası delik silindir') },
  };
  K.pappus = (k, d, aci) => ({ yol: aci * RAD * d, V: aci * RAD * d * DON[k].A, olur: d >= DON[k].L });
  V.reg.pappusUzay = function (host) {
    const c = A.kart(host, 'Pappus: bölgeyi eksen etrafında döndür');
    let k = 'koni';
    let d = 1;
    let aci = 120;
    let anim = 0;
    secici(c, 'Bölge', Object.entries(DON).map(([a, q]) => [a, q.ad]), k, (a) => {
      cancelAnimationFrame(anim);
      k = a;
      d = DON[k].d;
      kd.set(d);
      ciz();
    });
    const [sol, sag] = sahne(c);
    const S = V.Uzay(sol, { kapsam: 5.4, merkez: [0, 0, 1], eksen: null, bakis: [20, 24], oran: 0.86, enCok: 420, aciklama: 'Dönel cisim' });
    const kay = satir(c, 'ak-kaylar');
    const ka = A.kaydir(kay, 'Dönüş açısı', { min: 0, max: 360, step: 10, val: aci, yaz: (v) => say(v) + '°' }, (v) => {
      cancelAnimationFrame(anim);
      aci = v;
      ciz();
    });
    const kd = A.kaydir(kay, 'G’nin eksene uzaklığı', { min: 0, max: 4, step: 0.5, val: d }, (v) => ((d = v), ciz()));
    const r = satir(c);
    const don = () => {
      cancelAnimationFrame(anim);
      if (A.azalt()) {
        aci = 360;
        ka.set(aci);
        return ciz();
      }
      const t0 = performance.now();
      const adim = (t) => {
        aci = Math.max(0, Math.min(360, ((t - t0) / 2600) * 360));
        ka.set(aci);
        ciz(aci < 360);
        if (aci < 360) anim = requestAnimationFrame(adim);
      };
      anim = requestAnimationFrame(adim);
    };
    A.dugme(r, 'Tam tur döndür', don, 'primary-soft');
    A.dugme(r, 'Eksenden 1 birim uzaklaştır', () => {
      d = Math.min(4, d + 1);
      kd.set(d);
      ciz();
    });
    function ciz(sessiz) {
      const q = DON[k];
      const N = (x, y, f) => [x * Math.sin(f), x * Math.cos(f), y];
      const f1 = aci * RAD;
      const cev = (f) => orn(q.kenar, 0, 1, k === 'torus' ? 32 : q.nq).map(([x, y]) => N(d + x, q.y + y, f));
      const h = K.pappus(k, d, aci);
      const renk = h.olur ? 'mavi' : 'kirmizi';
      S.kapsam = Math.max(3.9, d + 2.2);
      S.ciz([
        { t: 'vektor', a: [0, 0, -2], u: [0, 0, 5.6], renk: 'gri', ad: 'y' },
        { t: 'vektor', a: [0, 0, 0], u: [0, Math.max(3.6, d + 1.7), 0], renk: 'gri', ince: true, ad: 'x' },
        aci ? { t: 'yuzey', renk, donuk: 0.13, ns: Math.max(2, Math.round(aci / 12)), nq: q.nq, s: [0, f1], q: [0, 1], f: (s, u) => { const [x, y] = q.kenar(u); return N(d + x, q.y + y, s); } } : null,
        { t: 'cokgen', p: cev(0), renk, donuk: 0.4 },
        aci && aci < 360 ? { t: 'cokgen', p: cev(f1), renk: 'yesil', donuk: 0.5 } : null,
        d && aci ? { t: 'egri', f: (s) => N(d, q.y, s), s: [0, f1], n: 72, renk: 'turuncu' } : null,
        d ? { t: 'cizgi', p: [[0, 0, q.y], N(d, q.y, 0)], renk: 'kirmizi', kesik: true, ince: true } : null,
        { t: 'nokta', p: N(d, q.y, 0), renk: 'kirmizi', ad: 'G' },
      ]);
      if (sessiz) return;
      S.aciklama(`${q.ad}, ${say(aci)} derece dönmüş, merkezin eksene uzaklığı ${say(d)}`);
      if (!h.olur) {
        sag.innerHTML =
          `<p class="ak-hukum ko">Pappus uygulanamaz</p><p>Bölge x = ${say(d - q.L)} ile başlıyor. Yani bir kısmı y ekseninin <b>öbür yanında</b>. Dönerken iki yan aynı yeri iki kez süpürür.</p>` +
          (d === 0 ? '<p class="ak-not">Uzaklık 0 olunca formül 0 verirdi. Oysa ortada dolu bir cisim var. Formül şartı sağlanmadığı için yanlış sonuç veriyor.</p>' : `<p class="ak-not">Uzaklığı en az ${say(q.L)} yap: bölge eksene değer ama onu kesmez.</p>`);
        return;
      }
      const tam = aci === 360;
      const pi = k === 'torus' ? '2π·' + say(d) + '·π = ' + say(2 * d) + 'π²' : '2π·' + say(d) + '·6 = ' + say(12 * d) + 'π';
      sag.innerHTML =
        `<p class="ak-hukum ${tam ? 'iyi' : 'orta'}">${tam ? 'Tam tur: ' + q.cisim(d) : say(aci) + '° dönmüş'}</p>` +
        tablo([['bölgenin alanı A', q.Ay], [renkli('turuncu', 'G’nin yolu') + (tam ? ` = 2π·${say(d)}` : ' = açı · uzaklık'), say(h.yol)], ['süpürülen hacim = yol × alan', say(h.V), 1]]) +
        cubuk([['Kes, düzelt', [['turuncu', h.yol]], '']], 8 * PI) +
        `<p>Cismi kesip düzeltebilseydin, kesiti A ve boyu <b>${say(h.yol)}</b> olan bir çubuk elde ederdin.</p>` +
        `<p class="ak-not">${tam ? `V = 2πx̄A = <b>${pi}</b> ≈ ${say(h.V)}. ${d < 4 ? 'Uzaklığı artır: alan aynı kalır, yol uzadığı için hacim büyür.' : 'Alan hiç değişmedi, yalnız yol uzadı.'}` : 'Bölgenin içe yakın parçaları kısa, dışa yakın parçaları uzun yol alır. Ortalama yol tam olarak G’nin yoludur.'}</p>`;
    }
    ciz();
  };

  // ================================================================ 4) eylemsizlik: uzaklığın karesi
  const EY = {
    kare: { ad: 'Soru 15.3: kare, kenar 3', G: [1.5, 1.5], A: 9, my: '9k', ic: () => true, x: [0, 3], ID: 6.75, h: 0.5, p: [[0, 0], [3, 0], [3, 3], [0, 3]], b: [0, 0], k: { x: [-1.4, 4.4], y: [-1.4, 4.4], xt: [[3, '3']], yt: [[3, '3']] }, s: [-1, 4] },
    disk: { ad: 'İkiz 15.3: disk, yarıçap 2', G: [0, 0], A: 4 * PI, my: '4πk', ic: (x, y) => x * x + y * y < 4, x: [-2, 2], ID: 4 * PI, h: 0.2, p: orn((t) => [2 * Math.cos(t), 2 * Math.sin(t)], 0, 2 * PI, 60), b: [0, 0], k: { x: [-3.4, 3.4], y: [-3.4, 3.4], xt: [[-2, '−2'], [2, '2']], yt: [[-2, '−2'], [2, '2']] }, s: [-3, 3] },
  };
  // ID: merkezden geçen, levha içindeki eksene göre moment (k = 1). Dik doğruda 2·ID.
  K.eylem = (ad, tur, p) => {
    const q = EY[ad];
    const [dx, dy] = [p[0] - q.G[0], p[1] - q.G[1]];
    const h2 = tur === 'dik' ? dx * dx + dy * dy : tur === 'y' ? dx * dx : dy * dy;
    const IG = tur === 'dik' ? 2 * q.ID : q.ID;
    return { IG, h2, mh: q.A * h2, I: IG + q.A * h2, m: q.A };
  };
  V.reg.eylemsizlik = function (host) {
    const c = A.kart(host, 'Eylemsizlik momentinde uzaklığın karesi');
    let k = 'kare';
    let tur = 'dik';
    let p = [0, 0];
    secici(c, 'Levha', Object.entries(EY).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      p = EY[k].b.slice();
      S.kur(EY[k].k);
      kaylar();
      ciz();
    });
    secici(c, 'Doğru', [['dik', 'Levhaya dik doğru'], ['x', 'Yatay doğru (y = c)'], ['y', 'Dikey doğru (x = c)']], tur, (a) => {
      tur = a;
      kaylar();
      ciz();
    });
    const [sol, sag] = sahne(c);
    const S = V.Bolge(sol, Object.assign({ oran: 1, enCok: 380, tut: (q) => { p = q.map((v) => Math.max(EY[k].s[0], Math.min(EY[k].s[1], Math.round(v * 2) / 2))); kaylar(); ciz(); } }, EY[k].k));
    S.kutu.style.cursor = 'crosshair';
    const kay = satir(c, 'ak-kaylar');
    const kaylar = () => {
      const od = kay.contains(document.activeElement);
      if (od) return;
      kay.innerHTML = '';
      const [mn, mx] = EY[k].s;
      if (tur !== 'x') A.kaydir(kay, tur === 'dik' ? 'Doğrunun geçtiği nokta: x' : 'Doğru x = c', { min: mn, max: mx, step: 0.5, val: p[0] }, (v) => ((p = [v, p[1]]), ciz()));
      if (tur !== 'y') A.kaydir(kay, tur === 'dik' ? 'Doğrunun geçtiği nokta: y' : 'Doğru y = c', { min: mn, max: mx, step: 0.5, val: p[1] }, (v) => ((p = [p[0], v]), ciz()));
    };
    const r = satir(c);
    const git = (y) => {
      p = y.slice();
      kaylar();
      ciz();
    };
    A.dugme(r, 'Merkezden geçir', () => git(EY[k].G), 'primary-soft');
    A.dugme(r, 'Orijinden geçir', () => git([0, 0]));
    function ciz() {
      const q = EY[k];
      const h = K.eylem(k, tur, p);
      const u2 = (x, y) => (tur === 'dik' ? (x - p[0]) ** 2 + (y - p[1]) ** 2 : tur === 'x' ? (y - p[1]) ** 2 : (x - p[0]) ** 2);
      const [a, b] = q.x;
      const n = Math.round((b - a) / q.h);
      const huc = [];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x = a + (i + 0.5) * q.h;
          const y = a + (j + 0.5) * q.h;
          if (q.ic(x, y)) huc.push([x, y, u2(x, y)]);
        }
      const enb = Math.max(...huc.map((z) => z[2]));
      const uz = huc.reduce((t, z) => (z[2] > t[2] + 1e-9 ? z : t));
      const yk = huc.reduce((t, z) => (z[2] < t[2] - 1e-9 ? z : t));
      const e = q.h / 2;
      const l = huc.map(([x, y, w]) => ({ t: 'alan', renk: 'turuncu', donuk: 0.04 + (0.8 * w) / enb, p: [[x - e, y - e], [x + e, y - e], [x + e, y + e], [x - e, y + e]] }));
      l.push({ t: 'cizgi', p: [...q.p, q.p[0]], renk: 'mavi' });
      const ayak = tur === 'dik' ? p : tur === 'x' ? [uz[0], p[1]] : [p[0], uz[1]];
      l.push({ t: 'cizgi', p: [ayak, [uz[0], uz[1]]], renk: 'mor' });
      l.push({ t: 'etiket', p: [(ayak[0] + uz[0]) / 2, (ayak[1] + uz[1]) / 2], ad: 'u', renk: 'mor' });
      if (tur === 'dik') l.push({ t: 'nokta', p, renk: 'kirmizi', ad: 'd', r: 7 });
      else {
        const [m0, m1] = tur === 'x' ? q.k.x : q.k.y;
        l.push({ t: 'cizgi', p: tur === 'x' ? [[m0, p[1]], [m1, p[1]]] : [[p[0], m0], [p[0], m1]], renk: 'kirmizi' });
        l.push({ t: 'etiket', p: tur === 'x' ? [m1 - 0.3, p[1]] : [p[0], m1 - 0.3], ad: 'd', renk: 'kirmizi' });
      }
      l.push({ t: 'nokta', p: q.G, renk: 'yesil', ad: 'G', r: 4 });
      l.push({ t: 'nokta', p: [uz[0], uz[1]], renk: 'mor', r: 4 });
      S.ciz(l);
      const ad = tur === 'dik' ? `(${say(p[0])}; ${say(p[1])}) noktasından geçen dik doğru` : tur === 'x' ? `y = ${say(p[1])} doğrusu` : `x = ${say(p[0])} doğrusu`;
      S.aciklama(`${q.ad}, d: ${ad}`);
      const f = (v, t) => (v ? `(${t} ${v < 0 ? '+' : '−'} ${say(Math.abs(v))})²` : `${t}²`);
      const uy = tur === 'dik' ? `${f(p[0], 'x')} + ${f(p[1], 'y')}` : tur === 'x' ? f(p[1], 'y') : f(p[0], 'x');
      const isim = tur === 'dik' ? (!p[0] && !p[1] ? 'I₀' : 'I<sub>d</sub>') : tur === 'x' ? (p[1] ? 'I<sub>d</sub>' : 'I<sub>x</sub>') : p[0] ? 'I<sub>d</sub>' : 'I<sub>y</sub>';
      const yaz = (v) => (k === 'disk' ? say(v / PI) + 'πk' : say(v) + 'k');
      const [mn, mx] = q.s;
      const enI = Math.max(...[mn, mx].flatMap((x) => [mn, mx].map((y) => K.eylem(k, tur, [x, y]).I)));
      const mer = h.h2 < 1e-9;
      const s153 = k === 'kare' && tur === 'dik' && !p[0] && !p[1];
      sag.innerHTML =
        `<p class="ak-h">u² = ${uy}<br>${isim} = ∬ u² k dA = <b>${yaz(h.I)}</b> = ${say(h.I / h.m, 3)}·m</p>` +
        cubuk([['Moment', [['yesil', h.IG], ['kirmizi', h.mh]], yaz(h.I)]], enI) +
        `<p>${renkli('yesil', 'Yeşil')}: merkezden geçen paralel doğrudaki moment, ${yaz(h.IG)}.<br>${renkli('kirmizi', 'Kırmızı')}: merkezden uzaklaşmanın bedeli, m·h² = ${q.my}·${say(h.h2)} = ${yaz(h.mh)}.</p>` +
        `<p>Rengi belirgin parça çok pay verir. En yakın karede u² ≈ ${say(yk[2])}, en uzak karede u² ≈ ${say(uz[2])}. Kütleleri aynı, payları farklı.</p>` +
        `<p class="ak-not">${mer ? 'Doğru ağırlık merkezinden geçiyor. Bu doğrultudaki <b>en küçük</b> moment budur.' : s153 ? 'Bu, Soru 15.3: köşeden geçen dik doğru, <b>54k = 6m</b>.' : k === 'disk' && tur === 'dik' ? 'Merkezde 8πk = ½ma² idi. Uzaklaştıkça moment hızla büyüyor.' : 'Doğruyu G’ye yaklaştır: kırmızı pay uzaklığın karesiyle küçülür.'}</p>`;
    }
    kaylar();
    ciz();
  };

  // ================================================================ 5) hesap oynatıcısı
  const X_ = 'x̄';
  const Y_ = 'ȳ';
  const par2 = LEVHA.par2;
  const par1 = LEVHA.par1;
  const gK = { x: [-0.9, 3.9], y: [-0.9, 3.9], xt: [[3, '3']], yt: [[3, '3']], oran: 1 };
  // adım: [açıklama, satır, not, şekildeki ek ('s' şerit, 'g' merkez, 'h' halka/yarıçap, 'd' dönme)]
  const HES = {
    s1: {
      ad: 'Soru 15.1', soru: 'y² = 4x + 4 ile y² = −2x + 4 arasındaki homojen levhanın merkezi', k: par2.k, p: par2.p, G: [0.4, 0], Gy: 'G(2/5, 0)',
      serit: [[-0.75, 0.93], [1.5, 0.93], [1.5, 1.07], [-0.75, 1.07]],
      a: [
        ['Karesi alınan harf y. x’i çekmek kolay, o hâlde yatay şerit: içte x, dışta y.', `x = ${kes('y² − 4', '4')}, &nbsp; x = ${kes('4 − y²', '2')}`, 'x’leri çek', 's'],
        ['İki x eşit olunca eğriler kesişir. 4 ile çarp: y² − 4 = 8 − 2y².', '3y² = 12 ⇒ y = −2, y = 2', 'dış sınırlar', 's'],
        ['Şerit soldaki eğriden girer, sağdakinden çıkar. Uzunluğu sağ eksi sol.', `A = ${itg('−2', '2')}${kes('12 − 3y²', '4')} dy`, 'sağ eksi sol, payda 4', 's'],
        ['12’nin ilkeli 12y’dir. Defterde burada y unutulmuş.', `A = ${kes('1', '4')}[12y − y³] = ${kes('16 − (−16)', '4')} = 8`, 'üst eksi alt', 's'],
        ['Şimdi pay: içeriye x yaz. x’in ilkeli x²/2, sınırları koy.', `${itg('sol', 'sağ')}x dx = ${kes('1', '2')}[${kes('(4 − y²)²', '4')} − ${kes('(y² − 4)²', '16')}] = ${kes('3', '32')}(y² − 4)²`, 'iç integral', 's'],
        ['Kare açılınca yalnız çift kuvvetler kalır: 0’dan 2’ye alıp 2 ile çarp.', `∬ x dA = ${kes('3', '16')}[${kes('y⁵', '5')} − ${kes('8y³', '3')} + 16y] = ${kes('3', '16')}·${kes('256', '15')} = ${kes('16', '5')}`, 'dış integral, 0’dan 2’ye', 's'],
        ['Alana böl. Bölge x eksenine göre simetrik ve homojen: ȳ = 0.', `${X_} = ${kes('1', '8')}·${kes('16', '5')} = ${kes('2', '5')}, &nbsp; ${Y_} = 0`, 'sonuç G(2/5, 0)', 'g'],
      ],
    },
    i1: {
      ad: 'İkiz 15.1', soru: 'y = 4 − x² ile x ekseni arasındaki homojen levhanın merkezi', k: par1.k, p: par1.p, G: [0, 1.6], Gy: 'G(0, 8/5)',
      serit: [[0.93, 0], [1.07, 0], [1.07, 2.95], [0.93, 2.95]],
      a: [
        ['y hazır verilmiş: düşey şerit. 4 − x² = 0 uçları verir.', '−2 ≤ x ≤ 2, &nbsp; 0 ≤ y ≤ 4 − x²', 'sınırlar', 's'],
        ['x yerine −x yazınca eğri değişmez. Levha y eksenine göre simetrik ve homojen.', `${X_} = 0`, 'simetri, integral yok', 's'],
        ['Şeridin boyu 4 − x². Çift fonksiyon: iki katı alınır.', `A = 2[4x − ${kes('x³', '3')}] = 2(8 − ${kes('8', '3')}) = ${kes('32', '3')}`, '0’dan 2’ye', 's'],
        ['Pay için içeriye y yaz. y’nin ilkeli y²/2.', `${itg('0', '4 − x²')}y dy = ${kes('(4 − x²)²', '2')}`, 'iç integral', 's'],
        ['½ ile çift fonksiyonun 2’si birbirini götürür.', `∬ y dA = [16x − ${kes('8x³', '3')} + ${kes('x⁵', '5')}] = 32 − ${kes('64', '3')} + ${kes('32', '5')} = ${kes('256', '15')}`, '0’dan 2’ye', 's'],
        ['Kesri kesre bölerken ters çevirip çarp.', `${Y_} = ${kes('256', '15')}·${kes('3', '32')} = ${kes('8', '5')}`, 'sonuç G(0, 8/5)', 'g'],
      ],
    },
    s2: {
      ad: 'Soru 15.2', soru: 'Dik üçgen y ekseni etrafında dönüyor: koninin hacmi', k: { x: [-3.6, 3.8], y: [-0.9, 4.8], xt: [[3, 'R']], yt: [[4, 'H']], oran: 0.85 }, p: [[0, 0], [3, 0], [0, 4]], G: [1, 4 / 3], Gy: 'G',
      serit: [[1.4, 0], [1.6, 0], [1.6, 1.95], [1.4, 1.95]], ayna: [[0, 0], [-3, 0], [0, 4]],
      a: [
        ['Eksen y ekseni. Üçgen eksenin sağında, bir kenarı eksene değiyor: Pappus olur.', `V = 2π${X_}A`, 'y ekseni ⇒ x̄', 'd'],
        ['Eğik kenar (R, 0) ve (0, H)’den geçer.', `${kes('x', 'R')} + ${kes('y', 'H')} = 1 ⇒ y = H(1 − ${kes('x', 'R')})`, 'üst sınır', 's'],
        ['Dik üçgenin alanı.', `A = ${kes('RH', '2')}`, 'geometri', 's'],
        ['İçte y var, x sabittir. Şerit boyu ile çarpılır.', `∬ x dA = H${itg('0', 'R')}(x − ${kes('x²', 'R')}) dx`, 'iç integral bitti', 's'],
        ['x = R koy: R³/(3R) = R²/3. Defterde bu pay bir sonraki satırda H²/6 diye yazılmış, doğrusu budur.', `= H(${kes('R²', '2')} − ${kes('R²', '3')}) = ${kes('HR²', '6')}`, 'dış integral', 's'],
        ['Alana böl.', `${X_} = ${kes('HR²', '6')}·${kes('2', 'RH')} = ${kes('R', '3')}`, 'merkezin eksene uzaklığı', 'g'],
        ['Yol çarpı alan.', `V = 2π·${kes('R', '3')}·${kes('RH', '2')} = ${kes('1', '3')}πR²H`, 'bilinen koni formülü', 'gd'],
      ],
    },
    i2: {
      ad: 'İkiz 15.2', soru: '(x − R)² + y² ≤ r² dairesi y ekseni etrafında dönüyor: simidin hacmi', k: { x: [-4.4, 4.6], y: [-2.2, 2.4], xt: [[3, 'R']], yt: [], oran: 0.6 }, p: orn((t) => [3 + Math.cos(t), Math.sin(t)], 0, 2 * PI, 48), G: [3, 0], Gy: 'G',
      ayna: orn((t) => [-3 + Math.cos(t), Math.sin(t)], 0, 2 * PI, 48), yaricap: [[3, 0], [3.707, 0.707]], ry: 'r',
      a: [
        ['En küçük x, R − r’dir. r < R olduğu için artı: daire tek tarafta.', 'R − r > 0', 'Pappus şartı', 'h'],
        ['Dairenin alanı.', 'A = πr²', 'geometri', 'h'],
        ['Daire kendi merkezine göre simetrik ve homojen.', `${X_} = R`, 'integral gerekmez', 'hg'],
        ['Yol çarpı alan. π iki kez geldi: biri yoldan, biri alandan.', 'V = 2π·R·πr² = 2π²Rr²', 'sonuç', 'gd'],
      ],
    },
    s3: {
      ad: 'Soru 15.3', soru: 'Kenarı 3 olan karenin köşesinden geçen dik doğruya göre moment', k: gK, p: [[0, 0], [3, 0], [3, 3], [0, 3]], G: null, d: [0, 0],
      serit: [[0, 1.42], [3, 1.42], [3, 1.58], [0, 1.58]], yaricap: [[0, 0], [2.2, 1.5]], ry: 'u',
      a: [
        ['Doğrunun geçtiği köşeyi orijine koy. O zaman I<sub>d</sub> = I₀ olur.', 'u² = x² + y²', 'Pisagor', 'h'],
        ['Kare: iki sınır da 0 ile 3.', `I₀ = k${itg('0', '3')}${itg('0', '3')}(x² + y²) dx dy`, 'kur', 'h'],
        ['y sabit. y²’nin x’e göre ilkeli xy². Sınır 3’tür, defterde yanlışlıkla 2 yazılmış.', `[${kes('x³', '3')} + xy²] = 9 + 3y²`, 'iç integral, 0’dan 3’e', 's'],
        ['3y²’nin ilkeli y³.', 'I₀ = k[9y + y³] = k(27 + 27) = 54k', 'dış integral', 's'],
        ['Kütle 9k. 54k’yı kütleyle yaz.', 'I₀ = 6·9k = 6m', 'kütle cinsinden', 'h'],
      ],
    },
    i3: {
      ad: 'İkiz 15.3', soru: 'Yarıçapı a olan diskin merkezinden geçen dik doğruya göre moment', k: { x: [-2.8, 2.8], y: [-2.8, 2.8], xt: [[2, 'a']], yt: [], oran: 1 }, p: orn((t) => [2 * Math.cos(t), 2 * Math.sin(t)], 0, 2 * PI, 60), G: null, d: [0, 0],
      serit: [...orn((t) => [1.42 * Math.cos(t), 1.42 * Math.sin(t)], 0, 2 * PI, 60), ...orn((t) => [1.2 * Math.cos(t), 1.2 * Math.sin(t)], 2 * PI, 0, 60)], yaricap: [[0, 0], [0.93, 0.93]], ry: 'r',
      a: [
        ['Bölge daire: kutupsal koordinat. Uzaklığın karesi r².', 'u² = x² + y² = r²', 'kutupsal', 'h'],
        ['dA = r dr dθ. Kendi r’sini getirir.', `I₀ = k${itg('0', '2π')}${itg('0', 'a')}r²·r dr dθ`, 'r² · r = r³', 'sh'],
        ['r³’ün ilkeli r⁴/4.', `${itg('0', 'a')}r³ dr = ${kes('a⁴', '4')}`, 'iç integral', 's'],
        ['θ’ya bağlı bir şey kalmadı, 2π ile çarp.', `I₀ = k·${kes('a⁴', '4')}·2π = ${kes('kπa⁴', '2')}`, 'dış integral', 's'],
        ['m = kπa². a⁴ = a²·a² diye ayır.', `I₀ = ${kes('1', '2')}(kπa²)a² = ${kes('1', '2')}ma²`, 'kütle cinsinden', 'h'],
      ],
    },
  };
  K.hesap = HES;
  function kareler(q) {
    const f = [{ msg: `<b>${q.ad}.</b> ${q.soru}. › düğmesiyle ilerle, sonraki satırı önce kendin söyle.`, sat: [], ne: '' }];
    q.a.forEach(([msg, s, n, ne], i) => f.push({ msg, ne, sat: q.a.slice(0, i + 1).map((z) => [z[1], z[2]]) }));
    return f;
  }
  V.reg.hesap15 = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(HES).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = HES[P.view];
        P.stage.innerHTML = `<div class="k1-kg k15-g"><ol class="k1-sat">${f.sat.map(([a, b], i) => `<li class="${i === f.sat.length - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('') || `<li class="son"><span class="ak-h">${q.soru}</span><small>istenen</small></li>`}</ol><div class="k15-yan"></div></div>`;
        const S = V.Bolge(P.stage.querySelector('.k15-yan'), Object.assign({ enCok: 300, oran: 1 }, q.k));
        const v = (h) => f.ne.includes(h);
        const l = [{ t: 'alan', p: q.p, renk: 'mavi', donuk: 0.16 }];
        if (v('s') && q.serit) l.push({ t: 'alan', p: q.serit, renk: 'turuncu', donuk: 0.65 });
        if (v('d') && q.ayna) l.push({ t: 'alan', p: q.ayna, renk: 'yesil', donuk: 0.12 }, { t: 'cizgi', p: [...q.ayna, q.ayna[0]], renk: 'yesil', kesik: true, ince: true });
        l.push({ t: 'cizgi', p: [...q.p, q.p[0]], renk: 'mavi' });
        if (v('h') && q.yaricap) l.push({ t: 'cizgi', p: q.yaricap, renk: 'turuncu' }, { t: 'etiket', p: q.yaricap[0].map((x, i) => (x + q.yaricap[1][i]) / 2), ad: q.ry, renk: 'turuncu' });
        if (v('g') && v('d') && q.G) l.push({ t: 'ok', a: [0, q.G[1]], b: q.G, renk: 'turuncu' });
        if (q.d) l.push({ t: 'nokta', p: q.d, renk: 'kirmizi', ad: 'd', yon: [-1, -1], r: 6 });
        if (v('g') && q.G) l.push({ t: 'nokta', p: q.G, renk: 'kirmizi', ad: q.Gy, yon: [1, 1], r: 6 });
        S.ciz(l);
        S.aciklama(`${q.ad} şekli`);
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(kareler(HES[k]));
    };
    P.load(kareler(HES.s1));
  };
})();

/* Konu 16 arayüzleri: icDisa, delenOk, kuresel, kureJak, kureBolge, silindirik, koorSec */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say } = A;
  const PI = Math.PI;
  const RAD = PI / 180;
  const { sin, cos, sqrt, hypot } = Math;
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'viz-row ak-sat k16-seg'), ad, l, ilk, fn);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const renkli = (r, t) => `<span class="k16-nk r-${r}">${t}</span>`;
  const tablo = (s) => `<table class="k16-tab"><tbody>${s.map(([a, b, v]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const obeb = (a, b) => (b ? obeb(b, a % b) : a);
  // derece -> "2π/3"
  const pi = (d) => {
    if (!d) return '0';
    const g = obeb(d, 180);
    const [a, b] = [d / g, 180 / g];
    return (a === 1 ? '' : a) + 'π' + (b === 1 ? '' : '/' + b);
  };
  const aci = (d) => `${d}° = ${pi(d)}`;
  const kur = (r, p, t) => [r * sin(p) * cos(t), r * sin(p) * sin(t), r * cos(p)];
  const sil = (r, t, z) => [r * cos(t), r * sin(t), z];
  const egri = (f, a, b, renk, o) => Object.assign({ t: 'egri', f, s: [a, b], n: 40, renk }, o);
  const yuzey = (f, renk, donuk, ns, nq) => ({ t: 'yuzey', f, s: [0, 1], q: [0, 1], ns: ns || 10, nq: nq || 10, renk, donuk });

  // ================================================================ parametreli cisim: içteki a, ortadaki b, dıştaki c
  // T(a,b,c) -> [x,y,z];  a: [(b,c)=>alt, (b,c)=>üst];  b: [c=>alt, c=>üst];  c: [alt, üst]
  const ara = (u, v, s) => u + (v - u) * s;
  const nokta = (q, i, j, k) => {
    const c = ara(q.c[0], q.c[1], k);
    const b = ara(q.b[0](c), q.b[1](c), j);
    return q.T(ara(q.a[0](b, c), q.a[1](b, c), i), b, c);
  };
  // yuzler: çizilecek yüzler, 'a0' = içteki değişkenin alt sınırı ...
  function cisim(q, donuk, tek) {
    const f = {
      a0: (s, t) => nokta(q, 0, s, t), a1: (s, t) => nokta(q, 1, s, t),
      b0: (s, t) => nokta(q, s, 0, t), b1: (s, t) => nokta(q, s, 1, t),
      c0: (s, t) => nokta(q, s, t, 0), c1: (s, t) => nokta(q, s, t, 1),
    };
    return q.yuz.map(([k, renk]) => yuzey(f[k], tek || renk, donuk, q.ns || 5, k[0] === 'c' ? q.ns || 5 : q.nt || 8));
  }
  const cubuk = (q, j, k, renk, o) => egri((s) => nokta(q, s, j, k), 0, 1, renk, o);
  const dilim = (q, k, renk, donuk) => yuzey((s, t) => nokta(q, s, t, k), renk, donuk, 6, 10);

  const S0 = () => 0;
  const BOL = {
    kutu: {
      ad: 'Soru 16.1', T: (x, y, z) => [x, y, z], a: [S0, () => 4], b: [() => 1, () => 2], c: [1, 3], yon: [0.5, 0.5], ns: 3, nt: 3,
      yuz: [['a0', 'gri'], ['a1', 'gri'], ['b0', 'gri'], ['b1', 'gri'], ['c0', 'gri'], ['c1', 'gri']],
      sahne: { kapsam: 3.6, merkez: [1.8, 1, 1.4], eksen: [4.3, 2.6, 3.4], oran: 0.85 },
      har: ['x', 'y', 'z'], f: (x, y, z) => x + y * z, J: () => 1,
      adim: [
        ['∫₁³ ∫₁² ∫₀⁴ (x + yz) dx dy dz', 'altı sınır da sayı: kutu', 0, '<b>Kur.</b> En içteki işaret dx’e ait: x, 0’dan 4’e. Sonra y, sonra z.'],
        ['[x²/2 + xyz]₀⁴ = 8 + 4yz', 'x’e göre, y ve z sabit', 1, '<b>İçteki integral bir çubuğu toplar.</b> y ve z sabit durur, yalnız x değişir. Sonuçta x kalmadı.'],
        ['[8y + 2y²z]₁² = (16 + 8z) − (8 + 2z) = 8 + 6z', 'y’ye göre, z sabit', 2, '<b>Ortadaki integral çubukları yan yana dizer.</b> z yüksekliğindeki dilim bitti. Sonuçta yalnız z kaldı.'],
        ['[8z + 3z²]₁³ = 51 − 11 = 40', 'z’ye göre', 3, '<b>Dıştaki integral dilimleri üst üste koyar.</b> Kutu doldu, sonuç bir sayı: 40.'],
      ],
    },
    dort: {
      ad: 'Ek 1', T: (z, y, x) => [x, y, z], a: [S0, (y, x) => 1 - x - y], b: [S0, (x) => 1 - x], c: [0, 1], yon: [0.35, 0.3],
      yuz: [['a0', 'gri'], ['a1', 'gri'], ['b0', 'gri'], ['c0', 'gri']],
      sahne: { kapsam: 1.08, merkez: [0.35, 0.35, 0.42], eksen: [0.7, 0.7, 0.65], oran: 0.85, cetvel: false, izgara: false },
      har: ['z', 'y', 'x'], f: (z) => z, J: () => 1,
      adim: [
        ['∫₀¹ ∫₀¹⁻ˣ ∫₀¹⁻ˣ⁻ʸ z dz dy dx', 'z’nin sınırı x ve y içerir, y’nin sınırı yalnız x', 0, '<b>Kur.</b> Ok zeminden girer, eğik düzlem z = 1 − x − y’den çıkar.'],
        ['[z²/2] = (1 − x − y)²/2', 'z’ye göre, x ve y sabit', 1, '<b>Çubuk bu kez dik.</b> Boyu bulunduğu yere bağlı: 1 − x − y. Kenara gidince kısalır.'],
        ['∫ u²/2 du = (1 − x)³/6', 'u = 1 − x − y ile y’ye göre', 2, '<b>Çubuklar y boyunca dizildi</b>, x sabit bir üçgen dilim oldu. Dilimin büyüklüğü x’e bağlı.'],
        ['∫₀¹ (1 − x)³/6 dx = 1/24', 'x’e göre', 3, '<b>Dilimler x boyunca toplandı.</b> x = 1’e doğru küçülüp noktaya iner. Sonuç 1/24.'],
      ],
    },
    kure: {
      ad: 'Soru 16.5', T: (r, p, t) => kur(r, p, t), a: [S0, () => 1], b: [S0, () => PI / 3], c: [0, 2 * PI], yon: [0.7, 0.2], ns: 5, nt: 20,
      yuz: [['a1', 'gri'], ['b1', 'gri']],
      sahne: { kapsam: 1.08, merkez: [0, 0, 0.42], eksen: [0.7, 0.6, 0.65], oran: 0.85, cetvel: false, izgara: false },
      har: ['ρ', 'φ', 'θ'], f: () => 1, J: (r, p) => r * r * sin(p),
      adim: [
        ['∫₀²ᵖⁱ ∫₀ᵖⁱᐟ³ ∫₀¹ ρ² sin φ dρ dφ dθ', 'küre: ρ = 1, koni: φ = π/3', 0, '<b>Kur.</b> Üst sınırlar sayı: ρ 1’e, φ π/3’e, θ 2π’ye kadar. Hacim elemanı ρ² sin φ.'],
        ['[ρ³/3]₀¹ = 1/3', 'ρ’ya göre, açılar sabit', 1, '<b>Çubuk orijinden dışarı uzanan bir ışındır.</b> Hangi yöne bakarsa baksın küreye kadar 1 birim gider.'],
        ['[−cos φ] = −1/2 + 1 = 1/2', 'φ’ye göre, θ sabit', 2, '<b>Işın z ekseninden koniye kadar yatar</b> ve yelpaze biçiminde bir dilim tarar.'],
        ['1/3 · 1/2 · 2π = π/3', 'θ’ya göre: tam tur', 3, '<b>Yelpaze z ekseni etrafında döner</b>, cisim dolar. Sınırlar sayı olduğu için üç sonuç doğrudan çarpıldı.'],
      ],
    },
    kaymis: {
      ad: 'Soru 16.6', T: (z, r, t) => sil(r, t, z), a: [S0, (r) => r], b: [S0, (t) => 2 * sin(t)], c: [0, PI], yon: [0.75, 0.33], ns: 5, nt: 22,
      yuz: [['a0', 'gri'], ['a1', 'gri'], ['b1', 'gri']],
      sahne: { kapsam: 1.75, merkez: [0, 0.9, 0.8], eksen: [1.1, 1.9, 1.6], oran: 0.85, bakis: [28, 24] },
      har: ['z', 'r', 'θ'], f: (z) => z, J: (z, r) => r,
      adim: [
        ['∫₀ᵖⁱ ∫₀²ˢⁱⁿᶿ ∫₀ʳ z·r dz dr dθ', 'taban r = 2 sin θ, çatı z = r', 0, '<b>Kur.</b> z’nin sınırında r, r’nin sınırında θ var. Çarpıma ayrılmaz, içten dışa gidilir.'],
        ['r·[z²/2]₀ʳ = r³/2', 'z’ye göre, r ve θ sabit', 1, '<b>Çubuk zeminden koniye çıkar.</b> Boyu r’dir: eksenden uzaklaştıkça uzar.'],
        ['[r⁴/8] = (2 sin θ)⁴/8 = 2 sin⁴θ', 'r’ye göre, θ sabit', 2, '<b>Çubuklar ışın boyunca dizildi.</b> Işın daireden r = 2 sin θ’da çıkar, dilimin boyu θ’ya bağlı.'],
        ['¼ [3θ − 2 sin 2θ + sin 4θ/4]₀ᵖⁱ = 3π/4', 'sin⁴θ = (3 − 4cos 2θ + cos 4θ)/8', 3, '<b>Dilim 0’dan π’ye döner.</b> Daire x ekseninin üstünde olduğu için yarım tur yetti.'],
      ],
    },
  };
  // üst simge harfleri her yazı tipinde yok: sınırları HTML ile kur
  const SIN = {
    kutu: [['1', '3'], ['1', '2'], ['0', '4'], '(x + yz) dx dy dz'],
    dort: [['0', '1'], ['0', '1 − x'], ['0', '1 − x − y'], 'z dz dy dx'],
    kure: [['0', '2π'], ['0', 'π/3'], ['0', '1'], 'ρ² sin φ dρ dφ dθ'],
    kaymis: [['0', 'π'], ['0', '2 sin θ'], ['0', 'r'], 'z·r dz dr dθ'],
  };
  const intg = (l, f) => l.map(([a, b]) => A.itg(a, b)).join('') + ' ' + f;
  const duzelt = (t) => t.replace(/⁴/g, '<sup>4</sup>').replace(/₀<sup>4<\/sup>/g, '₀⁴').replace(/₀⁴/g, '<sub>0</sub><sup>4</sup>').replace(/₁²/g, '<sub>1</sub><sup>2</sup>').replace(/₁³/g, '<sub>1</sub><sup>3</sup>').replace(/₀¹/g, '<sub>0</sub><sup>1</sup>').replace(/₀ʳ/g, '<sub>0</sub><sup>r</sup>').replace(/₀ᵖⁱ/g, '<sub>0</sub><sup>π</sup>');

  // ================================================================ 1) içten dışa oynatıcı
  V.reg.icDisa = function (host) {
    let S;
    let liste;
    let kn;
    const P = new V.Player(host, {
      views: Object.entries(BOL).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f) {
        const q = BOL[P.view];
        if (kn !== P.view) return; // görünüm değişirken eski kare çizilmesin
        liste.forEach((li, i) => {
          li.classList.toggle('son', i === f.i);
          li.classList.toggle('bekle', i > f.i);
          li.setAttribute('aria-hidden', i > f.i);
        });
        const [j, k] = q.yon;
        const L = cisim(q, f.asama === 3 ? 0.13 : 0.07, f.asama === 3 ? 'turuncu' : null);
        if (f.asama >= 2) {
          L.push(dilim(q, k, 'yesil', 0.4));
          [0.12, 0.31, 0.5, 0.69, 0.88].forEach((s) => L.push(cubuk(q, s, k, 'mavi', { ince: true })));
        }
        if (f.asama === 3) [0, 1, 2, 3, 4, 5].forEach((s) => L.push(dilim(q, (k + s / 6) % 1, 'yesil', 0.14)));
        if (f.asama === 1) L.push(cubuk(q, j, k, 'mavi'), { t: 'nokta', p: nokta(q, 0, j, k), r: 4, renk: 'mavi' }, { t: 'nokta', p: nokta(q, 1, j, k), r: 4, renk: 'mavi' }, { t: 'etiket', p: nokta(q, 0.55, j, k), ad: `yalnız ${q.har[0]} değişir`, renk: 'mavi' });
        S.ciz(L);
        S.aciklama(`${q.ad}: ${['bölge', 'içteki integralin çubuğu', 'ortadaki integralin dilimi', 'bütün cisim'][f.asama]}`);
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = () => 6000 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][P.speed];
    const eski = P.setView;
    const ac = (k) => {
      const q = BOL[k];
      P.stage.innerHTML = '';
      const g = el('div', 'k16-oyn');
      const sol = el('div');
      const ol = el('ol', 'k16-adim');
      liste = q.adim.map(([a, b], i) => {
        const li = el('li', '', (i ? duzelt(a) : `<span class="k16-int" style="margin:0">${intg(SIN[k].slice(0, 3), SIN[k][3])}</span>`) + `<small>${duzelt(b)}</small>`);
        ol.append(li);
        return li;
      });
      g.append(sol, ol);
      P.stage.append(g);
      S = V.Uzay(sol, Object.assign({ enCok: 380 }, q.sahne));
      kn = k;
      P.load(q.adim.map((a, i) => ({ i, asama: a[2], msg: a[3] })));
    };
    P.setView = (k) => {
      eski(k);
      ac(k);
    };
    ac('kutu');
  };

  // ================================================================ 2) cismi delen ok ve izdüşüm
  const daire = (R, y0) => (s, t) => [R * s * cos(2 * PI * t), (y0 || 0) + R * s * sin(2 * PI * t)];
  const OK = {
    dort: {
      ad: 'Ek 1: dörtyüzlü', zo: 1, D: (s, t) => [s * (1 - t), s * t], cev: [[0, 0], [1, 0], [0, 1]], ic: (x, y) => x >= -1e-9 && y >= -1e-9 && x + y <= 1 + 1e-9,
      z1: () => 0, z2: (x, y) => 1 - x - y, f1: '0', f2: '1 − x − y', ad1: 'zemin z = 0', ad2: 'düzlem z = 1 − x − y',
      Dyaz: 'x ≥ 0, y ≥ 0, x + y ≤ 1 üçgeni', x: [-0.2, 1.2], y: [-0.2, 1.2], ilk: [0.3, 0.3], ust: 1.25, adim: 0.05,
      s3: { kapsam: 1.12, merkez: [0.35, 0.35, 0.45], eksen: [0.7, 0.7, 0.7], oran: 0.95 }, s2: { x: [-0.35, 1.5], y: [-0.35, 1.5] },
      dis: (x, y) => (x < 0 || y < 0 ? 'Eksi tarafta cisim yok: x = 0 ve y = 0 düzlemleri duvar gibi duruyor.' : `Burada düzlemin yüksekliği 1 − x − y = <b>${say(1 - x - y)}</b>, zeminin altında. Ok cisme rastlamaz.`),
    },
    par: {
      ad: 'Soru 16.2: paraboloidler', zo: 0.4, D: daire(2), R: 2, ic: (x, y) => x * x + y * y <= 4 + 1e-9,
      z1: (x, y) => x * x + y * y, z2: (x, y) => 8 - x * x - y * y, f1: 'x² + y²', f2: '8 − x² − y²', ad1: 'kâse z = x² + y²', ad2: 'kubbe z = 8 − x² − y²',
      Dyaz: 'x² + y² ≤ 4 dairesi', x: [-2.4, 2.4], y: [-2.4, 2.4], ilk: [0.8, 0.8], ust: 9.6, adim: 0.1,
      s3: { kapsam: 2.75, merkez: [0, 0, 1.6], eksen: [2.6, 2.6, 3.6], oran: 0.95 }, s2: { x: [-2.8, 2.8], y: [-2.8, 2.8] },
      dis: (x, y) => `Burada x² + y² = ${say(x * x + y * y)} &gt; 4. Kâse (${say(x * x + y * y)}) kubbeden (${say(8 - x * x - y * y)}) <b>yüksekte</b>: arada cisim yok.`,
    },
    kure: {
      ad: 'Soru 16.5: koni ve küre', zo: 1, D: daire(sqrt(3) / 2), R: sqrt(3) / 2, ic: (x, y) => x * x + y * y <= 0.75 + 1e-9,
      z1: (x, y) => hypot(x, y) / sqrt(3), z2: (x, y) => sqrt(Math.max(0, 1 - x * x - y * y)), f1: '√((x² + y²)/3)', f2: '√(1 − x² − y²)', ad1: 'koni', ad2: 'küre',
      Dyaz: 'x² + y² ≤ 3/4 dairesi (yarıçap √3/2)', x: [-1.1, 1.1], y: [-1.1, 1.1], ilk: [0.3, 0.4], ust: 1.35, adim: 0.05,
      s3: { kapsam: 1.2, merkez: [0, 0, 0.45], eksen: [0.8, 0.7, 0.75], oran: 0.95 }, s2: { x: [-1.4, 1.4], y: [-1.4, 1.4] },
      dis: (x, y) => (x * x + y * y > 1 ? 'Burada x² + y² &gt; 1. Kök içi eksi olur, küre bu noktanın üstünde hiç yok.' : `Koninin yüksekliği ${say(hypot(x, y) / sqrt(3))}, kürenin yüksekliği ${say(sqrt(1 - x * x - y * y))}. Koni kürenin <b>dışına</b> çıkmış, arada cisim yok.`),
    },
    kaymis: {
      ad: 'Soru 16.6: kaymış daire', zo: 1, D: daire(1, 1), R: 1, y0: 1, ic: (x, y) => x * x + (y - 1) * (y - 1) <= 1 + 1e-9,
      z1: () => 0, z2: (x, y) => hypot(x, y), f1: '0', f2: '√(x² + y²)', ad1: 'zemin z = 0', ad2: 'koni z = √(x² + y²)', duvar: 1,
      Dyaz: 'x² + (y − 1)² ≤ 1 dairesi', x: [-1.2, 1.2], y: [-0.2, 2.2], ilk: [0.3, 1.2], ust: 2.6, adim: 0.05,
      s3: { kapsam: 1.9, merkez: [0, 0.9, 0.9], eksen: [1.2, 2, 1.9], oran: 0.95 }, s2: { x: [-1.7, 1.7], y: [-0.7, 2.7] },
      dis: () => 'Koni burada da var, ama cismin <b>yan duvarı</b> (dik silindir) içeride kaldı. Tabanın dışındaki ok cismi delmez.',
    },
  };
  V.reg.delenOk = function (host) {
    const c = A.kart(host, 'Cismi aşağıdan yukarı delen ok ve izdüşüm');
    let k = 'dort';
    let [x, y] = OK.dort.ilk;
    secici(c, 'Cisim', Object.entries(OK).map(([a, q]) => [a, q.ad]), k, (n) => {
      k = n;
      [x, y] = OK[k].ilk;
      yap();
    });
    const g = el('div', 'k13-iki');
    c.append(g);
    const kutu = ['Cisim ve ok', 'Zemindeki izdüşüm D (noktayı sürükle)'].map((t) => {
      const d = el('div', '', `<p class="k13-b">${t}</p>`);
      const s = el('div', 'viz-stage ak-sahne');
      d.append(s);
      g.append(d);
      return s;
    });
    const kay = satir(c, 'ak-kaylar');
    const ac = A.canli();
    ac.style.marginTop = '14px';
    c.append(ac);
    let S;
    let D;
    let Kx;
    let Ky;
    function yap() {
      const q = OK[k];
      kutu.forEach((e) => (e.innerHTML = ''));
      kay.innerHTML = '';
      S = V.Uzay(kutu[0], Object.assign({ izgara: false, cetvel: false, enCok: 380 }, q.s3));
      D = V.Duzlem(kutu[1], Object.assign({ enCok: 380 }, q.s2));
      Kx = A.kaydir(kay, 'Okun yeri x', { min: q.x[0], max: q.x[1], step: q.adim, val: x }, (v) => { x = v; ciz(); });
      Ky = A.kaydir(kay, 'Okun yeri y', { min: q.y[0], max: q.y[1], step: q.adim, val: y }, (v) => { y = v; ciz(); });
      ciz();
    }
    function ciz() {
      const q = OK[k];
      const ic = q.ic(x, y);
      const [a, b] = [q.z1(x, y), q.z2(x, y)];
      const zo = q.zo;
      const yz = (z, renk, d) => yuzey((s, t) => { const p = q.D(s, t); return [p[0], p[1], zo * z(...p)]; }, renk, d, 5, q.R ? 24 : 6);
      const cev = q.R ? null : q.cev.map((p) => [...p, 0]);
      const L = [
        yz(S0, 'yesil', 0.16),
        q.f1 === '0' ? null : yz(q.z1, 'mavi', 0.16),
        yz(q.z2, 'kirmizi', 0.13),
        q.duvar ? yuzey((s, t) => { const p = q.D(1, t); return [p[0], p[1], s * q.z2(...p)]; }, 'gri', 0.07, 2, 24) : null,
        cev ? { t: 'cizgi', p: cev, kapali: true, renk: 'yesil' } : egri((t) => [...q.D(1, t), 0], 0, 1, 'yesil', { n: 60 }),
        { t: 'nokta', p: [x, y, 0], r: 4, renk: ic ? 'turuncu' : 'gri' },
      ];
      if (ic) {
        L.push({ t: 'cizgi', p: [[x, y, 0], [x, y, zo * a]], renk: 'turuncu', kesik: true, ince: true });
        L.push({ t: 'cizgi', p: [[x, y, zo * a], [x, y, zo * b]], renk: 'turuncu' });
        L.push({ t: 'vektor', a: [x, y, zo * b], u: [0, 0, zo * (q.ust - b)], renk: 'turuncu', ince: true });
        L.push({ t: 'nokta', p: [x, y, zo * a], renk: 'mavi', ad: 'giriş', yon: [1, 0.3] }, { t: 'nokta', p: [x, y, zo * b], renk: 'kirmizi', ad: 'çıkış', yon: [1, -0.3] });
      } else L.push({ t: 'vektor', a: [x, y, 0], u: [0, 0, zo * q.ust], renk: 'gri', ince: true, kesik: true });
      S.ciz(L);
      S.aciklama(`${q.ad}. Ok (${say(x)}; ${say(y)}) noktasından yukarı ${ic ? 'cismi deliyor' : 'cisme değmeden geçiyor'}`);
      const cv = q.R ? Array.from({ length: 73 }, (_, i) => q.D(1, i / 72)) : q.cev;
      D.ciz([
        { t: 'cokgen', p: cv, renk: 'yesil', donuk: 0.2 },
        { t: 'cizgi', p: cv, kapali: true, renk: 'yesil' },
        { t: 'vektor', u: [x, y], renk: ic ? 'turuncu' : 'gri', ince: true, ad: '(x, y)', tut: (p) => {
          const yu = (v, [m, n]) => Math.round(Math.max(m, Math.min(n, v)) / q.adim) * q.adim;
          x = yu(p[0], q.x);
          y = yu(p[1], q.y);
          Kx.set(x);
          Ky.set(y);
          ciz();
        } },
      ]);
      D.aciklama(`İzdüşüm: ${q.Dyaz}. Seçilen nokta ${ic ? 'içeride' : 'dışarıda'}`);
      ac.innerHTML =
        `<p class="k16-int">${A.itg('', 'D').replace('<i>∫</i>', '<i>∬</i>').replace(/<b>D<\/b><b><\/b>/, '<b></b><b>D</b>')}[ ${A.itg(q.f1, q.f2)} f dz ] dA</p>` +
        (ic
          ? `<p>${renkli('mavi', 'Giriş')}: ${q.ad1}, z₁ = <b>${say(a)}</b>. ${renkli('kirmizi', 'Çıkış')}: ${q.ad2}, z₂ = <b>${say(b)}</b>. Çubuğun boyu z₂ − z₁ = <b>${say(b - a)}</b>.</p><p class="ak-not">${Math.abs(b - a) < 0.06 ? 'Giriş ile çıkış neredeyse <b>aynı nokta</b>. Tam z₁ = z₂ olan yerler izdüşümün kenarıdır. “İki yüzeyi eşitle” adımı bu yüzden D’yi verir.' : `İçteki integral bu çubuğu toplar. Oku ${renkli('yesil', 'D')} içinde gezdirince bütün cisim taranır; dıştaki iki katlı integral bunu yapar.`}</p>`
          : `<p class="ak-not"><b>Ok cismi delmiyor.</b> ${q.dis(x, y)}</p>`) +
        `<p>${renkli('yesil', 'D')}: ${q.Dyaz}.${zo !== 1 ? ' <small>Şekilde z ekseni küçültülerek çizildi.</small>' : ''}</p>`;
    }
    yap();
  };

  // ================================================================ 3) ve 6) koordinat sahnesi: küresel, silindirik
  const bolgeAd = (t) => {
    const d = ((t % 360) + 360) % 360;
    if (d % 90 === 0) return ['artı x ekseni', 'artı y ekseni', 'eksi x ekseni', 'eksi y ekseni'][d / 90] + ' yönünde';
    return Math.floor(d / 90) + 1 + '. bölgede';
  };
  const thetaYay = (R, t, z) => (t ? [egri((s) => [R * cos(s), R * sin(s), z || 0], 0, t * RAD, 'mor', { ince: true, n: 48 }), { t: 'etiket', p: [R * 1.05 * cos((t * RAD) / 2), R * 1.05 * sin((t * RAD) / 2), z || 0], ad: 'θ', renk: 'mor', yon: null }] : []);
  // küçük kutu: q bölgesinin altı yüzü ve üç renkli kenarı
  const eleman = (T, a, b, c) => {
    const q = { T, a: [() => a[0], () => a[1]], b: [() => b[0], () => b[1]], c, ns: 3, nt: 3, yuz: ['a0', 'a1', 'b0', 'b1', 'c0', 'c1'].map((k) => [k, 'turuncu']) };
    return cisim(q, 0.22);
  };
  const kenar = (T, p, renk, ad) => [egri((s) => T(...p.map((v) => (Array.isArray(v) ? ara(v[0], v[1], s) : v))), 0, 1, renk, { n: 16 }), { t: 'etiket', p: T(...p.map((v) => (Array.isArray(v) ? (v[0] + v[1]) / 2 : v))), ad, renk }];
  const EL = { dr: 0.8, da: 30, dz: 0.8 };
  function kureEl(r, p, t) {
    const [dr, da] = [EL.dr, EL.da * RAD];
    const [rm, pm] = [r + dr / 2, p * RAD + da / 2];
    return { k: [dr, rm * da, rm * sin(pm) * da], yak: rm * rm * sin(pm) * dr * da * da, tam: (((r + dr) ** 3 - r ** 3) / 3) * (cos(p * RAD) - cos(p * RAD + da)) * da };
  }
  function silEl(r) {
    const [dr, da, dz] = [EL.dr, EL.da * RAD, EL.dz];
    const rm = r + dr / 2;
    return { k: [dr, rm * da, dz], yak: rm * dr * da * dz, tam: (((r + dr) ** 2 - r * r) / 2) * da * dz };
  }
  V.reg.kuresel = function (host) {
    const c = A.kart(host, 'Küresel koordinatlar: nokta, hacim elemanı, sabit yüzeyler');
    let kip = 'nokta';
    let sabit = 'rho';
    let [r, p, t] = [2.6, 45, 60];
    let son = '';
    secici(c, 'Ne gösterilsin', [['nokta', 'Nokta'], ['eleman', 'Hacim elemanı'], ['yuzey', 'Sabit yüzeyler']], kip, (n) => { kip = n; son = ''; sb.hidden = kip !== 'yuzey'; ciz(); });
    const sb = satir(c, 'viz-row ak-sat k16-seg');
    A.secim(sb, 'Sabit tutulan', [['rho', 'ρ sabit'], ['phi', 'φ sabit'], ['theta', 'θ sabit']], sabit, (n) => { sabit = n; ciz(); });
    sb.hidden = true;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.6, merkez: [0, 0, 0.1], eksen: [3, 3, 3], eksi: 2.4, izgara: false, cetvel: false, oran: 0.92, enCok: 460 });
    const kay = satir(c, 'ak-kaylar uc');
    const K = [
      A.kaydir(kay, 'ρ', { min: 0.5, max: 4, step: 0.1, val: r }, (v) => { r = v; son = 'r'; ciz(); }),
      A.kaydir(kay, 'φ', { min: 0, max: 180, step: 5, val: p, yaz: aci }, (v) => { p = v; son = 'p'; ciz(); }),
      A.kaydir(kay, 'θ', { min: 0, max: 360, step: 5, val: t, yaz: aci }, (v) => { t = v; son = 't'; ciz(); }),
    ];
    const git = (a, b, d) => { [r, p, t] = [a, b, d]; K[0].set(r); K[1].set(p); K[2].set(t); son = ''; ciz(); };
    const rw = satir(c);
    A.dugme(rw, 'Soru 16.3: (4, π/3, π/6)', () => git(4, 60, 30), 'primary-soft');
    A.dugme(rw, 'Ek 3: (2, 3π/4, 3π/4)', () => git(2, 135, 135), 'primary-soft');
    function noktaSoz(P) {
      if (son === 'r') return `ρ değişince nokta <b>aynı ışın</b> üstünde kayar. Açılar aynı kalır, x, y, z aynı oranda büyür.`;
      if (son === 't') return `θ değişince nokta z ekseni etrafında <b>yatay bir çember</b> çizer. z = ${say(P[2])} hiç değişmez, izdüşüm ${bolgeAd(t)}.`;
      if (p === 0) return 'φ = 0: nokta artı z ekseninin üstünde. r = 0 olduğu için θ’nın hiçbir etkisi yok.';
      if (p === 180) return 'φ = π: nokta eksi z ekseninin üstünde. Aralık burada biter.';
      if (p === 90) return 'φ = π/2: cos φ = 0, z = 0. Nokta zeminde ve r = ρ.';
      return p < 90 ? `φ = ${pi(p)} &lt; π/2: cos φ artı, nokta zeminin <b>üstünde</b>. φ büyüdükçe z azalır, r büyür.` : `φ = ${pi(p)} &gt; π/2: cos φ eksi, nokta zeminin <b>altında</b>.`;
    }
    function ciz() {
      const [pr, tr] = [p * RAD, t * RAD];
      const P = kur(r, pr, tr);
      const Q = [P[0], P[1], 0];
      const L = [];
      if (kip === 'nokta') {
        L.push({ t: 'vektor', u: P, renk: 'mavi' }, { t: 'etiket', p: A.kat(0.55, P), ad: 'ρ', renk: 'mavi' }, { t: 'nokta', p: P, ad: 'P', renk: 'mavi' });
        L.push({ t: 'cizgi', p: [P, Q], renk: 'turuncu', kesik: true, ince: true }, { t: 'cizgi', p: [P, [0, 0, P[2]]], renk: 'gri', kesik: true, ince: true });
        if (hypot(Q[0], Q[1]) > 0.1) L.push({ t: 'cizgi', p: [[0, 0, 0], Q], renk: 'yesil' }, { t: 'etiket', p: A.kat(0.6, Q), ad: 'r', renk: 'yesil' });
        if (p) L.push(egri((s) => kur(1.1, s, tr), 0, pr, 'kirmizi', { ince: true }), { t: 'etiket', p: kur(1.15, pr / 2, tr), ad: 'φ', renk: 'kirmizi' });
        L.push(...thetaYay(0.9, t));
        sag.innerHTML =
          tablo([[`r = ρ sin φ`, say(r * sin(pr))], ['x = r cos θ', say(P[0])], ['y = r sin θ', say(P[1])], ['z = ρ cos φ', say(P[2])], ['x² + y² + z²', `${say(A.nok(P, P))} = ρ²`, 1]]) +
          `<p>${renkli('mavi', 'ρ')} orijine uzaklık, ${renkli('kirmizi', 'φ')} tepeden aşağı açı, ${renkli('mor', 'θ')} zemindeki dönme.</p><p class="ak-not">${noktaSoz(P)}</p>`;
        S.aciklama(`Küresel nokta: ρ = ${say(r)}, φ = ${aci(p)}, θ = ${aci(t)}. Kartezyen ${A.vek(P)}`);
      } else if (kip === 'eleman') {
        const p0 = Math.min(p, 180 - EL.da);
        const r0 = Math.min(r, 3); // kutu sahnenin dışına taşmasın
        const [a, b, d] = [[r0, r0 + EL.dr], [p0 * RAD, (p0 + EL.da) * RAD], [tr, tr + EL.da * RAD]];
        const e = kureEl(r0, p0, t);
        L.push(...eleman(kur, a, b, d));
        [[b[0], d[0]], [b[1], d[0]], [b[0], d[1]], [b[1], d[1]]].forEach(([m, n]) => L.push({ t: 'cizgi', p: [[0, 0, 0], kur(r0, m, n)], renk: 'gri', kesik: true, ince: true }));
        L.push(...kenar(kur, [a, b[0], d[1]], 'mavi', 'dρ'), ...kenar(kur, [a[1], b, d[0]], 'kirmizi', 'ρ·dφ'), ...kenar(kur, [a[1], p0 < 80 ? b[0] : b[1], d], 'mor', 'ρ sin φ·dθ'));
        const orta = p0 + EL.da / 2;
        const soz = son === 'r' ? 'ρ büyüyünce <b>iki yay birden</b> uzar: ρ dφ ve ρ sin φ dθ. Bu yüzden çarpan ρ değil <b>ρ²</b>.' : son === 't' ? 'θ değişince kutu yalnız döner, <b>boyu değişmez</b>. Çarpanda θ olmaması bundandır.' : orta <= 30 || orta >= 150 ? 'Kutba yakınız: sin φ küçük, mor kenar kısa, kutu <b>ezik</b>.' : Math.abs(orta - 90) <= 15 ? 'Ekvatordayız: sin φ ≈ 1, mor kenar en uzun hâlinde.' : 'φ’yi 0’a doğru götür: mor kenar kısalır, öbür ikisi aynı kalır. sin φ çarpanı budur.';
        sag.innerHTML =
          tablo([[renkli('mavi', 'dρ'), say(e.k[0], 3)], [renkli('kirmizi', 'ρ dφ'), say(e.k[1], 3)], [renkli('mor', 'ρ sin φ dθ'), say(e.k[2], 3)], ['üçünün çarpımı', say(e.yak, 4), 1], ['kutunun gerçek hacmi', say(e.tam, 4)]]) +
          `<p>dρ = 0,8 ve dφ = dθ = 30° = π/6 sabit. Uzunluklar kutunun ortasında ölçüldü. Kutu küçüldükçe son iki satır birbirine yaklaşır.${r > 3 || p > 150 ? ' Kutu ρ = 3 ve φ = 150° sınırında durur.' : ''}</p><p class="ak-not">${soz}</p>`;
        S.aciklama(`Küresel hacim elemanı. Kenarlar ${e.k.map((v) => say(v, 2)).join('; ')}, hacim yaklaşık ${say(e.yak, 3)}`);
      } else {
        const R = 3.4;
        if (sabit === 'rho') L.push(yuzey((s, q) => kur(r, s * PI, q * 2 * PI), 'mavi', 0.1, 12, 24));
        else if (sabit === 'phi') {
          if (p === 0 || p === 180) L.push({ t: 'cizgi', p: [[0, 0, 0], [0, 0, p ? -R : R]], renk: 'kirmizi' });
          else L.push(yuzey((s, q) => kur(s * 3.7, pr, q * 2 * PI), 'kirmizi', 0.13, 5, 28));
        } else L.push(yuzey((s, q) => kur(s * 3.4, q * PI, tr), 'yesil', 0.16, 5, 14));
        L.push({ t: 'vektor', u: P, renk: 'turuncu', ince: true }, { t: 'nokta', p: P, ad: 'P', renk: 'turuncu' });
        const t2 = Math.tan(pr);
        const d = {
          rho: ['ρ = ' + say(r), `x² + y² + z² = ${say(r * r)}`, `yarıçapı ${say(r)} olan <b>küre</b>`, 'φ ve θ’yı değiştir: P kürenin üstünde gezer, hiç ayrılmaz.'],
          phi: ['φ = ' + pi(p), p === 90 ? 'z = 0' : p === 0 ? 'x = y = 0, z ≥ 0' : p === 180 ? 'x = y = 0, z ≤ 0' : `z = ${say(1 / t2)}·√(x² + y²)`, p === 90 ? '<b>zemin</b>: koni açıla açıla düzleme döndü' : p % 180 === 0 ? 'z ekseninin <b>yarısı</b>: koni kapandı' : p < 90 ? '<b>yukarı açılan koni</b>' : '<b>aşağı açılan koni</b>', 'ρ ve θ’yı değiştir: P koninin üstünde kalır. Küçük φ dar, büyük φ yayvan koni verir. Katsayı 1/tan φ’dir.'],
          theta: ['θ = ' + pi(t), 'dik yarım düzlem', `z ekseninden başlayan <b>yarım düzlem</b>, ${bolgeAd(t)}`, 'ρ ve φ’yi değiştir: P bu “kapının” üstünde kalır. Öbür yarısı θ + π’dir.'],
        }[sabit];
        sag.innerHTML = tablo([['Küresel denklem', d[0], 1], ['Kartezyen karşılığı', d[1]]]) + `<p>Yüzey: ${d[2]}.</p><p class="ak-not">${d[3]}</p>`;
        S.aciklama(`Sabit koordinat yüzeyi ${d[0]}: ${d[1]}`);
      }
      S.ciz(L);
    }
    ciz();
  };

  V.reg.silindirik = function (host) {
    const c = A.kart(host, 'Silindirik koordinatlar: nokta, hacim elemanı, sabit yüzeyler');
    let kip = 'eleman';
    let sabit = 'r';
    let [r, t, z] = [1.8, 45, 1.2];
    let son = '';
    secici(c, 'Ne gösterilsin', [['nokta', 'Nokta'], ['eleman', 'Hacim elemanı'], ['yuzey', 'Sabit yüzeyler']], kip, (n) => { kip = n; son = ''; sb.hidden = kip !== 'yuzey'; ciz(); });
    const sb = satir(c, 'viz-row ak-sat k16-seg');
    A.secim(sb, 'Sabit tutulan', [['r', 'r sabit'], ['theta', 'θ sabit'], ['z', 'z sabit']], sabit, (n) => { sabit = n; ciz(); });
    sb.hidden = true;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.4, merkez: [0, 0, 1.3], eksen: [3.2, 3, 3], izgara: false, cetvel: false, oran: 0.88, enCok: 440 });
    const kay = satir(c, 'ak-kaylar uc');
    const K = A.kaydir(kay, 'r', { min: 0, max: 3, step: 0.1, val: r }, (v) => { r = v; son = 'r'; ciz(); });
    A.kaydir(kay, 'θ', { min: 0, max: 360, step: 5, val: t, yaz: aci }, (v) => { t = v; son = 't'; ciz(); });
    A.kaydir(kay, 'z', { min: 0, max: 2.6, step: 0.1, val: z }, (v) => { z = v; son = 'z'; ciz(); });
    const rw = satir(c);
    A.dugme(rw, 'r = 0,7', () => { r = 0.7; K.set(r); son = 'r'; ciz(); });
    A.dugme(rw, 'r = 1,7', () => { r = 1.7; K.set(r); son = 'r'; ciz(); });
    A.dugme(rw, 'r = 2,7', () => { r = 2.7; K.set(r); son = 'r'; ciz(); });
    function ciz() {
      const tr = t * RAD;
      const P = sil(r, tr, z);
      const L = [];
      if (kip === 'nokta') {
        L.push({ t: 'cizgi', p: [[0, 0, 0], sil(r, tr, 0)], renk: 'yesil' }, { t: 'cizgi', p: [sil(r, tr, 0), P], renk: 'turuncu' }, { t: 'cizgi', p: [[0, 0, z], P], renk: 'gri', kesik: true, ince: true }, { t: 'nokta', p: P, ad: 'P', renk: 'mavi' });
        if (r > 0.3) L.push({ t: 'etiket', p: sil(r * 0.6, tr, 0), ad: 'r', renk: 'yesil' });
        if (z > 0.3) L.push({ t: 'etiket', p: sil(r, tr, z / 2), ad: 'z', renk: 'turuncu' });
        L.push(...thetaYay(0.7, t));
        const soz = son === 'z' ? 'z değişince nokta <b>dik</b> iner çıkar. x ve y aynı kalır.' : son === 't' ? `θ değişince nokta z ekseni etrafında döner, izdüşüm ${bolgeAd(t)}. r ve z aynı kalır.` : son === 'r' ? 'r değişince nokta eksenden <b>uzaklaşır</b>, yüksekliği aynı kalır.' : 'Zeminde kutupsal koordinat, üstüne yükseklik. Yeni bir formül yok.';
        sag.innerHTML = tablo([['x = r cos θ', say(P[0])], ['y = r sin θ', say(P[1])], ['z = z', say(z)], ['x² + y²', `${say(P[0] ** 2 + P[1] ** 2)} = r²`, 1]]) + `<p class="ak-not">${soz}</p>`;
        S.aciklama(`Silindirik nokta: r = ${say(r)}, θ = ${aci(t)}, z = ${say(z)}`);
      } else if (kip === 'eleman') {
        const [a, b, d] = [[r, r + EL.dr], [tr, tr + EL.da * RAD], [z, z + EL.dz]];
        const e = silEl(r);
        L.push(...eleman(sil, a, b, d));
        [d[0], 0].forEach((h) => b.forEach((q) => L.push({ t: 'cizgi', p: [[0, 0, h], sil(h ? r : a[1], q, h)], renk: 'gri', kesik: true, ince: true })));
        b.forEach((q) => L.push({ t: 'cizgi', p: [sil(a[1], q, 0), sil(a[1], q, z)], renk: 'gri', kesik: true, ince: true }));
        L.push(...kenar(sil, [a, b[1], d[1]], 'mavi', 'dr'), ...kenar(sil, [a[1], b, d[1]], 'mor', 'r·dθ'), ...kenar(sil, [a[1], b[0], d], 'kirmizi', 'dz'));
        const soz = son === 'z' ? 'z değişince kutu yalnız yükselir, <b>hacmi değişmez</b>. Çarpanda z yok.' : son === 't' ? 'θ değişince kutu yalnız döner, hacmi değişmez. Çarpanda θ yok.' : r < 0.15 ? 'Eksenin dibinde mor yay çok kısa. Kutu kama gibi incelir.' : 'r değişince <b>yalnız mor kenar</b> (r dθ) uzar. dr ile dz aynı kalır. Hacim elemanındaki tek r buradan gelir.';
        sag.innerHTML = tablo([[renkli('mavi', 'dr'), say(e.k[0], 3)], [renkli('mor', 'r dθ'), say(e.k[1], 3)], [renkli('kirmizi', 'dz'), say(e.k[2], 3)], ['üçünün çarpımı', say(e.yak, 4), 1], ['kutunun gerçek hacmi', say(e.tam, 4)]]) + `<p>dr = dz = 0,8 ve dθ = 30° = π/6 sabit. Yay, kutunun ortasında (r + dr/2) ölçüldü; bu yüzden iki hacim tam eşit.</p><p class="ak-not">${soz}</p>`;
        S.aciklama(`Silindirik hacim elemanı, r = ${say(r)}, hacim ${say(e.tam, 3)}`);
      } else {
        if (sabit === 'r') L.push(r ? yuzey((s, q) => sil(r, q * 2 * PI, s * 3.2), 'mavi', 0.13, 5, 28) : { t: 'cizgi', p: [[0, 0, 0], [0, 0, 3.2]], renk: 'mavi' });
        else if (sabit === 'theta') L.push(yuzey((s, q) => sil(s * 3.4, tr, q * 3.2), 'yesil', 0.18, 6, 6));
        else L.push(yuzey((s, q) => sil(s * 3.4, q * 2 * PI, z), 'kirmizi', 0.13, 5, 28));
        L.push({ t: 'nokta', p: P, ad: 'P', renk: 'turuncu' }, { t: 'cizgi', p: [[0, 0, z], P], renk: 'turuncu', ince: true });
        const d = {
          r: ['r = ' + say(r), `x² + y² = ${say(r * r)}`, r ? '<b>silindir</b>, adı buradan gelir' : 'z ekseninin kendisi', 'θ ve z’yi değiştir: P silindirin üstünde gezer.'],
          theta: ['θ = ' + pi(t), 'dik yarım düzlem', `z ekseninden başlayan <b>yarım düzlem</b>, ${bolgeAd(t)}`, 'Küreseldeki θ = sabit yüzeyiyle aynıdır. İki sistemde de θ aynı açıdır.'],
          z: ['z = ' + say(z), 'z = ' + say(z), '<b>yatay düzlem</b>', 'r ve θ’yı değiştir: P aynı katta gezer.'],
        }[sabit];
        sag.innerHTML = tablo([['Silindirik denklem', d[0], 1], ['Kartezyen karşılığı', d[1]]]) + `<p>Yüzey: ${d[2]}.</p><p class="ak-not">${d[3]}</p>`;
        S.aciklama(`Sabit koordinat yüzeyi ${d[0]}: ${d[1]}`);
      }
      S.ciz(L);
    }
    ciz();
  };

  // ================================================================ 4) Jakobiyen: 3x3 açılım
  const JAK = {
    kure: {
      ad: 'Küresel', fn: 'x = ρ sin φ cos θ<br>y = ρ sin φ sin θ<br>z = ρ cos φ', sat: ['x', 'y', 'z'], sut: ['ρ', 'φ', 'θ'],
      h: [
        ['sin φ cos θ', 'ρ’nun türevi 1'], ['ρ cos φ cos θ', 'sin φ’nin türevi cos φ'], ['−ρ sin φ sin θ', 'cos θ’nın türevi −sin θ'],
        ['sin φ sin θ', 'ρ’nun türevi 1'], ['ρ cos φ sin θ', 'sin φ’nin türevi cos φ'], ['ρ sin φ cos θ', 'sin θ’nın türevi cos θ'],
        ['cos φ', 'ρ’nun türevi 1'], ['−ρ sin φ', 'cos φ’nin türevi −sin φ'], ['0', 'z içinde θ yok'],
      ],
      son: [
        [0, 1, '+ sin φ cos θ · (ρ² sin²φ cos θ)', '= ρ² sin³φ cos²θ', 'İlk satırın <b>birinci</b> elemanı, işareti artı. Satırını ve sütununu kapat. Kalan 2×2: 0 − (ρ sin φ cos θ)(−ρ sin φ) = ρ² sin²φ cos θ.'],
        [1, -1, '− ρ cos φ cos θ · (−ρ sin φ cos φ cos θ)', '= ρ² sin φ cos²φ cos²θ', '<b>Ortadaki</b> elemanın işareti eksi. Kalan 2×2: 0 − (ρ sin φ cos θ)(cos φ). İki eksi artı eder.'],
        [2, 1, '+ (−ρ sin φ sin θ) · (−ρ sin θ)', '= ρ² sin φ sin²θ', '<b>Üçüncü</b> eleman. Kalan 2×2: −ρ sin²φ sin θ − ρ cos²φ sin θ = −ρ sin θ, çünkü sin²φ + cos²φ = 1.'],
        [-1, 0, 'ρ² sin φ cos²θ (sin²φ + cos²φ) + ρ² sin φ sin²θ', 'ilk iki terimde ortak çarpan', '<b>Topla.</b> İlk iki terimin ortak çarpanı ρ² sin φ cos²θ. Parantez 1 olur.'],
        [-1, 0, 'J = ρ² sin φ (cos²θ + sin²θ) = <b>ρ² sin φ</b>', '0 ≤ φ ≤ π olduğu için sin φ ≥ 0, |J| = J', 'Yine kareler toplamı 1. Geriye <b>ρ² sin φ</b> kaldı. θ tamamen kayboldu: dönmek hacmi değiştirmez.'],
      ],
    },
    sil: {
      ad: 'Silindirik', fn: 'x = r cos θ<br>y = r sin θ<br>z = z', sat: ['x', 'y', 'z'], sut: ['r', 'θ', 'z'],
      h: [
        ['cos θ', 'r’nin türevi 1'], ['−r sin θ', 'cos θ’nın türevi −sin θ'], ['0', 'x içinde z yok'],
        ['sin θ', 'r’nin türevi 1'], ['r cos θ', 'sin θ’nın türevi cos θ'], ['0', 'y içinde z yok'],
        ['0', 'z içinde r yok'], ['0', 'z içinde θ yok'], ['1', 'z’nin türevi 1'],
      ],
      son: [
        [0, 1, '+ cos θ · (r cos θ·1 − 0·0)', '= r cos²θ', 'İlk satırın <b>birinci</b> elemanı. Kalan 2×2 determinant r cos θ.'],
        [1, -1, '− (−r sin θ) · (sin θ·1 − 0·0)', '= r sin²θ', '<b>Ortadaki</b> elemanın işareti eksi, elemanın kendisi de eksi: sonuç artı.'],
        [2, 1, '+ 0 · (…)', '= 0', 'Çarpan 0, bu terimi hesaplamaya gerek yok.'],
        [-1, 0, 'J = r (cos²θ + sin²θ) = <b>r</b>', 'r ≥ 0 olduğu için |J| = r', '<b>Topla.</b> Kutupsal Jakobiyenin aynısı çıktı: z yönünde hiçbir büyüme yok.'],
      ],
    },
  };
  function jakKareler(q) {
    const f = [{ dolu: 0, sat: 0, kol: -1, msg: `<b>${q.ad} Jakobiyen.</b> Satırlar x, y, z; sütunlar ${q.sut.join(', ')}. Önce dokuz kısmi türevi yerleştireceğiz.` }];
    q.h.forEach(([v, n], i) => f.push({ dolu: i + 1, yeni: i, sat: 0, kol: -1, msg: `<b>∂${q.sat[Math.floor(i / 3)]}/∂${q.sut[i % 3]} = ${v}</b>. Öbür harfler sabit; ${n}.` }));
    q.son.forEach(([kol, im, , , m], i) => f.push({ dolu: 9, sat: i + 1, kol, im, msg: m }));
    return f;
  }
  V.reg.kureJak = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(JAK).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        const q = JAK[P.view];
        let m = '<span class="bas"></span>' + q.sut.map((s) => `<span class="bas">∂/∂${s}</span>`).join('');
        q.h.forEach(([v], i) => {
          const [a, b] = [Math.floor(i / 3), i % 3];
          if (!b) m += `<span class="bas">${q.sat[a]}</span>`;
          let c = '';
          if (i >= f.dolu) c = 'bos';
          else if (f.yeni === i) c = 'yeni';
          else if (f.kol >= 0) c = a === 0 && b === f.kol ? (f.im > 0 ? 'arti' : 'eksi') : a === 0 || b === f.kol ? 'kapali' : 'yeni';
          m += `<span class="${c}">${i < f.dolu ? v : `∂${q.sat[a]}/∂${q.sut[b]}`}</span>`;
        });
        m = m.replace(/(sin|cos) (?=[θφ])/g, '$1\u00a0');
        P.stage.innerHTML =
          `<div class="k13-jg"><div><p class="k13-fn">${q.fn}</p><div class="k13-mat" style="grid-template-columns:minmax(14px,.2fr) repeat(3,minmax(0,1fr))">${m}</div></div>` +
          `<ol class="k16-adim">${q.son.map(([, , a, b], i) => `<li class="${i === f.sat - 1 ? 'son' : ''}"${i >= f.sat ? ' style="visibility:hidden"' : ''}>${a}<small>${b}</small></li>`).join('')}</ol></div>`;
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = () => 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][P.speed];
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(jakKareler(JAK[k]));
    };
    P.load(jakKareler(JAK.kure));
  };

  // ================================================================ 5) sınırlardan bölge
  const HAZIR = {
    tam: ['Tam küre', [0, 2, 0, 180, 360]], ust: ['Üst yarım küre', [0, 2, 0, 90, 360]], soru: ['Soru 16.5', [0, 1, 0, 60, 360]],
    alti: ['Koninin altı', [0, 2, 45, 90, 360]], sekiz: ['Ek 5: sekizde bir kabuk', [1, 2, 0, 90, 90]],
  };
  const hacim = ([a, b, p, q, t]) => ((b ** 3 - a ** 3) / 3) * (cos(p * RAD) - cos(q * RAD)) * t * RAD;
  function bolgeIsim([a, , p, q, t]) {
    const k = p === 0 && q === 180 ? 'küre' : p === 0 && q === 90 ? 'üst yarım küre' : p === 90 && q === 180 ? 'alt yarım küre' : p === 0 && q < 90 ? 'koninin üstü (z ekseni ile koni arası)' : q === 90 ? 'koninin altı, zeminin üstü' : q === 180 ? 'aşağıdaki koninin ' + (p > 90 ? 'içi' : 'ya da zeminin altına inen parça') : p === 0 ? 'zeminin altına da taşan parça' : 'iki koni arasındaki halka';
    return `${a ? 'içi boş ' : ''}${k}${t === 360 ? ', tam tur' : `, ${t}° dilim (turun ${say(t / 360, 3)} katı)`}`;
  }
  V.reg.kureBolge = function (host) {
    const c = A.kart(host, 'Küresel sınırlardan bölge');
    let s = HAZIR.soru[1].slice();
    let son = -1;
    const rw = satir(c);
    Object.values(HAZIR).forEach(([ad, v]) => A.dugme(rw, ad, () => { s = v.slice(); son = -1; K.forEach((k, i) => k.set(s[i])); ciz(); }, 'primary-soft'));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.75, merkez: [0, 0, 0.1], eksen: [2.6, 2.6, 2.6], eksi: 2, izgara: false, cetvel: false, oran: 0.92, enCok: 440 });
    const kay = satir(c, 'ak-kaylar');
    // alt sınır üst sınırı geçemez: öbürünü iter
    const oy = (i, v) => {
      s[i] = v;
      if (i === 0 && s[1] <= v) s[1] = v + 0.5;
      if (i === 1 && s[0] >= v) s[0] = v - 0.5;
      if (i === 2 && s[3] <= v) s[3] = v + 15;
      if (i === 3 && s[2] >= v) s[2] = v - 15;
      K.forEach((k, j) => j !== i && k.set(s[j]));
      son = i;
      ciz();
    };
    const K = [
      A.kaydir(kay, 'ρ alt sınır', { min: 0, max: 2, step: 0.5, val: s[0] }, (v) => oy(0, v)),
      A.kaydir(kay, 'ρ üst sınır', { min: 0.5, max: 2.5, step: 0.5, val: s[1] }, (v) => oy(1, v)),
      A.kaydir(kay, 'φ alt sınır', { min: 0, max: 165, step: 15, val: s[2], yaz: aci }, (v) => oy(2, v)),
      A.kaydir(kay, 'φ üst sınır', { min: 15, max: 180, step: 15, val: s[3], yaz: aci }, (v) => oy(3, v)),
      A.kaydir(kay, 'θ üst sınır (alt sınır 0)', { min: 15, max: 360, step: 15, val: s[4], yaz: aci }, (v) => oy(4, v)),
    ];
    function ciz() {
      const [a, b, p, q, t] = s;
      const yuz = [['a1', 'mavi']];
      if (a) yuz.push(['a0', 'mavi']);
      if (p) yuz.push(['b0', 'kirmizi']);
      if (q < 180) yuz.push(['b1', 'kirmizi']);
      if (t < 360) yuz.push(['c0', 'yesil'], ['c1', 'yesil']);
      const Q = { T: kur, a: [() => a, () => b], b: [() => p * RAD, () => q * RAD], c: [0, t * RAD], yuz, ns: 7, nt: 24 };
      S.ciz([...cisim(Q, 0.2), t < 360 ? null : egri((u) => kur(b, q * RAD, u), 0, 2 * PI, 'mavi', { ince: true, n: 60 })]);
      const R3 = (b ** 3 - a ** 3) / 3;
      const F = cos(p * RAD) - cos(q * RAD);
      const soz = [
        a ? `Alt sınır 0 değil: orijinden çıkan ok bölgeye <b>ρ = ${say(a)}</b> küresinde girer, içi boş kalır.` : 'Alt sınır 0: ok orijinden itibaren bölgenin içinde.',
        `Ok ρ = ${say(b)} küresinden çıkar. Denklemi x² + y² + z² = ${say(b * b)}: sağdaki sayının <b>karekökü</b> yazılır.`,
        p ? `φ’nin alt sınırı ${pi(p)}: z eksenine yakın olan koni içi <b>çıkarıldı</b>.` : 'φ 0’dan başlıyor: bölge z eksenini içeriyor.',
        q === 180 ? 'φ = π: eksi z eksenine kadar indik. Daha ötesi yok.' : q === 90 ? 'φ = π/2: sınır zemin oldu (z = 0).' : `Sınır φ = ${pi(q)} konisi. ${q < 90 ? 'Bölge koninin <b>üstünde</b> kalıyor.' : 'Koni aşağı dönük, bölge zeminin altına taşıyor.'}`,
        t === 360 ? 'Tam tur: kesitte gördüğün şekil z ekseni etrafında döndü.' : `Yalnız ${pi(t)} kadar dönüldü. Hacim tam turun ${say(t / 360, 3)} katı.`,
      ];
      sag.innerHTML =
        `<p class="k16-int">${intg([['0', pi(t)], [pi(p), pi(q)], [say(a), say(b)]], 'ρ² sin φ dρ dφ dθ')}</p>` +
        tablo([[`${renkli('mavi', 'ρ')}: [ρ³/3]`, say(R3, 3)], [`${renkli('kirmizi', 'φ')}: [−cos φ]`, say(F, 3)], [`${renkli('yesil', 'θ')}: aralığın boyu`, `${pi(t)} ≈ ${say(t * RAD, 3)}`], ['Hacim (çarpım)', say(hacim(s), 3), 1]]) +
        `<p>Bölge: <b>${bolgeIsim(s)}</b>.</p><p class="ak-not">${son < 0 ? 'Altı sınır da sayı: her koordinat yüzeyi bölgenin bir kenarı. Bu yüzden integral üç ayrı çarpana ayrılıyor.' : soz[son]}</p>`;
      S.aciklama(`Küresel bölge: ${bolgeIsim(s)}. Hacim ${say(hacim(s), 3)}`);
    }
    ciz();
  };

  // ================================================================ 7) hangi koordinat?
  const KOOR = { kar: 'Kartezyen', sil: 'Silindirik', kur: 'Küresel' };
  const PROB = [
    ['x = 0, x = 4, y = 1, y = 2, z = 1, z = 3 düzlemleri arasında ∭ (x + yz) dV', 'kar', 'Altı düzlem, altı sayı. Soru 16.1.', { sil: 'Düz duvarı r ve θ ile yazmak x = 4 yerine r = 4/cos θ ister. Sınırlar bozulur.', kur: 'Kutunun köşeleri orijine farklı uzaklıkta. ρ’nun sınırı her yönde değişir.' }],
    ['Alttan z = x² + y², üstten z = 8 − x² − y² arasındaki hacim', 'sil', 'x² + y² birlikte, z ayrı. z = r² ile z = 8 − r² arası, 0 ≤ r ≤ 2. İkiz 16.2.', { kar: 'Olur ama tabanda ±√(4 − x²) kökleri çıkar.', kur: 'Paraboloid ρ cos φ = ρ² sin²φ olur. ρ’nun sınırı φ’ye bağlı ve çirkin.' }],
    ['x² + y² + z² ≤ 4 içinde ∭ √(x² + y² + z²) dV', 'kur', 'Küre ve ρ. İntegrand ρ, hacim elemanı ρ² sin φ. İkiz 16.3.', { kar: '√(4 − x² − y²) sınırları ve köklü integrand: elle çok uzun.', sil: '√(r² + z²) integrandı ve √(4 − r²) sınırı kalır. Küresel ikisini de yok eder.' }],
    ['x² + y² + z² ≤ 1 içinde, z = √((x² + y²)/3) konisinin üstündeki hacim', 'kur', 'Küre ρ = 1, koni φ = π/3: bütün sınırlar sayı. Soru 16.5.', { kar: 'İki köklü yüzey ve daire taban: üç katı iş.', sil: 'Çözülür, biz de karar tablosundan sonra çözdük. Ama köklü bir integral ve değişken değiştirme ister.' }],
    ['z = √(x² + y²) konisinin üstünde, z = 2 düzleminin altında ∭ √(x² + y²) dV', 'sil', 'Koni z = r, tavan z = 2, integrand r. Ek 7.', { kar: 'Daire taban ve köklü integrand birlikte gelir.', kur: 'Koni sabit φ verir ama tavan düzlem: ρ = 2/cos φ. Üst yüzey küre olsaydı küresel kazanırdı.' }],
    ['x + y + z = 1 ve koordinat düzlemleri arasında ∭ z dV', 'kar', 'Bütün yüzeyler düzlem. Ek 1.', { sil: 'Üçgen tabanın dönme simetrisi yok, r’nin sınırı 1/(cos θ + sin θ) olur.', kur: 'Eğik düzlem üç trigonometrik terim getirir.' }],
    ['x² + y² ≤ 2y silindiri içinde, z = 0 ile z = √(x² + y²) arasında ∭ z dV', 'sil', 'Taban r = 2 sin θ, çatı z = r. Soru 16.6.', { kar: 'Soru zaten böyle verilmişti: √(2y − y²) kökleri sona kadar gider.', kur: 'Çatı koni sabit φ verir ama yan duvar ρ sin φ = 2 sin θ olur.' }],
    ['1 ≤ x² + y² + z² ≤ 4, birinci bölgede ∭ 1/(x² + y² + z²) dV', 'kur', 'İki küre arası, integrand 1/ρ², hacim elemanının ρ²’siyle sadeleşir. Ek 5.', { kar: 'İçi boş küre için bölgeyi parçalara ayırman gerekir.', sil: 'r < 1 iken z’nin alt sınırı iç küre, r > 1 iken zemin: bölge ikiye bölünür.' }],
  ];
  V.reg.koorSec = function (host) {
    const c = A.kart(host, 'Hangi koordinat?');
    let i = 0;
    let bilen = new Set();
    let denenen = new Set();
    const bas = el('p', 'viz-hint');
    const soru = el('p', 'k16-soru');
    const sec = el('div', 'k13-sec');
    const ac = A.canli();
    c.append(bas, soru, sec, ac);
    const alt = satir(c);
    A.dugme(alt, '‹ Önceki', () => git(i - 1));
    const ileri = A.dugme(alt, 'Sonraki ›', () => git(i + 1), 'primary');
    A.dugme(alt, 'Baştan başla', () => { bilen = new Set(); denenen = new Set(); git(0); });
    const yazBas = () => (bas.textContent = `Soru ${i + 1} / ${PROB.length}. İlk denemede doğru: ${bilen.size}`);
    function git(n) {
      i = (n + PROB.length) % PROB.length;
      yazBas();
      soru.innerHTML = PROB[i][0];
      sec.innerHTML = '';
      ac.innerHTML = '<p>İntegrali çözme. Yalnız yüzeylere ve integranda bakıp koordinatı seç.</p>';
      ileri.textContent = i === PROB.length - 1 ? 'Başa dön ›' : 'Sonraki ›';
      Object.entries(KOOR).forEach(([k, ad]) => {
        const b = A.dugme(sec, ad, () => {
          const dogru = k === PROB[i][1];
          if (dogru && !denenen.has(i)) bilen.add(i);
          denenen.add(i);
          b.classList.add(dogru ? 'dogru' : 'yanlis');
          yazBas();
          ac.innerHTML = dogru ? `<p class="ak-hukum iyi">Evet, ${ad.toLocaleLowerCase('tr')}.</p><p>${PROB[i][2]}</p>` : `<p class="ak-hukum orta">${ad} en kısa yol değil.</p><p>${PROB[i][3][k]}</p><p>Bir daha dene.</p>`;
        });
      });
    }
    git(0);
  };
  V.k16 = { BOL, OK, HAZIR, hacim, PROB, KOOR, kureEl, silEl, EL, kur, sil, pi, JAK, jakKareler };
})();

/* Konu 17 arayüzleri: koniKes, koorKarar, kureYogunluk, yarimKure, eylUzay */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say } = A;
  const PI = Math.PI;
  const { sin, cos, sqrt, hypot, pow, min, max, atan, asin } = Math;
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'viz-row ak-sat k16-seg'), ad, l, ilk, fn);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const tablo = (s) => `<table class="k16-tab"><tbody>${s.map(([a, b, v]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const yuzey = (f, renk, donuk, ns, nq) => ({ t: 'yuzey', f, s: [0, 1], q: [0, 1], ns: ns || 8, nq: nq || 20, renk, donuk });
  const egri = (f, a, b, renk, o) => Object.assign({ t: 'egri', f, s: [a, b], n: 48, renk }, o);
  const sil = (r, t, z) => [r * cos(t), r * sin(t), z];
  const T = 2 * PI;
  const f1 = (x) => (+x).toFixed(1);
  const piY = (x) => (say(x) === '1' ? 'π' : say(x) === '0' ? '0' : say(x) + 'π');
  // paydası 12'yi bölen sayılar kesir olarak yazılır
  const kesir = (x) => {
    const b = [1, 2, 3, 4, 6, 12].find((q) => Math.abs(x * q - Math.round(x * q)) < 1e-9);
    return !b ? say(x) : b === 1 ? say(x) : `${Math.round(x * b)}/${b}`;
  };
  const svg = (w, h, ic, ad) => `<svg class="k17-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${V.esc(ad)}">${ic}</svg>`;

  // eğri grafiği: 0..c arası boyalı (birikmiş toplam), c'de nokta
  function grafik(o) {
    const [W, H, sl, ab] = [380, 178, 30, 26];
    const X = (x) => sl + ((W - sl - 36) * x) / o.x1;
    const Y = (y) => H - ab - ((H - ab - 26) * min(y, o.y1)) / o.y1;
    const yol = (a, b) => {
      let d = '';
      for (let i = 0; i <= 90; i++) d += `${i ? 'L' : 'M'}${f1(X(a + ((b - a) * i) / 90))},${f1(Y(o.f(a + ((b - a) * i) / 90)))}`;
      return d;
    };
    const a = o.x0 || 0;
    return svg(W, H,
      `<g class="r-turuncu"><path class="dl" fill-opacity=".28" d="${yol(a, max(a + 1e-6, o.c))}L${f1(X(o.c))},${f1(Y(0))}L${f1(X(a))},${f1(Y(0))}Z"/></g>` +
      `<path class="ek" d="M${sl},14V${H - ab}H${W - 6}"/><g class="r-mavi"><path class="ck" d="${yol(a, o.x1)}"/></g>` +
      `<g class="r-turuncu"><path class="ck ince kes" d="M${f1(X(o.i == null ? o.c : o.i))},${H - ab}V${f1(Y(o.f(o.i == null ? o.c : o.i)))}"/><circle class="nk" r="5" cx="${f1(X(o.i == null ? o.c : o.i))}" cy="${f1(Y(o.f(o.i == null ? o.c : o.i)))}"/></g>` +
      `<text x="${sl + 8}" y="13">${o.yl}</text><text x="${W - 6}" y="${H - 7}" text-anchor="end" style="font-style:italic">${o.xl}</text>` +
      (o.im || []).map(([x, t]) => `<path class="ek" d="M${f1(X(x))},${H - ab}v5"/><text x="${f1(X(x))}" y="${H - 7}" text-anchor="middle">${t}</text>`).join(''), o.ad);
  }

  // ================================================================ 1) koni ile paraboloid arasını kesmek
  const KES = {
    yatay: { ad: 'Yatay (z sabit)', har: 'z', ust: 6, ilk: 1, adim: 0.1, A: (c) => (c <= 2 ? PI * c * c : PI * (6 - c)), S: (c) => (c <= 2 ? (PI * c ** 3) / 3 : (8 * PI) / 3 + PI * (6 * c - (c * c) / 2 - 10)), y1: 4 * PI, im: [[2, '2'], [6, '6']], yl: 'kesit alanı' },
    kabuk: { ad: 'Boru (r sabit)', har: 'r', ust: 2, ilk: 1, adim: 0.05, A: (c) => T * c * (6 - c * c - c), S: (c) => T * (3 * c * c - c ** 4 / 4 - c ** 3 / 3), y1: 28, im: [[1, '1'], [2, '2']], yl: 'boru yüzeyinin alanı' },
    yelpaze: { ad: 'Dik (θ sabit)', har: 'θ', ust: 360, ilk: 60, adim: 5, A: () => 16 / 3, S: (c) => ((16 / 3) * c * PI) / 180, y1: 7, im: [[180, 'π'], [360, '2π']], yl: '1 radyanın payı' },
  };
  V.reg.koniKes = function (host) {
    const c = A.kart(host, 'Koni ile paraboloid arasındaki cismi kesme');
    let k = 'yatay';
    let v = KES.yatay.ilk;
    secici(c, 'Bıçağın yönü', Object.entries(KES).map(([a, q]) => [a, q.ad]), k, (n) => {
      k = n;
      v = KES[k].ilk;
      kur();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 3.7, merkez: [0, 0, 2.9], eksen: [2.4, 2.4, 6], oran: 0.95, enCok: 430, izgara: false, aciklama: 'Koni ile paraboloid arasındaki cisim ve kesiti' });
    const gr = el('div');
    sol.append(gr);
    const kay = satir(c, 'ak-kaylar k17-tek');
    function kur() {
      const q = KES[k];
      kay.innerHTML = '';
      A.kaydir(kay, `Bıçağın yeri: ${q.har}`, { min: 0, max: q.ust, step: q.adim, val: v, yaz: k === 'yelpaze' ? (x) => say(x) + '°' : undefined }, (x) => { v = x; ciz(); });
      ciz();
    }
    function ciz() {
      const q = KES[k];
      const L = [
        yuzey((s, t) => sil(2 * s, T * t, 2 * s), 'kirmizi', 0.07, 5, 24),
        yuzey((s, t) => sil(2 * s, T * t, 6 - 4 * s * s), 'mavi', 0.07, 6, 24),
        egri((t) => sil(2, t, 2), 0, T, 'gri', { ince: true }),
      ];
      const pay = q.S(v);
      const hac = piY(pay / PI);
      let h;
      if (k === 'yatay') {
        const R = v <= 2 ? v : sqrt(6 - v);
        if (R > 0) L.push(yuzey((s, t) => sil(R * s, T * t, v), 'turuncu', 0.4, 3, 26), egri((t) => sil(R, t, v), 0, T, 'turuncu'));
        L.push({ t: 'etiket', p: sil(R, 1.2, v), ad: `yarıçap ${say(R)}`, renk: 'turuncu' });
        h = `<p>Kesit bir <b>daire</b>. Yarıçapını ${v < 2 ? '<b>koni</b> belirliyor: z = r olduğundan r = ' + say(v) : v === 2 ? 'iki yüzey birden veriyor: r = 2. Burası <b>buluşma çemberi</b>' : '<b>paraboloid</b> belirliyor: z = 6 − r² olduğundan r = √(6 − ' + say(v) + ') = ' + say(R)}.</p>` +
          tablo([['kesitin alanı πr²', piY(R * R)], [`z = 0 ile ${say(v)} arasındaki hacim`, hac, 1]]) +
          `<p>${v < 2 ? 'Bıçak yükseldikçe daire büyüyor, çünkü koni açılıyor.' : v === 2 ? 'Grafik tam burada köşe yapıyor: kural değişiyor.' : 'Bıçak yükseldikçe daire küçülüyor, çünkü kubbe kapanıyor.'} Yatay dilimle hesap yaparsan integrali <b>z = 2’de ikiye bölmen</b> gerekir: 8π/3 + 8π.</p>`;
      } else if (k === 'kabuk') {
        const boy = 6 - v * v - v;
        if (v > 0) L.push(yuzey((s, t) => sil(v, T * t, v + boy * s), 'turuncu', 0.3, 4, 26), egri((t) => sil(v, t, v), 0, T, 'turuncu'), egri((t) => sil(v, t, 6 - v * v), 0, T, 'turuncu'));
        else L.push({ t: 'cizgi', p: [[0, 0, 0], [0, 0, 6]], renk: 'turuncu' });
        L.push({ t: 'etiket', p: sil(v, 1.2, v + boy / 2), ad: `boy ${say(boy)}`, renk: 'turuncu' });
        h = `<p>Kesit ince bir <b>boru</b>. Alttan koniye (z = ${say(v)}), üstten paraboloide (z = 6 − ${say(v * v)} = ${say(6 - v * v)}) değiyor.</p>` +
          tablo([['boyu 6 − r² − r', say(boy)], ['çevresi 2πr', piY(2 * v)], ['alanı 2πr(6 − r² − r)', piY(2 * v * boy)], [`r = 0 ile ${say(v)} arasındaki hacim`, hac, 1]]) +
          `<p>${v === 0 ? 'Eksende boru en uzun, ama çevresi 0: katkısı yok.' : boy < 0.01 ? 'r = 2’de iki yüzey buluştu: borunun boyu 0, cisim bitti.' : 'Çevredeki <b>r</b>, hacim elemanındaki r’dir. Unutursan ortadaki kısa çevreli borularla dıştakileri eşit sayarsın.'} Soruda yaptığımız hesap budur: önce z, sonra r. Tek parça yetti.</p>`;
      } else {
        const t = (v * PI) / 180;
        const p = [];
        for (let i = 0; i <= 14; i++) p.push(sil((2 * i) / 14, t, (2 * i) / 14));
        for (let i = 14; i >= 0; i--) p.push(sil((2 * i) / 14, t, 6 - ((2 * i) / 14) ** 2));
        L.push({ t: 'cokgen', p, renk: 'turuncu', donuk: 0.42 }, { t: 'cizgi', p, kapali: true, renk: 'turuncu' });
        if (v) L.push(yuzey((s, q2) => sil(2 * s, t * q2, 6 - 4 * s * s), 'turuncu', 0.12, 4, max(2, Math.round(v / 18))));
        h = `<p>Kesit, eksenden başlayan <b>yarım yaprak</b>. θ kaç olursa olsun aynı yaprak: cisim z ekseni etrafında dönel.</p>` +
          tablo([['içteki iki integral', '16/3'], [`θ = 0° ile ${say(v)}° arasındaki hacim`, hac, 1], ['tam turda', '16/3 · 2π = 32π/3']]) +
          '<p>Grafik düz bir çizgi: her açı eşit pay veriyor. Bu yüzden θ integrali yalnız <b>2π ile çarpmaktır</b>.</p>';
      }
      S.ciz(L);
      gr.innerHTML = grafik({ x1: q.ust, y1: q.y1, f: q.A, c: v, xl: q.har, yl: q.yl, im: q.im, ad: `${q.yl} grafiği, boyalı alan şimdiye kadarki hacim` });
      sag.innerHTML = h + `<p class="ak-not">Grafikteki boyalı alan toplanan hacimdir. Bıçak sona varınca üç yönde de 32π/3 ≈ ${say(32 / 3)}π çıkar.</p>`;
    }
    kur();
  };

  // ================================================================ 2) koordinat karar aracı
  // sınırlar dıştan içe: [harf, alt, üst, sayı mı]; h: aynı sınırların işlevleri (içtekiler dıştakilere bağlı)
  const O0 = () => 0;
  const kp = (p) => (sin(p) < 1e-7 ? 6 : (-cos(p) + sqrt(cos(p) ** 2 + 24 * sin(p) ** 2)) / (2 * sin(p) ** 2));
  const TAM = ['θ', '0', '2π', 1];
  const th = [O0, () => T];
  const CIS = {
    konpar: {
      ad: 'Koni ve paraboloid', acik: 'Alttan z = √(x² + y²), üstten z = 6 − x² − y²', ak: 'sil', V: (32 * PI) / 3,
      kart: { s: [['x', '−2', '2', 1], ['y', '−√(4 − x²)', '√(4 − x²)'], ['z', '√(x² + y²)', '6 − x² − y²']], h: [[[() => -2, () => 2], [(x) => -sqrt(max(0, 4 - x * x)), (x) => sqrt(max(0, 4 - x * x))], [(x, y) => hypot(x, y), (x, y) => 6 - x * x - y * y]]], n: 'Daire taban yüzünden kök çıktı.' },
      sil: { s: [TAM, ['r', '0', '2', 1], ['z', 'r', '6 − r²']], h: [[th, [O0, () => 2], [(t, r) => r, (t, r) => 6 - r * r]]], n: 'Kök kalmadı, z sınırları kısa.' },
      kur: { s: [TAM, ['φ', '0', 'π/4', 1], ['ρ', '0', '(−cos φ + √(cos²φ + 24 sin²φ)) / (2 sin²φ)']], h: [[th, [O0, () => PI / 4], [O0, (t, p) => kp(p)]]], n: 'Koni güzel, paraboloid berbat: ρ için ikinci derece denklem çözülür.' },
      yuz: () => [yuzey((s, t) => sil(2 * s, T * t, 2 * s), 'kirmizi', 0.14), yuzey((s, t) => sil(2 * s, T * t, 6 - 4 * s * s), 'mavi', 0.14)], sah: { kapsam: 3.6, merkez: [0, 0, 2.9], eksen: [2.4, 2.4, 6] },
    },
    delik: {
      ad: 'Ortası delik küre', acik: 'x² + y² + z² ≤ 25 küresi, x² + y² ≤ 9 silindiri çıkarılmış', ak: 'sil', V: (256 * PI) / 3,
      kart: { s: [['x', '−5', '5', 1], ['y', 'halkada: iki parça', '±√(9 − x²), ±√(25 − x²)'], ['z', '−√(25 − x² − y²)', '√(25 − x² − y²)']], n: 'Taban halka olduğu için bölge parçalanır.' },
      sil: { s: [TAM, ['r', '3', '5', 1], ['z', '−√(25 − r²)', '√(25 − r²)']], h: [[th, [() => 3, () => 5], [(t, r) => -sqrt(max(0, 25 - r * r)), (t, r) => sqrt(max(0, 25 - r * r))]]], n: 'Silindir r = 3 sayıdır. z’deki kök, r·dr sayesinde u = 25 − r² ile çözülür.' },
      kur: { s: [TAM, ['φ', 'arcsin(3/5)', 'π − arcsin(3/5)', 1], ['ρ', '3/sin φ', '5']], h: [[th, [() => asin(0.6), () => PI - asin(0.6)], [(t, p) => 3 / sin(p), () => 5]]], n: 'Küre ρ = 5 güzel. Silindir ρ sin φ = 3 olur, alt sınıra harf girer.' },
      yuz: () => [yuzey((s, t) => { const p = asin(0.6) + s * (PI - 2 * asin(0.6)); return sil(5 * sin(p), T * t, 5 * cos(p)); }, 'mavi', 0.12, 8), yuzey((s, t) => sil(3, T * t, -4 + 8 * s), 'kirmizi', 0.16, 4)], sah: { kapsam: 6.4, merkez: [0, 0, 0.6], eksen: [6, 6, 5.4], izgara: false },
    },
    konkur: {
      ad: 'Koni ve küre', acik: 'z ≥ √(x² + y²) ve x² + y² + z² ≤ 4', ak: 'kur', V: (8 * PI * (2 - sqrt(2))) / 3,
      kart: { s: [['x', '−√2', '√2', 1], ['y', '−√(2 − x²)', '√(2 − x²)'], ['z', '√(x² + y²)', '√(4 − x² − y²)']], h: [[[() => -sqrt(2), () => sqrt(2)], [(x) => -sqrt(max(0, 2 - x * x)), (x) => sqrt(max(0, 2 - x * x))], [(x, y) => hypot(x, y), (x, y) => sqrt(max(0, 4 - x * x - y * y))]]], n: 'Dört sınırda kök var.' },
      sil: { s: [TAM, ['r', '0', '√2', 1], ['z', 'r', '√(4 − r²)']], h: [[th, [O0, () => sqrt(2)], [(t, r) => r, (t, r) => sqrt(4 - r * r)]]], n: 'Yapılır, ama küre z sınırına kök koyar.' },
      kur: { s: [TAM, ['φ', '0', 'π/4', 1], ['ρ', '0', '2', 1]], h: [[th, [O0, () => PI / 4], [O0, () => 2]]], n: 'Doğrudan üç kısa integral.' },
      yuz: () => [yuzey((s, t) => sil(sqrt(2) * s, T * t, sqrt(2) * s), 'kirmizi', 0.14, 6), yuzey((s, t) => sil(2 * sin((s * PI) / 4), T * t, 2 * cos((s * PI) / 4)), 'mavi', 0.16, 6)], sah: { kapsam: 1.75, merkez: [0, 0, 0.95], eksen: [1.6, 1.6, 2.1] },
    },
    yarim: {
      ad: 'Yarım küre', acik: 'x² + y² + z² ≤ 25, z ≥ 0', ak: 'kur', V: (250 * PI) / 3,
      kart: { s: [['x', '−5', '5', 1], ['y', '−√(25 − x²)', '√(25 − x²)'], ['z', '0', '√(25 − x² − y²)']], h: [[[() => -5, () => 5], [(x) => -sqrt(max(0, 25 - x * x)), (x) => sqrt(max(0, 25 - x * x))], [O0, (x, y) => sqrt(max(0, 25 - x * x - y * y))]]], n: 'Üç sınırda kök var.' },
      sil: { s: [TAM, ['r', '0', '5', 1], ['z', '0', '√(25 − r²)']], h: [[th, [O0, () => 5], [O0, (t, r) => sqrt(max(0, 25 - r * r))]]], n: 'Yapılır, z’nin üst sınırında bir kök kalır.' },
      kur: { s: [TAM, ['φ', '0', 'π/2', 1], ['ρ', '0', '5', 1]], h: [[th, [O0, () => PI / 2], [O0, () => 5]]], n: 'Doğrudan üç kısa integral.' },
      yuz: () => [yuzey((s, t) => sil(5 * sin((s * PI) / 2), T * t, 5 * cos((s * PI) / 2)), 'mavi', 0.15), yuzey((s, t) => sil(5 * s, T * t, 0), 'yesil', 0.1, 3)], sah: { kapsam: 5.9, merkez: [0, 0, 1.7], eksen: [6, 6, 5.5], izgara: false },
    },
    kutu: {
      ad: 'Kutu', acik: '0 ≤ x ≤ 4, 0 ≤ y ≤ 3, 0 ≤ z ≤ 2', ak: 'kart', V: 24,
      kart: { s: [['x', '0', '4', 1], ['y', '0', '3', 1], ['z', '0', '2', 1]], h: [[[O0, () => 4], [O0, () => 3], [O0, () => 2]]], n: 'Doğrudan üç kısa integral.' },
      sil: { s: [['θ', '0', 'π/2, iki parça', 1], ['r', '0', '4/cos θ, sonra 3/sin θ'], ['z', '0', '2', 1]], h: [[[O0, () => atan(3 / 4)], [O0, (t) => 4 / cos(t)], [O0, () => 2]], [[() => atan(3 / 4), () => PI / 2], [O0, (t) => 3 / sin(t)], [O0, () => 2]]], n: 'Dikdörtgen taban köşede ikiye bölünür.' },
      kur: { s: [['θ', '0', 'π/2, iki parça', 1], ['φ', '0', 'π/2, yine iki parça', 1], ['ρ', '0', '2/cos φ ya da yan duvar']], n: 'Işın bazen tavana, bazen duvara çarpar: dört parça.' },
      yuz: () => [[[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]], [[0, 0, 2], [4, 0, 2], [4, 3, 2], [0, 3, 2]], [[0, 0, 0], [4, 0, 0], [4, 0, 2], [0, 0, 2]], [[0, 3, 0], [4, 3, 0], [4, 3, 2], [0, 3, 2]], [[4, 0, 0], [4, 3, 0], [4, 3, 2], [4, 0, 2]], [[0, 0, 0], [0, 3, 0], [0, 3, 2], [0, 0, 2]]].flatMap((p) => [{ t: 'cokgen', p, renk: 'mavi', donuk: 0.1 }, { t: 'cizgi', p, kapali: true, renk: 'mavi', ince: true }]), sah: { kapsam: 3.7, merkez: [2, 1.6, 1], eksen: [4.6, 3.6, 2.6] },
    },
    silindir: {
      ad: 'Silindir', acik: 'x² + y² ≤ 4, 0 ≤ z ≤ 5', ak: 'sil', V: 20 * PI,
      kart: { s: [['x', '−2', '2', 1], ['y', '−√(4 − x²)', '√(4 − x²)'], ['z', '0', '5', 1]], h: [[[() => -2, () => 2], [(x) => -sqrt(max(0, 4 - x * x)), (x) => sqrt(max(0, 4 - x * x))], [O0, () => 5]]], n: 'Daire taban y sınırına kök koyar.' },
      sil: { s: [TAM, ['r', '0', '2', 1], ['z', '0', '5', 1]], h: [[th, [O0, () => 2], [O0, () => 5]]], n: 'Doğrudan üç kısa integral.' },
      kur: { s: [TAM, ['φ', '0', 'π/2, iki parça', 1], ['ρ', '0', '5/cos φ, sonra 2/sin φ']], h: [[th, [O0, () => atan(2 / 5)], [O0, (t, p) => 5 / cos(p)]], [th, [() => atan(2 / 5), () => PI / 2], [O0, (t, p) => 2 / sin(p)]]], n: 'Işın önce tavana, sonra yan yüze çarpar: iki parça.' },
      yuz: () => [yuzey((s, t) => sil(2, T * t, 5 * s), 'mavi', 0.14, 4), yuzey((s, t) => sil(2 * s, T * t, 5), 'mavi', 0.12, 3), yuzey((s, t) => sil(2 * s, T * t, 0), 'yesil', 0.1, 3)], sah: { kapsam: 3.4, merkez: [0, 0, 2.6], eksen: [2.6, 2.6, 5.6] },
    },
  };
  const IST = {
    V: { ad: 'Hacim', f: () => 1, kart: '1', sil: 'r', kur: 'ρ² sin φ', n: 'İntegrand 1. Kararı yalnız bölge verir.' },
    M: { ad: 'z̄ için ∭z dV', f: (x, y, z) => z, kart: 'z', sil: 'z · r', kur: 'ρ cos φ · ρ² sin φ = ρ³ sin φ cos φ', n: 'z üç koordinatta da kısa kalır. Kararı bölge verir.' },
    Iz: { ad: 'I_z', f: (x, y) => x * x + y * y, kart: 'x² + y²', sil: 'r² · r = r³', kur: 'ρ² sin²φ · ρ² sin φ = ρ⁴ sin³φ', n: 'x² + y² silindirikte r²’ye iner. Küreselde sin³φ integrali gerekir.' },
    I0: { ad: 'I_0', f: (x, y, z) => x * x + y * y + z * z, kart: 'x² + y² + z²', sil: '(r² + z²) · r', kur: 'ρ² · ρ² sin φ = ρ⁴ sin φ', n: 'x² + y² + z² küreselde ρ²’ye iner. Bu küreseli çağırır, ama bölge izin veriyorsa.' },
    m: { ad: 'Kütle, δ = ρ', f: (x, y, z) => hypot(x, y, z), kart: '√(x² + y² + z²)', sil: '√(r² + z²) · r', kur: 'ρ · ρ² sin φ = ρ³ sin φ', n: 'Yoğunluktaki kök yalnız küreselde kaybolur.' },
  };
  const KAD = { kart: 'Kartezyen', sil: 'Silindirik', kur: 'Küresel' };
  const GX = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717];
  const GW = [0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881];
  function gauss(f, a, b, p) {
    let s = 0;
    const h = (b - a) / (2 * p);
    for (let i = 0; i < p; i++) {
      const o = a + h * (2 * i + 1);
      for (let j = 0; j < 5; j++) s += GW[j] * (f(o - h * GX[j]) + f(o + h * GX[j])) * h;
    }
    return s;
  }
  const CEV = { kart: (x, y, z) => [x, y, z, 1], sil: (t, r, z) => [r * cos(t), r * sin(t), z, r], kur: (t, p, r) => [r * sin(p) * cos(t), r * sin(p) * sin(t), r * cos(p), r * r * sin(p)] };
  function deger(q, koor, f, parca) {
    const h = q[koor].h;
    if (!h) return null;
    const p = parca || 1;
    return h.reduce((top, [a, b, c]) => top + gauss((u) => gauss((v) => gauss((w) => {
      const [x, y, z, J] = CEV[koor](u, v, w);
      return f(x, y, z) * J;
    }, c[0](u, v), c[1](u, v), p), b[0](u), b[1](u), p), a[0](), a[1](), p), 0);
  }
  V.reg.koorKarar = function (host) {
    const c = A.kart(host, 'Koordinat seçme karar aracı');
    let k = 'konpar';
    let i = 'V';
    let sec = null;
    secici(c, 'Cisim', Object.entries(CIS).map(([a, q]) => [a, q.ad]), k, (n) => { k = n; sec = null; sahne(); yap(); });
    const [sol, sag] = iki(c);
    secici(c, 'Aranan', Object.entries(IST).map(([a, q]) => [a, q.ad.replace('_', '')]), i, (n) => { i = n; yap(); });
    const kutu = el('div', 'k17-koor');
    c.append(kutu);
    const S = V.Uzay(sol, { kapsam: 3.6, oran: 0.82, enCok: 340, cetvel: false });
    function sahne() {
      const q = CIS[k];
      Object.assign(S, q.sah);
      S.aciklama(`${q.ad}: ${q.acik}`);
      S.ciz(q.yuz());
    }
    function yap() {
      const q = CIS[k];
      const g = IST[i];
      const kont = i === 'm' && k !== 'konkur' && k !== 'yarim';
      let h = `<p class="ak-hukum">${q.ad}</p><p>${q.acik}</p><p>Aranan: <b>${g.ad.replace(/_(.)/, '<sub>$1</sub>')}</b>, integrand ${g.kart}.</p>`;
      if (!sec) h += '<p>Kendi kararını ver, üç yazılış o zaman açılır.</p>';
      else {
        h += sec === q.ak ? `<p class="ak-hukum iyi">Evet, ${KAD[sec].toLocaleLowerCase('tr')}.</p>` : `<p class="ak-hukum orta">${KAD[sec]} sınırları burada daha uzun. En kısa sınırlar: ${KAD[q.ak].toLocaleLowerCase('tr')}.</p><p>${q[sec].n}</p>`;
        h += `<p>${g.n}${(i === 'I0' && q.ak !== 'kur') ? ' Burada bölge küre değil: sınırları kolay tutan koordinatta kal, toplamı terim terim al.' : ''}${kont ? ' Burada ise bölge küreseli zorlaştırıyor: integrand ile bölge ayrı koordinat istiyor, hesap her yolda uzar. Sınırları kısa olanla başla.' : ''}</p>`;
        h += `<p class="ak-not">Değer hangi koordinatla alırsan al aynıdır: ≈ ${say(deger(q, q.ak, g.f, 6), 1)}</p>`;
      }
      sag.innerHTML = h;
      const s2 = el('div', 'k13-sec');
      s2.setAttribute('role', 'group');
      s2.setAttribute('aria-label', 'Kararın');
      Object.entries(KAD).forEach(([a, ad]) => {
        const b = A.dugme(s2, ad, () => {
          sec = a;
          yap();
          sag.querySelector(`[data-k="${a}"]`).focus({ preventScroll: true });
        });
        b.dataset.k = a;
        if (sec === a) b.classList.add(a === q.ak ? 'dogru' : 'yanlis');
      });
      sag.append(s2);
      kutu.hidden = !sec;
      kutu.innerHTML = sec ? Object.entries(KAD).map(([a, ad]) => {
        const w = q[a];
        const sy = w.s.filter((x) => x[3]).length;
        return `<section class="${a === q.ak ? 'iyi' : ''}"><h4>${ad}${a === q.ak ? ': en kısa sınırlar' : ''}</h4><ul>${w.s.map(([hr, u, o, n]) => `<li class="${n ? 's' : 'hf'}"><span aria-hidden="true">${n ? '✓' : '✗'}</span><span>${hr}: ${u} → ${o}<small>${n ? (/parça/.test(o) ? 'sayı, ama parçalı' : 'sayı') : 'harf içeriyor'}</small></span></li>`).join('')}</ul><p>İntegrand × dV çarpanı: <b>${IST[i][a]}</b></p><small>${sy === 3 ? 'Üç aralığın üçü de sayı. ' : `Üç aralıktan ${sy === 1 ? 'yalnız biri' : 'ikisi'} sayı. `}${w.n}</small></section>`;
      }).join('') : '';
    }
    sahne();
    yap();
  };

  // ================================================================ 3) kabuk kabuk küre
  const US = { '-3': '1/ρ³', '-2': '1/ρ²', '-1': '1/ρ', 0: 'sabit', 1: 'ρ', 2: 'ρ²' };
  const KUTLE = { '-3': '∞', '-2': '4πa⁴', '-1': '2πa⁴', 0: '4πa⁴/3', 1: 'πa⁴', 2: '4πa⁴/5' };
  V.reg.kureYogunluk = function (host) {
    const c = A.kart(host, 'Yoğunluğu değişen küre, kabuk kabuk');
    let n = -2;
    let u = 0.5;
    secici(c, 'Yoğunluk neyle orantılı?', [-3, -2, -1, 0, 1, 2].map((x) => [String(x), US[x]]), '-2', (x) => { n = +x; ciz(); });
    const [sol, sag] = iki(c);
    const kay = satir(c, 'ak-kaylar k17-tek');
    A.kaydir(kay, 'Kabuğun yarıçapı ρ', { min: 0.05, max: 1, step: 0.05, val: u, yaz: (x) => (x === 1 ? 'a (yüzey)' : say(x) + ' a') }, (x) => { u = x; ciz(); });
    function ciz() {
      const d = pow(u, n);
      const al = u * u;
      const ca = d * al;
      const ref = max(1, pow(0.25, n));
      let ic = '';
      for (let j = 20; j >= 1; j--) ic += `<circle class="dl" cx="110" cy="112" r="${5 * j}" fill="var(--k-ana)" fill-opacity="${min(0.9, 0.06 + (0.84 * pow(j / 20 - 0.025, n)) / ref).toFixed(3)}" style="fill:var(--k-ana)"/><circle cx="110" cy="112" r="${5 * j}" style="fill:${j > 1 ? 'var(--bg-2)' : 'none'};transform-box:fill-box;transform-origin:center;transform:scale(${(j - 1) / j})"/>`;
      ic += `<g class="r-turuncu"><circle class="ck" cx="110" cy="112" r="${f1(100 * u)}" style="stroke-width:5"/><path class="ck ince" d="M${f1(110 + 71 * u)},${f1(112 - 71 * u)}L232,52"/><text class="k" x="237" y="50">seçili kabuk</text><text x="237" y="70">ρ = ${u === 1 ? 'a' : say(u) + ' a'}</text></g><text x="237" y="178">renk dolgunsa</text><text x="237" y="196">yer yoğun</text>`;
      const cub = (ad, v, r) => `<div class="r-${r}"><span>${ad}</span><i class="${v > 4 ? 'tas' : ''}" style="--w:${min(100, 25 * v).toFixed(1)}%"></i><b>${v >= 100 ? Math.round(v) : say(v, v < 0.1 ? 4 : 2)}</b></div>`;
      const y1 = n === -3 ? 6 : 1.3;
      sol.innerHTML = svg(340, 224, ic, 'Kürenin kesiti, seçili kabuk turuncu') + '<p class="k17-b">Seçili kabuk, yüzeydekinin kaç katı?</p><div class="k17-cub">' + cub('yoğunluk δ', d, 'kirmizi') + cub('kabuğun alanı', al, 'yesil') + cub('çarpım: kütle', ca, 'mavi') + '</div>' +
        '<p class="k17-b">Kabukların kütlesi, merkezden yüzeye</p>' + grafik({ x0: n === -3 ? 0.02 : 0, x1: 1, y1, f: (x) => pow(max(x, 1e-9), n + 2), c: 1, i: u, xl: 'ρ', yl: 'kabuğun kütlesi', im: [[1 / 2, 'a/2'], [1, 'a']], ad: 'Kabuk kütlesinin yarıçapa göre grafiği; altındaki alan toplam kütle' });
      const neden = {
        '-3': '<b>Yoğunluk alandan hızlı büyüyor.</b> Alan ρ² ile küçülür, yoğunluk 1/ρ³ ile büyür, çarpım 1/ρ kalır. Merkeze yaklaştıkça kabuklar ağırlaşır, toplam ln ρ gibi sonsuza gider.',
        '-2': '<b>Tam denge.</b> Merkeze yaklaştıkça yoğunluk ne kadar büyürse alan o kadar küçülür. Bütün kabuklar aynı kütlede, grafik düz. Soru 17.2 budur: merkezde δ tanımsız, kütle yine sonlu.',
        '-1': '<b>Alan kazanıyor.</b> Yoğunluk merkezde yine sonsuza gider, ama alan daha hızlı küçülür. Merkezdeki kabukların kütlesi 0’a iner.',
        0: '<b>Homojen küre.</b> Kabuğun kütlesi yalnız alanıyla değişir. Kütle, yoğunluk × hacim: a · 4πa³/3.',
        1: '<b>Dış kabuklar iki nedenle ağır:</b> hem geniş hem yoğun. Merkezin payı çok küçük.',
        2: '<b>Kütle neredeyse bütünüyle dışta.</b> Kabuğun kütlesi ρ⁴ ile büyür.',
      }[n];
      sag.innerHTML = `<p class="ak-hukum ${n === -3 ? 'ko' : 'iyi'}">m = ${KUTLE[n]}</p>` +
        tablo([['yoğunluk (yüzeyde δ = a)', { '-3': 'a⁴/ρ³', '-2': 'a³/ρ²', '-1': 'a²/ρ', 0: 'a', 1: 'ρ', 2: 'ρ²/a' }[n]], ['kabuğun alanı', '4πρ²'], ['çarpımı', { '-3': '4πa⁴/ρ', '-2': '4πa³', '-1': '4πa²ρ', 0: '4πaρ²', 1: '4πρ³', 2: '4πρ⁴/a' }[n], 1]]) +
        `<p>${neden}</p><p class="ak-not">Grafiğin altındaki alan toplam kütledir${n === -3 ? '. Burada eğri merkezde sınırsız yükselir, alan bitmez' : ''}. Hacim elemanındaki ρ², kabuğun alanından gelir.</p>`;
    }
    ciz();
  };

  // ================================================================ 4) yarım kürede merkezin yükselişi
  const zust = (a, n) => ((n + 3) * a) / (2 * (n + 4));
  V.reg.yarimKure = function (host) {
    const c = A.kart(host, 'Yarım kürenin ağırlık merkezi');
    let n = 1;
    let a = 5;
    const ust = satir(c);
    A.dugme(ust, 'İkiz 17.2: homojen', () => git(0, a));
    A.dugme(ust, 'Soru 17.3: δ = kρ, a = 5', () => git(1, 5));
    const [sol, sag] = iki(c);
    const kay = satir(c, 'ak-kaylar');
    const Kn = A.kaydir(kay, 'Üs n (δ = kρⁿ)', { min: 0, max: 20, step: 1, val: n }, (x) => { n = x; ciz(); });
    const Ka = A.kaydir(kay, 'Yarıçap a', { min: 1, max: 10, step: 1, val: a }, (x) => { a = x; ciz(); });
    function git(x, y) {
      n = x;
      a = y;
      Kn.set(n);
      Ka.set(a);
      ciz();
    }
    const ust2 = (x) => (x === 1 ? '' : `<sup>${x}</sup>`);
    function ciz() {
      const z = zust(a, n);
      const R = 150;
      const [cx, cy] = [165, 178];
      const Y = (h) => cy - (R * h) / a;
      let ic = '';
      for (let j = 15; j >= 1; j--) {
        const r1 = 10 * j;
        const r0 = r1 - 10;
        ic += `<path style="fill:var(--k-ana)" fill-opacity="${(0.05 + 0.6 * pow((j - 0.5) / 15, n)).toFixed(3)}" d="M${cx - r1},${cy}A${r1},${r1} 0 0 1 ${cx + r1},${cy}H${cx + r0}${r0 ? `A${r0},${r0} 0 0 0 ${cx - r0},${cy}` : ''}Z"/>`;
      }
      ic += `<g class="r-mavi"><path class="ck" d="M${cx - R},${cy}A${R},${R} 0 0 1 ${cx + R},${cy}Z"/></g><path class="ek" d="M${cx},${cy + 8}V8"/><text x="${cx + 7}" y="16">z</text>` +
        `<path class="ek kes" d="M${cx - 156},${f1(Y(a / 2))}H${cx + 156}"/><text x="${cx + 160}" y="${f1(Y(a / 2) - 2)}">a/2 = ${say(a / 2)}</text>` +
        `<path class="ek kes" d="M${cx - 156},${f1(Y((3 * a) / 8))}H${cx + 156}"/><text x="${cx + 160}" y="${f1(Y((3 * a) / 8) + 12)}">3a/8 = ${say((3 * a) / 8, 3)}</text>` +
        `<g class="r-turuncu"><path class="ck" style="stroke-width:3.4" d="M${cx},${cy}V${f1(Y(z))}"/><circle class="nk" r="7" cx="${cx}" cy="${f1(Y(z))}"/><text class="k" x="${cx - 14}" y="${f1(Y(z) + 5)}" text-anchor="end" style="paint-order:stroke;stroke:var(--bg-2);stroke-width:4px">G</text></g>` +
        `<text x="${cx - R}" y="${cy + 18}" text-anchor="middle">−${a}</text><text x="${cx + R}" y="${cy + 18}" text-anchor="middle">${a}</text>`;
      sol.innerHTML = svg(436, 204, ic, `Yarım küre kesiti, ağırlık merkezi ${say(z, 3)} yüksekliğinde`);
      const fark = z - (3 * a) / 8;
      sag.innerHTML = `<p class="ak-buyuk">z̄ = ${say(z, 3)}</p>` +
        tablo([['m', `2πk · a${ust2(n + 3)}/${n + 3}`], ['∭ zδ dV', `πk · a${ust2(n + 4)}/${n + 4}`], ['oran', `(n + 3)a / (2(n + 4)) = ${n + 3} · ${a} / ${2 * (n + 4)}`, 1]]) +
        `<p>${n === 0 ? '<b>Homojen.</b> Her yer aynı yoğunlukta, geniş taraf altta. Merkez 3a/8’de.' : `Yoğunluk kabuğa doğru artıyor. Homojen hâle göre merkez <b>${say(fark, 3)} yükseldi</b>.`}</p>` +
        `<p>Neden? Yarıçapı ρ olan ince yarım kabuğun merkezi ρ/2 yüksekliğindedir. n büyüyünce kütle dış kabuklara geçer, ortalama a/2’ye yaklaşır${n >= 10 ? '. Şimdi neredeyse bütün kütle en dış kabukta' : ''}. a/2’yi geçemez, çünkü en dış kabuğun merkezi bile oradadır.</p><p class="ak-not">k tabloda iki satırda da var, bölünce gitti. a’yı iki katına çıkarırsan z̄ da iki katına çıkar.</p>`;
    }
    ciz();
  };

  // ================================================================ 5) kutunun yedi eylemsizlik momenti
  // kx, ky, kz: karesi alınan harfler
  const EYL = {
    Ix: { ad: 'I_x', h: '<sub>x</sub>', ne: 'x ekseninden', k: [0, 1, 1], uc: (p) => [p[0], 0, 0] },
    Iy: { ad: 'I_y', h: '<sub>y</sub>', ne: 'y ekseninden', k: [1, 0, 1], uc: (p) => [0, p[1], 0] },
    Iz: { ad: 'I_z', h: '<sub>z</sub>', ne: 'z ekseninden', k: [1, 1, 0], uc: (p) => [0, 0, p[2]] },
    Ixy: { ad: 'I_xy', h: '<sub>xy</sub>', ne: 'xy düzleminden', k: [0, 0, 1], uc: (p) => [p[0], p[1], 0] },
    Iyz: { ad: 'I_yz', h: '<sub>yz</sub>', ne: 'yz düzleminden', k: [1, 0, 0], uc: (p) => [0, p[1], p[2]] },
    Ixz: { ad: 'I_xz', h: '<sub>xz</sub>', ne: 'xz düzleminden', k: [0, 1, 0], uc: (p) => [p[0], 0, p[2]] },
    I0: { ad: 'I_0', h: '<sub>0</sub>', ne: 'orijinden', k: [1, 1, 1], uc: () => [0, 0, 0] },
  };
  const HR = ['x', 'y', 'z'];
  // yo: 1 -> δ = 1, 'z' -> δ = z
  function eylDeger([a, b, c], yo) {
    const [z0, z2] = yo === 'z' ? [(c * c) / 2, c ** 4 / 4] : [c, c ** 3 / 3];
    const u = [(a ** 3 / 3) * b * z0, a * (b ** 3 / 3) * z0, a * b * z2];
    const s = { m: a * b * z0 };
    Object.entries(EYL).forEach(([k, q]) => (s[k] = q.k.reduce((t, v, i) => t + v * u[i], 0)));
    return s;
  }
  V.reg.eylUzay = function (host) {
    const c = A.kart(host, 'Kutunun yedi eylemsizlik momenti');
    let b = [2, 1, 3];
    let k = 'Iz';
    let yo = '1';
    let son = null;
    secici(c, 'Moment', Object.entries(EYL).map(([a, q]) => [a, a]), k, (n) => { k = n; son = null; ciz(); });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4.4, merkez: [1.4, 1.4, 1.9], eksen: [4.3, 4.3, 4.3], bakis: [66, 17], oran: 0.9, enCok: 400, cetvel: false, aciklama: 'Kutu, köşesindeki nokta ve seçili uzaklık' });
    const alt = satir(c);
    const yaz = A.secim(alt, 'Yoğunluk', [['1', 'δ = 1'], ['z', 'δ = z']], yo, (n) => { yo = n; son = null; ciz(); });
    const kay = satir(c, 'ak-kaylar uc');
    const K = HR.map((h, i) => A.kaydir(kay, `${h} kenarı`, { min: 1, max: 4, step: 1, val: b[i] }, (v) => {
      const e = eylDeger(b, yo);
      const es = b[i];
      b = b.map((q, j) => (j === i ? v : q));
      son = es === v ? null : { i, es, v, e };
      ciz();
    }));
    A.dugme(alt, 'Soru 17.4’ü kur', () => {
      b = [4, 3, 2];
      yo = 'z';
      son = null;
      yaz('z');
      K.forEach((q, i) => q.set(b[i]));
      ciz();
    });
    function ciz() {
      const [x, y, z] = b;
      const q = EYL[k];
      const yuz = [[[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0]], [[0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 0, 0], [x, 0, 0], [x, 0, z], [0, 0, z]], [[0, y, 0], [x, y, 0], [x, y, z], [0, y, z]], [[x, 0, 0], [x, y, 0], [x, y, z], [x, 0, z]], [[0, 0, 0], [0, y, 0], [0, y, z], [0, 0, z]]];
      const L = yuz.flatMap((p) => [{ t: 'cokgen', p, renk: 'mavi', donuk: 0.07 }, { t: 'cizgi', p, kapali: true, renk: 'mavi', ince: true }]);
      const U = 4.2;
      if (k.length === 3) L.push({ t: 'cokgen', renk: 'yesil', donuk: 0.2, p: { Ixy: [[0, 0, 0], [U, 0, 0], [U, U, 0], [0, U, 0]], Iyz: [[0, 0, 0], [0, U, 0], [0, U, U], [0, 0, U]], Ixz: [[0, 0, 0], [U, 0, 0], [U, 0, U], [0, 0, U]] }[k] });
      else if (k !== 'I0') {
        const e = [0, 0, 0];
        e['xyz'.indexOf(k[1])] = U;
        L.push({ t: 'cizgi', p: [[0, 0, 0], e], renk: 'yesil' });
      }
      const u2 = q.k.reduce((t, v, i) => t + v * b[i] * b[i], 0);
      L.push({ t: 'cizgi', p: [q.uc(b), b], renk: 'turuncu' }, { t: 'nokta', p: q.uc(b), renk: 'yesil', r: 4 }, { t: 'nokta', p: b, renk: 'turuncu', ad: `P(${b.join(', ')})` }, { t: 'etiket', p: q.uc(b).map((v, i) => (v + b[i]) / 2), ad: A.kok(u2), renk: 'turuncu' });
      S.ciz(L);
      const s = eylDeger(b, yo);
      const harf = HR.filter((h, i) => q.k[i]);
      const yok = HR.filter((h, i) => !q.k[i]);
      let deg = '';
      if (son) {
        const h = HR[son.i];
        const o = s[k] / son.e[k];
        const mo = s.m / son.e.m;
        const kat = (v) => say(v, 2) + ' katına';
        deg = `<p><mark>${h} kenarı ${son.es} → ${son.v}</mark> Kütle ${kat(mo)}, I${q.h} ${kat(o)} ${o >= 1 ? 'çıktı' : 'indi'}. ` +
          (q.k[son.i] ? `I${q.h} içinde ${h}² var. ${o >= 1 ? 'Yeni parçalar uzağa eklendi, bu yüzden moment kütleden hızlı büyüdü.' : 'Uzaktaki parçalar gitti, bu yüzden moment kütleden hızlı küçüldü.'}` : `I${q.h} içinde ${h}² <b>yok</b>. ${h} yönünde uzamak uzaklığı değiştirmez, moment yalnız kütle kadar değişti.`) + '</p>';
      }
      sag.innerHTML = `<p class="ak-buyuk">I${q.h} = ${kesir(s[k])}</p><p>Uzaklık <b>${q.ne}</b> ölçülür. İntegrand: <b>${harf.length > 1 ? '(' + harf.map((h) => h + '²').join(' + ') + ')' : harf[0] + '²'}${yo === 'z' ? ' · z' : ''}</b>. ` +
        `${yok.length ? `İndiste ${yok.join(' ve ')} var, içeride yok.` : 'İndiste harf yok, üç kare de içeride.'}</p>` +
        `<p>P köşesinin uzaklığı ${A.kok(u2)}, karesi ${u2}. Moment, bütün noktalar için bu karenin kütleyle ağırlıklı toplamıdır.</p>` + deg +
        tablo([['kütle m', kesir(s.m)], ...Object.entries(EYL).map(([a, w]) => [`I${w.h}`, kesir(s[a]), a === k])]) +
        `<p class="ak-not">Denetle: I<sub>xy</sub> + I<sub>yz</sub> + I<sub>xz</sub> = ${kesir(s.Ixy)} + ${kesir(s.Iyz)} + ${kesir(s.Ixz)} = ${kesir(s.I0)} = I<sub>0</sub></p>`;
    }
    ciz();
  };
  V.k17 = { KES, CIS, IST, deger, zust, eylDeger, EYL };
})();

/* Konu 18 arayüzleri: perde, dlParca, lemniskat, ucYol, parcaliEgri, telDenge */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say, m } = A;
  const PI = Math.PI;
  const { sin, cos, sqrt, hypot, atan, atan2, abs, min, max, round } = Math;
  const RAD = PI / 180;
  const f1 = (x) => (+x).toFixed(1);
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'viz-row ak-sat k18-seg'), ad, l, ilk, fn);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const tablo = (s) => `<table class="k18-tab"><tbody>${s.map(([a, b, v]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>`;
  const orta = (f, a, b, n) => {
    const h = (b - a) / n;
    let t = 0;
    for (let i = 0; i < n; i++) t += f(a + (i + 0.5) * h);
    return t * h;
  };
  const egri = (f, a, b, renk, o) => Object.assign({ t: 'egri', f, s: [a, b], n: 80, renk }, o);

  // ================================================================ 1) perde: söküp düzleştir, dikdörtgenlerle topla
  // p: konum, f: yükseklik, psi: teğet açısı (sürekli), hepsi gidilen yol s'ye göre
  const PERDE = {
    cember: { ad: 'Yarım çember, f = y', L: 2 * PI, Ly: '2π', p0: [2, 0], psi: (s) => PI / 2 + s / 2, f: (s) => 2 * sin(s / 2), kesin: 8, yazi: '8', kap: 3.3, mer: [0, 0.7, 0.75], eks: [3, 3, 2], bak: [60, 24], son: (5 * PI) / 6 },
    dogru: { ad: 'Doğru parçası, f = x + y', L: 5, Ly: '5', p0: [0, 0], psi: () => atan2(4, 3), f: (s) => (7 * s) / 5, kesin: 17.5, yazi: '35/2', kap: 5.2, mer: [1.5, 2, 3], eks: [4, 5, 7], bak: [-20, 18], son: atan2(4, 3) },
    parabol: null,
  };
  (function () {
    // y = x²: yol uzunluğunu sayısal tablo ile x'e çevir
    const T = [[0, 0]];
    const n = 1200;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n;
      s += sqrt(1 + 4 * x * x) / n;
      T.push([s, (i + 1) / n]);
    }
    const x = (q) => {
      let a = 0;
      let b = n;
      while (b - a > 1) {
        const c = (a + b) >> 1;
        if (T[c][0] < q) a = c;
        else b = c;
      }
      return T[a][1] + ((T[b][1] - T[a][1]) * (q - T[a][0])) / (T[b][0] - T[a][0]);
    };
    PERDE.parabol = { ad: 'Parabol y = x², f = 2x', L: s, Ly: say(s), p0: [0, 0], psi: (q) => atan(2 * x(q)), f: (q) => 2 * x(q), kesin: (5 * sqrt(5) - 1) / 6, yazi: '(5√5 − 1)/6', kap: 1.4, mer: [0.45, 0.45, 0.85], eks: [1, 1, 2], bak: [-25, 20], son: PI / 4 };
  })();
  // a = 0 yerdeki eğri, a = 1 düz çizgi (son: çizginin yönü); boy değişmez
  function serit(q, a, N) {
    const h = q.L / N;
    let x = (1 - a) * q.p0[0] + a * (q.mer[0] - (q.L / 2) * cos(q.son));
    let y = (1 - a) * q.p0[1] + a * (q.mer[1] - (q.L / 2) * sin(q.son));
    const r = [[x, y]];
    for (let i = 0; i < N; i++) {
      const k = (1 - a) * q.psi((i + 0.5) * h) + a * q.son;
      x += h * cos(k);
      y += h * sin(k);
      r.push([x, y]);
    }
    return r;
  }
  const perdeTop = (q, n) => orta(q.f, 0, q.L, n);
  V.reg.perde = function (host) {
    const c = A.kart(host, 'Eğri boyunca perde');
    let k = 'cember';
    let a = 0;
    let n = 4;
    let ne = '';
    let S;
    secici(c, 'Eğri ve yükseklik', Object.entries(PERDE).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      ne = a ? 'duz' : '';
      kur();
    });
    const [sol, sag] = iki(c);
    const kay = satir(c, 'ak-kaylar');
    A.kaydir(kay, 'Perdeyi söküp düzleştir', { min: 0, max: 100, step: 5, val: 0, yaz: (v) => '%' + v }, (v) => {
      a = v / 100;
      ne = 'duz';
      ciz();
    });
    A.kaydir(kay, 'Parça sayısı', { min: 2, max: 40, val: n }, (v) => {
      n = v;
      ne = 'n';
      ciz();
    });
    function kur() {
      const q = PERDE[k];
      sol.innerHTML = '';
      S = V.Uzay(sol, { kapsam: q.kap, merkez: q.mer, eksen: q.eks, oran: 0.86, bakis: q.bak, aciklama: 'Eğri üzerinde duran perde ve dikdörtgenler' });
      ciz();
    }
    function ciz() {
      const q = PERDE[k];
      const alt = max(1, Math.ceil(48 / n));
      const N = n * alt;
      const p = serit(q, a, N);
      const L = [];
      const dik = (i, h0, h1) => [[...p[i], 0], [...p[i + 1], 0], [...p[i + 1], h1], [...p[i], h0]];
      for (let i = 0; i < N; i++) L.push({ t: 'cokgen', p: dik(i, q.f((i * q.L) / N), q.f(((i + 1) * q.L) / N)), renk: 'mavi', donuk: 0.25 });
      for (let j = 0; j < n; j++) {
        const h = q.f(((j + 0.5) * q.L) / n);
        const ust = [];
        for (let i = j * alt; i < (j + 1) * alt; i++) {
          L.push({ t: 'cokgen', p: dik(i, h, h), renk: 'turuncu', donuk: 0.22 });
          ust.push([...p[i], h]);
        }
        ust.push([...p[(j + 1) * alt], h]);
        L.push({ t: 'cizgi', p: [[...p[j * alt], 0], ...ust, [...p[(j + 1) * alt], 0]], renk: 'turuncu', ince: true });
      }
      L.push({ t: 'cizgi', p: p.map((w) => [...w, 0]), renk: 'kirmizi' });
      L.push({ t: 'cizgi', p: p.map((w, i) => [...w, q.f((i * q.L) / N)]), renk: 'mavi' });
      L.push({ t: 'etiket', p: [...p[round(N * 0.25)], 0], ad: 'C', renk: 'kirmizi' });
      S.ciz(L);
      const T = perdeTop(q, n);
      const fark = T - q.kesin;
      const d = {
        duz: k === 'dogru' ? 'Bu yol baştan düz. Perde yalnız yerinden kayıyor, alanı aynı. Taban yine ΔL ile ölçülür: 3 birim yatay, 4 birim dikey gidince boy 5 olur.' : a === 0 ? 'Perde yerdeki eğrinin üstünde.' : a === 1 ? `Perde dümdüz. Tabanının boyu yine ${q.Ly}, yükseklikler aynı, <b>alan aynı</b>. Eğrisel integral artık yatay ekseni L olan sıradan bir alan.` : `Taban bükülmesini kaybediyor, <b>ama boyu ${q.Ly} olarak kalıyor</b>. Yükseklikler de yerinde. Alan bu yüzden değişmiyor.`,
        n: abs(fark) < 0.0005 ? (k === 'dogru' ? 'Bu yol düz ve f düzgün artıyor. Orta noktadaki yükseklik tam ortalamayı verir, bu yüzden parça sayısı ne olursa olsun toplam kesin değere eşit.' : 'Toplam kesin değerden ayırt edilemiyor.') : `Parçalar kısaldıkça dikdörtgenlerin tepeleri perdeye yapışıyor. Bu parça sayısında fark ${say(abs(fark), 3)}.`,
      }[ne] || 'Mavi yüzey gerçek perde, turuncular onu taklit eden dikdörtgenler. Her birinin tabanı <b>eğri boyunca</b> ölçülür.';
      sag.innerHTML =
        `<p>${d}</p>` +
        tablo([
          ['eğrinin boyu L', q.Ly],
          [`bir parçanın tabanı ΔL = L/${n}`, say(q.L / n, 3)],
          [`${n} dikdörtgenin toplamı`, say(T, 3), 1],
          ['kesin değer ∫<sub>C</sub> f dL', q.yazi + (/√/.test(q.yazi) ? ' ≈ ' + say(q.kesin, 3) : /\//.test(q.yazi) ? ' = ' + say(q.kesin, 3) : '')],
        ]) +
        '<p class="ak-not">Toplamın limiti eğrisel integraldir: ΔL → 0 iken Σ f·ΔL → ∫ f dL.</p>';
    }
    kur();
  };

  // ================================================================ 2) dt ile dL: hız çarpanı
  const DL = {
    parabol: { ad: 'x = t, y = t²/2', a: 0, b: 3, r: (t) => [t, (t * t) / 2], v: (t) => [1, t], vy: ['1', 't'], x: [-0.7, 4.3], y: [-0.7, 4.9], n: 'Hız √(1 + t²): t büyüdükçe artıyor. Aynı dt, eğrinin dik yerinde <b>daha uzun</b> bir parça veriyor.' },
    cember: { ad: 'x = 3cos t, y = 3sin t', a: 0, b: PI, r: (t) => [3 * cos(t), 3 * sin(t)], v: (t) => [-3 * sin(t), 3 * cos(t)], vy: ['−3sin t', '3cos t'], x: [-3.7, 3.7], y: [-0.8, 4], n: 'Hız her yerde 3, yani yarıçap. Noktalar eşit aralıklı, dL = 3 dt.' },
    hizli: { ad: 'x = 3cos 2t, y = 3sin 2t', a: 0, b: PI / 2, r: (t) => [3 * cos(2 * t), 3 * sin(2 * t)], v: (t) => [-6 * sin(2 * t), 6 * cos(2 * t)], vy: ['−6sin 2t', '6cos 2t'], x: [-3.7, 3.7], y: [-0.8, 4], n: 'Aynı yarım çember, ama hız 6. Süre yarıya indi (0 ile π/2), hız iki katına çıktı. <b>Toplam boy yine 3π.</b>' },
    sivri: { ad: 'x = t², y = t³', a: 0, b: 1.5, r: (t) => [t * t, t * t * t], v: (t) => [2 * t, 3 * t * t], vy: ['2t', '3t²'], x: [-0.7, 4.3], y: [-0.6, 3.8], n: 'Soru 18.3’teki y² = x³ eğrisi. t = 0’da hız 0: nokta yola yavaş çıkıyor, ilk işaretler bu yüzden sık.' },
  };
  const hiz = (q, t) => hypot(...q.v(t));
  V.reg.dlParca = function (host) {
    const c = A.kart(host, 'Aynı dt, farklı dL');
    let k = 'parabol';
    let t = 1.5;
    let dt = 0.6;
    let D;
    let Kt;
    secici(c, 'Parametrik eğri', Object.entries(DL).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      kur();
    });
    const [sol, sag] = iki(c);
    const kay = satir(c, 'ak-kaylar');
    function kur() {
      const q = DL[k];
      sol.innerHTML = '';
      kay.innerHTML = '';
      t = q.a + 0.4 * (q.b - q.a);
      dt = 0.25 * (q.b - q.a);
      D = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 420, aciklama: 'Eğri, eşit dt aralıklı noktalar ve küçük üçgen' });
      const adim = (q.b - q.a) / 60;
      Kt = A.kaydir(kay, 'Parçanın başladığı t', { min: q.a, max: q.b, step: adim, val: t }, (v) => {
        t = v;
        if (t + dt > q.b) {
          t = q.b - dt;
          Kt.set(t);
        }
        ciz();
      });
      A.kaydir(kay, 'Parametre adımı dt', { min: adim, max: 0.3 * (q.b - q.a) + 1e-9, step: adim, val: dt }, (v) => {
        dt = v;
        if (t + dt > q.b) {
          t = q.b - dt;
          Kt.set(t);
        }
        ciz();
      });
      ciz();
    }
    function ciz() {
      const q = DL[k];
      const P = q.r(t);
      const [vx, vy] = q.v(t);
      const h = hiz(q, t);
      const Q = [P[0] + vx * dt, P[1] + vy * dt];
      const M = [Q[0], P[1]];
      const L = [egri(q.r, q.a, q.b, 'mavi')];
      for (let i = 0; i <= 10; i++) L.push({ t: 'nokta', p: q.r(q.a + ((q.b - q.a) * i) / 10), r: 3.2, renk: 'mavi' });
      L.push(egri(q.r, t, min(q.b, t + dt), 'kirmizi', { n: 30 }));
      L.push({ t: 'cizgi', p: [P, M], renk: 'yesil' }, { t: 'cizgi', p: [M, Q], renk: 'mor' }, { t: 'cizgi', p: [P, Q], renk: 'turuncu', kesik: true });
      if (abs(vx * dt) > 0.45) L.push({ t: 'etiket', p: [(P[0] + M[0]) / 2, P[1] - (vy > 0 ? 0.12 : -0.12)], ad: 'dx', renk: 'yesil', yon: [0, vy > 0 ? -1 : 1] });
      if (abs(vy * dt) > 0.45) L.push({ t: 'etiket', p: [Q[0], (P[1] + Q[1]) / 2], ad: 'dy', renk: 'mor', yon: [vx < 0 ? -1 : 1, 0] });
      if (h * dt > 0.6) L.push({ t: 'etiket', p: [(P[0] + Q[0]) / 2 + ((vx < 0 ? 1 : -1) * 0.22 * abs(vy)) / h, (P[1] + Q[1]) / 2 + (0.22 * (vy < 0 ? -1 : 1) * abs(vx)) / h], ad: 'dL', renk: 'turuncu', yon: [(vx < 0 ? 1 : -1) * abs(vy), (vy < 0 ? -1 : 1) * abs(vx)] });
      L.push({ t: 'nokta', p: P, renk: 'kirmizi', r: 4.5 });
      D.ciz(L);
      const yay = orta((s) => hiz(q, s), t, t + dt, 400);
      const f = abs(yay - h * dt);
      sag.innerHTML =
        `<p>Mavi noktalar eşit zaman aralıklarıyla kondu. ${q.n}</p>` +
        tablo([
          [`dx = x′(t)·dt = (${q.vy[0]})·dt`, say(vx * dt, 3)],
          [`dy = y′(t)·dt = (${q.vy[1]})·dt`, say(vy * dt, 3)],
          [m('hız ‖~r′(t)‖'), say(h, 3)],
          ['dL = hız · dt', say(h * dt, 3), 1],
          ['kırmızı yayın gerçek boyu', say(yay, 3)],
        ]) +
        `<p class="ak-not">${h < 1e-9 ? 'Burada hız 0. Teğetle yapılan tahmin 0 veriyor, ama nokta hemen hızlanıyor. dt’yi küçült: gerçek yay da sıfıra çok hızlı iniyor.' : f < 0.0015 ? 'Hız bu parçada sabit ya da dt çok küçük: iki sayı aynı.' : `Turuncu düz parça ile kırmızı yay arasında ${say(f, 3)} fark var. <b>dt’yi küçült</b>: fark dt’den çok daha hızlı kaybolur. Bu yüzden limitte dL = ‖r′‖ dt tam doğrudur.`}</p>`;
    }
    kur();
  };

  // ================================================================ 3) lemniskat çözüm oynatıcısı
  const lem = (t) => {
    const r = 2 * sqrt(max(0, cos(2 * t)));
    return [r * cos(t), r * sin(t)];
  };
  const LEM = {
    r: (t) => 2 * sqrt(max(0, cos(2 * t))),
    dL: (t) => 2 / sqrt(cos(2 * t)),
    f: (t) => 2 * cos(2 * t) * sin(2 * t),
    pay: (t) => 4 * sin(2 * t) * sqrt(max(0, cos(2 * t))),
    S: (t) => (4 / 3) * (1 - Math.pow(max(0, cos(2 * t)), 1.5)),
  };
  const u = (a) => `<sup>${a}</sup>`;
  const LADIM = [
    ['r² = 4cos 2θ, &nbsp; I = ∫<sub>C</sub> xy dL', 'soru'],
    ['cos 2θ ≥ 0 &nbsp;⇒&nbsp; 0 ≤ θ ≤ π/4', 'r² eksi olamaz'],
    ['r = 2√(cos 2θ), &nbsp; r′ = −2sin 2θ / √(cos 2θ)', 'zincir kuralı'],
    ['r² + r′² = 4 / cos 2θ', 'payda eşitle, cos² + sin² = 1'],
    ['dL = 2 / √(cos 2θ) dθ', 'karekök'],
    ['xy = (r²/2) sin 2θ = 2cos 2θ sin 2θ', 'sin 2θ = 2 sin θ cos θ'],
    [`I = ∫<sub>0</sub>${u('π/4')} 4 sin 2θ √(cos 2θ) dθ`, 'çarp, bir kök sadeleşir'],
    [`I = ∫<sub>1</sub>${u('0')} 4√u (−du/2) = 2 ∫<sub>0</sub>${u('1')} √u du`, 'u = cos 2θ, eksi sınırları çevirir'],
    ['I = 2 · (2/3) = 4/3', `√u’nun ilkeli (2/3)u${u('3/2')}`],
  ];
  const LKARE = [
    [1, '<b>Soru.</b> Eğri yatık sekiz. Bize yalnız birinci bölgedeki parçası lazım: x ve y artı. İlerlemek için › düğmesine bas.', 'tam'],
    [1, '<b>Birinci bölge.</b> İlk akla gelen 0 ≤ θ ≤ π/2. Taralı bölgenin tamamında eğri var mı? Üst yarısı boş.', 'bolge'],
    [2, '<b>r² eksi olamaz.</b> θ, π/4’ü geçince 2θ, π/2’yi geçer ve cos 2θ eksi olur. Kırmızı bölgede eğri <b>yoktur</b>. Üst sınır π/4.', 'sinir'],
    [3, '<b>r ve türevi.</b> Karekökü üs gibi yaz: 2(cos 2θ)<sup>1/2</sup>. Dıştan 1/2, içten −2sin 2θ gelir: 2 · 1/2 · (−2) = −2. Eksi işaret, θ arttıkça r’nin <b>azaldığını</b> söyler: ok orijine doğru kısalıyor.', 'r'],
    [4, '<b>Kareleri topla.</b> 4cos 2θ’yı da cos 2θ paydasıyla yaz: 4cos²2θ / cos 2θ. Paylar toplanınca 4(cos² + sin²) = 4 kalır.', 'r'],
    [5, '<b>dL.</b> Eğri burada eşit dθ adımlarıyla bölündü. Parçalar eşit değil: orijine yaklaşırken uzuyorlar, çünkü paydadaki √(cos 2θ) küçülüyor.', 'dl'],
    [6, '<b>f = xy.</b> Taralı dikdörtgenin alanı xy’dir. İki tane r çarpılıyor: (r cos θ)(r sin θ). Defterdeki satırda ikinci r düşmüştü.', 'xy'],
    [7, '<b>Çarp.</b> 2cos 2θ sin 2θ ile 2/√(cos 2θ) çarpılınca cos 2θ / √(cos 2θ) = √(cos 2θ) kalır. Uçtaki sonsuzluk kayboldu.', 'xy'],
    [8, '<b>u = cos 2θ.</b> θ = 0 iken u = 1, θ = π/4 iken u = 0. Sınırlar ters geldi. du = −2sin 2θ dθ’daki eksi, onları düzeltir.', 'dl'],
    [9, '<b>Sonuç 4/3.</b> Denetle: eğrinin boyu yaklaşık 2,62 ve xy en çok 1. Sonuç 0 ile 2,62 arasında olmalı. 1,33 uygun.', 'son'],
  ];
  V.reg.lemniskat = function (host) {
    let el1 = null; // kaydırıcıyla seçilen açı (derece)
    const P = new V.Player(host, {
      stageClass: 'ak-sahne',
      render(f, sure, P) {
        P.stage.innerHTML = '<div class="k18-kg"><div class="k18-ciz"></div><ol class="k1-sat"></ol></div>';
        P.stage.querySelector('ol').innerHTML = LADIM.slice(0, f.kac).map(([a, b], i) => `<li class="${i === f.kac - 1 ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('');
        const D = V.Duzlem(P.stage.querySelector('.k18-ciz'), { x: [-2.3, 2.5], y: [-1.2, 1.9], enCok: 340, aciklama: 'Lemniskat ve birinci bölgedeki parçası' });
        const n = f.ne;
        const L = [];
        const isin = (d, R) => [R * cos(d * RAD), R * sin(d * RAD)];
        const dilim = (a, b, R) => {
          const p = [[0, 0]];
          for (let i = 0; i <= 12; i++) p.push(isin(a + ((b - a) * i) / 12, R));
          return p;
        };
        if (n === 'bolge') L.push({ t: 'cokgen', p: dilim(0, 90, 1.8), renk: 'mavi', donuk: 0.14 });
        if (n === 'sinir') L.push({ t: 'cokgen', p: dilim(0, 45, 1.8), renk: 'yesil', donuk: 0.16 }, { t: 'cokgen', p: dilim(45, 90, 1.8), renk: 'kirmizi', donuk: 0.16 }, { t: 'etiket', p: isin(68, 1.2), ad: 'r² < 0', renk: 'kirmizi' });
        L.push(egri(lem, -PI / 4, PI / 4, 'gri', { kesik: true, ince: true }), egri((t) => lem(t).map((x) => -x), -PI / 4, PI / 4, 'gri', { kesik: true, ince: true }));
        if (n !== 'tam' && n !== 'bolge') L.push({ t: 'cizgi', p: [[0, 0], isin(45, 1.9)], renk: 'gri', kesik: true, ince: true });
        if (n === 'sinir') L.push({ t: 'etiket', p: isin(45, 1.9), ad: 'θ = π/4', renk: 'gri', yon: [1, 0.3] });
        L.push(egri(lem, 0, PI / 4, 'mavi', { n: 120 }));
        const g = el1 != null ? el1 : 24;
        if (el1 != null || n === 'r' || n === 'xy') {
          const t = g * RAD;
          const p = lem(t);
          if (g > 45) L.push({ t: 'cizgi', p: [[0, 0], isin(g, 1.8)], renk: 'kirmizi', kesik: true }, { t: 'etiket', p: isin(g, 1.5), ad: 'nokta yok', renk: 'kirmizi' });
          else {
            if (n === 'xy') L.push({ t: 'cokgen', p: [[0, 0], [p[0], 0], p, [0, p[1]]], renk: 'turuncu', donuk: 0.3 }, { t: 'etiket', p: [p[0] / 2, 0], ad: 'x', renk: 'turuncu', yon: [0, -1] }, { t: 'etiket', p: [0, p[1] / 2], ad: 'y', renk: 'turuncu', yon: [-1, 0] });
            L.push({ t: 'vektor', u: p, renk: 'turuncu', ad: n === 'xy' ? '' : 'r', orta: true }, { t: 'nokta', p, renk: 'kirmizi' });
            L.push({ t: 'aci', u: [1, 0], v: isin(max(1, g), 1), r: 0.5, renk: 'gri', ad: g > 12 ? 'θ' : '' });
          }
        }
        if (n === 'dl') for (let i = 0; i < 9; i++) L.push(egri(lem, (i * PI) / 36, ((i + 1) * PI) / 36, i % 2 ? 'kirmizi' : 'turuncu', { n: 16 }), { t: 'nokta', p: lem((i * PI) / 36), r: 3, renk: 'gri' });
        D.ciz(L);
      },
    });
    P.card.classList.add('ak');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 6000 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const kay = satir(P.ops, 'ak-kaylar k18-tek');
    const acik = A.canli();
    P.ops.append(acik);
    const yaz = (g) => {
      const t = g * RAD;
      acik.innerHTML =
        el1 == null ? '<p class="viz-hint">Açıyı kendin gezdir: r, dL ve xy’nin nasıl değiştiğini gör. 45°’yi geçmeyi de dene.</p>' :
        g > 45 ? `<p><b>θ = ${say(g)}°:</b> cos ${say(2 * g)}° = ${say(cos(2 * t), 3)}. r² = ${say(4 * cos(2 * t), 3)} çıktı. Karesi eksi olan uzaklık yoktur, bu açıda eğri <b>yok</b>.</p>` :
        g === 45 ? '<p><b>θ = 45°:</b> r = 0, eğri orijine vardı. dL’nin paydası 0, ama xy de 0. Çarpımları 4 sin 90° · √0 = <b>0</b>.</p>' :
        `<p><b>θ = ${say(g)}°:</b> r = ${say(LEM.r(t), 3)}, &nbsp; dL = ${say(LEM.dL(t), 3)} dθ, &nbsp; xy = ${say(LEM.f(t), 3)}. &nbsp; 1 radyana düşen pay xy · dL/dθ = <b>${say(LEM.pay(t), 3)}</b>. 0’dan buraya kadar toplanan: <b>${say(LEM.S(t), 3)}</b> (tamamı 4/3 ≈ 1,333).</p>`;
    };
    A.kaydir(kay, 'Açı θ', { min: 0, max: 90, step: 1, val: 24, yaz: (v) => v + '°' }, (v) => {
      el1 = v;
      P.pause();
      P.show(0);
      yaz(v);
    });
    yaz(24);
    P.load(LKARE.map(([kac, msg, ne]) => ({ kac, msg, ne })));
  };

  // ================================================================ 4) aynı eğri, üç yol
  // her yol: a, b sınırlar; p(t) nokta; d(t) = dL/dt; f(t) integrand; h: hüküm (iyi, orta, ko)
  const lemY = (x) => sqrt(max(0, -x * x - 2 + 2 * sqrt(1 + 2 * x * x)));
  const YOL = {
    cember: {
      ad: 'Yarım çember', soru: 'x² + y² = 4 (y ≥ 0), &nbsp; f = y', V: 8, vy: '8', x: [-2.7, 2.7], y: [-0.6, 2.7],
      par: { h: 'iyi', har: 't', a: 0, b: PI, s: ['0', 'π'], p: (t) => [2 * cos(t), 2 * sin(t)], d: () => 2, f: (t) => 2 * sin(t), den: 'x = 2cos t, y = 2sin t', dl: 'dL = 2 dt', ic: '2sin t · 2 dt', n: 'Norm sabit. Parçalar eşit, integral bir satırda biter.' },
      kar: { h: 'orta', har: 'x', a: -2, b: 2, s: ['−2', '2'], p: (x) => [x, sqrt(max(0, 4 - x * x))], d: (x) => 2 / sqrt(4 - x * x), f: (x) => sqrt(max(0, 4 - x * x)), den: 'y = √(4 − x²)', dl: 'dL = 2/√(4 − x²) dx', ic: '√(4 − x²) · 2/√(4 − x²) dx = 2 dx', n: 'Uçlarda eğri dikleşiyor: aynı dx’e çok uzun dL düşüyor, x = ±2’de payda 0. Bu soruda f = y ile şans eseri sadeleşti. Başka f’de zor kalırdı.' },
      kut: { h: 'iyi', har: 'θ', a: 0, b: PI, s: ['0', 'π'], p: (t) => [2 * cos(t), 2 * sin(t)], d: () => 2, f: (t) => 2 * sin(t), den: 'r = 2, r′ = 0', dl: 'dL = √(2² + 0²) dθ = 2 dθ', ic: '2sin θ · 2 dθ', n: 'r sabit olduğu için parametrik yolun aynısı. Merkez orijinde değilse r artık sabit olmaz.' },
    },
    parabol: {
      ad: 'Parabol', soru: 'y = x² (0 ≤ x ≤ 1), &nbsp; f = 2x', V: (5 * sqrt(5) - 1) / 6, vy: '(5√5 − 1)/6 ≈ 1,697', x: [-0.35, 1.6], y: [-0.25, 1.25],
      par: { h: 'iyi', har: 't', a: 0, b: 1, s: ['0', '1'], p: (t) => [t, t * t], d: (t) => sqrt(1 + 4 * t * t), f: (t) => 2 * t, den: 'x = t, y = t²', dl: 'dL = √(1 + 4t²) dt', ic: '2t · √(1 + 4t²) dt', n: 'x = t almak kartezyen yolun aynısıdır. Yalnız harf değişti.' },
      kar: { h: 'iyi', har: 'x', a: 0, b: 1, s: ['0', '1'], p: (t) => [t, t * t], d: (t) => sqrt(1 + 4 * t * t), f: (t) => 2 * t, den: 'g(x) = x², g′(x) = 2x', dl: 'dL = √(1 + 4x²) dx', ic: '2x · √(1 + 4x²) dx', n: 'Eğri zaten y = g(x). u = 1 + 4x² ile biter. Dik yerlerde dL uzuyor.' },
      kut: { h: 'ko', har: 'θ', a: 0, b: PI / 4, s: ['0', 'π/4'], p: (t) => [Math.tan(t), Math.tan(t) ** 2], d: (t) => hypot(sin(t) / cos(t) ** 2, (1 + sin(t) ** 2) / cos(t) ** 3), f: (t) => 2 * Math.tan(t), den: 'r = sin θ / cos²θ', dl: 'dL = √(r² + r′²) dθ, &nbsp; r′ = (1 + sin²θ)/cos³θ', ic: '2tan θ · √(r² + r′²) dθ', n: 'Doğru ama gereksiz zor. Denklemde x² + y² görünmüyorsa kutupsala geçme.' },
    },
    lem: {
      ad: 'Lemniskat', soru: 'r² = 4cos 2θ, birinci bölge, &nbsp; f = xy', V: 4 / 3, vy: '4/3', x: [-0.4, 2.5], y: [-0.4, 1.3],
      par: { h: 'orta', har: 't', a: 0, b: PI / 2, s: ['0', 'π/2'], p: (t) => [(2 * cos(t)) / (1 + sin(t) ** 2), (2 * sin(t) * cos(t)) / (1 + sin(t) ** 2)], d: (t) => 2 / sqrt(1 + sin(t) ** 2), f: (t) => (4 * cos(t) ** 2 * sin(t)) / (1 + sin(t) ** 2) ** 2, den: 'x = 2cos t/(1 + sin²t), y = 2sin t cos t/(1 + sin²t)', dl: 'dL = 2/√(1 + sin²t) dt', ic: 'xy · 2/√(1 + sin²t) dt', n: 'Böyle bir parametre var, ama sınavda kimse ezberden yazamaz.' },
      kar: { h: 'ko', har: 'x', a: 0, b: 2, s: ['0', '2'], p: (x) => [x, lemY(x)], d: (x) => { const h = 1e-6; const e = min(x + h, 2 - 1e-12); const b = max(0, x - h); return hypot(1, (lemY(e) - lemY(b)) / (e - b)); }, f: (x) => x * lemY(x), den: 'y = √(2√(1 + 2x²) − x² − 2)', dl: 'dL = √(1 + y′²) dx', ic: 'x·y·√(1 + y′²) dx', n: 'y’yi yalnız bırakmak iç içe kök veriyor. Türevi daha da kötü. Bu yol terk edilir.' },
      kut: { h: 'iyi', har: 'θ', a: 0, b: PI / 4, s: ['0', 'π/4'], p: lem, d: LEM.dL, f: LEM.f, den: 'r = 2√(cos 2θ)', dl: 'dL = 2/√(cos 2θ) dθ', ic: '4 sin 2θ √(cos 2θ) dθ', n: 'Eğri r ile verilmiş, kökün içi tek terime iniyor. Doğal yol budur.' },
    },
    dik: {
      ad: 'Dikey doğru', soru: '(2, 0)’dan (2, 3)’e, &nbsp; f = xy', V: 9, vy: '9', x: [-0.7, 4.2], y: [-0.6, 3.5],
      par: { h: 'iyi', har: 't', a: 0, b: 3, s: ['0', '3'], p: (t) => [2, t], d: () => 1, f: (t) => 2 * t, den: 'x = 2, y = t', dl: 'dL = √(0² + 1²) dt = dt', ic: '2t dt', n: 'Doğru parçasında parametrik yol her zaman çalışır.' },
      kar: { h: 'ko', yok: 1, den: 'y = g(x) yazılamaz', n: 'x hep 2. Tek x’e bütün y’ler karşılık geliyor, bu bir fonksiyon değil. dx = 0 olduğundan formül çöker. Çare: x = h(y) = 2 yaz, dL = √(0² + 1²) dy.' },
      kut: { h: 'orta', har: 'θ', a: 0, b: atan(1.5), s: ['0', 'arctan(3/2)'], p: (t) => [2, 2 * Math.tan(t)], d: (t) => 2 / cos(t) ** 2, f: (t) => 4 * Math.tan(t), den: 'r = 2/cos θ, r′ = 2sin θ/cos²θ', dl: 'dL = 2/cos²θ dθ', ic: '4tan θ · 2/cos²θ dθ', n: 'Çalışıyor, ama düz bir çizgi için fazla uzun. Sınırda arctan çıktı.' },
    },
  };
  const YAD = { par: 'Parametrik', kar: 'Kartezyen', kut: 'Kutupsal' };
  const HUK = { iyi: 'Kolay yol', orta: 'Olur, ama uğraştırır', ko: 'Bu yolu seçme' };
  V.reg.ucYol = function (host) {
    const c = A.kart(host, 'Aynı eğri, üç yol');
    let e = 'cember';
    let y = 'par';
    let D;
    secici(c, 'Eğri', Object.entries(YOL).map(([b, q]) => [b, q.ad]), e, (b) => {
      e = b;
      kur();
    });
    secici(c, 'Yol', Object.entries(YAD), y, (b) => {
      y = b;
      ciz();
    });
    const [sol, sag] = iki(c);
    function kur() {
      const q = YOL[e];
      sol.innerHTML = '';
      D = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 380, aciklama: 'Eğri ve seçilen değişkenin eşit adımları' });
      ciz();
    }
    function ciz() {
      const q = YOL[e];
      const w = q[y];
      const L = [];
      if (w.yok) {
        const t = q.par;
        L.push(egri(t.p, t.a, t.b, 'kirmizi'), { t: 'cizgi', p: [[2, -0.6], [2, 3.5]], renk: 'gri', kesik: true, ince: true }, { t: 'etiket', p: [2, 1.6], ad: 'x hep 2', renk: 'kirmizi', yon: [1, 0] });
      } else {
        const N = 10;
        const boy = [];
        for (let i = 0; i <= N; i++) {
          const p = w.p(w.a + ((w.b - w.a) * i) / N);
          if (y === 'kar') L.push({ t: 'cizgi', p: [[p[0], 0], p], renk: 'gri', kesik: true, ince: true });
          if (y === 'kut') L.push({ t: 'cizgi', p: [[0, 0], p], renk: 'gri', kesik: true, ince: true });
          if (i < N) {
            const a = w.a + ((w.b - w.a) * i) / N;
            const b = w.a + ((w.b - w.a) * (i + 1)) / N;
            L.push(egri(w.p, a, b, i % 2 ? 'turuncu' : 'mavi', { n: 30 }));
            let s = 0;
            for (let j = 0; j < 60; j++) {
              const [u1, v1] = w.p(a + ((b - a) * j) / 60);
              const [u2, v2] = w.p(a + ((b - a) * (j + 1)) / 60);
              s += hypot(u2 - u1, v2 - v1);
            }
            boy.push(s);
          }
          L.push({ t: 'nokta', p, r: 3, renk: 'gri' });
        }
        w.oran = max(...boy) / min(...boy);
      }
      D.ciz(L);
      sag.innerHTML =
        `<p class="ak-h">${q.soru}</p><p class="ak-hukum ${w.h}">${YAD[y]}: ${HUK[w.h]}</p>` +
        `<ol class="k18-ad"><li><span>Eğri</span><b>${w.den}</b></li>` +
        (w.yok ? '' : `<li><span>Yay elemanı</span><b>${w.dl}</b></li><li><span>İntegralin içi</span><b>${w.ic}</b></li><li><span>Sınırlar</span><b>${w.har}: ${w.s[0]} ile ${w.s[1]} arası</b></li><li><span>Sonuç</span><b>${q.vy}</b></li>`) +
        `</ol><p>${w.n}</p>` +
        (w.yok ? '' : `<p class="ak-not">Şekilde ${w.har} on eşit adıma bölündü. ${w.oran < 1.02 ? 'Yay parçaları da eşit çıktı: norm sabit.' : `En uzun yay parçası en kısanın <b>${say(w.oran, 1)} katı</b>. Bu eşitsizliği düzelten çarpan, dL’deki köktür.`}</p>`);
    }
    kur();
  };

  // ================================================================ 5) parçalı eğri: C1 ∪ C2
  const F1 = (t) => (sqrt((1 + 4 * t * t) ** 3) * (6 * t * t - 1) + 1) / 120; // ∫ t³√(1+4t²)
  const L1 = (t) => (t * sqrt(1 + 4 * t * t)) / 2 + Math.asinh(2 * t) / 4;
  V.reg.parcaliEgri = function (host) {
    const c = A.kart(host, 'İki parçalı eğri boyunca toplama');
    let s = 1;
    let var1 = 'tk';
    secici(c, 'İkinci parçanın yazımı', [['tk', 'C₂ = i + j + t k'], ['k', 'C₂ = i + j + k (tahtadaki)']], var1, (k) => {
      var1 = k;
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 1.25, merkez: [0.4, 0.55, 0.42], eksen: [1, 1, 1], oran: 0.8, enCok: 360, bakis: [38, 20], aciklama: 'Yerdeki parabol parçası ve dikey doğru parçası' });
    const gr = el('div');
    sol.append(gr);
    const kay = satir(c, 'ak-kaylar k18-tek');
    A.kaydir(kay, 'Eğri üzerinde ilerle', { min: 0, max: 2, step: 0.02, val: s, yaz: (v) => (v <= 1 ? 'C₁, t = ' + say(v) : 'C₂, t = ' + say(v - 1)) }, (v) => {
      s = v;
      ciz();
    });
    function grafik(yol, tek) {
      const [W, H, sl, ab] = [380, 170, 34, 26];
      const top1 = L1(1) + 1;
      const X = (x) => sl + ((W - sl - 26) * x) / top1;
      const Y = (v) => H - ab - ((H - ab - 24) * v) / 2;
      const nk = [];
      for (let i = 0; i <= 40; i++) nk.push([L1(i / 40), (i / 40) ** 3, i / 40]);
      const cizgi = (p) => 'M' + p.map(([x, v]) => `${f1(X(x))},${f1(Y(v))}`).join('L');
      const t1 = min(1, s);
      const dol = nk.filter((p) => p[2] < t1).concat([[L1(t1), t1 ** 3]]);
      if (s > 1 && !tek) dol.push([L1(1) + s - 1, s]);
      const son = dol[dol.length - 1];
      return `<svg class="k18-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="f değerinin gidilen yola göre grafiği, boyalı alan şimdiye kadarki integral">` +
        `<g class="r-turuncu"><path class="dl" d="${cizgi(dol)}L${f1(X(son[0]))},${f1(Y(0))}L${f1(X(0))},${f1(Y(0))}Z"/></g>` +
        `<path class="ek" d="M${sl},12V${H - ab}H${W - 6}"/><g class="r-mavi"><path class="ck" d="${cizgi(nk)}"/></g>` +
        (tek ? '' : `<g class="r-yesil"><path class="ck" d="${cizgi([[L1(1), 1], [top1, 2]])}"/></g>`) +
        `<path class="ek kes" d="M${f1(X(L1(1)))},${H - ab}V20"/><g class="r-kirmizi"><circle class="nk" r="5" cx="${f1(X(son[0]))}" cy="${f1(Y(son[1]))}"/></g>` +
        `<text x="${sl + 7}" y="16">f</text><text x="${W - 4}" y="${H - 8}" text-anchor="end">gidilen yol</text><text x="${f1(X(L1(1) / 2))}" y="${H - 8}" text-anchor="middle">C₁</text><text x="${f1(X(L1(1) + 0.35))}" y="${H - 8}" text-anchor="middle">C₂</text>` +
        [1, 2].map((v) => `<text x="${sl - 8}" y="${f1(Y(v) + 4)}" text-anchor="end">${v}</text>`).join('') + '</svg>';
    }
    function ciz() {
      const tek = var1 === 'k';
      const p1 = (t) => [t, t * t, 0];
      const ilk = s <= 1;
      const t = ilk ? s : s - 1;
      const P = ilk ? p1(t) : [1, 1, tek ? 1 : t];
      const L = [egri(p1, 0, 1, 'mavi'), { t: 'etiket', p: p1(0.55), ad: 'C₁', renk: 'mavi' }];
      if (tek) L.push({ t: 'nokta', p: [1, 1, 1], renk: 'yesil', ad: 'C₂: tek nokta', r: 6 }, { t: 'cizgi', p: [[1, 1, 0], [1, 1, 1]], renk: 'gri', kesik: true, ince: true });
      else L.push({ t: 'cizgi', p: [[1, 1, 0], [1, 1, 1]], renk: 'yesil' }, { t: 'etiket', p: [1, 1, 0.6], ad: 'C₂', renk: 'yesil', yon: [1, 0] });
      L.push({ t: 'nokta', p: P, renk: 'kirmizi', r: 5.5 });
      S.ciz(L);
      gr.innerHTML = grafik(0, tek);
      const i1 = F1(min(1, s));
      const i2 = ilk || tek ? 0 : t + (t * t) / 2;
      const f = ilk ? t ** 3 : tek ? 2 : 1 + t;
      sag.innerHTML =
        (ilk
          ? `<p>Şu an <b>C₁</b> üzerindesin: x = t, y = t², z = 0. Yol yerde kıvrılıyor.</p>`
          : tek
            ? `<p>Tahtadaki yazımla <b>C₂</b>: x = 1, y = 1, z = 1. t değişse de nokta <b>kıpırdamıyor</b>. ${'r′ sıfır vektörü'}, dL = 0. Üstelik C₁ (1, 1, 0)’da bitiyor, bu nokta ona bağlı bile değil.</p>`
            : `<p>Köşeyi döndün, <b>C₂</b> üzerindesin: x = 1, y = 1, z = t. Yol dimdik yukarı.</p>`) +
        tablo([
          ['nokta', A.vek(P)],
          ['f = (x + z)·y', say(f, 3)],
          ['dL', ilk ? `√(1 + 4t²) dt = ${say(sqrt(1 + 4 * t * t), 3)} dt` : tek ? '0' : '1 dt'],
          ['C₁’den toplanan', say(i1, 3)],
          ['C₂’den toplanan', say(i2, 3)],
          ['şimdiye kadar toplam', say(i1 + i2, 3), 1],
        ]) +
        `<p class="ak-not">${s >= 2 ? (tek ? 'Bu yazımla sonuç yalnız I₁ = (25√5 + 1)/120 ≈ 0,474 olur.' : 'Bitti: (25√5 + 1)/120 + 3/2 = (25√5 + 181)/120 ≈ 1,974.') : 'Grafikteki boyalı alan, şimdiye kadar toplanan integraldir. Kesik çizgi köşenin yeri: orada kural değişir, bu yüzden integral ikiye ayrılır.'}</p>`;
    }
    ciz();
  };

  // ================================================================ 6) telin ağırlık merkezi
  const YOG = {
    sabit: { ad: 'δ = 1 (homojen)', d: () => 1, mak: 180 },
    y: { ad: 'δ = y', d: (x, y) => y, mak: 90 },
    x: { ad: 'δ = 2 + x', d: (x) => 2 + x, mak: 180 },
  };
  function telHesap(k, al) {
    const q = YOG[k];
    const b = al * RAD;
    const g = (f) => orta((t) => { const x = 2 * sin(t); const y = 2 * cos(t); return f(x, y) * max(0, q.d(x, y)) * 2; }, -b, b, 2000);
    const M = g(() => 1);
    return { L: 4 * b, m: M, x: g((x) => x) / M, y: g((x, y) => y) / M, I0: g((x, y) => x * x + y * y) };
  }
  V.reg.telDenge = function (host) {
    const c = A.kart(host, 'Çember yayı biçimindeki telin ağırlık merkezi');
    let k = 'sabit';
    let al = 90;
    let not = '';
    let K;
    secici(c, 'Yoğunluk', Object.entries(YOG).map(([a, q]) => [a, q.ad]), k, (a) => {
      k = a;
      not = '';
      if (al > YOG[k].mak) {
        al = 90;
        K.set(al);
        not = 'δ = y, y < 0 olan yerde eksi çıkar. Eksi yoğunluk olamaz, bu yüzden tel yarım çembere kısaltıldı. ';
      }
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-2.9, 2.9], y: [-2.5, 2.7], enCok: 400, aciklama: 'Tel ve ağırlık merkezi' });
    const kay = satir(c, 'ak-kaylar k18-tek');
    K = A.kaydir(kay, 'Telin açıklığı (tepeden iki yana)', { min: 10, max: 180, step: 5, val: al, yaz: (v) => v + '° + ' + v + '°' }, (v) => {
      al = v;
      not = '';
      if (al > YOG[k].mak) {
        al = YOG[k].mak;
        K.set(al);
        not = 'δ = y yalnız y ≥ 0 iken anlamlı, daha fazla açılamaz. ';
      }
      ciz();
    });
    function ciz() {
      const q = YOG[k];
      const h = telHesap(k, al);
      const b = al * RAD;
      const p = (t) => [2 * sin(t), 2 * cos(t)];
      const L = [egri(p, -b, b, 'mavi', { ince: true })];
      const n = max(6, round(al / 3.5));
      for (let i = 0; i <= n; i++) {
        const w = p(-b + (2 * b * i) / n);
        L.push({ t: 'nokta', p: w, renk: 'mavi', r: 0.8 + 1.9 * max(0, q.d(...w)) });
      }
      L.push({ t: 'cizgi', p: [[0, 0], [h.x, h.y]], renk: 'gri', kesik: true, ince: true }, { t: 'nokta', p: [h.x, h.y], renk: 'kirmizi', r: 7, ad: 'G' });
      D.ciz(L);
      const uz = hypot(h.x, h.y);
      const y = {
        sabit: al === 180 ? 'Halka kapandı. Her parçanın tam karşısında bir eşi var, G <b>merkezde</b>.' : al === 90 ? 'Yarım çember: ȳ = 2a/π = 4/π ≈ 1,273 (Ek 6). G telin üstünde değil, içindeki boşlukta.' : al < 30 ? 'Kısa yay neredeyse düz. G tele çok yakın.' : 'Tel büküldükçe uçlar aşağı iner ve G’yi merkeze doğru çeker.',
        y: al === 90 ? 'Bu, İkiz 18.2 ve Ek 7’deki tel: m = 8, ȳ = π/2 ≈ 1,571. Tepe ağır olduğu için G homojen teldekinden (1,273) <b>yukarıda</b>.' : 'Yukarıdaki parçalar daha ağır, G’yi yukarı çekiyorlar.',
        x: al === 180 ? 'Halka kapalı, ama sağ taraf daha ağır. G merkezde değil, <b>sağa</b> kaydı. Şekil simetrik olsa da yoğunluk simetrik değilse x̄ = 0 diyemezsin.' : 'Şekil y eksenine göre simetrik, yoğunluk değil. G ağır tarafa, <b>sağa</b> kaydı.',
      }[k];
      sag.innerHTML =
        `<p>${not}${y}</p>` +
        tablo([
          ['boy L = 2 · (toplam açı)', say(h.L, 3)],
          ['kütle m = ∫ δ dL', say(h.m, 3)],
          ['x̄ = (1/m) ∫ x δ dL', say(h.x, 3)],
          ['ȳ = (1/m) ∫ y δ dL', say(h.y, 3)],
          ['I₀ = ∫ (x² + y²) δ dL', say(h.I0, 3), 1],
        ]) +
        `<p class="ak-not">G’nin merkeze uzaklığı ${say(uz, 2)}, telinki her yerde 2. I₀ ise hep <b>4m</b>: bütün parçalar orijine 2 uzaklıkta, yoğunluk nasıl dağılırsa dağılsın.</p>`;
    }
    ciz();
  };

  V.k18 = { PERDE, serit, perdeTop, DL, hiz, LEM, YOL, orta, F1, L1, telHesap };
})();

/* Konu 19 arayüzleri: alanOku, kutuDeney, rotDet, potansiyel, isIzle, ikiYol, helisIs */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say, m, vek, par, kat, top, nok, boy } = A;
  const PI = Math.PI;
  const { sin, cos, hypot, abs, min, max, round } = Math;
  const f1 = (x) => (+x).toFixed(1);
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'viz-row ak-sat k19-seg'), ad, l, ilk, fn);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const isr = (x) => (x > 1e-9 ? 'ar' : x < -1e-9 ? 'ek' : '');
  const arti = (x, n) => (x > 1e-9 ? '+' : '') + say(x, n);
  const tablo = (s) => `<table class="k19-tab"><tbody>${s.map(([a, b, v, k]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td class="${k || ''}">${b}</td></tr>`).join('')}</tbody></table>`;
  const lejant = (c, l) => {
    const d = el('div', 'k19-lej', l.map(([r, t]) => `<span class="r-${r}">${t}</span>`).join(''));
    c.append(d);
  };
  // Simpson: integral ve ara toplamlar
  const topla = (f, a, b, n) => {
    const N = n || 400;
    const h = (b - a) / N;
    if (!h) return 0;
    let t = f(a) + f(b);
    for (let i = 1; i < N; i++) t += f(a + i * h) * (i % 2 ? 4 : 2);
    return (t * h) / 3;
  };
  const oklar = (F, x, y, k, adim) => {
    const L = [];
    for (let i = Math.ceil(x[0] + 0.3); i <= x[1] - 0.3; i += adim || 1)
      for (let j = Math.ceil(y[0] + 0.3); j <= y[1] - 0.3; j += adim || 1) {
        const u = kat(k, F(i, j));
        if (boy(u) > 0.02) L.push({ t: 'vektor', a: [i, j], u, renk: 'gri', ince: true });
      }
    return L;
  };
  // f'nin grafiği; t'ye kadar taralı, artı yeşil, eksi kırmızı
  function grafik(f, a, b, t, ad, uc) {
    const W = 340;
    const H = 150;
    const N = 120;
    const v = [];
    for (let i = 0; i <= N; i++) v.push(f(a + ((b - a) * i) / N));
    let lo = min(0, ...v);
    let hi = max(0, ...v);
    const p = (hi - lo || 1) * 0.12;
    lo -= p;
    hi += p;
    const X = (s) => 14 + ((W - 28) * (s - a)) / (b - a || 1);
    const Y = (y) => 22 + ((H - 44) * (hi - y)) / (hi - lo);
    const bolum = (s) => {
      const n = 100;
      let q = `M${f1(X(a))},${f1(Y(0))}`;
      for (let i = 0; i <= n; i++) {
        const w = a + ((t - a) * i) / n;
        q += `L${f1(X(w))},${f1(Y(s > 0 ? max(0, f(w)) : min(0, f(w))))}`;
      }
      return q + `L${f1(X(t))},${f1(Y(0))}Z`;
    };
    return (
      `<svg class="k19-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${V.esc(ad)} grafiği">` +
      `<path class="dl r-yesil" d="${bolum(1)}"/><path class="dl r-kirmizi" d="${bolum(-1)}"/>` +
      `<path class="ek" d="M8,${f1(Y(0))}H${W - 8}"/><path class="ck" d="M${v.map((y, i) => f1(X(a + ((b - a) * i) / N)) + ',' + f1(Y(y))).join('L')}"/>` +
      `<circle class="nk" cx="${f1(X(t))}" cy="${f1(Y(f(t)))}" r="4.5"/>` +
      `<text x="14" y="14">${V.esc(ad)}</text><text x="14" y="${H - 5}">t = ${uc[0]}</text><text x="${W - 14}" y="${H - 5}" text-anchor="end">t = ${uc[1]}</text></svg>`
    );
  }
  // t kaydırıcısını yürüten düğme
  function yurut(ust, oku, yaz, a, b, sn) {
    let id = 0;
    let bek = 0;
    const dur = () => {
      cancelAnimationFrame(id);
      clearTimeout(bek);
      id = bek = 0;
      d.textContent = 'Yolu yürüt';
    };
    const d = A.dugme(ust, 'Yolu yürüt', () => {
      if (id || bek) return dur();
      let t = oku() >= b() - 1e-9 ? a() : oku();
      yaz(t);
      d.textContent = 'Durdur';
      if (A.azalt()) {
        const adim = () => {
          t = min(b(), t + (b() - a()) / 8);
          yaz(t);
          if (t < b() - 1e-9 && d.isConnected) bek = setTimeout(adim, 900);
          else dur();
        };
        bek = setTimeout(adim, 900);
        return;
      }
      let eski = performance.now();
      const adim = (z) => {
        t = min(b(), t + (max(0, z - eski) * (b() - a())) / (1000 * sn));
        eski = max(eski, z);
        yaz(t);
        if (t < b() - 1e-9 && d.isConnected) id = requestAnimationFrame(adim);
        else dur();
      };
      id = requestAnimationFrame(adim);
    }, 'primary');
    return dur;
  }

  // ================================================================ düzlem alanları
  const ALAN = {
    girdap: { ad: 'Girdap', F: (x, y) => [-y, x], P: '−y', Q: 'x', div: () => 0, rot: () => 2, dy: 'P<sub>x</sub> + Q<sub>y</sub> = 0 + 0', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 1 − (−1)' },
    kaynak: { ad: 'Kaynak', F: (x, y) => [x, y], P: 'x', Q: 'y', div: () => 2, rot: () => 0, dy: 'P<sub>x</sub> + Q<sub>y</sub> = 1 + 1', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 0 − 0' },
    kuyu: { ad: 'Kuyu', F: (x, y) => [-x, -y], P: '−x', Q: '−y', div: () => -2, rot: () => 0, dy: 'P<sub>x</sub> + Q<sub>y</sub> = −1 + (−1)', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 0 − 0' },
    kayma: { ad: 'Kayma', F: (x, y) => [y, 0], P: 'y', Q: '0', div: () => 0, rot: () => -1, dy: 'P<sub>x</sub> + Q<sub>y</sub> = 0 + 0', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 0 − 1' },
    ek2: { ad: 'Ek 2: x² i + y j', F: (x, y) => [x * x, y], P: 'x²', Q: 'y', div: (x) => 2 * x + 1, rot: () => 0, dy: 'P<sub>x</sub> + Q<sub>y</sub> = 2x + 1', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 0 − 0' },
    duz: { ad: 'Düzgün akış', F: () => [2, 1], P: '2', Q: '1', div: () => 0, rot: () => 0, dy: 'P<sub>x</sub> + Q<sub>y</sub> = 0 + 0', ry: 'Q<sub>x</sub> − P<sub>y</sub> = 0 − 0' },
  };
  const yerine = (s, x, y) => (s === 'x²' ? `${par(x)}² = ${say(x * x)}` : s === '−x' ? (x < 0 ? `−${par(x)} = ` : '') + say(-x) : s === '−y' ? (y < 0 ? `−${par(y)} = ` : '') + say(-y) : s === 'x' ? say(x) : s === 'y' ? say(y) : s);

  // ================================================================ 1) alan çizimi: noktayı gezdir
  V.reg.alanOku = function (host) {
    const c = A.kart(host, 'Vektör alanında bir noktanın oku');
    let k = 'girdap';
    const s = [2, 1];
    secici(c, 'Vektör alanı', ['girdap', 'kaynak', 'kuyu', 'kayma', 'duz'].map((b) => [b, ALAN[b].ad]), k, (b) => {
      k = b;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-4.6, 4.6], y: [-4.4, 4.4], enCok: 460, aciklama: 'Vektör alanının okları' });
    const kay = satir(c, 'ak-kaylar');
    const K = ['x', 'y'].map((ad, i) =>
      A.kaydir(kay, 'Noktanın ' + ad + ' koordinatı', { min: -2, max: 2, step: 0.5, val: s[i] }, (v) => {
        s[i] = v;
        ciz();
      })
    );
    const tut = (p) => {
      const q = p.map((v) => max(-2, min(2, round(v * 2) / 2)));
      if (q[0] === s[0] && q[1] === s[1]) return;
      q.forEach((v, i) => {
        s[i] = v;
        K[i].set(v);
      });
      ciz();
    };
    function ciz() {
      const q = ALAN[k];
      const [x, y] = s;
      const u = q.F(x, y);
      const uz = boy(u);
      const O = k === 'duz' ? 0.35 : 0.3;
      D.ciz([
        ...oklar(q.F, [-4.4, 4.4], [-4.4, 4.4], O),
        k === 'girdap' || k === 'kaynak' || k === 'kuyu' ? (boy(s) ? { t: 'egri', f: (a) => [boy(s) * cos(a), boy(s) * sin(a)], s: [0, 2 * PI], n: 90, renk: 'turuncu', kesik: true, ince: true } : null) : null,
        uz ? { t: 'vektor', a: s, u, renk: 'mavi', ad: '~F' } : null,
        { t: 'nokta', p: s, renk: 'kirmizi', r: 5 },
        { t: 'vektor', a: s, u: [0, 0], renk: 'kirmizi', tut },
      ]);
      D.aciklama(`${q.ad} alanı; ${vek(s)} noktasında ok ${vek(u)}`);
      const not = {
        girdap: uz ? `Ok, orijinden noktaya giden doğruya diktir: (${say(x)})·(${say(u[0])}) + (${say(y)})·(${say(u[1])}) = 0. Bu yüzden kesik çembere teğet durur. Boyu, orijine uzaklığa eşit: ${say(uz)}.` : '',
        kaynak: uz ? `Ok, noktanın konum vektörünün aynısı: orijinden dışarı bakar. Uzaklaştıkça uzar.` : '',
        kuyu: uz ? `Ok, konum vektörünün tersi: orijine doğru bakar. Uzakta daha güçlü çeker.` : '',
        kayma: uz ? `Bütün oklar yatay. ${y > 0 ? 'y artı: sağa.' : 'y eksi: sola.'} x’i değiştir: ok hiç değişmiyor, çünkü formülde x yok.` : 'y = 0 doğrusu üzerinde su duruyor. Yukarı çık: ok sağa uzar. Aşağı in: sola uzar.',
        duz: 'Formülde x de y de yok. Noktayı nereye götürürsen götür ok aynı kalır: sabit alan.',
      }[k];
      sag.innerHTML =
        `<p class="ak-h">${m('~F(x, y)')} = (${q.P}) ${m('~i')} + (${q.Q}) ${m('~j')}</p>` +
        tablo([
          ['nokta (x, y)', vek(s)],
          [`P = ${q.P}`, yerine(q.P, x, y)],
          [`Q = ${q.Q}`, yerine(q.Q, x, y)],
          [m('ok ~F'), vek(u), 1],
          [m('boyu ‖~F‖'), say(uz)],
        ]) +
        `<p>${uz ? `Noktadan başla: ${u[0] ? `${say(abs(u[0]))} ${u[0] > 0 ? 'sağa' : 'sola'}` : 'yatayda hiç'}, ${u[1] ? `${say(abs(u[1]))} ${u[1] > 0 ? 'yukarı' : 'aşağı'}` : 'dikeyde hiç'}.` : 'İki bileşen de 0: bu noktada ok yok.'}</p>` +
        `<p class="ak-not">${not || 'Orijinde alan sıfır. Noktayı kaydır, okun nasıl çıktığına bak.'}</p>`;
    }
    ciz();
    c.append(el('p', 'viz-hint', `Kırmızı noktayı sürükleyebilir ya da kaydırıcıları kullanabilirsin. Mavi ok gerçek boyundadır, karelerden sayabilirsin. Gri oklar sığsın diye aynı oranda kısaltıldı.`));
  };

  // ================================================================ 2) kutu deneyi: net çıkış ve bir tur
  // kenarlar: sağ, üst, sol, alt. akış = dışa doğru, tur = saat yönünün tersine
  function kutuHesap(q, mx, my, h) {
    const [x0, x1, y0, y1] = [mx - h / 2, mx + h / 2, my - h / 2, my + h / 2];
    const I = (f, a, b) => topla(f, a, b, 40);
    return {
      akis: [I((y) => q.F(x1, y)[0], y0, y1), I((x) => q.F(x, y1)[1], x0, x1), -I((y) => q.F(x0, y)[0], y0, y1), -I((x) => q.F(x, y0)[1], x0, x1)],
      tur: [I((y) => q.F(x1, y)[1], y0, y1), -I((x) => q.F(x, y1)[0], x0, x1), -I((y) => q.F(x0, y)[1], y0, y1), I((x) => q.F(x, y0)[0], x0, x1)],
      k: [x0, x1, y0, y1],
    };
  }
  V.reg.kutuDeney = function (host) {
    const c = A.kart(host, 'Kutu deneyi: diverjans ve rotasyonel');
    let k = 'kaynak';
    let kip = 'akis';
    const s = { x: 1.5, y: 1.5, h: 1 };
    secici(c, 'Vektör alanı', Object.entries(ALAN).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      ciz();
    });
    secici(c, 'Ne ölçülsün?', [['akis', 'Çıkan − giren (diverjans)'], ['tur', 'Çevrede bir tur (rotasyonel)']], kip, (b) => {
      kip = b;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-4.4, 4.4], y: [-3.7, 3.7], enCok: 420, aciklama: 'Vektör alanı içindeki kutu' });
    const kay = satir(c, 'ak-kaylar uc');
    const kd = (ad, n, o) => A.kaydir(kay, ad, o, (v) => ((s[n] = v), ciz()));
    kd('Merkezin x’i', 'x', { min: -2.5, max: 2.5, step: 0.5, val: s.x });
    kd('Merkezin y’si', 'y', { min: -2.5, max: 2.5, step: 0.5, val: s.y });
    kd('Kenar uzunluğu', 'h', { min: 0.4, max: 2, step: 0.2, val: s.h });
    function ciz() {
      const q = ALAN[k];
      const r = kutuHesap(q, s.x, s.y, s.h);
      const d = r[kip];
      const T = d.reduce((a, b) => a + b, 0);
      const al = s.h * s.h;
      const [x0, x1, y0, y1] = r.k;
      const orta = [[x1, s.y], [s.x, y1], [x0, s.y], [s.x, y0]];
      const dis = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      const ileri = [[0, 1], [-1, 0], [0, -1], [1, 0]];
      const L = oklar(q.F, [-3.5, 3.5], [-3.5, 3.5], k === 'ek2' ? 0.12 : 0.3);
      L.push({ t: 'cokgen', p: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], renk: 'mavi', donuk: 0.16 }, { t: 'cizgi', p: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], kapali: true, renk: 'mavi' });
      d.forEach((v, i) => {
        if (abs(v) < 1e-9) return;
        const uz = 0.45 + 0.75 * min(1, abs(v) / 4);
        const yon = kat(v > 0 ? 1 : -1, (kip === 'akis' ? dis : ileri)[i]);
        const renk = v > 0 ? 'yesil' : 'kirmizi';
        // akış: dışarı çıkan ok kenardan başlar, giren ok kenarda biter; tur: kenarın ortasından geçer
        const kay2 = kat(0.13, dis[i]);
        const a = kip === 'akis' ? (v > 0 ? orta[i] : top(orta[i], kat(uz, dis[i]))) : top(top(orta[i], kay2), kat(-uz / 2, yon));
        L.push({ t: 'vektor', a, u: kat(uz, yon), renk });
        L.push({ t: 'etiket', p: kip === 'akis' ? top(orta[i], kat(uz, dis[i])) : top(orta[i], kat(0.2, dis[i])), ad: arti(v), renk, yon: dis[i] });
      });
      D.ciz(L);
      const oran = T / al;
      const for2 = kip === 'akis' ? q.div(s.x, s.y) : q.rot(s.x, s.y);
      D.aciklama(`${q.ad} alanında kutu; ${kip === 'akis' ? 'net çıkış' : 'tur toplamı'} ${say(T)}`);
      const ad = ['sağ', 'üst', 'sol', 'alt'];
      const yonAd = ['yukarı', 'sola', 'aşağı', 'sağa'];
      const hk = kip === 'akis' ? (oran > 1e-9 ? ['iyi', 'Net çıkış: kaynak'] : oran < -1e-9 ? ['ko', 'Net giriş: kuyu'] : ['orta', 'Giren = çıkan']) : oran > 1e-9 ? ['iyi', 'Çark saat yönünün tersine döner'] : oran < -1e-9 ? ['ko', 'Çark saat yönünde döner'] : ['orta', 'Çark dönmez'];
      const ned = {
        akis: {
          girdap: 'Su kutunun bir kenarından girip öbüründen çıkıyor. Kutuyu nereye koyarsan koy toplam 0: dönen su birikmez.',
          kaynak: 'Orijinden uzak kenardaki oklar daha uzun: çıkan su girenden fazla. Oran her yerde aynı, 2.',
          kuyu: 'Uzak kenardan çok su giriyor, yakın kenardan az su çıkıyor. Fark kutunun içinde kayboluyor.',
          kayma: 'Sol ve sağ kenarda hızlar aynı: y’ye bağlı, x’e değil. Giren kadar çıkıyor.',
          ek2: s.x > -0.5 ? 'Merkez x = −0,5’in sağında: sağ kenardan çıkış baskın. Kutuyu sola kaydır, işaret değişecek.' : s.x < -0.5 ? 'Merkez x = −0,5’in solunda: burada soldan giren, sağdan çıkandan fazla. Aynı alan burada kuyu gibi davranıyor.' : 'Merkez tam x = −0,5’te. Üstten çıkan fazlalık, yatay yöndeki açığı tam kapatıyor.',
          duz: 'Ok her yerde aynı. Bir kenardan giren, karşı kenardan aynen çıkıyor.',
        },
        tur: {
          girdap: 'Orijinden uzak kenarlarda akış turla aynı yönde ve güçlü. Yakın kenarlar ters itse de zayıf. Oran her yerde 2.',
          kaynak: 'Karşılıklı kenarlarda itme aynı büyüklükte, tur yönü ters. Birbirini götürüyorlar. Oklar yayılıyor ama döndürmüyor.',
          kuyu: 'Kaynaktaki gibi: karşılıklı kenarlar birbirini götürüyor.',
          kayma: 'Oklar dümdüz! Ama üst kenarda su alt kenardakinden daha sağa gidiyor. Tur üstte sola döndüğü için toplam eksi: çark saat yönünde döner.',
          ek2: 'P yalnız x’e, Q yalnız y’ye bağlı. Karşılıklı kenarlar birbirini götürüyor, dönme yok.',
          duz: 'Sabit akış karşılıklı kenarlarda birini iter, öbürüne karşı koyar. Toplam 0.',
        },
      }[kip][k];
      sag.innerHTML =
        `<p class="ak-hukum ${hk[0]}">${hk[1]}</p>` +
        tablo([
          ...ad.map((a, i) => [kip === 'akis' ? `${a} kenar: ${abs(d[i]) < 1e-9 ? 'geçiş yok' : d[i] > 0 ? 'çıkıyor' : 'giriyor'}` : `${a} kenar, ${yonAd[i]} giderken: ${abs(d[i]) < 1e-9 ? 'etkisiz' : d[i] > 0 ? 'itiyor' : 'karşı koyuyor'}`, arti(d[i], 3), 0, isr(d[i])]),
          ['toplam', arti(T, 3), 1],
          [`toplam / alan (${say(al)})`, say(oran, 3), 1],
        ]) +
        `<p class="ak-h">Formül: ${kip === 'akis' ? q.dy : q.ry} = <b>${say(for2)}</b>${k === 'ek2' && kip === 'akis' ? ` (merkezde x = ${say(s.x)})` : ''}</p><p class="ak-not">${ned}</p>`;
    }
    ciz();
    lejant(c, [['yesil', 'artı katkı: çıkan su ya da turu iten akış'], ['kirmizi', 'eksi katkı: giren su ya da tura karşı koyan akış'], ['gri', 'alanın okları']]);
  };

  // ================================================================ 3) rotasyonel determinantı
  // d: [P,Q,R] için [x,y,z] türevleri; b: bileşen sonuçları (− dağıtılmış)
  const ROT = {
    s191: { ad: 'Soru 19.1', F: ['xy²z', 'xy² + z', 'x + y²z'], d: [['y²z', '2xyz', 'xy²'], ['y²', '2xy', '1'], ['1', '2yz', 'y²']], ham: ['2yz − 1', '1 − xy²', 'y² − 2xyz'], b: ['2yz − 1', 'xy² − 1', 'y² − 2xyz'], div: 'y²z + 2xy + y²', n: [1, 2, 3], nr: ['12 − 1 = 11', '4 − 1 = 3', '4 − 12 = −8'], rs: '(11, 3, −8)', nd: '12 + 4 + 4 = 20', son: 'Hocanın çerçeveye aldığı sonuç bu.' },
    i191: { ad: 'İkiz 19.1', F: ['2xy + z³', 'x²', '3xz²'], d: [['2y', '2x', '3z²'], ['2x', '0', '0'], ['3z²', '0', '6xz']], ham: ['0 − 0', '3z² − 3z²', '2x − 2x'], b: ['0', '0', '0'], div: '2y + 0 + 6xz', rs: '(0, 0, 0)', son: 'Üç bileşen de 0: alan dönümsüz, dolayısıyla korunumlu.' },
    s192: { ad: 'Soru 19.2’nin alanı', F: ['x² − 2xz', 'y² + xz', 'z² − 3xy'], d: [['2x − 2z', '0', '−2x'], ['z', '2y', 'x'], ['−3y', '−3x', '2z']], ham: ['−3x − x', '−3y − (−2x)', 'z − 0'], b: ['−4x', '3y − 2x', 'z'], div: '(2x − 2z) + 2y + 2z = 2x + 2y', rs: '(−4x, 3y − 2x, z)', son: 'Sıfır değil: alan korunumlu değil. Soru 19.2’de iki yolun farklı sonuç vermesi bundan.' },
    s193: { ad: 'Soru 19.3’ün alanı', F: ['−yz', 'xz', 'xy'], d: [['0', '−z', '−y'], ['z', '0', 'x'], ['y', 'x', '0']], ham: ['x − x', 'y − (−y)', 'z − (−z)'], b: ['0', '−2y', '2z'], div: '0 + 0 + 0 = 0', rs: '(0, −2y, 2z)', son: 'Sıfır değil: helis boyunca iş ile düz yoldaki iş bu yüzden farklı.' },
  };
  const HARF = ['x', 'y', 'z'];
  const PQR = ['P', 'Q', 'R'];
  const IJK = ['i', 'j', 'k'];
  const kis = (i, j) => `<span class="k19-fr"><i>∂</i><i>∂${HARF[j]}</i></span>`;
  function rotKareler(q) {
    const f = [];
    const S = [];
    f.push({ msg: `<b>${q.ad}. Determinantı kur.</b> İlk satır ${m('~i, ~j, ~k')}. İkinci satır nabla. Üçüncü satır alanın bileşenleri. İlerlemek için › düğmesine bas.`, sat: [] });
    IJK.forEach((h, j) => {
      const [p, r] = [[1, 2], [0, 2], [0, 1]][j];
      const is = j === 1 ? '−' : '+';
      const x = q.d[r][p];
      const y = q.d[p][r];
      const tx = `∂(${q.F[r]})/∂${HARF[p]}`;
      const ty = `∂(${q.F[p]})/∂${HARF[r]}`;
      f.push({ j, msg: `<b>${m('~' + h)} terimi, işareti ${is}.</b> ${m('~' + h)}’nin satırını ve sütununu kapat. ${HARF[j]} ve ${PQR[j]} örtüldü: bu bileşende ikisi de <b>geçmeyecek</b>.`, sat: S.slice() });
      f.push({ j, cap: 1, p, r, msg: `<b>Sol üst, sağ alt.</b> ∂/∂${HARF[p]} ile ${PQR[r]}’yi “çarpmak”, ${PQR[r]}’nin ${HARF[p]}’ye göre türevini almaktır: ${PQR[r]}<sub>${HARF[p]}</sub> = ${tx} = <b>${x}</b>.`, sat: [...S, `${is} ${m('~' + h)} ( <mark>${x}</mark> − … )`] });
      f.push({ j, cap: 2, p, r, msg: `<b>Sağ üst, sol alt; çıkar.</b> ${PQR[p]}<sub>${HARF[r]}</sub> = ${ty} = <b>${y}</b>. Fark: ${PQR[r]}<sub>${HARF[p]}</sub> − ${PQR[p]}<sub>${HARF[r]}</sub> = ${q.ham[j]}.`, sat: [...S, `${is} ${m('~' + h)} ( ${q.ham[j]} )`] });
      if (j === 1) {
        S.push(`− ${m('~j')} ( ${q.ham[1]} ) = + ${m('~j')} ( ${q.b[1]} )`);
        f.push({ j, msg: `<b>Eksiyi dağıt.</b> −(${q.ham[1]}) = ${q.b[1]}. Hatanın en çok yapıldığı yer burası. Bundan sonra başına bir daha eksi koyma.`, sat: S.slice() });
      } else S.push(`${is} ${m('~' + h)} ( ${q.ham[j]}${q.b[j] !== q.ham[j] ? ' = ' + q.b[j] : ''} )`);
    });
    S.push(`${m('rot ~F')} = <b>(${q.b.join(', ')})</b>`);
    f.push({ msg: `<b>Topla.</b> Üç bileşen yan yana: ${m('rot ~F')} = (${q.b.join(', ')}). Sonuç <b>vektör</b>. ${q.n ? '' : q.son}`, sat: S.slice() });
    if (q.n) {
      S.push(`${vek(q.n)}: ${q.nr.join(' ; ')}`);
      f.push({ msg: `<b>Noktayı şimdi yaz.</b> x = ${q.n[0]}, y = ${q.n[1]}, z = ${q.n[2]}. ${m('rot ~F')} = <b>${q.rs}</b>. ${q.son}`, sat: S.slice() });
    }
    S.push(`${m('div ~F')} = ${q.div}${q.nd ? ' → ' + q.nd : ''}`);
    f.push({ kos: 1, msg: `<b>Diverjans aynı tablodan.</b> Sütunu ve satırı aynı sırada olanlar: P’nin x’e, Q’nun y’ye, R’nin z’ye göre türevi. ${q.div}. Sonuç <b>sayı</b>, vektör değil.`, sat: S.slice() });
    return f;
  }
  const okuma = function () {
    return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
  };
  const oynatici = (host, gor, sinif, uret, render) => {
    const P = new V.Player(host, { views: Object.entries(gor).map(([k, q]) => [k, q.ad]), stageClass: ('ak-sahne ' + sinif).trim(), render });
    P.card.classList.add('ak', 'k19-seg');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = okuma;
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      P.load(uret(gor[k]));
    };
    P.load(uret(Object.values(gor)[0]));
    return P;
  };
  V.reg.rotDet = function (host) {
    oynatici(host, ROT, 'k19-det', rotKareler, (f, sure, P) => {
      const q = ROT[P.view];
      let h = '';
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const c = [];
          if (f.j != null) {
            if (i === 0 && j === f.j) c.push('sec');
            else if (i === 0 || j === f.j) c.push('kap');
            else c.push('kutu');
            if (f.cap === 1 && ((i === 1 && j === f.p) || (i === 2 && j === f.r))) c.push('c1');
            if (f.cap === 2 && ((i === 1 && j === f.r) || (i === 2 && j === f.p))) c.push('c2');
          }
          if (i === 2 && q.F[j].length > 6) c.push('uzun');
          h += `<span class="${c.join(' ')}">${i === 0 ? m('~' + IJK[j]) : i === 1 ? kis(i, j) : q.F[j]}</span>`;
        }
      const is = ['+', '−', '+'].map((x, j) => `<span class="${f.j === j ? 'on' : ''}">${x}</span>`).join('');
      P.stage.innerHTML = `<div class="k1-dg"><div><div class="k1-isr" aria-hidden="true">${is}</div><div class="k1-det">${h}</div></div><div class="k1-ds">${f.sat.map((x) => `<p class="ak-h">${x}</p>`).join('') || '<p class="ak-h">Açılım burada satır satır yazılacak.</p>'}</div></div>`;
    });
  };

  // ================================================================ 4) potansiyel bulma
  // a: [satır, not, mesaj, şu anki f, [fx,fy,fz durumu: 1 tamam, 0 bekliyor, -1 bozuk]]
  const T_ = (a) => `<sub>${a}</sub>`;
  const POT = {
    i191: {
      ad: 'İkiz 19.1',
      sart: [`f${T_('x')} = P = 2xy + z³`, `f${T_('y')} = Q = x²`, `f${T_('z')} = R = 3xz²`],
      a: [
        [`rot F = (0 − 0, 3z² − 3z², 2x − 2x) = 0`, 'test', '<b>Önce test.</b> Rotasyonel sıfır, potansiyel var. Tablodaki üç şartı birden sağlayan bir f arıyoruz.', '?', [0, 0, 0]],
        ['f = ∫ (2xy + z³) dx', 'P’yi x’e göre integre et', '<b>Birinci şarttan başla.</b> f’nin x’e göre türevi P ise f, P’nin x’e göre integralidir. y ve z şimdilik sabit sayı gibi.', '?', [0, 0, 0]],
        ['f = x²y + xz³ + g(y, z)', '2xy → x²y, &nbsp; z³ → xz³', '<b>Sabit yerine g(y, z).</b> Yalnız y ve z içeren bir terim, x’e göre türevde kaybolur. Orada bir şey kalmış olabilir, yerini ayırıyoruz.', 'x²y + xz³ + g(y, z)', [1, 0, 0]],
        [`f${T_('y')} = x² + g${T_('y')}`, 'y’ye göre türet', '<b>İkinci şarta geç.</b> Eldeki f’yi y’ye göre türet. x²y → x². xz³ içinde y yok, 0 olur.', 'x²y + xz³ + g(y, z)', [1, 0, 0]],
        [`x² + g${T_('y')} = x² &nbsp;⇒&nbsp; g${T_('y')} = 0`, 'Q’ya eşitle', '<b>Q ile karşılaştır.</b> x² zaten var. g’nin y’ye göre türevi 0, demek ki g’de y yok: g(y, z) = h(z).', 'x²y + xz³ + h(z)', [1, 1, 0]],
        [`f${T_('z')} = 3xz² + h′(z) = 3xz² &nbsp;⇒&nbsp; h′ = 0`, 'z’ye göre türet, R’ye eşitle', '<b>Üçüncü şart.</b> xz³ → 3xz². R ile birebir aynı, h′(z) = 0, h bir sabittir.', 'x²y + xz³ + K', [1, 1, 1]],
        ['f = x²y + xz³ + K', 'sonuç', '<b>Bitti.</b> Üç şart da sağlandı. Kontrol için f’yi üç harfe göre türet: 2xy + z³, x², 3xz². Alanın kendisi çıktı.', 'x²y + xz³ + K', [1, 1, 1]],
      ],
    },
    ek5: {
      ad: 'Ek 5',
      sart: [`f${T_('x')} = P = 6xy + z`, `f${T_('y')} = Q = 3x² + 2y`, `f${T_('z')} = R = x`],
      a: [
        [`Q${T_('x')} = P${T_('y')} : 6x = ax &nbsp;⇒&nbsp; a = 6`, 'test', '<b>Önce test.</b> Öbür iki eşitlik (0 = 0 ve 1 = 1) zaten sağlanıyor. Üçüncüsü a = 6 istiyor.', '?', [0, 0, 0]],
        ['f = ∫ (6xy + z) dx', 'P’yi x’e göre integre et', '<b>Birinci şart.</b> y ve z sabit.', '?', [0, 0, 0]],
        ['f = 3x²y + xz + g(y, z)', '6xy → 3x²y, &nbsp; z → xz', '<b>g(y, z)’yi unutma.</b> Bu örnekte g gerçekten dolu çıkacak.', '3x²y + xz + g(y, z)', [1, 0, 0]],
        [`f${T_('y')} = 3x² + g${T_('y')} = 3x² + 2y`, 'y’ye göre türet, Q’ya eşitle', '<b>İkinci şart.</b> 3x² iki tarafta da var, gider. Geriye 2y kalır.', '3x²y + xz + g(y, z)', [1, 0, 0]],
        [`g${T_('y')} = 2y &nbsp;⇒&nbsp; g = y² + h(z)`, 'y’ye göre integre et', '<b>Eksik terim bulundu: y².</b> g yazmayıp “+K” deseydik bu terim kaybolurdu. Yeni sabit yalnız z’ye bağlı olabilir: h(z).', '3x²y + xz + y² + h(z)', [1, 1, 0]],
        [`f${T_('z')} = x + h′(z) = x &nbsp;⇒&nbsp; h′ = 0`, 'z’ye göre türet, R’ye eşitle', '<b>Üçüncü şart.</b> xz → x. Tam R, h sabit.', '3x²y + xz + y² + K', [1, 1, 1]],
        ['f = 3x²y + xz + y² + K', 'sonuç', '<b>Bitti.</b> Türetip kontrol et: 6xy + z, 3x² + 2y, x.', '3x²y + xz + y² + K', [1, 1, 1]],
      ],
    },
    ek6: {
      ad: 'Ek 6: korunumlu değil',
      sart: [`f${T_('x')} = P = y`, `f${T_('y')} = Q = −x`],
      a: [
        [`Q${T_('x')} = −1, &nbsp; P${T_('y')} = 1`, 'test: eşit değil', '<b>Test kaldı.</b> Normalde burada dururuz. Yöntemin nerede bozulduğunu görmek için bilerek devam edelim.', '?', [0, 0]],
        ['f = ∫ y dx = xy + g(y)', 'P’yi x’e göre integre et', '<b>Birinci şart tamam.</b> Henüz bir sorun görünmüyor.', 'xy + g(y)', [1, 0]],
        [`f${T_('y')} = x + g′(y) = −x`, 'y’ye göre türet, Q’ya eşitle', '<b>İkinci şart.</b> x’ler bu kez birbirini götürmüyor.', 'xy + g(y)', [1, 0]],
        ['g′(y) = −2x', 'olamaz', '<b>Çelişki.</b> Solda yalnız y’ye bağlı bir ifade, sağda x var. x’i değiştirince sağ taraf değişir, sol taraf değişmez. Böyle bir g <b>yoktur</b>, potansiyel de yoktur.', 'yok', [1, -1]],
      ],
    },
  };
  const potKare = (q) => q.a.map((w, i) => ({ msg: w[2], i }));
  V.reg.potansiyel = function (host) {
    oynatici(host, POT, '', potKare, (f, sure, P) => {
      const q = POT[P.view];
      const w = q.a[f.i];
      P.stage.innerHTML =
        `<div class="k19-pg"><ol class="k1-sat">${q.a.slice(0, f.i + 1).map(([a, b], i) => `<li class="${i === f.i ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('')}</ol>` +
        `<div><p class="k19-f">Şu anki f: ${w[3]}</p>${tablo(q.sart.map((s, i) => [s, w[4][i] > 0 ? '✓ tamam' : w[4][i] < 0 ? '✗ olmuyor' : 'bekliyor', 0, w[4][i] > 0 ? 'ar' : w[4][i] < 0 ? 'ek' : '']))}</div></div>`;
    });
  };

  // ================================================================ 5) yol boyunca F · r′ ve biriken iş
  const u_ = (a) => `<sup>${a}</sup>`;
  const YOL = {
    parabol: { ad: 'İkiz 19.2: parabol', F: (x, y) => [x + y, x - y], fy: '(x + y, x − y)', r: (t) => [t, t * t], v: (t) => [1, 2 * t], a: 0, b: 1, uc: ['0', '1'], ig: 't + 3t² − 2t³', kesin: 1, yazi: '1', x: [-0.4, 2.1], y: [-0.4, 1.6], kf: 0.42, kv: 0.35, og: 0.1, ada: 0.5, n: 'Kuvvet yolun tamamında ileri itiyor. Yeşil alan hiç azalmıyor.' },
    girdap: { ad: 'Ek 9: girdapta tur', F: (x, y) => [-y, x], fy: '(−y, x)', r: (t) => [2 * cos(t), 2 * sin(t)], v: (t) => [-2 * sin(t), 2 * cos(t)], a: 0, b: 2 * PI, uc: ['0', '2π'], ig: '4', kesin: 8 * PI, yazi: '8π', x: [-3.6, 3.6], y: [-3.2, 3.2], kf: 0.55, kv: 0.75, og: 0.25, ada: 1, n: 'Kuvvet yola hep tam teğet, değer sabit 4. Başladığın yere dönüyorsun ama iş 0 değil: alan korunumlu değil.' },
    tepe: { ad: 'Tepeden aşma: sabit ağırlık', F: () => [0, -2], fy: '(0, −2)', r: (t) => [-2 * cos(t), 2 * sin(t)], v: (t) => [2 * sin(t), 2 * cos(t)], a: 0, b: PI, uc: ['0', 'π'], ig: '−4cos t', kesin: 0, yazi: '0', x: [-3.4, 3.4], y: [-1.6, 3.2], kf: 0.55, kv: 0.6, og: 0.2, ada: 1, n: 'Çıkarken ağırlık karşı koyuyor (kırmızı), inerken yardım ediyor (yeşil). İkisi eşit, toplam 0. Potansiyel f = −2y ve iki uçta y = 0: beklenen de buydu.' },
    yay: { ad: 'Ek 11: yay kuvveti', F: (x, y) => [-x, -y], fy: '(−x, −y)', r: (t) => [1 + 2 * t, 4 * t], v: () => [2, 4], a: 0, b: 1, uc: ['0', '1'], ig: '−2 − 20t', kesin: -12, yazi: '−12', x: [-0.8, 4.8], y: [-0.7, 4.7], kf: 0.35, kv: 0.32, og: 0.15, ada: 1, n: 'Uzaklaştıkça yay daha sert çekiyor. Kuvvet hep geri, bütün katkılar eksi.' },
  };
  const yolIs = (q, ters, t) => {
    const g = (s) => nok(q.F(...q.r(s)), q.v(s));
    return ters ? -topla(g, q.a + q.b - t, q.b) : topla(g, q.a, t);
  };
  V.reg.isIzle = function (host) {
    const c = A.kart(host, 'Yol boyunca kuvvetin katkısı ve biriken iş');
    let k = 'parabol';
    let t = 0.5;
    let ters = false;
    let D;
    let Kt;
    let dur = null;
    secici(c, 'Alan ve yol', Object.entries(YOL).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      kur();
    });
    const [sol, sag] = iki(c);
    const kay = satir(c, 'ak-kaylar');
    const dg = satir(c);
    dur = yurut(dg, () => t, (v) => {
      t = v;
      Kt.set(t);
      ciz();
    }, () => YOL[k].a, () => YOL[k].b, 7);
    const td = A.dugme(dg, 'Yönü ters çevir', () => {
      dur();
      ters = !ters;
      td.setAttribute('aria-pressed', ters);
      ciz();
    }, 'primary-soft');
    td.setAttribute('aria-pressed', false);
    lejant(c, [['mavi', 'F: alanın oku'], ['mor', 'r′: gidiş yönü'], ['turuncu', 'F’nin yol yönündeki parçası'], ['yesil', 'yolun artı katkılı yeri'], ['kirmizi', 'yolun eksi katkılı yeri']]);
    function kur() {
      const q = YOL[k];
      if (dur) dur();
      sol.innerHTML = '';
      kay.innerHTML = '';
      t = q.a + 0.4 * (q.b - q.a);
      D = V.Duzlem(sol, { x: q.x, y: q.y, enCok: 420, aciklama: 'Alan okları ve yol' });
      Kt = A.kaydir(kay, 'Yolda neredesin? (t)', { min: q.a, max: q.b, step: (q.b - q.a) / 100, val: t }, (v) => {
        dur();
        t = v;
        ciz();
      });
      ciz();
    }
    function ciz() {
      const q = YOL[k];
      const s = (w) => (ters ? q.a + q.b - w : w); // ters yönde aynı noktalar geriden
      const r = (w) => q.r(s(w));
      const v = (w) => kat(ters ? -1 : 1, q.v(s(w)));
      const g = (w) => nok(q.F(...r(w)), v(w));
      const p = r(t);
      const F = q.F(...p);
      const h = v(t);
      const d = g(t);
      const h2 = nok(h, h);
      const iz = h2 ? kat(d / h2, h) : [0, 0];
      const L = [];
      for (let i = Math.ceil((q.x[0] + 0.2) / q.ada); i * q.ada <= q.x[1] - 0.2; i++)
        for (let j = Math.ceil((q.y[0] + 0.2) / q.ada); j * q.ada <= q.y[1] - 0.2; j++) {
          const w = kat(q.og, q.F(i * q.ada, j * q.ada));
          if (boy(w) > 0.01) L.push({ t: 'vektor', a: [i * q.ada, j * q.ada], u: w, renk: 'gri', ince: true });
        }
      L.push({ t: 'egri', f: r, s: [q.a, q.b], n: 80, renk: 'gri', kesik: true });
      const N = 40;
      for (let i = 0; i < N; i++) {
        const w0 = q.a + ((t - q.a) * i) / N;
        const w1 = q.a + ((t - q.a) * (i + 1)) / N;
        if (w1 - w0 < 1e-9) break;
        const o = g((w0 + w1) / 2);
        L.push({ t: 'egri', f: r, s: [w0, w1], n: 3, renk: o > 1e-9 ? 'yesil' : o < -1e-9 ? 'kirmizi' : 'gri' });
      }
      if (h2) L.push({ t: 'vektor', a: p, u: kat(q.kv, h), renk: 'mor', ad: '~r′' });
      if (boy(F)) L.push({ t: 'vektor', a: p, u: kat(q.kf, F), renk: 'mavi', ad: '~F' });
      if (boy(iz) > 1e-6) {
        L.push({ t: 'cizgi', p: [top(p, kat(q.kf, F)), top(p, kat(q.kf, iz))], renk: 'gri', kesik: true, ince: true });
        L.push({ t: 'vektor', a: p, u: kat(q.kf, iz), renk: 'turuncu' });
      }
      L.push({ t: 'nokta', p, renk: 'kirmizi', r: 5 });
      L.push({ t: 'etiket', p: r(q.a), ad: k === 'girdap' ? 'A = B' : 'A', renk: 'gri' });
      if (k !== 'girdap') L.push({ t: 'etiket', p: r(q.b), ad: 'B', renk: 'gri' });
      D.ciz(L);
      const W = topla(g, q.a, t);
      D.aciklama(`${q.ad}; t = ${say(t)}, biriken iş ${say(W)}`);
      const kes = ters ? -q.kesin : q.kesin;
      const son = t > q.b - 1e-9;
      sag.innerHTML =
        `<p class="ak-hukum ${d > 1e-9 ? 'iyi' : d < -1e-9 ? 'ko' : 'orta'}">${d > 1e-9 ? 'Şu an yardım ediyor' : d < -1e-9 ? 'Şu an karşı koyuyor' : 'Şu an etkisi yok: kuvvet yola dik ya da 0'}</p>` +
        tablo([
          ['nokta', vek(p)],
          [m('~F') + ' = ' + q.fy, vek(F)],
          [m('~r′(t)'), vek(h)],
          [m('~F · ~r′'), `${par(+F[0].toFixed(2))}·${par(+h[0].toFixed(2))} + ${par(+F[1].toFixed(2))}·${par(+h[1].toFixed(2))} ${abs(+F[0].toFixed(2) * +h[0].toFixed(2) + +F[1].toFixed(2) * +h[1].toFixed(2) - +d.toFixed(2)) < 1e-9 && [...F, ...h].every((w) => abs(w * 100 - round(w * 100)) < 1e-9) ? '=' : '≈'} ${say(d)}`, 1],
          ['buraya kadar biriken W', say(W, 3), 1],
          ['yolun tamamı', ters ? `${kes < 0 ? '−' : kes > 0 ? '+' : ''}${q.yazi.replace('−', '')}${/π/.test(q.yazi) ? ' ≈ ' + say(kes) : ''}` : q.yazi + (/π/.test(q.yazi) ? ' ≈ ' + say(kes) : '')],
        ]) +
        grafik(g, q.a, q.b, t, 'F · r′' + (ters ? ' (ters yön)' : ' = ' + q.ig), q.uc) +
        `<p class="ak-not">${ters ? (q.kesin ? `Yön ters döndü: r′ ters çevrildi, her katkının işareti değişti. Toplam ${q.yazi} yerine <b>${say(kes)}</b> oldu.` : 'Yön ters döndü: çıkış ile iniş yer değiştirdi. Toplam yine 0.') : son ? q.n : 'Grafikteki taralı alan biriken iştir. Yolu sonuna kadar yürüt.'}</p>`;
    }
    kur();
  };

  // ================================================================ 6) iki yol karşılaştırması
  const IKI = {
    s192: { ad: 'Soru 19.2’nin alanı', F: (x, y, z) => [x * x - 2 * x * z, y * y + x * z, z * z - 3 * x * y], kf: 0.28 },
    i191: { ad: 'İkiz 19.1’in alanı (korunumlu)', F: (x, y, z) => [2 * x * y + z ** 3, x * x, 3 * x * z * z], kf: 0.16 },
  };
  const usYol = (p, q) => ({ r: (t) => [t, t ** p, t ** q], v: (t) => [1, p * t ** (p - 1), q * t ** (q - 1)] });
  const ikiIs = (F, y, t) => topla((s) => nok(F(...y.r(s)), y.v(s)), 0, t, 400);
  const KESIR = { '1,1': '−1/3', '2,3': '−17/30' };
  V.reg.ikiYol = function (host) {
    const c = A.kart(host, 'Aynı uçlar arasında iki yol');
    let k = 's192';
    let t = 0.7;
    const s = { p: 2, q: 3 };
    secici(c, 'Alan', Object.entries(IKI).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 1.12, merkez: [0.5, 0.55, 0.55], eksen: 1, bakis: [-32, 24], oran: 0.86, aciklama: 'Orijinden (1,1,1) noktasına iki yol' });
    const kay = satir(c, 'ak-kaylar uc');
    const Kt = A.kaydir(kay, 'Yolda neredesin? (t)', { min: 0, max: 1, step: 0.01, val: t }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const Kp = A.kaydir(kay, m('C_2: y = t^p, p'), { min: 1, max: 5, val: 2 }, (v) => ((s.p = v), ciz()));
    const Kq = A.kaydir(kay, m('C_2: z = t^q, q'), { min: 1, max: 5, val: 3 }, (v) => ((s.q = v), ciz()));
    const dg = satir(c);
    const dur = yurut(dg, () => t, (v) => {
      t = v;
      Kt.set(t);
      ciz();
    }, () => 0, () => 1, 5);
    A.dugme(dg, 'Soru 19.2’nin yolu (p = 2, q = 3)', () => {
      s.p = 2;
      s.q = 3;
      Kp.set(2);
      Kq.set(3);
      ciz();
    });
    function ciz() {
      const { F, kf } = IKI[k];
      const y1 = usYol(1, 1);
      const y2 = usYol(s.p, s.q);
      const L = [[1, 1, 0], [0, 1, 1], [1, 0, 1]].flatMap((a) => [0, 1, 2].filter((i) => a[i]).map((i) => ({ t: 'cizgi', p: [a, a.map((w, j) => (j === i ? 0 : w))], renk: 'gri', ince: true })));
      L.push(...[[1, 1, 0], [0, 1, 1], [1, 0, 1]].map((a) => ({ t: 'cizgi', p: [a, [1, 1, 1]], renk: 'gri', ince: true })));
      const W = [];
      [[y1, 'mavi', 'C₁'], [y2, 'turuncu', 'C₂']].forEach(([y, renk, ad]) => {
        L.push({ t: 'egri', f: y.r, s: [0, 1], n: 60, renk, kesik: true, ince: true });
        if (t > 0.01) L.push({ t: 'egri', f: y.r, s: [0, t], n: 50, renk });
        const p = y.r(t);
        L.push({ t: 'nokta', p, renk, r: 4.5, ad });
        const u = kat(kf, F(...p));
        if (boy(u) > 0.02) L.push({ t: 'vektor', a: p, u, renk: 'kirmizi', ince: true });
        W.push([ikiIs(F, y, t), ikiIs(F, y, 1), nok(F(...p), y.v(t))]);
      });
      L.push({ t: 'nokta', p: [0, 0, 0], renk: 'gri', r: 3.5 }, { t: 'nokta', p: [1, 1, 1], renk: 'gri', r: 3.5, ad: '(1, 1, 1)' });
      S.ciz(L);
      const ayni = s.p === 1 && s.q === 1;
      const f = abs(W[0][1] - W[1][1]);
      const kor = k === 'i191';
      const kes = (a, w) => (kor ? '2' : KESIR[a] ? `${KESIR[a]} ≈ ${say(w, 3)}` : say(w, 3));
      S.aciklama(`İki yol; C1 boyunca ${say(W[0][1], 3)}, C2 boyunca ${say(W[1][1], 3)}`);
      const b = f < 1e-6;
      sag.innerHTML =
        `<p class="ak-hukum ${b ? 'iyi' : 'ko'}">${b ? (ayni ? 'C₂ şu an C₁ ile aynı doğru' : 'İki yol, aynı sonuç') : 'İki yol, iki farklı sonuç'}</p>` +
        tablo([
          [m('C_1: ~F · ~r′'), say(W[0][2], 3)],
          [m('C_2: ~F · ~r′'), say(W[1][2], 3)],
          [m('C_1: buraya kadar'), say(W[0][0], 3)],
          [m('C_2: buraya kadar'), say(W[1][0], 3)],
          [m('C_1: tamamı'), kes('1,1', W[0][1]), 1],
          [m(`C_2: tamamı (t, t^${s.p}, t^${s.q})`), kes(s.p + ',' + s.q, W[1][1]), 1],
        ]) +
        `<p class="ak-not">${kor
          ? 'p ve q’yu değiştir: ara değerler değişiyor, son değer <b>hep 2</b>. Çünkü F = ∇f, f = x²y + xz³ ve f(1, 1, 1) − f(0, 0, 0) = 2. Yolun biçimi hesaba hiç girmiyor.'
          : ayni
            ? 'p = q = 1 iken C₂ de düz doğru. Üsleri büyüt, yol aşağı bükülsün.'
            : 'Yol bükülünce cisim alanın başka yerlerinden geçiyor, başka oklarla karşılaşıyor. rot F = (−4x, 3y − 2x, z) sıfır olmadığı için bu farkları dengeleyen bir potansiyel yok. Sonuç yola bağlı.'}</p>`;
    }
    ciz();
    lejant(c, [['mavi', 'C₁: düz doğru'], ['turuncu', 'C₂: bükülen yol'], ['kirmizi', 'F (kısaltılmış)']]);
  };

  // ================================================================ 7) helis boyunca iş
  const HEL = {
    helis: { ad: 'Helis', r: (t) => [cos(t), sin(t), t], v: (t) => [-sin(t), cos(t), 1], ig: 't + sin t cos t', W: (t) => (t * t) / 2 + sin(t) ** 2 / 2, son: '2π² ≈ 19,74' },
    duz: { ad: 'Düz çıkış', r: (t) => [1, 0, t], v: () => [0, 0, 1], ig: '0', W: () => 0, son: '0' },
  };
  const HF = (x, y, z) => [-y * z, x * z, x * y];
  V.reg.helisIs = function (host) {
    const c = A.kart(host, 'Helis boyunca iş ile düz çıkışın karşılaştırması');
    let k = 'helis';
    let t = 2;
    secici(c, 'Yol', Object.entries(HEL).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      dur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 4.6, merkez: [0, 0.2, 3.3], eksen: [2, 2, 7], bakis: [-35, 18], oran: 0.95, enCok: 460, aciklama: 'Helis ve kuvvet okları' });
    const kay = satir(c, 'ak-kaylar');
    const Kt = A.kaydir(kay, 'Yolda neredesin? (t)', { min: 0, max: 2 * PI, step: PI / 50, val: t }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const dg = satir(c);
    const dur = yurut(dg, () => t, (v) => {
      t = v;
      Kt.set(t);
      ciz();
    }, () => 0, () => 2 * PI, 8);
    function ciz() {
      const q = HEL[k];
      const o = HEL[k === 'helis' ? 'duz' : 'helis'];
      const p = q.r(t);
      const F = HF(...p);
      const v = q.v(t);
      const d = nok(F, v);
      const L = [{ t: 'egri', f: o.r, s: [0, 2 * PI], n: 70, renk: 'gri', kesik: true, ince: true }, { t: 'egri', f: q.r, s: [0, 2 * PI], n: 70, renk: 'mavi', kesik: true, ince: true }];
      if (t > 0.01) L.push({ t: 'egri', f: q.r, s: [0, t], n: 70, renk: 'mavi' });
      L.push({ t: 'cizgi', p: [[0, 0, p[2]], p], renk: 'gri', kesik: true, ince: true });
      if (boy(F) > 0.05) L.push({ t: 'vektor', a: p, u: kat(0.45, F), renk: 'kirmizi', ad: '~F' });
      L.push({ t: 'vektor', a: p, u: v, renk: 'yesil', ad: '~r′' }, { t: 'nokta', p, renk: 'turuncu', r: 5 }, { t: 'nokta', p: [1, 0, 0], renk: 'gri', r: 3.5, ad: 'A' }, { t: 'nokta', p: [1, 0, 2 * PI], renk: 'gri', r: 3.5, ad: 'B' });
      S.ciz(L);
      S.aciklama(`${q.ad}; t = ${say(t)}, biriken iş ${say(q.W(t))}`);
      const g = (s) => nok(HF(...q.r(s)), q.v(s));
      sag.innerHTML =
        tablo([
          ['nokta', vek(p)],
          [m('~F') + ' = (−yz, xz, xy)', vek(F)],
          [m('~r′(t)'), vek(v)],
          [m('~F · ~r′'), say(d, 3), 1],
          ['buraya kadar biriken W', say(q.W(t), 3), 1],
          ['yolun tamamı', q.son],
        ]) +
        grafik(k === 'helis' ? g : () => 0, 0, 2 * PI, t, 'F · r′ = ' + q.ig, ['0', '2π']) +
        `<p class="ak-not">${k === 'helis'
          ? `Yükseldikçe z büyüyor, F’nin yatay parçası da büyüyor ve dönüş yönüyle aynı yöne bakıyor. t terimi bu yüzden hep artı. sin t cos t küçük bir dalga: bir turda artısı eksisini götürür, sonuca katkısı 0.`
          : `Burada x = 1, y = 0: F = (0, t, 0) tamamen yatay, gidiş ise dümdüz yukarı. İkisi hep dik, iş 0. Aynı A ve B, farklı yol, farklı iş: <b>kuvvet yola bağımlı</b>.`}</p>`;
    }
    ciz();
  };

  V.k19 = { ALAN, kutuHesap, ROT, rotKareler, POT, YOL, yolIs, IKI, usYol, ikiIs, HEL, HF, topla }; // tex/dogrula/konu19.py bunları okur
})();

/* Konu 20 arayüzleri: seviyeYol, delikTur, potAdim, kareBol, sinirTur, alanTara */
(function () {
  'use strict';
  const V = window.BZV;
  const { el, A } = V;
  const { say, m, kat, top, cik, boy, nok } = A;
  const PI = Math.PI;
  const { sin, cos, hypot, abs, min, max, round, sqrt } = Math;
  const f1 = (x) => (+x).toFixed(1);
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const secici = (c, ad, l, ilk, fn) => A.secim(satir(c, 'viz-row ak-sat k20-seg'), ad, l, ilk, fn);
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const isr = (x) => (x > 1e-9 ? 'ar' : x < -1e-9 ? 'ek' : '');
  const tablo = (s) => `<table class="k20-tab"><tbody>${s.map(([a, b, v, k]) => `<tr${v ? ' class="vur"' : ''}><td>${a}</td><td class="${k || ''}">${b}</td></tr>`).join('')}</tbody></table>`;
  const lejant = (c, l) => {
    const d = el('div', 'k20-lej');
    c.append(d);
    const yaz = (q) => (d.innerHTML = q.map(([r, t]) => `<span class="r-${r}">${t}</span>`).join(''));
    yaz(l);
    return yaz;
  };
  const oklar = (F, x, y, k, atla) => {
    const L = [];
    for (let i = x[0]; i <= x[1]; i++)
      for (let j = y[0]; j <= y[1]; j++) {
        if (atla && atla(i, j)) continue;
        const u = kat(k, F(i, j));
        if (boy(u) > 0.02) L.push({ t: 'vektor', a: [i, j], u, renk: 'gri', ince: true });
      }
    return L;
  };
  const tutamac = (p, renk, tut) => ({ t: 'vektor', a: p, u: [0, 0], renk, tut });
  // oranı (0–1) yürüten düğme; hareket azaltılmışsa sekiz adımda atlar
  function yurut(ust, yazi, oku, yaz, sn) {
    let id = 0;
    let bek = 0;
    const d = A.dugme(ust, yazi, () => {
      if (id || bek) return dur();
      let t = oku() >= 1 - 1e-9 ? 0 : oku();
      yaz(t);
      d.textContent = 'Durdur';
      if (A.azalt()) {
        const adim = () => {
          t = min(1, t + 0.125);
          yaz(t);
          if (t < 1 - 1e-9 && d.isConnected) bek = setTimeout(adim, 900);
          else dur();
        };
        bek = setTimeout(adim, 900);
        return;
      }
      let eski = performance.now();
      const adim = (z) => {
        t = min(1, t + max(0, z - eski) / (1000 * sn));
        eski = max(eski, z);
        yaz(t);
        if (t < 1 - 1e-9 && d.isConnected) id = requestAnimationFrame(adim);
        else dur();
      };
      id = requestAnimationFrame(adim);
    }, 'primary');
    function dur() {
      cancelAnimationFrame(id);
      clearTimeout(bek);
      id = bek = 0;
      d.textContent = yazi;
    }
    return dur;
  }
  // kirişlerle eğrisel integral: F(orta)·Δr
  const egriInt = (F, r, a, b, n) => {
    let s = 0;
    let p = r(a);
    for (let i = 1; i <= n; i++) {
      const q = r(a + ((b - a) * i) / n);
      const o = r(a + ((b - a) * (i - 0.5)) / n);
      s += nok(F(o[0], o[1]), cik(q, p));
      p = q;
    }
    return s;
  };

  // ================================================================ 1) seviye eğrileri arasında iki yol
  const SY = {
    cukur: { ad: '∇f, f = x² + y²', F: (x, y) => [2 * x, 2 * y], k: 0.1, f: (x, y) => x * x + y * y, d: 0 },
    girdap: { ad: 'Girdap −y i + x j', F: (x, y) => [-y, x], k: 0.3, d: 2, dy: '1 − (−1) = 2' },
    kayma: { ad: 'y i', F: (x, y) => [y, 0], k: 0.3, d: -1, dy: '0 − 1 = −1' },
  };
  V.reg.seviyeYol = function (host) {
    const c = A.kart(host, 'İki uç arasında iki yol: biçimini değiştir');
    const P0 = [-3, 0];
    const P1 = [1, 0];
    let k = 'cukur';
    let t = 1;
    let hangi = 'c1';
    const M = { c1: [-1, 2], c2: [-1, -2] };
    secici(c, 'Alan', Object.entries(SY).map(([b, q]) => [b, q.ad]), k, (b) => {
      k = b;
      ciz();
    });
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-4.4, 4.4], y: [-3.6, 3.6], enCok: 430, aciklama: 'A noktasından B noktasına iki yol' });
    const secYol = secici(c, 'Kaydırıcılar hangi yolu büksün?', [['c1', 'C₁’i bük'], ['c2', 'C₂’yi bük']], hangi, (b) => {
      hangi = b;
      esle();
    });
    const kay = satir(c, 'ak-kaylar uc');
    const Kx = A.kaydir(kay, 'Orta noktanın x’i', { min: -4, max: 4, step: 0.25, val: -1 }, (v) => ((M[hangi][0] = v), ciz()));
    const Ky = A.kaydir(kay, 'Orta noktanın y’si', { min: -3.25, max: 3.25, step: 0.25, val: 2 }, (v) => ((M[hangi][1] = v), ciz()));
    const Kt = A.kaydir(kay, 'Yolun ne kadarı?', { min: 0, max: 1, step: 0.01, val: t, yaz: (v) => '%' + round(100 * v) }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const dur = yurut(satir(c), 'Yolları yürüt', () => t, (v) => {
      t = v;
      Kt.set(v);
      ciz();
    }, 5);
    const esle = () => {
      Kx.set(M[hangi][0]);
      Ky.set(M[hangi][1]);
    };
    const yol = (q) => (s) => top(top(kat((1 - s) * (1 - 2 * s), P0), kat(4 * s * (1 - s), q)), kat(s * (2 * s - 1), P1));
    const tut = (b) => (p) => {
      M[b] = [max(-4, min(4, round(p[0] * 4) / 4)), max(-3.25, min(3.25, round(p[1] * 4) / 4))];
      if (hangi !== b) secYol((hangi = b));
      esle();
      ciz();
    };
    function ciz() {
      const q = SY[k];
      const L = oklar(q.F, [-4, 4], [-3, 3], q.k);
      if (q.f)
        [1, 2, 3, 4].forEach((r) => {
          L.push({ t: 'egri', f: (s) => [r * cos(s), r * sin(s)], s: [0, 2 * PI], renk: 'mor', ince: true, kesik: true });
          if (r < 4) L.push({ t: 'etiket', p: [r * 0.77, r * 0.64], ad: String(r * r), renk: 'mor' });
        });
      const W = {};
      [['c1', 'mavi', 'C₁'], ['c2', 'turuncu', 'C₂']].forEach(([b, renk, ad]) => {
        const r = yol(M[b]);
        L.push({ t: 'egri', f: r, s: [0, 1], n: 60, renk, kesik: true, ince: true });
        if (t > 0.005) L.push({ t: 'egri', f: r, s: [0, t], n: 60, renk });
        L.push({ t: 'nokta', p: M[b], renk, r: 6, ad }, tutamac(M[b], renk, tut(b)));
        if (t > 0.005 && t < 0.995) L.push({ t: 'nokta', p: r(t), renk: 'kirmizi', r: 4.5 });
        W[b] = [egriInt(q.F, r, 0, t, 400), egriInt(q.F, r, 0, 1, 800), r(t)];
      });
      L.push({ t: 'nokta', p: P0, renk: 'kirmizi', r: 4.5, ad: 'A', yon: [-1, 1] }, { t: 'nokta', p: P1, renk: 'kirmizi', r: 4.5, ad: 'B', yon: [1, 1] });
      D.ciz(L);
      const [a, b] = [W.c1, W.c2];
      const fark = a[1] - b[1];
      const es = abs(fark) < 1e-3;
      D.aciklama(`A(-3,0) noktasından B(1,0) noktasına iki yol. C1 boyunca ${say(a[1])}, C2 boyunca ${say(b[1])}`);
      const alan = q.d ? fark / q.d : 0; // C1 ile gidip C2 ile dönen turun işaretli alanı
      const s = [];
      if (q.f) {
        s.push([m('C_1: f şu an ') + say(q.f(...a[2])) + ', değişim', say(a[0])], [m('C_2: f şu an ') + say(q.f(...b[2])) + ', değişim', say(b[0])]);
      } else s.push([m('C_1: buraya kadar'), say(a[0])], [m('C_2: buraya kadar'), say(b[0])]);
      s.push([m('C_1: tamamı'), say(a[1]), 1], [m('C_2: tamamı'), say(b[1]), 1], ['Fark', say(es ? 0 : fark)]);
      let y;
      if (q.f) y = 'Turuncu ya da mavi noktayı istediğin yere sürükle. Ara değerler değişir, son değer <b>hep −8</b>. Çünkü yol 9 değerli çemberden başlıyor, 1 değerli çemberde bitiyor: f(B) − f(A) = 1 − 9 = −8. Aradaki iniş çıkışlar birbirini götürüyor.';
      else if (es) y = 'Şu an iki yol aynı sonucu verdi. Bu, alan korunumlu olduğu için değil, yolları öyle seçtiğin için. Birini bük, sonuçlar ayrılır.';
      else
        y = `Alan korunumlu değil: Q<sub>x</sub> − P<sub>y</sub> = ${q.dy}. C₁ ile gidip C₂ ile dönersen ${alan > 0 ? 'saat yönünün tersine' : 'saat yönünde'} kapalı bir tur olur. Fark, bu turun integralidir: ${alan > 0 ? '' : '−'}(${say(q.d)}) · ${say(abs(alan))} = ${say(fark)}. Buradaki ${say(abs(alan))}, iki yolun arasındaki alandır (yollar kesişiyorsa net alan). Yolları birbirinden uzaklaştırdıkça fark büyür. Bunun adı Green teoremi, birazdan göreceğiz.`;
      sag.innerHTML = `<p class="ak-hukum ${q.f ? 'iyi' : es ? 'orta' : 'ko'}">${q.f ? 'Yol değişti, sonuç değişmedi' : es ? 'Sonuçlar şu an eşit' : 'Yol değişti, sonuç da değişti'}</p>` + tablo(s) + `<p class="ak-not">${y}</p>`;
      lej([['mavi', 'C₁'], ['turuncu', 'C₂'], ['gri', 'F okları (kısaltılmış)'], ...(q.f ? [['mor', 'seviye eğrileri, üstünde f']] : [])]);
    }
    const lej = lejant(c, []);
    ciz();
  };

  // ================================================================ 2) delikli alanda kapalı tur: taranan açı
  const DF = (x, y) => [-y / (x * x + y * y), x / (x * x + y * y)];
  V.reg.delikTur = function (host) {
    const c = A.kart(host, 'Delikli alanda kapalı tur');
    const s = { x: 0, y: 0, r: 1.5 };
    let t = 0.35;
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-4.6, 4.6], y: [-3.7, 3.7], enCok: 430, aciklama: 'Orijini delik bir alan ve çember' });
    const kay = satir(c, 'ak-kaylar dort');
    const Kx = A.kaydir(kay, 'Merkezin x’i', { min: -3, max: 3, step: 0.25, val: s.x }, (v) => ((s.x = v), ciz()));
    const Ky = A.kaydir(kay, 'Merkezin y’si', { min: -2, max: 2, step: 0.25, val: s.y }, (v) => ((s.y = v), ciz()));
    A.kaydir(kay, 'Yarıçap', { min: 0.5, max: 2.5, step: 0.25, val: s.r }, (v) => ((s.r = v), ciz()));
    const Kt = A.kaydir(kay, 'Turun ne kadarı?', { min: 0, max: 1, step: 0.01, val: t, yaz: (v) => '%' + round(100 * v) }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const dg = satir(c);
    const dur = yurut(dg, 'Turu at', () => t, (v) => {
      t = v;
      Kt.set(v);
      ciz();
    }, 5);
    const git = (x, y) => () => {
      s.x = x;
      s.y = y;
      Kx.set(x);
      Ky.set(y);
      ciz();
    };
    A.dugme(dg, 'Deliği sar', git(0, 0));
    A.dugme(dg, 'Deliği dışarıda bırak', git(2.5, 1));
    function ciz() {
      const d = hypot(s.x, s.y);
      const r = (w) => [s.x + s.r * cos(2 * PI * w), s.y + s.r * sin(2 * PI * w)];
      const ustunde = abs(d - s.r) < 0.02;
      const ic = d < s.r;
      const aci = (son) => {
        let e = Math.atan2(...r(0).slice().reverse());
        const ilk = e;
        const N = 1500;
        for (let i = 1; i <= N; i++) {
          const p = r((son * i) / N);
          let y = Math.atan2(p[1], p[0]);
          y += 2 * PI * round((e - y) / (2 * PI));
          e = y;
        }
        return [ilk, e - ilk];
      };
      // oklar 1/r ile küçülür; uzaktakiler telefonda da görünsün diye en az 0,38 birim çizilir
      const L = oklar((x, y) => kat(max(0.38, 0.62 / hypot(x, y)) / hypot(x, y), [-y, x]), [-4, 4], [-3, 3], 1, (i, j) => !i && !j);
      L.push({ t: 'egri', f: r, s: [0, 1], renk: ic ? 'kirmizi' : 'yesil', kesik: true, ince: true });
      if (t > 0.005) L.push({ t: 'egri', f: r, s: [0, t], renk: ic ? 'kirmizi' : 'yesil' });
      const p = r(t);
      let a0 = 0;
      let da = 0;
      if (!ustunde) {
        [a0, da] = aci(t);
        L.push({ t: 'cizgi', p: [[0, 0], r(0)], renk: 'gri', ince: true, kesik: true }, { t: 'cizgi', p: [[0, 0], p], renk: 'mor' });
        if (abs(da) > 0.02) L.push({ t: 'egri', f: (w) => [(0.45 + 0.02 * abs(w)) * cos(a0 + w), (0.45 + 0.02 * abs(w)) * sin(a0 + w)], s: [0, da], renk: 'mor' });
      }
      L.push({ t: 'nokta', p, renk: ic ? 'kirmizi' : 'yesil', r: 5 }, { t: 'nokta', p: [0, 0], renk: 'gri', r: 5, ad: 'delik', yon: [-1, -1] });
      L.push(tutamac([s.x, s.y], 'mavi', (q) => git(max(-3, min(3, round(q[0] * 4) / 4)), max(-2, min(2, round(q[1] * 4) / 4)))()));
      D.ciz(L);
      if (ustunde) {
        D.aciklama('Çember orijinden geçiyor, integral tanımsız');
        sag.innerHTML = '<p class="ak-hukum orta">Eğri deliğin tam üstünden geçiyor</p><p class="ak-not">Orijinde payda 0, alan tanımsız. Bu eğri boyunca integral yazılamaz. Merkezi ya da yarıçapı biraz değiştir.</p>';
        return;
      }
      const tam = ic ? '2π ≈ 6,283' : '0';
      D.aciklama(`Çember deliği ${ic ? 'sarıyor' : 'sarmıyor'}, tam tur integrali ${tam}`);
      sag.innerHTML =
        `<p class="ak-hukum ${ic ? 'ko' : 'iyi'}">${ic ? 'Delik içeride: tur 2π' : 'Delik dışarıda: tur 0'}</p>` +
        tablo([
          ['Q<sub>x</sub> − P<sub>y</sub> (orijin dışında)', '0'],
          ['Orijinin merkeze uzaklığı', say(d)],
          ['Yarıçap', say(s.r)],
          ['Buraya kadar integral = taranan açı', say(da, 3) + ' rad', 0, isr(da)],
          ['Tam tur', tam, 1],
        ]) +
        `<p class="ak-not">${ic
          ? 'Mor çubuk orijinden sana bakan ibredir. Tur bitince aynı noktadasın, ama ibre <b>tam bir tur</b> attı: açı 2π arttı. Test (Q<sub>x</sub> = P<sub>y</sub>) geçtiği hâlde kapalı tur 0 değil. Çünkü bölgede delik var.'
          : 'İbre bir o yana bir bu yana sallanıp aynı açıya dönüyor: artılar ve eksiler birbirini götürüyor. Çemberin içinde delik yok, Green uygulanır ve 0 verir.'}</p>`;
    }
    ciz();
    lejant(c, [['mor', 'orijinden noktaya ibre ve taranan açı'], ['kirmizi', 'deliği saran tur'], ['yesil', 'deliği sarmayan tur'], ['gri', 'F okları (kısaltılmış)']]);
  };

  // ================================================================ 3) potansiyel bulma oynatıcısı
  const a_ = (a) => `<sub>${a}</sub>`;
  const P_ = (s) => `<span class="k20-t r-mavi">${s}</span>`;
  const Q_ = (s) => `<span class="k20-t r-yesil">${s}</span>`;
  const R_ = (s) => `<span class="k20-t r-turuncu">${s}</span>`;
  const gx = (s) => `<span class="k20-t r-gri">${s}</span>`;
  const sart = (p, q, r) => [`f${a_('x')} = ${p}`, `f${a_('y')} = ${q}`, `f${a_('z')} = ${r}`];
  const POT = {
    s201: {
      ad: 'Soru 20.1',
      sart: sart('2xy + z²', 'x² + 2yz', 'y² + 2xz'),
      a: [
        [`P${a_('y')} = 2x = Q${a_('x')}, &nbsp; P${a_('z')} = 2z = R${a_('x')}, &nbsp; Q${a_('z')} = 2y = R${a_('y')}`, 'test: üçü de tuttu', '<b>Önce test.</b> Her bileşeni ötekinin harfine göre türet. Üçü de eşit: bir potansiyel var, aramaya değer.', gx('?'), [0, 0, 0]],
        ['f = ∫ (2xy + z²) dx = x²y + xz² + g(y, z)', 'P’yi x’e göre integre et', '<b>Birinci şart tamam.</b> Sabit yerine g(y, z) yazdık: içinde x olmayan her şey, x’e göre türevde kaybolmuş olabilir.', P_('x²y + xz²') + ' + ' + gx('g(y, z)'), [1, 0, 0]],
        [`f${a_('y')} = x² + g${a_('y')} = x² + 2yz`, 'y’ye göre türet, Q’ya eşitle', 'x² iki tarafta da var, gider. Geriye kalan eksik parça g’nin türevidir. <b>İçinde x kalmadı</b>, bu iyi işaret.', P_('x²y + xz²') + ' + ' + gx('g(y, z)'), [1, 0, 0]],
        [`g${a_('y')} = 2yz &nbsp;⇒&nbsp; g = y²z + h(z)`, 'y’ye göre integre et', '<b>İkinci şart tamam.</b> Bu kez yalnız z içeren terimler kaybolmuş olabilir: h(z) yazdık.', P_('x²y + xz²') + ' + ' + Q_('y²z') + ' + ' + gx('h(z)'), [1, 1, 0]],
        [`f${a_('z')} = 2xz + y² + h′(z) = y² + 2xz`, 'z’ye göre türet, R’ye eşitle', '2xz ve y² iki tarafta da var. h′(z) = 0 kalır, h sabittir.', P_('x²y + xz²') + ' + ' + Q_('y²z') + ' + ' + gx('h(z)'), [1, 1, 0]],
        ['h = 0 seç: &nbsp; f = x²y + xz² + y²z', 'potansiyel bulundu', '<b>Üç şart da tamam.</b> Sabit, uçların farkında kendini götürür. 0 almak serbest.', P_('x²y + xz²') + ' + ' + Q_('y²z'), [1, 1, 1]],
        ['f(1, 2, 3) − f(0, 0, 0) = (2 + 9 + 12) − 0 = 23', 'temel teorem', '<b>Yol hiç gerekmedi.</b> Bitiş eksi başlangıç.', P_('x²y + xz²') + ' + ' + Q_('y²z'), [1, 1, 1]],
      ],
    },
    ek3: {
      ad: 'Ek 3: h boş değil',
      sart: sart('2xy³', '3x²y² + z', 'y + 2e<sup>2z</sup>'),
      a: [
        [`P${a_('y')} = 6xy² = Q${a_('x')}, &nbsp; P${a_('z')} = 0 = R${a_('x')}, &nbsp; Q${a_('z')} = 1 = R${a_('y')}`, 'test: üçü de tuttu', '<b>Önce test.</b> Alan korunumlu.', gx('?'), [0, 0, 0]],
        ['f = ∫ 2xy³ dx = x²y³ + g(y, z)', 'P’yi x’e göre integre et', '<b>Birinci şart tamam.</b> y³ burada sabit çarpan.', P_('x²y³') + ' + ' + gx('g(y, z)'), [1, 0, 0]],
        [`3x²y² + g${a_('y')} = 3x²y² + z &nbsp;⇒&nbsp; g = yz + h(z)`, 'y’ye göre türet, Q’ya eşitle', '<b>İkinci şart tamam.</b> z sabit gibi davranır, y’ye göre ilkeli yz.', P_('x²y³') + ' + ' + Q_('yz') + ' + ' + gx('h(z)'), [1, 1, 0]],
        ['y + h′(z) = y + 2e<sup>2z</sup> &nbsp;⇒&nbsp; h = e<sup>2z</sup>', 'z’ye göre türet, R’ye eşitle', '<b>Üçüncü şart tamam.</b> h bu kez sabit değil. h(z)’yi yazmayı unutsaydın bu terim kaybolacaktı.', P_('x²y³') + ' + ' + Q_('yz') + ' + ' + R_('e<sup>2z</sup>'), [1, 1, 1]],
        ['f(2, 1, 1) − f(1, 1, 0) = (5 + e²) − 2 = 3 + e²', 'temel teorem', 'f(1, 1, 0) = 1 + 0 + e⁰ = 2. <b>e⁰ = 1</b>, sıfır değil.', P_('x²y³') + ' + ' + Q_('yz') + ' + ' + R_('e<sup>2z</sup>'), [1, 1, 1]],
      ],
    },
    s202: {
      ad: 'Soru 20.2',
      sart: sart('yz', 'xz', 'xy'),
      a: [
        [`P${a_('y')} = z = Q${a_('x')}, &nbsp; P${a_('z')} = y = R${a_('x')}, &nbsp; Q${a_('z')} = x = R${a_('y')}`, 'test: üçü de tuttu', '<b>Önce test.</b> Alan korunumlu.', gx('?'), [0, 0, 0]],
        ['f = ∫ yz dx = xyz + g(y, z)', 'P’yi x’e göre integre et', '<b>Birinci şart tamam.</b>', P_('xyz') + ' + ' + gx('g(y, z)'), [1, 0, 0]],
        [`xz + g${a_('y')} = xz &nbsp;⇒&nbsp; g${a_('y')} = 0 &nbsp;⇒&nbsp; g = h(z)`, 'y’ye göre türet, Q’ya eşitle', '<b>İkinci şart zaten sağlanmış.</b> Eksik parça yok, g’de y yok.', P_('xyz') + ' + ' + gx('h(z)'), [1, 1, 0]],
        ['xy + h′(z) = xy &nbsp;⇒&nbsp; h′ = 0', 'z’ye göre türet, R’ye eşitle', '<b>Üçüncü şart da hazır.</b> h = 0 seç.', P_('xyz'), [1, 1, 1]],
        ['f(2, 3, 1) − f(1, 1, 1) = 6 − 1 = 5', 'temel teorem', 'Başlangıç orijin değil: <b>f(A) = 1’i çıkarmayı unutma.</b>', P_('xyz'), [1, 1, 1]],
      ],
    },
    defter: {
      ad: 'Defterdeki yazım hatası',
      sart: sart('2xy + z²', 'x² + yz', 'y² + 2xz'),
      a: [
        [`P${a_('y')} = 2x = Q${a_('x')}, &nbsp; P${a_('z')} = 2z = R${a_('x')}`, 'test: ilk ikisi tuttu', 'Defterde Q = x² + yz yazılmış, 2 düşmüş. İlk iki eşitlik yine tutar. <b>Burada durursan yanılırsın.</b>', gx('?'), [0, 0, 0]],
        [`Q${a_('z')} = y, &nbsp; R${a_('y')} = 2y`, 'test: eşit değil', '<b>Üçüncü eşitlik bozuk.</b> Bu hâliyle alan korunumlu değil. Yine de devam edip nerede tıkandığını görelim.', gx('?'), [0, 0, 0]],
        [`f = x²y + xz² + g(y, z), &nbsp; g${a_('y')} = yz &nbsp;⇒&nbsp; g = y²z/2 + h(z)`, 'ilk iki şart', 'Buraya kadar sorun görünmüyor.', P_('x²y + xz²') + ' + ' + Q_('y²z/2') + ' + ' + gx('h(z)'), [1, 1, 0]],
        [`2xz + y²/2 + h′(z) = y² + 2xz &nbsp;⇒&nbsp; h′(z) = y²/2`, 'olamaz', '<b>Çelişki.</b> Solda yalnız z’ye bağlı bir ifade, sağda y var. Böyle bir h yoktur. Test bunu baştan söylemişti.', gx('yok'), [1, 1, -1]],
      ],
    },
  };
  V.reg.potAdim = function (host) {
    const P = new V.Player(host, {
      views: Object.entries(POT).map(([k, q]) => [k, q.ad]),
      stageClass: 'ak-sahne',
      render(f, sure, O) {
        const q = POT[O.view];
        const w = q.a[f.i];
        O.stage.innerHTML =
          `<div class="k20-pg"><ol class="k1-sat">${q.a.slice(0, f.i + 1).map(([a, b], i) => `<li class="${i === f.i ? 'son' : ''}"><span class="ak-h">${a}</span><small>${b}</small></li>`).join('')}</ol>` +
          `<div><p class="k20-f">Şu anki f:<br>${w[3]}</p>${tablo(q.sart.map((s, i) => [s, w[4][i] > 0 ? '✓ tamam' : w[4][i] < 0 ? '✗ olmuyor' : 'bekliyor', 0, w[4][i] > 0 ? 'ar' : w[4][i] < 0 ? 'ek' : '']))}</div></div>`;
      },
    });
    P.card.classList.add('ak', 'k20-seg');
    P.msg.setAttribute('aria-live', 'polite');
    P.delay = function () {
      return 5500 / [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8][this.speed];
    };
    const yukle = (k) => P.load(POT[k].a.map((w, i) => ({ msg: w[2], i })));
    const eski = P.setView;
    P.setView = (k) => {
      eski(k);
      yukle(k);
    };
    yukle('s201');
    lejant(P.card, [['mavi', 'x’e göre integralden gelen'], ['yesil', 'y adımında eklenen'], ['turuncu', 'z adımında eklenen'], ['gri', 'henüz bilinmeyen']]);
  };

  // ================================================================ 4) küçük kareler: iç kenarlar silinir
  const KA = {
    kare2: { ad: 'Q = x²', F: (x) => [0, x * x], d: (x) => 2 * x, dy: '2x' },
    girdap: { ad: '−y i + x j', F: (x, y) => [-y, x], d: () => 2, dy: '2' },
    kor: { ad: '2xy i + x² j', F: (x, y) => [2 * x * y, x * x], d: () => 0, dy: '0' },
  };
  const KB = {
    kare: { ad: 'Kare', a: 0, b: 2, n: [1, 2, 4, 8], ic: () => true, tam: { kare2: 8, girdap: 8, kor: 0 } },
    l: { ad: 'L biçimi', a: 0, b: 2, n: [2, 4, 8, 16], ic: (x, y) => x < 1 || y < 1, tam: { kare2: 5, girdap: 6, kor: 0 } },
    daire: { ad: 'Daire', a: -2, b: 2, n: [2, 4, 8, 16], ic: (x, y) => x * x + y * y < 4, tam: { kare2: 0, girdap: 8 * PI, kor: 0 } },
  };
  // her karenin dört yönlü kenarı; karşıtı da listedeyse iç kenardır
  const kareler = (q, F, n) => {
    const h = (q.b - q.a) / n;
    const K = [];
    const E = new Map();
    // kenar boyunca F ikinci dereceden: Simpson tam sonuç verir
    const ken = (p, s) => {
      const d = cik(s, p);
      const o = kat(0.5, top(p, s));
      return nok(kat(1 / 6, top(top(F(...p), kat(4, F(...o))), F(...s))), d);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [x, y] = [q.a + i * h, q.a + j * h];
        if (!q.ic(x + h / 2, y + h / 2)) continue;
        const k = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        let T = 0;
        k.forEach((u, e) => {
          const w = k[(e + 1) % 4];
          const [p, s] = [u, w].map(([a, b]) => [q.a + a * h, q.a + b * h]);
          const v = ken(p, s);
          T += v;
          E.set(u + '>' + w, { p, s, v, ters: w + '>' + u, o: [x + h / 2, y + h / 2] });
        });
        K.push({ o: [x + h / 2, y + h / 2], T });
      }
    const ke = [...E.values()].map((e) => ({ ...e, ic: E.has(e.ters) }));
    return { K, E: ke, h };
  };
  V.reg.kareBol = function (host) {
    const c = A.kart(host, 'Küçük karelere böl: iç kenarlar birbirini götürür');
    let k = 'kare2';
    let b = 'kare';
    let ad = 1;
    let bol = 1;
    secici(c, 'Alan', Object.entries(KA).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), ciz()));
    secici(c, 'Bölge', Object.entries(KB).map(([a, q]) => [a, q.ad]), b, (v) => ((b = v), ciz()));
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: [-0.35, 2.55], y: [-0.35, 2.45], oran: 0.95, enCok: 430, cetvel: true, izgara: false, aciklama: 'Karelere bölünmüş bölge' });
    secici(c, 'Aşama', [['1', '1. Her kare bir tur'], ['2', '2. Ortak kenarlar'], ['3', '3. Yalnız sınır']], '1', (v) => ((ad = +v), ciz()));
    const Kn = A.kaydir(satir(c, 'ak-kaylar'), 'Bir sıradaki kare sayısı', { min: 0, max: 3, step: 1, val: bol, yaz: (v) => String(KB[b].n[v]) }, (v) => ((bol = v), ciz()));
    function ciz() {
      const q = KB[b];
      const F = KA[k].F;
      Kn.set(bol);
      const n = q.n[bol];
      const { K, E, h } = kareler(q, F, n);
      D.x = q.a < 0 ? [-2.6, 2.7] : [-0.35, 2.55];
      D.y = q.a < 0 ? [-2.55, 2.55] : [-0.35, 2.45];
      const L = [];
      const az = n * (q.a < 0 ? 0.5 : 1) <= 8 && n <= 8;
      if (ad !== 1) L.push(...K.map((z) => ({ t: 'cokgen', p: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((w) => top(z.o, kat(h / 2, w))), renk: 'yesil', donuk: 0.12 })));
      E.forEach((e) => L.push({ t: 'cizgi', p: [e.p, e.s], renk: e.ic || ad === 1 ? 'gri' : 'yesil', ince: e.ic || ad === 1 }));
      if (b === 'daire') L.push({ t: 'egri', f: (s) => [2 * cos(s), 2 * sin(s)], s: [0, 2 * PI], renk: 'mor', kesik: true, ince: true });
      E.forEach((e) => {
        if (!az && (e.ic || ad === 1)) return;
        if (ad === 3 && e.ic) return;
        const ip = ad === 3 || (ad === 2 && !e.ic) ? 0 : 0.13; // iç kenarların okları karenin içine çekilir
        const orta = top(kat(1 - ip, kat(0.5, top(e.p, e.s))), kat(ip, e.o));
        const d = kat(0.33, cik(e.s, e.p));
        L.push({ t: 'vektor', a: cik(orta, d), u: kat(2, d), renk: ad === 1 ? 'mavi' : e.ic ? 'kirmizi' : 'yesil', ince: n > 4 || e.ic });
      });
      if (ad === 1 && n <= 4) K.forEach((z) => L.push({ t: 'nokta', p: z.o, r: 0.01, renk: 'gri' }, { t: 'etiket', p: z.o, ad: say(z.T), renk: 'kirmizi' }));
      D.ciz(L);
      const T = K.reduce((a, z) => a + z.T, 0);
      const ic = E.filter((e) => e.ic);
      const ds = E.filter((e) => !e.ic);
      const DT = ds.reduce((a, e) => a + e.v, 0);
      const IT = ic.reduce((a, e) => a + e.v, 0);
      const tam = q.tam[k];
      D.aciklama(`${K.length} kare. Karelerin toplamı ${say(T)}, dış sınır ${say(DT)}`);
      const dr = b === 'daire';
      sag.innerHTML =
        `<p class="ak-hukum ${ad === 3 ? 'iyi' : 'orta'}">${ad === 1 ? `${K.length} kare, ${K.length} ayrı tur` : ad === 2 ? (ic.length ? `${ic.length / 2} ortak kenar silindi` : 'Tek kare: ortak kenar yok') : 'Geriye dış sınır kaldı'}</p>` +
        tablo([
          ['Karelerdeki turların toplamı', say(T), ad === 1],
          [`Ortak kenarlar (${ic.length / 2} çift)`, say(IT), ad === 2],
          [dr ? 'Basamaklı dış sınırda bir tur' : 'Dış sınırda bir tur', say(DT), ad === 3],
          [`∬ (Q<sub>x</sub> − P<sub>y</sub>) dA, ${dr ? 'gerçek daire' : 'bütün bölge'}`, say(tam) + (dr && k === 'girdap' ? ' (8π)' : '')],
        ]) +
        `<p class="ak-not">${
          ad === 1
            ? `Her kare saat yönünün tersine dolaşılıyor. Bir karenin turu yaklaşık (Q<sub>x</sub> − P<sub>y</sub>) · alan kadardır; burada Q<sub>x</sub> − P<sub>y</sub> = ${KA[k].dy}. ${k === 'kare2' ? 'Sağdaki kareler daha büyük değer veriyor, çünkü 2x sağa gittikçe büyüyor.' : k === 'girdap' ? 'Dönme her yerde aynı, bütün kareler eşit.' : 'Alan korunumlu: her karede tur 0.'}`
            : ad === 2
              ? 'Kırmızı oklara bak: aynı kenardan biri bir yöne, komşusu ters yöne geçiyor. Değerleri zıt işaretli, toplamları 0. Kareleri küçültsen de bu değişmez.'
              : 'Silinmeyen kenarların öbür yanında kare yok. Kalan oklar birleşip sınırda saat yönünün tersine tek bir tur oluyor: <b>karelerin toplamı = sınır turu</b>.'
        }${dr ? ` Daire tam karelere bölünmez. Kareler küçüldükçe basamaklı bölge daireye yaklaşır${k === 'kare2' ? '. Burada toplam 0: 2x sağ yarıda artı, sol yarıda eksi, ikisi birbirini siliyor' : ''}${k === 'girdap' ? ` ve ${say(DT)} sayısı 8π ≈ 25,13’e gider` : ''}.` : ''}</p>`;
    }
    ciz();
    lejant(c, [['mavi', 'karelerin turları'], ['kirmizi', 'silinen ortak kenarlar'], ['yesil', 'dış sınır']]);
  };

  // ================================================================ 5) sınırda tur ve taranan bölge
  const kirik = (p) => (t) => {
    const n = p.length;
    const s = min(n - 1e-12, max(0, t * n));
    const i = Math.floor(s);
    return top(kat(1 - (s - i), p[i]), kat(s - i, p[(i + 1) % n]));
  };
  const cember = (r) => (t) => [r * cos(2 * PI * t), r * sin(2 * PI * t)];
  const ST = {
    s203: { ad: 'Soru 20.3', x: [-2.9, 2.9], y: [-2.5, 2.5], r: cember(2), o: [0, 0], F: (x, y) => [2 * y + Math.exp(x * x), 5 * x - sin(y * y)], d: () => 3, dy: '3', tam: '12π ≈ 37,70', v: 12 * PI, not: 'Q<sub>x</sub> − P<sub>y</sub> = 3 sabit: turuncu sayı, taranan alanın 3 katı. Mavi eğri dalgalı gidiyor, çünkü e<sup>x²</sup> ara noktalarda büyük katkı veriyor. Tur kapanınca o katkılar siliniyor.' },
    s204: {
      ad: 'Soru 20.4', x: [-1.45, 1.45], y: [-0.45, 1.5], o: [0, 0.4],
      r: (t) => (t < 0.5 ? [cos(2 * PI * t), sin(2 * PI * t)] : [-1 + 4 * (t - 0.5), 0]),
      F: (x, y) => { const g = hypot(x, y); return [g, y < 1e-9 ? 0 : y * (x * y + Math.log(x + g))]; },
      d: (x, y) => y * y, dy: 'y²', tam: 'π/8 ≈ 0,393', v: PI / 8, not: 'Önce yay, sonra çap dolaşılıyor. Yay boyunca mavi sayı eksiye iniyor, çapta geri geliyor ve π/8’de bitiyor. Turuncu hep artıyor, çünkü y² eksi olmaz.',
    },
    s205: { ad: 'Soru 20.5', x: [-1.5, 1.5], y: [-1.3, 1.3], r: cember(1), o: [0, 0], F: (x, y) => [x - y, x + y], d: () => 2, dy: '2', tam: '2π ≈ 6,283', v: 2 * PI, not: 'Burada iki sayı yol boyunca da eşit gidiyor. Çünkü P dx + Q dy = 1 dt çıkmıştı ve taranan dilimin alanı t/2. Bu bir rastlantı: öbür sorulara geç, ortada ayrılıyorlar.' },
    s206: { ad: 'Soru 20.6', x: [-0.5, 2.6], y: [-0.7, 1.7], r: kirik([[0, 0], [2, 0], [2, 1], [0, 1]]), o: [1, 0.5], F: (x, y) => [y ** 3 - x, x ** 3 + y], d: (x, y) => 3 * x * x - 3 * y * y, dy: '3x² − 3y²', tam: '6', v: 6, not: 'Dört kenarın katkısı sırayla −2; 8,5; 0; −0,5. Toplamı 6. Turuncu sayı da bölge tamamlanınca 6 oluyor.' },
    ek12: { ad: 'Ek 12', x: [-0.9, 1.9], y: [-0.3, 2.3], r: kirik([[0, 0], [1, 0], [1, 2]]), o: [2 / 3, 2 / 3], F: (x, y) => [x * y, x * x], d: (x) => x, dy: 'x', tam: '2/3 ≈ 0,667', v: 2 / 3, not: 'Taban 0, sağ kenar +2, eğik kenar −4/3 veriyor. Toplamı 2/3.' },
  };
  const ST_N = 1200;
  const stHesap = (q, ters) => {
    const r = ters ? (t) => q.r(1 - t) : q.r;
    const H = [[0, 0]];
    let p = r(0);
    let [a, b] = [0, 0];
    for (let i = 1; i <= ST_N; i++) {
      const s = r(i / ST_N);
      const o = r((i - 0.5) / ST_N);
      a += nok(q.F(...o), cik(s, p));
      const S = abs((p[0] - q.o[0]) * (s[1] - q.o[1]) - (s[0] - q.o[0]) * (p[1] - q.o[1])) / 2;
      const or = [[q.o, p], [p, s], [s, q.o]].map(([u, w]) => q.d(...kat(0.5, top(u, w))));
      b += (S * (or[0] + or[1] + or[2])) / 3;
      H.push([a, b]);
      p = s;
    }
    return { r, H };
  };
  V.reg.sinirTur = function (host) {
    const c = A.kart(host, 'Sınırda tur ve taranan bölge');
    let k = 's203';
    let ters = false;
    let t = 0.4;
    let h = stHesap(ST[k], ters);
    const yenile = () => {
      h = stHesap(ST[k], ters);
      ciz();
    };
    secici(c, 'Soru', Object.entries(ST).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), yenile()));
    secici(c, 'Yön', [['d', 'Saat yönünün tersi'], ['t', 'Saat yönü']], 'd', (v) => ((ters = v === 't'), yenile()));
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: ST[k].x, y: ST[k].y, oran: 0.84, enCok: 420, aciklama: 'Kapalı eğri ve çevrelediği bölge' });
    const Kt = A.kaydir(satir(c, 'ak-kaylar'), 'Turun ne kadarı?', { min: 0, max: 1, step: 0.005, val: t, yaz: (v) => '%' + round(100 * v) }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const dur = yurut(satir(c), 'Turu at', () => t, (v) => {
      t = v;
      Kt.set(v);
      ciz();
    }, 6);
    const grafik = () => {
      const [W, Y] = [340, 150];
      const d = h.H.flat();
      let [lo, hi] = [min(0, ...d), max(0, ...d)];
      const pay = (hi - lo) * 0.1;
      lo -= pay;
      hi += pay;
      const X = (s) => 12 + (W - 24) * s;
      const Z = (v) => 20 + ((Y - 38) * (hi - v)) / (hi - lo);
      const yol = (i, son) => 'M' + h.H.filter((_, j) => j % 10 === 0 && j <= son * ST_N + 1e-6).map((v, j) => f1(X((j * 10) / ST_N)) + ',' + f1(Z(v[i]))).join('L');
      const v = h.H[round(t * ST_N)];
      return (
        `<svg class="k20-svg" viewBox="0 0 ${W} ${Y}" role="img" aria-label="Tur ilerledikçe iki integralin birikmesi"><path class="ek" d="M8,${f1(Z(0))}H${W - 8}"/>` +
        [[1, 'turuncu'], [0, 'mavi']].map(([i, r]) => `<path class="so r-${r}" d="${yol(i, 1)}"/><path class="ck r-${r}" d="${yol(i, t)}"/><circle class="nk r-${r}" cx="${f1(X(t))}" cy="${f1(Z(v[i]))}" r="4.5"/>`).join('') +
        `<text x="12" y="13">biriken değer</text><text x="12" y="${Y - 4}">başlangıç</text><text x="${W - 12}" y="${Y - 4}" text-anchor="end">tam tur</text></svg>`
      );
    };
    function ciz() {
      const q = ST[k];
      D.x = q.x;
      D.y = q.y;
      const N = 160;
      const ps = [];
      for (let i = 0; i <= N; i++) ps.push(h.r((t * i) / N));
      const tm = [];
      for (let i = 0; i <= N; i++) tm.push(h.r(i / N));
      const L = [{ t: 'cizgi', p: tm, renk: 'gri', ince: true }];
      if (t > 0.004) {
        for (let i = 0; i < N; i += 4) L.push({ t: 'cokgen', p: [q.o, ...ps.slice(i, i + 5)], renk: 'turuncu', donuk: 0.26 });
        L.push({ t: 'cizgi', p: ps, renk: 'mavi' });
      }
      const g = (q.x[1] - q.x[0]) * 0.13;
      [0.12, 0.4, 0.55, 0.87].forEach((s) => {
        const a = h.r(s);
        const u = cik(h.r(s + 0.01), a);
        L.push({ t: 'vektor', a, u: kat(g / boy(u), u), renk: s < t ? 'mavi' : 'gri', ince: s >= t });
      });
      L.push({ t: 'nokta', p: h.r(t), renk: 'kirmizi', r: 5.5 });
      D.ciz(L);
      const [a, b] = h.H[round(t * ST_N)];
      const bit = t > 0.9975;
      const sn = (v) => say(v, 3);
      D.aciklama(`${q.ad}: turun yüzde ${round(100 * t)} kadarı. Sınırda biriken ${sn(a)}, taranan bölgede biriken ${sn(b)}`);
      sag.innerHTML =
        `<p class="ak-hukum ${!bit ? 'orta' : ters ? 'ko' : 'iyi'}">${!bit ? 'Tur bitmedi: eğri henüz kapalı değil' : ters ? 'Büyüklük aynı, işaret ters' : 'Tur kapandı: iki sayı eşit'}</p>` +
        grafik() +
        tablo([
          ['<span class="k20-m r-mavi"></span>Sınır boyunca ∫ P dx + Q dy', sn(a), bit],
          [`<span class="k20-m r-turuncu"></span>Taranan bölgede ∬ ${q.dy.length > 2 ? `(${q.dy})` : q.dy} dA`, sn(b), bit],
          ['Green’e göre tam tur', (ters ? '−' : '') + (ters && /≈/.test(q.tam) ? q.tam.replace('≈ ', '≈ −') : q.tam)],
        ]) +
        `<p class="ak-not">${
          ters
            ? 'Bölge aynı, bölge integrali de aynı. Yalnız dolaşma yönü ters. Mavi sayı eksi işaretle bitiyor: saat yönünde ∮ = −∬ (Q<sub>x</sub> − P<sub>y</sub>) dA.'
            : bit || t < 0.004
              ? q.not
              : 'Yolun ortasında iki sayının eşit olması gerekmez: Green teoremi yalnız <b>kapalı</b> eğri için geçerli. Turu tamamla ve uçtaki iki noktaya bak. ' + (k === 's205' ? q.not : '')
        }</p>`;
    }
    ciz();
    lejant(c, [['mavi', 'sınır integrali'], ['turuncu', 'taranan bölge ve bölge integrali']]);
  };

  // ================================================================ 6) alan formülü: taranan üçgenler
  const AT = {
    elips: { ad: 'Elips (Soru 20.7)', x: [-3.9, 3.9], y: [-3.4, 3.4], r: (t) => [2 * cos(2 * PI * t), 3 * sin(2 * PI * t)], tam: '6π ≈ 18,85', not: 'Orijin içeride ve ip hep aynı yöne dönüyor. Bütün üçgenler artı. ½(x dy − y dx) = 3 dt çıktığı için alan düzgün hızla büyüyor.' },
    kayik: { ad: 'Orijini sarmayan çember', x: [-0.7, 5], y: [-2.5, 2.5], r: (t) => [3 + 1.5 * cos(2 * PI * t), 1.5 * sin(2 * PI * t)], tam: '2,25π ≈ 7,069', not: 'Nokta uzak kenarda yukarı çıkarken ip saat yönünün tersine döner: artı. Yakın kenarda geri inerken saat yönünde döner: eksi. Eksi kısım, çemberin dışında kalan fazlalığı siler. Geriye yalnız çemberin içi kalır.' },
    ucgen: { ad: 'Üçgen (Ek 17)', x: [-0.9, 6], y: [-0.5, 5.5], r: kirik([[1, 1], [4, 2], [2, 5]]), tam: '11/2 = 5,5', not: 'Kenarların katkısı sırayla −1; +8; −1,5. (Ek 17’deki −2, 16 ve −3’ün yarıları.) İlk ve son kenarda ip saat yönünde döndüğü için eksi.' },
    astroid: { ad: 'Astroid (Ek 18)', x: [-1.35, 1.35], y: [-1.15, 1.15], r: (t) => [cos(2 * PI * t) ** 3, sin(2 * PI * t) ** 3], tam: '3π/8 ≈ 1,178', not: 'Sivri uçların yakınında üçgenler çok ince, alan yavaş büyüyor. Uçların arasında hızlanıyor.' },
  };
  V.reg.alanTara = function (host) {
    const c = A.kart(host, 'Alan formülü: ipin taradığı üçgenler');
    let k = 'elips';
    let t = 0.3;
    secici(c, 'Eğri', Object.entries(AT).map(([a, q]) => [a, q.ad]), k, (v) => ((k = v), ciz()));
    const [sol, sag] = iki(c);
    const D = V.Duzlem(sol, { x: AT[k].x, y: AT[k].y, oran: 0.87, enCok: 420, aciklama: 'Orijinden eğriye ip ve taranan alan' });
    const Kt = A.kaydir(satir(c, 'ak-kaylar'), 'Turun ne kadarı?', { min: 0, max: 1, step: 0.005, val: t, yaz: (v) => '%' + round(100 * v) }, (v) => {
      dur();
      t = v;
      ciz();
    });
    const dur = yurut(satir(c), 'Turu at', () => t, (v) => {
      t = v;
      Kt.set(v);
      ciz();
    }, 6);
    function ciz() {
      const q = AT[k];
      D.x = q.x;
      D.y = q.y;
      const N = 1200;
      const son = round(t * N);
      let [ar, ek] = [0, 0];
      const L = [];
      const tm = [];
      for (let i = 0; i <= 200; i++) tm.push(q.r(i / 200));
      let p = q.r(0);
      let par = [];
      let yon = 0;
      const bitir = () => {
        if (par.length > 1) {
          for (let i = 0; i < par.length - 1; i += 12) L.push({ t: 'cokgen', p: [[0, 0], ...par.slice(i, i + 13)], renk: yon > 0 ? 'yesil' : 'kirmizi', donuk: 0.3 });
        }
      };
      for (let i = 1; i <= son; i++) {
        const s = q.r(i / N);
        const S = (p[0] * s[1] - s[0] * p[1]) / 2;
        if (S > 0) ar += S;
        else ek += S;
        if (S * yon <= 0) {
          bitir();
          par = [p];
          yon = S > 0 ? 1 : -1;
        }
        par.push(s);
        p = s;
      }
      bitir();
      L.push({ t: 'cizgi', p: tm, renk: 'mavi' });
      const g = (q.x[1] - q.x[0]) * 0.1;
      [0.12, 0.4, 0.85].forEach((s) => {
        const a = q.r(s);
        const u = cik(q.r(s + 0.01), a);
        L.push({ t: 'vektor', a, u: kat(g / boy(u), u), renk: 'mavi' });
      });
      L.push({ t: 'cizgi', p: [[0, 0], q.r(t)], renk: 'mor' }, { t: 'nokta', p: q.r(t), renk: 'mor', r: 5.5 });
      D.ciz(L);
      const bit = t > 0.9975;
      D.aciklama(`Taranan net alan ${say(ar + ek, 3)}`);
      sag.innerHTML =
        `<p class="ak-hukum ${bit ? 'iyi' : 'orta'}">${bit ? 'Tur kapandı: net değer alanın kendisi' : 'İp eğriyi izliyor'}</p>` +
        tablo([
          ['Artı üçgenler (ip saat yönünün tersine döner)', say(ar, 3), 0, 'ar'],
          ['Eksi üçgenler (ip saat yönünde döner)', say(ek, 3), 0, 'ek'],
          ['Net: ½ ∫ (x dy − y dx)', say(ar + ek, 3), 1],
          ['Gerçek alan', q.tam],
        ]) +
        `<p class="ak-not">${q.not}</p>`;
    }
    ciz();
    lejant(c, [['mor', 'orijinden çekilen ip'], ['yesil', 'artı taranan'], ['kirmizi', 'eksi taranan']]);
  };
})();

/* Konu 21 arayüzleri: tegetParca, egimOran, kureDilim, agAkis, kureAki
   Hesap işlevleri BZV.k21 içinde durur, tex/dogrula/konu21.py bunları node ile denetler. */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, vek, m, nok, carp, top, kat, boy } = A;
  const { sin, cos, sqrt, abs, PI, round, max, min } = Math;
  const RAD = PI / 180;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const der = (t) => say(t, 0) + '°';

  // ---------------------------------------------------------------- hesaplar
  // her yüzey: r(u,v), ru, rv, aralıklar, şekildeki parça boyu (du, dv), açı mı
  const YUZEY = {
    duzlem: {
      ad: 'Düzlem', p: ['x', 'y'], u: [-1, 1.5], v: [-1, 1.5], d: [0.7, 0.7], ilk: [0.3, 0.3],
      r: (x, y) => [x, y, 2 - x - y], ru: () => [1, 0, -1], rv: () => [0, 1, -1],
      den: 'z = 2 − x − y', genel: '√3', not: 'Düzlemin eğimi her yerde aynıdır. Noktayı nereye götürürsen götür, paralelkenar ve √3 sayısı değişmez.',
    },
    paraboloid: {
      ad: 'Paraboloid', p: ['x', 'y'], u: [-1, 1], v: [-1, 1], d: [0.4, 0.4], ilk: [-0.7, -0.2],
      r: (x, y) => [x, y, x * x + y * y], ru: (x) => [1, 0, 2 * x], rv: (x, y) => [0, 1, 2 * y],
      den: 'z = x² + y²', genel: '√(1 + 4x² + 4y²)', not: 'Dipte yüzey yataydır, sayı 1\'dir. Kenara gittikçe duvar dikleşir ve aynı karenin üstündeki parça büyür.',
    },
    silindir: {
      ad: 'Silindir', p: ['θ', 'z'], ac: [1, 0], u: [0, 2 * PI], v: [0, 2.6], d: [0.45, 0.6], ilk: [40 * RAD, 1],
      r: (t, z) => [1.5 * cos(t), 1.5 * sin(t), z], ru: (t) => [-1.5 * sin(t), 1.5 * cos(t), 0], rv: () => [0, 0, 1],
      den: 'x² + y² = a², a = 1,5', genel: 'a = 1,5', not: 'Silindir açılınca düz bir dikdörtgen olur. Hiçbir yer öbüründen daha çok gerilmez, sayı her noktada a\'dır.',
    },
    kure: {
      ad: 'Küre', p: ['φ', 'θ'], ac: [1, 1], u: [0, PI], v: [0, 2 * PI], d: [0.35, 0.45], ilk: [60 * RAD, 40 * RAD],
      r: (f, t) => [2 * sin(f) * cos(t), 2 * sin(f) * sin(t), 2 * cos(f)], ru: (f, t) => [2 * cos(f) * cos(t), 2 * cos(f) * sin(t), -2 * sin(f)], rv: (f, t) => [-2 * sin(f) * sin(t), 2 * sin(f) * cos(t), 0],
      den: 'x² + y² + z² = a², a = 2', genel: 'a² sin φ = 4 sin φ', not: 'θ değişince sayı değişmez, φ değişince değişir. Kutuplarda yana gidecek yer kalmaz, paralelkenar ezilir.',
    },
    koni: {
      ad: 'Koni', p: ['r', 'θ'], ac: [0, 1], u: [0, 2], v: [0, 2 * PI], d: [0.5, 0.45], ilk: [1.3, 40 * RAD],
      r: (r, t) => [r * cos(t), r * sin(t), r], ru: (r, t) => [cos(t), sin(t), 1], rv: (r, t) => [-r * sin(t), r * cos(t), 0],
      den: 'z = √(x² + y²)', genel: 'r√2', not: 'Tepeden uzaklaştıkça çember büyür, aynı dθ daha uzun bir yay keser. √2 eğimden, r çemberin yarıçapından gelir.',
    },
  };
  function parca(k, u, v) {
    const q = YUZEY[k];
    const ru = q.ru(u, v);
    const rv = q.rv(u, v);
    const N = carp(ru, rv);
    return { r: q.r(u, v), ru, rv, N, n: boy(N) };
  }
  const ALAN = {
    r: { ad: '(x, y, z)', F: (x, y, z) => [x, y, z], pay: ['2π', '2π', '4π'], c: 'x² + y² + z² = 1', not: 'Soru 21.3. Alan her noktada n ile aynı yönde ve boyu 1. Kürenin her birimkaresinden 1 birim çıkıyor: toplam, kürenin alanı.' },
    k: { ad: '(0, 0, 1)', F: () => [0, 0, 1], pay: ['π', '−π', '0'], c: 'z', not: 'Ek 18. Su alttan giriyor (kırmızı), üstten çıkıyor (yeşil). Giren çıkana eşit, toplam 0. Ama tek tek noktalarda akış var.' },
    zk: { ad: '(0, 0, z)', F: (x, y, z) => [0, 0, z], pay: ['2π/3', '2π/3', '4π/3'], c: 'z²', not: 'Ek 17. Alt yarıda alan aşağı döner ve orada da dışarı bakar. Hiçbir yerden giriş yok. Ekvatorda alan 0 olduğu için geçiş de 0.' },
    eksi: { ad: '(−x, −y, −z)', F: (x, y, z) => [-x, -y, -z], pay: ['−2π', '−2π', '−4π'], c: '−(x² + y² + z²) = −1', not: 'Alan her noktada içeri bakıyor. Dışa normal seçtiğimiz için sonuç eksi.' },
    don: { ad: '(−y, x, 0)', F: (x, y) => [-y, x, 0], pay: ['0', '0', '0'], c: '−xy + xy = 0', not: 'Alan z ekseni çevresinde dönüyor ve kürenin üstünden kayıyor. Her noktada n\'ye dik, hiçbir yerden geçmiyor.' },
  };
  const kureN = (f, t) => [sin(f) * cos(t), sin(f) * sin(t), cos(f)];
  V.k21 = {
    YUZEY, parca, ALAN,
    oran: (a, b) => sqrt(1 + a * a + b * b),
    takke: (a, f) => 2 * PI * a * a * (1 - cos(f)),
  };

  // ================================================================ 1) teğet vektörler ve paralelkenar
  V.reg.tegetParca = function (host) {
    const c = A.kart(host, 'Yüzeyde teğet vektörler ve küçük paralelkenar');
    let k = 'paraboloid';
    let [u, v] = YUZEY[k].ilk;
    const ust = satir(c, 'k21-seg');
    A.secim(ust, 'Yüzey', Object.entries(YUZEY).map(([a, q]) => [a, q.ad]), k, (n) => {
      k = n;
      [u, v] = YUZEY[k].ilk;
      kur();
      ciz();
    });
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.9, merkez: [0, 0, 1], eksen: 2, cetvel: false, izgara: false });
    const kay = satir(c, 'ak-kaylar');
    let K = [];
    const yazi = (i) => (x) => (YUZEY[k].ac && YUZEY[k].ac[i] ? der(x / RAD) : say(x));
    function kur() {
      kay.innerHTML = '';
      const q = YUZEY[k];
      K = [0, 1].map((i) => {
        const a = [q.u, q.v][i];
        const ac = q.ac && q.ac[i];
        return A.kaydir(kay, q.p[i], ac ? { min: 0, max: round(a[1] / RAD), step: 5, val: round([u, v][i] / RAD), yaz: der } : { min: a[0], max: a[1], step: 0.1, val: [u, v][i], yaz: (x) => say(x) }, (x) => {
          if (i) v = ac ? x * RAD : x;
          else u = ac ? x * RAD : x;
          ciz();
        });
      });
      S.merkez = { duzlem: [0, 0, 1.6], paraboloid: [0, 0, 0.9], silindir: [0, 0, 1.3], kure: [0, 0, 0], koni: [0, 0, 1.1] }[k];
      S.kapsam = { duzlem: 3.4, paraboloid: 1.85, silindir: 2.5, kure: 2.9, koni: 2.8 }[k];
      S.eksen = { duzlem: 2.2, paraboloid: [1.3, 1.3, 2.2], silindir: [1.9, 1.9, 3], kure: 2.3, koni: [2, 2, 2.6] }[k];
    }
    const r = satir(c);
    A.dugme(r, 'Sayının küçüldüğü yere git', () => git(0), 'primary-soft');
    A.dugme(r, 'Sayının büyüdüğü yere git', () => git(1), 'primary-soft');
    function git(b) {
      const h = { paraboloid: [[0, 0], [1, 1]], kure: [[10 * RAD, v], [PI / 2, v]], koni: [[0.2, v], [2, v]] }[k];
      if (!h) return ciz('sabit');
      [u, v] = h[b];
      const q = YUZEY[k];
      K[0].set(q.ac && q.ac[0] ? round(u / RAD) : u);
      K[1].set(q.ac && q.ac[1] ? round(v / RAD) : v);
      ciz();
    }
    function ciz(ne) {
      const q = YUZEY[k];
      const s = parca(k, u, v);
      const [du, dv] = q.d;
      const a = kat(du, s.ru);
      const b = kat(dv, s.rv);
      const P = s.r;
      const bz = s.n > 1e-9;
      const N = bz ? kat(0.9 / s.n, s.N) : null;
      S.ciz([
        { t: 'yuzey', renk: 'mavi', donuk: 0.07, ns: 14, nq: k === 'duzlem' || k === 'paraboloid' ? 14 : 24, s: q.u, q: q.v, f: q.r },
        bz ? { t: 'cokgen', p: [P, top(P, a), top(top(P, a), b), top(P, b)], renk: 'turuncu', donuk: 0.55 } : null,
        { t: 'vektor', a: P, u: a, renk: 'kirmizi', ad: '~r' + q.p[0] },
        boy(b) > 1e-6 ? { t: 'vektor', a: P, u: b, renk: 'yesil', ad: '~r' + q.p[1] } : null,
        N ? { t: 'vektor', a: P, u: N, renk: 'mor', ad: 'dik' } : null,
        { t: 'nokta', p: P, renk: 'gri', r: 4 },
      ]);
      S.aciklama(`${q.ad} üzerinde nokta ${vek(P)}, çarpan ${say(s.n)}`);
      const X = (x) => 16 + (88 * (x - q.u[0])) / (q.u[1] - q.u[0]);
      const Y = (y) => 78 - (64 * (y - q.v[0])) / (q.v[1] - q.v[0]);
      const gw = (88 * du) / (q.u[1] - q.u[0]);
      const gh = (64 * dv) / (q.v[1] - q.v[0]);
      const ma = m(`~r_{${q.p[0]}}`);
      const mb = m(`~r_{${q.p[1]}}`);
      sag.innerHTML =
        `<div class="k21-d"><svg viewBox="0 0 126 98" role="img" aria-label="Parametre bölgesi D"><rect class="b" x="16" y="14" width="88" height="64"/><rect class="p" x="${min(X(u), 124 - gw).toFixed(1)}" y="${max(Y(v) - gh, 1).toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}"/><text x="60" y="90">${q.p[0]}</text><text x="7" y="46">${q.p[1]}</text></svg><span>D bölgesinde turuncu dikdörtgen hep <b>aynı büyüklükte</b>. Yüzeydeki karşılığı büyüyüp küçülüyor.</span></div>` +
        `<p class="ak-h">${q.den}<br>${ma} = ${vek(s.ru)}<br>${mb} = ${vek(s.rv)}<br>${ma} × ${mb} = ${vek(s.N)}</p>` +
        `<p class="ak-buyuk">‖${ma} × ${mb}‖ = ${say(s.n)}</p><p class="ak-h">genel: ${q.genel}</p>` +
        (bz
          ? `<p>Buradaki küçük parça, D'deki dikdörtgenin <b>${say(s.n)} katıdır</b>. ${q.not}</p>`
          : `<p class="ak-not">İki kenardan biri 0 oldu, paralelkenar kalmadı. ${k === 'koni' ? 'Koninin tepesindesin.' : 'Kürenin kutbundasın.'} Tek nokta olduğu için alan hesabını bozmaz.</p>`) +
        (ne === 'sabit' ? `<p class="ak-not">Bu yüzeyde öyle bir yer yok: sayı her noktada ${say(s.n)}.</p>` : '');
    }
    kur();
    ciz();
  };

  // ================================================================ 2) eğim ve dS/dA
  V.reg.egimOran = function (host) {
    const c = A.kart(host, 'Eğim arttıkça yüzey parçasının büyümesi');
    let a = -1;
    let b = -1;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.75, merkez: [0.4, 0.4, 1.75], eksen: [1.7, 1.7, 3.6], bakis: [32, 18], cetvel: false });
    const kay = satir(c, 'ak-kaylar');
    const ka = A.kaydir(kay, m('g_x (x yönünde eğim)'), { min: -2, max: 2, step: 0.25, val: a }, (x) => ((a = x), ciz()));
    const kb = A.kaydir(kay, m('g_y (y yönünde eğim)'), { min: -2, max: 2, step: 0.25, val: b }, (x) => ((b = x), ciz()));
    const r = satir(c);
    const koy = (x, y) => {
      a = x;
      b = y;
      ka.set(x);
      kb.set(y);
      ciz();
    };
    A.dugme(r, 'Yatay', () => koy(0, 0));
    A.dugme(r, '45° çatı', () => koy(1, 0));
    A.dugme(r, 'Soru 21.1: z = 2 − x − y', () => koy(-1, -1));
    A.dugme(r, 'İşaretleri çevir', () => koy(-a || 0, -b || 0), 'primary-soft');
    function ciz() {
      const o = V.k21.oran(a, b);
      const z0 = 0.5 + (abs(a) + abs(b)) / 2;
      const g = (x, y) => z0 + a * (x - 0.5) + b * (y - 0.5);
      const T = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const kose = T.map(([x, y]) => [x, y, g(x, y)]);
      S.ciz([
        { t: 'cokgen', p: T.map((t) => [...t, 0]), renk: 'mavi', donuk: 0.4 },
        { t: 'cizgi', p: T.map((t) => [...t, 0]), renk: 'mavi', kapali: true },
        ...T.map(([x, y]) => ({ t: 'cizgi', p: [[x, y, 0], [x, y, g(x, y)]], renk: 'gri', kesik: true, ince: true })),
        { t: 'cokgen', p: kose, renk: 'turuncu', donuk: 0.45 },
        { t: 'cizgi', p: kose, renk: 'turuncu', kapali: true },
        { t: 'vektor', a: [0.5, 0.5, z0], u: kat(0.8 / o, [-a, -b, 1]), renk: 'mor', ad: '~n' },
        { t: 'etiket', p: [1, 0.5, 0], ad: 'dA', renk: 'mavi', yon: [-0.5, 1] },
        { t: 'etiket', p: kat(0.5, top(kose[2], kose[3])), ad: 'dS', renk: 'turuncu', yon: [1, -0.2] },
      ]);
      S.aciklama(`Eğimler ${say(a)} ve ${say(b)}, oran ${say(o)}`);
      const aci = Math.acos(1 / o) / RAD;
      const cub = (t, x, y) => `<div class="r-${y}"><span>${t}</span><i style="width:${(100 * x) / 3}%"></i><b>${say(x)}</b></div>`;
      sag.innerHTML =
        `<p class="ak-h">dS = √(1 + ${A.par(a)}² + ${A.par(b)}²) dA<br>= √${say(1 + a * a + b * b, 3)} dA</p><p class="ak-buyuk">dS = ${say(o)} · dA</p>` +
        `<div class="k21-c">${cub('gölge dA', 1, 'mavi')}${cub('yüzey dS', o, 'turuncu')}</div>` +
        (a === 0 && b === 0
          ? '<p><b>Yüzey yatay.</b> Parça gölgesinin aynısı, kök √1 = 1.</p>'
          : `<p>Yüzey yatayla <b>${der(aci)}</b> açı yapıyor. Gölge 1 birimkare kaldı, üstündeki parça <b>${say(o)}</b> birimkare oldu. ${!a || !b ? `Eğim tek yönde: eğik kenar, dik kenarları 1 ve ${say(abs(a || b))} olan üçgenin hipotenüsü.` : 'İki eğim de kökün içine kareleriyle katılıyor.'}</p>`) +
        '<p class="ak-not">İşaretleri çevirmek eğimin yönünü değiştirir, oranı değiştirmez: kareleri alınıyor.</p>';
    }
    ciz();
  };

  // ================================================================ 3) kürede dS
  V.reg.kureDilim = function (host) {
    const c = A.kart(host, 'Küre üzerinde parçanın büyüklüğü');
    let f = 60;
    let a = 1;
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 2.55, eksen: 2.3, cetvel: false, izgara: false, bakis: [32, 20] });
    const kay = satir(c, 'ak-kaylar');
    const kf = A.kaydir(kay, 'φ (kuzey kutbundan açı)', { min: 0, max: 180, step: 5, val: f, yaz: der }, (x) => ((f = x), ciz()));
    A.kaydir(kay, 'a (yarıçap)', { min: 1, max: 3, step: 0.5, val: a }, (x) => ((a = x), ciz()));
    const r = satir(c);
    const git = (x) => {
      f = x;
      kf.set(x);
      ciz();
    };
    A.dugme(r, 'Kutup yanı: 10°', () => git(10));
    A.dugme(r, 'Ek 12: 60°', () => git(60));
    A.dugme(r, 'Ekvator: 90°', () => git(90));
    A.dugme(r, 'Bütün küre: 180°', () => git(180));
    function ciz() {
      const R = 2;
      const F = f * RAD;
      const D = 16 * RAD;
      const T = 24 * RAD;
      const t0 = 42 * RAD;
      const f0 = max(0, min(PI - D, F - D / 2));
      const yz = (x, t) => kat(R, kureN(x, t));
      const yay = (g, s0, s1) => Array.from({ length: 9 }, (_, i) => g(s0 + ((s1 - s0) * i) / 8));
      const ust = yay((t) => yz(f0, t), t0, t0 + T);
      const alt = yay((t) => yz(f0 + D, t), t0, t0 + T);
      const sagk = yay((x) => yz(x, t0 + T), f0, f0 + D);
      const solk = yay((x) => yz(x, t0), f0, f0 + D);
      const on = (p) => kat(1.01, p);
      S.ciz([
        { t: 'yuzey', renk: 'mavi', donuk: 0.06, ns: 12, nq: 24, s: [0, PI], q: [0, 2 * PI], f: yz },
        f ? { t: 'yuzey', renk: 'yesil', donuk: 0.16, ns: max(1, round(f / 12)), nq: 24, s: [0, F], q: [0, 2 * PI], f: yz } : null,
        { t: 'cokgen', p: [...ust, ...sagk, ...alt.slice().reverse(), ...solk.slice().reverse()].map(on), renk: 'turuncu', donuk: 0.75 },
        { t: 'cizgi', p: sagk.map(on), renk: 'kirmizi' },
        { t: 'cizgi', p: alt.map(on), renk: 'mor' },
        { t: 'cizgi', p: [[0, 0, R * cos(f0 + D)], alt[0]], renk: 'mor', kesik: true, ince: true },
        { t: 'cizgi', p: [[0, 0, R * cos(f0 + D)], alt[8]], renk: 'mor', kesik: true, ince: true },
        { t: 'etiket', p: on(sagk[4]), ad: 'a dφ', renk: 'kirmizi', yon: [1, -0.1] },
        { t: 'etiket', p: on(alt[4]), ad: 'a sinφ dθ', renk: 'mor', yon: [0.1, 1] },
      ]);
      S.aciklama(`φ = ${f} derece, yarıçap ${say(a)}`);
      const s = sin(F);
      const X = (x) => 20 + (240 * x) / PI;
      const Y = (y) => 78 - 58 * y;
      const eg = (b) => Array.from({ length: 41 }, (_, i) => `${X((b * i) / 40).toFixed(1)},${Y(sin((b * i) / 40)).toFixed(1)}`).join('L');
      const tk = V.k21.takke(a, F);
      const kt = 2 * a * a * (1 - cos(F));
      const tum = abs(f - 180) < 1e-9;
      sag.innerHTML =
        `<p class="ak-h">dS = a² sin φ dφ dθ = ${say(a * a)} · ${say(s, 3)} dφ dθ</p><p class="ak-buyuk">dS = ${say(a * a * s, 3)} dφ dθ</p>` +
        `<svg class="k21-e" viewBox="0 0 280 98" role="img" aria-label="sin φ eğrisi"><path class="al" d="M${X(0)},${Y(0)}L${eg(F)}L${X(F).toFixed(1)},${Y(0)}Z"/><path class="ek" d="M20,78H266M20,78V12"/><path d="M${eg(PI)}"/><circle cx="${X(F).toFixed(1)}" cy="${Y(s).toFixed(1)}" r="5"/><text x="20" y="93">0°</text><text x="140" y="93">90°</text><text x="260" y="93">180°</text><text x="40" y="18">sin φ</text></svg>` +
        (s < 0.02
          ? '<p><b>Kutuptasın.</b> Eksene uzaklık a sin φ = 0. Yana gidecek yer yok, mor kenar sıfır, dS = 0.</p>'
          : `<p>Kırmızı kenar a dφ her yerde <b>aynı</b>. Mor kenarın çemberi a sin φ = ${say(a * s)} yarıçaplı. ${f === 90 ? 'Ekvatordasın: çember en büyük, parça da en büyük.' : `Ekvatordaki parçanın <b>%${say(100 * s, 0)}</b> kadarı.`}</p>`) +
        `<p>Yeşil bölge (kutuptan buraya): ${m('2πa^2(1 − cos φ)')} = <b>${kt < 1e-9 ? '0' : `${abs(kt - 1) < 1e-9 ? '' : say(kt)}π ≈ ${say(tk)}`}</b>.${tum ? ` Bütün küre tamamlandı: ${m('4πa^2')}.` : ''}</p>`;
    }
    ciz();
  };

  // ================================================================ 4) ağdan geçen su
  V.reg.agAkis = function (host) {
    const c = A.kart(host, 'Ağı döndür, geçen suya bak');
    let t = 30;
    let F = 2;
    const [sol, sag] = iki(c);
    sol.classList.add('k21-ag');
    const D = V.Duzlem(sol, { x: [-4, 4], y: [-3, 3], enCok: 400 });
    const kay = satir(c, 'ak-kaylar');
    const kt = A.kaydir(kay, 'Normalin açısı (akıntıya göre)', { min: -180, max: 180, step: 5, val: t, yaz: der }, (x) => ((t = x), ciz()));
    A.kaydir(kay, 'Akıntının hızı ‖F‖', { min: 1, max: 3, step: 0.5, val: F }, (x) => ((F = x), ciz()));
    const r = satir(c);
    const git = (x, n) => {
      t = x;
      kt.set(x);
      ciz(n);
    };
    [0, 60, 90, 120].forEach((x) => A.dugme(r, x + '°', () => git(x)));
    A.dugme(r, 'n yerine −n al', () => git(t > 0 ? t - 180 : t + 180, 'Ağ yerinde durdu, yalnız normal öbür yüze geçti. Geçen su aynı, akının <b>işareti</b> değişti.'), 'primary-soft');
    function ciz(not) {
      const L = 2;
      const a = t * RAD;
      const n = [cos(a), sin(a)];
      const e = [-n[1], n[0]];
      const Fn = F * cos(a);
      const sf = abs(t) === 90 ? 0 : Fn;
      const yari = L * abs(cos(a));
      const yr = sf > 0 ? 'yesil' : 'kirmizi';
      const sira = [];
      for (let y = -2.7; y <= 2.71; y += 0.6) {
        const ic = sf !== 0 && abs(y) < yari - 0.02;
        sira.push({ t: 'vektor', a: [-3.9, y], u: [F * 0.5 + 0.9, 0], renk: ic ? yr : 'gri', ince: !ic });
        sira.push({ t: 'vektor', a: [1.6, y], u: [F * 0.5 + 0.8, 0], renk: ic ? yr : 'gri', ince: !ic });
        if (ic) sira.push({ t: 'cizgi', p: [[-2.1, y], [1.6, y]], renk: yr, kesik: true, ince: true });
      }
      D.ciz([
        ...sira,
        { t: 'dogru', a: [0, 0], v: e, s: [-L, L], renk: 'turuncu' },
        { t: 'dogru', a: kat(0.05, n), v: e, s: [-L, L], renk: 'turuncu' },
        abs(t) > 2 && abs(t) < 178 ? { t: 'aci', u: [1, 0], v: n, r: 0.6, renk: 'gri', ad: 'θ' } : null,
        { t: 'vektor', u: [F * 0.8, 0], renk: 'mavi', ad: '~F' },
        { t: 'vektor', u: kat(1.3, n), renk: 'mor', ad: '~n' },
      ]);
      D.aciklama(`Normal ile akıntı arasındaki açı ${abs(t)} derece, F·n = ${say(sf)}`);
      const ac = abs(t);
      sag.innerHTML =
        `<p class="ak-h">${m('~F · ~n')} = ‖F‖ cos θ = ${say(F)} · cos ${ac}° = ${say(F)} · ${A.par(round(cos(a) * 1000) / 1000)}</p><p class="ak-buyuk">${m('~F · ~n')} = ${say(sf)}</p>` +
        `<p class="ak-hukum ${sf > 0 ? 'iyi' : sf < 0 ? 'ko' : ''}">${sf > 0 ? 'Akı artı' : sf < 0 ? 'Akı eksi' : 'Akı sıfır'}</p>` +
        `<p>${
          sf === 0
            ? 'Ağ akıntıya paralel. Su ağın iki yanından kayıp gidiyor, içinden geçmiyor.'
            : ac === 0
            ? 'Ağ akıntıya tam dik. Bu hızda geçebilecek en çok su geçiyor.'
            : ac === 180
            ? 'Yine en çok su geçiyor, ama normalin tam tersi yönde.'
            : sf > 0
            ? `Açı dar: su ${m('~n')} tarafına geçiyor. Ağ eğildiği için akıntıya gösterdiği yüz, tamamının %${say(100 * abs(cos(a)), 0)} kadarı.`
            : `Açı geniş: su ${m('~n')}'nin <b>tersine</b> geçiyor. Miktar yine ağın akıntıya gösterdiği yüz kadar: %${say(100 * abs(cos(a)), 0)}.`
        }</p>` +
        (sf ? '<p>Renkli çizgiler ağdan geçen suyu, gri çizgiler geçmeyeni gösterir.</p>' : '') +
        `<p class="ak-not">${not || 'Alanı dS olan parçadan birim zamanda geçen miktar F · n dS\'dir.'}</p>`;
    }
    ciz();
  };

  // ================================================================ 5) küreden akı
  V.reg.kureAki = function (host) {
    const c = A.kart(host, 'Birim küreden geçen akı');
    let k = 'r';
    let f = 50;
    let t = 50;
    const ust = satir(c, 'k21-seg');
    A.secim(ust, 'Vektör alanı', Object.entries(ALAN).map(([a, q]) => [a, 'F = ' + q.ad]), k, (x) => ((k = x), ciz()));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 1.7, eksen: 1.4, cetvel: false, izgara: false, bakis: [32, 18] });
    sol.insertAdjacentHTML('beforeend', '<div class="k21-lej"><span class="r-yesil">dışarı çıkıyor</span><span class="r-kirmizi">içeri giriyor</span><span class="r-gri">geçiş yok</span></div>');
    const kay = satir(c, 'ak-kaylar');
    const kf = A.kaydir(kay, 'Noktanın φ açısı', { min: 0, max: 180, step: 5, val: f, yaz: der }, (x) => ((f = x), ciz()));
    A.kaydir(kay, 'Noktanın θ açısı', { min: 0, max: 355, step: 5, val: t, yaz: der }, (x) => ((t = x), ciz()));
    const r = satir(c);
    [['Kuzey kutbu', 0], ['Ekvator', 90], ['Güney kutbu', 180]].forEach(([ad, x]) =>
      A.dugme(r, ad, () => {
        f = x;
        kf.set(x);
        ciz();
      })
    );
    function ciz() {
      const q = ALAN[k];
      const p = kureN(f * RAD, t * RAD).map((x) => round(x * 1e9) / 1e9);
      const Fp = q.F(...p);
      let d = nok(Fp, p);
      if (abs(d) < 1e-9) d = 0;
      const nf = 12;
      const nt = 20;
      const par = [];
      for (let i = 0; i < nf; i++)
        for (let j = 0; j < nt; j++) {
          const f0 = (PI * i) / nf;
          const f1 = (PI * (i + 1)) / nf;
          const t0 = (2 * PI * j) / nt;
          const t1 = (2 * PI * (j + 1)) / nt;
          const o = kureN((f0 + f1) / 2, (t0 + t1) / 2);
          const w = nok(q.F(...o), o);
          par.push({ t: 'cokgen', p: [kureN(f0, t0), kureN(f1, t0), kureN(f1, t1), kureN(f0, t1)], renk: w > 1e-9 ? 'yesil' : w < -1e-9 ? 'kirmizi' : 'gri', donuk: abs(w) < 1e-9 ? 0.14 : 0.05 + 0.24 * abs(w) });
        }
      const oklar = [];
      [25, 65, 90, 115, 155].forEach((a) =>
        [20, 92, 164, 236, 308].forEach((b) => {
          const o = kureN(a * RAD, b * RAD);
          const u = q.F(...o);
          if (boy(u) > 0.05) oklar.push({ t: 'vektor', a: o, u: kat(0.34, u), renk: 'mavi', ince: true });
        })
      );
      S.ciz([
        ...par,
        ...oklar,
        { t: 'vektor', a: p, u: kat(0.75, p), renk: 'mor', ad: '~n' },
        boy(Fp) > 1e-6 ? { t: 'vektor', a: p, u: kat(d === boy(Fp) || abs(d - boy(Fp)) < 1e-9 ? 0.5 : 0.75, Fp), renk: 'turuncu', ad: '~F' } : null,
        { t: 'nokta', p, renk: 'gri', r: 4.5 },
      ]);
      S.aciklama(`F = ${q.ad}, noktada F·n = ${say(d)}`);
      const hal = d > 0 ? 'dışarı çıkıyor' : d < 0 ? 'içeri giriyor' : 'geçiş yok';
      sag.innerHTML =
        `<p class="ak-h">${m('~n')} = (x, y, z) = ${vek(p)}<br>${m('~F')} = ${q.ad} = ${vek(Fp)}<br>${m('~F · ~n')} = ${q.c}</p><p class="ak-buyuk">${m('~F · ~n')} = ${say(d)}</p>` +
        `<p>Seçtiğin noktada: <b>${hal}</b>. ${!boy(Fp) ? 'Alan burada sıfır.' : d === 0 ? 'Alan n\'ye dik, yüzeye teğet.' : ''}</p>` +
        `<table class="k21-t"><tbody><tr><td>Üst yarıdan akı</td><td>${q.pay[0]}</td></tr><tr><td>Alt yarıdan akı</td><td>${q.pay[1]}</td></tr><tr><td><b>Kürenin tamamından</b></td><td>${q.pay[2]}</td></tr></tbody></table>` +
        `<p class="ak-not">${q.not}</p>`;
    }
    ciz();
  };
})();

/* Konu 22 arayüzleri: kutuAki, kaynakTasi, sagEl, sisirYuzey, hangiTeorem
   Hesap işlevleri BZV.k22 içinde durur, tex/dogrula/konu22.py bunları node ile denetler. */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const A = V.A;
  const { say, m, nok, carp, top, kat, boy } = A;
  const { sin, cos, sqrt, abs, PI, max, min, hypot } = Math;
  const RAD = PI / 180;
  const iki = (c) => {
    const g = el('div', 'ak-iki');
    const sol = el('div', 'viz-stage ak-sahne');
    const sag = A.canli();
    g.append(sol, sag);
    c.append(g);
    return [sol, sag];
  };
  const satir = (c, cls) => {
    const r = el('div', cls || 'viz-row ak-sat');
    c.append(r);
    return r;
  };
  const isaretli = (x) => (abs(x) < 1e-9 ? '0' : x > 0 ? '+' + say(x) : say(x));
  const topla = (a) => a.map((x, i) => (i ? (x < 0 ? '− ' + say(-x) : '+ ' + say(x)) : say(x))).join(' ');

  // ---------------------------------------------------------------- hesaplar
  // dik(x, y): x = sabit yüzünden (y'den y+1'e) +x yönünde geçen; yat(x, y): y = sabit yüzünden +y yönünde geçen
  const KALAN = {
    x2: { ad: 'x²i', dik: (x) => x * x, yat: () => 0, div: '2x', hacim: (x) => 2 * x + 1, not: 'Diverjans 2x: sağa gittikçe kaynak güçlenir. Sağdaki kutular daha çok üretir.' },
    xy: { ad: 'xi + yj', dik: (x) => x, yat: (x, y) => y, div: '1 + 1 = 2', hacim: () => 2, not: 'Diverjans her yerde 2: her kutu aynı miktarı üretir. Toplam, kutu sayısının 2 katıdır.' },
    kuyu: { ad: '(2x − x²)i', dik: (x) => 2 * x - x * x, yat: () => 0, div: '2 − 2x', hacim: (x) => 1 - 2 * x, not: 'Diverjans 2 − 2x: x = 1\'e kadar kaynak, sonrasında kuyu. Artı ve eksi kutular birbirini azaltır.' },
    sifir: { ad: 'yi + xj', dik: (x, y) => y + 0.5, yat: (x) => x + 0.5, div: '0', hacim: () => 0, not: 'Diverjans 0: her kutuya ne girerse o çıkar. Kutu sayısını değiştir, toplam hep 0 kalır.' },
  };
  function kutuHesap(k, nx, ny) {
    const q = KALAN[k];
    const kutu = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const y = { sag: q.dik(i + 1, j), sol: -q.dik(i, j), ust: q.yat(i, j + 1), alt: -q.yat(i, j) };
        kutu.push({ i, j, y, top: y.sag + y.sol + y.ust + y.alt, hacim: q.hacim(i, j) });
      }
    const dis = { sag: 0, sol: 0, ust: 0, alt: 0 };
    kutu.forEach((b) => {
      if (b.i === nx - 1) dis.sag += b.y.sag;
      if (b.i === 0) dis.sol += b.y.sol;
      if (b.j === ny - 1) dis.ust += b.y.ust;
      if (b.j === 0) dis.alt += b.y.alt;
    });
    return { kutu, dis, disTop: dis.sag + dis.sol + dis.ust + dis.alt, top: kutu.reduce((t, b) => t + b.top, 0), hacim: kutu.reduce((t, b) => t + b.hacim, 0) };
  }
  // birim küre, kaynak merkezden d uzaklıkta: F = q (r - s)/|r - s|^3
  const kaynakFn = (d, q, a) => {
    const u = [cos(a) - d, sin(a)];
    const r = hypot(u[0], u[1]);
    const F = kat(q / (r * r * r), u);
    return { F, fn: F[0] * cos(a) + F[1] * sin(a) };
  };
  function kaynakAki(d, q) {
    if (abs(d - 1) < 1e-9) return null;
    if (d < 1) return { cikan: q > 0 ? 4 * PI : 0, giren: q > 0 ? 0 : 4 * PI, net: 4 * PI * q };
    const aci = 2 * PI * (1 - sqrt(1 - 1 / (d * d))); // kaynaktan bakınca kürenin kapladığı uzay açısı
    return { cikan: aci, giren: aci, net: 0 };
  }
  const SIS = {
    don: { ad: '−yi + xj + zk', rot: [0, 0, 2], rotAd: '2k', son: '2π', F: (x, y, z) => [-y, x, z], soru: 'Soru 22.3' },
    zxy: { ad: 'zi + xj + yk', rot: [1, 1, 1], rotAd: 'i + j + k', son: 'π', F: (x, y, z) => [z, x, y], soru: 'Soru 22.4' },
  };
  // z = h(1 - x² - y²), normal yukarı: n dS = (2hx, 2hy, 1) dA
  function sisirHesap(k, h) {
    const q = SIS[k];
    let st = 0;
    let fl = 0;
    let alan = 0;
    let enK = 1e9;
    let enB = -1e9;
    const nr = 60;
    const nt = 72;
    for (let i = 0; i < nr; i++)
      for (let j = 0; j < nt; j++) {
        const r = (i + 0.5) / nr;
        const t = (2 * PI * (j + 0.5)) / nt;
        const dA = (r / nr) * ((2 * PI) / nt);
        const [x, y] = [r * cos(t), r * sin(t)];
        const N = [2 * h * x, 2 * h * y, 1];
        const w = nok(q.rot, N);
        st += w * dA;
        fl += nok(q.F(x, y, h * (1 - r * r)), N) * dA;
        alan += boy(N) * dA;
        enK = min(enK, w / boy(N));
        enB = max(enB, w / boy(N));
      }
    return { stokes: st, aki: fl, alan, enK, enB };
  }
  V.k22 = { kutuHesap, kaynakFn, kaynakAki, sisirHesap };

  // ================================================================ 1) komşu kutular: ortak yüzler silinir
  V.reg.kutuAki = function (host) {
    const c = A.kart(host, 'Komşu kutuların ortak yüzlerinde akı');
    const s = { k: 'x2', nx: 2, ny: 1, bir: false, sec: 0 };
    let g = 1; // aralık: 1 ayrık, 0 bitişik
    let anim = 0;
    const ust = satir(c, 'k22-seg');
    A.secim(ust, 'Vektör alanı', Object.entries(KALAN).map(([a, q]) => [a, 'F = ' + q.ad]), s.k, (x) => ((s.k = x), ciz()));
    const [sol, sag] = iki(c);
    const sahne = el('div');
    sol.append(sahne);
    sol.insertAdjacentHTML('beforeend', '<div class="k22-lej"><span class="r-yesil">dışarı çıkıyor (+)</span><span class="r-kirmizi">içeri giriyor (−)</span></div><p class="viz-hint">Kutulara üstten bakıyorsun. Her kutunun kenarları ve yüksekliği 1 birim.</p>');
    const r0 = satir(c);
    const secB = A.secim(r0, 'Kutular', [['ayri', 'Kutular ayrı'], ['bir', 'Birleştir']], 'ayri', (x) => birles(x === 'bir'));
    const kay = satir(c, 'ak-kaylar uc');
    A.kaydir(kay, 'Yan yana kutu', { min: 1, max: 3, val: s.nx }, (v) => ((s.nx = v), sinir(), ciz()));
    A.kaydir(kay, 'Arka arkaya sıra', { min: 1, max: 2, val: s.ny }, (v) => ((s.ny = v), sinir(), ciz()));
    const ks = A.kaydir(kay, 'İncelenen kutu', { min: 1, max: 6, val: 1, yaz: (v) => min(v, s.nx * s.ny) + '. kutu' }, (v) => ((s.sec = min(v, s.nx * s.ny) - 1), ks.set(s.sec + 1), ciz()));
    function sinir() {
      s.sec = min(s.sec, s.nx * s.ny - 1);
      ks.set(s.sec + 1);
    }
    function birles(b) {
      s.bir = b;
      secB(b ? 'bir' : 'ayri');
      cancelAnimationFrame(anim);
      const son = b ? 0 : 1;
      if (A.azalt()) {
        g = son;
        return ciz();
      }
      const g0 = g;
      const t0 = performance.now();
      const adim = (t) => {
        const q = max(0, min(1, (t - t0) / 500));
        g = g0 + (son - g0) * q * q * (3 - 2 * q);
        if (q < 1) {
          sahneCiz();
          anim = requestAnimationFrame(adim);
        } else ciz();
      };
      anim = requestAnimationFrame(adim);
    }
    function sahneCiz() {
      const K = 112;
      const G = 62 * g;
      const h = kutuHesap(s.k, s.nx, s.ny);
      const W = s.nx * K + (s.nx - 1) * 62 + 96;
      const H = s.ny * K + (s.ny - 1) * 62 + 96;
      const ox = (W - s.nx * K - (s.nx - 1) * G) / 2;
      const oy = (H + s.ny * K + (s.ny - 1) * G) / 2;
      const X = (i) => ox + i * (K + G);
      const Y = (j) => oy - j * (K + G) - K; // üst kenar
      const bitisik = g < 0.02;
      const yz = (x, y, t, cl) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cl}">${t}</text>`;
      let alt = '';
      let o = '';
      h.kutu.forEach((b, no) => {
        const x = X(b.i);
        const y = Y(b.j);
        alt += `<rect x="${x}" y="${y}" width="${K}" height="${K}" class="${no === s.sec && !bitisik ? 'sec' : ''}" ${bitisik ? 'style="stroke:none"' : ''}/>`;
        o += yz(x + K / 2, y + K / 2, isaretli(b.top), 'top');
        const yuz = { sag: [1, 0, b.i < s.nx - 1], sol: [-1, 0, b.i > 0], ust: [0, -1, b.j < s.ny - 1], alt: [0, 1, b.j > 0] };
        Object.entries(yuz).forEach(([ad, [dx, dy, ic]]) => {
          const d = b.y[ad];
          const mx = x + K / 2 + (dx * K) / 2;
          const my = y + K / 2 + (dy * K) / 2;
          if (bitisik && ic) {
            if (ad === 'sag') {
              alt += `<line class="ic" x1="${mx}" y1="${y}" x2="${mx}" y2="${y + K}"/>`;
              if (abs(d) > 1e-9) o += yz(mx, y + K / 2, `${isaretli(d)} ${isaretli(-d)}`, 'ad');
            } else if (ad === 'ust') {
              alt += `<line class="ic" x1="${x}" y1="${my}" x2="${x + K}" y2="${my}"/>`;
              if (abs(d) > 1e-9) o += yz(mx, my, `${isaretli(d)} ${isaretli(-d)}`, 'ad');
            }
            return;
          }
          const kay = dx ? 24 * dx : 0; // karşılıklı oklar üst üste binmesin
          const a = mx;
          const e = my + kay;
          const renk = d > 0 ? 'r-yesil' : 'r-kirmizi';
          if (abs(d) > 1e-9) {
            const y1 = d > 0 ? 1 : -1;
            const u = d > 0 ? [-6, 25] : [25, -6];
            const px = a + dx * u[0];
            const py = e + dy * u[0];
            const qx = a + dx * u[1];
            const qy = e + dy * u[1];
            const wx = dx * y1;
            const wy = dy * y1;
            o += `<path class="ok ${renk}" d="M${px},${py}L${qx},${qy}M${qx - 8 * wx - 6 * wy},${qy - 8 * wy - 6 * wx}L${qx},${qy}L${qx - 8 * wx + 6 * wy},${qy - 8 * wy + 6 * wx}"/>`;
          }
          const lx = dx ? a - dx * 27 : a - dy * 22;
          const ly = dx ? e : my - dy * 14;
          if (!bitisik || abs(d) > 1e-9) o += yz(lx, ly, isaretli(d), abs(d) > 1e-9 ? renk : 'ad');
        });
      });
      if (bitisik) alt += `<rect class="kenar" style="fill:none" x="${X(0)}" y="${Y(s.ny - 1)}" width="${s.nx * K}" height="${s.ny * K}"/>`;
      sahne.innerHTML = `<svg class="k22-kutu" viewBox="0 0 ${W} ${H}" role="img" aria-label="${s.nx * s.ny} kutu, ${bitisik ? 'birleşik' : 'ayrı'}, toplam akı ${say(h.top)}">${alt}${o}</svg>`;
    }
    function ciz() {
      sahneCiz();
      const q = KALAN[s.k];
      const h = kutuHesap(s.k, s.nx, s.ny);
      const N = s.nx * s.ny;
      const b = h.kutu[s.sec];
      const kutuYazi = `<p class="ak-h"><b>${s.sec + 1}. kutu</b> (${b.i} ≤ x ≤ ${b.i + 1}, ${b.j} ≤ y ≤ ${b.j + 1}):<br>sağ ${isaretli(b.y.sag)}, sol ${isaretli(b.y.sol)}, arka ${isaretli(b.y.ust)}, ön ${isaretli(b.y.alt)}<br>çıkan = ${say(b.top)}</p>`;
      let y = `<p class="ak-h">div ${m('~F')} = ${q.div}</p>`;
      if (!s.bir)
        y +=
          kutuYazi +
          `<p class="ak-h">Kutuların toplamı: ${N > 1 ? topla(h.kutu.map((t) => t.top)) + ' = ' : ''}<b>${say(h.top)}</b></p>` +
          (N > 1 ? '<p>Komşu iki kutunun birbirine bakan yüzlerine bak: sayılar aynı, işaretler ters. Birinden çıkan öbürüne giriyor. Şimdi <b>Birleştir</b> düğmesine bas.</p>' : '<p>Tek kutuda silinecek yüz yok. Kutu sayısını artır.</p>');
      else
        y +=
          `<p class="ak-h">Yalnız dış yüzler: sağ ${isaretli(h.dis.sag)}, sol ${isaretli(h.dis.sol)}, arka ${isaretli(h.dis.ust)}, ön ${isaretli(h.dis.alt)}</p>` +
          `<table class="k22-t"><tbody><tr><td>Dış yüzeyden çıkan</td><td>${say(h.disTop)}</td></tr><tr><td>Kutuların toplamı</td><td>${say(h.top)}</td></tr><tr><td>div F'nin hacim integrali</td><td>${say(h.hacim)}</td></tr></tbody></table>` +
          `<p>${N > 1 ? 'Kesikli ortak yüzler bir kez artı, bir kez eksi sayıldı ve silindi (sıfır olanlara sayı yazılmadı). Üç sayı da aynı: Gauss teoremi budur.' : 'Tek kutuda bütün yüzler dış yüzdür.'}</p>`;
      sag.innerHTML = y + `<p class="ak-not">${q.not}</p>`;
    }
    ciz();
  };

  // ================================================================ 2) kaynak içeride mi, dışarıda mı
  V.reg.kaynakTasi = function (host) {
    const c = A.kart(host, 'Kapalı yüzey ve nokta kaynak');
    let d = 0.5;
    let q = 1;
    const ust = satir(c, 'k22-seg');
    A.secim(ust, 'Tür', [['1', 'Kaynak (musluk)'], ['-1', 'Kuyu (gider)']], '1', (x) => ((q = +x), ciz()));
    const [sol, sag] = iki(c);
    sol.classList.add('k22-d');
    const D = V.Duzlem(sol, { x: [-2, 2.9], y: [-1.9, 1.9], enCok: 400 });
    sol.insertAdjacentHTML('beforeend', '<div class="k22-lej"><span class="r-yesil">dışarı çıkıyor</span><span class="r-kirmizi">içeri giriyor</span></div><p class="viz-hint">Şekil, birim kürenin ortasından geçen kesittir. Yandaki sayılar kürenin bütün yüzeyi içindir.</p>');
    const kay = satir(c, 'ak-kaylar k22-tek');
    const kd = A.kaydir(kay, 'Kaynağın merkeze uzaklığı', { min: 0, max: 2.4, step: 0.1, val: d }, (v) => ((d = v), ciz()));
    const r = satir(c);
    [['Merkeze koy', 0], ['Kabuğa yaklaştır', 0.8], ['Tam kabuğa', 1], ['Dışarı çıkar', 1.6]].forEach(([ad, v]) =>
      A.dugme(r, ad, () => {
        d = v;
        kd.set(v);
        ciz();
      })
    );
    function ciz() {
      const tam = abs(d - 1) < 1e-9;
      const ic = d < 1;
      const nes = [];
      const N = 72;
      for (let i = 0; i < N; i++) {
        const [a, b] = [(2 * PI * i) / N, (2 * PI * (i + 1)) / N];
        const w = tam ? 0 : kaynakFn(d, q, (a + b) / 2).fn;
        nes.push({ t: 'cizgi', p: [[cos(a), sin(a)], [cos(b), sin(b)]], renk: tam ? 'gri' : w > 0 ? 'yesil' : 'kirmizi' });
      }
      if (!tam)
        for (let i = 0; i < 24; i++) {
          const a = (2 * PI * (i + 0.5)) / 24;
          const { F, fn } = kaynakFn(d, q, a);
          const L = boy(F);
          const ok = 0.16 + 0.5 * min(1, L / 3);
          const u = kat((q < 0 ? min(ok, 0.72 * hypot(cos(a) - d, sin(a))) : ok) / L, F);
          const p = [cos(a), sin(a)];
          nes.push({ t: 'vektor', a: p, u, renk: fn > 0 ? 'yesil' : 'kirmizi', ince: L < 0.6 });
        }
      nes.push({ t: 'nokta', p: [d, 0], r: 8, renk: 'turuncu', ad: q > 0 ? 'kaynak' : 'kuyu', yon: [0.2, -1] });
      nes.push({ t: 'nokta', p: [0, 0], r: 2.5, renk: 'gri' });
      D.ciz(nes);
      const h = kaynakAki(d, q);
      D.aciklama(`${q > 0 ? 'Kaynak' : 'Kuyu'} merkezden ${say(d)} uzakta, net akı ${h ? say(h.net) : 'tanımsız'}`);
      if (!h) {
        sag.innerHTML = '<p class="ak-hukum orta">Kaynak tam yüzeyin üstünde</p><p>Alan yüzeyin bir noktasında <b>tanımsız</b>. Ne Gauss ne de doğrudan hesap bu hâliyle kullanılabilir. Kaydırıcıyla kaynağı biraz içeri ya da dışarı al: net akı aradaki değerlerden geçmez, 4π ile 0 arasında <b>sıçrar</b>.</p>';
        return;
      }
      const cub = (ad, v, rn) => `<div class="${rn}"><span>${ad}</span><i style="width:${max(0.5, (100 * v) / (4 * PI)).toFixed(1)}%"></i><b>${say(v)}</b></div>`;
      const nt = ic ? (q > 0 ? '4π' : '−4π') : '0';
      let y = `<p class="ak-hukum ${ic ? (q > 0 ? 'iyi' : 'ko') : 'orta'}">Net akı = ${nt}${ic ? ' ≈ ' + say(h.net) : ''}</p><div class="k22-c">${cub('Çıkan', h.cikan, 'r-yesil')}${cub('Giren', h.giren, 'r-kirmizi')}</div>`;
      if (ic)
        y +=
          `<p>${q > 0 ? 'Musluk' : 'Gider'} kürenin <b>içinde</b>. ${q > 0 ? 'Üretilen her damla kabuktan dışarı çıkmak zorunda.' : 'Giderin çektiği her damla kabuktan içeri girmek zorunda.'} ${d > 0.05 ? 'Yakın tarafta oklar uzun, uzak tarafta kısa. Ama toplam değişmiyor.' : 'Oklar her yerde aynı boyda.'}</p>` +
          '<p class="ak-not">div F her yerde 0, yalnız kaynağın durduğu noktada tanımsız. O nokta cismin içinde olduğu için Gauss uygulanamaz. Uygulansaydı yanlış olarak 0 çıkardı.</p>';
      else
        y +=
          `<p>${q > 0 ? 'Musluk' : 'Gider'} kürenin <b>dışında</b>. ${q > 0 ? 'Su yakın yüzden giriyor, uzak yüzden çıkıyor.' : 'Su uzak yüzden giriyor, gidere bakan yakın yüzden çıkıyor.'} Küre içinde ne üretiliyor ne yok oluyor: giren = çıkan.</p>` +
          `<p class="ak-not">Alan kürenin içinde her noktada tanımlı ve div F = 0. Gauss geçerli: net akı 0. Uzaklaştırdıkça giren de çıkan da azalır, farkları 0 kalır.</p>`;
      sag.innerHTML = y;
    }
    ciz();
  };

  // ================================================================ 3) sağ el kuralı
  const YUZ = {
    kubbe: { ad: 'Kubbe', h: 0.9 },
    disk: { ad: 'Düz disk', h: 0 },
    canak: { ad: 'Çanak', h: -0.9 },
  };
  V.reg.sagEl = function (host) {
    const c = A.kart(host, 'Sağ el kuralı: normal ile eğrinin yönü');
    const s = { y: 'kubbe', n: 1, t: 1, a: 20 };
    const ust = satir(c, 'k22-seg');
    A.secim(ust, 'Yüzey', Object.entries(YUZ).map(([a, q]) => [a, q.ad]), s.y, (x) => ((s.y = x), ciz()));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 1.85, merkez: [0, 0, 0.02], eksen: null, bakis: [30, 28], enCok: 400 });
    const r = satir(c);
    const sn = A.secim(r, 'Normal', [['1', 'n yukarı'], ['-1', 'n aşağı']], '1', (x) => ((s.n = +x), ciz()));
    const st = A.secim(r, 'C yönü', [['1', 'C: saat yönünün tersi'], ['-1', 'C: saat yönü']], '1', (x) => ((s.t = +x), ciz()));
    const r2 = satir(c);
    A.dugme(r2, 'C\'yi n\'ye uydur', () => ((s.t = s.n), st(String(s.t)), ciz()), 'primary-soft');
    A.dugme(r2, 'İkisini de ters çevir', () => ((s.t = -s.t), (s.n = -s.n), st(String(s.t)), sn(String(s.n)), ciz()));
    const kay = satir(c, 'ak-kaylar k22-tek');
    A.kaydir(kay, 'Yürüyenin C üzerindeki yeri', { min: 0, max: 355, step: 5, val: s.a, yaz: (v) => say(v) + '°' }, (v) => ((s.a = v), ciz()));
    function ciz() {
      const h = YUZ[s.y].h;
      const uy = s.n === s.t;
      const renk = uy ? 'yesil' : 'kirmizi';
      const a = s.a * RAD;
      const p = [cos(a), sin(a), 0];
      const T = [-sin(a) * s.t, cos(a) * s.t, 0];
      const N = [2 * h * p[0], 2 * h * p[1], 1].map((x) => (x * s.n) / sqrt(1 + 4 * h * h));
      const sl = carp(N, T); // yürüyenin solu
      const tepe = [0, 0, h];
      const nes = [
        { t: 'yuzey', renk: 'mavi', donuk: 0.1, ns: 7, nq: 24, s: [0, 1], q: [0, 2 * PI], f: (u, v) => [u * cos(v), u * sin(v), h * (1 - u * u)] },
        { t: 'egri', f: (t) => [cos(t), sin(t), 0], s: [0, 2 * PI], n: 96, renk },
        { t: 'vektor', a: tepe, u: [0, 0, 0.85 * s.n], renk: 'mor', ad: '~n' },
      ];
      // C'nin yön okları
      [75, 165, 255, 345].forEach((g) => {
        const b = g * RAD;
        nes.push({ t: 'vektor', a: [cos(b), sin(b), 0], u: [-0.24 * sin(b) * s.t, 0.24 * cos(b) * s.t, 0], renk });
      });
      // n'nin çevresinde sağ elin parmaklarının yönü
      const zc = h + 0.5 * s.n;
      const R = 0.24;
      const yay = (t) => [R * cos(t * s.n), R * sin(t * s.n), zc];
      nes.push({ t: 'egri', f: yay, s: [0.3, 5.3], n: 40, renk: 'turuncu' });
      nes.push({ t: 'vektor', a: yay(5.3), u: A.cik(yay(5.95), yay(5.3)), renk: 'turuncu' });
      // yürüyen: baş n yönünde, sol kol
      nes.push({ t: 'vektor', a: p, u: kat(0.5, N), renk: 'mor', ince: true, ad: 'baş' });
      nes.push({ t: 'vektor', a: p, u: kat(0.45, sl), renk: 'turuncu', ince: true, ad: 'sol' });
      nes.push({ t: 'nokta', p, renk: 'gri', r: 5 });
      S.ciz(nes);
      S.aciklama(`${YUZ[s.y].ad}, normal ${s.n > 0 ? 'yukarı' : 'aşağı'}, C ${s.t > 0 ? 'saat yönünün tersine' : 'saat yönünde'}: ${uy ? 'uyumlu' : 'uyumsuz'}`);
      const sol2 = s.t > 0 ? '2π' : '−2π';
      const sag2 = s.n > 0 ? '2π' : '−2π';
      sag.innerHTML =
        `<p class="ak-hukum ${uy ? 'iyi' : 'ko'}">${uy ? 'Uyumlu: Stokes yazılabilir' : 'Uyumsuz: işaret ters çıkar'}</p>` +
        `<p><b>El ile.</b> Başparmak ${m('~n')} yönünde, yani ${s.n > 0 ? 'yukarı' : 'aşağı'}. Parmaklar yukarıdan bakınca ${s.n > 0 ? 'saat yönünün tersine' : 'saat yönünde'} kıvrılır (turuncu halka). C ${s.t > 0 ? 'saat yönünün tersine' : 'saat yönünde'} dolaşılıyor: ${uy ? 'aynı yön' : '<b>ters yön</b>'}.</p>` +
        `<p><b>Yürüyerek.</b> Başı ${m('~n')} yönünde olan kişinin sol kolu ${uy ? 'yüzeye doğru uzanıyor. Yüzey solunda.' : 'yüzeyin <b>dışına</b> uzanıyor. Yüzey sağında kalmış.'}</p>` +
        `<p class="ak-h">${m('~F')} = −yi + xj + zk ile dene (Soru 22.3):<br>C üzerindeki tur = ${sol2}<br>yüzeydeki (rot ${m('~F')})·${m('~n')} integrali = ${sag2}</p>` +
        `<p class="ak-not">${
          uy
            ? s.n > 0
              ? 'İki taraf eşit. Yüzeyi kubbeden diske ya da çanağa çevir: eşleşme bozulmaz, çünkü sınır aynı.'
              : 'İkisi de eksi ve eşit. İkisini birden ters çevirmek eşitliği bozmaz.'
            : 'Biri artı, öbürü eksi. Düzeltmek için ikisinden <b>yalnız birini</b> ters çevir.'
        }</p>`;
    }
    ciz();
  };

  // ================================================================ 4) aynı sınıra gerilmiş yüzeyi şişir
  V.reg.sisirYuzey = function (host) {
    const c = A.kart(host, 'Aynı sınır, şişen yüzey');
    let k = 'zxy';
    let h = 1;
    const ust = satir(c, 'k22-seg');
    A.secim(ust, 'Vektör alanı', Object.entries(SIS).map(([a, q]) => [a, 'F = ' + q.ad]), k, (x) => ((k = x), ciz()));
    const [sol, sag] = iki(c);
    const S = V.Uzay(sol, { kapsam: 1.9, merkez: [0, 0, 0.1], eksen: 1.3, cetvel: false, izgara: false, bakis: [32, 20], enCok: 400 });
    sol.insertAdjacentHTML('beforeend', '<div class="k22-lej"><span class="r-yesil">(rot F)·n artı</span><span class="r-kirmizi">(rot F)·n eksi</span><span class="r-turuncu">rot F</span></div>');
    const kay = satir(c, 'ak-kaylar k22-tek');
    const kh = A.kaydir(kay, 'Şişirme h: z = h(1 − x² − y²)', { min: -1.5, max: 1.5, step: 0.1, val: h }, (v) => ((h = v), ciz()));
    const r = satir(c);
    [['Düz disk (h = 0)', 0], ['Ek 14 paraboloidi (h = 1)', 1], ['Aşağı sarkıt', -1.2]].forEach(([ad, v]) =>
      A.dugme(r, ad, () => {
        h = v;
        kh.set(v);
        ciz();
      })
    );
    A.dugme(r, 'Arka yüzüne bak', () => S.bak(225, 20), 'primary-soft');
    function ciz() {
      const q = SIS[k];
      const d = sisirHesap(k, h);
      const P = (u, v) => [u * cos(v), u * sin(v), h * (1 - u * u)];
      const nes = [];
      const nr = 7;
      const nt = 24;
      for (let i = 0; i < nr; i++)
        for (let j = 0; j < nt; j++) {
          const [u0, u1] = [i / nr, (i + 1) / nr];
          const [v0, v1] = [(2 * PI * j) / nt, (2 * PI * (j + 1)) / nt];
          const o = P((u0 + u1) / 2, (v0 + v1) / 2);
          const N = [2 * h * o[0], 2 * h * o[1], 1];
          const w = nok(q.rot, N) / boy(N);
          nes.push({ t: 'cokgen', p: [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], renk: w > 1e-9 ? 'yesil' : w < -1e-9 ? 'kirmizi' : 'gri', donuk: 0.06 + 0.24 * abs(w) });
        }
      [[0, 0], [0.62, 45], [0.62, 135], [0.62, 225], [0.62, 315]].forEach(([u, g], i) => nes.push({ t: 'vektor', a: P(u, g * RAD), u: kat(0.5 / boy(q.rot), q.rot), renk: 'turuncu', ince: i > 0 }));
      nes.push({ t: 'egri', f: (t) => [cos(t), sin(t), 0], s: [0, 2 * PI], n: 96, renk: 'mavi' });
      [70, 190, 310].forEach((g) => nes.push({ t: 'vektor', a: [cos(g * RAD), sin(g * RAD), 0], u: [-0.25 * sin(g * RAD), 0.25 * cos(g * RAD), 0], renk: 'mavi', ad: g === 70 ? 'C' : '' }));
      S.ciz(nes);
      S.aciklama(`z = ${say(h)}(1 − x² − y²) yüzeyi, rotasyonel integrali ${say(d.stokes)}`);
      const sabit = d.enB - d.enK < 1e-6;
      sag.innerHTML =
        `<p class="ak-h">rot ${m('~F')} = ${q.rotAd}. Normal yukarı.</p>` +
        `<table class="k22-t"><tbody><tr><td>Yüzeyin alanı</td><td>${say(d.alan)}</td></tr><tr><td>(rot F)·n, en az ve en çok</td><td>${sabit ? say(d.enK) : say(d.enK) + ' … ' + say(d.enB)}</td></tr><tr class="son"><td>(rot F)·n integrali</td><td>${q.son} ≈ ${say(d.stokes)}</td></tr></tbody></table>` +
        `<p>${
          abs(h) < 1e-9
            ? `Yüzey düz. Normal her yerde k, (rot F)·n her yerde ${say(d.enK)}. Sonuç: ${say(d.enK)} çarpı disk alanı π. Bir satırlık hesap.`
            : `Yüzey ${h > 0 ? 'yukarı şişti' : 'aşağı sarktı'}, alanı π ≈ 3,14'ten ${say(d.alan)}'e büyüdü. Ama eğik yerlerde (rot F)·n ${d.enK < -1e-9 ? `küçüldü, hatta ${h > 0 ? 'arka' : 'ön'} yanda eksiye döndü (kırmızı)` : 'küçüldü'}. İkisi tam denkleşti.`
        } Sınırdaki C hiç değişmedi, sonuç da değişmedi: <b>${q.son}</b> (${q.soru}).</p>` +
        `<p class="ak-not">${
          k === 'don'
            ? `Karşılaştır: aynı yüzeyden F'nin <b>kendi</b> akısı ${say(d.aki)}. Bu sayı h ile değişiyor, çünkü div F = 1. Serbestlik yalnız rot F'nin akısındadır.`
            : 'h\'yi değiştirirken alan ile son satırı birlikte izle. Alan değişir, son satır kıpırdamaz.'
        }</p>`;
    }
    ciz();
  };

  // ================================================================ 5) hangi teorem?
  const DUGUM = {
    yer: { s: 'İntegral nerede alınıyor?', c: [['e', 'Eğri üzerinde'], ['y', 'Yüzey üzerinde']] },
    rot0: { s: 'rot F = 0 mı (düzlemde Q_x = P_y mi)?', c: [['e', 'Evet'], ['h', 'Hayır']] },
    kap: { s: 'Eğri kapalı mı?', c: [['e', 'Evet'], ['h', 'Hayır']] },
    duz: { s: 'Eğri xOy düzleminde mi?', c: [['e', 'Evet'], ['h', 'Hayır']] },
    rota: { s: 'Akısı istenen alan rot F mi, F\'nin kendisi mi?', c: [['r', 'rot F'], ['f', 'F\'nin kendisi']] },
    skap: { s: 'Yüzey kapalı mı?', c: [['e', 'Evet'], ['h', 'Hayır']] },
  };
  const SONRA = {
    yer: { e: 'rot0', y: 'rota' },
    rot0: { e: '!Temel teorem', h: 'kap' },
    kap: { h: '!Doğrudan, parametreyle', e: 'duz' },
    duz: { e: '!Green teoremi', h: '!Stokes teoremi' },
    rota: { r: '!Stokes teoremi, sağdan sola', f: 'skap' },
    skap: { e: '!Gauss teoremi', h: '!Gauss teoremi, kapakla kapatarak' },
  };
  const SORU = [
    {
      s: '~F = x^3i + y^3j + z^3k alanının birim küreden dışa doğru akısı.',
      y: { yer: ['y', '"Akı" dendi. Akı bir yüzeyden geçer.'], rota: ['f', 'Soru F\'nin akısını istiyor, rotasyonel geçmiyor.'], skap: ['e', 'Küre kapalı bir kabuktur, içinde su tutar.'] },
      k: 'div ~F = 3(x^2 + y^2 + z^2) = 3ρ^2. Küresel koordinatta 3ρ^4 sin φ integre edilir. Sonuç 12π/5.', n: 'Soru 22.2',
    },
    {
      s: 'C: x^2 + y^2 = 1, saat yönünün tersine. (x − y)dx + (x + y)dy ifadesinin C üzerindeki integrali.',
      y: { yer: ['e', 'C bir çember, yani eğri. dx ve dy eğrisel integralin işaretidir.'], rot0: ['h', 'Q_x = 1, P_y = −1. Eşit değiller.'], kap: ['e', 'Çember başladığı yerde biter.'], duz: ['e', 'Yalnız x ve y var, z geçmiyor.'] },
      k: 'Q_x − P_y = 1 − (−1) = 2. Çarpı disk alanı π. Sonuç 2π.', n: 'Konu 20, çalışma sorusu 2',
    },
    {
      s: '~F = yzi + xzj + xyk. (1,1,1)\'den (2,3,1)\'e giden herhangi bir eğri boyunca ~F·d~r integrali.',
      y: { yer: ['e', 'İki nokta arasında giden bir eğri var.'], rot0: ['e', 'P_y = z = Q_x, P_z = y = R_x, Q_z = x = R_y. "Herhangi bir eğri" sözü de bunu sezdirir.'] },
      k: 'f = xyz. f(2,3,1) − f(1,1,1) = 6 − 1 = 5.', n: 'Konu 20, çalışma sorusu 1',
    },
    {
      s: '~F = yi + zj + xk. C, köşeleri (2,0,0), (0,2,0), (0,0,2) olan üçgenin bu sırayla dolaşılan çevresi. ~F·d~r integrali.',
      y: { yer: ['e', 'Üçgenin çevresi bir eğridir, d~r yazıyor.'], rot0: ['h', 'rot ~F = (−1, −1, −1).'], kap: ['e', 'Çevre, başladığı köşede biter.'], duz: ['h', 'Köşelerin z koordinatları farklı. Üçgen eğik duruyor.'] },
      k: 'x + y + z = 2 düzleminde (rot ~F)·(1,1,1) = −3. Çarpı gölge alanı 2. Sonuç −6.', n: 'Ek 12',
    },
    {
      s: '~F = (x + y^2)i + (y − xz)j + (z + 2)k alanının, birim kürenin z ≥ 0 kabuğundan (taban hariç) yukarı akısı.',
      y: { yer: ['y', 'Akı isteniyor, kabuk bir yüzeydir.'], rota: ['f', 'F\'nin kendi akısı isteniyor.'], skap: ['h', '"Taban hariç" dendi. Kabuğun altı açık.'] },
      k: 'div ~F = 3, yarım top 2π/3: toplam 2π. Kapağın akısı −2π. Sonuç 2π − (−2π) = 4π.', n: 'Ek 8',
    },
    {
      s: '~F = (−y + ze^x)i + (x + z sin y)j + xyzk. x^2 + y^2 + z^2 = 4 küresinin z ≥ 0 parçasında (rot ~F)·~n integrali, normal yukarı.',
      y: { yer: ['y', 'Küre parçası üzerinde integral alınıyor.'], rota: ['r', 'İntegrantta açıkça (rot F)·n yazıyor.'] },
      k: 'Sınır: z = 0\'da yarıçapı 2 olan çember. Orada ~F = (−y, x, 0). Tur 8π verir.', n: 'Ek 15',
    },
    {
      s: '~F = x^2i + xyj. (0,0)\'dan (1,1)\'e giden doğru parçası boyunca ~F·d~r integrali.',
      y: { yer: ['e', 'Doğru parçası bir eğridir.'], rot0: ['h', 'Q_x = y, P_y = 0. Eşit değiller.'], kap: ['h', '(0,0)\'da başlıyor, (1,1)\'de bitiyor.'] },
      k: 'x = t, y = t, dx = dy = dt. Integrant t^2 + t^2 = 2t^2, t 0\'dan 1\'e. Sonuç 2/3.', n: 'Konu 19 yöntemi',
    },
    {
      s: '~F = (2xy + z^2)i + (x^2 + 2yz)j + (y^2 + 2xz)k. x^2 + y^2 = 1 silindiri ile z = x düzleminin arakesiti boyunca bir tur.',
      y: { yer: ['e', 'Silindir ile düzlemin arakesiti bir eğridir ve "bir tur" deniyor.'], rot0: ['e', 'P_y = 2x = Q_x, P_z = 2z = R_x, Q_z = 2y = R_y. Önce bunu denemek bütün hesabı kurtarır.'] },
      k: 'Alan korunumlu, eğri kapalı: başlangıç ve bitiş aynı nokta. Sonuç 0.', n: 'Konu 20',
    },
  ];
  V.k22.SORU = SORU;
  V.k22.SONRA = SONRA;
  V.reg.hangiTeorem = function (host) {
    const c = A.kart(host, 'Hangi soruda hangi teorem?');
    let no = 0;
    let adim = []; // verilen doğru cevaplar [düğüm, cevap]
    let hata = null;
    const ust = satir(c, 'k22-seg');
    const sec = A.secim(ust, 'Soru', SORU.map((_, i) => [String(i), String(i + 1)]), '0', (x) => basla(+x));
    const soru = el('p', 'k22-soru');
    const yol = el('ol', 'k22-yol');
    const alt = el('div');
    const canli = A.canli();
    c.append(soru, yol, canli, alt);
    const cev = (d, k) => DUGUM[d].c.find((q) => q[0] === k)[1];
    function basla(i) {
      no = i;
      adim = [];
      hata = null;
      sec(String(i));
      ciz();
    }
    function ciz(odak) {
      const q = SORU[no];
      soru.innerHTML = `<b>${no + 1}.</b> ${m(q.s)}`;
      yol.innerHTML = adim.map(([d, k]) => `<li>${m(DUGUM[d].s)} <b>${cev(d, k)}.</b> ${m(q.y[d][1])}</li>`).join('');
      const son = adim.length ? SONRA[adim[adim.length - 1][0]][adim[adim.length - 1][1]] : 'yer';
      alt.innerHTML = '';
      if (son[0] === '!') {
        canli.innerHTML = `<p class="ak-hukum iyi">${son.slice(1)}</p><p>${m(q.k)}</p><p class="viz-hint">${q.n}</p>`;
        const r = satir(alt);
        const b = A.dugme(r, no < SORU.length - 1 ? 'Sonraki soru' : 'Başa dön', () => {
          basla((no + 1) % SORU.length);
          const i = alt.querySelector('button');
          if (i) i.focus({ preventScroll: true });
        }, 'primary');
        if (odak) b.focus({ preventScroll: true });
        return;
      }
      alt.append(el('p', 'k22-adim', `${adim.length + 1}. adım: ${m(DUGUM[son].s)}`));
      const r = el('div', 'k22-sec');
      alt.append(r);
      DUGUM[son].c.forEach(([k, t], i) => {
        const b = A.dugme(r, t, () => {
          if (k === q.y[son][0]) {
            adim.push([son, k]);
            hata = null;
          } else hata = son;
          ciz(true);
        });
        if (odak && i === 0) b.focus({ preventScroll: true });
      });
      canli.innerHTML = hata ? `<p class="k22-yanlis"><b>Tekrar bak.</b> ${m(q.y[hata][1])}</p>` : adim.length ? '' : '<p class="viz-hint">Soruyu çözme. Yalnız adım adım hangi teoremin gerektiğine karar ver.</p>';
    }
    ciz();
  };
})();
