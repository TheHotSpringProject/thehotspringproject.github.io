// Comments and photos from visitors (Supabase), shown on each spring's card after a moderator approves them.
// Turned off until WT_CONFIG.supabaseUrl and WT_CONFIG.supabaseKey are set in config.js.
(function () {
  const C = window.WT_CONFIG || {};
  const URL0 = (C.supabaseUrl || '').replace(/\/$/, ''), KEY = C.supabaseKey || '';
  const on = !!(URL0 && KEY);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  // legacy anon keys are JWTs and go in both headers; new publishable keys (sb_publishable_…) only in apikey
  const H = extra => Object.assign({apikey: KEY}, /^eyJ/.test(KEY) ? {Authorization: 'Bearer ' + KEY} : {}, extra || {});
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  let me = store.get('wt-poster', null);
  if (!me) { me = uuid().replace(/-/g, '').slice(0, 24); store.set('wt-poster', me); }
  const hiddenPeople = new Set(store.get('wt-hidden-posters', []));
  const hiddenNames = store.get('wt-hidden-names', {});   // poster id -> name shown when they were hidden (for About > settings)
  const saveHidden = () => { store.set('wt-hidden-posters', [...hiddenPeople]); store.set('wt-hidden-names', hiddenNames); };
  const springKey = d => d.lat.toFixed(5) + ',' + d.lon.toFixed(5);
  const photoUrl = p => URL0 + '/storage/v1/object/public/photos/' + p.split('/').map(encodeURIComponent).join('/');
  const when = t => { try { return new Date(t).toLocaleDateString(undefined, {year:'numeric', month:'short', day:'numeric'}); } catch (e) { return ''; } };
  const track = (p, t) => window.wtTrack && window.wtTrack(p, t);

  async function api(path, opt) {
    const r = await fetch(URL0 + path, opt);
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
    return r.status === 204 || r.status === 201 && !(r.headers.get('content-type') || '').includes('json') ? null : r.json();
  }
  const load = d => api('/rest/v1/posts?select=id,created_at,name,body,photo,poster&status=eq.approved&spring_key=eq.' +
    encodeURIComponent(springKey(d)) + '&order=created_at.desc&limit=100', {headers: H()});

  // Shrink to at most 1600 px and re-encode as JPEG; this also drops the photo's GPS and camera data.
  async function shrink(file) {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(file); });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
  }

  function postHtml(p) {
    return '<li class="cpost" data-id="' + esc(p.id) + '" data-poster="' + esc(p.poster) + '">' +
      '<div class="cph"><b>' + esc(p.name) + '</b> <span class="cdate">' + when(p.created_at) + '</span>' +
      '<button type="button" class="cmore" aria-label="Report or hide" title="Report or hide">⋯</button></div>' +
      (p.body ? '<div class="cbody">' + esc(p.body).replace(/\n/g, '<br>') + '</div>' : '') +
      (p.photo ? '<a class="cimg" href="' + esc(photoUrl(p.photo)) + '" target="_blank" rel="noopener"><img src="' + esc(photoUrl(p.photo)) + '" alt="Photo by ' + esc(p.name) + '" loading="lazy"></a>' : '') +
      '<div class="cmenu" hidden><button type="button" class="crep">Report this post</button><button type="button" class="chide">Hide posts from ' + esc(p.name) + '</button></div>' +
      '<form class="crepf" hidden><label>What is wrong with it?<input name="why" maxlength="300" placeholder="Optional"></label><button type="submit">Send report</button></form></li>';
  }

  function formHtml(d) {
    const nm = store.get('wt-post-name', ''), agreed = store.get('wt-rules-ok', false);
    return '<form class="cform" hidden autocomplete="off">' +
      '<div class="addttl">Share a comment or photo</div>' +
      '<label>Your name (shown with your post)<input name="name" maxlength="40" required value="' + esc(nm) + '"></label>' +
      '<label>Comment<textarea name="body" maxlength="1000" rows="4" placeholder="Conditions, temperature, road or trail, tips…"></textarea></label>' +
      '<label class="cfile">Photo (optional)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>' +
      '<input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<label class="cagree"><input type="checkbox" name="ok"' + (agreed ? ' checked' : '') + ' required><span>I agree to the <a href="rules.html" target="_blank" rel="noopener">community rules</a>. Photos must be my own.</span></label>' +
      '<div class="cnote">Posts are checked before they appear. Please don\'t post anyone\'s face without asking them.</div>' +
      '<div class="cbtns"><button type="submit" class="mybtn csend">Send for review</button><button type="button" class="mybtn ccancel">Cancel</button></div>' +
      '<div class="cmsg" role="status"></div>' +
      (d && d.commons ? '<div class="ccommons">Want your photo considered as the main photo for this spring? <a href="#" class="ccgo">Share it on Wikimedia Commons</a> instead.</div>' : '') +
      '</form>';
  }

  // Called by app.js when a spring card opens. bar = icon button row; commonsBox = the Wikimedia Commons instructions (or null).
  function mount(bar, d, commonsBox) {
    if (!on) return false;
    const sec = document.createElement('section'); sec.className = 'community';
    sec.innerHTML = formHtml({commons: !!commonsBox}) + '<div class="cdone" hidden></div><h3 class="ctitle" hidden>From visitors</h3><ul class="clist"></ul>';
    (commonsBox || bar).after(sec);
    const f = sec.querySelector('.cform'), list = sec.querySelector('.clist'), msg = sec.querySelector('.cmsg');
    const open = withPhoto => {
      f.hidden = false; sec.querySelector('.cdone').hidden = true; if (commonsBox) commonsBox.hidden = true;
      (withPhoto ? f.photo : f.name.value ? f.body : f.name).focus({preventScroll: true});
      f.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    };
    const cg = f.querySelector('.ccgo');
    if (cg) cg.onclick = e => { e.preventDefault(); f.hidden = true; commonsBox.hidden = false; };
    f.querySelector('.ccancel').onclick = () => { f.hidden = true; };
    f.onsubmit = async e => {
      e.preventDefault();
      if (f.website.value) return;   // spam bot
      const name = f.name.value.trim(), body = f.body.value.trim(), file = f.photo.files[0];
      if (!name) { msg.textContent = 'Please add your name.'; return; }
      if (!body && !file) { msg.textContent = 'Write a comment or choose a photo.'; return; }
      if (!f.ok.checked) { msg.textContent = 'Please agree to the community rules.'; return; }
      store.set('wt-post-name', name); store.set('wt-rules-ok', true);
      const btn = f.querySelector('.csend'); btn.disabled = true; msg.textContent = file ? 'Uploading photo…' : 'Sending…';
      try {
        let photo = null;
        if (file) {
          const blob = await shrink(file);
          photo = springKey(d).replace(',', '_') + '/' + uuid() + '.jpg';
          await api('/storage/v1/object/pending/' + photo, {method: 'POST', headers: H({'Content-Type': 'image/jpeg', 'x-upsert': 'false'}), body: blob});
        }
        await api('/rest/v1/posts', {method: 'POST', headers: H({'Content-Type': 'application/json', Prefer: 'return=minimal'}),
          body: JSON.stringify({spring_key: springKey(d), spring_name: d.name, spring_i: d.i, name, body: body || null, photo, poster: me})});
        track('post/' + (photo ? 'photo' : 'comment'), 'Sent a ' + (photo ? 'photo' : 'comment'));
        f.reset(); f.name.value = name; f.ok.checked = true; f.hidden = true; msg.textContent = '';
        const done = sec.querySelector('.cdone'); done.hidden = false;
        done.textContent = 'Thanks! Your ' + (photo ? 'photo' : 'comment') + ' will appear here once it has been checked, usually within a few days.';
      } catch (err) {
        msg.textContent = navigator.onLine ? 'Sorry, that didn\'t go through. Please try again later.' : 'You\'re offline. Please try again when you have a connection.';
      } finally { btn.disabled = false; }
    };
    list.onclick = async e => {
      const li = e.target.closest('.cpost'); if (!li) return;
      if (e.target.closest('.cmore')) { const m = li.querySelector('.cmenu'); m.hidden = !m.hidden; return; }
      if (e.target.closest('.crep')) { li.querySelector('.cmenu').hidden = true; li.querySelector('.crepf').hidden = false; return; }
      if (e.target.closest('.chide')) {
        hiddenPeople.add(li.dataset.poster);
        hiddenNames[li.dataset.poster] = (li.querySelector('.cph b') || {}).textContent || '';
        saveHidden(); renderSettings();
        list.querySelectorAll('.cpost').forEach(x => { if (hiddenPeople.has(x.dataset.poster)) x.remove(); });
        if (!list.children.length) sec.querySelector('.ctitle').hidden = true;
      }
    };
    list.onsubmit = async e => {
      e.preventDefault();
      const fr = e.target, li = fr.closest('.cpost');
      try {
        await api('/rest/v1/reports', {method: 'POST', headers: H({'Content-Type': 'application/json', Prefer: 'return=minimal'}),
          body: JSON.stringify({post_id: li.dataset.id, reason: fr.why.value.trim() || null})});
        fr.outerHTML = '<div class="cnote">Thanks, we\'ll take a look.</div>';
        track('post/report', 'Reported a post');
      } catch (err) { fr.querySelector('button').textContent = 'Try again'; }
    };
    load(d).then(rows => {
      if (!sec.isConnected) return;
      rows = (rows || []).filter(p => !hiddenPeople.has(p.poster));
      if (!rows.length) return;
      sec.querySelector('.ctitle').hidden = false;
      sec.querySelector('.ctitle').textContent = 'From visitors (' + rows.length + ')';
      list.innerHTML = rows.map(postHtml).join('');
    }).catch(() => {});
    return {open};
  }

  // ---------- About > Your comment settings: saved name, hidden people, reset ----------
  function renderSettings() {
    const box = document.getElementById('commSettings'); if (!box) return;
    if (!on) { box.hidden = true; return; }
    box.hidden = false;
    const ids = [...hiddenPeople];
    box.innerHTML =
      '<h4>Your comment settings</h4>' +
      '<form class="csname" autocomplete="off"><label for="csName">Your name on new posts</label>' +
      '<div class="csrow"><input id="csName" name="name" maxlength="40" placeholder="Not set" value="' + esc(store.get('wt-post-name', '')) + '">' +
      '<button type="submit">Save</button></div><span class="csmsg" role="status"></span></form>' +
      '<p class="cslabel">People you\'ve hidden</p>' +
      (ids.length
        ? '<ul class="cshid">' + ids.map(id => '<li><span>' + (hiddenNames[id] ? esc(hiddenNames[id]) : 'Someone (hidden earlier)') +
            '</span><button type="button" data-id="' + esc(id) + '">Show again</button></li>').join('') + '</ul>'
        : '<p class="csnone">No one. Use <b>⋯ → Hide posts from…</b> on a post to hide someone.</p>') +
      '<button type="button" class="csreset">Reset comment settings</button>' +
      '<p class="csnote">Your name and hidden people are kept on this device only. Posts you\'ve already sent keep the name they were sent with.</p>';
    const f = box.querySelector('.csname');
    f.onsubmit = e => {
      e.preventDefault();
      const v = f.name.value.trim().slice(0, 40);
      if (v) store.set('wt-post-name', v); else try { localStorage.removeItem('wt-post-name'); } catch (e2) {}
      document.querySelectorAll('.cform input[name=name]').forEach(i => { i.value = v; });
      f.querySelector('.csmsg').textContent = v ? 'Saved.' : 'Name cleared.';
    };
    box.querySelectorAll('.cshid button').forEach(b => b.onclick = () => {
      hiddenPeople.delete(b.dataset.id); delete hiddenNames[b.dataset.id]; saveHidden(); renderSettings();
      const m = box.querySelector('.csmsg'); if (m) m.textContent = 'Their posts will show again next time you open a spring.';
    });
    box.querySelector('.csreset').onclick = () => {
      if (!confirmReset(box)) return;
      try { ['wt-post-name', 'wt-rules-ok', 'wt-hidden-posters', 'wt-hidden-names'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
      hiddenPeople.clear(); Object.keys(hiddenNames).forEach(k => delete hiddenNames[k]);
      document.querySelectorAll('.cform input[name=name]').forEach(i => { i.value = ''; });
      document.querySelectorAll('.cform input[name=ok]').forEach(i => { i.checked = false; });
      renderSettings();
      box.querySelector('.csmsg').textContent = 'Reset. Everyone\'s posts will show again.';
    };
  }
  // two-tap confirm inside the page (no browser dialogs, which some app views block)
  function confirmReset(box) {
    const b = box.querySelector('.csreset');
    if (b.dataset.armed) return true;
    b.dataset.armed = '1'; b.textContent = 'Tap again to reset';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Reset comment settings'; } }, 4000);
    return false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderSettings); else renderSettings();

  window.wtCommunity = on ? {mount} : null;
})();

// Usage counts (GoatCounter: no cookies, no personal data). Off when WT_CONFIG.goatcounter is unset or the person opts out in About.
(function () {
  const code = (window.WT_CONFIG || {}).goatcounter;
  let off = false; try { off = localStorage.getItem('wt-nostats') === '1'; } catch (e) {}
  const q = [];
  window.wtTrack = (path, title) => {
    if (!code || off) return;
    const e = {path: String(path).slice(0, 200), title: title || path, event: true};
    if (window.goatcounter && window.goatcounter.count) window.goatcounter.count(e); else q.push(e);
  };
  window.wtStatsOptOut = v => { off = !!v; try { v ? localStorage.setItem('wt-nostats', '1') : localStorage.removeItem('wt-nostats'); } catch (e) {} };
  window.wtStatsOn = () => !!code && !off;
  if (!code || off || /[?&]debug\b/.test(location.search) || navigator.webdriver) return;
  window.goatcounter = {path: p => (window.matchMedia('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://') ? 'app' : 'web') + p};
  const s = document.createElement('script'); s.async = true; s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = 'https://' + code + '.goatcounter.com/count';
  s.onload = () => { const t = setInterval(() => { if (window.goatcounter.count) { clearInterval(t); q.splice(0).forEach(e => window.goatcounter.count(e)); } }, 300); setTimeout(() => clearInterval(t), 10000); };
  document.head.appendChild(s);
})();
