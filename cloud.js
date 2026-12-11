/* 雲端：Firebase Google 登入 + Firestore。資料放在 users/{uid}/items/{鍵}。 */
window.VetCloud = function (config) {
  'use strict';
  if (!config) return null;
  var B = 'https://www.gstatic.com/firebasejs/10.14.1/firebase-';
  var load = Promise.all([import(B + 'app.js'), import(B + 'auth.js'), import(B + 'firestore.js')]).then(function (m) {
    var app = m[0].initializeApp(config), auth = m[1].getAuth(app);
    auth.languageCode = 'zh-TW';
    return { A: m[1], F: m[2], auth: auth, db: m[2].getFirestore(app) };
  });
  return {
    onUser: function (cb, fail) {
      load.then(function (x) { x.A.onAuthStateChanged(x.auth, function (u) { cb(u ? { uid: u.uid, name: u.displayName || u.email || '使用者', photo: u.photoURL || '' } : null); }); }, function (e) { console.error('firebase load', e); fail(e); });
    },
    signIn: function () { return load.then(function (x) { var g = new x.A.GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' }); return x.A.signInWithPopup(x.auth, g); }); },
    signOut: function () { return load.then(function (x) { return x.A.signOut(x.auth); }); },
    write: function (uid, items) {
      return load.then(function (x) {
        var b = x.F.writeBatch(x.db);
        items.forEach(function (i) { b.set(x.F.doc(x.db, 'users', uid, 'items', i.k), { v: i.v, t: i.t, d: i.d, s: x.F.serverTimestamp() }); });
        return b.commit();
      });
    },
    /* 只讀上次同步之後改過的資料；往前多讀兩分鐘，避免時間差漏掉。 */
    listen: function (uid, since, onItems, onError) {
      var off = null, dead = false, max = since;
      load.then(function (x) {
        if (dead) return;
        var F = x.F, q = F.query(F.collection(x.db, 'users', uid, 'items'), F.where('s', '>', F.Timestamp.fromMillis(Math.max(0, since - 120000))), F.orderBy('s'));
        off = F.onSnapshot(q, { includeMetadataChanges: true }, function (snap) {
          if (snap.metadata.fromCache) return;
          var items = [];
          snap.docChanges({ includeMetadataChanges: true }).forEach(function (c) {
            if (c.type === 'removed' || c.doc.metadata.hasPendingWrites) return;
            var d = c.doc.data(); if (!d.s) return;
            max = Math.max(max, d.s.toMillis()); items.push({ k: c.doc.id, v: d.v, t: d.t, d: d.d });
          });
          onItems(items, max);
        }, onError);
      }, onError);
      return function () { dead = true; if (off) off(); };
    }
  };
};
