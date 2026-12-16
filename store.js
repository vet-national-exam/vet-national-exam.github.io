/* 使用者資料：先寫進這台裝置（localStorage），登入後再同步到雲端。
   每筆資料一個鍵：a:題號（作答） f:題號（標記） n:題號（筆記） x:試卷（測驗） l:last（上次位置）
   p:題號_編號（筆記照片，一張一筆）
   每筆內容：{v 值, t 修改時間, b 上次和雲端一致時的 t, d 1=還沒同步}
   照片太大，localStorage 放不下，改存在 IndexedDB；其他資料照舊。 */
(function () {
  'use strict';
  function photoDb() {
    var opened = null;
    function db() {
      if (!opened) opened = new Promise(function (ok, no) {
        var o = indexedDB.open('vetexam-photos', 1);
        o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
        o.onsuccess = function () { ok(o.result); };
        o.onerror = function () { opened = null; no(o.error); };
      });
      return opened;
    }
    function run(mode, fn) {
      return db().then(function (d) {
        return new Promise(function (ok, no) {
          var t = d.transaction('kv', mode), r = fn(t.objectStore('kv'));
          t.oncomplete = function () { ok(r && r.result); };
          t.onabort = t.onerror = function () { no(t.error); };
        });
      });
    }
    function range(p) { return IDBKeyRange.bound(p, p + '￿'); }
    return {
      load: function (p) {
        var out = [];
        return run('readonly', function (s) { s.openCursor(range(p)).onsuccess = function (e) { var c = e.target.result; if (c) { out.push([c.key, c.value]); c.continue(); } }; }).then(function () { return out; });
      },
      put: function (k, v) { return run('readwrite', function (s) { s.put(v, k); }); },
      clear: function (p) { return run('readwrite', function (s) { s.delete(range(p)); }); }
    };
  }
  function isPhoto(k) { return k.indexOf('p:') === 0; }

  function makeStore(ls, cloud, photos) {
    photos = photos || photoDb();
    var loaded = Promise.resolve(), connecting = false;
    var P = 've:', mem = new Map(), subs = [], ver = 0, unsub = null, timer = null, busy = false, ready = false, full = false, failed = false, retry = 4000;
    var remembered = null;
    try { remembered = JSON.parse(ls.getItem(P + '@user')); } catch (e) {}
    var S = { user: null, ns: 'guest', cloudReady: !!cloud, rev: {}, error: '' };
    var device = ls.getItem(P + '@device');
    if (!device) { device = Math.random().toString(36).slice(2, 10); try { ls.setItem(P + '@device', device); } catch (e) {} }

    function pre(ns) { return P + (ns || S.ns) + ':'; }
    function emit() { ver++; subs.slice().forEach(function (f) { f(ver); }); }
    function persist(k) {
      if (isPhoto(k)) return photos.put(pre() + k, Object.assign({}, mem.get(k))).then(function () { return true; }, function (e) { full = true; if (typeof console !== 'undefined') console.error('photo save', e); emit(); return false; });
      try { ls.setItem(pre() + k, JSON.stringify(mem.get(k))); full = false; } catch (e) { full = true; }
      return Promise.resolve(!full);
    }
    /* 把這個帳號（或訪客）的照片讀進記憶體。已經在記憶體裡的比較新，不覆蓋。 */
    function loadPhotos() {
      var p = pre(), m = mem;
      return photos.load(p).then(function (list) {
        if (m !== mem || !list.length) return;
        list.forEach(function (x) { var k = x[0].slice(p.length); if (!m.has(k)) m.set(k, x[1]); });
        emit(); push(600);
      }, function (e) { if (typeof console !== 'undefined') console.error('photo load', e); });
    }
    function readAll(ns) {
      var m = new Map(), p = pre(ns), i, key;
      for (i = 0; i < ls.length; i++) {
        key = ls.key(i);
        if (key.indexOf(p) === 0 && key.charAt(p.length) !== '@') try { m.set(key.slice(p.length), JSON.parse(ls.getItem(key))); } catch (e) {}
      }
      return m;
    }
    function clearNs(ns) {
      var p = pre(ns), del = [], i;
      for (i = 0; i < ls.length; i++) if (ls.key(i).indexOf(p) === 0) del.push(ls.key(i));
      del.forEach(function (k) { ls.removeItem(k); });
      photos.clear(p).catch(function () {});
    }
    function dirty() { var o = []; mem.forEach(function (e, k) { if (e.d) o.push(k); }); return o; }
    function text(h) { return String(h || '').replace(/<[^>]*>/g, '').trim(); }
    function joinNotes(a, b) {
      if (!text(a) || a === b) return b; if (!text(b)) return a;
      return a + '<div><b>── 另一台裝置的筆記 ──</b></div>' + b;
    }

    S.get = function (k) { var e = mem.get(k); return e ? e.v : null; };
    S.entry = function (k) { return mem.get(k); };
    S.all = function (prefix) { var o = []; mem.forEach(function (e, k) { if (k.indexOf(prefix) === 0 && e.v != null && e.v !== '') o.push([k.slice(prefix.length), e.v, e.t]); }); return o; };
    S.set = function (k, v) {
      var old = mem.get(k);
      mem.set(k, { v: v, t: Math.max(Date.now(), old ? old.t + 1 : 0), b: old ? old.b : undefined, d: 1 });
      persist(k); emit(); push(600);
    };
    S.subscribe = function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; };
    S.version = function () { return ver; };
    S.pending = function () { return S.user ? dirty().length : 0; };
    S.status = function () {
      if (full) return 'full';
      if (!S.user) return 'guest';
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
      if (failed) return 'error';
      return !ready || busy || dirty().length ? 'saving' : 'saved';
    };
    S.guestCount = function () { var n = 0; readAll('guest').forEach(function (e, k) { if (k.indexOf('a:') === 0 && e.v) n++; }); return n; };

    function push(wait) {
      if (!S.user || !cloud) return;
      clearTimeout(timer); timer = setTimeout(flush, wait);
    }
    function flush() {
      if (!S.user || !ready || busy) return;
      var keys = [], size = 0;   // 照片比較大，一批不超過約 4 MB
      dirty().slice(0, 200).some(function (k) { var n = String(mem.get(k).v || '').length; if (keys.length && size + n > 4e6) return true; keys.push(k); size += n; return false; });
      if (!keys.length) return;
      var uid = S.user.uid, sent = keys.map(function (k) { var e = mem.get(k); return { k: k, v: e.v, t: e.t, d: device }; });
      busy = true; emit();
      cloud.write(uid, sent).then(function () {
        busy = false; failed = false; retry = 4000;
        if (!S.user || S.user.uid !== uid) return;
        sent.forEach(function (x) { var e = mem.get(x.k); if (!e) return; e.b = x.t; if (e.t === x.t) delete e.d; persist(x.k); });
        emit(); if (dirty().length) push(50);
      }, function (err) {
        busy = false; failed = true; if (typeof console !== 'undefined') console.error('sync write', err);
        emit(); push(retry); retry = Math.min(retry * 2, 120000);
      });
    }
    /* 合併雲端資料。作答、標記、測驗：新的蓋舊的。筆記兩邊都改過：兩份都留。 */
    function merge(items) {
      var changed = false;
      items.forEach(function (r) {
        var e = mem.get(r.k);
        if (e && (r.t === e.b || r.t === e.t)) { if (r.t === e.t && e.d) { delete e.d; e.b = r.t; persist(r.k); changed = true; } return; }
        if (e && e.d && r.d === device && r.t < e.t) { e.b = r.t; persist(r.k); return; }
        if (e && !e.d && r.t < e.t) return;
        if (e && e.d && r.k.indexOf('n:') === 0 && e.v !== r.v && text(e.v) && text(r.v)) {
          mem.set(r.k, { v: joinNotes(r.v, e.v), t: Math.max(Date.now(), e.t, r.t) + 1, b: r.t, d: 1 }); S.rev[r.k] = (S.rev[r.k] || 0) + 1;
        } else if (e && e.d && e.t > r.t) { e.b = r.t; }
        else { mem.set(r.k, { v: r.v, t: r.t, b: r.t }); S.rev[r.k] = (S.rev[r.k] || 0) + 1; }
        persist(r.k); changed = true;
      });
      return changed;
    }
    function adoptGuest(pics) {
      var g = readAll('guest'), gp = pre('guest');
      (pics || []).forEach(function (x) { g.set(x[0].slice(gp.length), x[1]); });
      if (!g.size) return;
      var saves = [];
      g.forEach(function (e, k) {
        if (e.v == null || e.v === '') return;
        var m = mem.get(k);
        if (!m || m.v == null) mem.set(k, { v: e.v, t: e.t, b: m ? m.b : undefined, d: 1 });
        else if (k.indexOf('n:') === 0 && m.v !== e.v) mem.set(k, { v: joinNotes(m.v, e.v), t: Math.max(m.t, e.t) + 1, b: m.b, d: 1 });
        else if (e.t > m.t) mem.set(k, { v: e.v, t: e.t, b: m.b, d: 1 });
        saves.push(persist(k));
      });
      /* 全部都存好了才清掉訪客那一份 */
      return Promise.all(saves).then(function (ok) { if (ok.every(Boolean)) clearNs('guest'); });
    }
    function open(user) {
      if (unsub) { unsub(); unsub = null; }
      clearTimeout(timer); busy = false; ready = false; failed = false; connecting = false;
      S.user = user; S.ns = user ? 'u.' + user.uid : 'guest'; mem = readAll(S.ns); loaded = loadPhotos();
    }
    function connect() {
      var uid = S.user.uid, mine = mem;
      if (connecting) return;
      connecting = true;
      Promise.all([loaded, photos.load(pre('guest')).catch(function () { return []; })]).then(function (r) {
        if (mine !== mem || unsub) return;
        var since = +ls.getItem(pre() + '@sync') || 0;
        adoptGuest(r[1]);
        unsub = cloud.listen(uid, since, function (items, maxS) {
          if (!S.user || S.user.uid !== uid) return;
          merge(items); ready = true; failed = false;
          if (maxS) try { ls.setItem(pre() + '@sync', String(maxS)); } catch (e) {}
          emit(); push(50);
        }, function (err) { failed = true; if (typeof console !== 'undefined') console.error('sync listen', err); emit(); });
        emit();
      });
    }

    if (cloud && remembered) open(remembered); else { mem = readAll('guest'); loaded = loadPhotos(); }
    if (cloud) cloud.onUser(function (u) {
      if (u) {
        if (!S.user || S.user.uid !== u.uid) open(u); else S.user = u;
        try { ls.setItem(P + '@user', JSON.stringify(u)); } catch (e) {}
        if (!unsub) connect();
      } else { ls.removeItem(P + '@user'); if (S.user) open(null); }
      S.error = ''; emit();
    }, function () { failed = true; emit(); });
    S.signIn = function () {
      S.error = '';
      return cloud ? cloud.signIn().catch(function (e) {
        S.error = /popup-closed|cancelled/.test(e.code) ? 'Google 視窗被關閉，請再試一次。' : /popup-blocked/.test(e.code) ? '瀏覽器擋下了 Google 視窗，請允許彈出式視窗後再試。' : /unauthorized-domain/.test(e.code) ? '這個網址還沒加入 Firebase 的授權網域。' : /network/.test(e.code) ? '連不上網路，請稍後再試。' : '登入沒有成功，請再試一次。（' + (e.code || e.message) + '）'; emit();
      }) : Promise.resolve();
    };
    /* 有資料還沒同步時保留在裝置上，下次登入再補傳；都同步了才清掉，共用電腦不會留下紀錄。 */
    S.signOut = function () {
      var ns = S.ns, left = dirty().length;
      return cloud.signOut().then(function () { if (!left) clearNs(ns); if (S.user) open(null); ls.removeItem(P + '@user'); emit(); });
    };
    S.exportAll = function () { var o = {}; mem.forEach(function (e, k) { if (e.v != null && e.v !== '') o[k] = { v: e.v, t: e.t }; }); return { app: 'vetexam', version: 1, items: o }; };
    S.importAll = function (data) {
      if (!data || data.app !== 'vetexam' || !data.items) throw new Error('bad file');
      var n = 0;
      Object.keys(data.items).forEach(function (k) {
        var r = data.items[k], e = mem.get(k); if (!/^[afnxlp]:[\w-]+$/.test(k) || !r || typeof r.t !== 'number' || r.v == null || r.v === '') return;
        if (k.charAt(0) === 'n' && typeof r.v !== 'string') return;
        if (isPhoto(k) && !/^data:image\/(jpeg|png|webp);base64,/.test(r.v)) return;
        var v = r.v;
        if (e && e.v != null && e.v !== '') { if (JSON.stringify(e.v) === JSON.stringify(v)) return; if (k.charAt(0) === 'n') v = joinNotes(e.v, v); else if (e.t >= r.t) return; }
        mem.set(k, { v: v, t: Date.now(), b: e ? e.b : undefined, d: 1 }); S.rev[k] = (S.rev[k] || 0) + 1; persist(k); n++;
      });
      emit(); push(50); return n;
    };
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', function () { failed = false; emit(); push(50); });
      window.addEventListener('offline', emit);
      window.addEventListener('storage', function (ev) {
        var p = pre(); if (!ev.key || ev.key.indexOf(p) !== 0 || ev.key.charAt(p.length) === '@') return;
        var k = ev.key.slice(p.length); if (ev.newValue == null) mem.delete(k); else try { var was = mem.get(k), e = JSON.parse(ev.newValue); mem.set(k, e); if (!was || was.v !== e.v) S.rev[k] = (S.rev[k] || 0) + 1; } catch (x) {}
        emit();
      });
    }
    /* 給自動備份用：含刪除紀錄，才能讓刪除也同步過去 */
    S.allItems = function () { var o = {}; mem.forEach(function (e, k) { o[k] = { v: e.v, t: e.t, d: device }; }); return o; };
    S.mergeItems = function (items) { merge(Object.keys(items).filter(function (k) { return /^[afnxlp]:[\w-]+$/.test(k) && items[k] && typeof items[k].t === 'number'; }).map(function (k) { return Object.assign({ k: k }, items[k]); })); emit(); };
    S.markSaved = function (all) { mem.forEach(function (e, k) { if (e.d && all[k] && all[k].t === e.t) { delete e.d; e.b = e.t; persist(k); } }); };
    S.unsaved = function () { return dirty().length; };
    S.full = function () { return full; };
    S.flush = flush;
    S.notify = emit;
    return S;
  }
  window.VetStore = { make: makeStore };
})();
