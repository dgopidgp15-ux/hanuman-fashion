let products = [], cart = JSON.parse(localStorage.getItem('hf_cart') || '[]'), category = 'all';
const WA = '917036373089';

async function load() {
  try {
    products = await fetch('/api/products').then(r => r.json());
    if (!Array.isArray(products)) products = [];
    render();
    updateCount();
    const waEl = document.getElementById('waFooter');
    if (waEl) waEl.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Hanuman Fashion, I need help with an order.');
  } catch (err) {
    console.error('Error fetching products:', err);
  }
}

function filter(c) {
  category = c;
  render();
  const shopEl = document.getElementById('shop');
  if (shopEl) shopEl.scrollIntoView({ behavior: 'smooth' });
}

function render() {
  let list = category === 'all' ? [...products] : products.filter(p => p.category === category);
  const sortEl = document.getElementById('sort');
  if (sortEl) {
    const s = sortEl.value;
    if (s === 'low') list.sort((a, b) => a.price - b.price);
    if (s === 'high') list.sort((a, b) => b.price - a.price);
  }

  const container = document.getElementById('products');
  if (!container) return;

  if (!list.length) {
    container.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:50px 20px;color:#777;">
      <h3>No products found in this category.</h3>
      <button class="btn" onclick="filter('all')">View All Products</button>
    </div>`;
    return;
  }

  container.innerHTML = list.map(p => {
    const imgSrc = p.image || 'https://placehold.co/400x500?text=Hanuman+Fashion';
    return `
      <article class="card">
        <div class="pic">
          <img src="${imgSrc}" loading="lazy" onerror="this.onerror=null;this.src='https://placehold.co/400x500?text=Hanuman+Fashion'" alt="${p.name}">
          ${p.discount ? `<span class="badge">${p.discount}% OFF</span>` : ''}
        </div>
        <div class="info">
          <h3>${p.name}</h3>
          <div>
            <span class="price">₹${p.price}</span>
            ${p.oldPrice && p.oldPrice > p.price ? `<span class="old">₹${p.oldPrice}</span>` : ''}
          </div>
          <button class="add" onclick="add('${p.id}')">Add to cart</button>
        </div>
      </article>
    `;
  }).join('');
}

function add(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const x = cart.find(x => x.id === id);
  if (x) x.qty++;
  else cart.push({ id, qty: 1 });
  save();
  openCart();
}

function save() {
  localStorage.setItem('hf_cart', JSON.stringify(cart));
  updateCount();
}

function updateCount() {
  const countEl = document.getElementById('cartCount');
  if (countEl) countEl.textContent = cart.reduce((a, x) => a + x.qty, 0);
}

function openCart() {
  const modal = document.getElementById('modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  let total = 0;
  const cartItemsEl = document.getElementById('cartItems');

  if (cart.length) {
    cartItemsEl.innerHTML = cart.map(x => {
      let p = products.find(y => y.id === x.id) || { name: 'Item', price: 0, image: '' };
      total += p.price * x.qty;
      const imgSrc = p.image || 'https://placehold.co/80x100?text=HF';
      return `
        <div class="cartline">
          <img src="${imgSrc}" onerror="this.onerror=null;this.src='https://placehold.co/80x100?text=HF'">
          <div style="flex:1;">
            <b>${p.name}</b><br>
            ₹${p.price} × ${x.qty}<br>
            <div class="qty" style="margin-top:6px;">
              <button onclick="change('${x.id}', -1)">−</button>
              <span style="display:inline-block;padding:0 8px;">${x.qty}</span>
              <button onclick="change('${x.id}', 1)">+</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } else {
    cartItemsEl.innerHTML = '<p style="color:#777;text-align:center;padding:30px 0;">Your cart is empty.</p>';
  }

  document.getElementById('total').textContent = '₹' + total;
}

function closeCart() {
  const modal = document.getElementById('modal');
  if (modal) modal.classList.add('hidden');
}

function change(id, n) {
  let x = cart.find(x => x.id === id);
  if (!x) return;
  x.qty += n;
  if (x.qty <= 0) cart = cart.filter(x => x.id !== id);
  save();
  openCart();
}

function whatsappCart() {
  if (!cart.length) return;
  let lines = cart.map(x => {
    let p = products.find(y => y.id === x.id) || { name: 'Item', price: 0 };
    return `${p.name} x${x.qty} - ₹${p.price * x.qty}`;
  }).join('\n');
  location.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello Hanuman Fashion! I want to order:\n' + lines);
}

async function checkout() {
  if (!cart.length) return alert('Cart is empty');
  let total = cart.reduce((s, x) => s + (products.find(p => p.id === x.id)?.price || 0) * x.qty, 0);
  let name = prompt('Customer name:');
  if (!name) return;
  let phone = prompt('WhatsApp / mobile number:');
  if (!phone) return;

  try {
    let order = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer: { name, phone }, items: cart, total })
    }).then(r => r.json());

    let pay = await fetch('/api/payment/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: total, receipt: order.id })
    }).then(r => r.json());

    if (pay.demo) {
      alert('Order ' + order.id + ' created! Taking you to WhatsApp to complete details.');
      whatsappCart();
    } else {
      alert('Razorpay order created: ' + pay.order.id);
    }
  } catch (err) {
    alert('Checkout failed: ' + err.message);
  }
}

load();
