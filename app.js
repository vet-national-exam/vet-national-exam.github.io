(function () {
  'use strict';
  var R = React, h = R.createElement, V = window.VetExam, useState = R.useState, useEffect = R.useEffect, useMemo = R.useMemo, useRef = R.useRef;
  var store = window.VetStore.make(localStorage, window.VetCloud(window.FIREBASE_CONFIG)), backup = window.VetBackup(store);
  var INDEX = null, P = {}, cache = {}, NAV = [{ id: 'home', label: '題庫', href: '#/' }, { id: 'wrong', label: '錯題', href: '#/wrong' }, { id: 'notes', label: '筆記', href: '#/notes' }, { id: 'progress', label: '進度', href: '#/progress' }, { id: 'backup', label: '備份', href: '#/backup' }];
  var KEYS = ['A', 'B', 'C', 'D'];

  function useStore() { var s = useState(0)[1]; useEffect(function () { return store.subscribe(s); }, []); }
  function go(x) { location.hash = x; }
  function paperName(p) { return p.y + ' 年' + (p.s ? '第' + '一二'[p.s - 1] + '次' : '') + ' '; }
  function split(qid) { var i = qid.lastIndexOf('-'); return { p: qid.slice(0, i), n: +qid.slice(i + 1) }; }
  function loadPaper(id) {
    if (!cache[id]) cache[id] = fetch('data/' + id + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { cache[id].data = d; return d; }, function (e) { delete cache[id]; throw e; });
    return cache[id];
  }
  function usePapers(ids) {
    var key = ids.join(), st = useState(0), err = useState(false), tries = useState(0);
    useEffect(function () { var on = true; err[1](false); Promise.all(ids.map(loadPaper)).then(function () { on && st[1](function (x) { return x + 1; }); }, function () { on && err[1](true); }); return function () { on = false; }; }, [key, tries[0]]);
    return { ready: ids.every(function (i) { return cache[i] && cache[i].data; }), error: err[0], retry: function () { tries[1](tries[0] + 1); } };
  }
  function question(qid) { var s = split(qid); return cache[s.p].data[s.n - 1]; }

  /* 筆記 HTML 只留編輯器會產生的標籤與屬性 */
  var TAGS = /^(B|STRONG|I|EM|U|S|STRIKE|SUP|SUB|UL|OL|LI|DIV|P|BR|FONT|SPAN)$/, DROP = /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|SVG|MATH|NOSCRIPT)$/i;
  function clean(html) {
    var doc = new DOMParser().parseFromString('<body>' + (html || ''), 'text/html');
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || DROP.test(c.nodeName)) { c.remove(); return; }
        walk(c);
        if (!TAGS.test(c.nodeName)) { while (c.firstChild) node.insertBefore(c.firstChild, c); c.remove(); return; }
        var bg = c.style.backgroundColor, color = c.getAttribute('color'), size = c.getAttribute('size');
        while (c.attributes.length) c.removeAttribute(c.attributes[0].name);
        if (/^rgb\(\d+, \d+, \d+\)$/.test(bg)) c.style.backgroundColor = bg;
        if (c.nodeName === 'FONT') { if (/^#[0-9a-f]{6}$/.test(color)) c.setAttribute('color', color); if (/^[1-7]$/.test(size)) c.setAttribute('size', size); }
      });
    })(doc.body);
    return doc.body.innerHTML;
  }
  function plain(html) { var d = new DOMParser().parseFromString((html || '').replace(/<(div|li|br|p)\b/gi, ' <$1'), 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim(); }

  function Figs(p) { return p.list && p.list.length ? h('span', { className: 'figs' }, p.list.map(function (f) { return h('img', { key: f[0], src: 'data/fig/' + f[0], width: Math.round(f[1] / 1.6), height: Math.round(f[2] / 1.6), alt: p.alt || '題目附圖', loading: 'lazy' }); })) : null; }
  function prevStem(qid) {
    var s = split(qid), n = s.n, d = cache[s.p].data, out = [];
    while (n > 1 && /^(承上|承前|續上)/.test(d[n - 1].s)) { n--; out.unshift(d[n - 1]); }
    return out;
  }

  function stats() {
    var by = INDEX.subjects.map(function () { return { done: 0, ok: 0, wrong: [] }; }), per = {};
    store.all('a:').forEach(function (x) {
      if (!x[1].r) return; var s = split(x[0]), p = P[s.p]; if (!p) return;
      by[p.sub].done++; per[s.p] = (per[s.p] || 0) + 1;
      if (x[1].ok) by[p.sub].ok++; else by[p.sub].wrong.push([x[0], x[2]]);
    });
    by.forEach(function (b) { b.rate = b.done ? Math.round(b.ok / b.done * 100) : 0; });
    return { by: by, per: per };
  }
  function subjectTotal(i) { return INDEX.papers.reduce(function (t, p) { return t + (p.sub === i ? p.n : 0); }, 0); }
  function range(i) { var l = INDEX.papers.filter(function (p) { return p.sub === i; }), y = l.map(function (p) { return p.y; }); return l.length ? '民國 ' + Math.min.apply(0, y) + '–' + Math.max.apply(0, y) + ' 年，' + l.length + ' 份試卷' : '還沒有試卷'; }

  /* 主畫面的關鍵字搜尋：比對題幹和選項，空格分開的字要全部出現 */
  var found = { q: '', sub: 'all' };   // 看完題目按上一頁回來時，搜尋字還在
  function words(q) { return q.toLowerCase().split(/\s+/).filter(Boolean); }
  function mark(text, ws) {
    var re = new RegExp('(' + ws.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    return String(text).split(re).map(function (x, i) { return i % 2 ? h('mark', { key: i }, x) : x; });
  }
  function match(ws) {
    var out = [];
    INDEX.papers.slice().sort(function (a, b) { return b.y - a.y || b.s - a.s || a.sub - b.sub; }).forEach(function (p) {
      cache[p.id].data.forEach(function (q, i) {
        var t = (q.s + '\n' + q.o.join('\n')).toLowerCase();
        if (ws.every(function (w) { return t.indexOf(w) > -1; })) out.push([p.id + '-' + (i + 1), p.sub]);
      });
    });
    return out;
  }

  function Home() {
    useStore();
    var st = stats(), last = store.get('l:last'), lp = last && P[last.p], p = lp || INDEX.papers[0], done = st.per[p.id] || 0;
    var q = useState(found.q), sub = useState(found.sub), ws = words(q[0]);
    var L = usePapers(ws.length ? INDEX.papers.map(function (x) { return x.id; }) : []);
    var hits = useMemo(function () { return ws.length && L.ready ? match(ws) : []; }, [ws.join(' '), L.ready]);
    var shown = hits.filter(function (x) { return sub[0] === 'all' || x[1] === sub[0]; });
    found.q = q[0]; found.sub = sub[0];
    return h(R.Fragment, null,
      h('section', { className: 'resume' },
        h('p', { className: 'label' }, lp ? '上次寫到這裡' : '從最新一年開始'),
        h('h1', { className: 'title' }, paperName(p), h('span', null, INDEX.subjects[p.sub])),
        h('p', { className: 'body' }, done ? '已對答案 ' + done + ' 題，還有 ' + (p.n - done) + ' 題。' : '共 ' + p.n + ' 題。'),
        h('div', { className: 've-row' }, h('a', { className: 've-btn go', href: '#/paper/' + p.id + (lp ? '/' + last.n : '') }, lp ? '從第 ' + last.n + ' 題繼續' : '開始練習'), h('a', { className: 've-btn ghost', href: '#/random/all/' + seed() }, '隨機 20 題'))),
      h('h2', { className: 'heading sec' }, '搜尋題目'),
      h('div', { className: 'stack' },
        h('input', { className: 'field wide', type: 'search', id: 'q-search', 'aria-label': '用關鍵字搜尋題目', placeholder: '輸入關鍵字，例如：狂犬病', value: q[0], onChange: function (e) { q[1](e.target.value); } }),
        h('p', { className: 'caption ve-muted' }, '搜尋題目和選項。多個關鍵字用空格分開，只列出全部符合的題目。'),
        !ws.length ? null
          : L.error ? h('div', { className: 'empty' }, h('p', null, '題目沒有載入成功，請檢查網路。'), h(V.Button, { onClick: L.retry }, '再試一次'))
          : !L.ready ? h('p', { className: 'boot', role: 'status' }, '載入題目中…')
          : h(R.Fragment, null,
            h('p', { className: 'label', role: 'status' }, '找到 ' + shown.length.toLocaleString() + ' 題'),
            h(Filter, { label: '科目', value: sub[0], onChange: sub[1], items: subjectTabs() }),
            h(List, { key: ws.join(' ') + '|' + sub[0], items: shown, empty: '找不到符合的題目。換短一點的關鍵字試試。', stem: function (s) { return mark(s, ws); }, render: function (x, item) {
              var lines = item.o.map(function (o, i) { var low = String(o).toLowerCase(); return ws.some(function (w) { return low.indexOf(w) > -1; }) ? h('p', { key: i }, KEYS[i] + ' ', mark(o, ws)) : null; }).filter(Boolean);
              return lines.length ? h('div', { className: 'body ve-muted' }, lines) : null;
            } }))),
      !ws.length && h(R.Fragment, null,
        h('h2', { className: 'heading sec' }, '依科目練習'),
        h('div', { className: 've-grid' }, INDEX.subjects.map(function (n, i) { return h(V.SubjectCard, { key: i, name: n, range: range(i), done: st.by[i].done, total: subjectTotal(i), rate: st.by[i].rate, href: '#/subject/' + i }); }))));
  }
  function seed() { return Math.floor(Math.random() * 1e6); }

  function Subject(p) {
    useStore();
    var i = p.sub, st = stats(), list = INDEX.papers.filter(function (x) { return x.sub === i; }), wrong = st.by[i].wrong.length;
    return h(R.Fragment, null, h('a', { className: 'back', href: '#/' }, h(V.Icon, { name: 'prev' }), '題庫'),
      h('div', { className: 'between' }, h('h1', { className: 'title' }, INDEX.subjects[i]),
        h('div', { className: 've-row' }, h('a', { className: 've-btn ve-btn-quiet', href: '#/random/' + i + '/' + seed() }, '隨機 20 題'), wrong > 0 && h('a', { className: 've-btn ve-btn-quiet', href: '#/redo/' + i }, '重做錯題 ' + wrong + ' 題'))),
      h('ul', { className: 'rows sec' }, list.map(function (x) {
        var e = store.get('x:' + x.id);
        return h('li', { key: x.id }, h('div', null, h('h2', { className: 'heading' }, paperName(x)), h('p', { className: 'caption ve-muted' }, e ? e.done ? '測驗 ' + e.score + ' 分' : '測驗進行中' : x.n + ' 題')),
          h(V.Progress, { label: '已對答案', value: st.per[x.id] || 0, total: x.n }),
          h('div', { className: 've-row' }, h('a', { className: 've-btn ve-btn-quiet', href: '#/paper/' + x.id }, '練習'), h('a', { className: 've-btn ve-btn-quiet', href: '#/exam/' + x.id }, '測驗')));
      })));
  }

  /* 筆記照片：一張一筆 p:題號_編號，內容是壓縮過的圖 */
  var IMG = /^data:image\/(jpeg|png|webp);base64,/;
  function photos(qid) { return store.all('p:' + qid + '_').filter(function (x) { return IMG.test(x[1]); }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }); }
  function shrink(file) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var side = 1600, q = 0.82, out;
        do {
          var k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'), g = c.getContext('2d');
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/jpeg', q); side = Math.round(side * 0.8); q = Math.max(0.6, q - 0.06);
        } while (out.length > 400000 && side > 300);
        ok(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('bad image')); };
      img.src = url;
    });
  }
  function Photos(p) {
    var big = useState(null), ask = useState(null), box = useRef(null), file = useRef(null);
    useEffect(function () { if (big[0] && box.current && !box.current.open) box.current.showModal(); }, [big[0]]);
    if (!p.list.length && !p.onFiles) return null;
    return h('div', { className: 'photos' },
      p.list.length > 0 && h('ul', null, p.list.map(function (x, i) {
        return h('li', { key: x[0] },
          h('button', { type: 'button', className: 'thumb', 'aria-label': '放大第 ' + (i + 1) + ' 張照片', onClick: function () { big[1](x[1]); } }, h('img', { src: x[1], alt: '筆記照片 ' + (i + 1) })),
          p.onRemove && h('button', { type: 'button', className: 'del' + (ask[0] === x[0] ? ' sure' : ''), onBlur: function () { ask[1](null); }, onClick: function () { if (ask[0] === x[0]) p.onRemove(x[0]); else ask[1](x[0]); } }, ask[0] === x[0] ? '確定刪除' : '刪除'));
      })),
      p.onFiles && h('div', { className: 've-row' },
        h(V.Button, { onClick: function () { file.current.click(); } }, '加照片'),
        h('input', { ref: file, type: 'file', accept: 'image/*', multiple: true, hidden: true, onChange: function (e) { var f = Array.prototype.slice.call(e.target.files); e.target.value = ''; p.onFiles(f); } }),
        p.msg && h('span', { className: 'caption ve-muted', role: 'status' }, p.msg)),
      big[0] && h('dialog', { ref: box, className: 'viewer', onClose: function () { big[1](null); }, onClick: function () { box.current.close(); } },
        h('img', { src: big[0], alt: '放大的筆記照片' }), h(V.Button, null, '關閉')));
  }

  function Note(p) {
    var msg = useState('');
    function add(files) {
      if (!files.length) return;
      msg[1]('處理照片中…'); keep();
      var bad = 0;
      files.reduce(function (done, f, i) {
        return done.then(function () { return shrink(f).then(function (data) { store.set('p:' + p.qid + '_' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 6), data); }, function () { bad++; }); });
      }, Promise.resolve()).then(function () { msg[1](bad ? '有 ' + bad + ' 張讀不出來，請改用 JPG 或 PNG' : ''); });
    }
    var key = 'n:' + p.qid, st = useState(''), timer = useRef(0), pend = useRef(null);
    var init = useMemo(function () { return clean(store.get(key)); }, []);
    function save() { clearTimeout(timer.current); if (pend.current === null) return; store.set(key, pend.current); pend.current = null; st[1](store.status() === 'full' ? '空間滿了，沒有存到這台裝置' : '已儲存'); }
    useEffect(function () {
      var hid = function () { if (document.visibilityState === 'hidden') { save(); store.flush(); } };
      document.addEventListener('visibilitychange', hid); window.addEventListener('pagehide', save);
      return function () { save(); document.removeEventListener('visibilitychange', hid); window.removeEventListener('pagehide', save); };
    }, []);
    return h(V.NoteEditor, { label: p.label, status: st[0], initialHtml: init, onFiles: add,
      footer: h(Photos, { list: photos(p.qid), msg: msg[0], onFiles: add, onRemove: function (id) { store.set('p:' + p.qid + '_' + id, null); } }),
      onChange: function (x) {
      if (x.length > 300000) { st[1]('這則筆記太長，後面的內容沒有儲存'); return; }
      pend.current = x; st[1]('儲存中…'); clearTimeout(timer.current); timer.current = setTimeout(save, 500);
    } });
  }

  /* 詳解：按了才載入。BOOKS 取自考選部「獸醫師考試命題大綱暨參考用書」（114 年起適用），每科列前兩本 */
  var BOOKS = [
    'Pathologic Basis of Veterinary Disease（Zachary）、Pathology of Domestic Animals（Jubb, Kennedy & Palmer）',
    'Veterinary Pharmacology and Therapeutics（Riviere & Papich）、Handbook of Veterinary Pharmacology（Hsu）',
    'Duncan & Prasse’s Veterinary Laboratory Medicine（Latimer）、BSAVA Manual of Canine and Feline Clinical Pathology',
    'Veterinary Medicine（Constable）、Small Animal Internal Medicine（Nelson & Couto）',
    'Veterinary Microbiology and Microbial Disease（Quinn）、簡明獸醫傳染病學（潘銘正、蔡向榮）',
    '獸醫公共衛生學（中華民國獸醫學會）、Veterinary Epidemiology（Thrusfield）'];
  var exCache = {};
  function loadEx(id) {
    if (!exCache[id]) exCache[id] = fetch('data/ex/' + id + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function (e) { delete exCache[id]; throw e; });
    return exCache[id];
  }
  function Explain(p) {
    var open = useState(false), d = useState(null), err = useState(false), s = split(p.qid), on = useRef(true);
    useEffect(function () { on.current = true; return function () { on.current = false; }; }, []);
    function show() { open[1](true); err[1](false); loadEx(s.p).then(function (x) { on.current && d[1](x[s.n - 1] || 'none'); }, function () { on.current && err[1](true); }); }
    if (!open[0]) return h('div', null, h(V.Button, { onClick: show }, '看詳解'));
    if (err[0]) return h('div', { className: 'ex' }, h('p', { role: 'alert' }, '詳解沒有載入成功，請檢查網路。'), h('div', null, h(V.Button, { onClick: show }, '再試一次')));
    if (!d[0]) return h('p', { role: 'status' }, '載入詳解中…');
    if (d[0] === 'none') return h('p', { className: 'caption ve-muted' }, '這一題還沒有詳解。');
    return h('div', { className: 'ex' }, h('p', null, d[0][1]), h('p', null, h('strong', null, '其他選項：'), d[0][2]),
      h('div', { className: 'caption ve-muted ex-src' }, h('p', null, '考試大綱：' + INDEX.subjects[P[s.p].sub] + ' ' + d[0][0]), h('p', null, '想查書可看：' + BOOKS[P[s.p].sub]), h('p', null, '詳解由 AI 撰寫，沒有逐頁核對參考用書。有疑問時以原書與考選部公告為準。')),
      h('div', null, h(V.Button, { onClick: function () { open[1](false); } }, '收起詳解')));
  }

  /* mode: paper 練習整份 / mix 隨機、重做錯題 / exam 測驗 */
  function Quiz(p) {
    useStore();
    var ids = p.ids, st = useState(Math.min(Math.max(p.start || 1, 1), ids.length)), n = st[0], own = useState({}), ask = useState(false);
    var papers = useMemo(function () { var o = {}; ids.forEach(function (q) { o[split(q).p] = 1; }); return Object.keys(o); }, [ids]);
    var L = usePapers(papers), qid = ids[n - 1], ex = p.mode === 'exam' ? store.get('x:' + p.paper) || { a: {} } : null;
    function ans(q) { if (p.mode === 'mix') return own[0][q]; if (ex) { var k = ex.a[split(q).n]; return k || ex.done ? { s: k, r: ex.done } : null; } return store.get('a:' + q); }
    function put(q, v) { own[1](function (o) { var x = Object.assign({}, o); x[q] = v; return x; }); }
    function pick(k) {
      var a = ans(qid); if (a && a.r) return;
      if (p.mode === 'mix') put(qid, { s: k });
      else if (ex) { var x = Object.assign({}, ex, { a: Object.assign({}, ex.a) }); x.a[split(qid).n] = k; store.set('x:' + p.paper, x); }
      else store.set('a:' + qid, { s: k });
    }
    function reveal() {
      var a = ans(qid); if (!a || !a.s || a.r || ex) return;
      var v = { s: a.s, r: 1, ok: V.accepts(question(qid).a, a.s) ? 1 : 0 };
      if (p.mode === 'mix') put(qid, v); store.set('a:' + qid, v);
    }
    function redo() { if (p.mode === 'mix') put(qid, null); else store.set('a:' + qid, null); }
    function jump(k) { st[1](Math.min(Math.max(k, 1), ids.length)); ask[1](false); }
    function submit() {
      var ok = 0, full = true;
      ids.forEach(function (q) { var k = ex.a[split(q).n], right = !!k && V.accepts(question(q).a, k); if (right) ok++; if (k) store.set('a:' + q, { s: k, r: 1, ok: right ? 1 : 0 }); });
      store.set('x:' + p.paper, { a: ex.a, done: 1, ok: ok, n: ids.length, score: Math.round(ok / ids.length * 1000) / 10, at: Date.now() });
      ask[1](false); jump(1); window.scrollTo(0, 0);
    }
    useEffect(function () {
      if (p.mode === 'mix') return;
      history.replaceState(null, '', '#/' + p.mode + '/' + p.paper + '/' + n);
      if (p.mode === 'paper') { var l = store.get('l:last'); if (!l || l.p !== p.paper || l.n !== n) store.set('l:last', { p: p.paper, n: n }); }
    }, [n]);
    var act = useRef(null); act.current = function (e) {
      if (document.querySelector('dialog[open]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.target.isContentEditable || /^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.type !== 'radio')) return;
      var k = e.key.toUpperCase(), radio = e.target.tagName === 'INPUT';
      if (KEYS.indexOf(k) > -1) pick(k); else if (k === 'ARROWRIGHT' && !radio) jump(n + 1); else if (k === 'ARROWLEFT' && !radio) jump(n - 1); else if (k === 'ENTER' && !/^(BUTTON|A)$/.test(e.target.tagName)) { if (ans(qid) && ans(qid).r) jump(n + 1); else reveal(); } else return;
      e.preventDefault();
    };
    useEffect(function () { var f = function (e) { act.current && act.current(e); }; document.addEventListener('keydown', f); return function () { document.removeEventListener('keydown', f); }; }, []);

    if (L.error) return h('div', { className: 'empty' }, h('p', null, '題目沒有載入成功，請檢查網路。'), h(V.Button, { onClick: L.retry }, '再試一次'));
    if (!L.ready) return h('p', { className: 'boot' }, '載入題目中…');
    var q = question(qid), a = ans(qid) || {}, sp = split(qid), pp = P[sp.p], flag = !!store.get('f:' + qid);
    var answered = ids.filter(function (x) { var v = ans(x); return v && v.s; }).length, prev = prevStem(qid);
    var right = ids.filter(function (x) { var v = ans(x); return v && v.r && v.s && V.accepts(question(x).a, v.s); }).length;
    return h(R.Fragment, null, h('a', { className: 'back', href: p.back }, h(V.Icon, { name: 'prev' }), p.backLabel),
      h('div', { className: 'between', style: { marginBottom: 16 } }, h('h1', { className: 'title' }, p.title),
        h('div', { className: 've-row' }, h('span', { className: 'label ve-muted' }, '已作答 ' + answered + ' / ' + ids.length + ' 題' + (p.mode === 'mix' && right ? '，答對 ' + right + ' 題' : '')),
          ex && !ex.done && h(V.Button, { variant: 'primary', onClick: function () { answered === ids.length ? submit() : ask[1](true); } }, '交卷'))),
      ask[0] && h('div', { className: 'msg confirm', role: 'alertdialog', 'aria-label': '確認交卷' }, h('p', null, '還有 ' + (ids.length - answered) + ' 題沒作答，沒作答的題目不計分。'), h('div', { className: 've-row' }, h(V.Button, { onClick: function () { ask[1](false); } }, '繼續作答'), h(V.Button, { variant: 'primary', onClick: submit }, '直接交卷'))),
      ex && ex.done && h('div', { className: 've-card between', style: { marginBottom: 16 } }, h('p', { className: 'score' }, h('strong', null, ex.score + ' 分'), h('span', null, '答對 ' + ex.ok + ' / ' + ex.n + ' 題')), h(V.Button, { onClick: function () { store.set('x:' + p.paper, { a: {} }); jump(1); } }, '重新測驗')),
      h('div', { className: 've-exam' },
        h('div', { className: 'stack' },
          h(V.QuestionCard, { key: qid, number: p.mode === 'mix' ? n : sp.n, source: p.mode === 'mix' ? paperName(pp) + INDEX.subjects[pp.sub] + ' 第 ' + sp.n + ' 題' : INDEX.subjects[pp.sub],
            stem: h(R.Fragment, null, prev.length > 0 && h('div', { className: 'prev' }, prev.map(function (x) { return h('div', { key: x.n }, '前一題：' + x.s, h(Figs, { list: x.f })); })), q.s, h(Figs, { list: q.f })),
            options: KEYS.slice(0, q.o.length).map(function (k, i) { return { key: k, text: h(R.Fragment, null, q.o[i], q.of && q.of[k] && h(Figs, { list: q.of[k], alt: '選項 ' + k + ' 的圖' })) }; }),
            selected: a.s, answer: q.a, revealed: !!a.r, onSelect: pick, flagged: flag, onFlag: function () { store.set('f:' + qid, flag ? null : 1); },
            explanation: (function (fix) { return fix || pp.e ? h(R.Fragment, null, fix, !!pp.e && h(Explain, { qid: qid })) : null; })(Array.isArray(q.a) ? h('p', { className: 'official' }, '考選部更正答案：' + q.a.join('、') + ' 都給分。') : q.a === '*' ? h('p', { className: 'official' }, '考選部更正答案：這一題送分。') : null) },
            h(V.Button, { icon: 'prev', disabled: n === 1, onClick: function () { jump(n - 1); } }, '上一題'),
            ex ? null : a.r ? h(V.Button, { variant: 'plain', onClick: redo }, '重做這題') : h(V.Button, { variant: 'primary', disabled: !a.s, onClick: reveal }, '對答案'),
            h(V.Button, { iconEnd: 'next', disabled: n === ids.length, onClick: function () { jump(n + 1); } }, '下一題')),
          h(V.AnswerSheet, { current: n, onJump: jump, items: ids.map(function (x) { var v = ans(x) || {}; return { selected: v.s, revealed: !!v.r, answer: question(x).a, flagged: !!store.get('f:' + x), noted: !!store.get('n:' + x) || photos(x).length > 0 }; }) })),
        h(Note, { key: store.ns + qid + (store.rev['n:' + qid] || 0), qid: qid, label: '第 ' + (p.mode === 'mix' ? n : sp.n) + ' 題' })));
  }
  function Paper(p) {
    var x = P[p.id], ids = useMemo(function () { var o = []; for (var i = 1; i <= x.n; i++) o.push(x.id + '-' + i); return o; }, [p.id]);
    var start = p.start || (p.mode === 'paper' && store.get('l:last') && store.get('l:last').p === x.id ? store.get('l:last').n : 1);
    return h(Quiz, { mode: p.mode, paper: x.id, ids: ids, start: start, title: h(R.Fragment, null, paperName(x) + INDEX.subjects[x.sub] + (p.mode === 'exam' ? ' 測驗' : '')), back: '#/subject/' + x.sub, backLabel: INDEX.subjects[x.sub] });
  }
  function Mix(p) {
    var ids = useMemo(function () {
      var all = p.sub === 'all', i = +p.sub;
      if (p.redo) { var by = stats().by, w = []; by.forEach(function (b, j) { if (all || j === i) w = w.concat(b.wrong); }); return w.sort(function (a, b) { return a[1] - b[1]; }).slice(0, 50).map(function (x) { return x[0]; }); }
      var pool = INDEX.papers.filter(function (x) { return all || x.sub === i; }), total = pool.reduce(function (t, x) { return t + x.n; }, 0), s = (+p.seed || 1) % 2147483646 + 1, out = [], seen = {};
      while (out.length < Math.min(20, total)) { s = s * 16807 % 2147483647; var k = s % total, j = 0; while (k >= pool[j].n) k -= pool[j++].n; var q = pool[j].id + '-' + (k + 1); if (!seen[q]) { seen[q] = 1; out.push(q); } }
      return out;
    }, []);
    var name = p.sub === 'all' ? '六科' : INDEX.subjects[+p.sub], back = p.redo ? '#/wrong' : p.sub === 'all' ? '#/' : '#/subject/' + p.sub;
    if (!ids.length) return h('div', { className: 'empty' }, h('p', null, '目前沒有錯題。'), h('a', { href: '#/' }, '回題庫'));
    return h(Quiz, { mode: 'mix', ids: ids, title: name + (p.redo ? ' 重做錯題' : ' 隨機練習'), back: back, backLabel: p.redo ? '錯題' : p.sub === 'all' ? '題庫' : name });
  }

  function List(p) {
    var show = useState(20), ids = p.items.slice(0, show[0]), need = {}; ids.forEach(function (x) { need[split(x[0]).p] = 1; });
    var L = usePapers(Object.keys(need));
    if (!p.items.length) return h('p', { className: 'empty' }, p.empty);
    if (L.error) return h('div', { className: 'empty' }, h('p', null, '題目沒有載入成功，請檢查網路。'), h(V.Button, { onClick: L.retry }, '再試一次'));
    if (!L.ready) return h('p', { className: 'boot' }, '載入題目中…');
    return h('div', { className: 'stack' }, ids.map(function (x) {
      var s = split(x[0]), q = question(x[0]), pp = P[s.p];
      return h('article', { key: x[0], className: 've-card item' }, h('div', { className: 'between' }, h('p', { className: 'caption ve-muted' }, paperName(pp) + INDEX.subjects[pp.sub] + ' 第 ' + s.n + ' 題'), h('a', { className: 'label', href: '#/paper/' + s.p + '/' + s.n }, '看這題')),
        h('p', { className: 'stem-s' }, p.stem ? p.stem(q.s) : q.s), p.render(x, q));
    }), p.items.length > show[0] && h(V.Button, { onClick: function () { show[1](show[0] + 20); } }, '再顯示 20 題'));
  }
  function Filter(p) { return h('div', { className: 'tabs', role: 'group', 'aria-label': p.label }, p.items.map(function (x) { return h('button', { key: x[0], type: 'button', 'aria-pressed': p.value === x[0], onClick: function () { p.onChange(x[0]); } }, x[1]); })); }
  function subjectTabs(count) { return [['all', '全部']].concat(INDEX.subjects.map(function (s, i) { return [i, s.replace('獸醫', '') + (count ? ' ' + count[i] : '')]; })); }
  function Wrong() {
    useStore();
    var tab = useState('wrong'), sub = useState('all'), by = stats().by, items;
    if (tab[0] === 'wrong') items = by.reduce(function (a, b, i) { return sub[0] === 'all' || sub[0] === i ? a.concat(b.wrong) : a; }, []);
    else items = store.all('f:').filter(function (x) { var p = P[split(x[0]).p]; return p && (sub[0] === 'all' || p.sub === sub[0]); }).map(function (x) { return [x[0], x[2]]; });
    items.sort(function (a, b) { return b[1] - a[1]; });
    return h(R.Fragment, null, h('div', { className: 'between' }, h('h1', { className: 'title' }, tab[0] === 'wrong' ? '錯題' : '已標記'), tab[0] === 'wrong' && items.length > 0 && h('a', { className: 've-btn ve-btn-primary', href: '#/redo/' + sub[0] }, '重做' + (items.length > 50 ? '最早的 50 題' : '這 ' + items.length + ' 題'))),
      h('div', { className: 'stack', style: { margin: '16px 0' } }, h(Filter, { label: '類型', value: tab[0], onChange: tab[1], items: [['wrong', '答錯的題目'], ['flag', '標記的題目']] }), h(Filter, { label: '科目', value: sub[0], onChange: sub[1], items: subjectTabs() })),
      h(List, { key: tab[0] + sub[0], items: items, empty: tab[0] === 'wrong' ? '沒有錯題。答錯的題目會自動收在這裡，重做答對後就會移出。' : '還沒有標記。作答時按「標記」，題目就會收在這裡。', render: function (x, q) {
        var a = store.get('a:' + x[0]); if (!a || !a.r) return null;
        var t = function (k) { var o = q.o[KEYS.indexOf(k)]; return k + (o ? ' ' + o : ''); };
        return h('div', { className: 'body' }, !a.ok && h('p', null, h('span', { className: 'bad' }, '你的答案 '), t(a.s)), h('p', null, h('strong', null, '正解 '), q.a === '*' ? '送分' : [].concat(q.a).map(t).join('；')));
      } }));
  }
  function Notes() {
    useStore();
    var s = useState(''), sub = useState('all');
    var rows = {}, word = s[0].trim().toLowerCase();
    store.all('n:').forEach(function (x) { rows[x[0]] = [x[0], x[1], x[2]]; });
    store.all('p:').forEach(function (x) { var q = x[0].slice(0, x[0].lastIndexOf('_')), r = rows[q] || (rows[q] = [q, '', 0]); r[2] = Math.max(r[2], x[2]); });
    var items = Object.keys(rows).map(function (k) { return rows[k]; }).filter(function (x) { var p = P[split(x[0]).p]; return p && (sub[0] === 'all' || p.sub === sub[0]) && (!word || plain(x[1]).toLowerCase().indexOf(word) > -1); }).sort(function (a, b) { return b[2] - a[2]; });
    return h(R.Fragment, null, h('div', { className: 'between' }, h('h1', { className: 'title' }, '筆記'), h('span', { className: 'label ve-muted' }, items.length + ' 則')),
      h('div', { className: 'stack', style: { margin: '16px 0' } }, h('input', { className: 'field', type: 'search', id: 'note-search', 'aria-label': '搜尋筆記', placeholder: '搜尋筆記內容', value: s[0], onChange: function (e) { s[1](e.target.value); } }), h(Filter, { label: '科目', value: sub[0], onChange: sub[1], items: subjectTabs() })),
      h(List, { key: sub[0], items: items, empty: s[0] ? '找不到符合的筆記。' : '還沒有筆記。作答時在題目旁邊寫下的內容會收在這裡。', render: function (x) { return h(R.Fragment, null, x[1] && h('div', { className: 've-edit note', dangerouslySetInnerHTML: { __html: clean(x[1]) } }), h(Photos, { list: photos(x[0]) })); } }));
  }
  function Progress() {
    useStore();
    var st = stats(), done = st.by.reduce(function (t, b) { return t + b.done; }, 0), ok = st.by.reduce(function (t, b) { return t + b.ok; }, 0);
    var exams = store.all('x:').filter(function (x) { return x[1].done && P[x[0]]; }).sort(function (a, b) { return b[1].at - a[1].at; });
    return h(R.Fragment, null, h('div', { className: 'between' }, h('h1', { className: 'title' }, '進度'), done > 0 && h('span', { className: 'label ve-muted' }, '共 ' + done.toLocaleString() + ' 題，答對率 ' + Math.round(ok / done * 100) + '%')),
      h('div', { className: 've-grid sec' }, INDEX.subjects.map(function (n, i) { return h(V.SubjectCard, { key: i, name: n, range: range(i), done: st.by[i].done, total: subjectTotal(i), rate: st.by[i].rate, href: '#/subject/' + i }); })),
      h('h2', { className: 'heading sec' }, '測驗成績'),
      exams.length ? h('ul', { className: 'rows' }, exams.map(function (x) { var p = P[x[0]]; return h('li', { key: x[0], style: { gridTemplateColumns: 'minmax(0,1fr) auto auto' } }, h('span', null, paperName(p) + INDEX.subjects[p.sub]), h('strong', { className: 've-num' }, x[1].score + ' 分'), h('a', { href: '#/exam/' + x[0] }, '看結果')); })) : h('p', { className: 'empty' }, '還沒有測驗成績。到科目頁選「測驗」，交卷後成績會記在這裡。'));
  }
  function Login() {
    useStore();
    var busy = useState(false), u = store.user;
    if (u) return h('div', { className: 'login-wrap' }, h('section', { className: 've-card ve-login' }, h('h1', { className: 'heading' }, u.name), h(V.SyncStatus, { state: store.status() }),
      store.pending() > 0 ? h('p', { className: 'msg' }, '還有 ' + store.pending() + ' 筆沒同步。現在登出的話，這些紀錄會留在這台裝置，下次登入同一個帳號再上傳。') : h('p', { className: 'body' }, '作答紀錄和筆記都存在你的帳號。登出後，這台裝置上的紀錄會清除。'),
      h(V.Button, { onClick: function () { store.signOut().then(function () { go('#/'); }); } }, '登出')));
    return h('div', { className: 'login-wrap' }, h('div', { className: 'stack' }, !store.cloudReady && h('p', { className: 'msg', style: { maxWidth: 400 } }, 'Google 登入還沒設定好。在那之前，可以先到「備份」頁開自動備份。'),
      h(V.LoginCard, { localCount: store.guestCount(), busy: busy[0], error: store.error, onGoogle: store.cloudReady ? function () { busy[1](true); store.signIn().then(function () { busy[1](false); if (store.user) go('#/'); }); } : function () { store.error = '網站還沒連上 Firebase，暫時不能登入。'; store.notify(); }, onGuest: function () { go('#/'); } })));
  }
  function keep() { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); }
  function clock(t) { var d = new Date(t); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function status() { if (store.full()) return 'full'; if (store.cloudReady) return store.status(); return backup.state === 'off' ? 'local' : backup.state; }
  function flag(k) { try { return +localStorage.getItem('ve:@' + k) || 0; } catch (e) { return 0; } }
  /* Firebase 設定好之前才用資料夾備份；設定好之後改成提醒登入。累積 20 筆以上才提醒；按「稍後」三天內不再出現 */
  function Remind() {
    if (backup.state === 'paused') return h('div', { className: 'msg remind', role: 'status' }, h('p', null, '自動備份暫停了。瀏覽器重新開啟後，需要你再允許一次。'), h(V.Button, { onClick: backup.resume }, '繼續備份'));
    if (backup.state === 'failed') return h('div', { className: 'msg err remind', role: 'alert' }, h('p', null, backup.error), h(V.Button, { onClick: function () { go('#/backup'); } }, '查看備份'));
    if (store.user || backup.state !== 'off') return null;
    var since = flag('saved'), n = store.all('a:').concat(store.all('n:')).filter(function (x) { return x[2] > since; }).length, now = Date.now();
    if (n < 20 || now - since < 3 * 864e5 || now - flag('later') < 3 * 864e5) return null;
    return h('div', { className: 'msg remind', role: 'status' }, h('p', null, '有 ' + n + ' 筆紀錄目前只存在這個瀏覽器裡。' + (store.cloudReady ? '登入後會存進你的帳號。' : '建議先備份。')), h('div', { className: 've-row' }, h(V.Button, { onClick: function () { try { localStorage.setItem('ve:@later', now); } catch (e) {} store.notify(); } }, '稍後'), store.cloudReady ? h(V.Button, { onClick: function () { go('#/login'); } }, '登入') : h(V.Button, { onClick: function () { go('#/backup'); } }, '去備份')));
  }
  function Backup() {
    useStore();
    var msg = useState(null), file = useRef(null), on = backup.state !== 'off', last = flag('saved');
    function save() { var b = new Blob([JSON.stringify(store.exportAll())], { type: 'application/json' }), a = document.createElement('a'), d = new Date(); a.href = URL.createObjectURL(b); a.download = '獸醫師國考備份-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); try { localStorage.setItem('ve:@saved', Date.now()); } catch (e) {} store.notify(); }
    function load(e) { var f = e.target.files[0]; e.target.value = ''; if (!f) return; f.text().then(function (t) { msg[1](['', '已匯入 ' + store.importAll(JSON.parse(t)) + ' 筆紀錄。']); }).catch(function () { msg[1](['err', '這個檔案不是獸醫師國考的備份檔，沒有匯入。']); }); }
    function pick() { keep(); msg[1](null); backup.pick(); }
    return h(R.Fragment, null, h('h1', { className: 'title' }, '備份'),
      store.cloudReady ? h('section', { className: 've-card stack sec' }, h('h2', { className: 'heading' }, '帳號同步'), store.user ? h('div', { className: 'between' }, h('p', { className: 'body' }, '作答紀錄和筆記會自動存到「' + store.user.name + '」的帳號。'), h(V.SyncStatus, { state: status() })) : h(R.Fragment, null, h('p', { className: 'body' }, '登入 Google 帳號後，作答紀錄和筆記會自動同步。'), h('div', { className: 've-row' }, h(V.Button, { variant: 'primary', onClick: function () { go('#/login'); } }, '登入'))))
      : h('section', { className: 've-card stack sec' }, h('h2', { className: 'heading' }, '自動備份'),
        !backup.supported ? h('p', { className: 'body' }, '這個瀏覽器不支援自動備份。電腦請改用 Chrome 或 Edge；手機請用下面的手動備份。')
          : on ? h(R.Fragment, null, h('div', { className: 'between' }, h('p', { className: 'body' }, '備份到「' + backup.folder + '」資料夾裡的「' + backup.file + '」。' + (backup.at ? '上次備份 ' + clock(backup.at) + '。' : '')), h(V.SyncStatus, { state: status() })),
            h('div', { className: 've-row' }, backup.state === 'paused' && h(V.Button, { variant: 'primary', onClick: backup.resume }, '繼續備份'), h(V.Button, { onClick: pick }, '換一個資料夾'), h(V.Button, { variant: 'plain', onClick: backup.stop }, '停止自動備份')))
          : h(R.Fragment, null, h('p', { className: 'body' }, '選一個資料夾，之後每次作答和寫筆記都會自動存進去，不需要帳號。就算瀏覽器的資料被清掉，重新選同一個資料夾就能全部找回來。'),
            h('div', { className: 've-row' }, h(V.Button, { variant: 'primary', onClick: pick }, '選擇備份資料夾'))),
        backup.error && h('p', { className: 'msg err', role: 'alert' }, backup.error),
        backup.supported && h('ul', { className: 'steps body' }, h('li', null, '建議在「文件」裡新增一個資料夾，例如「獸醫師國考備份」。'), h('li', null, '選放在 iCloud 雲碟或 Google 雲端硬碟裡的資料夾，電腦壞了也找得回來。兩台電腦選同一個資料夾，紀錄會合在一起。'), h('li', null, '重新開啟瀏覽器時如果出現詢問，選「每次造訪時都允許」，以後就不會再問。'))),
      h('section', { className: 've-card stack sec' }, h('h2', { className: 'heading' }, '手動備份'),
        h('p', { className: 'body' }, '把作答紀錄和筆記存成一個檔案。換裝置時，在新裝置匯入這個檔案就能接著寫。匯入不會刪掉現有的紀錄。' + (last ? '上次下載是 ' + (new Date(last).getMonth() + 1) + ' 月 ' + new Date(last).getDate() + ' 日。' : '')),
        h('div', { className: 've-row' }, h(V.Button, { onClick: function () { keep(); save(); } }, '下載備份'), h(V.Button, { onClick: function () { file.current.click(); } }, '匯入備份'), h('input', { ref: file, type: 'file', accept: '.json,application/json', hidden: true, onChange: load })),
        msg[0] && h('p', { className: 'msg ' + msg[0][0], role: 'status' }, msg[0][1]),
        h('p', { className: 'caption ve-muted' }, 'iPhone 和 iPad 的 Safari 會清掉 7 天沒開過的網站資料。請先用「分享」裡的「加入主畫面」，再從主畫面開啟來練習。')));
  }

  function App() {
    useStore();
    var r = useState(location.hash);
    useEffect(function () { var f = function () { r[1](location.hash); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return function () { window.removeEventListener('hashchange', f); }; }, []);
    var a = r[0].replace(/^#\/?/, '').split('/'), page, cur = 'home', k = store.ns + r[0];
    if (a[0] === 'subject' && INDEX.subjects[+a[1]]) page = h(Subject, { key: k, sub: +a[1] });
    else if ((a[0] === 'paper' || a[0] === 'exam') && P[a[1]]) page = h(Paper, { key: k, mode: a[0], id: a[1], start: +a[2] });
    else if (a[0] === 'random') page = h(Mix, { key: k, sub: a[1], seed: a[2] });
    else if (a[0] === 'redo') { page = h(Mix, { key: k, sub: a[1], redo: true }); cur = 'wrong'; }
    else if (a[0] === 'wrong') { page = h(Wrong); cur = 'wrong'; }
    else if (a[0] === 'notes') { page = h(Notes); cur = 'notes'; }
    else if (a[0] === 'progress') { page = h(Progress); cur = 'progress'; }
    else if (a[0] === 'login') { page = h(Login); cur = ''; }
    else if (a[0] === 'backup') { page = h(Backup); cur = 'backup'; }
    else page = h(Home);
    return h(R.Fragment, null,
      h(V.TopBar, { items: NAV, current: cur, homeHref: '#/', sync: status(), syncHref: store.cloudReady ? '#/login' : '#/backup', user: store.user, onLogin: function () { go('#/login'); }, onAccount: function () { go('#/login'); } }),
      h('main', { className: 've-page' }, a[0] !== 'backup' && a[0] !== 'login' && h(Remind), page, h('footer', { className: 'foot caption' }, '試題與答案取自考選部公開資料。圖文以考選部公告為準。')));
  }

  fetch('data/index.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    INDEX = d; d.papers.forEach(function (p) { P[p.id] = p; });
    ReactDOM.createRoot(document.getElementById('root')).render(h(App)); if (!store.cloudReady) backup.start();
  }).catch(function (e) { console.error(e); document.querySelector('#root').innerHTML = '<p class="boot">題庫沒有載入成功，請重新整理再試一次。</p>'; });
})();
