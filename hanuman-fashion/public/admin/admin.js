let currentProducts = [];

async function login() {
  const username = document.getElementById('user').value.trim();
  const password = document.getElementById('pass').value;
  if (!username || !password) return alert('Please enter username and password');

  try {
    const r = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const d = await r.json();
    if (!r.ok) return alert(d.error || 'Login failed');
    sessionStorage.hfToken = d.token;
    start();
  } catch (err) {
    alert('Server error during login: ' + err.message);
  }
}

function showForgot() {
  document.getElementById('login').querySelector('.box').classList.add('hidden');
  document.getElementById('forgot').classList.remove('hidden');
}

function showLogin() {
  document.getElementById('forgot').classList.add('hidden');
  document.getElementById('login').querySelector('.box').classList.remove('hidden');
}

async function forgotPassword() {
  const username = document.getElementById('fuser').value.trim();
  const recoveryPin = document.getElementById('pin').value.trim();
  const newPassword = document.getElementById('newpass').value;
  if (!username || !recoveryPin || !newPassword) return alert('All fields are required');

  try {
    const r = await fetch('/api/admin/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, recoveryPin, newPassword })
    });
    const d = await r.json();
    alert(d.message || d.error);
    if (r.ok) showLogin();
  } catch (err) {
    alert('Failed to reset password: ' + err.message);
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
