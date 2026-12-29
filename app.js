import {
  auth,
  provider,
  db,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from './firebase.js';

import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit
} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';

const app = document.getElementById('app');

const ADMIN_EMAIL = 'garvitmodak913@gmail.com';
const ADMIN_PIN = '070809';

const BRAND = {
  name: 'FITDESK',
  developer: 'Garvit Modak',
  logo: './logo-white.svg',
  icon: './icon-192.png'
};

const OWNER_NAV = [
  ['dashboard', 'Dashboard', '⌂'],
  ['members', 'Members', '♙'],
  ['attendance', 'Attendance', '✓'],
  ['memberships', 'Memberships', '◷'],
  ['payments', 'Payments', '₹'],
  ['expenses', 'Expenses', '−'],
  ['enquiries', 'Enquiries', '✉'],
  ['staff', 'Staff', '♟'],
  ['reports', 'Reports', '▥'],
  ['my-plan', 'My Plan', '◇'],
  ['support', 'Help & Support', '?'],
  ['settings', 'Settings', '⚙']
];

const ADMIN_NAV = [
  ['admin-overview', 'Overview', '⌂'],
  ['admin-gyms', 'Gyms', '▦'],
  ['admin-plans', 'Plans', '◇'],
  ['admin-subscriptions', 'Subscriptions', '◷'],
  ['admin-payments', 'Payment Requests', '₹'],
  ['admin-support', 'Support', '?'],
  ['admin-settings', 'Settings', '⚙']
];

let user = null;
let userDoc = null;
let gym = null;
let gymId = null;
let current = 'dashboard';
let previousPage = 'dashboard';
let unlocked = false;
let mobileMenuOpen = false;
let clockTimer = null;

/* =========================================================
   CORE HELPERS
========================================================= */

const esc = value =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const money = value =>
  `₹${Number(value || 0).toLocaleString('en-IN')}`;

const today = () =>
  new Date().toISOString().slice(0, 10);

const nowISO = () =>
  new Date().toISOString();

function dateText(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function dateTimeText(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function col(name) {
  return collection(db, 'gyms', gymId, name);
}

function ref(name, id) {
  return doc(db, 'gyms', gymId, name, id);
}

function rows(snapshot) {
  return snapshot.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
}

function monthsFrom(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + Number(months || 1));
  return d.toISOString().slice(0, 10);
}

function toDateValue(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }

  if (typeof value?.toDate === 'function') {
    const d = value.toDate();
    return isNaN(d.getTime()) ? null : d;
  }

  if (typeof value?.seconds === 'number') {
    const d = new Date(value.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function daysLeft(date) {
  const parsed = toDateValue(date);
  if (!parsed) return 0;

  const end = new Date(parsed);
  end.setHours(23, 59, 59, 999);

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  return Math.ceil(
    (end - now) / 86400000
  );
}

function addMonthsSafe(value, months) {
  const base = toDateValue(value) || new Date();
  const d = new Date(base);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(months || 1));
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

function normalizePhone(phone) {
  let value = String(phone || '').replace(/\D/g, '');
  if (value.length === 10) value = '91' + value;
  return value;
}

function whatsappLink(phone, message = '') {
  const number = normalizePhone(phone);
  if (!number) return '';
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

async function hashPin(pin) {
  const data = new TextEncoder().encode(pin);
  const hash = await crypto.subtle.digest(
    'SHA-256',
    data
  );

  return [...new Uint8Array(hash)]
    .map(x => x.toString(16).padStart(2, '0'))
    .join('');
}

function icon(name) {
  return {
    dashboard: '⌂',
    members: '♙',
    attendance: '✓',
    memberships: '◷',
    payments: '₹',
    expenses: '−',
    enquiries: '✉',
    staff: '♟',
    reports: '▥',
    plan: '◇',
    support: '?',
    settings: '⚙'
  }[name] || '•';
}

function brandMark() {
  return `
    <div class="brand-mark">
      <img
        src="${BRAND.logo}"
        alt="FITDESK"
        onerror="this.style.display='none';this.parentElement.classList.add('fallback')"
      >
      <b>F</b>
    </div>
  `;
}

function downloadCSV(filename, records) {
  const rows = Array.isArray(records) ? records : [];
  if (!rows.length) return;

  const headers = Object.keys(rows[0]);
  const escapeCSV = value => {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  const csv = [
    headers.map(escapeCSV).join(','),
    ...rows.map(row => headers.map(h => escapeCSV(row[h])).join(','))
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function csvDateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function field(
  label,
  name,
  value = '',
  type = 'text',
  placeholder = ''
) {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <input
        name="${esc(name)}"
        type="${esc(type)}"
        value="${esc(value)}"
        placeholder="${esc(placeholder)}"
      >
    </label>
  `;
}

function selectField(
  label,
  name,
  options,
  value = ''
) {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <select name="${esc(name)}">
        ${options.map(option => {
          const item =
            typeof option === 'string'
              ? { value: option, label: option }
              : option;

          return `
            <option
              value="${esc(item.value)}"
              ${String(item.value) === String(value) ? 'selected' : ''}
            >
              ${esc(item.label)}
            </option>
          `;
        }).join('')}
      </select>
    </label>
  `;
}

function authCard(title, subtitle, body) {
  return `
    <main class="auth-page">
      <section class="auth-card">
        ${brandMark()}

        <div class="brand-title">
          ${BRAND.name}
        </div>

        <div class="brand-subtitle">
          GYM MANAGEMENT
        </div>

        <h1>${esc(title)}</h1>
        <p>${esc(subtitle)}</p>

        ${body}
      </section>
    </main>
  `;
}

/* =========================================================
   AUTH
========================================================= */

function loginScreen() {
  app.innerHTML = authCard(
    'Run your gym smarter.',
    'Professional gym management software for modern gyms.',
    `
      <button class="primary-btn wide" id="googleLogin">
        Continue with Google
      </button>

      <div class="auth-note">
        Secure Google authentication
      </div>
    `
  );

  document.getElementById(
    'googleLogin'
  ).onclick = async () => {
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      alert(error.message || 'Google login failed.');
    }
  };
}

/* =========================================================
   PIN
========================================================= */

function pinKeypad(id) {
  return `
    <div class="pin-wrap">

      <div class="pin-display-row">
        <div class="pin-dots" id="${id}Dots">
          ${Array.from({length: 6}, (_, i) =>
            `<span data-dot="${id}-${i}"></span>`
          ).join('')}
        </div>

        <button
          type="button"
          class="pin-eye"
          id="${id}Eye"
        >
          ◉
        </button>
      </div>

      <input type="hidden" id="${id}">

      <div class="pin-keypad">
        ${[1,2,3,4,5,6,7,8,9].map(n => `
          <button
            type="button"
            class="pin-key"
            data-key="${n}"
          >
            ${n}
          </button>
        `).join('')}

        <button
          type="button"
          class="pin-key pin-empty"
          disabled
        ></button>

        <button
          type="button"
          class="pin-key"
          data-key="0"
        >
          0
        </button>

        <button
          type="button"
          class="pin-key"
          data-back
        >
          ←
        </button>
      </div>

      <div
        class="pin-error"
        id="${id}Error"
        hidden
      ></div>

    </div>
  `;
}

function bindPin(id, complete) {
  const input = document.getElementById(id);
  if (!input) return;

  let value = '';

  const update = () => {
    input.value = value;

    document
      .querySelectorAll(`[data-dot^="${id}-"]`)
      .forEach((dot, index) => {
        dot.classList.toggle(
          'filled',
          index < value.length
        );
      });

    if (value.length === 6 && complete) {
      complete(value);
    }
  };

  document
    .querySelectorAll('[data-key]')
    .forEach(button => {
      button.onclick = () => {
        if (value.length >= 6) return;

        value += button.dataset.key;
        update();
      };
    });

  document.querySelector(
    '[data-back]'
  )?.addEventListener('click', () => {
    value = value.slice(0, -1);
    update();
  });

  document.getElementById(
    `${id}Eye`
  )?.addEventListener('click', () => {
    const box = document.getElementById(`${id}Dots`);
    if (!box) return;

    box.classList.toggle('show-pin');

    if (box.classList.contains('show-pin')) {
      box.innerHTML =
        `<strong>${esc(value || '••••••')}</strong>`;
    } else {
      box.innerHTML =
        Array.from({length: 6}, (_, i) =>
          `<span data-dot="${id}-${i}"></span>`
        ).join('');

      update();
    }
  });

  update();
}

function pinError(id, message) {
  const el = document.getElementById(`${id}Error`);
  if (!el) return;

  el.textContent = message;
  el.hidden = false;

  document
    .getElementById(`${id}Dots`)
    ?.classList.add('pin-shake');

  setTimeout(() => {
    document
      .getElementById(`${id}Dots`)
      ?.classList.remove('pin-shake');
  }, 450);
}

function clearPinError(id) {
  const el = document.getElementById(`${id}Error`);
  if (el) el.hidden = true;
}

function pinSetup() {
  app.innerHTML = authCard(
    'Create your PIN',
    'Protect your FITDESK workspace with a 6-digit PIN.',
    `
      <form id="pinForm">

        <div class="pin-heading">
          <strong>Secure workspace</strong>
          <span>Create your private access PIN</span>
        </div>

        ${pinKeypad('setupPin')}

        ${field(
          'Confirm PIN',
          'confirmPin',
          '',
          'password',
          'Enter PIN again'
        )}

        <button class="primary-btn wide">
          Create PIN
        </button>

      </form>
    `
  );

  document.getElementById(
    'pinForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const pin =
      document.getElementById('setupPin').value;

    const confirm =
      document.querySelector('[name="confirmPin"]').value;

    if (!/^\d{6}$/.test(pin)) {
      pinError(
        'setupPin',
        'Enter a complete 6-digit PIN.'
      );
      return;
    }

    if (pin !== confirm) {
      pinError(
        'setupPin',
        'PINs do not match.'
      );
      return;
    }

    const pinHash = await hashPin(pin);

    await setDoc(
      doc(db, 'users', user.uid),
      {
        email: user.email,
        name: user.displayName || '',
        role: 'owner',
        pinHash,
        createdAt: nowISO()
      },
      { merge: true }
    );

    userDoc = {
      ...(userDoc || {}),
      pinHash,
      role: 'owner'
    };

    unlocked = true;

    await ensureGym();
    render();
  };

  bindPin('setupPin', () =>
    clearPinError('setupPin')
  );
}

function pinLogin() {
  app.innerHTML = authCard(
    'Welcome back',
    'Enter your 6-digit PIN to unlock FITDESK.',
    `
      <form id="loginPinForm">

        <div class="pin-heading">
          <strong>
            ${esc(user?.displayName || 'FITDESK')}
          </strong>
          <span>Private workspace access</span>
        </div>

        ${pinKeypad('loginPin')}

        <button class="primary-btn wide">
          Unlock FITDESK
        </button>

        <button
          type="button"
          class="text-btn"
          id="useAnother"
        >
          Use another Google account
        </button>

      </form>
    `
  );

  document.getElementById(
    'loginPinForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const pin =
      document.getElementById('loginPin').value;

    if (!/^\d{6}$/.test(pin)) {
      pinError(
        'loginPin',
        'Enter your 6-digit PIN.'
      );
      return;
    }

    const hash = await hashPin(pin);

    if (hash !== userDoc?.pinHash) {
      pinError(
        'loginPin',
        'Incorrect PIN. Try again.'
      );
      return;
    }

    unlocked = true;
    render();
  };

  document.getElementById(
    'useAnother'
  ).onclick = async () => {
    unlocked = false;
    userDoc = null;
    gym = null;
    gymId = null;
    await signOut(auth);
  };

  bindPin('loginPin', () =>
    clearPinError('loginPin')
  );
}

function adminPinScreen() {
  app.innerHTML = authCard(
    'Admin access',
    'Enter your administrator PIN.',
    `
      <form id="adminPinForm">

        <div class="pin-heading">
          <strong>FITDESK Super Admin</strong>
          <span>Platform control center</span>
        </div>

        ${pinKeypad('adminPin')}

        <button class="primary-btn wide">
          Unlock Admin
        </button>

        <button
          type="button"
          class="text-btn"
          id="adminLogout"
        >
          Use another Google account
        </button>

      </form>
    `
  );

  document.getElementById(
    'adminPinForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const pin =
      document.getElementById('adminPin').value;

    if (pin !== ADMIN_PIN) {
      pinError(
        'adminPin',
        'Incorrect administrator PIN.'
      );
      return;
    }

    unlocked = true;
    current = 'admin-overview';

    await setDoc(
      doc(db, 'users', user.uid),
      {
        email: user.email,
        name: user.displayName || '',
        role: 'superAdmin'
      },
      { merge: true }
    );

    userDoc = {
      ...(userDoc || {}),
      role: 'superAdmin'
    };

    render();
  };

  document.getElementById(
    'adminLogout'
  ).onclick = () => signOut(auth);

  bindPin('adminPin', () =>
    clearPinError('adminPin')
  );
}

/* =========================================================
   GYM SETUP
========================================================= */

function gymSetup() {
  app.innerHTML = authCard(
    'Set up your gym',
    'Add your gym details to start using FITDESK.',
    `
      <form id="gymSetupForm">

        ${field(
          'Gym name',
          'name',
          '',
          'text',
          'Your Gym'
        )}

        ${field(
          'Phone',
          'phone',
          '',
          'tel',
          '9876543210'
        )}

        ${field(
          'Email',
          'email',
          user?.email || '',
          'email'
        )}

        ${field(
          'Address',
          'address',
          '',
          'text',
          'Gym address'
        )}

        <button class="primary-btn wide">
          Complete Setup
        </button>

      </form>
    `
  );

  document.getElementById(
    'gymSetupForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);

    const name =
      String(fd.get('name') || '').trim();

    if (!name) {
      alert('Enter gym name.');
      return;
    }

    const data = {
      ownerId: user.uid,
      name,
      phone: String(fd.get('phone') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      address: String(fd.get('address') || '').trim(),

      timings: '06:00 AM - 10:00 PM',
      facilities: [],

      language: 'en',

      createdAt: nowISO(),
      demoStartedAt: nowISO(),
      demoDays: 7,

      status: 'demo',
      subscriptionStatus: 'demo',

      plan: 'Demo',
      planPrice: 0
    };

    const result =
      await addDoc(
        collection(db, 'gyms'),
        data
      );

    gymId = result.id;

    gym = {
      id: result.id,
      ...data
    };

    await setDoc(
      doc(db, 'users', user.uid),
      {
        gymId,
        role: 'owner'
      },
      { merge: true }
    );

    userDoc = {
      ...userDoc,
      gymId
    };

    render();
  };
}

async function ensureGym() {
  if (!userDoc?.gymId) {
    const q = query(
      collection(db, 'gyms'),
      where('ownerId', '==', user.uid),
      limit(1)
    );

    const snap = await getDocs(q);

    if (!snap.empty) {
      const d = snap.docs[0];

      gymId = d.id;

      gym = {
        id: d.id,
        ...d.data()
      };

      await setDoc(
        doc(db, 'users', user.uid),
        { gymId },
        { merge: true }
      );

      userDoc = {
        ...userDoc,
        gymId
      };
    }

    return;
  }

  gymId = userDoc.gymId;

  const snap =
    await getDoc(
      doc(db, 'gyms', gymId)
    );

  if (snap.exists()) {
    gym = {
      id: snap.id,
      ...snap.data()
    };
  }
}

function isAdmin() {
  return (
    user?.email === ADMIN_EMAIL ||
    userDoc?.role === 'superAdmin'
  );
}

/* =========================================================
   SUBSCRIPTION
========================================================= */

function demoExpired() {
  if (!toDateValue(gym?.demoStartedAt)) return false;

  if (
    gym.status === 'active' ||
    gym.subscriptionStatus === 'active'
  ) {
    return false;
  }

  return daysLeft(
    new Date(
      toDateValue(gym.demoStartedAt).getTime() +
      Number(gym.demoDays || 7) *
      86400000
    )
  ) <= 0;
}

function demoRemaining() {
  if (!toDateValue(gym?.demoStartedAt)) return 0;

  return Math.max(
    0,
    daysLeft(
      new Date(
        toDateValue(gym.demoStartedAt).getTime() +
        Number(gym.demoDays || 7) *
        86400000
      )
    )
  );
}

function subscriptionLock() {
  if (isAdmin()) return '';

  if (!demoExpired()) return '';

  return `
    <div class="subscription-lock">
      <div class="activation-panel">

        <div class="activation-icon">
          ◇
        </div>

        <h2>Activate FITDESK</h2>

        <p>
          Your 7-day demo has ended.
          Activate your plan to continue managing your gym.
        </p>

        <button
          class="primary-btn"
          id="activatePlanBtn"
        >
          Request Activation
        </button>

      </div>
    </div>
  `;
}

/* =========================================================
   SHELL
========================================================= */

function shell(content, title, subtitle) {
  const nav = isAdmin()
    ? ADMIN_NAV
    : OWNER_NAV;

  return `
    <div class="app-shell">

      <aside class="sidebar">

        <div class="sidebar-brand">
          ${brandMark()}

          <div>
            <strong>FITDESK</strong>
            <span>GYM MANAGEMENT</span>
          </div>
        </div>

        <nav class="side-nav">

          ${nav.map(item => `
            <button
              class="nav-item ${current === item[0] ? 'active' : ''}"
              data-nav="${item[0]}"
            >
              <span class="nav-icon">
                ${item[2]}
              </span>

              <span>
                ${esc(item[1])}
              </span>
            </button>
          `).join('')}

        </nav>

        <div class="sidebar-bottom">

          <div class="sidebar-user">
            <div class="avatar">
              ${esc(
                (user?.displayName || 'G')
                  .charAt(0)
                  .toUpperCase()
              )}
            </div>

            <div>
              <strong>
                ${esc(
                  user?.displayName ||
                  'FITDESK User'
                )}
              </strong>

              <span>
                ${isAdmin() ? 'Super Admin' : 'Gym Owner'}
              </span>
            </div>
          </div>

          <button
            class="text-btn"
            id="signOutBtn"
          >
            Sign out
          </button>

        </div>

      </aside>

      <div
        class="mobile-overlay"
        id="mobileOverlay"
      ></div>

      <main class="main-area">

        <header class="topbar">

          <div class="topbar-left">

            <button
              class="hamburger"
              id="hamburgerBtn"
            >
              ☰
            </button>

            <button
              class="back-btn"
              id="backBtn"
            >
              ←
            </button>

            <div>
              <div class="page-kicker">
                ${esc(
                  isAdmin()
                    ? 'FITDESK PLATFORM'
                    : gym?.name || 'YOUR GYM'
                )}
              </div>

              <h1>
                ${esc(title)}
              </h1>

              <p>
                ${esc(subtitle)}
              </p>
            </div>

          </div>

          <div class="topbar-right">

            <div
              class="live-clock"
              id="liveClock"
            >
              ${new Date().toLocaleTimeString('en-IN')}
            </div>

            <div class="top-avatar">
              ${esc(
                (user?.displayName || 'G')
                  .charAt(0)
                  .toUpperCase()
              )}
            </div>

          </div>

        </header>

        <section class="page-content">

          ${
            !isAdmin() && gym
              ? `
                <div class="demo-banner">
                  <div>
                    <strong>
                      ${
                        demoExpired()
                          ? 'Demo expired'
                          : `${demoRemaining()} days left in demo`
                      }
                    </strong>

                    <span>
                      FITDESK professional gym management
                    </span>
                  </div>

                  <button
                    class="small-btn"
                    data-nav="my-plan"
                  >
                    View Plan
                  </button>
                </div>
              `
              : ''
          }

          ${content}

        </section>

      </main>

    </div>
  `;
}

/* =========================================================
   DASHBOARD
========================================================= */

async function dashboard() {
  const [
    membersSnap,
    paymentsSnap,
    expensesSnap,
    attendanceSnap,
    enquiriesSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('payments')),
    getDocs(col('expenses')),
    getDocs(
      query(
        col('attendance'),
        where('date', '==', today())
      )
    ),
    getDocs(col('enquiries'))
  ]);

  const members = rows(membersSnap);
  const payments = rows(paymentsSnap);
  const expenses = rows(expensesSnap);
  const enquiries = rows(enquiriesSnap);

  const active =
    members.filter(
      x => x.status !== 'inactive'
    ).length;

  const revenue =
    payments.reduce(
      (sum, x) =>
        sum + Number(x.amount || 0),
      0
    );

  const expenseTotal =
    expenses.reduce(
      (sum, x) =>
        sum + Number(x.amount || 0),
      0
    );

  const pending =
    members.reduce(
      (sum, x) =>
        sum + Number(x.pendingAmount || 0),
      0
    );

  const expiring =
    members.filter(x => {
      const d = daysLeft(
        x.membershipEnd ||
        x.expiryDate
      );

      return d >= 0 && d <= 7;
    }).length;

  return `
    ${subscriptionLock()}

    <section class="dashboard-hero">

      <div>
        <span class="eyebrow">
          FITDESK CONTROL CENTER
        </span>

        <h2>
          Good ${new Date().getHours() < 12 ? 'morning' : 'day'},
          ${esc(
            (user?.displayName || 'Owner')
              .split(' ')[0]
          )}.
        </h2>

        <p>
          Everything important about your gym,
          in one place.
        </p>
      </div>

      <div class="hero-date">
        ${dateText(today())}
      </div>

    </section>

    <section class="stats-grid">

      ${statCard(
        'Total Members',
        members.length,
        '♙'
      )}

      ${statCard(
        'Active Members',
        active,
        '✓'
      )}

      ${statCard(
        "Today's Attendance",
        attendanceSnap.size,
        '◷'
      )}

      ${statCard(
        'Revenue',
        money(revenue),
        '₹'
      )}

      ${statCard(
        'Expenses',
        money(expenseTotal),
        '−'
      )}

      ${statCard(
        'Pending',
        money(pending),
        '!'
      )}

      ${statCard(
        'Expiring Soon',
        expiring,
        '◌'
      )}

      ${statCard(
        'Enquiries',
        enquiries.length,
        '✉'
      )}

    </section>

    <section class="dashboard-grid">

      <div class="panel">

        <div class="panel-head">
          <div>
            <h2>Quick actions</h2>
            <p>Common gym operations</p>
          </div>
        </div>

        <div class="quick-grid">

          ${quickAction(
            'Add Member',
            'members',
            '♙'
          )}

          ${quickAction(
            'Attendance',
            'attendance',
            '✓'
          )}

          ${quickAction(
            'Payment',
            'payments',
            '₹'
          )}

          ${quickAction(
            'Expense',
            'expenses',
            '−'
          )}

        </div>

      </div>

      <div class="panel">

        <div class="panel-head">
          <div>
            <h2>Gym status</h2>
            <p>Current workspace</p>
          </div>

          <span class="status-badge active">
            ${esc(gym?.status || 'demo')}
          </span>
        </div>

        <div class="info-list">

          <div>
            <span>Gym</span>
            <strong>
              ${esc(gym?.name || '—')}
            </strong>
          </div>

          <div>
            <span>Phone</span>
            <strong>
              ${esc(gym?.phone || '—')}
            </strong>
          </div>

          <div>
            <span>Plan</span>
            <strong>
              ${esc(gym?.plan || 'Demo')}
            </strong>
          </div>

          <div>
            <span>Demo</span>
            <strong>
              ${demoExpired()
                ? 'Expired'
                : `${demoRemaining()} days left`}
            </strong>
          </div>

        </div>

      </div>

    </section>
  `;
}

function statCard(label, value, symbol) {
  return `
    <article class="stat-card">

      <div class="stat-icon">
        ${symbol}
      </div>

      <div>
        <span>${esc(label)}</span>
        <strong>${esc(value)}</strong>
      </div>

    </article>
  `;
}

function quickAction(label, page, symbol) {
  return `
    <button
      class="quick-action"
      data-nav="${page}"
    >
      <span>${symbol}</span>
      <strong>${esc(label)}</strong>
      <small>Open →</small>
    </button>
  `;
}

/* =========================================================
   MEMBERS
========================================================= */

async function members() {
  const snap =
    await getDocs(
      query(
        col('members'),
        orderBy('createdAt', 'desc')
      )
    ).catch(async () =>
      getDocs(col('members'))
    );

  const data = rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Members</h2>
          <p>
            Manage members, plans and expiry.
          </p>
        </div>

        <div class="panel-actions">
          <button class="secondary-btn" id="exportMembersBtn">Export CSV</button>
          <button class="primary-btn" id="addMemberBtn">+ Add Member</button>
        </div>

      </div>

      <div class="toolbar">

        <input
          id="memberSearch"
          placeholder="Search name, phone or email..."
        >

        <select id="memberStatusFilter">
          <option value="">All members</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Plan</th>
                    <th>Expiry</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(member => `
                    <tr
                      data-member-row
                      data-name="${esc(
                        String(member.name || '').toLowerCase()
                      )}"
                      data-phone="${esc(
                        String(member.phone || '').toLowerCase()
                      )}"
                      data-email="${esc(
                        String(member.email || '').toLowerCase()
                      )}"
                      data-status="${esc(
                        member.status || 'active'
                      )}"
                    >

                      <td>
                        <strong>
                          ${esc(member.name || 'Unnamed')}
                        </strong>
                      </td>

                      <td>
                        ${esc(member.phone || '—')}
                      </td>

                      <td>
                        ${esc(member.plan || '—')}
                      </td>

                      <td>
                        ${dateText(
                          member.membershipEnd ||
                          member.expiryDate
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          member.status || 'active'
                        )}
                      </td>

                      <td>
                        <button class="small-btn" data-view-member="${member.id}">View</button>
                        <button class="small-btn" data-edit-member="${member.id}">Edit</button>
                        <button class="small-btn" data-renew-member="${member.id}">Renew</button>
                        ${member.phone ? `<a class="small-btn" target="_blank" rel="noopener" href="${whatsappLink(member.phone)}">WhatsApp</a>` : ''}

                        <button
                          class="small-btn"
                          data-renew-member="${member.id}"
                        >
                          Renew
                        </button>

                        ${member.phone ? `
                          <a
                            class="small-btn"
                            href="${esc(whatsappLink(member.phone, `Hello ${member.name || ''}, this is your FITDESK gym.`))}"
                            target="_blank"
                            rel="noopener"
                          >
                            WhatsApp
                          </a>
                        ` : ''}

                        <button
                          class="danger-btn"
                          data-delete-member="${member.id}"
                        >
                          Delete
                        </button>
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No members yet',
              'Add your first gym member to get started.'
            )
      }

    </section>
  `;
}

function statusBadge(status) {
  const s = String(status || 'active');

  return `
    <span class="status-badge ${esc(s.toLowerCase())}">
      ${esc(s)}
    </span>
  `;
}

function emptyState(title, text) {
  return `
    <div class="empty-state">
      <div class="empty-icon">◇</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
    </div>
  `;
}

async function openMemberModal(id = '') {
  let member = {};

  if (id) {
    const snap =
      await getDoc(ref('members', id));

    if (snap.exists()) {
      member = snap.data();
    }
  }

  openModal(
    id ? 'Edit Member' : 'Add Member',
    `
      <form id="memberForm">

        ${field(
          'Full name',
          'name',
          member.name || '',
          'text',
          'Member name'
        )}

        ${field(
          'Phone',
          'phone',
          member.phone || '',
          'tel',
          '9876543210'
        )}

        ${field(
          'Email',
          'email',
          member.email || '',
          'email',
          'member@email.com'
        )}

        ${field(
          'Plan',
          'plan',
          member.plan || '',
          'text',
          'Monthly'
        )}

        ${field(
          'Start date',
          'membershipStart',
          member.membershipStart || today(),
          'date'
        )}

        ${field(
          'Expiry date',
          'membershipEnd',
          member.membershipEnd || monthsFrom(today(), 1),
          'date'
        )}

        ${field(
          'Pending amount',
          'pendingAmount',
          member.pendingAmount || 0,
          'number',
          '0'
        )}

        ${selectField(
          'Status',
          'status',
          ['active', 'inactive'],
          member.status || 'active'
        )}

        <button class="primary-btn wide">
          ${id ? 'Save Changes' : 'Add Member'}
        </button>

      </form>
    `,
    async fd => {

      const data = {
        name: String(fd.get('name') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        plan: String(fd.get('plan') || '').trim(),

        membershipStart:
          String(fd.get('membershipStart') || ''),

        membershipEnd:
          String(fd.get('membershipEnd') || ''),

        pendingAmount:
          Number(fd.get('pendingAmount') || 0),

        status:
          String(fd.get('status') || 'active'),

        updatedAt: nowISO()
      };

      if (!data.name) {
        throw new Error('Enter member name.');
      }

      if (id) {
        await updateDoc(
          ref('members', id),
          data
        );
      } else {
        await addDoc(
          col('members'),
          {
            ...data,
            createdAt: nowISO()
          }
        );
      }

      closeModal();
      render();
    }
  );
}

async function openRenewModal(id) {
  const snap = await getDoc(ref('members', id));
  if (!snap.exists()) return;

  const member = { id, ...snap.data() };
  const currentEnd = member.membershipEnd || today();

  openModal(
    `Renew ${member.name || 'Member'}`,
    `
      <form id="renewForm">
        ${selectField('Duration', 'months', [
          { value: 1, label: '1 Month' },
          { value: 3, label: '3 Months' },
          { value: 6, label: '6 Months' },
          { value: 12, label: '12 Months' }
        ], 1)}

        ${field('Plan price', 'price', '', 'number', '0')}

        ${field('Paid now', 'paidNow', '0', 'number', '0')}

        <div class="notice-box">
          Current expiry: <strong>${dateText(currentEnd)}</strong>
        </div>

        <button class="primary-btn wide">Renew Membership</button>
      </form>
    `,
    async fd => {
      const months = Math.max(1, Number(fd.get('months') || 1));
      const price = Math.max(0, Number(fd.get('price') || 0));
      const paidNow = Math.max(0, Number(fd.get('paidNow') || 0));
      if (paidNow > price) throw new Error('Paid amount cannot exceed plan price.');

      const base = daysLeft(currentEnd) > 0 ? currentEnd : today();
      const newEnd = addMonthsSafe(base, months);
      const newDue = Math.max(0, Number(member.pendingAmount || 0) + price - paidNow);

      await updateDoc(ref('members', id), {
        membershipStart: member.membershipStart || today(),
        membershipEnd: newEnd,
        pendingAmount: newDue,
        status: 'active',
        updatedAt: nowISO()
      });

      if (paidNow > 0) {
        await addDoc(col('payments'), {
          memberId: id,
          memberName: member.name || '',
          amount: paidNow,
          method: 'Cash',
          type: 'renewal',
          date: today(),
          createdAt: nowISO()
        });
      }

      closeModal();
      render();
    }
  );
}

/* =========================================================
   ATTENDANCE
========================================================= */

async function attendance() {
  const [
    membersSnap,
    attendanceSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(
      query(
        col('attendance'),
        where('date', '==', today())
      )
    )
  ]);

  const membersData = rows(membersSnap);
  const attendanceData = rows(attendanceSnap);

  const checked =
    new Set(
      attendanceData.map(x => x.memberId)
    );

  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Today's Attendance</h2>
          <p>${dateText(today())}</p>
        </div>

        <span class="status-badge active">
          ${checked.size} present
        </span>
      </div>

      ${
        membersData.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  ${membersData.map(member => {
                    const present =
                      checked.has(member.id);

                    return `
                      <tr>

                        <td>
                          <strong>
                            ${esc(member.name || 'Unnamed')}
                          </strong>
                        </td>

                        <td>
                          ${esc(member.phone || '—')}
                        </td>

                        <td>
                          ${present
                            ? statusBadge('present')
                            : statusBadge('absent')}
                        </td>

                        <td>

                          <button
                            class="small-btn"
                            data-attendance="${member.id}"
                            data-checked="${present}"
                          >
                            ${present
                              ? 'Undo'
                              : 'Check In'}
                          </button>

                        </td>

                      </tr>
                    `;
                  }).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No members',
              'Add members before taking attendance.'
            )
      }

    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Recent Attendance History</h2>
          <p>Latest check-ins recorded for this gym.</p>
        </div>
      </div>
      <div id="attendanceHistory" class="muted-block">Loading history…</div>
    </section>
  `;
}

async function loadAttendanceHistory() {
  const el = document.getElementById('attendanceHistory');
  if (!el) return;
  const snap = await getDocs(col('attendance')).catch(() => null);
  if (!snap) { el.textContent = 'History unavailable.'; return; }
  const data = rows(snap).sort((a,b) => String(b.createdAt || b.time || '').localeCompare(String(a.createdAt || a.time || ''))).slice(0, 50);
  if (!data.length) { el.innerHTML = '<p>No attendance history yet.</p>'; return; }
  const memberSnap = await getDocs(col('members'));
  const memberMap = Object.fromEntries(rows(memberSnap).map(m => [m.id, m.name || m.phone || m.id]));
  el.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Member</th><th>Time</th></tr></thead><tbody>${data.map(x => `<tr><td>${dateText(x.date)}</td><td>${esc(memberMap[x.memberId] || x.memberId || '—')}</td><td>${dateTimeText(x.time || x.createdAt)}</td></tr>`).join('')}</tbody></table></div>`;
}

async function markAttendance(
  memberId,
  checked
) {
  const q = query(
    col('attendance'),
    where('memberId', '==', memberId),
    where('date', '==', today()),
    limit(1)
  );

  const snap = await getDocs(q);

  if (checked) {
    if (!snap.empty) {
      await deleteDoc(
        snap.docs[0].ref
      );
    }
  } else {
    await addDoc(
      col('attendance'),
      {
        memberId,
        date: today(),
        time: nowISO(),
        createdAt: nowISO()
      }
    );
  }

  render();
}

/* =========================================================
   MEMBERSHIPS
========================================================= */

async function memberships() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Memberships</h2>
          <p>
            Manage plans and renewal information.
          </p>
        </div>

        <button
          class="primary-btn"
          id="addMembershipBtn"
        >
          + Add Plan
        </button>
      </div>

      <div class="info-grid">

        ${planCard(
          'Monthly',
          '30 days',
          'Flexible monthly membership'
        )}

        ${planCard(
          'Quarterly',
          '90 days',
          'Popular gym plan'
        )}

        ${planCard(
          'Yearly',
          '365 days',
          'Best value'
        )}

      </div>

    </section>
  `;
}

function planCard(name, duration, text) {
  return `
    <article class="plan-card">
      <span class="eyebrow">FITDESK PLAN</span>
      <h3>${name}</h3>
      <strong>${duration}</strong>
      <p>${text}</p>
    </article>
  `;
}

function openMembershipModal() {
  openModal(
    'Create Membership Plan',
    `
      <form id="membershipForm">

        ${field(
          'Plan name',
          'name',
          '',
          'text',
          'Monthly'
        )}

        ${field(
          'Duration (months)',
          'months',
          '1',
          'number'
        )}

        ${field(
          'Price',
          'price',
          '1000',
          'number'
        )}

        <button class="primary-btn wide">
          Save Plan
        </button>

      </form>
    `,
    async fd => {
      await addDoc(
        col('membershipPlans'),
        {
          name: String(fd.get('name') || '').trim(),
          months: Number(fd.get('months') || 1),
          price: Number(fd.get('price') || 0),
          createdAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================================================
   PAYMENTS
========================================================= */

async function payments() {
  const snap =
    await getDocs(
      query(
        col('payments'),
        orderBy('createdAt', 'desc')
      )
    ).catch(async () =>
      getDocs(col('payments'))
    );

  const data = rows(snap);

  const total =
    data.reduce(
      (sum, x) =>
        sum + Number(x.amount || 0),
      0
    );

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Payments</h2>
          <p>
            Total recorded:
            <strong>${money(total)}</strong>
          </p>
        </div>

        <div class="panel-actions">
          <button class="secondary-btn" id="exportPaymentsBtn">Export CSV</button>
          <button class="primary-btn" id="addPaymentBtn">+ Record Payment</button>
        </div>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Member</th>
                    <th>Amount</th>
                    <th>Method</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(x => `
                    <tr>
                      <td>${dateText(x.date || x.createdAt)}</td>
                      <td>${esc(x.memberName || x.memberId || '—')}</td>
                      <td><strong>${money(x.amount)}</strong></td>
                      <td>${esc(x.method || 'Cash')}</td>
                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No payments',
              'Recorded payments will appear here.'
            )
      }

    </section>
  `;
}

async function openPaymentModal() {
  const membersSnap =
    await getDocs(col('members'));

  const membersData =
    rows(membersSnap);

  openModal(
    'Record Payment',
    `
      <form id="paymentForm">

        ${selectField(
          'Member',
          'memberId',
          [
            { value: '', label: 'Select member' },
            ...membersData.map(x => ({
              value: x.id,
              label: x.name || x.phone || x.id
            }))
          ]
        )}

        ${field(
          'Amount',
          'amount',
          '',
          'number',
          '1000'
        )}

        ${selectField(
          'Payment method',
          'method',
          ['Cash', 'UPI', 'Bank Transfer', 'Card']
        )}

        ${field(
          'Date',
          'date',
          today(),
          'date'
        )}

        <button class="primary-btn wide">
          Save Payment
        </button>

      </form>
    `,
    async fd => {

      const memberId =
        String(fd.get('memberId') || '');

      const member =
        membersData.find(
          x => x.id === memberId
        );

      const amount = Number(fd.get('amount') || 0);
      if (!member) throw new Error('Select a member.');
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Enter a valid payment amount.');
      }

      const pendingBefore = Number(member.pendingAmount || 0);
      const pendingAfter = Math.max(0, pendingBefore - amount);

      await addDoc(
        col('payments'),
        {
          memberId,
          memberName: member?.name || '',
          amount,
          method: String(fd.get('method') || 'Cash'),
          date: String(fd.get('date') || today()),
          createdAt: nowISO()
        }
      );

      await updateDoc(
        ref('members', memberId),
        {
          pendingAmount: pendingAfter,
          status: member.status === 'inactive' ? 'active' : (pendingAfter === 0 ? 'active' : member.status || 'active'),
          updatedAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================================================
   EXPENSES
========================================================= */

async function expenses() {
  const snap =
    await getDocs(
      query(
        col('expenses'),
        orderBy('createdAt', 'desc')
      )
    ).catch(async () =>
      getDocs(col('expenses'))
    );

  const data = rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Expenses</h2>
          <p>Track gym spending.</p>
        </div>

        <div class="panel-actions">
          <button class="secondary-btn" id="exportExpensesBtn">Export CSV</button>
          <button class="primary-btn" id="addExpenseBtn">+ Add Expense</button>
        </div>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Amount</th>
                    <th>Note</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(x => `
                    <tr>
                      <td>${dateText(x.date || x.createdAt)}</td>
                      <td>${esc(x.category || 'Other')}</td>
                      <td><strong>${money(x.amount)}</strong></td>
                      <td>${esc(x.note || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No expenses',
              'Gym expenses will appear here.'
            )
      }

    </section>
  `;
}

function openExpenseModal() {
  openModal(
    'Add Expense',
    `
      <form id="expenseForm">

        ${field(
          'Category',
          'category',
          '',
          'text',
          'Electricity'
        )}

        ${field(
          'Amount',
          'amount',
          '',
          'number',
          '500'
        )}

        ${field(
          'Date',
          'date',
          today(),
          'date'
        )}

        ${field(
          'Note',
          'note',
          '',
          'text',
          'Optional note'
        )}

        <button class="primary-btn wide">
          Save Expense
        </button>

      </form>
    `,
    async fd => {

      await addDoc(
        col('expenses'),
        {
          category:
            String(fd.get('category') || 'Other'),

          amount:
            Number(fd.get('amount') || 0),

          date:
            String(fd.get('date') || today()),

          note:
            String(fd.get('note') || ''),

          createdAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================================================
   ENQUIRIES
========================================================= */

async function enquiries() {
  const snap =
    await getDocs(col('enquiries'));

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Enquiries</h2>
          <p>
            Track leads and follow-ups.
          </p>
        </div>

        <button
          class="primary-btn"
          id="addEnquiryBtn"
        >
          + New Enquiry
        </button>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Interest</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(x => `
                    <tr>
                      <td>${esc(x.name || '—')}</td>
                      <td>${esc(x.phone || '—')}</td>
                      <td>${esc(x.interest || '—')}</td>
                      <td>${statusBadge(x.status || 'new')}</td>
                      <td>
                        <button class="small-btn" data-enquiry-status="${x.id}" data-status="contacted">Contacted</button>
                        <button class="small-btn" data-convert-enquiry="${x.id}">Convert</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No enquiries',
              'New leads will appear here.'
            )
      }

    </section>
  `;
}

async function openMemberDetails(id) {
  const snap = await getDoc(ref('members', id));
  if (!snap.exists()) return;
  const m = snap.data();
  const remaining = daysLeft(m.membershipEnd || m.expiryDate);
  openModal('Member Details', `
    <div class="detail-grid">
      <div><span>Name</span><strong>${esc(m.name || '—')}</strong></div>
      <div><span>Phone</span><strong>${esc(m.phone || '—')}</strong></div>
      <div><span>Email</span><strong>${esc(m.email || '—')}</strong></div>
      <div><span>Plan</span><strong>${esc(m.plan || '—')}</strong></div>
      <div><span>Start</span><strong>${dateText(m.membershipStart)}</strong></div>
      <div><span>Expiry</span><strong>${dateText(m.membershipEnd || m.expiryDate)}</strong></div>
      <div><span>Days left</span><strong>${remaining}</strong></div>
      <div><span>Pending</span><strong>${money(m.pendingAmount || 0)}</strong></div>
    </div>
    <div class="panel-actions modal-actions">
      ${m.phone ? `<a class="primary-btn" target="_blank" rel="noopener" href="${whatsappLink(m.phone, `Hello ${m.name || ''}, this is FITDESK. Your membership status is being checked.`)}">WhatsApp</a>` : ''}
      <button class="secondary-btn" data-detail-edit="${id}">Edit Member</button>
    </div>
  `, async () => {});
  document.querySelector('[data-detail-edit]')?.addEventListener('click', () => { closeModal(); openMemberModal(id); });
}

async function convertEnquiry(id) {
  const snap = await getDoc(ref('enquiries', id));
  if (!snap.exists()) return;
  const e = snap.data();
  const plan = prompt('Plan for new member:', e.interest || 'Monthly');
  if (plan === null) return;
  await addDoc(col('members'), {
    name: String(e.name || '').trim(),
    phone: String(e.phone || '').trim(),
    email: String(e.email || '').trim(),
    plan: String(plan || 'Monthly').trim(),
    membershipStart: today(),
    membershipEnd: monthsFrom(today(), 1),
    pendingAmount: 0,
    status: 'active',
    sourceEnquiryId: id,
    createdAt: nowISO(),
    updatedAt: nowISO()
  });
  await updateDoc(ref('enquiries', id), { status: 'converted', convertedAt: nowISO(), updatedAt: nowISO() });
  render();
}

function openEnquiryModal() {
  openModal(
    'New Enquiry',
    `
      <form id="enquiryForm">

        ${field(
          'Name',
          'name',
          '',
          'text',
          'Customer name'
        )}

        ${field(
          'Phone',
          'phone',
          '',
          'tel',
          'Phone number'
        )}

        ${field(
          'Interest',
          'interest',
          '',
          'text',
          'Monthly membership'
        )}

        ${selectField(
          'Status',
          'status',
          ['new', 'contacted', 'converted', 'lost']
        )}

        <button class="primary-btn wide">
          Save Enquiry
        </button>

      </form>
    `,
    async fd => {

      await addDoc(
        col('enquiries'),
        {
          name:
            String(fd.get('name') || '').trim(),

          phone:
            String(fd.get('phone') || '').trim(),

          interest:
            String(fd.get('interest') || '').trim(),

          status:
            String(fd.get('status') || 'new'),

          createdAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================================================
   STAFF
========================================================= */

async function staff() {
  const snap =
    await getDocs(col('staff'));

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Staff</h2>
          <p>Manage your gym team.</p>
        </div>

        <button
          class="primary-btn"
          id="addStaffBtn"
        >
          + Add Staff
        </button>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">
              <table>

                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Phone</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(x => `
                    <tr>
                      <td><strong>${esc(x.name || '—')}</strong></td>
                      <td>${esc(x.role || 'Staff')}</td>
                      <td>${esc(x.phone || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>

              </table>
            </div>
          `
          : emptyState(
              'No staff',
              'Add your gym team members here.'
            )
      }

    </section>
  `;
}

function openStaffModal() {
  openModal(
    'Add Staff',
    `
      <form id="staffForm">

        ${field(
          'Name',
          'name',
          '',
          'text',
          'Staff name'
        )}

        ${field(
          'Phone',
          'phone',
          '',
          'tel',
          'Phone number'
        )}

        ${field(
          'Role',
          'role',
          '',
          'text',
          'Trainer'
        )}

        <button class="primary-btn wide">
          Add Staff
        </button>

      </form>
    `,
    async fd => {

      await addDoc(
        col('staff'),
        {
          name:
            String(fd.get('name') || '').trim(),

          phone:
            String(fd.get('phone') || '').trim(),

          role:
            String(fd.get('role') || 'Staff'),

          access:
            String(fd.get('access') || 'Attendance only'),

          createdAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================================================
   REPORTS
========================================================= */

async function reports() {
  const [
    membersSnap,
    paymentsSnap,
    expensesSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('payments')),
    getDocs(col('expenses'))
  ]);

  const membersData =
    rows(membersSnap);

  const paymentsData =
    rows(paymentsSnap);

  const expensesData =
    rows(expensesSnap);

  const revenue =
    paymentsData.reduce(
      (s, x) => s + Number(x.amount || 0),
      0
    );

  const expenseTotal =
    expensesData.reduce(
      (s, x) => s + Number(x.amount || 0),
      0
    );

  return `
    <section class="stats-grid">

      ${statCard(
        'Members',
        membersData.length,
        '♙'
      )}

      ${statCard(
        'Revenue',
        money(revenue),
        '₹'
      )}

      ${statCard(
        'Expenses',
        money(expenseTotal),
        '−'
      )}

      ${statCard(
        'Net',
        money(revenue - expenseTotal),
        '↗'
      )}

    </section>

    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Business Summary</h2>
          <p>Current recorded data.</p>
        </div>
        <button class="secondary-btn" id="exportReportsBtn">Export Summary CSV</button>
      </div>

      <div class="info-grid">

        <div class="info-card">
          <span>Active Members</span>
          <strong>
            ${
              membersData.filter(
                x => x.status !== 'inactive'
              ).length
            }
          </strong>
        </div>

        <div class="info-card">
          <span>Pending Amount</span>
          <strong>
            ${money(
              membersData.reduce(
                (s, x) =>
                  s + Number(x.pendingAmount || 0),
                0
              )
            )}
          </strong>
        </div>

      </div>

    </section>
  `;
}

/* =========================================================
   PLAN / SUPPORT / SETTINGS
========================================================= */

async function myPlan() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>FITDESK Plan</h2>
          <p>Your current software access.</p>
        </div>

        ${statusBadge(
          gym?.subscriptionStatus || 'demo'
        )}
      </div>

      <div class="activation-info">

        <div>
          <span>Current plan</span>
          <strong>${esc(gym?.plan || 'Demo')}</strong>
        </div>

        <div>
          <span>Demo remaining</span>
          <strong>
            ${demoExpired()
              ? 'Expired'
              : `${demoRemaining()} days`}
          </strong>
        </div>

        <div>
          <span>Status</span>
          <strong>
            ${esc(gym?.subscriptionStatus || 'demo')}
          </strong>
        </div>

      </div>

      <div class="activation-panel">

        <h2>Need activation?</h2>

        <p>
          Contact FITDESK support to activate
          your gym software.
        </p>

        <button
          class="primary-btn"
          id="requestPlanPayment"
        >
          Request Activation
        </button>

      </div>

    </section>
  `;
}

function support() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Help & Support</h2>
          <p>FITDESK assistance.</p>
        </div>
      </div>

      <div class="info-grid">

        <div class="info-card">
          <span>Developer</span>
          <strong>${BRAND.developer}</strong>
        </div>

        <div class="info-card">
          <span>Product</span>
          <strong>FITDESK</strong>
        </div>

      </div>

      <div class="activation-panel">
        <h2>Need help?</h2>
        <p>
          Contact your FITDESK supplier/support contact.
        </p>
      </div>

    </section>
  `;
}

async function settings() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Gym Settings</h2>
          <p>Manage your workspace information.</p>
        </div>
      </div>

      <form id="gymSettingsForm">

        ${field(
          'Gym name',
          'name',
          gym?.name || ''
        )}

        ${field(
          'Phone',
          'phone',
          gym?.phone || '',
          'tel'
        )}

        ${field(
          'Email',
          'email',
          gym?.email || '',
          'email'
        )}

        ${field(
          'Address',
          'address',
          gym?.address || ''
        )}

        <button class="primary-btn">
          Save Settings
        </button>

      </form>

    </section>
  `;
}

async function saveSettings(e) {
  e.preventDefault();

  const fd =
    new FormData(e.currentTarget);

  const data = {
    name:
      String(fd.get('name') || '').trim(),

    phone:
      String(fd.get('phone') || '').trim(),

    email:
      String(fd.get('email') || '').trim(),

    address:
      String(fd.get('address') || '').trim(),

    updatedAt: nowISO()
  };

  await updateDoc(
    doc(db, 'gyms', gymId),
    data
  );

  gym = {
    ...gym,
    ...data
  };

  alert('Settings saved.');
  render();
}

/* =========================================================
   ADMIN
========================================================= */

async function adminOverview() {
  const gymsSnap =
    await getDocs(
      collection(db, 'gyms')
    );

  const gyms =
    rows(gymsSnap);

  const active =
    gyms.filter(
      x =>
        x.subscriptionStatus === 'active' ||
        x.status === 'active'
    ).length;

  const demo =
    gyms.filter(
      x =>
        x.subscriptionStatus === 'demo' ||
        x.status === 'demo'
    ).length;

  return `
    <section class="dashboard-hero">

      <div>
        <span class="eyebrow">
          PLATFORM CONTROL
        </span>

        <h2>
          FITDESK Super Admin
        </h2>

        <p>
          Manage gyms, plans and subscriptions.
        </p>
      </div>

    </section>

    <section class="stats-grid">

      ${statCard(
        'Total Gyms',
        gyms.length,
        '▦'
      )}

      ${statCard(
        'Active',
        active,
        '✓'
      )}

      ${statCard(
        'Demo',
        demo,
        '◇'
      )}

      ${statCard(
        'Platform',
        'Online',
        '●'
      )}

    </section>
  `;
}

async function adminGyms() {
  const snap =
    await getDocs(
      collection(db, 'gyms')
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Gyms</h2>
          <p>FITDESK customers.</p>
        </div>
      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Owner</th>
                    <th>Phone</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Demo</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(x => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(x.name || 'Unnamed')}
                        </strong>
                      </td>

                      <td>
                        ${esc(x.email || x.ownerId || '—')}
                      </td>

                      <td>
                        ${esc(x.phone || '—')}
                      </td>

                      <td>
                        ${esc(x.plan || 'Demo')}
                      </td>

                      <td>
                        ${statusBadge(
                          x.subscriptionStatus ||
                          x.status ||
                          'demo'
                        )}
                      </td>

                      <td>
                        ${toDateValue(x.demoStartedAt)
                          ? `${daysLeft(
                              new Date(
                                toDateValue(x.demoStartedAt).getTime() +
                                Number(x.demoDays || 7) *
                                86400000
                              )
                            )} days`
                          : '—'}
                      </td>

                    </tr>
                  `).join('')}
                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No gyms',
              'New gym registrations will appear here.'
            )
      }

    </section>
  `;
}

async function adminPlans() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Plans</h2>
          <p>FITDESK pricing foundation.</p>
        </div>

        <button
          class="primary-btn"
          id="addPlanBtn"
        >
          + Add Plan
        </button>
      </div>

      <div class="info-grid">

        ${planCard(
          'FITDESK Starter',
          '₹3,000',
          'Base software package'
        )}

        ${planCard(
          'FITDESK Pro',
          'Custom',
          'Advanced business package'
        )}

      </div>

    </section>
  `;
}

function openPlanModal() {
  openModal(
    'Add FITDESK Plan',
    `
      <form id="planForm">

        ${field(
          'Plan name',
          'name',
          '',
          'text',
          'FITDESK Starter'
        )}

        ${field(
          'Price',
          'price',
          '3000',
          'number'
        )}

        ${field(
          'Description',
          'description',
          '',
          'text',
          'Plan description'
        )}

        <button class="primary-btn wide">
          Save Plan
        </button>

      </form>
    `,
    async fd => {

      await addDoc(
        collection(db, 'platformPlans'),
        {
          name:
            String(fd.get('name') || '').trim(),

          price:
            Number(fd.get('price') || 0),

          description:
            String(fd.get('description') || '').trim(),

          createdAt: nowISO()
        }
      );

      closeModal();
      render();
    }
  );
}

async function adminSubscriptions() {
  const snap =
    await getDocs(
      collection(db, 'gyms')
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Subscriptions</h2>
          <p>Manage gym activation status.</p>
        </div>
      </div>

      <div class="table-wrap">

        <table>

          <thead>
            <tr>
              <th>Gym</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>

            ${data.map(x => `
              <tr>

                <td>
                  <strong>
                    ${esc(x.name || 'Unnamed')}
                  </strong>
                </td>

                <td>
                  ${esc(x.plan || 'Demo')}
                </td>

                <td>
                  ${statusBadge(
                    x.subscriptionStatus ||
                    x.status ||
                    'demo'
                  )}
                </td>

                <td>

                  <button
                    class="small-btn"
                    data-activate-gym="${x.id}"
                  >
                    Activate
                  </button>

                </td>

              </tr>
            `).join('')}

          </tbody>

        </table>

      </div>

    </section>
  `;
}

async function activateGym(id) {
  await updateDoc(
    doc(db, 'gyms', id),
    {
      status: 'active',
      subscriptionStatus: 'active',
      plan: 'FITDESK',
      activatedAt: nowISO()
    }
  );

  await setDoc(
    doc(
      db,
      'adminLogs',
      `${Date.now()}`
    ),
    {
      action: 'activateGym',
      gymId: id,
      adminEmail: user?.email || '',
      createdAt: nowISO()
    }
  );

  render();
}

async function adminPayments() {
  const snap =
    await getDocs(
      collection(db, 'paymentRequests')
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Payment Requests</h2>
          <p>Gym activation requests.</p>
        </div>
      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">
              <table>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(x => `
                    <tr>
                      <td>${esc(x.gymName || x.gymId || '—')}</td>
                      <td>${money(x.amount)}</td>
                      <td>${statusBadge(x.status || 'pending')}</td>
                    </tr>
                  `).join('')}
                </tbody>

              </table>
            </div>
          `
          : emptyState(
              'No payment requests',
              'Requests will appear here.'
            )
      }

    </section>
  `;
}

function adminSupport() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Support</h2>
          <p>FITDESK support configuration.</p>
        </div>
      </div>

      <div class="info-grid">

        <div class="info-card">
          <span>Developer</span>
          <strong>Garvit Modak</strong>
        </div>

        <div class="info-card">
          <span>Product</span>
          <strong>FITDESK</strong>
        </div>

      </div>

    </section>
  `;
}

function adminSettings() {
  return `
    <section class="panel">

      <div class="panel-head">
        <div>
          <h2>Platform Settings</h2>
          <p>FITDESK platform configuration.</p>
        </div>
      </div>

      <div class="warning-box">
        Privileged authorization should be moved
        to Firebase Security Rules/server-side
        validation before commercial launch.
      </div>

    </section>
  `;
}

/* =========================================================
   MODALS
========================================================= */

function openModal(title, body, handler) {
  const wrap =
    document.createElement('div');

  wrap.className = 'modalback';

  wrap.innerHTML = `
    <div class="modal">

      <div class="modal-head">

        <div>
          <h2>${esc(title)}</h2>
        </div>

        <button
          class="modal-close"
          type="button"
        >
          ×
        </button>

      </div>

      <div class="modal-body">
        ${body}
      </div>

    </div>
  `;

  document.body.appendChild(wrap);

  wrap.querySelector(
    '.modal-close'
  ).onclick = () =>
    wrap.remove();

  wrap.onclick = e => {
    if (e.target === wrap) {
      wrap.remove();
    }
  };

  const form =
    wrap.querySelector('form');

  if (form && handler) {
    form.onsubmit = async e => {
      e.preventDefault();

      try {
        await handler(
          new FormData(form)
        );
      } catch (error) {
        console.error(error);
        alert(
          error.message ||
          'Something went wrong.'
        );
      }
    };
  }
}

function closeModal() {
  document
    .querySelectorAll('.modalback')
    .forEach(x => x.remove());
}

/* =========================================================
   RENDER
========================================================= */

async function renderOwner() {
  let content;
  let title;
  let subtitle;

  switch (current) {

    case 'dashboard':
      title = 'Dashboard';
      subtitle = 'Your gym at a glance';
      content = await dashboard();
      break;

    case 'members':
      title = 'Members';
      subtitle = 'Manage your gym members';
      content = await members();
      break;

    case 'attendance':
      title = 'Attendance';
      subtitle = 'Track member check-ins';
      content = await attendance();
      break;

    case 'memberships':
      title = 'Memberships';
      subtitle = 'Plans, renewals and expiry';
      content = await memberships();
      break;

    case 'payments':
      title = 'Payments';
      subtitle = 'Manage collections';
      content = await payments();
      break;

    case 'expenses':
      title = 'Expenses';
      subtitle = 'Track gym spending';
      content = await expenses();
      break;

    case 'enquiries':
      title = 'Enquiries';
      subtitle = 'Manage leads and follow-ups';
      content = await enquiries();
      break;

    case 'staff':
      title = 'Staff';
      subtitle = 'Manage your gym team';
      content = await staff();
      break;

    case 'reports':
      title = 'Reports';
      subtitle = 'Business insights';
      content = await reports();
      break;

    case 'my-plan':
      title = 'My Plan';
      subtitle = 'Subscription and activation';
      content = await myPlan();
      break;

    case 'support':
      title = 'Help & Support';
      subtitle = 'FITDESK assistance';
      content = support();
      break;

    case 'settings':
      title = 'Settings';
      subtitle = 'Gym and workspace settings';
      content = await settings();
      break;

    default:
      current = 'dashboard';
      return renderOwner();
  }

  app.innerHTML =
    shell(
      content,
      title,
      subtitle
    );

  bindCommon();
  bindOwner();
}

async function renderAdmin() {
  let content;
  let title;
  let subtitle;

  switch (current) {

    case 'admin-overview':
      title = 'Super Admin';
      subtitle = 'FITDESK platform overview';
      content = await adminOverview();
      break;

    case 'admin-gyms':
      title = 'Gyms';
      subtitle = 'Manage FITDESK customers';
      content = await adminGyms();
      break;

    case 'admin-plans':
      title = 'Plans';
      subtitle = 'Manage FITDESK pricing';
      content = await adminPlans();
      break;

    case 'admin-subscriptions':
      title = 'Subscriptions';
      subtitle = 'Manage plans and activation';
      content = await adminSubscriptions();
      break;

    case 'admin-payments':
      title = 'Payment Requests';
      subtitle = 'Platform billing';
      content = await adminPayments();
      break;

    case 'admin-support':
      title = 'Support';
      subtitle = 'Support configuration';
      content = adminSupport();
      break;

    case 'admin-settings':
      title = 'Settings';
      subtitle = 'Platform configuration';
      content = adminSettings();
      break;

    default:
      current = 'admin-overview';
      return renderAdmin();
  }

  app.innerHTML =
    shell(
      content,
      title,
      subtitle
    );

  bindCommon();
  bindAdmin();
}

/* =========================================================
   BINDINGS
========================================================= */

function bindCommon() {

  document
    .querySelectorAll('[data-nav]')
    .forEach(button => {

      button.onclick = () => {

        if (
          current !==
          button.dataset.nav
        ) {
          previousPage = current;
        }

        current =
          button.dataset.nav;

        mobileMenuOpen = false;

        document
          .querySelector('.sidebar')
          ?.classList.remove('mobile-open');

        document
          .getElementById('mobileOverlay')
          ?.classList.remove('show');

        render();
      };
    });

  document.getElementById(
    'hamburgerBtn'
  )?.addEventListener(
    'click',
    () => {

      mobileMenuOpen =
        !mobileMenuOpen;

      document
        .querySelector('.sidebar')
        ?.classList.toggle(
          'mobile-open',
          mobileMenuOpen
        );

      document
        .getElementById('mobileOverlay')
        ?.classList.toggle(
          'show',
          mobileMenuOpen
        );
    }
  );

  document.getElementById(
    'mobileOverlay'
  )?.addEventListener(
    'click',
    () => {

      mobileMenuOpen = false;

      document
        .querySelector('.sidebar')
        ?.classList.remove(
          'mobile-open'
        );

      document
        .getElementById('mobileOverlay')
        ?.classList.remove('show');
    }
  );

  document.getElementById(
    'backBtn'
  )?.addEventListener(
    'click',
    () => {

      const fallback =
        isAdmin()
          ? 'admin-overview'
          : 'dashboard';

      current =
        previousPage &&
        previousPage !== current
          ? previousPage
          : fallback;

      render();
    }
  );

  document.getElementById(
    'signOutBtn'
  )?.addEventListener(
    'click',
    async () => {

      unlocked = false;
      userDoc = null;
      gym = null;
      gymId = null;

      clearInterval(clockTimer);

      await signOut(auth);
    }
  );

  startClock();
}

function bindOwner() {

  document.getElementById(
    'addMemberBtn'
  )?.addEventListener(
    'click',
    () => openMemberModal()
  );

  document.getElementById('exportMembersBtn')?.addEventListener('click', async () => {
    const snap = await getDocs(col('members'));
    downloadCSV(`FITDESK_members_${csvDateStamp()}.csv`, rows(snap).map(x => ({
      name: x.name || '', phone: x.phone || '', email: x.email || '', plan: x.plan || '',
      start: x.membershipStart || '', expiry: x.membershipEnd || x.expiryDate || '',
      status: x.status || '', pending: Number(x.pendingAmount || 0)
    })));
  });

  document.querySelectorAll('[data-view-member]').forEach(button => {
    button.onclick = () => openMemberDetails(button.dataset.viewMember);
  });

  document
    .querySelectorAll('[data-edit-member]')
    .forEach(button => {

      button.onclick = () =>
        openMemberModal(
          button.dataset.editMember
        );
    });

  document
    .querySelectorAll('[data-renew-member]')
    .forEach(button => {
      button.onclick = () =>
        openRenewModal(button.dataset.renewMember);
    });

  document
    .querySelectorAll('[data-delete-member]')
    .forEach(button => {

      button.onclick = async () => {

        if (
          !confirm(
            'Delete this member?'
          )
        ) {
          return;
        }

        await deleteDoc(
          ref(
            'members',
            button.dataset.deleteMember
          )
        );

        render();
      };
    });

  const search =
    document.getElementById(
      'memberSearch'
    );

  const status =
    document.getElementById(
      'memberStatusFilter'
    );

  const filter = () => {

    const q =
      String(search?.value || '')
        .toLowerCase()
        .trim();

    const s =
      String(status?.value || '');

    document
      .querySelectorAll('[data-member-row]')
      .forEach(row => {

        const matchesSearch =
          !q ||
          row.dataset.name.includes(q) ||
          row.dataset.phone.includes(q) ||
          row.dataset.email.includes(q);

        const matchesStatus =
          !s ||
          row.dataset.status === s;

        row.style.display =
          matchesSearch && matchesStatus
            ? ''
            : 'none';
      });
  };

  search?.addEventListener(
    'input',
    filter
  );

  status?.addEventListener(
    'change',
    filter
  );

  document.getElementById('exportAttendanceBtn')?.addEventListener('click', async () => {
    const snap = await getDocs(col('attendance'));
    const memberSnap = await getDocs(col('members'));
    const names = Object.fromEntries(rows(memberSnap).map(m => [m.id, m.name || m.phone || m.id]));
    downloadCSV(`FITDESK_attendance_${csvDateStamp()}.csv`, rows(snap).map(x => ({
      date: x.date || '', member: names[x.memberId] || x.memberId || '', time: x.time || x.createdAt || ''
    })));
  });

  loadAttendanceHistory();

  document
    .querySelectorAll('[data-attendance]')
    .forEach(button => {

      button.onclick = () =>
        markAttendance(
          button.dataset.attendance,
          button.dataset.checked === 'true'
        );
    });

  document.getElementById(
    'addMembershipBtn'
  )?.addEventListener(
    'click',
    openMembershipModal
  );

  document.getElementById('exportPaymentsBtn')?.addEventListener('click', async () => {
    const snap = await getDocs(col('payments'));
    downloadCSV(`FITDESK_payments_${csvDateStamp()}.csv`, rows(snap).map(x => ({
      date: x.date || '', member: x.memberName || x.memberId || '', amount: Number(x.amount || 0), method: x.method || '', type: x.type || 'payment'
    })));
  });

  document.getElementById('exportExpensesBtn')?.addEventListener('click', async () => {
    const snap = await getDocs(col('expenses'));
    downloadCSV(`FITDESK_expenses_${csvDateStamp()}.csv`, rows(snap).map(x => ({
      date: x.date || '', category: x.category || '', amount: Number(x.amount || 0), note: x.note || ''
    })));
  });

  document.getElementById(
    'addPaymentBtn'
  )?.addEventListener(
    'click',
    openPaymentModal
  );

  document.getElementById(
    'addExpenseBtn'
  )?.addEventListener(
    'click',
    openExpenseModal
  );

  document.querySelectorAll('[data-enquiry-status]').forEach(button => {
    button.onclick = async () => {
      await updateDoc(ref('enquiries', button.dataset.enquiryStatus), { status: button.dataset.status || 'contacted', updatedAt: nowISO() });
      render();
    };
  });

  document.querySelectorAll('[data-convert-enquiry]').forEach(button => {
    button.onclick = () => convertEnquiry(button.dataset.convertEnquiry);
  });

  document.getElementById(
    'addEnquiryBtn'
  )?.addEventListener(
    'click',
    openEnquiryModal
  );

  document.getElementById(
    'addStaffBtn'
  )?.addEventListener(
    'click',
    openStaffModal
  );

  document.getElementById('exportReportsBtn')?.addEventListener('click', async () => {
    const [m,p,e] = await Promise.all([getDocs(col('members')), getDocs(col('payments')), getDocs(col('expenses'))]);
    const membersData = rows(m), paymentsData = rows(p), expensesData = rows(e);
    const revenue = paymentsData.reduce((n,x)=>n+Number(x.amount||0),0);
    const expensesTotal = expensesData.reduce((n,x)=>n+Number(x.amount||0),0);
    downloadCSV(`FITDESK_report_${csvDateStamp()}.csv`, [{
      metric:'Members', value:membersData.length
    },{
      metric:'Active Members', value:membersData.filter(x=>x.status!=='inactive').length
    },{metric:'Revenue', value:revenue},{metric:'Expenses',value:expensesTotal},{metric:'Net',value:revenue-expensesTotal},{metric:'Pending',value:membersData.reduce((n,x)=>n+Number(x.pendingAmount||0),0)}]);
  });

  document.getElementById(
    'gymSettingsForm'
  )?.addEventListener(
    'submit',
    saveSettings
  );

  document.getElementById(
    'requestPlanPayment'
  )?.addEventListener(
    'click',
    async () => {

      await addDoc(
        collection(db, 'paymentRequests'),
        {
          gymId,
          gymName: gym?.name || '',
          amount: gym?.planPrice || 3000,
          status: 'pending',
          createdAt: nowISO()
        }
      );

      alert(
        'Activation request submitted.'
      );
    }
  );
}

function bindAdmin() {

  document
    .querySelectorAll('[data-activate-gym]')
    .forEach(button => {

      button.onclick = () =>
        activateGym(
          button.dataset.activateGym
        );
    });

  document.getElementById(
    'addPlanBtn'
  )?.addEventListener(
    'click',
    openPlanModal
  );
}

/* =========================================================
   CLOCK
========================================================= */

function startClock() {
  clearInterval(clockTimer);

  const update = () => {

    const el =
      document.getElementById(
        'liveClock'
      );

    if (!el) return;

    el.textContent =
      new Date().toLocaleTimeString(
        'en-IN',
        {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        }
      );
  };

  update();

  clockTimer =
    setInterval(
      update,
      1000
    );
}

/* =========================================================
   STARTUP
========================================================= */

async function render() {

  if (!user) {
    loginScreen();
    return;
  }

  if (!userDoc) {

    const snap =
      await getDoc(
        doc(
          db,
          'users',
          user.uid
        )
      );

    userDoc =
      snap.exists()
        ? snap.data()
        : null;
  }

  /* SUPER ADMIN */

  if (
    user.email === ADMIN_EMAIL
  ) {

    if (!userDoc) {
      adminPinScreen();
      return;
    }

    if (!unlocked) {
      adminPinScreen();
      return;
    }

    if (
      !current.startsWith('admin-')
    ) {
      current = 'admin-overview';
    }

    await renderAdmin();
    return;
  }

  /* NORMAL USER */

  if (!userDoc) {

    await setDoc(
      doc(db, 'users', user.uid),
      {
        email: user.email,
        name: user.displayName || '',
        role: 'owner',
        createdAt: nowISO()
      },
      { merge: true }
    );

    userDoc = {
      email: user.email,
      name: user.displayName || '',
      role: 'owner'
    };
  }

  if (!unlocked) {

    if (!userDoc.pinHash) {
      pinSetup();
      return;
    }

    pinLogin();
    return;
  }

  await ensureGym();

  if (!gym) {
    gymSetup();
    return;
  }

  if (
    !current ||
    current.startsWith('admin-')
  ) {
    current = 'dashboard';
  }

  await renderOwner();
}

onAuthStateChanged(
  auth,
  async currentUser => {

    user = currentUser;

    unlocked = false;
    userDoc = null;
    gym = null;
    gymId = null;
    mobileMenuOpen = false;

    clearInterval(clockTimer);

    try {
      await render();
    } catch (error) {

      console.error(error);

      app.innerHTML =
        authCard(
          'Something went wrong',
          'FITDESK could not load this workspace.',
          `
            <div class="error-box">
              ${esc(
                error?.message ||
                'Unknown error'
              )}
            </div>

            <button
              class="primary-btn wide"
              onclick="location.reload()"
            >
              Reload FITDESK
            </button>
          `
        );
    }
  }
);
