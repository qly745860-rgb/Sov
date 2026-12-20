(() => {
  const SUPABASE_URL = 'https://kzjevcrhijoyhbrmowls.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable__Yo767qTogDtPkvF2CO-Jg_Sl3Z1W8L';
  const PACKAGES = [
    { id: 1, name: 'روبوت 30 ألف', price: 30000, daily: 1000 },
    { id: 2, name: 'روبوت 75 ألف', price: 75000, daily: 2500 },
    { id: 3, name: 'روبوت 150 ألف', price: 150000, daily: 5000 },
    { id: 4, name: 'روبوت 300 ألف', price: 300000, daily: 10000 },
    { id: 5, name: 'روبوت 750 ألف', price: 750000, daily: 25000 },
    { id: 6, name: 'روبوت مليون ونصف', price: 1500000, daily: 50000 }
  ];

  let sb = null, user = null, profile = null, adminData = null;
  let subs = [], txs = [], notices = [];
  let mode = 'login', hideBal = false, wType = 'deposit', payMethod = 'سوبر كي', receiptFile = null, selUserId = null;

  const $ = (id) => document.getElementById(id);
  const setTxt = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  const fmt = (n) => Number(n || 0).toLocaleString('en-US') + ' د.ع';
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const closeModal = (id) => $(id).classList.add('hidden');

  function notify(msg, isErr) {
    const bar = $('status-bar');
    bar.textContent = msg;
    bar.className = 'bar ' + (isErr ? 'bar-err' : 'bar-ok');
    clearTimeout(bar._t);
    bar._t = setTimeout(() => bar.classList.add('hidden'), 4500);
  }

  window.addEventListener('error', (e) => notify('خطأ: ' + (e.message || 'فشل تشغيل'), true));

  function makeClient(remember) {
    try {
      if (!window.supabase || !window.supabase.createClient) return notify('تعذر تحميل مكتبة Supabase', true), false;
      sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, storage: remember ? localStorage : sessionStorage }
      });
      return true;
    } catch (e) { return notify('خطأ تهيئة: ' + e.message, true), false; }
  }

  function setMode(next) {
    mode = next;
    const isReg = next === 'register';
    $('auth-tab-login').classList.toggle('active', !isReg);
    $('auth-tab-reg').classList.toggle('active', isReg);
    $('auth-name').classList.toggle('hidden', !isReg);
    setTxt('auth-submit-btn', isReg ? 'إنشاء الحساب والدخول' : 'دخول إلى المنصة');
  }

  async function submitAuth() {
    const phone = ($('auth-phone').value || '').replace(/\D/g, '');
    const pass = ($('auth-pass').value || '').trim();
    const name = ($('auth-name').value || '').trim();
    const remember = $('auth-remember').checked;
    if (phone.length < 10) return notify('أدخل رقم هاتف صحيح', true);
    if (pass.length < 6) return notify('كلمة المرور 6 أحرف فأكثر', true);
    if (mode === 'register' && name.length < 2) return notify('أدخل اسمك الكامل', true);

    try { localStorage.setItem('sov_rem', remember ? '1' : '0'); if (remember) localStorage.setItem('sov_ph', phone); } catch {}
    if (!sb && !makeClient(remember)) return;

    const email = phone + '@sov.app';
    const btn = $('auth-submit-btn'); btn.disabled = true; btn.textContent = 'جاري الاتصال...';
    try {
      let r = mode === 'register'
        ? await sb.auth.signUp({ email, password: pass, options: { data: { full_name: name, phone } } })
        : await sb.auth.signInWithPassword({ email, password: pass });
      if (r.error) throw r.error;
      if (!r.data.session && mode === 'register') {
        r = await sb.auth.signInWithPassword({ email, password: pass });
        if (r.error) throw r.error;
      }
      await onSession(r.data.session);
      notify('تم الدخول بنجاح');
    } catch (e) {
      let m = e.message || 'فشل الدخول';
      if (m.includes('Invalid login')) m = 'رقم الهاتف أو كلمة المرور غير صحيحة';
      if (m.includes('already registered')) m = 'الرقم مسجل مسبقاً — استخدم تسجيل الدخول';
      notify(m, true);
    } finally { btn.disabled = false; setMode(mode); }
  }

  async function onSession(session) {
    if (!session || !session.user) return;
    user = session.user;
    if (!(await loadMe())) return;
    $('view-auth').classList.add('hidden');
    $('view-app').classList.remove('hidden');
    openTab('home');
  }

  async function loadMe() {
    try {
      const p = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (p.error) throw p.error;
      if (!p.data) return notify('ملف الحساب غير موجود', true), false;
      profile = p.data;
      if (profile.is_banned) { await sb.auth.signOut(); $('view-app').classList.add('hidden'); $('view-auth').classList.remove('hidden'); return notify('الحساب محظور', true), false; }
      const [s, t, n] = await Promise.all([
        sb.from('subscriptions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        sb.from('transactions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(40),
        sb.from('notices').select('*').order('created_at', { ascending: false }).limit(20)
      ]);
      subs = s.data || []; txs = t.data || []; notices = n.data || [];
      $('btn-top-admin').classList.toggle('hidden', !profile.is_admin);
      $('btn-acc-admin').classList.toggle('hidden', !profile.is_admin);
      renderMe();
      return true;
    } catch (e) { return notify('خطأ البيانات: ' + e.message, true), false; }
  }

  function openTab(tab) {
    $('home-top-banner').classList.toggle('hidden', tab !== 'home');
    ['home', 'packages', 'wallet', 'history', 'account', 'admin'].forEach((t) => {
      $('tab-' + t).classList.toggle('hidden', t !== tab);
      const nav = $('nav-' + t); if (nav) nav.classList.toggle('active', t === tab);
    });
    renderMe();
  }

  function setWalletType(type) {
    wType = type;
    const isDep = type === 'deposit';
    $('w-btn-dep').classList.toggle('active', isDep);
    $('w-btn-wit').classList.toggle('active', !isDep);
    $('receipt-upload-wrap').classList.toggle('hidden', !isDep);
    $('w-target').classList.toggle('hidden', isDep);
    setTxt('w-submit', isDep ? 'إرسال طلب الشحن' : 'تأكيد طلب السحب');
    const amt = Number($('w-amount').value || 0);
    $('w-note-box').textContent = isDep ? 'أرفق صورة الحوالة ثم أرسل.' : 'أقل سحب 10,000 د.ع | الضريبة 10% | الصافي: ' + fmt(Math.max(0, amt - Math.round(amt * 0.1)));
  }

  async function submitWallet() {
    const phone = ($('w-phone').value || (profile && profile.phone) || '').trim();
    const amount = parseInt($('w-amount').value, 10);
    if (phone.length < 7 || !amount || amount <= 0) return notify('أدخل الهاتف والمبلغ', true);
    try {
      if (wType === 'deposit') {
        if (!receiptFile) return notify('أرفق صورة الحوالة', true);
        const path = user.id + '/' + Date.now() + '_' + receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, '');
        const up = await sb.storage.from('receipts').upload(path, receiptFile); if (up.error) throw up.error;
        const ins = await sb.from('wallet_requests').insert({ user_id: user.id, req_type: 'deposit', method: payMethod, phone, amount, fee: 0, net_amount: amount, receipt_path: path, status: 'pending' });
        if (ins.error) throw ins.error;
        receiptFile = null; $('w-amount').value = ''; $('receipt-preview').classList.add('hidden');
        await loadMe();
        window.location.href = 'https://t.me/SOV_Support?text=' + encodeURIComponent('شحن ' + phone + ' مبلغ ' + amount + ' عبر ' + payMethod);
        return;
      }
      const target = ($('w-target').value || '').trim();
      if (!target) return notify('أدخل رقم محفظة الاستلام', true);
      const r = await sb.rpc('request_withdraw_secure', { p_method: payMethod, p_phone: phone, p_target: target, p_amount: amount });
      if (r.error) throw r.error;
      $('w-amount').value = ''; $('w-target').value = '';
      await loadMe(); notify('تم إرسال طلب السحب');
    } catch (e) { notify(e.message, true); }
  }

  async function buyPkg(id) {
    const p = PACKAGES.find((x) => x.id === id); if (!p) return;
    try {
      const r = await sb.rpc('buy_robot_secure', { p_name: p.name, p_price: p.price, p_daily: p.daily });
      if (r.error) throw r.error;
      await loadMe(); notify('تم شراء ' + p.name);
    } catch (e) { notify(e.message, true); }
  }

  function renderMe() {
    if (!profile) return;
    const active = subs.filter((s) => s.status === 'active');
    const dep = txs.filter((t) => t.tx_type === 'deposit' && t.is_plus).reduce((a, b) => a + Number(b.amount || 0), 0);
    const wit = txs.filter((t) => t.tx_type === 'withdraw' && !t.is_plus).reduce((a, b) => a + Number(b.amount || 0), 0);
    setTxt('home-user-name', profile.full_name || 'عضو SOV');
    setTxt('ui-robots-count', active.length);
    setTxt('ui-balance', hideBal ? '••••••' : fmt(profile.balance));
    setTxt('wallet-bal-mini', fmt(profile.balance));
    setTxt('ui-profit', fmt(profile.profit));
    setTxt('ui-deposits', fmt(dep)); setTxt('ui-withdraws', fmt(wit));
    if (profile.phone && !$('w-phone').value) $('w-phone').value = profile.phone;
    setTxt('acc-name-display', profile.full_name || 'عضو SOV'); setTxt('acc-phone-display', profile.phone || '-');
    setTxt('acc-active-robots', active.length); setTxt('acc-total-profit', fmt(profile.profit));
    setTxt('history-list', '');
    $('history-list').innerHTML = txs.slice(0, 20).map((t) => '<div class="glass p10 row"><span class="xs b">' + esc(t.title) + '</span><span class="xs b ' + (t.is_plus ? 'em' : 'red') + '">' + (t.is_plus ? '+' : '-') + fmt(t.amount) + '</span></div>').join('') || '<div class="glass p12 tc xs muted">لا توجد عمليات</div>';
    $('my-active-robots').innerHTML = active.map((r) => '<div class="glass p10 row"><span class="xs b">' + esc(r.package_name) + '</span><span class="pill pill-ok">نشط</span></div>').join('');
    setTxt('notice-badge', notices.length); $('notice-badge').classList.toggle('hidden', !notices.length);
  }

  async function loadAdmin() {
    try {
      const r = await sb.rpc('admin_get_dashboard'); if (r.error) throw r.error;
      adminData = r.data; const st = adminData.stats || {};
      setTxt('ad-total', st.total_users || 0); setTxt('ad-sub', st.subscribed_users || 0); setTxt('ad-unsub', st.unsubscribed_users || 0);
      $('ad-panel-reqs').innerHTML = (adminData.requests || []).map((req) => {
        const btnR = req.receipt_path ? '<button type="button" data-rec="' + esc(req.receipt_path) + '" class="btn btn-dark btn-sm ad-rec">الوصل</button>' : '';
        const acts = req.status === 'pending' ? '<div class="grid2 mt4"><button type="button" data-id="' + req.id + '" data-a="approved" class="btn btn-ok btn-sm ad-act">موافقة</button><button type="button" data-id="' + req.id + '" data-a="rejected" class="btn btn-red btn-sm ad-act">رفض</button></div>' : '';
        return '<div class="glass p10 stack"><div class="row xs b"><span>' + esc(req.req_type) + ' • ' + esc(req.method) + '</span><span class="pill pill-warn">' + esc(req.status) + '</span></div><div class="xs">' + esc(req.phone) + ' — ' + fmt(req.amount) + '</div>' + btnR + acts + '</div>';
      }).join('');
      renderAdminUsers();
    } catch (e) { notify(e.message, true); }
  }

  function renderAdminUsers() {
    const q = ($('ad-search').value || '').trim().toLowerCase();
    const list = ((adminData && adminData.users) || []).filter((u) => !u.is_admin && (!q || (u.phone + ' ' + u.full_name).toLowerCase().includes(q)));
    $('ad-users-list').innerHTML = list.map((u) =>
      '<div class="glass p10 stack"><div class="row xs b"><span>' + esc(u.full_name) + ' (<span dir="ltr">' + esc(u.phone) + '</span>)</span><span>' + (u.active_robots ? 'مشترك' : 'غير مشترك') + '</span></div><div class="xs muted">الرصيد: ' + fmt(u.balance) + '</div><div class="grid2"><button type="button" data-uid="' + u.id + '" data-lbl="' + esc(u.phone) + '" class="btn btn-primary btn-sm ad-bal">شحن/خصم</button><button type="button" data-uid="' + u.id + '" data-ban="' + (!u.is_banned) + '" class="btn ' + (u.is_banned ? 'btn-ok' : 'btn-red') + ' btn-sm ad-ban">' + (u.is_banned ? 'فك الحظر' : 'حظر') + '</button></div></div>'
    ).join('');
  }

  function bind() {
    $('auth-tab-login').addEventListener('click', () => setMode('login'));
    $('auth-tab-reg').addEventListener('click', () => setMode('register'));
    $('auth-submit-btn').addEventListener('click', submitAuth);
    $('btn-eye').addEventListener('click', () => { hideBal = !hideBal; renderMe(); });
    $('btn-logout').addEventListener('click', async () => { await sb.auth.signOut(); $('view-app').classList.add('hidden'); $('view-auth').classList.remove('hidden'); });
    $('btn-notices').addEventListener('click', () => { $('notices-modal-list').innerHTML = notices.map((n) => '<div class="glass p10"><div class="xs b">' + esc(n.title) + '</div><div class="xs muted">' + esc(n.body) + '</div></div>').join('') || 'لا توجد إشعارات'; $('notices-modal').classList.remove('hidden'); });
    $('btn-top-admin').addEventListener('click', () => { openTab('admin'); loadAdmin(); });
    $('btn-acc-admin').addEventListener('click', () => { openTab('admin'); loadAdmin(); });
    $('ad-refresh').addEventListener('click', loadAdmin);
    $('ad-search').addEventListener('input', renderAdminUsers);
    $('w-btn-dep').addEventListener('click', () => setWalletType('deposit'));
    $('w-btn-wit').addEventListener('click', () => setWalletType('withdraw'));
    $('w-amount').addEventListener('input', () => setWalletType(wType));
    $('w-submit').addEventListener('click', submitWallet);
    $('btn-copy-sq').addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText('6192238639'); notify('تم النسخ'); });
    $('w-receipt').addEventListener('change', (e) => { receiptFile = e.target.files[0] || null; if (!receiptFile) return; const r = new FileReader(); r.onload = (ev) => { $('receipt-preview').src = ev.target.result; $('receipt-preview').classList.remove('hidden'); }; r.readAsDataURL(receiptFile); });
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
    document.querySelectorAll('[data-wallet]').forEach((b) => b.addEventListener('click', () => { openTab('wallet'); setWalletType(b.dataset.wallet); }));
    document.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => { payMethod = b.dataset.pay; $('pay-sq').className = 'btn ' + (payMethod === 'سوبر كي' ? 'btn-primary' : 'btn-dark'); $('pay-zc').className = 'btn ' + (payMethod === 'زين كاش' ? 'btn-primary' : 'btn-dark'); }));
    document.querySelectorAll('[data-adsec]').forEach((b) => b.addEventListener('click', () => { ['reqs','users','tools'].forEach((k) => { $('ad-sec-'+k).classList.toggle('active', k===b.dataset.adsec); $('ad-panel-'+k).classList.toggle('hidden', k!==b.dataset.adsec); }); }));
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
    $('packages-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) buyPkg(Number(b.dataset.id)); });
    $('ad-panel-reqs').addEventListener('click', async (e) => {
      const rec = e.target.closest('.ad-rec'); if (rec) { const u = await sb.storage.from('receipts').createSignedUrl(rec.dataset.rec, 300); if (u.data) { $('receipt-modal-img').src = u.data.signedUrl; $('receipt-modal').classList.remove('hidden'); } return; }
      const act = e.target.closest('.ad-act'); if (!act) return;
      const r = await sb.rpc('admin_handle_request', { p_req_id: act.dataset.id, p_action: act.dataset.a });
      if (r.error) return notify(r.error.message, true); notify('تم التحديث'); loadAdmin(); loadMe();
    });
    $('ad-users-list').addEventListener('click', async (e) => {
      const bal = e.target.closest('.ad-bal'); if (bal) { selUserId = bal.dataset.uid; setTxt('ad-bal-user', bal.dataset.lbl); $('ad-bal-modal').classList.remove('hidden'); return; }
      const ban = e.target.closest('.ad-ban'); if (!ban) return;
      const r = await sb.rpc('admin_toggle_ban', { p_user_id: ban.dataset.uid, p_banned: ban.dataset.ban === 'true' });
      if (r.error) return notify(r.error.message, true); notify('تم تحديث الحظر'); loadAdmin();
    });
    $('ad-bal-plus').addEventListener('click', async () => { const a = parseInt($('ad-bal-amt').value, 10); if (!a) return; const r = await sb.rpc('admin_adjust_balance', { p_user_id: selUserId, p_delta: a, p_reason: $('ad-bal-reason').value }); if (r.error) return notify(r.error.message, true); closeModal('ad-bal-modal'); notify('تم الشحن'); loadAdmin(); loadMe(); });
    $('ad-bal-minus').addEventListener('click', async () => { const a = parseInt($('ad-bal-amt').value, 10); if (!a) return; const r = await sb.rpc('admin_adjust_balance', { p_user_id: selUserId, p_delta: -a, p_reason: $('ad-bal-reason').value }); if (r.error) return notify(r.error.message, true); closeModal('ad-bal-modal'); notify('تم الخصم'); loadAdmin(); loadMe(); });
    $('ad-send-nt').addEventListener('click', async () => { const r = await sb.rpc('admin_send_notice', { p_title: $('ad-nt-title').value, p_body: $('ad-nt-body').value, p_target: $('ad-nt-target').value }); if (r.error) return notify(r.error.message, true); notify('تم الإرسال'); });
    $('ad-run-pay').addEventListener('click', async () => { const r = await sb.rpc('run_daily_payouts_baghdad'); if (r.error) return notify(r.error.message, true); notify('تم التوزيع: ' + r.data); loadAdmin(); loadMe(); });
  }

  (async function init() {
    bind();
    $('packages-grid').innerHTML = PACKAGES.map((p) => '<div class="glass p10 stack"><div class="xs b">' + p.name + '</div><div class="xs sky">' + fmt(p.price) + '</div><button type="button" data-id="' + p.id + '" class="btn btn-primary btn-sm">شراء</button></div>').join('');
    const bImg = $('banner-img'); if (bImg) bImg.onerror = () => { bImg.style.display = 'none'; $('banner-fallback').classList.remove('hidden'); };
    let rem = true;
    try { rem = localStorage.getItem('sov_rem') !== '0'; const ph = localStorage.getItem('sov_ph'); if (ph) $('auth-phone').value = ph; $('auth-remember').checked = rem; } catch {}
    if (makeClient(rem)) {
      try { const s = await sb.auth.getSession(); if (s.data && s.data.session) await onSession(s.data.session); } catch {}
    }
  })();
})();
