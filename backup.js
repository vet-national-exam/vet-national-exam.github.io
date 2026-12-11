/* 自動備份：把全部紀錄寫進使用者選的資料夾裡的一個檔案，不需要帳號。
   每次先讀檔案、合併，再寫回去，所以清掉瀏覽器資料後重選同一個資料夾就能還原，
   兩台電腦共用同一個雲端硬碟資料夾時也會合在一起。需要 Chrome 或 Edge（電腦版）。 */
(function () {
  'use strict';
  var FILE = '獸醫國考紀錄.json';
  function idb(mode, run) {
    return new Promise(function (ok, no) {
      var o = indexedDB.open('vetexam', 1);
      o.onupgradeneeded = function () { o.result.createObjectStore('kv'); };
      o.onerror = function () { no(o.error); };
      o.onsuccess = function () {
        var db = o.result, t = db.transaction('kv', mode), q = run(t.objectStore('kv'));
        t.oncomplete = function () { db.close(); ok(q.result); };
        t.onabort = t.onerror = function () { db.close(); no(t.error); };
      };
    });
  }
  window.VetBackup = function (store) {
    var dir = null, seen = '', timer = null, running = null, again = false, retry = 5000;
    var B = { supported: 'showDirectoryPicker' in window, state: 'off', folder: '', at: 0, error: '', file: FILE };
    function to(state, error) { B.state = state; B.error = error || ''; store.notify(); }
    function stamp(f) { return f.lastModified + '/' + f.size; }
    function ask(q) { return dir[q] ? dir[q]({ mode: 'readwrite' }) : Promise.resolve('granted'); }
    function lock(f) { return navigator.locks ? navigator.locks.request('ve-backup', f) : f(); }

    async function pass() {
      var fh = await dir.getFileHandle(FILE, { create: true }), f = await fh.getFile(), got = {}, t;
      if (f.size) {
        t = await f.text();
        try { got = JSON.parse(t); if (got.app !== 'vetexam' || !got.items) throw 0; } catch (e) { throw Object.assign(new Error('bad'), { name: 'BadFile' }); }
        got = got.items;
        if (stamp(f) !== seen) store.mergeItems(got);
      }
      var all = store.allItems(), keys = Object.keys(all);
      if (!f.size || keys.some(function (k) { return !got[k] || got[k].t < all[k].t; })) {
        Object.keys(got).forEach(function (k) { if (!all[k]) all[k] = got[k]; });
        var w = await fh.createWritable();
        try { await w.write(JSON.stringify({ app: 'vetexam', version: 1, items: all })); await w.close(); } catch (e) { try { await w.abort(); } catch (x) {} throw e; }
        f = await fh.getFile();
      }
      seen = stamp(f); store.markSaved(all); B.at = Date.now();
    }
    function sync() {
      if (!dir || B.state === 'paused' || B.state === 'off') return Promise.resolve();
      if (running) { again = true; return running; }
      clearTimeout(timer); timer = null;
      var mine = dir;
      if (B.state !== 'backing' && store.unsaved()) to('backing');
      running = lock(pass).then(function () { running = null; retry = 5000; if (dir === mine) to('backed'); }, function (e) {
        running = null; if (dir !== mine) return;
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError') return to('paused');
        console.error('backup', e);
        to('failed', e.name === 'NotFoundError' ? '找不到備份資料夾，可能被移動或刪除了。請重新選一次。' : e.name === 'BadFile' ? '資料夾裡的「' + FILE + '」讀不出來，所以沒有覆蓋它。請改選別的資料夾。' : '寫入備份檔失敗，會自動再試。');
        if (!/NotFoundError|BadFile/.test(e.name)) { timer = setTimeout(sync, retry); retry = Math.min(retry * 2, 120000); }
      }).then(function () { if (again) { again = false; return sync(); } });
      return running;
    }
    B.sync = sync;
    B.pick = async function () {
      var d;
      try { d = await window.showDirectoryPicker({ id: 'vetexam', mode: 'readwrite' }); } catch (e) { if (e.name !== 'AbortError') to(B.state, '瀏覽器不允許使用這個資料夾，請改選別的，或在裡面新增一個資料夾。'); return; }
      if (running) await running;
      dir = d; seen = ''; B.folder = d.name; to('backing');
      try { await idb('readwrite', function (s) { return s.put(d, 'dir'); }); } catch (e) { console.error(e); }
      await sync();
    };
    /* 重新開啟瀏覽器後，Chrome 會要求使用者再按一次允許 */
    B.resume = async function () {
      if ((await ask('requestPermission')) === 'granted') { to('backing'); await sync(); }
    };
    B.stop = async function () { if (running) await running; dir = null; clearTimeout(timer); B.at = 0; B.folder = ''; to('off'); await idb('readwrite', function (s) { return s.delete('dir'); }); };
    B.start = async function () {
      if (!B.supported) return;
      try { var d = await idb('readonly', function (s) { return s.get('dir'); }); } catch (e) { return; }
      if (!d || dir) return;
      dir = d; B.folder = d.name;
      if ((await ask('queryPermission')) !== 'granted') return to('paused');
      to('backing'); await sync();
    };
    store.subscribe(function () { if (dir && !timer && (B.state === 'backed' || B.state === 'backing') && store.unsaved()) timer = setTimeout(sync, 1500); });
    document.addEventListener('visibilitychange', function () { sync(); });
    window.addEventListener('focus', function () { sync(); });
    return B;
  };
})();
