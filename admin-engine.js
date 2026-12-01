// 1. إعدادات السحابة والحماية
const CLOUD_URL = 'https://script.google.com/macros/s/AKfycbxXpXt0ROBzxczKxsg1a3aCKVrzO5i7kL4gvd4w8S3XiF8sLgKLPSU9VpMXfbyqI6BDUQ/exec';
const ADMIN_PIN = '2026';

let db;
let projects = {};
const DB_NAME = 'HMA_AdminOS_v2';
const STORE_NAME = 'projects';

const nextYear = new Date();
nextYear.setFullYear(nextYear.getFullYear() + 1);
document.getElementById('cExpiry').value = nextYear.toISOString().split('T')[0];

const urlParams = new URLSearchParams(window.location.search);
const clientCode = urlParams.get('code');

if (clientCode) {
  document.getElementById('pinLockBox').style.display = 'none';
  openClientPortal(clientCode);
} else if (sessionStorage.getItem('hma_unlocked') === '1') {
  unlockAdminUI();
}

function verifyPin() {
  const val = document.getElementById('pinInput').value.trim();
  if (val === ADMIN_PIN) {
    sessionStorage.setItem('hma_unlocked', '1');
    unlockAdminUI();
  } else {
    alert('رمز الدخول غير صحيح!');
    document.getElementById('pinInput').value = '';
  }
}

function lockAdmin() {
  sessionStorage.removeItem('hma_unlocked');
  location.reload();
}

function unlockAdminUI() {
  document.getElementById('pinLockBox').style.display = 'none';
  document.getElementById('adminPanel').style.display = 'block';
  initLocalDB();
}

function initLocalDB() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = (e) => {
    db = e.target.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      db.createObjectStore(STORE_NAME, { keyPath: 'id' });
    }
  };
  request.onsuccess = (e) => {
    db = e.target.result;
    loadLocalProjects(() => syncFromCloud());
  };
}

function loadLocalProjects(callback) {
  const tx = db.transaction(STORE_NAME, 'readonly');
  tx.objectStore(STORE_NAME).getAll().onsuccess = (e) => {
    projects = {};
    e.target.result.forEach((p) => (projects[p.id] = p));
    renderProjects();
    if (callback) callback();
  };
}

function saveToLocal(rec) {
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(rec);
}

async function syncFromCloud() {
  const badge = document.getElementById('syncBadge');
  badge.innerText = '● جاري المزامنة مع السحابة...';
  try {
    const res = await fetch(CLOUD_URL);
    const data = await res.json();
    if (data.status === 'ok' && Array.isArray(data.projects)) {
      projects = {};
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      data.projects.forEach((p) => {
        p.price = Number(p.price) || 0;
        p.progress = Number(p.progress) || 0;
        projects[p.id] = p;
        store.put(p);
      });
      renderProjects();
      badge.innerText = '● متصل بالسحابة و IndexedDB (متزامن بالكامل)';
    }
  } catch (err) {
    badge.innerText = '● وضع العمل دون اتصال (محفوظ محلياً في IndexedDB)';
  }
}

async function pushToCloud(payload) {
  try {
    await fetch(CLOUD_URL, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    document.getElementById('syncBadge').innerText = '● تم الحفظ والمزامنة السحابية بنجاح';
  } catch (err) {
    document.getElementById('syncBadge').innerText = '● حُفظ محلياً (ستتم المزامنة عند توفر الشبكة)';
  }
}

function addProject() {
  const name = document.getElementById('cName').value.trim();
  if (!name) return alert('يرجى إدخال اسم العميل أو الجهة.');

  const id = 'HMA-' + Math.floor(1000 + Math.random() * 9000);
  const rec = {
    id,
    name,
    phone: document.getElementById('cPhone').value.trim(),
    service: document.getElementById('cService').value,
    domain: document.getElementById('cDomain').value.trim() || 'قيد التحديد',
    price: Number(document.getElementById('cPrice').value) || 0,
    progress: Math.min(100, Math.max(0, Number(document.getElementById('cProgress').value) || 0)),
    expiry: document.getElementById('cExpiry').value,
    updatedAt: Date.now()
  };

  projects[rec.id] = rec;
  saveToLocal(rec);
  renderProjects();
  pushToCloud({ action: 'save', project: rec });

  document.getElementById('cName').value = '';
  document.getElementById('cDomain').value = '';
  alert(`تم حفظ العقد ومزامنته! كود متابعة العميل: ${id}`);
}

function updateProgress(id, delta) {
  const p = projects[id];
  if (!p) return;
  p.progress = Math.min(100, Math.max(0, Number(p.progress) + delta));
  p.updatedAt = Date.now();
  saveToLocal(p);
  renderProjects();
  pushToCloud({ action: 'save', project: p });
}

function deleteProject(id) {
  if (!confirm('هل تريد حذف هذا السجل نهائياً من اللوحة والسحابة؟')) return;
  delete projects[id];
  if (db) {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
  }
  renderProjects();
  pushToCloud({ action: 'delete', id });
}

function getExpiryStatus(expiryDateStr) {
  if (!expiryDateStr) return { text: 'بدون تجديد', cls: 'bg-ok', urgent: false };
  const cleanDate = String(expiryDateStr).split('T')[0];
  const diffDays = Math.ceil((new Date(cleanDate) - new Date()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { text: `منتهي منذ ${Math.abs(diffDays)} يوم`, cls: 'bg-exp', urgent: true };
  if (diffDays <= 30) return { text: `يتجدد خلال ${diffDays} يوم`, cls: 'bg-warn', urgent: true };
  return { text: `نشط (متبقي ${diffDays} يوم)`, cls: 'bg-ok', urgent: false };
}

function sendWhatsAppUpdate(id) {
  const p = projects[id];
  if (!p || !p.phone) return alert('لا يوجد رقم هاتف مسجل لهذا العميل.');
  const portalUrl = `${window.location.origin}${window.location.pathname}?code=${p.id}`;
  const cleanDate = String(p.expiry).split('T')[0];
  const msg = `مرحباً ${p.name}،\nتحديث من شركة HMA للتجارة المحدودة بخصوص عقدكم (${p.service} - ${p.id}):\n` +
    `• نسبة الإنجاز الحالية: ${p.progress}%\n` +
    `• النطاق / المرجع: ${p.domain}\n` +
    `• التاريخ المجدول للتجديد/التسليم: ${cleanDate}\n` +
    `يمكنكم متابعة حالة المشروع مباشرة عبر بوابة العملاء:\n${portalUrl}`;
  window.open(`https://wa.me/${String(p.phone).replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`, '_blank');
}

function renderProjects() {
  const query = document.getElementById('searchBox').value.trim().toLowerCase();
  const all = Object.values(projects).sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));

  document.getElementById('stTotal').innerText = all.length;
  document.getElementById('stActive').innerText = all.filter((p) => Number(p.progress) < 100).length;
  document.getElementById('stExpiring').innerText = all.filter((p) => getExpiryStatus(p.expiry).urgent).length;
  document.getElementById('stRevenue').innerText = all.reduce((sum, p) => sum + Number(p.price), 0) + ' $';

  const filtered = all.filter(
    (p) =>
      String(p.name).toLowerCase().includes(query) ||
      String(p.id).toLowerCase().includes(query) ||
      String(p.domain).toLowerCase().includes(query)
  );

  const listEl = document.getElementById('projectsList');
  if (!filtered.length) {
    listEl.innerHTML = '<p style="color:var(--mut);font-size:0.85rem;">لا توجد عقود مطابقة حالياً.</p>';
    return;
  }

  listEl.innerHTML = filtered
    .map((p) => {
      const st = getExpiryStatus(p.expiry);
      const cleanDate = String(p.expiry || '-').split('T')[0];
      return `
      <div class="proj-item">
        <div class="proj-top">
          <div>
            <strong>${p.name}</strong> <span style="color:var(--gold);font-size:0.82rem;font-weight:bold;">(${p.id})</span>
            <div style="font-size:0.82rem;color:var(--mut);">${p.service} | المرجع: <span style="color:var(--txt)">${p.domain}</span></div>
          </div>
          <span class="badge ${st.cls}">${st.text}</span>
        </div>

        <div class="prog-wrap"><div class="prog-bar" style="width:${p.progress}%"></div></div>
        <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--mut);">
          <span>الإنجاز: <strong style="color:var(--cyan)">${p.progress}%</strong></span>
          <span>القيمة: <strong style="color:var(--gold)">${p.price} $</strong> | التاريخ: ${cleanDate}</span>
        </div>

        <div class="proj-actions">
          <button type="button" class="btn-sm btn-out" onclick="updateProgress('${p.id}', 25)">+25% إنجاز</button>
          <button type="button" class="btn-sm btn-gold" onclick="sendWhatsAppUpdate('${p.id}')">إرسال تحديث للعميل (واتساب)</button>
          <button type="button" class="btn-sm btn-red" onclick="deleteProject('${p.id}')">حذف</button>
        </div>
      </div>`;
    })
    .join('');
}

async function openClientPortal(code) {
  const portal = document.getElementById('clientPortal');
  const badge = document.getElementById('syncBadge');
  portal.style.display = 'block';
  document.getElementById('subTitle').innerText = 'بوابة متابعة عقود ومشاريع العملاء — شركة HMA';
  badge.innerText = '● بوابة العملاء المباشرة';
  portal.innerHTML = '<p style="text-align:center;color:var(--cyan);">جاري جلب بيانات العقد من خوادم شركة HMA...</p>';

  try {
    const res = await fetch(`${CLOUD_URL}?code=${encodeURIComponent(code)}`);
    const data = await res.json();
    const p = data.project;

    if (!p) {
      portal.innerHTML = `<h2>كود المتابعة غير موجود (${code})</h2><p style="color:var(--mut)">يرجى التأكد من الرابط أو التواصل مع شركة HMA عبر Info@hmatrading-co.com</p>`;
      return;
    }

    const st = getExpiryStatus(p.expiry);
    const cleanDate = String(p.expiry || '-').split('T')[0];
    portal.innerHTML = `
      <h2>ملف متابعة العقد: ${p.name} (${p.id})</h2>
      <p style="margin-bottom:8px;"><strong>الخدمة / القطاع:</strong> ${p.service}</p>
      <p style="margin-bottom:8px;"><strong>النطاق / المرجع:</strong> ${p.domain}</p>
      <p style="margin-bottom:8px;"><strong>حالة الاشتراك:</strong> <span class="badge ${st.cls}">${st.text}</span> (التاريخ: ${cleanDate})</p>
      <div class="prog-wrap"><div class="prog-bar" style="width:${p.progress}%"></div></div>
      <p style="color:var(--cyan);font-weight:bold;margin-top:6px;">نسبة الإنجاز الحالية: ${p.progress}%</p>
    `;
  } catch (err) {
    portal.innerHTML = `<h2>تعذر الاتصال بالسحابة حالياً</h2><p style="color:var(--mut)">يرجى التحقق من اتصال الإنترنت وإعادة تحديث الصفحة.</p>`;
  }
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(Object.values(projects), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `hma-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}
