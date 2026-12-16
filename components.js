/* @ds-bundle: {"format":4,"namespace":"VetExam","components":[{"name":"QuestionCard"},{"name":"NoteEditor"},{"name":"AnswerSheet"},{"name":"LoginCard"},{"name":"SyncStatus"},{"name":"SubjectCard"},{"name":"Progress"},{"name":"TopBar"},{"name":"Button"}]} */
(function () {
  'use strict';
  var R = window.React, h = R.createElement;
  var cx = function () { return Array.prototype.filter.call(arguments, Boolean).join(' '); };

  var PATHS = {
    check: 'M4 10.5l4 4 8-9', x: 'M5 5l10 10M15 5L5 15', flag: 'M5 18V3M5 4h10l-2.5 3.5L15 11H5',
    prev: 'M12 4l-6 6 6 6', next: 'M8 4l6 6-6 6', down: 'M5 8l5 5 5-5',
    cloud: 'M6 15h8.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 5.3 9 3 3 0 0 0 6 15z',
    sync: 'M16 8a6.3 6.3 0 0 0-11.5-1M4 3.5V7h3.5M4 12a6.3 6.3 0 0 0 11.5 1M16 16.5V13h-3.5',
    device: 'M4 4h12v9H4zM2 16h16', list: 'M8 5h9M8 10h9M8 15h9M3.5 5h.01M3.5 10h.01M3.5 15h.01',
    undo: 'M7 4L3.5 7.5 7 11M4 7.5h7.5a4.5 4.5 0 0 1 0 9H8', clear: 'M8 16h9M4 11.5l7-7 5 5-6.5 6.5H7z',
    note: 'M4 3h12v9l-5 5H4zM11 17v-5h5'
  };
  function Icon(p) {
    return h('svg', { className: 've-icon', width: p.size || 18, height: p.size || 18, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: PATHS[p.name] }));
  }

  /* answer: one key, several keys (officially corrected), or '*' when every choice scores */
  function accepts(answer, key) { return answer === '*' || (Array.isArray(answer) ? answer.indexOf(key) > -1 : answer === key); }

  function Button(p) {
    var q = Object.assign({}, p), v = p.variant || 'quiet';
    delete q.variant; delete q.icon; delete q.iconEnd; delete q.block;
    return h('button', Object.assign({ type: 'button' }, q, { className: cx('ve-btn', 've-btn-' + v, p.block && 've-btn-block', p.className) }),
      p.icon && h(Icon, { name: p.icon }), p.children, p.iconEnd && h(Icon, { name: p.iconEnd }));
  }

  function Progress(p) {
    var pct = p.total ? Math.min(100, Math.round(p.value / p.total * 100)) : 0;
    return h('div', { className: 've-progress' },
      h('div', { className: 've-progress-text' }, h('span', null, p.label), h('span', { className: 've-num' }, p.value.toLocaleString() + ' / ' + p.total.toLocaleString())),
      h('div', { className: 've-track', role: 'progressbar', 'aria-label': p.label, 'aria-valuemin': 0, 'aria-valuemax': p.total, 'aria-valuenow': p.value }, h('span', { style: { width: pct + '%' } })));
  }

  var SYNC = { local: ['device', '只存在這個瀏覽器'], backed: ['check', '已自動備份'], backing: ['sync', '備份中…'], paused: ['device', '備份暫停'], failed: ['x', '備份失敗'], saved: ['cloud', '已同步'], saving: ['sync', '同步中…'], offline: ['device', '離線中，先存在這台裝置'], guest: ['device', '未登入，只存在這台裝置'], error: ['device', '同步失敗，已存在這台裝置'], full: ['device', '這台裝置的儲存空間滿了'] };
  function SyncStatus(p) {
    var s = SYNC[p.state] || SYNC.saved;
    return h('span', { className: 've-sync ve-sync-' + p.state, role: 'status' }, h(Icon, { name: s[0] }), h('span', null, p.children || s[1]));
  }

  function TopBar(p) {
    return h('header', { className: 've-top' },
      h('a', { className: 've-brand', href: p.homeHref || '#' }, p.name || '獸醫師國考'),
      h('nav', { className: 've-nav', 'aria-label': '主選單' }, (p.items || []).map(function (it) {
        return h('a', { key: it.id, href: it.href || '#', 'aria-current': it.id === p.current ? 'page' : undefined, onClick: p.onNavigate && function (e) { e.preventDefault(); p.onNavigate(it.id); } }, it.label);
      })),
      h('div', { className: 've-top-end' }, p.sync && (p.syncHref ? h('a', { className: 've-sync-link', href: p.syncHref }, h(SyncStatus, { state: p.sync })) : h(SyncStatus, { state: p.sync })),
        p.user ? h('button', { type: 'button', className: 've-avatar', 'aria-label': p.user.name + ' 的帳號', onClick: p.onAccount }, p.user.name.slice(0, 1), p.user.photo && h('img', { src: p.user.photo, alt: '', referrerPolicy: 'no-referrer', onError: function (e) { e.target.style.display = 'none'; } }))
          : p.onLogin && h(Button, { variant: 'primary', onClick: p.onLogin }, '登入')));
  }

  function LoginCard(p) {
    return h('section', { className: 've-card ve-login' },
      h('h2', { className: 'heading' }, '登入後，換裝置也能接著寫'),
      h('p', { className: 'body' }, '作答紀錄、標記和每一題的筆記都會存進你的帳號。'),
      p.localCount > 0 && h('p', { className: 've-login-local label' }, h(Icon, { name: 'device' }), h('span', null, '這台裝置上的 ' + p.localCount + ' 題紀錄，登入後會併入帳號。')),
      p.googleButton || h('button', { type: 'button', className: 've-google', onClick: p.onGoogle, disabled: p.busy }, p.logo, h('span', null, p.busy ? '正在開啟 Google…' : '使用 Google 帳號登入')),
      p.error && h('p', { className: 've-login-err label', role: 'alert' }, p.error),
      h(Button, { variant: 'plain', block: true, onClick: p.onGuest }, '先不登入，直接練習'));
  }

  function SubjectCard(p) {
    return h('article', { className: 've-card ve-subject' },
      h('h3', { className: 'heading' }, h('a', { href: p.href || '#', onClick: p.onOpen && function (e) { e.preventDefault(); p.onOpen(); } }, p.name)),
      h('p', { className: 've-muted caption' }, p.range),
      h(Progress, { label: '已作答', value: p.done, total: p.total }),
      h('p', { className: 've-subject-rate caption' }, p.done ? ['答對率 ', h('strong', { key: 'r' }, p.rate + '%')] : '還沒開始'));
  }

  var uid = 0;
  function QuestionCard(p) {
    var name = R.useState(function () { return 've-q' + (++uid); })[0];
    var hid = name + '-stem';
    return h('section', { className: 've-card ve-question', 'aria-labelledby': hid },
      h('div', { className: 've-q-head' },
        h('p', { className: 'label' }, h('strong', null, '第 ' + p.number + ' 題'), p.source && h('span', { className: 've-muted' }, p.source)),
        h('button', { type: 'button', className: 've-flag', 'aria-pressed': !!p.flagged, onClick: p.onFlag }, h(Icon, { name: 'flag' }), p.flagged ? '已標記' : '標記')),
      h('div', { className: 'stem', id: hid }, p.stem),
      h('div', { className: 've-options', role: 'radiogroup', 'aria-labelledby': hid }, p.options.map(function (o) {
        var sel = p.selected === o.key, right = p.revealed && accepts(p.answer, o.key), bad = p.revealed && sel && !right;
        return h('label', { key: o.key, className: cx('ve-opt', sel && 'is-sel', right && 'is-right', bad && 'is-wrong', p.revealed && 'is-done') },
          h('input', { type: 'radio', name: name, value: o.key, checked: sel, disabled: !!p.revealed, onChange: function () { p.onSelect && p.onSelect(o.key); } }),
          h('span', { className: 've-bubble' }, o.key),
          h('span', { className: 've-opt-text option' }, o.text),
          (right || bad) && h('span', { className: 've-verdict label' }, h(Icon, { name: right ? 'check' : 'x' }), right ? '正解' : '你的答案'));
      })),
      p.revealed && p.explanation && h('div', { className: 've-explain' }, h('h3', { className: 'label' }, '詳解'), h('div', { className: 'body' }, p.explanation)),
      p.children && h('div', { className: 've-q-foot' }, p.children));
  }

  function AnswerSheet(p) {
    return h('section', { className: 've-sheet', 'aria-label': '答案卡' },
      h('ol', { className: 've-sheet-grid' }, p.items.map(function (it, i) {
        var n = i + 1, done = !!it.selected, res = p.revealed || it.revealed ? (done ? (accepts(it.answer, it.selected) ? 'right' : 'wrong') : 'blank') : null;
        var say = '第 ' + n + ' 題，' + (done ? '已選 ' + it.selected : '未作答') + (res === 'right' ? '，答對' : res === 'wrong' ? '，答錯' : '') + (it.flagged ? '，已標記' : '') + (it.noted ? '，有筆記' : '');
        return h('li', { key: n }, h('button', { type: 'button', className: cx('ve-cell', done && 'is-filled', res && 'is-' + res), 'aria-label': say, title: say, 'aria-current': n === p.current ? 'true' : undefined, onClick: function () { p.onJump && p.onJump(n); } },
          h('span', { className: 've-cell-n' }, n),
          h('span', { className: 've-cell-b' }, res === 'right' ? h(Icon, { name: 'check', size: 14 }) : res === 'wrong' ? h(Icon, { name: 'x', size: 14 }) : it.selected || ''),
          it.flagged && h('span', { className: 've-cell-flag' }, h(Icon, { name: 'flag', size: 12 })),
          it.noted && h('span', { className: 've-cell-note' })));
      })),
      p.legend !== false && h('p', { className: 've-legend caption' },
        h('span', null, h('i', { className: 've-k-fill' }), '已作答'), h('span', null, h('i', { className: 've-k-empty' }), '未作答'),
        h('span', { className: 've-k-flag' }, h(Icon, { name: 'flag', size: 13 }), '已標記'), h('span', null, h('i', { className: 've-k-note' }), '有筆記')));
  }

  /* NoteEditor: the browser's own editing commands write <font>/<span> with fixed
     key colours; bundle.css maps each key to a token so notes follow the theme. */
  var SIZES = [['2', '14'], ['3', '18'], ['4', '21'], ['5', '24'], ['6', '28'], ['7', '34']];
  var PENS = [['#3d3c3c', 'ink', '炭灰'], ['#705d56', 'umber', '灰褐'], ['#8a3325', 'wrong', '磚紅'], ['#2f5257', 'correct', '墨青'], ['#624a14', 'mark', '赭黃']];
  var MARKS = [['#ede1bc', 'hl-wheat', '麥黃'], ['#efdcd4', 'hl-rose', '陶粉'], ['#d9e0cf', 'hl-sage', '灰綠'], ['#d6e0e2', 'hl-mist', '霧藍']];
  function NoteEditor(p) {
    var ed = R.useRef(null), box = R.useRef(null), range = R.useRef(null);
    var st = R.useState({}), on = st[0], setOn = st[1];
    var mn = R.useState(null), menu = mn[0], setMenu = mn[1];
    var em = R.useState(!p.initialHtml), empty = em[0], setEmpty = em[1];
    var pen = R.useRef(PENS[2]), hl = R.useRef(MARKS[0]);

    function read() {
      var s = document.getSelection();
      if (!s.rangeCount || !ed.current || !ed.current.contains(s.anchorNode)) return;
      range.current = s.getRangeAt(0).cloneRange();
      var o = {};
      ['bold', 'italic', 'underline', 'strikeThrough', 'superscript', 'subscript', 'insertUnorderedList'].forEach(function (c) { o[c] = document.queryCommandState(c); });
      o.size = document.queryCommandValue('fontSize') || '3';
      setOn(o);
    }
    R.useEffect(function () {
      ed.current.innerHTML = p.initialHtml || '';
      document.addEventListener('selectionchange', read);
      function away(e) { if (box.current && !box.current.contains(e.target)) setMenu(null); }
      document.addEventListener('pointerdown', away);
      return function () { document.removeEventListener('selectionchange', read); document.removeEventListener('pointerdown', away); };
    }, []);
    function changed() {
      var t = ed.current.textContent.trim();
      setEmpty(!t && !ed.current.querySelector('li'));
      p.onChange && p.onChange(t ? ed.current.innerHTML : '');
    }
    function run(cmd, val) {
      ed.current.focus();
      if (range.current) { var s = document.getSelection(); s.removeAllRanges(); s.addRange(range.current); }
      document.execCommand('styleWithCSS', false, false);
      document.execCommand(cmd, false, val);
      changed(); read();
    }
    var keep = function (e) { e.preventDefault(); };
    function tool(cmd, label, glyph, cls) {
      return h('button', { type: 'button', className: cx('ve-tool', cls), title: label, 'aria-label': label, 'aria-pressed': cmd === 'undo' || cmd === 'removeFormat' ? undefined : !!on[cmd], onMouseDown: keep, onClick: function () { run(cmd); } }, glyph);
    }
    function picker(id, label, glyph, list, cmd, ref, none) {
      return h('span', { className: 've-pick' },
        h('button', { type: 'button', className: 've-tool', title: label, 'aria-label': label, 'aria-haspopup': 'true', 'aria-expanded': menu === id, onMouseDown: keep, onClick: function () { setMenu(menu === id ? null : id); } },
          h('span', { className: 've-tool-ink', style: id === 'hl' ? { background: 'var(--' + ref.current[1] + ')' } : { borderColor: 'var(--' + ref.current[1] + ')' } }, glyph), h(Icon, { name: 'down', size: 12 })),
        menu === id && h('span', { className: 've-menu', role: 'group', 'aria-label': label, onKeyDown: function (e) { if (e.key === 'Escape') setMenu(null); } }, list.map(function (c) {
          return h('button', { key: c[0], type: 'button', onMouseDown: keep, onClick: function () { ref.current = c; run(cmd, c[0]); setMenu(null); } }, h('i', { style: { background: 'var(--' + c[1] + ')' } }), c[2]);
        }), none && h('button', { type: 'button', onMouseDown: keep, onClick: function () { run(cmd, 'transparent'); setMenu(null); } }, h('i', { className: 've-none' }), '無')));
    }
    function images(list) { return Array.prototype.filter.call(list || [], function (f) { return /^image\//.test(f.type); }); }
    return h('section', { className: 've-card ve-note', ref: box, 'aria-label': (p.label || '') + '筆記' },
      h('div', { className: 've-note-head' }, h('h2', { className: 'label' }, h(Icon, { name: 'note' }), h('span', null, (p.label ? p.label + '的' : '') + '筆記')), p.status && h('span', { className: 've-muted caption', role: 'status' }, p.status)),
      h('div', { className: 've-tools', role: 'toolbar', 'aria-label': '文字格式' },
        h('label', { className: 've-size' }, h('span', { className: 've-sr' }, '字體大小'), h('select', { value: on.size || '3', onChange: function (e) { run('fontSize', e.target.value); } }, SIZES.map(function (s) { return h('option', { key: s[0], value: s[0] }, s[1]); })), h(Icon, { name: 'down', size: 12 })),
        tool('bold', '粗體', 'B', 've-b'), tool('italic', '斜體', 'I', 've-i'), tool('underline', '底線', 'U', 've-u'), tool('strikeThrough', '刪除線', 'S', 've-s'),
        picker('pen', '字體顏色', 'A', PENS, 'foreColor', pen), picker('hl', '螢光筆', '螢', MARKS, 'hiliteColor', hl, true),
        tool('superscript', '上標', h('span', null, 'x', h('sup', null, '2'))), tool('subscript', '下標', h('span', null, 'x', h('sub', null, '2'))),
        tool('insertUnorderedList', '項目清單', h(Icon, { name: 'list' })), tool('removeFormat', '清除格式', h(Icon, { name: 'clear' })), tool('undo', '復原', h(Icon, { name: 'undo' }))),
      h('div', { className: 've-paper' },
        empty && h('p', { className: 've-ph note', 'aria-hidden': true }, p.placeholder || '寫下這題的關鍵、口訣，或為什麼會選錯。'),
        h('div', { ref: ed, className: 've-edit note', contentEditable: true, suppressContentEditableWarning: true, role: 'textbox', 'aria-multiline': true, 'aria-label': (p.label || '') + '筆記內容', spellCheck: false, onInput: changed,
          onDragOver: function (e) { if (Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') > -1) e.preventDefault(); },
          onDrop: function (e) { if (!e.dataTransfer.files.length) return; e.preventDefault(); if (p.onFiles) p.onFiles(images(e.dataTransfer.files)); },
          onPaste: function (e) { e.preventDefault(); var f = images(e.clipboardData.files); if (f.length && p.onFiles) p.onFiles(f); else document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); } })),
      p.footer);
  }

  window.VetExam = Object.assign(window.VetExam || {}, { accepts: accepts, Icon: Icon, Button: Button, Progress: Progress, SyncStatus: SyncStatus, TopBar: TopBar, LoginCard: LoginCard, SubjectCard: SubjectCard, QuestionCard: QuestionCard, AnswerSheet: AnswerSheet, NoteEditor: NoteEditor });
})();
