/* جدولي — teacher app (self-contained, talks to Supabase directly) */
(function () {
  'use strict';

  var SB_URL = 'https://emmscqfcmjuwvvmomgnb.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVtbXNjcWZjbWp1d3Z2bW9tZ25iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTYzMTEsImV4cCI6MjExMTM5MjMxMX0.2jarDmqv_SsvExXsoycbQof84drAQMqY9Dpiybqe4bg';
  var LS_SESSION = 'tt.session';
  var LS_CACHE = 'tt.cache';

  var state = { session: null, data: null, day: null, view: 'today', online: true };

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ---------------- session ---------------- */
  function readSession() {
    try { return JSON.parse(localStorage.getItem(LS_SESSION) || 'null'); } catch (e) { return null; }
  }
  function saveSession(s) {
    state.session = s;
    try { localStorage.setItem(LS_SESSION, JSON.stringify(s)); } catch (e) {}
  }
  function clearSession() {
    state.session = null;
    try { localStorage.removeItem(LS_SESSION); localStorage.removeItem(LS_CACHE); } catch (e) {}
  }

  function req(path, opts) {
    opts = opts || {};
    var headers = Object.assign({
      apikey: SB_KEY,
      'Content-Type': 'application/json'
    }, opts.headers || {});
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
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
    return req('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: state.session.refresh_token }
    }).then(function (s) {
      saveSession(s);
      return s;
    });
  }

  function authReq(path) {
    if (!state.session) return Promise.reject(new Error('no_session'));
    var fresh = state.session.expires_at && state.session.expires_at * 1000 - Date.now() > 60000;
    var p = fresh ? Promise.resolve(state.session) : refresh().catch(function () { return state.session; });
    return p.then(function (s) {
      return req(path, { token: s.access_token }).catch(function (e) {
        if (e.status === 401) {
          return refresh().then(function (s2) { return req(path, { token: s2.access_token }); });
        }
        throw e;
      });
    });
  }

  function login(email, password) {
    return req('/auth/v1/token?grant_type=password', {
      method: 'POST', body: { email: email, password: password }
    }).then(function (s) { saveSession(s); return s; });
  }

  /* ---------------- data ---------------- */
  function loadData() {
    var uid = state.session.user.id;
    return authReq('/rest/v1/teachers?select=id,full_name&profile_id=eq.' + uid)
      .then(function (teachers) {
        if (!teachers || !teachers.length) {
          var e = new Error('no_teacher'); e.code = 'no_teacher'; throw e;
        }
        var teacher = teachers[0];
        return authReq('/rest/v1/timetable_versions?select=id,title,status,published_at&status=eq.published&limit=1')
          .then(function (versions) {
            var version = (versions && versions[0]) || null;
            var entriesP = version
              ? authReq('/rest/v1/timetable_entries?select=id,class_id,subject_id,school_day_id,period_id,half&version_id=eq.' + version.id + '&teacher_id=eq.' + teacher.id + '&is_cancelled=eq.false')
              : Promise.resolve([]);
            return entriesP.then(function (entries) {
              return Promise.all([
                authReq('/rest/v1/school_days?select=id,name_ar,day_of_week,sort_order&is_school_day=eq.true&order=sort_order'),
                authReq('/rest/v1/periods?select=id,name_ar,start_time,end_time,is_break,sort_order&is_active=eq.true&order=sort_order'),
                authReq('/rest/v1/classes?select=id,code'),
                authReq('/rest/v1/subjects?select=id,name_ar,color_hex')
              ]).then(function (lists) {
                var data = {
                  teacher: teacher,
                  version: version,
                  entries: entries || [],
                  days: lists[0] || [],
                  periods: lists[1] || [],
                  classes: lists[2] || [],
                  subjects: lists[3] || [],
                  synced_at: Date.now()
                };
                try { localStorage.setItem(LS_CACHE, JSON.stringify(data)); } catch (e) {}
                return data;
              });
            });
          });
      });
  }

  /* ---------------- helpers ---------------- */
  function mapBy(list, key) {
    var m = {};
    (list || []).forEach(function (x) { m[x[key]] = x; });
    return m;
  }
  function minutes(t) {
    if (!t) return 0;
    var p = String(t).split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
  }
  function hhmm(t) { return t ? String(t).slice(0, 5) : ''; }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }

  function relative(minsAway) {
    if (minsAway <= 0) return 'الآن';
    if (minsAway < 60) return 'بعد ' + minsAway + ' دقيقة';
    var h = Math.floor(minsAway / 60), m = minsAway % 60;
    var out = 'بعد ' + h + (h === 1 ? ' ساعة' : h === 2 ? ' ساعتين' : h <= 10 ? ' ساعات' : ' ساعة');
    if (m) out += ' و' + m + ' دقيقة';
    return out;
  }

  function arabicDate(d) {
    try {
      return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
    } catch (e) { return d.toLocaleDateString(); }
  }

  /* ---------------- rendering ---------------- */
  function slotEntries(dayId) {
    var periods = state.data.periods;
    var order = {};
    periods.forEach(function (p, i) { order[p.id] = p.sort_order != null ? p.sort_order : i; });
    return state.data.entries
      .filter(function (e) { return e.school_day_id === dayId; })
      .sort(function (a, b) {
        var pa = order[a.period_id] || 0, pb = order[b.period_id] || 0;
        if (pa !== pb) return pa - pb;
        return (a.half || 0) - (b.half || 0);
      });
  }

  function rowHtml(entry, period, isNow) {
    var subj = state.data.subjectMap[entry.subject_id] || {};
    var cls = state.data.classMap[entry.class_id] || {};
    var color = subj.color_hex || '#3B4A66';
    var halfTag = entry.half ? '<span class="tag half">' + (entry.half === 1 ? 'النصف الأول' : 'النصف الثاني') + '</span>' : '';
    return '<div class="row' + (isNow ? ' now' : '') + '" style="--dot:' + color + '">' +
      '<div class="time-col">' +
        '<span class="p-num">' + (period && period.name_ar ? period.name_ar.replace('الحصة ', '') : '') + '</span>' +
        '<span class="p-time">' + hhmm(period && period.start_time) + '</span>' +
        '<span class="p-end">' + hhmm(period && period.end_time) + '</span>' +
      '</div>' +
      '<div class="row-main">' +
        '<div class="row-subject"><span class="dot"></span>' + (subj.name_ar || 'مادة') + '</div>' +
        '<div class="row-meta">' + '<span>فصل ' + (cls.code || '—') + '</span>' + halfTag + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderToday() {
    var today = new Date().getDay();
    var day = state.data.days.filter(function (d) { return d.day_of_week === today; })[0];
    var nameEl = $('#todayName'), dateEl = $('#todayDate');
    dateEl.textContent = arabicDate(new Date());

    if (!day) {
      nameEl.textContent = 'يوم راحة';
      $('#todayCount').textContent = '0 حصة';
      $('#todayList').innerHTML = '<div class="empty-state"><span class="ico">🌙</span>لا توجد حصص اليوم. استمتع بيومك.</div>';
      $('#nextCard').innerHTML = '<div class="hero empty"><div class="hero-top"><span class="hero-label">الحصة القادمة</span></div><div class="hero-subject">مفيش حصص النهاردة</div><div class="hero-meta"><span class="chip">أقرب حصة في أول يوم دراسي</span></div></div>';
      return;
    }

    nameEl.textContent = day.name_ar;
    var list = slotEntries(day.id);
    $('#todayCount').textContent = list.length + ' حصة';

    if (!list.length) {
      $('#todayList').innerHTML = '<div class="empty-state"><span class="ico">☕</span>مفيش حصص مسجّلة عليك النهاردة.</div>';
      $('#nextCard').innerHTML = '<div class="hero empty"><div class="hero-top"><span class="hero-label">' + day.name_ar + '</span></div><div class="hero-subject">يوم فاضي</div><div class="hero-meta"><span class="chip">مفيش حصص مسجّلة</span></div></div>';
      return;
    }

    var now = nowMin();
    var current = null, next = null;
    list.forEach(function (e) {
      var p = state.data.periodMap[e.period_id];
      if (!p || p.is_break) return;
      var s = minutes(p.start_time), en = minutes(p.end_time);
      if (now >= s && now < en) current = { e: e, p: p };
      if (now < s && (!next || s < minutes(next.p.start_time))) next = { e: e, p: p };
    });

    var hero = current || next;
    if (hero) {
      var subj = state.data.subjectMap[hero.e.subject_id] || {};
      var cls = state.data.classMap[hero.e.class_id] || {};
      var start = minutes(hero.p.start_time), end = minutes(hero.p.end_time);
      var label = current ? 'شغّالة الآن' : 'الحصة القادمة';
      var countdown = current ? ('بتخلص ' + relative(end - now).replace('بعد ', 'بعد ')) : relative(start - now);
      $('#nextCard').innerHTML = '<div class="hero">' +
        '<div class="hero-top"><span class="hero-label">' + label + '</span><span class="hero-count">' + countdown + '</span></div>' +
        '<div class="hero-subject">' + (subj.name_ar || 'مادة') + '</div>' +
        '<div class="hero-meta">' +
          '<span class="chip time"><b>' + hhmm(hero.p.start_time) + '</b> — ' + hhmm(hero.p.end_time) + '</span>' +
          '<span class="chip">فصل ' + (cls.code || '—') + '</span>' +
          '<span class="chip">' + (hero.p.name_ar || '') + '</span>' +
        '</div></div>';
    } else {
      $('#nextCard').innerHTML = '<div class="hero empty"><div class="hero-top"><span class="hero-label">' + day.name_ar + '</span></div>' +
        '<div class="hero-subject">خلصت حصص النهاردة</div><div class="hero-meta"><span class="chip">شوف بكرة في تبويب الأسبوع</span></div></div>';
    }

    $('#todayList').innerHTML = list.map(function (e) {
      var p = state.data.periodMap[e.period_id] || {};
      var isNow = now >= minutes(p.start_time) && now < minutes(p.end_time);
      return rowHtml(e, p, isNow);
    }).join('');
  }

  function renderWeek() {
    var days = state.data.days;
    if (!state.day) {
      var today = new Date().getDay();
      var match = days.filter(function (d) { return d.day_of_week === today; })[0];
      state.day = (match || days[0] || {}).id;
    }
    $('#dayChips').innerHTML = days.map(function (d) {
      var n = slotEntries(d.id).length;
      return '<button class="daychip' + (d.id === state.day ? ' on' : '') + '" data-day="' + d.id + '">' +
        d.name_ar + '<span class="cnt">' + n + '</span></button>';
    }).join('');
    $$('#dayChips .daychip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.day = b.getAttribute('data-day');
        renderWeek();
      });
    });

    var list = slotEntries(state.day);
    $('#weekList').innerHTML = list.length
      ? list.map(function (e) { return rowHtml(e, state.data.periodMap[e.period_id] || {}, false); }).join('')
      : '<div class="empty-state"><span class="ico">📭</span>مفيش حصص في اليوم ده.</div>';
  }

  function renderMe() {
    var t = state.data.teacher || {};
    var initial = (t.full_name || '؟').trim().charAt(0);
    $('#avatar').textContent = initial;
    $('#avatar2').textContent = initial;
    $('#meName').textContent = t.full_name || '—';
    $('#meEmail').textContent = (state.session && state.session.user && state.session.user.email) || '';
    $('#verName').textContent = state.data.version ? state.data.version.title : 'لا توجد نسخة منشورة';
    $('#lastSync').textContent = state.data.synced_at
      ? new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date(state.data.synced_at))
      : '—';
    $('#weekCount').textContent = state.data.entries.length + ' حصة';
  }

  function render() {
    var name = (state.data.teacher && state.data.teacher.full_name) || '';
    $('#tName').textContent = name;
    $('#avatar').textContent = name.trim().charAt(0) || '؟';
    renderToday();
    renderWeek();
    renderMe();
  }

  /* ---------------- flow ---------------- */
  function show(id) {
    ['#splash', '#login', '#app', '#change'].forEach(function (s) { $(s).classList.add('hidden'); });
    $(id).classList.remove('hidden');
  }

  function enterApp(data) {
    state.data = data;
    state.data.subjectMap = mapBy(data.subjects, 'id');
    state.data.classMap = mapBy(data.classes, 'id');
    state.data.periodMap = mapBy(data.periods, 'id');
    state.day = null;
    show('#app');
    render();
    setBanner('');
  }


  function needsChange() {
    var u = state.session && state.session.user;
    return !!(u && u.user_metadata && u.user_metadata.must_change);
  }

  function showChange() {
    show('#change');
    $('#np1').value = '';
    $('#np2').value = '';
    $('#chErr').classList.add('hidden');
  }

  function setBanner(text) {
    var b = $('#banner');
    if (!text) { b.classList.add('hidden'); b.textContent = ''; return; }
    b.classList.remove('hidden');
    b.textContent = text;
  }

  function boot() {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(LS_CACHE) || 'null'); } catch (e) {}
    state.session = readSession();

    setTimeout(function () {
      var splash = $('#splash');
      if (splash) splash.classList.add('gone');
    }, 700);

    if (!state.session) {
      setTimeout(function () { show('#login'); }, 500);
      return;
    }
    loadData().then(function (data) {
      if (needsChange()) showChange(); else enterApp(data);
    }).catch(function (e) {
      if (e && (e.status === 401 || e.status === 403)) {
        clearSession();
        show('#login');
        return;
      }
      if (e && e.code === 'no_teacher') {
        show('#login');
        var err = $('#loginErr');
        err.textContent = 'الحساب ده مش مربوط بمدرس. كلّم الإدارة.';
        err.classList.remove('hidden');
        return;
      }
      if (cached) {
        enterApp(cached);
        setBanner('بتشوف آخر نسخة محفوظة — تعذر الاتصال بالإنترنت');
      } else {
        show('#login');
      }
    });
  }

  function bind() {
    $('#loginForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var email = $('#email').value.trim();
      var pw = $('#password').value;
      var btn = $('#loginBtn'), err = $('#loginErr');
      err.classList.add('hidden');
      if (!email || !pw) return;
      btn.disabled = true;
      btn.textContent = 'جاري الدخول...';
      login(email, pw).then(function () {
        return loadData();
      }).then(function (data) {
        btn.disabled = false;
        btn.textContent = 'دخول';
        if (needsChange()) showChange(); else enterApp(data);
      }).catch(function (e) {
        btn.disabled = false;
        btn.textContent = 'دخول';
        var msg = 'تعذر تسجيل الدخول. تأكد من البيانات.';
        if (e && e.code === 'no_teacher') msg = 'الحساب ده مش مربوط بمدرس. كلّم الإدارة.';
        else if (e && /Invalid login/i.test(e.message || '')) msg = 'البريد أو كلمة المرور غير صحيحة.';
        else if (e && e.message === 'Failed to fetch') msg = 'مفيش اتصال بالإنترنت.';
        err.textContent = msg;
        err.classList.remove('hidden');
      });
    });


    $('#changeForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var p1 = $('#np1').value, p2 = $('#np2').value;
      var err = $('#chErr'), btn = $('#chBtn');
      err.classList.add('hidden');
      if (p1.length < 8) { err.textContent = 'كلمة المرور 8 أحرف على الأقل.'; err.classList.remove('hidden'); return; }
      if (p1 !== p2) { err.textContent = 'كلمتا المرور غير متطابقتين.'; err.classList.remove('hidden'); return; }
      btn.disabled = true; btn.textContent = 'جاري الحفظ...';
      req('/auth/v1/user', {
        method: 'PUT',
        token: state.session.access_token,
        body: { password: p1, data: { must_change: false } }
      }).then(function () {
        return req('/auth/v1/user', { token: state.session.access_token }).then(function (u) {
          state.session.user = u;
          saveSession(state.session);
        }).catch(function () {});
      }).then(function () {
        return loadData();
      }).then(function (data) {
        btn.disabled = false; btn.textContent = 'حفظ ومتابعة';
        enterApp(data);
        setBanner('تم تغيير كلمة المرور');
        setTimeout(function () { setBanner(''); }, 3500);
      }).catch(function (e) {
        btn.disabled = false; btn.textContent = 'حفظ ومتابعة';
        err.textContent = 'تعذر حفظ كلمة المرور: ' + ((e && e.message) || '');
        err.classList.remove('hidden');
      });
    });

    $('#chOut').addEventListener('click', function () { clearSession(); show('#login'); });

    $('#eye').addEventListener('click', function () {
      var input = $('#password');
      var showPw = input.type === 'password';
      input.type = showPw ? 'text' : 'password';
      $('#eye').classList.toggle('on', showPw);
    });

    $$('.tabbar button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.view = b.getAttribute('data-view');
        $$('.tabbar button').forEach(function (x) { x.classList.toggle('on', x === b); });
        ['today', 'week', 'me'].forEach(function (v) {
          $('#view-' + v).classList.toggle('hidden', v !== state.view);
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    $('#refreshBtn').addEventListener('click', function () {
      var btn = $('#refreshBtn');
      btn.textContent = 'جاري التحديث...';
      loadData().then(function (data) {
        enterApp(data);
        btn.textContent = 'تحديث البيانات';
      }).catch(function () {
        btn.textContent = 'تعذر التحديث — جرّب تاني';
        setTimeout(function () { btn.textContent = 'تحديث البيانات'; }, 2200);
      });
    });

    $('#logoutBtn').addEventListener('click', function () {
      clearSession();
      show('#login');
      $('#password').value = '';
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bind();
    boot();
  });
})();
