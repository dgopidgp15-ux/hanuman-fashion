let currentProducts = [];

function showMsg(id, text, type = 'error') {
  const el = document.getElementById(id);
  if (!el) return;
  if (!text) {
    el.className = 'msg hidden';
    el.textContent = '';
    return;
  }
  el.className = 'msg ' + type;
  el.textContent = text;
}

function togglePw(id, btn) {
  const input = document.getElementById(id);
  if (!input) return;
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  if (btn) btn.textContent = showing ? 'Show' : 'Hide';
}

async function login() {
  const username = document.getElementById('user').value.trim();
  const password = document.getElementById('pass').value;
  showMsg('loginMsg', '');
  if (!username || !password) return showMsg('loginMsg', 'Please enter username and password.');

  try {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const d = await r.json();
    if (!r.ok) return showMsg('loginMsg', d.error || 'Login failed.');
    sessionStorage.hfToken = d.token;
    start();
  } catch (err) {
    showMsg('loginMsg', 'Server error during login: ' + err.message);
  }
}

function showForgot() {
  const currentUser = document.getElementById('user').value.trim();
  const fuser = document.getElementById('fuser');
  if (currentUser && !fuser.value.trim()) fuser.value = currentUser;
  document.getElementById('pin').value = '';
  document.getElementById('newpass').value = '';
  document.getElementById('confirmpass').value = '';
  showMsg('forgotMsg', '');
  showMsg('loginMsg', '');
  document.getElementById('loginBox').classList.add('hidden');
  document.getElementById('forgot').classList.remove('hidden');
}

function showLogin() {
  showMsg('forgotMsg', '');
  document.getElementById('forgot').classList.add('hidden');
  document.getElementById('loginBox').classList.remove('hidden');
}

async function forgotPassword() {
  const username = document.getElementById('fuser').value.trim();
  const recoveryPin = document.getElementById('pin').value.replace(/[\s-]+/g, '');
  const newPassword = document.getElementById('newpass').value;
  const confirmPassword = document.getElementById('confirmpass').value;
  showMsg('forgotMsg', '');

  if (!username || !recoveryPin || !newPassword || !confirmPassword) {
    return showMsg('forgotMsg', 'All fields are required.');
  }
  if (newPassword.length < 6) {
    return showMsg('forgotMsg', 'New password must be at least 6 characters.');
  }
  if (newPassword !== confirmPassword) {
    return showMsg('forgotMsg', 'New password and confirm password do not match.');
  }

  try {
    const r = await fetch('/api/admin/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, recoveryPin, newPassword })
    });
    const d = await r.json();
    if (!r.ok) return showMsg('forgotMsg', d.error || 'Could not reset password.');
    document.getElementById('user').value = username;
    document.getElementById('pass').value = '';
    showLogin();
    showMsg('loginMsg', d.message || 'Password reset successfully.', 'success');
  } catch (err) {
    showMsg('forgotMsg', 'Failed to reset password: ' + err.message);
  }
}

function toggleSecurity(forceOpen) {
  const panel = document.getElementById('securityPanel');
  const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !shouldOpen);
  if (shouldOpen) {
    showMsg('secMsg', '');
    document.getElementById('curPass').value = '';
    document.getElementById('secNewPass').value = '';
    document.getElementById('secConfirmPass').value = '';
    document.getElementById('secNewPin').value = '';
    panel.scrollIntoView({ behavior: 'smooth' });
  }
}

async function saveSecurity() {
  const currentPassword = document.getElementById('curPass').value;
  const newPassword = document.getElementById('secNewPass').value;
  const confirmPassword = document.getElementById('secConfirmPass').value;
  const newRecoveryPin = document.getElementById('secNewPin').value.replace(/[\s-]+/g, '');
  showMsg('secMsg', '');

  if (!currentPassword) return showMsg('secMsg', 'Please enter your current password.');
  if (!newPassword && !newRecoveryPin) {
    return showMsg('secMsg', 'Enter a new password or a new recovery PIN to update.');
  }
  if (newPassword && newPassword.length < 6) {
    return showMsg('secMsg', 'New password must be at least 6 characters.');
  }
  if (newPassword && newPassword !== confirmPassword) {
    return showMsg('secMsg', 'New password and confirm password do not match.');
  }
  if (newRecoveryPin && newRecoveryPin.length < 4) {
    return showMsg('secMsg', 'Recovery PIN must be at least 4 characters.');
  }

  const btn = document.getElementById('secSaveBtn');
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    const r = await fetch('/api/admin/change-credentials', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ currentPassword, newPassword, newRecoveryPin })
    });
    const d = await r.json();
    if (r.status === 401) {
      alert('Session expired. Please log in again.');
      logout();
      return;
    }
    if (!r.ok) return showMsg('secMsg', d.error || 'Update failed.');
    document.getElementById('curPass').value = '';
    document.getElementById('secNewPass').value = '';
    document.getElementById('secConfirmPass').value = '';
    document.getElementById('secNewPin').value = '';
    showMsg('secMsg', d.message || 'Security settings updated.', 'success');
  } catch (err) {
    showMsg('secMsg', 'Network error: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

function logout() {
  sessionStorage.removeItem('hfToken');
  location.reload();
}

function auth() {
  return {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + (sessionStorage.hfToken || '')
  };
}

function start() {
  document.getElementById('login').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  load();
}

async function load() {
  try {
    const ps = await fetch('/api/products').then(r => r.json());
    currentProducts = ps || [];

    let os = [];
    try {
      const ordersRes = await fetch('/api/orders', { headers: { Authorization: 'Bearer ' + sessionStorage.hfToken } });
      if (ordersRes.ok) os = await ordersRes.json();
    } catch (_) {}
    if (!Array.isArray(os)) os = [];

    document.getElementById('count').textContent = currentProducts.length;
    document.getElementById('orders').textContent = os.length;

    renderProductRows(currentProducts);

    document.getElementById('orderRows').innerHTML = os.length
      ? os.slice(0, 10).map(o => `
        <div class="order">
          <b>${o.id}</b> — ${escapeHtml(o.customer?.name || 'Customer')} (${escapeHtml(o.customer?.phone || '')}) — ₹${o.total} — <span style="color:#0284c7;font-weight:600;">${escapeHtml(o.status || 'Pending')}</span>
        </div>
      `).join('')
      : '<p style="color:#887;padding:12px;">No orders recorded yet.</p>';
  } catch (err) {
    console.error('Error loading dashboard:', err);
  }
}

function renderProductRows(products) {
  const tbody = document.getElementById('rows');
  if (!products.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:#887;">No products yet. Click "+ Add New Product" above to create one!</td></tr>';
    return;
  }

  tbody.innerHTML = products.map(p => {
    const stockClass = p.stock > 10 ? 'stock-in' : (p.stock > 0 ? 'stock-low' : 'stock-out');
    const stockLabel = p.stock > 0 ? `${p.stock} in stock` : 'Out of stock';
    const imgSrc = p.image || 'https://placehold.co/100x100?text=No+Image';

    return `
      <tr>
        <td>
          <img class="prod-thumb" src="${escapeHtml(imgSrc)}" onerror="this.onerror=null;this.src='https://placehold.co/100x100?text=No+Image'" alt="${escapeHtml(p.name)}">
        </td>
        <td>
          <div class="prod-title">${escapeHtml(p.name)}</div>
          <div class="prod-id">ID: ${p.id}</div>
          ${p.sizes && p.sizes.length ? `<small style="color:#666;">Sizes: ${escapeHtml(p.sizes.join(', '))}</small>` : ''}
        </td>
        <td>${escapeHtml(p.category || 'General')}</td>
        <td>
          <b>₹${p.price}</b>
          ${p.oldPrice && p.oldPrice > p.price ? `<span style="text-decoration:line-through;color:#999;font-size:12px;margin-left:4px;">₹${p.oldPrice}</span>` : ''}
          ${p.discount ? `<span style="color:#16a34a;font-size:12px;display:block;">${p.discount}% OFF</span>` : ''}
        </td>
        <td>
          <span class="badge-stock ${stockClass}">${stockLabel}</span>
        </td>
        <td>
          <button onclick="editById('${p.id}')">Edit</button>
          <button class="btn-del" onclick="removeP('${p.id}')">Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

function showForm() {
  document.getElementById('form').classList.remove('hidden');
  document.getElementById('formTitle').textContent = 'Add New Product';
  document.getElementById('pid').value = '';
  document.getElementById('name').value = '';
  document.getElementById('category').value = '';
  document.getElementById('sizes').value = 'S, M, L, XL';
  document.getElementById('price').value = '';
  document.getElementById('oldPrice').value = '';
  document.getElementById('discount').value = '';
  document.getElementById('stock').value = '15';
  document.getElementById('image').value = '';
  document.getElementById('imageFileInput').value = '';
  document.getElementById('uploadStatus').textContent = '';
  updateImagePreview('');
  document.getElementById('form').scrollIntoView({ behavior: 'smooth' });
}

function hideForm() {
  document.getElementById('form').classList.add('hidden');
}

function editById(id) {
  const p = currentProducts.find(x => x.id === id);
  if (!p) return;
  showForm();
  document.getElementById('formTitle').textContent = 'Edit Product: ' + p.name;
  document.getElementById('pid').value = p.id;
  document.getElementById('name').value = p.name || '';
  document.getElementById('category').value = p.category || '';
  document.getElementById('sizes').value = (p.sizes || []).join(', ');
  document.getElementById('price').value = p.price || '';
  document.getElementById('oldPrice').value = p.oldPrice || '';
  document.getElementById('discount').value = p.discount || '';
  document.getElementById('stock').value = p.stock !== undefined ? p.stock : 10;
  document.getElementById('image').value = p.image || '';
  updateImagePreview(p.image || '');
}

function updateImagePreview(url) {
  const img = document.getElementById('imagePreview');
  const placeholder = document.getElementById('previewPlaceholder');
  if (url && url.trim()) {
    img.src = url.trim();
    img.style.display = 'block';
    placeholder.style.display = 'none';
  } else {
    img.removeAttribute('src');
    img.style.display = 'none';
    placeholder.style.display = 'block';
    placeholder.textContent = 'No image selected';
  }
}

function onPreviewError() {
  const img = document.getElementById('imagePreview');
  const placeholder = document.getElementById('previewPlaceholder');
  img.style.display = 'none';
  placeholder.style.display = 'block';
  placeholder.textContent = 'Image failed to load';
}

function autoCalcDiscount() {
  const price = parseFloat(document.getElementById('price').value) || 0;
  const oldPrice = parseFloat(document.getElementById('oldPrice').value) || 0;
  if (oldPrice > price && price > 0) {
    const disc = Math.round(((oldPrice - price) / oldPrice) * 100);
    document.getElementById('discount').value = disc;
  }
}

async function uploadImageFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const statusEl = document.getElementById('uploadStatus');
  statusEl.className = 'upload-status loading';
  statusEl.textContent = '⏳ Uploading ' + file.name + '...';

  const reader = new FileReader();
  reader.onload = async function(e) {
    const dataUrl = e.target.result;
    // Show preview immediately from local data URL
    updateImagePreview(dataUrl);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: auth(),
        body: JSON.stringify({ filename: file.name, data: dataUrl })
      });
      const data = await res.json();
      if (!res.ok) {
        statusEl.className = 'upload-status error';
        statusEl.textContent = '❌ Upload failed: ' + (data.error || 'Server error');
        return;
      }

      document.getElementById('image').value = data.url;
      updateImagePreview(data.url);
      statusEl.className = 'upload-status success';
      statusEl.textContent = '✓ Uploaded successfully!';
    } catch (err) {
      statusEl.className = 'upload-status error';
      statusEl.textContent = '❌ Upload error: ' + err.message;
    }
  };
  reader.readAsDataURL(file);
}

async function saveProduct() {
  const id = document.getElementById('pid').value.trim();
  const name = document.getElementById('name').value.trim();
  const category = document.getElementById('category').value.trim() || 'General';
  const price = parseFloat(document.getElementById('price').value);
  const oldPrice = parseFloat(document.getElementById('oldPrice').value) || price;
  const discount = parseFloat(document.getElementById('discount').value) || 0;
  const stock = parseInt(document.getElementById('stock').value, 10);
  const image = document.getElementById('image').value.trim();
  const sizesRaw = document.getElementById('sizes').value.trim();
  const sizes = sizesRaw ? sizesRaw.split(',').map(s => s.trim()).filter(Boolean) : ['Free Size'];

  if (!name) return alert('Please enter product name');
  if (isNaN(price) || price <= 0) return alert('Please enter a valid price');
  if (isNaN(stock) || stock < 0) return alert('Please enter valid stock quantity');
  if (!image) return alert('Please upload an image or provide an image URL');

  const productData = {
    name,
    category,
    price,
    oldPrice,
    discount,
    stock,
    image,
    sizes
  };

  const saveBtn = document.getElementById('saveBtn');
  const prevBtnText = saveBtn.textContent;
  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  try {
    const url = id ? `/api/products/${id}` : '/api/products';
    const method = id ? 'PUT' : 'POST';

    const r = await fetch(url, {
      method,
      headers: auth(),
      body: JSON.stringify(productData)
    });

    if (r.status === 401) {
      alert('Session expired. Please log in again.');
      logout();
      return;
    }

    if (!r.ok) {
      const err = await r.json();
      alert('Failed to save product: ' + (err.error || 'Unknown error'));
      return;
    }

    hideForm();
    await load();
  } catch (err) {
    alert('Network error while saving product: ' + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = prevBtnText;
  }
}

async function removeP(id) {
  if (!confirm('Are you sure you want to delete this product?')) return;
  try {
    const res = await fetch('/api/products/' + id, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + sessionStorage.hfToken }
    });
    if (!res.ok) {
      alert('Failed to delete product');
      return;
    }
    load();
  } catch (err) {
    alert('Error deleting product: ' + err.message);
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

if (sessionStorage.hfToken) {
  start();
}
