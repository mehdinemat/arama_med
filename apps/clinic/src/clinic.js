// Each mounted app owns an isolated, in-memory clinic session.
const SEED = require('./sample.json');
const { fa, latin, norm, num, dt, week, statusNames, readValue } = require('./format');
function createClinic() {
  let db,
    branch,
    screen,
    historyStack,
    draft,
    reg,
    cal,
    sh,
    finance,
    tab,
    query,
    modal,
    online,
    scenario,
    toastTimer,
    loadTimer;
  let large = false,
    message = '',
    scroll = 0,
    jump = 0,
    counts = {},
    rejection = '',
    countDraft;
  const listeners = new Set();
  let snapshot;
  function emit() {
    snapshot = {
      db,
      branch,
      screen,
      draft,
      reg,
      cal,
      sh,
      finance,
      tab,
      query,
      modal,
      online,
      scenario,
      large,
      message,
      counts,
      rejection,
      countDraft,
      jump,
      scroll,
      ap,
      req,
      current,
      requests,
      pending,
      roster,
      currentVisits,
      todayGroups,
      todayProvider,
      expandedAt,
      relativeTime,
      provider,
      service,
      client,
      branchName,
      shift,
      intervals,
      times,
      getSlots,
      blocked,
      series,
      conflict,
      currentGroup,
      impacted,
      records,
      todayTx,
      payments,
      paid,
      fee,
      bill,
      due,
      owing,
      debts,
      byMethod,
      tx,
      sum,
      act,
      field,
      select,
      hardwareBack,
      setScroll: (v) => {
        scroll = v;
      },
    };
    listeners.forEach((fn) => fn());
  }
  function toast(txt) {
    clearTimeout(toastTimer);
    message = txt;
    toastTimer = setTimeout(() => {
      message = '';
      emit();
    }, 3200);
    toastTimer?.unref?.();
  }
  function dismiss() {
    modal = null;
  }
  function show(key, params = {}) {
    modal = { key, ...params };
  }
  function render(keep = false) {
    dismiss();
    message = '';
    if (!keep) {
      scroll = 0;
      jump++;
    }
  }
  function act(value) {
    message = '';
    route(value);
    emit();
  }
  function hardwareBack() {
    if (!modal && !scenario && !historyStack.length && screen.name === 'home') return false;
    act('back');
    return true;
  }
  function select(id, label, options, selected) {
    show('select', { id, label, options, selected });
    emit();
  }
  function field(id, value) {
    switch (id) {
      case 'query':
        query = value;
        break;
      case 'name':
      case 'phone':
      case 'guardian':
      case 'age':
        reg[id] = value;
        break;
      case 'guard':
        if (!value && reg.age && +latin(reg.age) < 18) {
          reg.guard = true;
          toast('برای مراجع زیر ۱۸ سال مشخصات سرپرست الزامی است.');
        } else reg.guard = value;
        break;
      case 'ageBlur':
        if (reg.age && +latin(reg.age) < 18) reg.guard = true;
        break;
      case 'branch':
      case 'service':
      case 'provider':
        draft[{ branch: 'b', service: 's', provider: 'p' }[id]] = value;
        if (id !== 'service') draft.t = null;
        if (id === 'branch' && !roster(value).includes(draft.p)) draft.p = roster(value)[0];
        dismiss();
        break;
      case 'repeat':
        draft.repeat = value;
        draft.t = null;
        break;
      case 'race':
        draft.race = value;
        break;
      case 'leave':
      case 'start':
      case 'end':
      case 'rest':
      case 'length':
      case 'block':
        sh.h[id] = value;
        dismiss();
        break;
      case 'amount':
      case 'reason':
        finance[id] = value;
        break;
      case 'cash':
      case 'pos':
      case 'note':
        counts[id] = value;
        break;
      case 'rejectReason':
        rejection = value;
        break;
    }
    emit();
  }
  const ap = (id) => db.appointments.find((a) => a.id === +id);
  const req = (id) => db.requests.find((r) => r.id === +id);
  const current = () => db.appointments.filter((a) => a.b === branch);
  const requests = () => db.requests.filter((r) => ap(r.id).b === branch);
  const pending = () => requests().filter((r) => r.state === 'open');
  const ordered = (a, b) => a.d - b.d || a.t - b.t || a.p - b.p;
  const client = (c) => db.clients[c].name;
  const provider = (p) => db.providers[p];
  const service = (s) => db.services[s].name;
  const branchName = (b = branch) => 'شعبهٔ ' + db.branches[b];
  function notify(text, b = branch) {
    db.notices.unshift({ text, b });
  }
  function stayOnline() {
    if (online) return true;
    toast('اتصال قطع است. هیچ تغییری ثبت نشد.');
    return false;
  }
  // Today's cohort is scoped to branch and provider and keyed by exact start minute.
  // Presence and accounting remain per appointment. Identical times are never merged into one record.
  let todayProvider = -1;
  let expandedAt = null;
  const roster = (b = branch) => db.shifts[b].flatMap((shift, p) => (shift ? [p] : []));
  function resetToday() {
    todayProvider = -1;
    expandedAt = null;
  }
  const currentVisits = () => current().filter((a) => a.d === 0 && ['set', 'in'].includes(a.status));
  function todayGroups() {
    const active = currentVisits()
      .filter((a) => todayProvider === -1 || a.p === todayProvider)
      .sort((a, b) => ordered(a, b) || a.id - b.id);
    const first = active.find((a) => a.t >= db.now)?.t;
    return {
      group: active.filter((a) => a.t === first),
      late: active.filter((a) => a.t < db.now && a.status === 'set'),
      arrived: active.filter((a) => a.t < db.now && a.status === 'in'),
      later: active.filter((a) => a.t > first),
    };
  }
  function relativeTime(t) {
    const delta = t - db.now;
    if (!delta) return 'اکنون';
    if (delta < 60) return fa(delta) + ' دقیقه دیگر';
    return (
      fa(Math.floor(delta / 60)) + ' ساعت' + (delta % 60 ? ' و ' + fa(delta % 60) + ' دقیقه' : '') + ' دیگر'
    );
  }

  // Availability and atomic reservations
  const times = (start, end, step = 15) =>
    Array.from({ length: Math.max(0, Math.ceil((end - start) / step)) }, (_, i) => start + i * step);
  const shiftKey = (b, p, d) => [b, p, d].join(':');
  const shift = (b, p, d) =>
    db.overrides[shiftKey(b, p, d)] || { ...db.shifts[b][p], leave: !db.shifts[b][p] || week(d) === 'جمعه' };
  const overlap = (t, m, u, n) => t < u + n && u < t + m;
  const job = (a, p, d) => a.d === d && a.p === p && !['cancel', 'absent'].includes(a.status);
  function shiftBusy(h, t, m) {
    if (h.leave || t < h.start || t + m > h.end) return 'خارج از شیفت';
    if (h.rest && overlap(t, m, h.rest, 30)) return 'استراحت';
    if (h.block && overlap(t, m, h.block, h.length || 60)) return 'مسدود';
    return '';
  }
  function blocked(b, p, d, t, m, ignore = []) {
    if (d < 0 || (!d && t < db.now)) return 'گذشته';
    const h = shiftBusy(shift(b, p, d), t, m);
    if (h) return h;
    if (db.holds.some((x) => x.d === d && x.p === p && overlap(x.t, x.m, t, m))) return 'در دسترس نیست';
    const taken = db.appointments.find(
      (a) => !ignore.includes(a.id) && job(a, p, d) && overlap(t, m, a.t, a.m),
    );
    return taken ? (taken.b === b ? 'رزرو شده' : 'در دسترس نیست') : '';
  }
  function getSlots(b, p, d, m) {
    const h = shift(b, p, d);
    return h.leave ? [] : times(h.start, h.end - m + 1).filter((t) => d > 0 || (!d && t >= db.now));
  }
  const currentGroup = (a, future) =>
    future && a.series
      ? current()
          .filter((x) => x.series === a.series && x.status === 'set' && ordered(x, a) >= 0)
          .sort(ordered)
      : [a];
  function series(d, t) {
    let f = draft;
    return f.edit
      ? currentGroup(ap(f.edit), f.future).map((x) => ({ d: d + x.d - ap(f.edit).d, t, id: x.id }))
      : Array.from({ length: f.repeat ? 4 : 1 }, (_, i) => ({ d: d + 7 * i, t }));
  }
  function conflict(d, t) {
    const f = draft,
      group = series(d, t),
      skip = group.map((x) => x.id);
    if (f.edit && ap(f.edit).d === d && ap(f.edit).t === t) return 'زمان فعلی';
    for (let item of group) {
      const reason = blocked(f.b, f.p, item.d, t, f.m, skip);
      if (reason) return item.d === d ? reason : 'تداخل در تکرار';
      if (
        db.appointments.some(
          (a) => a.c === f.c && job(a, a.p, item.d) && !skip.includes(a.id) && overlap(a.t, a.m, t, f.m),
        )
      )
        return 'تداخل زمانی';
    }
    return '';
  }
  function alternatives(d, t) {
    let result = [],
      f = draft;
    for (let day = d; day <= d + 14 && result.length < 3; day++) {
      let slots = getSlots(f.b, f.p, day, f.m).filter((k) => !conflict(day, k));
      if (day === d) slots.sort((a, b) => Math.abs(a - t) - Math.abs(b - t));
      let chosen = [];
      for (const k of slots)
        if (!chosen.some((u) => Math.abs(k - u) < 30) && chosen.length < 3) chosen.push(k);
      result.push(...chosen.map((k) => [day, k]));
    }
    return result.slice(0, 3);
  }

  function collision(d, t, race = false) {
    const reason = conflict(d, t) || 'در دسترس نیست';
    draft.t = null;
    show('conflict', { d, t, race, reason, alt: alternatives(d, t) });
  }
  function commitBooking() {
    if (!stayOnline()) return;
    const f = draft;
    if (f.race) {
      db.holds.push({ d: f.d, p: f.p, t: f.t, m: f.m });
      f.race = false;
    }
    if (conflict(f.d, f.t)) {
      const k = f.t;
      back();
      collision(f.d, k, true);
      return;
    }
    let group = series(f.d, f.t),
      first = 1 + Math.max(...db.appointments.map((a) => a.id));
    group.forEach(({ id, d, t }, k) => {
      if (id) {
        const a = ap(id);
        (a.changes ??= []).push('جابه‌جایی از ' + dt(a.d, a.t) + ' به ' + dt(d, t));
        Object.assign(a, { d, t });
        if (req(id)?.state === 'open') req(id).state = f.accept && id === f.edit ? 'changed' : 'closed';
      } else
        db.appointments.push({
          id: first + k,
          c: f.c,
          b: f.b,
          p: f.p,
          s: f.s,
          d,
          t,
          m: f.m,
          status: 'set',
          series: f.repeat ? first : undefined,
        });
    });
    if (branch !== f.b) resetToday();
    branch = f.b;
    const id = f.edit || first;
    notify((f.edit ? 'جابه‌جایی' : 'ثبت') + ' نوبت ' + client(f.c) + ' · ' + dt(f.d, f.t));
    finish('success', id, { count: group.length, edit: !!f.edit });
  }
  function intervals(p, d) {
    let h = shift(branch, p, d);
    let taken = current()
      .filter((a) => job(a, p, d))
      .map((a) => ({ ...a, mode: 'booked' }));
    if (h.leave) return taken;
    let holds = [...db.holds, ...db.appointments.filter((a) => a.b !== branch && job(a, p, d))]
      .filter((a) => a.p === p && a.d === d && overlap(a.t, a.m, h.start, h.end - h.start))
      .map((a) => ({
        t: Math.max(h.start, a.t),
        m: Math.min(a.t + a.m, h.end) - Math.max(h.start, a.t),
        mode: 'در دسترس نیست',
      }));
    if (h.rest) holds.push({ t: h.rest, m: 30, mode: 'استراحت' });
    if (h.block) holds.push({ t: h.block, m: h.length || 60, mode: 'مسدود' });
    let events = taken.concat(holds).sort((a, b) => a.t - b.t);
    let cursor = h.start,
      items = [];
    for (const a of events.concat({ t: h.end, m: 0 })) {
      if (a.t - cursor >= 30) items.push({ p, t: cursor, m: a.t - cursor, mode: 'open' });
      if (a.m) items.push({ ...a, p });
      cursor = Math.max(cursor, a.t + a.m);
    }
    return items;
  }
  function impacted() {
    return current().filter(
      (a) => job(a, sh.p, sh.d) && ['set', 'in'].includes(a.status) && shiftBusy(sh.h, a.t, a.m),
    );
  }
  function impact() {
    let h = sh.h,
      other = shift(1 - branch, sh.p, sh.d);
    if (!h.leave) {
      if (
        h.start >= h.end ||
        (h.rest && (h.rest < h.start || h.rest + 30 > h.end)) ||
        (h.block && (h.block < h.start || h.block + (h.length || 60) > h.end)) ||
        (h.rest && h.block && overlap(h.rest, 30, h.block, h.length || 60))
      )
        return toast('ساعت شیفت، استراحت و زمان مسدود را بررسی کنید.');
      if (!other.leave && overlap(h.start, h.end - h.start, other.start, other.end - other.start))
        return toast('بخشی از این بازه در دسترس نیست. ساعت شیفت را تغییر دهید.');
    }

    show('impact', { list: impacted() });
  }

  // Ledger, historical receipt balances and branch closures
  const sum = (items) => items.reduce((x, y) => x + y.amount, 0);
  const records = () => db.ledger.filter((x) => ap(x.id).b === branch);
  const todayTx = () => records().filter((x) => x.d === 0);
  const payments = (a, no = Infinity) => db.ledger.filter((x) => x.id === a.id && x.no <= no);
  const paid = (a, no) => sum(payments(a, no));
  const fee = (a) => db.services[a.s].fee;
  const bill = (a, off = a.off || 0) =>
    a.status === 'cancel' ? 0 : Math.round((fee(a) * (100 - off)) / 100);
  const due = (a) => bill(a) - paid(a);
  const owing = () => current().filter((a) => ['done', 'absent'].includes(a.status) && due(a) > 0);
  const debts = () => owing().reduce((s, a) => s + due(a), 0);
  const byMethod = (m) => sum(todayTx().filter((x) => x.method === m));
  const tx = (no) => db.ledger.find((x) => x.no === +no);
  function validTx(a) {
    let f = finance,
      n = readValue(f.amount),
      inc = ['pay', 'plus'].includes(f.kind);
    if (db.closures[branch] || a.b !== branch) return toast('امکان ثبت در این صندوق وجود ندارد.');
    if (!n || n < 1 || n > (inc ? bill(a, f.off) - paid(a) : paid(a)))
      return toast('مبلغ را در محدودهٔ مجاز وارد کنید.');
    if (f.kind !== 'pay' && !f.reason.trim()) return toast('دلیل عملیات را وارد کنید.');
    return true;
  }
  function commitTx(a) {
    if (!stayOnline() || !validTx(a)) return;
    let f = finance,
      amount = readValue(f.amount) * (['pay', 'plus'].includes(f.kind) ? 1 : -1);
    a.off = f.off;
    let no = db.ledger.at(-1).no + 1;
    let rec = {
      no,
      id: a.id,
      d: 0,
      kind: f.kind,
      amount,
      method: f.method,
      reason: f.reason.trim(),
      total: bill(a),
      off: f.off,
      visit: dt(a.d, a.t),
      stamp: db.now,
    };
    db.ledger.push(rec);
    finish('receipt', no, { fresh: true });
  }

  function reviewTx(a) {
    if (validTx(a) && stayOnline()) show('reviewPay');
  }
  function closeCheck() {
    const v = (countDraft = {
      cash: readValue(counts.cash),
      pos: readValue(counts.pos),
      reason: counts.note.trim(),
    });
    if (isNaN(v.pos) || isNaN(v.cash)) return toast('هر دو مبلغ را به تومان وارد کنید.');
    if ((v.pos !== byMethod('pos') || v.cash !== byMethod('cash')) && !v.reason)
      return toast('دلیل اختلاف صندوق را بنویسید.');
    if (stayOnline()) show('checkClose');
  }
  function reset() {
    db = JSON.parse(JSON.stringify(SEED));
    branch = 0;
    resetToday();
    large = false;
    clearTimeout(loadTimer);
    db.ledger.forEach((x) => {
      const a = ap(x.id);
      x.visit = dt(a.d, a.t);
      x.total = bill(a);
    });
    cal = { p: -1, d: 0, view: 0, free: false };
    query = '';
    online = true;
    scenario = '';
    draft = null;
    finance = null;
    tab = 0;
    root('home');
  }
  function go(name, id, more = {}) {
    historyStack.push({ ...screen, scroll: scroll, tab, query });
    screen = { name, id, ...more };
    tab = 0;
    query = '';
    render();
  }
  function root(name) {
    historyStack = [];
    tab = 0;
    query = '';
    screen = { name };
    draft = null;
    finance = null;
    if (name === 'calendar') cal = { d: 0, p: -1, view: 0, free: false };
    render();
  }
  function finish(name, id, more = {}) {
    root('home');
    go(name, id, more);
  }
  function back() {
    if (modal) {
      dismiss();
      return;
    }
    if (scenario) {
      scenario = '';
      render();
      return;
    }
    if (!historyStack.length) {
      if (screen.name !== 'home') root('home');
      else toast('در صفحهٔ امروز هستید.');
      return;
    }
    const prev = historyStack.pop();
    screen = prev;
    tab = prev.tab || 0;
    query = prev.query || '';
    render();
    scroll = prev.scroll || 0;
  }
  function start(c, overrides = {}) {
    draft = {
      b: branch,
      c,
      p: 0,
      s: 0,
      m: 60,
      d: screen.name === 'calendar' ? Math.max(0, cal.d) : 0,
      t: null,
      repeat: false,
      race: false,
      ...overrides,
    };
    go(c == null ? 'select' : 'service');
  }
  function move(a, accept = false, future = false) {
    if (a.status !== 'set') return;
    draft = { ...a, d: accept ? req(a.id).wantD : Math.max(a.d, 0), t: null, edit: a.id, accept, future };
    go('slots');
  }

  function changeScope(a, act) {
    if (!a.series || currentGroup(a, true).length < 2) return route(act + ':' + a.id + ':0');
    show('scope', { a, act });
  }
  function arrival(a) {
    if (!stayOnline() || a.status !== 'set') return;
    if (a.d !== 0) return toast('ثبت ورود فقط در روز نوبت امکان‌پذیر است.');
    a.status = 'in';
    notify('ورود ' + client(a.c) + ' ثبت شد');
    render(true);
    show('arrive', { a });
  }
  function setStatus(a, status, future) {
    if (!stayOnline()) return;
    let list = currentGroup(a, future);
    list.forEach((x) => {
      x.status = status;
      if (req(x.id)?.state === 'open') req(x.id).state = 'closed';
    });
    notify(
      'نوبت ' +
        client(a.c) +
        ' · ' +
        statusNames[status] +
        (list.length > 1 ? ' · ' + fa(list.length) + ' جلسه' : ''),
    );
    render();
    toast(statusNames[status] + ' · همگام‌سازی نمایشی');
  }
  function saveClient() {
    let u = reg;
    if (u.name.trim().length < 3) return toast('نام و نام خانوادگی را وارد کنید.');
    if (!/^\d{1,3}$/.test(latin(u.age)) || +latin(u.age) > 120)
      return toast('سن را بین ۰ و ۱۲۰ سال وارد کنید.');
    if ((+latin(u.age) < 18 || u.guard) && (!u.guard || !u.guardian.trim()))
      return toast('نام سرپرست را وارد کنید.');
    if (!/^09\d{9}$/.test(norm(u.phone))) return toast('شمارهٔ همراه ۱۱ رقمی وارد کنید.');
    let c = db.clients.findIndex((x) => norm(x.name) === norm(u.name) && x.phone === norm(u.phone));
    if (c !== -1) return toast('این مراجع قبلاً ثبت شده است.');
    if (!stayOnline()) return;
    c =
      db.clients.push({
        name: u.name.trim(),
        age: +latin(u.age),
        phone: norm(u.phone),
        guardian: u.guard ? u.guardian.trim() : '',
      }) - 1;
    back();
    if (screen.name === 'select') route('pick:' + c);
    else go('profile', c);
    toast('مراجع جدید ثبت شد.');
  }
  function pay(a) {
    if (screen.name === 'receipt' && historyStack.at(-1)?.name === 'pay') return back();
    finance = {
      amount: '',
      reason: '',
      method: 'pos',
      kind: a.status === 'cancel' && paid(a) > 0 ? 'refund' : 'pay',
      off: a.off || 0,
    };
    go('pay', a.id);
  }
  function simulateConflict() {
    branch = 0;
    resetToday();
    root('home');
    scenario = '';
    start(6);
    go('slots');
    let alt = alternatives(0, 840)[0];
    if (!alt) return;
    [draft.d, draft.t] = alt;
    draft.race = true;
    go('review');
  }
  function route(value) {
    const [a, x, y] = value.split(':'),
      k = +x,
      l = +y,
      id = screen.id;
    if (a === 'back') return back();
    // Only process a confirmation while its matching dialog is still open.
    const confirmKeys = {
      commitTx: 'reviewPay',
      saveShift: 'impact',
      saveClose: 'checkClose',
      statusOk: 'status',
      cancelOk: 'cancel',
      saveReject: 'reject',
      doReset: 'reset',
    };
    if (confirmKeys[a] && modal?.key !== confirmKeys[a]) return;
    if (a === 'dismiss') return dismiss();
    if (modal && a !== 'saveReject') dismiss();
    switch (a) {
      case 'root':
        return root(x);

      case 'reset':
        return show('reset');
      case 'doReset':
        return reset();
      case 'demo':
        return show('demo');
      case 'racePath':
        return simulateConflict();

      case 'network':
        online = !online;
        return toast(
          online ? 'اتصال برقرار شد. برای ثبت، دوباره تأیید کنید.' : 'قطع اتصال · اطلاعات ثبت نمی‌شود.',
        );
      case 'scale':
        large = !large;
        return;
      case 'example':
        root('home');
        scenario = x;
        render();
        return;
      case 'endExample':
        scenario = '';
        return render();
      case 'retry':
        scenario = 'loading';
        render();
        clearTimeout(loadTimer);
        loadTimer = setTimeout(() => {
          if (scenario === 'loading') {
            scenario = '';
            render();
            emit();
          }
        }, 1100);
        return;

      case 'branches':
        return show('branches');
      case 'switch':
        scenario = '';
        if (branch !== k) resetToday();
        branch = k;
        root(screen.name);
        return;
      case 'alerts':
        scenario = '';
        return go(a);
      case 'requests':
      case 'shifts':
      case 'report':
      case 'closeDay':
        if (a === 'closeDay') counts = { cash: '', pos: '', note: '' };
        return go(a);
      case 'tab':
        tab = k;
        return render();
      case 'details':
      case 'profile':
      case 'request':
      case 'receipt':
        return go(a, k);
      case 'new':
        scenario = '';
        if (screen.name === 'home' && todayProvider !== -1) return start(undefined, { p: todayProvider });
        return start(undefined, screen.name === 'calendar' && cal.p !== -1 ? { p: cal.p } : {});
      case 'addClient':
        reg = { name: '', phone: '', age: '', guard: false, guardian: '' };
        return go('register');
      case 'saveClient':
        return saveClient();
      case 'bookClient':
        return start(k);
      case 'pick':
        if (screen.name === 'service') {
          if (historyStack.at(-1)?.name === 'select') return back();
          screen = { name: 'select' };
          return render();
        }
        draft.c = k;
        return go('service');
      case 'duration':
        draft.m = k;
        draft.t = null;
        return render(true);
      case 'slots':
        if (draft.t != null && conflict(draft.d, draft.t)) draft.t = null;
        return go('slots');
      case 'bookDay':
        draft.d = Math.max(0, k);
        draft.t = null;
        return render();
      case 'slot':
      case 'quick':
      case 'alt':
        if (conflict(k, l)) return collision(k, l);
        draft.d = k;
        draft.t = l;
        render(true);
        return;
      case 'review':
        if (draft.t == null) return;
        if (conflict(draft.d, draft.t)) return collision(draft.d, draft.t);
        return go('review');
      case 'commit':
        if (screen.name === 'review' && draft?.t != null) return commitBooking();
        return;
      case 'arrive':
        return arrival(ap(k));
      case 'setStatus':
        if (y === 'absent' && (ap(k).d > 0 || (ap(k).d === 0 && ap(k).t > db.now)))
          return toast('هنوز زمان نوبت نرسیده است.');

        return show('status', { a: ap(k), status: y });
      case 'statusOk':
        return setStatus(ap(k), y, false);
      case 'cancel':
        return changeScope(ap(k), 'cancelScope');
      case 'move':
        return changeScope(ap(k), 'moveScope');
      case 'accept':
        return changeScope(ap(k), 'acceptScope');

      case 'cancelScope':
        return show('cancel', { a: ap(k), future: l });
      case 'cancelOk':
        return setStatus(ap(k), 'cancel', l);
      case 'moveScope':
      case 'acceptScope':
        return move(ap(k), a === 'acceptScope', l);

      case 'reject':
        rejection = '';
        return show('reject', { a: ap(k) });
      case 'saveReject': {
        if (!stayOnline()) return;
        const note = rejection.trim();
        if (!note) return toast('دلیل رد درخواست را بنویسید.');
        Object.assign(req(k), { state: 'rejected', reason: note });
        notify('پاسخ درخواست تغییر · ' + client(ap(k).c));
        render();
        return toast('درخواست رد شد. نوبت قبلی برقرار است.');
      }
      case 'todayFilter':
        return show('todayFilter');
      case 'todayProvider':
        todayProvider = k;
        expandedAt = null;
        render();
        return;
      case 'expandGroup':
        expandedAt = expandedAt === k ? null : k;
        render(true);
        return;
      case 'todayClock':
        return show('todayClock');
      case 'clockAt':
        db.now = k;
        if (online) db.updated = k - 2;
        expandedAt = null;
        render();
        return;
      case 'allToday':
        root('calendar');
        cal.p = todayProvider;
        return render();
      case 'seven':
        scenario = '';
        branch = 1;
        resetToday();
        return root('home');

      case 'pickProvider':
        return show('pickProvider');
      case 'provider':
        cal.p = k;
        return render();
      case 'view':
        cal.view = k;
        cal.free = false;
        return render();
      case 'day':
      case 'toDay':
        cal.d = k;
        if (a === 'toDay') cal.view = 0;
        return render();
      case 'freeOnly':
        cal.free = !cal.free;
        return render();
      case 'fromTime': {
        let t = cal.d ? l : Math.max(l, Math.ceil(db.now / 15) * 15);
        let m = [60, 45, 30].find((m) => !blocked(branch, k, cal.d, t, m));
        if (!m) return toast('این زمان برای یک جلسه کافی نیست.');
        return start(undefined, { d: cal.d, p: k, t, m });
      }
      case 'editShift':
        sh = { p: k, d: cal.d, h: { ...shift(branch, k, cal.d) } };
        return go('shiftForm');
      case 'impact':
        return impact();
      case 'saveShift':
        if (!stayOnline() || impacted().length) return;
        db.overrides[shiftKey(branch, sh.p, sh.d)] = { ...sh.h };
        back();
        return toast('شیفت ذخیره شد · همگام‌سازی نمایشی');
      case 'pay':
        return pay(ap(k));
      case 'method':
        finance.method = k ? 'cash' : 'pos';
        return render(true);
      case 'discount':
        finance.off = k;
        return render(true);
      case 'fillMoney':
        finance.amount = num(k);
        return render(true);
      case 'kind':
      case 'sign':
        finance.kind = a === 'kind' ? ['pay', 'refund', 'minus'][k] : k ? 'plus' : 'minus';
        finance.reason = '';
        finance.amount = '';
        return render(true);
      case 'reviewPay':
        return reviewTx(ap(id));
      case 'commitTx':
        if (screen.name === 'pay' && finance) return commitTx(ap(id));
        return;
      case 'checkClose':
        return closeCheck();
      case 'saveClose':
        if (!stayOnline() || db.closures[branch] || !countDraft) return;
        db.closures[branch] = countDraft;
        render();
        return toast('صندوق امروز ' + branchName() + ' بسته شد.');
    }
  }

  reset();
  emit();
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getSnapshot: () => snapshot,
    act,
    field,
    dispose() {
      clearTimeout(toastTimer);
      clearTimeout(loadTimer);
      listeners.clear();
    },
  };
}
module.exports = { createClinic };
