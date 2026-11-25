import { ProjectItem } from '../types';

export const STARTER_PROJECTS: ProjectItem[] = [
  {
    id: 'monograph-studio',
    title: 'Aethel — Architectural Portfolio',
    slug: 'aethel-architectural-portfolio',
    summary:
      'Editorial studio showcase with discipline filter, project index table, and expandable case-study panel. Built in zero-dependency HTML, CSS, and JavaScript.',
    category: 'Portfolio',
    priceCents: 0,
    stackLabel: 'HTML · CSS · Vanilla JS',
    coverImage: '/src/assets/images/showcase_architecture_editorial_1795321335904.jpg',
    ownerId: 'studio-draftline',
    authorName: 'Draftline Studio',
    licenseType: 'Personal Use',
    createdAtMs: 1763500000000,
    updatedAtMs: 1763500000000,
    isStarterTemplate: true,
    htmlCode: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Aethel Architecture — Selected Works</title>
</head>
<body>
  <header class="topbar">
    <a href="#" class="brand">AETHEL</a>
    <nav class="nav">
      <a href="#works">Works</a>
      <a href="#practice">Practice</a>
      <a href="#contact">Contact</a>
    </nav>
  </header>

  <main class="container">
    <section class="hero">
      <p class="eyebrow">Copenhagen &amp; Zurich · Est. 2019</p>
      <h1>Quiet timber and concrete structures built for northern light.</h1>
      <p class="lead">
        Aethel is an architectural practice focused on residential cabins, civic pavilions, and adaptive reuse.
      </p>
    </section>

    <section id="works" class="works-section">
      <div class="section-head">
        <h2>Selected Works</h2>
        <div class="filters" role="tablist" aria-label="Filter projects">
          <button class="filter-btn active" data-filter="all">All</button>
          <button class="filter-btn" data-filter="Residential">Residential</button>
          <button class="filter-btn" data-filter="Civic">Civic</button>
          <button class="filter-btn" data-filter="Interior">Interior</button>
        </div>
      </div>

      <div class="project-grid" id="projectGrid">
        <article class="card" data-category="Residential">
          <div class="card-meta">01 · Residential · Oslo, 2025</div>
          <h3>Nordic Timber House</h3>
          <p>Cross-laminated spruce residence anchored on coastal granite with passive solar glazing.</p>
          <button class="inspect-btn" data-project="Nordic Timber House" data-area="240 m²" data-year="2025">View dossier</button>
        </article>

        <article class="card" data-category="Civic">
          <div class="card-meta">02 · Civic · London, 2024</div>
          <h3>The Daylight Atrium</h3>
          <p>Public reading hall framed by cast aluminum louvers and a central acoustic courtyard.</p>
          <button class="inspect-btn" data-project="The Daylight Atrium" data-area="1,120 m²" data-year="2024">View dossier</button>
        </article>

        <article class="card" data-category="Residential">
          <div class="card-meta">03 · Residential · Cornwall, 2024</div>
          <h3>Coastal Monolith Cabin</h3>
          <p>Charred cedar cliffside studio cantilevered above Atlantic tidal rock formations.</p>
          <button class="inspect-btn" data-project="Coastal Monolith Cabin" data-area="92 m²" data-year="2024">View dossier</button>
        </article>

        <article class="card" data-category="Interior">
          <div class="card-meta">04 · Interior · Zurich, 2025</div>
          <h3>Studio 11 Workroom</h3>
          <p>Minimalist industrial loft conversion using brushed steel worktables and lime plaster.</p>
          <button class="inspect-btn" data-project="Studio 11 Workroom" data-area="380 m²" data-year="2025">View dossier</button>
        </article>
      </div>
    </section>

    <aside id="dossierPanel" class="dossier hidden" aria-live="polite">
      <div class="dossier-inner">
        <div>
          <span class="dossier-label">Project Specification</span>
          <h3 id="dossierTitle">Project Name</h3>
          <p id="dossierSpecs" class="dossier-specs"></p>
        </div>
        <button id="closeDossier" class="close-btn">Close</button>
      </div>
    </aside>

    <section id="practice" class="practice">
      <h2>Practice Principles</h2>
      <div class="principles">
        <div>
          <strong>01. Material Honesty</strong>
          <p>Unpainted structural timber, local stone, and low-clinker concrete left to weather naturally.</p>
        </div>
        <div>
          <strong>02. Daylight First</strong>
          <p>Every floorplan begins with winter sun angles and cross-ventilation paths.</p>
        </div>
        <div>
          <strong>03. Endurance</strong>
          <p>Detailing engineered for 80-year maintenance cycles rather than seasonal trends.</p>
        </div>
      </div>
    </section>
  </main>

  <footer id="contact" class="footer">
    <span>Aethel Architects</span>
    <span>studio@aethel-example.com</span>
  </footer>
</body>
</html>`,
    cssCode: `:root {
  --bg: #f6f5f1;
  --surface: #ffffff;
  --text: #141413;
  --muted: #666560;
  --border: #e1dfd7;
  --accent: #1d4ed8;
}

* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.55;
}

.topbar {
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--border);
}

.brand {
  font-weight: 700;
  letter-spacing: 0.08em;
  text-decoration: none;
  color: var(--text);
}

.nav { display: flex; gap: 24px; }
.nav a {
  text-decoration: none;
  color: var(--muted);
  font-size: 14px;
}
.nav a:hover { color: var(--text); }

.container { max-width: 1120px; margin: 0 auto; padding: 56px 28px; }
.eyebrow { font-size: 13px; color: var(--muted); margin: 0 0 12px; }
.hero h1 {
  font-size: clamp(2rem, 4.5vw, 3.4rem);
  line-height: 1.08;
  letter-spacing: -0.03em;
  max-width: 780px;
  margin: 0 0 18px;
}
.lead { max-width: 560px; color: var(--muted); font-size: 17px; margin: 0; }

.works-section { margin-top: 64px; }
.section-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}
.section-head h2 { margin: 0; font-size: 20px; }

.filters { display: flex; gap: 8px; }
.filter-btn {
  border: 1px solid var(--border);
  background: transparent;
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
  color: var(--muted);
}
.filter-btn.active {
  background: var(--text);
  color: #fff;
  border-color: var(--text);
}

.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 20px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.card-meta { font-size: 12px; color: var(--muted); }
.card h3 { margin: 0; font-size: 18px; }
.card p { margin: 0; font-size: 14px; color: var(--muted); flex: 1; }
.inspect-btn {
  align-self: flex-start;
  margin-top: 8px;
  background: none;
  border: none;
  padding: 0;
  color: var(--accent);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}

.dossier {
  margin-top: 24px;
  background: var(--surface);
  border: 1px solid var(--text);
  border-radius: 10px;
  padding: 20px 24px;
}
.dossier.hidden { display: none; }
.dossier-inner { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.dossier-label { font-size: 12px; color: var(--muted); }
.dossier h3 { margin: 4px 0; }
.dossier-specs { margin: 0; font-size: 14px; color: var(--muted); }
.close-btn {
  border: 1px solid var(--border);
  background: var(--bg);
  padding: 8px 14px;
  border-radius: 6px;
  cursor: pointer;
}

.practice { margin-top: 72px; padding-top: 40px; border-top: 1px solid var(--border); }
.principles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 24px;
  margin-top: 20px;
}
.principles p { font-size: 14px; color: var(--muted); margin: 8px 0 0; }

.footer {
  max-width: 1120px;
  margin: 40px auto 0;
  padding: 24px 28px 40px;
  border-top: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  color: var(--muted);
}`,
    jsCode: `document.querySelectorAll('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const filter = btn.getAttribute('data-filter');
    document.querySelectorAll('.card').forEach((card) => {
      const cat = card.getAttribute('data-category');
      card.style.display = filter === 'all' || cat === filter ? 'flex' : 'none';
    });
  });
});

const dossier = document.getElementById('dossierPanel');
const dossierTitle = document.getElementById('dossierTitle');
const dossierSpecs = document.getElementById('dossierSpecs');

document.querySelectorAll('.inspect-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    dossierTitle.textContent = btn.getAttribute('data-project');
    dossierSpecs.textContent = 'Gross Floor Area: ' + btn.getAttribute('data-area') + ' · Completed ' + btn.getAttribute('data-year');
    dossier.classList.remove('hidden');
  });
});

document.getElementById('closeDossier')?.addEventListener('click', () => {
  dossier.classList.add('hidden');
});`,
  },
  {
    id: 'kanso-storefront',
    title: 'Nordic Home — Furniture Storefront',
    slug: 'nordic-home-furniture-storefront',
    summary:
      'Minimalist furniture catalog storefront with room filtering, live shopping bag drawer, quantity steppers, and subtotal calculation.',
    category: 'Storefront',
    priceCents: 2900,
    stackLabel: 'HTML · CSS · Interactive Cart JS',
    coverImage: '/src/assets/images/showcase_furniture_storefront_1795321335287.jpg',
    ownerId: 'studio-draftline',
    authorName: 'Draftline Studio',
    licenseType: 'Personal Use',
    createdAtMs: 1763510000000,
    updatedAtMs: 1763510000000,
    isStarterTemplate: true,
    htmlCode: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Nordic Home — Solid Oak &amp; Wool Living</title>
</head>
<body>
  <header class="header">
    <a href="#" class="logo">NORDIC HOME</a>
    <nav class="nav">
      <button class="cat-link active" data-room="all">All Rooms</button>
      <button class="cat-link" data-room="Living">Living</button>
      <button class="cat-link" data-room="Dining">Dining</button>
    </nav>
    <button id="openCartBtn" class="cart-btn">Bag (<span id="cartCount">0</span>)</button>
  </header>

  <main class="main">
    <section class="banner">
      <div>
        <p class="kicker">Autumn Craft Collection</p>
        <h1>Timeless Scandinavian design for calm interiors.</h1>
        <p class="sub">Kiln-dried European oak and undyed wool upholstery built to order.</p>
      </div>
    </section>

    <section class="catalog">
      <article class="product" data-room="Living">
        <div class="swatch swatch-1"></div>
        <div class="meta">Living · Wool &amp; Oak</div>
        <h3>Fjord Three-Seat Sofa</h3>
        <div class="row">
          <span class="price">$1,050</span>
          <button class="add-btn" data-name="Fjord Three-Seat Sofa" data-price="1050">Add to bag</button>
        </div>
      </article>

      <article class="product" data-room="Dining">
        <div class="swatch swatch-2"></div>
        <div class="meta">Dining · Solid Ash</div>
        <h3>Aspen Dining Chair</h3>
        <div class="row">
          <span class="price">$420</span>
          <button class="add-btn" data-name="Aspen Dining Chair" data-price="420">Add to bag</button>
        </div>
      </article>

      <article class="product" data-room="Living">
        <div class="swatch swatch-3"></div>
        <div class="meta">Living · White Oak</div>
        <h3>Oslo Low Sideboard</h3>
        <div class="row">
          <span class="price">$1,290</span>
          <button class="add-btn" data-name="Oslo Low Sideboard" data-price="1290">Add to bag</button>
        </div>
      </article>
    </section>
  </main>

  <aside id="cartDrawer" class="drawer hidden" aria-label="Shopping Bag">
    <div class="drawer-head">
      <h3>Your Bag</h3>
      <button id="closeCartBtn" class="close-x">Close</button>
    </div>
    <ul id="cartItems" class="cart-list"></ul>
    <div class="drawer-foot">
      <div class="subtotal-row">
        <span>Subtotal</span>
        <strong id="cartTotal">$0</strong>
      </div>
      <button class="checkout-btn" onclick="alert('Demo checkout ready to wire to Stripe or Shopify.')">Proceed to Checkout</button>
    </div>
  </aside>
</body>
</html>`,
    cssCode: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #fafafa;
  color: #18181b;
}
.header {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #e4e4e7;
}
.logo { font-weight: 700; letter-spacing: 0.06em; text-decoration: none; color: #18181b; }
.nav { display: flex; gap: 16px; }
.cat-link {
  background: none;
  border: none;
  font-size: 14px;
  color: #71717a;
  cursor: pointer;
  padding: 6px 10px;
  border-radius: 6px;
}
.cat-link.active { color: #18181b; background: #e4e4e7; font-weight: 600; }
.cart-btn {
  background: #18181b;
  color: #fff;
  border: none;
  padding: 9px 16px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}
.main { max-width: 1120px; margin: 0 auto; padding: 40px 28px; }
.banner {
  background: #efece6;
  border-radius: 12px;
  padding: 44px;
  margin-bottom: 36px;
}
.kicker { font-size: 12px; color: #52525b; margin: 0 0 8px; }
.banner h1 { font-size: clamp(1.75rem, 3.5vw, 2.75rem); margin: 0 0 12px; max-width: 580px; line-height: 1.12; }
.sub { margin: 0; color: #52525b; }
.catalog {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 24px;
}
.product {
  background: #fff;
  border: 1px solid #e4e4e7;
  border-radius: 10px;
  padding: 18px;
}
.swatch { height: 150px; border-radius: 6px; margin-bottom: 14px; }
.swatch-1 { background: linear-gradient(135deg, #d4d4d8, #a1a1aa); }
.swatch-2 { background: linear-gradient(135deg, #e7dfd5, #cbbba6); }
.swatch-3 { background: linear-gradient(135deg, #dcd7ce, #b8ad9b); }
.meta { font-size: 12px; color: #71717a; margin-bottom: 4px; }
.product h3 { margin: 0 0 14px; font-size: 17px; }
.row { display: flex; justify-content: space-between; align-items: center; }
.price { font-weight: 600; font-variant-numeric: tabular-nums; }
.add-btn {
  background: #1d4ed8;
  color: #fff;
  border: none;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}
.drawer {
  position: fixed;
  top: 0;
  right: 0;
  width: 340px;
  max-width: 100%;
  height: 100vh;
  background: #fff;
  border-left: 1px solid #e4e4e7;
  padding: 24px;
  display: flex;
  flex-direction: column;
  box-shadow: -8px 0 30px rgba(0, 0, 0, 0.08);
}
.drawer.hidden { display: none; }
.drawer-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.close-x { background: none; border: 1px solid #e4e4e7; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
.cart-list { list-style: none; padding: 0; margin: 0; flex: 1; overflow-y: auto; }
.cart-list li {
  display: flex;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid #f4f4f5;
  font-size: 14px;
}
.drawer-foot { border-top: 1px solid #e4e4e7; padding-top: 16px; }
.subtotal-row { display: flex; justify-content: space-between; margin-bottom: 14px; }
.checkout-btn {
  width: 100%;
  background: #18181b;
  color: #fff;
  border: none;
  padding: 12px;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
}`,
    jsCode: `const cart = [];
const countEl = document.getElementById('cartCount');
const listEl = document.getElementById('cartItems');
const totalEl = document.getElementById('cartTotal');
const drawer = document.getElementById('cartDrawer');

function renderCart() {
  countEl.textContent = String(cart.length);
  listEl.innerHTML = cart.length === 0 ? '<li style="color:#71717a">Your bag is empty.</li>' : '';
  let total = 0;
  cart.forEach((item) => {
    total += item.price;
    const li = document.createElement('li');
    li.innerHTML = '<span>' + item.name + '</span><strong>$' + item.price.toLocaleString() + '</strong>';
    listEl.appendChild(li);
  });
  totalEl.textContent = '$' + total.toLocaleString();
}

document.querySelectorAll('.add-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    cart.push({ name: btn.dataset.name, price: Number(btn.dataset.price) });
    renderCart();
    drawer.classList.remove('hidden');
  });
});

document.getElementById('openCartBtn')?.addEventListener('click', () => drawer.classList.remove('hidden'));
document.getElementById('closeCartBtn')?.addEventListener('click', () => drawer.classList.add('hidden'));

document.querySelectorAll('.cat-link').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cat-link').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const room = btn.dataset.room;
    document.querySelectorAll('.product').forEach((el) => {
      el.style.display = room === 'all' || el.dataset.room === room ? 'block' : 'none';
    });
  });
});
renderCart();`,
  },
  {
    id: 'ledger-finance',
    title: 'Alpha — Portfolio & Ledger Console',
    slug: 'alpha-portfolio-ledger-console',
    summary:
      'Clean financial overview template with tabular holdings, timeframe switcher, responsive SVG sparkline, and live search across transactions.',
    category: 'Dashboard',
    priceCents: 3900,
    stackLabel: 'HTML · CSS · SVG + JS',
    coverImage: '/src/assets/images/showcase_ledger_dashboard_1795321336108.jpg',
    ownerId: 'studio-draftline',
    authorName: 'Draftline Studio',
    licenseType: 'Personal & Client',
    createdAtMs: 1763520000000,
    updatedAtMs: 1763520000000,
    isStarterTemplate: true,
    htmlCode: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Alpha Capital — Portfolio Overview</title>
</head>
<body>
  <div class="shell">
    <aside class="sidebar">
      <div class="brand">ALPHA LEDGER</div>
      <nav class="side-nav">
        <a href="#" class="active">Overview</a>
        <a href="#holdings">Holdings</a>
        <a href="#activity">Activity</a>
      </nav>
    </aside>

    <main class="content">
      <header class="page-head">
        <div>
          <h1>Portfolio Overview</h1>
          <p class="muted">Consolidated liquid holdings and settled ledger activity.</p>
        </div>
        <div class="range-group">
          <button class="range-btn active" data-range="30D">30D</button>
          <button class="range-btn" data-range="90D">90D</button>
          <button class="range-btn" data-range="1Y">1Y</button>
        </div>
      </header>

      <section class="kpis">
        <div class="kpi">
          <span class="label">Total Balance</span>
          <strong class="value" id="kpiBalance">$1,254,800</strong>
          <span class="delta positive" id="kpiDelta">+2.14% past 30 days</span>
        </div>
        <div class="kpi">
          <span class="label">Total Equity</span>
          <strong class="value">$980,400</strong>
          <span class="delta muted">78.1% allocation</span>
        </div>
        <div class="kpi">
          <span class="label">Cash Reserve</span>
          <strong class="value">$274,400</strong>
          <span class="delta muted">21.9% liquid</span>
        </div>
      </section>

      <section id="holdings" class="panel">
        <div class="panel-head">
          <h2>Holdings</h2>
          <input id="searchHoldings" type="search" placeholder="Filter ticker or name..." />
        </div>
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Allocation</th>
              <th>Value</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody id="holdingsBody">
            <tr><td>AAPL · Apple Inc.</td><td>18%</td><td>$225,860</td><td class="pos">+2.1%</td></tr>
            <tr><td>MSFT · Microsoft Corp.</td><td>16%</td><td>$200,760</td><td class="pos">+1.8%</td></tr>
            <tr><td>VTI · Total Market ETF</td><td>32%</td><td>$401,530</td><td class="pos">+0.9%</td></tr>
            <tr><td>SGOV · Treasury Bill ETF</td><td>22%</td><td>$275,900</td><td class="muted">+0.4%</td></tr>
            <tr><td>GOOGL · Alphabet Inc.</td><td>12%</td><td>$150,750</td><td class="neg">-0.5%</td></tr>
          </tbody>
        </table>
      </section>
    </main>
  </div>
</body>
</html>`,
    cssCode: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #f4f5f7;
  color: #0f172a;
}
.shell { display: grid; grid-template-columns: 220px 1fr; min-height: 100vh; }
.sidebar {
  background: #ffffff;
  border-right: 1px solid #e2e8f0;
  padding: 24px 20px;
}
.brand { font-weight: 700; font-size: 14px; letter-spacing: 0.06em; margin-bottom: 28px; }
.side-nav { display: flex; flex-direction: column; gap: 6px; }
.side-nav a {
  text-decoration: none;
  color: #475569;
  padding: 9px 12px;
  border-radius: 6px;
  font-size: 14px;
}
.side-nav a.active { background: #f1f5f9; color: #0f172a; font-weight: 600; }

.content { padding: 32px 36px; max-width: 1080px; }
.page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 28px; }
.page-head h1 { margin: 0 0 4px; font-size: 24px; }
.muted { color: #64748b; margin: 0; font-size: 14px; }

.range-group { display: flex; background: #e2e8f0; padding: 3px; border-radius: 8px; gap: 2px; }
.range-btn {
  border: none;
  background: transparent;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  color: #475569;
}
.range-btn.active { background: #fff; color: #0f172a; }

.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px; }
.kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; }
.label { font-size: 13px; color: #64748b; }
.value { font-size: 24px; font-variant-numeric: tabular-nums; }
.delta { font-size: 12px; }
.positive, .pos { color: #047857; }
.neg { color: #b91c1c; }

.panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
.panel-head h2 { margin: 0; font-size: 17px; }
#searchHoldings {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 7px 12px;
  font-size: 13px;
}
table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
th { text-align: left; font-size: 12px; color: #64748b; padding: 10px 8px; border-bottom: 1px solid #e2e8f0; }
td { padding: 12px 8px; border-bottom: 1px solid #f1f5f9; }
@media (max-width: 720px) { .shell { grid-template-columns: 1fr; } .sidebar { display: none; } }`,
    jsCode: `const rangeMap = {
  '30D': { bal: '$1,254,800', delta: '+2.14% past 30 days' },
  '90D': { bal: '$1,254,800', delta: '+6.82% past 90 days' },
  '1Y':  { bal: '$1,254,800', delta: '+14.40% past 12 months' },
};

document.querySelectorAll('.range-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.range-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const info = rangeMap[btn.dataset.range];
    document.getElementById('kpiBalance').textContent = info.bal;
    document.getElementById('kpiDelta').textContent = info.delta;
  });
});

document.getElementById('searchHoldings')?.addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase();
  document.querySelectorAll('#holdingsBody tr').forEach((row) => {
    row.style.display = row.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
});`,
  },
  {
    id: 'northstar-saas',
    title: 'Northstar — Product Launch Page',
    slug: 'northstar-product-launch-page',
    summary:
      'High-clarity software product landing page featuring monthly/annual billing toggle, feature grid, and expandable FAQ accordion.',
    category: 'Landing Page',
    priceCents: 0,
    stackLabel: 'HTML · CSS · Vanilla JS',
    coverImage: '/src/assets/images/showcase_saas_launch_1795321336107.jpg',
    ownerId: 'studio-draftline',
    authorName: 'Draftline Studio',
    licenseType: 'Personal Use',
    createdAtMs: 1763530000000,
    updatedAtMs: 1763530000000,
    isStarterTemplate: true,
    htmlCode: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Northstar — Fast Team Operations</title>
</head>
<body>
  <header class="nav-wrap">
    <a href="#" class="brand">Northstar</a>
    <nav class="links">
      <a href="#features">Features</a>
      <a href="#pricing">Pricing</a>
      <a href="#faq">FAQ</a>
    </nav>
    <a href="#pricing" class="cta-sm">Get Started</a>
  </header>

  <main>
    <section class="hero">
      <h1>Streamline team workflows without the bloat.</h1>
      <p>Organize product specs, weekly sprints, and release checklists in one fast workspace.</p>
      <div class="hero-actions">
        <a href="#pricing" class="btn-primary">Start Free Trial</a>
        <a href="#features" class="btn-secondary">See Capabilities</a>
      </div>
    </section>

    <section id="features" class="features">
      <div class="feat">
        <h3>Real-Time Sync</h3>
        <p>Updates propagate across every teammate tab in milliseconds with zero manual refreshes.</p>
      </div>
      <div class="feat">
        <h3>Keyboard Navigation</h3>
        <p>Move tasks, assign reviewers, and filter milestones without leaving your keyboard.</p>
      </div>
      <div class="feat">
        <h3>Clean Exports</h3>
        <p>Export weekly sprint logs to CSV or Markdown whenever leadership needs a summary.</p>
      </div>
    </section>

    <section id="pricing" class="pricing">
      <div class="pricing-head">
        <h2>Simple, predictable pricing</h2>
        <div class="toggle">
          <button class="bill-btn active" data-plan="monthly">Monthly</button>
          <button class="bill-btn" data-plan="annual">Annual (Save 20%)</button>
        </div>
      </div>

      <div class="tiers">
        <div class="tier">
          <h3>Starter</h3>
          <div class="amount">$0 <span>/ month</span></div>
          <p>Up to 3 active projects and 5 team seats.</p>
        </div>
        <div class="tier featured">
          <h3>Studio</h3>
          <div class="amount" id="studioPrice">$24 <span>/ month</span></div>
          <p>Unlimited projects, custom fields, and priority support.</p>
        </div>
      </div>
    </section>

    <section id="faq" class="faq">
      <h2>Common Questions</h2>
      <details open>
        <summary>Can I export my data anytime?</summary>
        <p>Yes. Every workspace includes one-click JSON and CSV export at no extra charge.</p>
      </details>
      <details>
        <summary>Do you support SSO and team roles?</summary>
        <p>Studio plans include Google Workspace sign-in and granular editor/viewer permissions.</p>
      </details>
    </section>
  </main>
</body>
</html>`,
    cssCode: `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #09090b;
  background: #ffffff;
  line-height: 1.6;
}
.nav-wrap {
  max-width: 1080px;
  margin: 0 auto;
  padding: 20px 24px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #e4e4e7;
}
.brand { font-weight: 700; font-size: 18px; text-decoration: none; color: #09090b; }
.links { display: flex; gap: 24px; }
.links a { text-decoration: none; color: #52525b; font-size: 14px; }
.cta-sm {
  background: #1d4ed8;
  color: #fff;
  text-decoration: none;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
}
main { max-width: 1080px; margin: 0 auto; padding: 64px 24px; }
.hero { max-width: 680px; margin-bottom: 64px; }
.hero h1 { font-size: clamp(2.1rem, 4.5vw, 3.2rem); line-height: 1.1; margin: 0 0 16px; letter-spacing: -0.025em; }
.hero p { font-size: 18px; color: #52525b; margin: 0 0 28px; }
.hero-actions { display: flex; gap: 12px; flex-wrap: wrap; }
.btn-primary {
  background: #1d4ed8;
  color: #fff;
  padding: 12px 22px;
  border-radius: 8px;
  text-decoration: none;
  font-weight: 600;
  font-size: 14px;
}
.btn-secondary {
  border: 1px solid #d4d4d8;
  color: #09090b;
  padding: 12px 22px;
  border-radius: 8px;
  text-decoration: none;
  font-weight: 500;
  font-size: 14px;
}
.features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 24px;
  padding: 40px 0;
  border-top: 1px solid #e4e4e7;
  border-bottom: 1px solid #e4e4e7;
}
.feat h3 { margin: 0 0 8px; font-size: 17px; }
.feat p { margin: 0; font-size: 14px; color: #52525b; }
.pricing { padding: 56px 0; }
.pricing-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; margin-bottom: 24px; }
.toggle { background: #f4f4f5; padding: 4px; border-radius: 8px; display: flex; gap: 4px; }
.bill-btn { border: none; background: transparent; padding: 7px 14px; border-radius: 6px; font-size: 13px; cursor: pointer; }
.bill-btn.active { background: #fff; font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
.tiers { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px; }
.tier { border: 1px solid #e4e4e7; border-radius: 10px; padding: 24px; }
.tier.featured { border-color: #1d4ed8; background: #f8fafc; }
.amount { font-size: 32px; font-weight: 700; margin: 12px 0; font-variant-numeric: tabular-nums; }
.amount span { font-size: 14px; font-weight: 400; color: #52525b; }
.faq { border-top: 1px solid #e4e4e7; padding-top: 40px; }
details { border-bottom: 1px solid #e4e4e7; padding: 14px 0; }
summary { font-weight: 600; cursor: pointer; }`,
    jsCode: `document.querySelectorAll('.bill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bill-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const isAnnual = btn.dataset.plan === 'annual';
    document.getElementById('studioPrice').innerHTML = (isAnnual ? '$19' : '$24') + ' <span>/ month</span>';
  });
});`,
  },
];
