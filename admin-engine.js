let db;
let projects = {};
const DB_NAME = 'HMA_AdminOS_v1';
const STORE_NAME = 'projects';

const nextYear = new Date();
nextYear.setFullYear(nextYear.getFullYear() + 1);
document.getElementById('cExpiry').value = nextYear.toISOString().split('T')[0];

const request = indexedDB.open(DB_NAME, 1);
request.onupgradeneeded = (e) => {
  db = e.target.result;
  if (!db.objectStoreNames.contains(STORE_NAME)) {
    db.createObjectStore(STORE_NAME, { keyPath: 'id' });
  }
};
request.onsuccess = (e) => {
  db = e.target.result;
  loadProjects();
};

function loadProjects() {
  const tx = db.transaction(STORE_NAME, 'readonly');
  tx.objectStore(STORE_NAME).getAll().onsuccess = (e) => {
    projects = {};
    e.target.result.forEach((p) => (projects[p.id] = p));
    checkClientMode();
    renderProjects();
  };
}

function saveProject(rec) {
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(rec);
  tx.oncomplete = () => {
    projects[rec.id] = rec;
    renderProjects();
  };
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

  saveProject(rec);
  document.getElementById('cName').value = '';
  document.getElementById('cDomain').value = '';
  alert(`تم حفظ العقد بنجاح! كود متابعة العميل: ${id}`);
}

function updateProgress(id, delta) {
  const p = projects[id];
  if (!p) return;
  p.progress = Math.min(100, Math.max(0, p.progress + delta));
  p.updatedAt = Date.now();
  saveProject(p);
}

function deleteProject(id) {
  if (!confirm('هل تريد حذف هذا السجل نهائياً؟')) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).delete(id);
  tx.oncomplete = () => {
    delete projects[id];
    renderProjects();
  };
}

function getExpiryStatus(expiryDateStr) {
  if (!expiryDateStr) return { text: 'بدون تجديد', cls: 'bg-ok', urgent: false };
  const diffDays = Math.ceil((new Date(expiryDateStr) - new Date()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { text: `منتهي منذ ${Math.abs(diffDays)} يوم`, cls: 'bg-exp', urgent: true };
  if (diffDays <= 30) return { text: `يتجدد خلال ${diffDays} يوم`, cls: 'bg-warn', urgent: true };
  return { text: `نشط (متبقي ${diffDays} يوم)`, cls: 'bg-ok', urgent: false };
}

function sendWhatsAppUpdate(id) {
  const p = projects[id];
  if (!p || !p.phone) return alert('لا يوجد رقم هاتف مسجل لهذا العميل.');
  const portalUrl = `${window.location.origin}${window.location.pathname}?code=${p.id}`;
  const msg = `مرحباً ${p.name}،\nتحديث من شركة HMA للتجارة المحدودة بخصوص عقدكم (${p.service} - ${p.id}):\n` +
    `• نسبة الإنجاز الحالية: ${p.progress}%\n` +
    `• النطاق / المرجع: ${p.domain}\n` +
    `• التاريخ المجدول للتجديد/التسليم: ${p.expiry}\n` +
    `يمكنكم متابعة حالة المشروع مباشرة عبر بوابة العملاء:\n${portalUrl}`;
  window.open(`https://wa.me/${p.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`, '_blank');
}

function renderProjects() {
  const query = document.getElementById('searchBox').value.trim().toLowerCase();
  const all = Object.values(projects).sort((a, b) => b.updatedAt - a.updatedAt);

  document.getElementById('stTotal').innerText = all.length;
  document.getElementById('stActive').innerText = all.filter((p) => p.progress < 100).length;
  document.getElementById('stExpiring').innerText = all.filter((p) => getExpiryStatus(p.expiry).urgent).length;
  document.getElementById('stRevenue').innerText = all.reduce((sum, p) => sum + p.price, 0) + ' $';

  const filtered = all.filter(
    (p) =>
      p.name.toLowerCase().includes(query) ||
      p.id.toLowerCase().includes(query) ||
      p.domain.toLowerCase().includes(query)
  );

  const listEl = document.getElementById('projectsList');
  if (!filtered.length) {
    listEl.innerHTML = '<p style="color:var(--mut);font-size:0.85rem;">لا توجد عقود مطابقة حالياً.</p>';
    return;
  }

  listEl.innerHTML = filtered
    .map((p) => {
      const st = getExpiryStatus(p.expiry);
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
          <span>القيمة: <strong style="color:var(--gold)">${p.price} $</strong> | التاريخ: ${p.expiry || '-'}</span>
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

function checkClientMode() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (!code) return;

  const p = projects[code.toUpperCase()];
  document.getElementById('adminPanel').style.display = 'none';
  const portal = document.getElementById('clientPortal');
  portal.style.display = 'block';
  document.getElementById('subTitle').innerText = 'بوابة متابعة عقود ومشاريع العملاء — شركة HMA';

  if (!p) {
    portal.innerHTML = `<h2>كود المتابعة غير موجود محلياً</h2><p style="color:var(--mut)">يرجى التأكد من الرابط أو التواصل مع شركة HMA عبر Info@hmatrading-co.com</p>`;
    return;
  }

  const st = getExpiryStatus(p.expiry);
  portal.innerHTML = `
    <h2>ملف متابعة العقد: ${p.name} (${p.id})</h2>
    <p style="margin-bottom:8px;"><strong>الخدمة / القطاع:</strong> ${p.service}</p>
    <p style="margin-bottom:8px;"><strong>النطاق / المرجع:</strong> ${p.domain}</p>
    <p style="margin-bottom:8px;"><strong>حالة الاشتراك:</strong> <span class="badge ${st.cls}">${st.text}</span> (التاريخ: ${p.expiry})</p>
    <div class="prog-wrap"><div class="prog-bar" style="width:${p.progress}%"></div></div>
    <p style="color:var(--cyan);font-weight:bold;">نسبة الإنجاز الحالية: ${p.progress}%</p>
  `;
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(Object.values(projects), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `hma-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const list = JSON.parse(ev.target.result);
    list.forEach((item) => saveProject(item));
    alert('تم استعادة سجل العقود والمشاريع بنجاح!');
  };
  reader.readAsText(file);
}

