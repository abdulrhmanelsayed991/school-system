/* مدرستي — admin app */
(function () {
  'use strict';

  var SB_URL = 'https://emmscqfcmjuwvvmomgnb.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVtbXNjcWZjbWp1d3Z2bW9tZ25iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTYzMTEsImV4cCI6MjExMTM5MjMxMX0.2jarDmqv_SsvExXsoycbQof84drAQMqY9Dpiybqe4bg';
  var LS_SESSION = 'ms.session';
  var LS_CACHE = 'ms.cache';

  var state = { session: null, data: null, view: 'home', classId: null, dayId: null };

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  function readSession() { try { return JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); } catch (e) { return null; } }
  function saveSession(s) { state.session = s; try { localStorage.setItem(LS_SESSION, JSON.stringify(s)); } catch (e) {} }
  function clearSession() { state.session = null; try { localStorage.removeItem(LS_SESSION); localStorage.removeItem(LS_CACHE); } catch (e) {} }

  function req(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ apikey: SB_KEY, 'Content-Type': 'application/json' }, opts.headers || {});
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    if (opts.prefer) headers.Prefer = opts.prefer;
    return fetch(SB_URL + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var json = null;
        try { json = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var err = new Error((json && (json.message || json.error_description || json.error)) || ('HTTP ' + r.status));
          err.status = r.status;
          throw err;
        }
        return json;
      });
    });
  }

  function refresh() {
    if (!state.session || !state.session.refresh_token) return Promise.reject(new Error('no_session'));
    return req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: state.session.refresh_token } })
      .then(function (s) { saveSession(s); return s; });
  }

  function authReq(path, opts) {
    if (!state.session) return Promise.reject(new Error('no_session'));
    var fresh = state.session.expires_at && state.session.expires_at * 1000 - Date.now() > 60000;
    var p = fresh ? Promise.resolve(state.session) : refresh().catch(function () { return state.session; });
    return p.then(function (s) {
      return req(path, Object.assign({ token: s.access_token }, opts || {})).catch(function (e) {
        if (e.status === 401) return refresh().then(function (s2) { return req(path, Object.assign({ token: s2.access_token }, opts || {})); });
        throw e;
      });
    });
  }

  function login(email, password) {
    return req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } })
      .then(function (s) { saveSession(s); return s; });
  }

  /* ---------- data ---------- */
  function loadData() {
    var uid = state.session.user.id;
    return authReq('/rest/v1/profiles?select=full_name,role,is_active&id=eq.' + uid)
      .then(function (profiles) {
        var profile = profiles && profiles[0];
        if (!profile || profile.role !== 'admin' || !profile.is_active) {
          var e = new Error('not_admin'); e.code = 'not_admin'; throw e;
        }
        return Promise.all([
          authReq('/rest/v1/teachers?select=id,full_name,email,weekly_quota,is_active&order=full_name'),
          authReq('/rest/v1/teacher_subjects?select=teacher_id,subject_id'),
          authReq('/rest/v1/subjects?select=id,name_ar,color_hex&order=name_ar'),
          authReq('/rest/v1/classes?select=id,code,full_name&order=code'),
          authReq('/rest/v1/school_days?select=id,name_ar,day_of_week,sort_order&is_school_day=eq.true&order=sort_order'),
          authReq('/rest/v1/periods?select=id,name_ar,start_time,end_time,is_break,sort_order&is_active=eq.true&order=sort_order'),
          authReq('/rest/v1/timetable_versions?select=id,title,status,created_at,published_at&order=created_at.desc&limit=5')
        ]).then(function (r) {
          var versions = r[6] || [];
          var current = versions.filter(function (v) { return v.status === 'published'; })[0] || versions[0] || null;
          var entriesP = current
            ? authReq('/rest/v1/timetable_entries?select=id,class_id,subject_id,teacher_id,school_day_id,period_id,half,is_cancelled&version_id=eq.' + current.id)
            : Promise.resolve([]);
          return entriesP.then(function (entries) {
            var data = {
              profile: profile,
              teachers: r[0] || [], teacherSubjects: r[1] || [], subjects: r[2] || [],
              classes: r[3] || [], days: r[4] || [], periods: r[5] || [],
              versions: versions, current: current, entries: entries || [],
              synced_at: Date.now()
            };
            try { localStorage.setItem(LS_CACHE, JSON.stringify(data)); } catch (e) {}
            return data;
          });
        });
      });
  }


  /* ---------- admin API (Bearer) ---------- */
  function api(path, method, body) {
    return fetch(path, {
      method: method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + state.session.access_token
      },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) { var e = new Error((j && j.error) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  var AR2LAT = {ا:'a',أ:'a',إ:'a',آ:'a',ب:'b',ت:'t',ث:'th',ج:'g',ح:'h',خ:'kh',د:'d',ذ:'z',ر:'r',ز:'z',س:'s',ش:'sh',ص:'s',ض:'d',ط:'t',ظ:'z',ع:'a',غ:'gh',ف:'f',ق:'q',ك:'k',ل:'l',م:'m',ن:'n',ه:'h',و:'o',ي:'i',ى:'a',ة:'a',ء:'',ئ:'i',ؤ:'o',' ':'',ال:''};
  function translit(name) {
    var out = '';
    var s = (name || '').trim().replace(/\s+/g, '');
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      out += (AR2LAT[ch] !== undefined ? AR2LAT[ch] : '');
    }
    out = out.replace(/[^a-z]/gi, '').toLowerCase();
    return out || 'teacher';
  }

  function genPassword() {
    var chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    var out = '';
    var buf = new Uint32Array(10);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < 10; i++) out += chars[buf[i] % chars.length];
    return out;
  }

  function copyText(text) {
    try { navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  }

  /* ---------- helpers ---------- */
  function byId(list) { var m = {}; (list || []).forEach(function (x) { m[x.id] = x; }); return m; }
  function hhmm(t) { return t ? String(t).slice(0, 5) : ''; }

  /* ---------- render ---------- */
  function renderStats() {
    var d = state.data;
    var activeTeachers = d.teachers.filter(function (t) { return t.is_active; }).length;
    var activeEntries = d.entries.filter(function (e) { return !e.is_cancelled; }).length;
    var cards = [
      { n: activeTeachers, l: 'مدرس', gold: true, ic: '<path d="M9 8a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z"/><path d="M2.5 20c0-3.4 2.9-5.5 6.5-5.5s6.5 2.1 6.5 5.5"/>' },
      { n: d.classes.length, l: 'فصل', ic: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/>' },
      { n: d.subjects.length, l: 'مادة', ic: '<path d="M4 5h7v14H4z"/><path d="M13 5h7v14h-7z"/>' },
      { n: activeEntries, l: 'حصة في الجدول', gold: true, ic: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>' }
    ];
    $('#stats').innerHTML = cards.map(function (c) {
      return '<div class="stat' + (c.gold ? ' gold' : '') + '"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">' + c.ic + '</svg></span>' +
        '<div class="n">' + c.n + '</div><div class="l">' + c.l + '</div></div>';
    }).join('');
  }

  function renderVersion() {
    var v = state.data.current;
    if (!v) {
      $('#versionCard').innerHTML = '<div class="ver-card"><h3>لا يوجد جدول</h3><div class="sub">ابدأ من الموقع الكامل</div></div>';
      return;
    }
    var isPub = v.status === 'published';
    $('#versionCard').innerHTML = '<div class="ver-card">' +
      '<h3>' + v.title + '</h3>' +
      '<div class="sub">' + (isPub ? 'منشور للمدرسين' : 'مسودة — مش ظاهر للمدرسين') + '</div>' +
      '<div class="state' + (isPub ? '' : ' draft') + '">' + (isPub ? '✓ منشور' : '• مسودة') + '</div>' +
      (isPub ? '' : '<button class="primary" style="margin-top:14px;width:100%" onclick="window.__publish()">نشر الجدول الآن</button>') +
    '</div>';
  }

  function renderRecent() {
    var d = state.data;
    var subs = byId(d.subjects), cls = byId(d.classes), tch = byId(d.teachers);
    var list = d.entries.filter(function (e) { return !e.is_cancelled; }).slice(-6).reverse();
    $('#recent').innerHTML = list.length ? list.map(function (e) {
      var s = subs[e.subject_id] || {}, c = cls[e.class_id] || {}, t = tch[e.teacher_id] || {};
      return '<div class="row" style="--dot:' + (s.color_hex || '#3B4A66') + '">' +
        '<div class="time-col"><span class="p-num">فصل</span><span class="p-time">' + (c.code || '—') + '</span></div>' +
        '<div class="row-main"><div class="row-subject"><span class="dot"></span>' + (s.name_ar || 'مادة') + '</div>' +
        '<div class="row-meta"><span>' + (t.full_name || '—') + '</span></div></div></div>';
    }).join('') : '<div class="empty-state">لسه مفيش حصص.</div>';
  }

  function renderTeachers() {
    var q = ($('#teacherSearch').value || '').trim();
    var d = state.data;
    var subs = byId(d.subjects);
    var counts = {};
    d.entries.forEach(function (e) { if (!e.is_cancelled) counts[e.teacher_id] = (counts[e.teacher_id] || 0) + 1; });
    var list = d.teachers.filter(function (t) {
      if (!q) return true;
      return (t.full_name || '').indexOf(q) >= 0 || (t.email || '').toLowerCase().indexOf(q.toLowerCase()) >= 0;
    });
    $('#teacherList').innerHTML = list.length ? list.map(function (t) {
      var initial = (t.full_name || '؟').trim().charAt(0);
      return '<button class="tcard" data-teacher="' + t.id + '">' +
        '<span class="av">' + initial + '</span>' +
        '<span class="info"><span class="nm">' + t.full_name + '</span><span class="em">' + (t.email || '') + '</span></span>' +
        '<span class="badge">' + (counts[t.id] || 0) + ' حصة</span>' +
      '</button>';
    }).join('') : '<div class="empty-state">مفيش نتائج.</div>';
    $$('#teacherList .tcard').forEach(function (b) {
      b.addEventListener('click', function () { openTeacher(b.getAttribute('data-teacher')); });
    });
  }

  function openTeacher(id) {
    var d = state.data;
    var t = d.teachers.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var subs = byId(d.subjects);
    var mine = d.teacherSubjects.filter(function (x) { return x.teacher_id === id; })
      .map(function (x) { return (subs[x.subject_id] || {}).name_ar; }).filter(Boolean);
    var count = d.entries.filter(function (e) { return e.teacher_id === id && !e.is_cancelled; }).length;
    $('#sheetContent').innerHTML =
      '<h3>' + t.full_name + '</h3>' +
      '<div class="sub">' + (t.email || '') + '</div>' +
      '<div class="rows" style="padding:0;margin-bottom:10px">' +
        '<div class="kv"><span>الحصص في الجدول</span><b>' + count + '</b></div>' +
        '<div class="kv"><span>عدد الحصص الأسبوعي</span><b>' + (t.weekly_quota || 0) + '</b></div>' +
        '<div class="kv"><span>الحالة</span><b>' + (t.is_active ? 'نشط' : 'موقوف') + '</b></div>' +
      '</div>' +
      '<div class="section-title" style="margin:6px 0 4px"><h2 style="font-size:13px">المواد</h2></div>' +
      '<div class="chips">' + (mine.length ? mine.map(function (n) { return '<span class="chip2">' + n + '</span>'; }).join('') : '<span class="chip2">مفيش مواد</span>') + '</div>' +
      '<div class="section-title" style="margin:14px 0 2px"><h2 style="font-size:13px">تعديل سريع</h2></div>' +
      '<div class="field" style="margin-bottom:10px"><input id="edQuota" type="number" min="0" max="48" value="' + (t.weekly_quota || 0) + '"><label for="edQuota">عدد الحصص الأسبوعي</label></div>' +
      '<div class="chips" id="edSubjects">' + d.subjects.map(function (s) {
        var on = d.teacherSubjects.some(function (x) { return x.teacher_id === id && x.subject_id === s.id; });
        return '<button type="button" class="chip2" data-sid="' + s.id + '"' + (on ? ' style="background:rgba(217,179,108,.16);border-color:rgba(217,179,108,.5);color:#F4DFAE"' : '') + '>' + s.name_ar + '</button>';
      }).join('') + '</div>' +
      '<button class="ghost wide" id="edSave">حفظ التعديلات</button>' +
      '<button class="ghost wide" id="edToggle">' + (t.is_active ? 'إيقاف المدرس' : 'تنشيط المدرس') + '</button>' +
      '<button class="primary wide" id="resetPw" style="margin-top:6px">إعادة تعيين كلمة المرور</button>' +
      '<div id="pwBox"></div>';
    $('#sheet').classList.remove('hidden');
    $('#resetPw').addEventListener('click', function () { resetPassword(t); });

    var chosen = {};
    mine.forEach(function () {});
    Array.prototype.forEach.call(document.querySelectorAll('#edSubjects .chip2'), function (b) {
      var sid = b.getAttribute('data-sid');
      var isOn = d.teacherSubjects.some(function (x) { return x.teacher_id === id && x.subject_id === sid; });
      chosen[sid] = isOn;
      b.addEventListener('click', function () {
        chosen[sid] = !chosen[sid];
        b.style.background = chosen[sid] ? 'rgba(217,179,108,.16)' : '';
        b.style.borderColor = chosen[sid] ? 'rgba(217,179,108,.5)' : '';
        b.style.color = chosen[sid] ? '#F4DFAE' : '';
      });
    });

    function patch(body, btn) {
      if (btn) { btn.disabled = true; }
      return api('/api/teachers', 'PATCH', Object.assign({ teacher_id: id }, body))
        .then(function () { return loadData(); })
        .then(function (dd) { state.data = dd; renderTeachers(); renderStats(); renderMore(); })
        .catch(function (e) { setBanner('تعذر الحفظ: ' + ((e && e.message) || '')); })
        .then(function () { if (btn) { btn.disabled = false; } });
    }

    $('#edSave').addEventListener('click', function () {
      var q = parseInt($('#edQuota').value, 10);
      var ids = Object.keys(chosen).filter(function (k) { return chosen[k]; });
      patch({ weekly_quota: isNaN(q) ? 0 : q, subject_ids: ids }, $('#edSave'))
        .then(function () { $('#sheet').classList.add('hidden'); setBanner('تم حفظ بيانات ' + t.full_name); setTimeout(function () { setBanner(''); }, 3000); });
    });

    $('#edToggle').addEventListener('click', function () {
      patch({ is_active: !t.is_active }, $('#edToggle')).then(function () { $('#sheet').classList.add('hidden'); });
    });
  }


  function resetPassword(t) {
    var btn = $('#resetPw');
    if (btn) { btn.disabled = true; btn.textContent = 'جاري التعيين...'; }
    var pw = genPassword();
    api('/api/teachers', 'PATCH', { teacher_id: t.id, new_password: pw })
      .then(function () {
        if (btn) { btn.disabled = false; btn.textContent = 'إعادة تعيين كلمة المرور'; }
        var box = $('#pwBox');
        box.innerHTML = '<div class="ver-card" style="margin-top:10px">' +
          '<h3 style="font-size:15px">كلمة المرور المؤقتة</h3>' +
          '<div class="sub">هتظهر مرة واحدة بس — ابعتاها للمدرس</div>' +
          '<div style="margin-top:10px;font-size:22px;font-weight:800;letter-spacing:3px;direction:ltr;text-align:center">' + pw + '</div>' +
          '<button class="ghost wide" id="copyPw" style="margin-top:12px">نسخ</button>' +
          '<p class="foot small">أول ما يدخل، التطبيق هيطلب منه يغيّرها.</p></div>';
        var c = $('#copyPw');
        if (c) c.addEventListener('click', function () { copyText(pw); c.textContent = 'تم النسخ'; });
      })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'إعادة تعيين كلمة المرور'; }
        var box = $('#pwBox');
        box.innerHTML = '<div class="err" style="margin-top:10px">تعذر التعيين: ' + ((e && e.message) || '') + '</div>';
      });
  }

  function openAddTeacher() {
    var d = state.data;
    var chosen = {};
    $('#sheetContent').innerHTML =
      '<h3>إضافة مدرس</h3>' +
      '<div class="sub">هيتعمل له حساب ويدخل بيه على تطبيق جدولي</div>' +
      '<div class="field" style="margin-bottom:10px"><input id="ntName" placeholder=" " required><label for="ntName">الاسم الكامل</label></div>' +
      '<div class="field" style="margin-bottom:10px"><input id="ntEmail" dir="ltr" placeholder=" " required><label for="ntEmail">البريد الإلكتروني</label></div>' +
      '<div class="field" style="margin-bottom:12px"><input id="ntQuota" type="number" value="24" min="0" max="48"><label for="ntQuota">عدد الحصص الأسبوعي</label></div>' +
      '<div class="section-title" style="margin:4px 0 2px"><h2 style="font-size:13px">المواد اللي بيدرّسها</h2></div>' +
      '<div class="chips" id="ntSubjects">' + d.subjects.map(function (s) {
        return '<button type="button" class="chip2" data-sid="' + s.id + '">' + s.name_ar + '</button>';
      }).join('') + '</div>' +
      '<div id="ntErr"></div>' +
      '<button class="primary wide" id="ntSave" style="margin-top:8px">إنشاء الحساب</button>';
    $('#sheet').classList.remove('hidden');

    var nameEl = $('#ntName'), emailEl = $('#ntEmail');
    nameEl.addEventListener('input', function () {
      if (emailEl.dataset.touched === '1') return;
      var first = (nameEl.value || '').trim().split(' ')[0];
      emailEl.value = first ? translit(first) + '@school.com' : '';
    });
    emailEl.addEventListener('input', function () { emailEl.dataset.touched = '1'; });

    Array.prototype.forEach.call(document.querySelectorAll('#ntSubjects .chip2'), function (b) {
      b.addEventListener('click', function () {
        var sid = b.getAttribute('data-sid');
        if (chosen[sid]) { delete chosen[sid]; b.style.background = ''; b.style.borderColor = ''; b.style.color = ''; }
        else { chosen[sid] = 1; b.style.background = 'rgba(217,179,108,.16)'; b.style.borderColor = 'rgba(217,179,108,.5)'; b.style.color = '#F4DFAE'; }
      });
    });

    $('#ntSave').addEventListener('click', function () {
      var btn = $('#ntSave');
      var name = nameEl.value.trim(), email = emailEl.value.trim();
      var quota = parseInt($('#ntQuota').value, 10) || 24;
      var errBox = $('#ntErr');
      errBox.innerHTML = '';
      if (name.length < 2) { errBox.innerHTML = '<div class="err">اكتب الاسم.</div>'; return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errBox.innerHTML = '<div class="err">البريد غير صالح.</div>'; return; }
      var pw = genPassword();
      btn.disabled = true; btn.textContent = 'جاري الإنشاء...';
      api('/api/teachers', 'POST', {
        full_name: name, email: email, password: pw, weekly_quota: quota,
        subject_ids: Object.keys(chosen)
      }).then(function () {
        $('#sheetContent').innerHTML = '<h3>تم إنشاء الحساب</h3>' +
          '<div class="sub">' + email + '</div>' +
          '<div class="ver-card" style="margin-top:6px"><h3 style="font-size:15px">كلمة المرور المؤقتة</h3>' +
          '<div class="sub">تظهر مرة واحدة — ابعتاها للمدرس</div>' +
          '<div style="margin-top:10px;font-size:22px;font-weight:800;letter-spacing:3px;direction:ltr;text-align:center">' + pw + '</div>' +
          '<button class="ghost wide" id="copyPw" style="margin-top:12px">نسخ</button>' +
          '<p class="foot small">أول دخول هيطلب منه يغيّرها.</p></div>';
        var c = $('#copyPw');
        if (c) c.addEventListener('click', function () { copyText(pw); c.textContent = 'تم النسخ'; });
        loadData().then(function (dd) { state.data = dd; renderTeachers(); renderStats(); });
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = 'إنشاء الحساب';
        errBox.innerHTML = '<div class="err">' + ((e && e.message) || 'تعذر الإنشاء') + '</div>';
      });
    });
  }

  function renderTimetable() {
    var d = state.data;
    if (!state.classId) state.classId = (d.classes[0] || {}).id;
    if (!state.dayId) {
      var today = new Date().getDay();
      var m = d.days.filter(function (x) { return x.day_of_week === today; })[0];
      state.dayId = (m || d.days[0] || {}).id;
    }
    $('#classChips').innerHTML = d.classes.map(function (c) {
      return '<button class="daychip' + (c.id === state.classId ? ' on' : '') + '" data-class="' + c.id + '">' + c.code + '</button>';
    }).join('');
    $('#dayChips').innerHTML = d.days.map(function (x) {
      return '<button class="daychip' + (x.id === state.dayId ? ' on' : '') + '" data-day="' + x.id + '">' + x.name_ar + '</button>';
    }).join('');
    $$('#classChips .daychip').forEach(function (b) { b.addEventListener('click', function () { state.classId = b.getAttribute('data-class'); renderTimetable(); }); });
    $$('#dayChips .daychip').forEach(function (b) { b.addEventListener('click', function () { state.dayId = b.getAttribute('data-day'); renderTimetable(); }); });

    var subs = byId(d.subjects), tch = byId(d.teachers);
    var periods = d.periods.filter(function (p) { return !p.is_break; });
    var entries = d.entries.filter(function (e) {
      return e.class_id === state.classId && e.school_day_id === state.dayId && !e.is_cancelled;
    });

    var html = '';
    periods.forEach(function (p) {
      var list = entries.filter(function (e) { return e.period_id === p.id; })
        .sort(function (a, b) { return (a.half || 0) - (b.half || 0); });
      if (!list.length) {
        html += '<button class="row add" data-add="' + p.id + '" data-period="' + p.id + '" style="--dot:#2A3550">' +
          '<div class="time-col"><span class="p-num">' + (p.name_ar || '').replace('الحصة ', '') + '</span>' +
          '<span class="p-time">' + hhmm(p.start_time) + '</span><span class="p-end">' + hhmm(p.end_time) + '</span></div>' +
          '<div class="row-main"><div class="row-subject" style="color:#5E6980">+ إضافة حصة</div></div></button>';
        return;
      }
      list.forEach(function (e) {
        var s = subs[e.subject_id] || {}, t = tch[e.teacher_id] || {};
        var half = e.half ? '<span class="tag half">' + (e.half === 1 ? 'نصف أول' : 'نصف تاني') + '</span>' : '';
        html += '<button class="row" data-entry="' + e.id + '" data-period="' + p.id + '" style="--dot:' + (s.color_hex || '#3B4A66') + '">' +
          '<div class="time-col"><span class="p-num">' + (p.name_ar || '').replace('الحصة ', '') + '</span>' +
          '<span class="p-time">' + hhmm(p.start_time) + '</span><span class="p-end">' + hhmm(p.end_time) + '</span></div>' +
          '<div class="row-main"><div class="row-subject"><span class="dot"></span>' + (s.name_ar || 'مادة') + '</div>' +
          '<div class="row-meta"><span>' + (t.full_name || '—') + '</span>' + half + '</div></div></button>';
      });
    });
    $('#ttList').innerHTML = html || '<div class="empty-state">مفيش حصص.</div>';

    $$('#ttList .row').forEach(function (b) {
      b.addEventListener('click', function () {
        openSlot(b.getAttribute('data-period') || b.getAttribute('data-add'), b.getAttribute('data-entry'));
      });
    });
  }

  function openSlot(periodId, entryId) {
    var d = state.data;
    var entry = entryId ? d.entries.filter(function (x) { return x.id === entryId; })[0] : null;
    var chosen = { subject: entry ? entry.subject_id : null, teacher: entry ? entry.teacher_id : null };
    var periods = d.periods.filter(function (p) { return !p.is_break; });
    var pIdx = periods.findIndex(function (p) { return p.id === periodId; });
    var p = periods[pIdx] || {};

    $('#sheetContent').innerHTML =
      '<h3>' + (entry ? 'تعديل الحصة' : 'إضافة حصة') + '</h3>' +
      '<div class="sub">' + (p.name_ar || '') + ' · ' + hhmm(p.start_time) + ' — ' + hhmm(p.end_time) + '</div>' +
      '<div class="section-title" style="margin:6px 0 2px"><h2 style="font-size:13px">المادة</h2></div>' +
      '<div class="chips" id="slSubjects">' + d.subjects.map(function (s) {
        return '<button type="button" class="chip2" data-sid="' + s.id + '"' + (chosen.subject === s.id ? ' style="background:rgba(217,179,108,.16);border-color:rgba(217,179,108,.5);color:#F4DFAE"' : '') + '>' + s.name_ar + '</button>';
      }).join('') + '</div>' +
      '<div class="section-title" style="margin:6px 0 2px"><h2 style="font-size:13px">المدرس</h2></div>' +
      '<div class="chips" id="slTeachers">' + d.teachers.filter(function (t) { return t.is_active; }).map(function (t) {
        return '<button type="button" class="chip2" data-tid="' + t.id + '"' + (chosen.teacher === t.id ? ' style="background:rgba(217,179,108,.16);border-color:rgba(217,179,108,.5);color:#F4DFAE"' : '') + '>' + t.full_name + '</button>';
      }).join('') + '</div>' +
      '<div id="slErr"></div>' +
      '<button class="primary wide" id="slSave" style="margin-top:8px">حفظ</button>' +
      (entry ? '<button class="danger" id="slDel">حذف الحصة</button>' : '');
    $('#sheet').classList.remove('hidden');

    function paint(b, on) {
      b.style.background = on ? 'rgba(217,179,108,.16)' : '';
      b.style.borderColor = on ? 'rgba(217,179,108,.5)' : '';
      b.style.color = on ? '#F4DFAE' : '';
    }
    Array.prototype.forEach.call(document.querySelectorAll('#slSubjects .chip2'), function (b) {
      b.addEventListener('click', function () {
        chosen.subject = b.getAttribute('data-sid');
        Array.prototype.forEach.call(document.querySelectorAll('#slSubjects .chip2'), function (x) { paint(x, x === b); });
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('#slTeachers .chip2'), function (b) {
      b.addEventListener('click', function () {
        chosen.teacher = b.getAttribute('data-tid');
        Array.prototype.forEach.call(document.querySelectorAll('#slTeachers .chip2'), function (x) { paint(x, x === b); });
      });
    });

    $('#slSave').addEventListener('click', function () {
      var btn = $('#slSave'), err = $('#slErr');
      err.innerHTML = '';
      if (!chosen.subject || !chosen.teacher) { err.innerHTML = '<div class="err">اختر المادة والمدرس.</div>'; return; }
      btn.disabled = true; btn.textContent = 'جاري الحفظ...';
      var body = {
        version_id: d.current.id, class_id: state.classId, subject_id: chosen.subject,
        teacher_id: chosen.teacher, school_day_id: state.dayId, period_id: periodId
      };
      var chain = Promise.resolve();
      if (entry) chain = api('/api/timetable/entry?id=' + entry.id, 'DELETE', null);
      chain.then(function () { return api('/api/timetable/entry', 'POST', body); })
        .then(function () { return loadData(); })
        .then(function (dd) {
          state.data = dd; renderTimetable(); renderStats(); renderMore();
          $('#sheet').classList.add('hidden');
          setBanner('تم حفظ الحصة'); setTimeout(function () { setBanner(''); }, 2500);
        })
        .catch(function (e) {
          btn.disabled = false; btn.textContent = 'حفظ';
          err.innerHTML = '<div class="err">' + ((e && e.message) || 'تعذر الحفظ') + '</div>';
        });
    });

    var del = $('#slDel');
    if (del) del.addEventListener('click', function () {
      if (!window.confirm('تحذف الحصة؟')) return;
      del.disabled = true; del.textContent = 'جاري الحذف...';
      api('/api/timetable/entry?id=' + entry.id, 'DELETE', null)
        .then(function () { return loadData(); })
        .then(function (dd) {
          state.data = dd; renderTimetable(); renderStats(); renderMore();
          $('#sheet').classList.add('hidden');
          setBanner('تم حذف الحصة'); setTimeout(function () { setBanner(''); }, 2500);
        })
        .catch(function (e) {
          del.disabled = false; del.textContent = 'حذف الحصة';
          $('#slErr').innerHTML = '<div class="err">' + ((e && e.message) || '') + '</div>';
        });
    });
  }

  function renderMore() {
    var v = state.data.current;
    $('#verName').textContent = v ? v.title : '—';
    $('#verStatus').textContent = v ? (v.status === 'published' ? 'منشور' : 'مسودة') : '—';
    $('#verEntries').textContent = state.data.entries.filter(function (e) { return !e.is_cancelled; }).length;
    $('#publishBtn').classList.toggle('hidden', !v || v.status === 'published');
  }

  function render() {
    var name = (state.data.profile && state.data.profile.full_name) || 'الإدارة';
    $('#tName').textContent = name;
    $('#avatar').textContent = 'م';
    renderStats(); renderVersion(); renderRecent(); renderTeachers(); renderTimetable(); renderMore();
  }

  /* ---------- publish ---------- */
  function findConflicts(entries) {
    var slots = {};
    entries.forEach(function (e) {
      if (e.is_cancelled) return;
      ['c|' + e.class_id, 't|' + e.teacher_id].forEach(function (k) {
        var key = k + '|' + e.school_day_id + '|' + e.period_id;
        var s = slots[key] || (slots[key] = { full: 0, halves: {} });
        if (e.half == null) s.full++; else s.halves[e.half] = 1;
      });
    });
    return Object.keys(slots).filter(function (k) {
      var s = slots[k], hn = Object.keys(s.halves).length;
      return (s.full > 0 && hn > 0) || s.full > 1 || hn > 2;
    });
  }

  function publish() {
    var v = state.data.current;
    if (!v) return;
    var conflicts = findConflicts(state.data.entries);
    if (conflicts.length) {
      setBanner('مش هينفع النشر: فيه ' + conflicts.length + ' تعارض في الجدول. افتح الموقع الكامل للإصلاح.');
      return;
    }
    if (!window.confirm('تنشر "' + v.title + '" للمدرسين؟ هيظهر لهم على طول.')) return;
    var prev = state.data.versions.filter(function (x) { return x.status === 'published' && x.id !== v.id; })[0];
    var chain = Promise.resolve();
    if (prev) chain = authReq('/rest/v1/timetable_versions?id=eq.' + prev.id, { method: 'PATCH', body: { status: 'archived' }, prefer: 'return=minimal' });
    chain.then(function () {
      return authReq('/rest/v1/timetable_versions?id=eq.' + v.id, {
        method: 'PATCH',
        body: { status: 'published', published_at: new Date().toISOString(), published_by: state.session.user.id },
        prefer: 'return=minimal'
      });
    }).then(function () {
      return authReq('/rest/v1/timetable_publications', {
        method: 'POST', prefer: 'return=minimal',
        body: { version_id: v.id, published_by: state.session.user.id, notes: 'نشر من تطبيق مدرستي' }
      });
    }).then(function () {
      return loadData();
    }).then(function (d) {
      enterApp(d);
      setBanner('تم النشر — المدرسين بيشوفوا الجدول دلوقتي');
      setTimeout(function () { setBanner(''); }, 4000);
    }).catch(function (e) {
      setBanner('تعذر النشر: ' + (e.message || ''));
    });
  }
  window.__publish = publish;

  /* ---------- flow ---------- */
  function show(id) {
    ['#splash', '#login', '#app'].forEach(function (s) { $(s).classList.add('hidden'); });
    $(id).classList.remove('hidden');
  }
  function setBanner(t) {
    var b = $('#banner');
    if (!t) { b.classList.add('hidden'); b.textContent = ''; return; }
    b.classList.remove('hidden'); b.textContent = t;
  }
  function enterApp(data) { state.data = data; state.classId = null; state.dayId = null; show('#app'); render(); }

  function boot() {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(LS_CACHE) || 'null'); } catch (e) {}
    state.session = readSession();
    setTimeout(function () { var s = $('#splash'); if (s) s.classList.add('gone'); }, 700);
    if (!state.session) { setTimeout(function () { show('#login'); }, 500); return; }
    loadData().then(enterApp).catch(function (e) {
      if (e && (e.status === 401 || e.status === 403)) { clearSession(); show('#login'); return; }
      if (e && e.code === 'not_admin') {
        show('#login');
        var err = $('#loginErr');
        err.textContent = 'الحساب ده مش حساب إدارة.';
        err.classList.remove('hidden');
        return;
      }
      if (cached) { enterApp(cached); setBanner('آخر نسخة محفوظة — تعذر الاتصال'); }
      else show('#login');
    });
  }

  function bind() {
    $('#loginForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = $('#email').value.trim(), pw = $('#password').value;
      var btn = $('#loginBtn'), err = $('#loginErr');
      err.classList.add('hidden');
      if (!email || !pw) return;
      btn.disabled = true; btn.textContent = 'جاري الدخول...';
      login(email, pw).then(loadData).then(function (d) {
        btn.disabled = false; btn.textContent = 'دخول'; enterApp(d);
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = 'دخول';
        var msg = 'تعذر تسجيل الدخول.';
        if (e && e.code === 'not_admin') msg = 'الحساب ده مش حساب إدارة.';
        else if (e && /Invalid login/i.test(e.message || '')) msg = 'البريد أو كلمة المرور غير صحيحة.';
        else if (e && e.message === 'Failed to fetch') msg = 'مفيش اتصال بالإنترنت.';
        err.textContent = msg; err.classList.remove('hidden');
      });
    });

    $('#eye').addEventListener('click', function () {
      var i = $('#password'), s = i.type === 'password';
      i.type = s ? 'text' : 'password';
      $('#eye').classList.toggle('on', s);
    });

    $$('.tabbar button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.view = b.getAttribute('data-view');
        $$('.tabbar button').forEach(function (x) { x.classList.toggle('on', x === b); });
        ['home', 'teachers', 'timetable', 'more'].forEach(function (v) { $('#view-' + v).classList.toggle('hidden', v !== state.view); });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    $('#teacherSearch').addEventListener('input', renderTeachers);
    $('#addTeacher').addEventListener('click', openAddTeacher);
    $('#publishBtn').addEventListener('click', publish);
    $('#forcePwBtn').addEventListener('click', function () {
      if (!window.confirm('كل مدرس هيُطلب منه يغيّر كلمة المرور أول ما يدخل. نكمل؟')) return;
      var b = $('#forcePwBtn'); b.disabled = true; b.textContent = 'جاري التنفيذ...';
      api('/api/admin/force-password-change', 'POST', {}).then(function (r) {
        b.disabled = false; b.textContent = 'إلزام كل المدرسين بتغيير كلمة المرور';
        setBanner('تم — ' + ((r && r.updated) || 0) + ' مدرس هيغيّر كلمة المرور عند أول دخول');
        setTimeout(function () { setBanner(''); }, 5000);
      }).catch(function (e) {
        b.disabled = false; b.textContent = 'إلزام كل المدرسين بتغيير كلمة المرور';
        setBanner('تعذر التنفيذ: ' + ((e && e.message) || ''));
      });
    });
    $('#refreshBtn').addEventListener('click', function () {
      var b = $('#refreshBtn'); b.textContent = 'جاري التحديث...';
      loadData().then(function (d) { enterApp(d); b.textContent = 'تحديث البيانات'; })
        .catch(function () { b.textContent = 'تعذر التحديث'; setTimeout(function () { b.textContent = 'تحديث البيانات'; }, 2000); });
    });
    $('#logoutBtn').addEventListener('click', function () { clearSession(); show('#login'); $('#password').value = ''; });

    $('#sheet').addEventListener('click', function (e) {
      if (e.target.classList.contains('sheet-backdrop')) $('#sheet').classList.add('hidden');
    });
  }

  document.addEventListener('DOMContentLoaded', function () { bind(); boot(); });
})();
