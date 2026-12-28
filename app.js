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

let user = null;
let userDoc = null;
let gym = null;
let gymId = null;
let current = 'dashboard';
let previousPage = 'dashboard';
let unlocked = false;
let mobileMenuOpen = false;
let clockTimer = null;

const ADMIN_EMAIL = 'garvitmodak913@gmail.com';
const ADMIN_PIN = '070809';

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

const I18N = {
  en: {
    dashboard: 'Dashboard',
    members: 'Members',
    attendance: 'Attendance',
    memberships: 'Memberships',
    payments: 'Payments',
    expenses: 'Expenses',
    enquiries: 'Enquiries',
    staff: 'Staff',
    reports: 'Reports',
    plan: 'My Plan',
    support: 'Help & Support',
    settings: 'Settings'
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    members: 'सदस्य',
    attendance: 'उपस्थिति',
    memberships: 'मेंबरशिप',
    payments: 'भुगतान',
    expenses: 'खर्च',
    enquiries: 'पूछताछ',
    staff: 'स्टाफ',
    reports: 'रिपोर्ट',
    plan: 'मेरा प्लान',
    support: 'सहायता',
    settings: 'सेटिंग्स'
  }
};

function t(key) {
  const lang = gym?.language || userDoc?.language || 'en';
  return I18N[lang]?.[key] || I18N.en[key] || key;
}

function esc(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function money(value = 0) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

function today() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function nowTime() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function dateText(value) {
  if (!value) return '—';

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) return value;

  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function dateTimeText(value) {
  if (!value) return '—';

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) return value;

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

function monthsFrom(startDate, months) {
  const d = new Date(startDate);
  d.setMonth(d.getMonth() + Number(months || 1));
  return d.toISOString().slice(0, 10);
}

function daysLeft(date) {
  if (!date) return 0;

  const end = new Date(date);
  const now = new Date();

  end.setHours(23, 59, 59, 999);
  now.setHours(0, 0, 0, 0);

  return Math.ceil((end - now) / 86400000);
}

async function hashPin(pin) {
  const data = new TextEncoder().encode(pin);
  const hash = await crypto.subtle.digest('SHA-256', data);

  return [...new Uint8Array(hash)]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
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
        type="${esc(type)}"
        name="${esc(name)}"
        value="${esc(value)}"
        placeholder="${esc(placeholder)}"
      >
    </label>
  `;
}

function selectField(label, name, options, value = '') {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <select name="${esc(name)}">
        ${options.map(x => {
          const o = typeof x === 'string'
            ? { value: x, label: x }
            : x;

          return `
            <option
              value="${esc(o.value)}"
              ${String(o.value) === String(value) ? 'selected' : ''}
            >
              ${esc(o.label)}
            </option>
          `;
        }).join('')}
      </select>
    </label>
  `;
}

function icon(name) {
  const icons = {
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
  };

  return icons[name] || '•';
}

function brandMark(extra = '') {
  return `<div class="brand-mark ${extra}">F</div>`;
}

function authCard(title, subtitle, content) {
  return `
    <main class="auth-page">
      <section class="auth-card">
        ${brandMark()}
        <div class="brand-title">FITDESK</div>
        <div class="brand-subtitle">GYM MANAGEMENT</div>

        <h1>${esc(title)}</h1>
        <p>${esc(subtitle)}</p>

        ${content}
      </section>
    </main>
  `;
}

/* =========================
   LOGIN
========================= */

function loginScreen() {
  app.innerHTML = authCard(
    'Run your gym smarter.',
    'Professional gym management software built for modern gyms.',
    `
      <button class="primary-btn wide" id="googleLogin">
        Continue with Google
      </button>

      <div class="auth-note">
        Secure Google authentication
      </div>
    `
  );

  document.getElementById('googleLogin').onclick = async () => {
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      alert(error.message || 'Google login failed.');
    }
  };
}

/* =========================
   PREMIUM PIN KEYPAD
========================= */

function pinKeypad(
  inputId = 'pinValue',
  showEye = true
) {
  return `
    <div class="pin-wrap">

      <div class="pin-display-row">
        <div class="pin-dots" id="${inputId}Dots">
          ${[0,1,2,3,4,5].map(i =>
            `<span data-pin-dot="${i}"></span>`
          ).join('')}
        </div>

        ${
          showEye
            ? `
              <button
                type="button"
                class="pin-eye"
                id="${inputId}Eye"
                aria-label="Show PIN"
              >
                ◉
              </button>
            `
            : ''
        }
      </div>

      <input
        type="hidden"
        id="${inputId}"
        name="pin"
        value=""
      >

      <div class="pin-keypad">

        ${[1,2,3].map(n => `
          <button
            type="button"
            class="pin-key"
            data-pin-key="${n}"
          >
            ${n}
          </button>
        `).join('')}

        ${[4,5,6].map(n => `
          <button
            type="button"
            class="pin-key"
            data-pin-key="${n}"
          >
            ${n}
          </button>
        `).join('')}

        ${[7,8,9].map(n => `
          <button
            type="button"
            class="pin-key"
            data-pin-key="${n}"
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
          data-pin-key="0"
        >
          0
        </button>

        <button
          type="button"
          class="pin-key pin-back"
          data-pin-back
        >
          ←
        </button>

      </div>

      <div
        class="pin-error"
        id="${inputId}Error"
        hidden
      ></div>

    </div>
  `;
}

function bindPinKeypad(inputId, onComplete) {
  const input = document.getElementById(inputId);

  if (!input) return;

  let value = '';

  const dots = () =>
    document
      .querySelectorAll(`[data-pin-dot]`)
      .forEach((dot, index) => {
        dot.classList.toggle(
          'filled',
          index < value.length
        );
      });

  const sync = () => {
    input.value = value;
    dots();

    if (value.length === 6 && onComplete) {
      onComplete(value);
    }
  };

  document
    .querySelectorAll('[data-pin-key]')
    .forEach(button => {
      button.onclick = () => {
        if (value.length >= 6) return;

        value += button.dataset.pinKey;
        sync();
      };
    });

  const back = document.querySelector('[data-pin-back]');

  if (back) {
    back.onclick = () => {
      value = value.slice(0, -1);
      sync();
    };
  }

  const eye = document.getElementById(`${inputId}Eye`);

  if (eye) {
    eye.onclick = () => {
      const dotsBox = document.getElementById(
        `${inputId}Dots`
      );

      if (!dotsBox) return;

      dotsBox.classList.toggle('show-pin');

      if (dotsBox.classList.contains('show-pin')) {
        dotsBox.innerHTML =
          `<strong>${esc(value || '••••••')}</strong>`;
      } else {
        dotsBox.innerHTML =
          [0,1,2,3,4,5]
            .map(i => `<span data-pin-dot="${i}"></span>`)
            .join('');

        dots();
      }
    };
  }

  sync();
}

function showPinError(inputId, message) {
  const error = document.getElementById(
    `${inputId}Error`
  );

  if (!error) return;

  error.textContent = message;
  error.hidden = false;

  const dots = document.getElementById(
    `${inputId}Dots`
  );

  dots?.classList.add('pin-shake');

  setTimeout(() => {
    dots?.classList.remove('pin-shake');
  }, 450);
}

function clearPinError(inputId) {
  const error = document.getElementById(
    `${inputId}Error`
  );

  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
}

function pinSetup() {
  app.innerHTML = authCard(
    'Create your PIN',
    'Use a 6-digit PIN to protect your FITDESK workspace.',
    `
      <div class="pin-heading">
        <strong>Secure workspace</strong>
        <span>Create your private access PIN</span>
      </div>

      <form id="pinSetupForm">

        ${pinKeypad('setupPin')}

        <div class="pin-confirm-box">
          <span>Confirm PIN</span>
          <div class="pin-confirm-dots" id="confirmPinDots">
            ${[0,1,2,3,4,5]
              .map(i => `<i data-confirm-dot="${i}"></i>`)
              .join('')}
          </div>
        </div>

        <input
          type="hidden"
          id="confirmPin"
          name="confirm"
        >

        <div class="pin-confirm-keypad">
          ${[1,2,3,4,5,6,7,8,9,0]
            .map(n => `
              <button
                type="button"
                class="mini-pin-key"
                data-confirm-key="${n}"
              >
                ${n}
              </button>
            `).join('')}

          <button
            type="button"
            class="mini-pin-key"
            data-confirm-back
          >
            ←
          </button>
        </div>

        <button class="primary-btn wide" id="createPinBtn">
          Create PIN
        </button>

      </form>
    `
  );

  let confirmValue = '';

  const updateConfirm = () => {
    const input =
      document.getElementById('confirmPin');

    input.value = confirmValue;

    document
      .querySelectorAll('[data-confirm-dot]')
      .forEach((dot, index) => {
        dot.classList.toggle(
          'filled',
          index < confirmValue.length
        );
      });
  };

  document
    .querySelectorAll('[data-confirm-key]')
    .forEach(button => {
      button.onclick = () => {
        if (confirmValue.length >= 6) return;

        confirmValue += button.dataset.confirmKey;
        updateConfirm();
      };
    });

  document.querySelector(
    '[data-confirm-back]'
  ).onclick = () => {
    confirmValue = confirmValue.slice(0, -1);
    updateConfirm();
  };

  document.getElementById(
    'pinSetupForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const pin =
      document.getElementById('setupPin').value;

    const confirm =
      document.getElementById('confirmPin').value;

    if (!/^\d{6}$/.test(pin)) {
      showPinError(
        'setupPin',
        'Enter a complete 6-digit PIN.'
      );
      return;
    }

    if (!/^\d{6}$/.test(confirm)) {
      showPinError(
        'setupPin',
        'Confirm your 6-digit PIN.'
      );
      return;
    }

    if (pin !== confirm) {
      showPinError(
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
        createdAt: new Date().toISOString()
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

  bindPinKeypad(
    'setupPin',
    () => clearPinError('setupPin')
  );
}

function pinLogin() {
  app.innerHTML = authCard(
    'Welcome back',
    'Enter your 6-digit PIN to unlock FITDESK.',
    `
      <div class="pin-heading">
        <strong>${esc(
          user?.displayName || 'FITDESK Workspace'
        )}</strong>
        <span>Private workspace access</span>
      </div>

      <form id="pinLoginForm">
        ${pinKeypad('loginPin')}

        <button class="primary-btn wide" id="unlockBtn">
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
    'pinLoginForm'
  ).onsubmit = async e => {
    e.preventDefault();

    const pin =
      document.getElementById('loginPin').value;

    if (!/^\d{6}$/.test(pin)) {
      showPinError(
        'loginPin',
        'Enter your 6-digit PIN.'
      );
      return;
    }

    clearPinError('loginPin');

    const hash = await hashPin(pin);

    if (hash !== userDoc.pinHash) {
      showPinError(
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

  bindPinKeypad(
    'loginPin',
    value => {
      if (value.length === 6) {
        clearPinError('loginPin');
      }
    }
  );
}

function adminPinScreen() {
  app.innerHTML = authCard(
    'Admin access',
    'Enter your administrator PIN.',
    `
      <div class="pin-heading">
        <strong>FITDESK Super Admin</strong>
        <span>Platform control center</span>
      </div>

      <form id="adminPinForm">

        ${pinKeypad('adminPin')}

        <button class="primary-btn wide">
          Unlock Admin
        </button>

        <button
          type="button"
          class="text-btn"
          id="adminUseAnother"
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
      showPinError(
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
      email: user.email,
      role: 'superAdmin'
    };

    render();
  };

  document.getElementById(
    'adminUseAnother'
  ).onclick = async () => {
    unlocked = false;
    await signOut(auth);
  };

  bindPinKeypad(
    'adminPin',
    () => clearPinError('adminPin')
  );
}

/* =========================
   GYM SETUP
========================= */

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
          user.email || '',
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

    const gymData = {
      ownerId: user.uid,
      name: String(fd.get('name') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      timings: '06:00 AM - 10:00 PM',
      facilities: [],
      language: 'en',
      createdAt: new Date().toISOString(),
      demoStartedAt: new Date().toISOString(),
      demoDays: 7,
      status: 'demo',
      subscriptionStatus: 'demo',
      plan: 'Demo',
      planPrice: 0
    };

    if (!gymData.name) {
      alert('Enter gym name.');
      return;
    }

    const gymRef = await addDoc(
      collection(db, 'gyms'),
      gymData
    );

    gymId = gymRef.id;

    gym = {
      id: gymRef.id,
      ...gymData
    };

    await setDoc(
      doc(db, 'users', user.uid),
      {
        gymId,
        role: user.email === ADMIN_EMAIL
          ? 'superAdmin'
          : 'owner'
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

  const snap = await getDoc(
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

/* =========================
   SUBSCRIPTION
========================= */

function demoExpired() {
  if (!gym?.demoStartedAt) return false;

  if (
    gym.status === 'active' ||
    gym.subscriptionStatus === 'active'
  ) {
    return false;
  }

  const start = new Date(gym.demoStartedAt);
  const end = new Date(start);

  end.setDate(
    end.getDate() + Number(gym.demoDays || 7)
  );

  return new Date() > end;
}

function demoRemaining() {
  if (!gym?.demoStartedAt) return 7;

  const start = new Date(gym.demoStartedAt);
  const end = new Date(start);

  end.setDate(
    end.getDate() + Number(gym.demoDays || 7)
  );

  return Math.max(
    0,
    Math.ceil(
      (end - new Date()) / 86400000
    )
  );
}

function subscriptionActive() {
  return (
    gym?.status === 'active' ||
    gym?.subscriptionStatus === 'active'
  );
}

function demoBanner() {
  if (
    !gym ||
    subscriptionActive()
  ) {
    return '';
  }

  const days = demoRemaining();

  return `
    <div class="demo-banner">

      <div>
        <strong>
          ${days} day${days === 1 ? '' : 's'} left
        </strong>

        <span>
          Activate FITDESK to keep your workspace unlocked.
        </span>
      </div>

      <button
        class="small-btn"
        data-nav="my-plan"
      >
        View Plan
      </button>

    </div>
  `;
}

function subscriptionLock() {
  if (!demoExpired()) return '';

  return `
    <div class="lock-screen">

      <div class="lock-icon">🔒</div>

      <h2>Demo expired</h2>

      <p>
        Your FITDESK demo has ended.
        Activate your workspace to continue.
      </p>

      <button
        class="primary-btn"
        data-nav="my-plan"
      >
        Open My Plan
      </button>

    </div>
  `;
}

/* =========================
   GREETING / CLOCK
========================= */

function greeting() {
  const hour = new Date().getHours();

  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';

  return 'Good night';
}

function dashboardDate() {
  return new Date().toLocaleDateString(
    'en-IN',
    {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    }
  );
}

function liveClockMarkup() {
  return `
    <div class="live-clock-box">
      <strong id="liveClock">${esc(nowTime())}</strong>
      <span>${esc(dashboardDate())}</span>
    </div>
  `;
}

/* =========================
   SHELL
========================= */

function shell(
  content,
  title,
  subtitle = '',
  options = {}
) {
  const nav = isAdmin()
    ? ADMIN_NAV
    : OWNER_NAV;

  const showBack =
    options.back !== false &&
    current !== 'dashboard' &&
    current !== 'admin-overview';

  return `
    <div class="app-shell ${mobileMenuOpen ? 'menu-open' : ''}">

      <div
        class="mobile-overlay"
        id="mobileOverlay"
      ></div>

      <aside class="sidebar">

        <div class="side-brand">

          ${brandMark('small')}

          <div>
            <strong>FITDESK</strong>
            <span>GYM MANAGEMENT</span>
          </div>

        </div>

        <nav class="side-nav">

          ${nav.map(([id, label, ico]) => `
            <button
              class="nav-item ${current === id ? 'active' : ''}"
              data-nav="${esc(id)}"
            >
              <span class="nav-icon">${ico}</span>
              <span>${esc(
                id.startsWith('admin-')
                  ? label
                  : getNavLabel(id, label)
              )}</span>
            </button>
          `).join('')}

        </nav>

        <div class="side-bottom">

          <div class="profile-mini">

            <div class="avatar">
              ${esc(
                (
                  user?.displayName ||
                  user?.email ||
                  'U'
                ).charAt(0).toUpperCase()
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
                ${esc(
                  isAdmin()
                    ? 'Super Admin'
                    : 'Gym Owner'
                )}
              </span>
            </div>

          </div>

          <button
            class="signout-btn"
            id="signOutBtn"
          >
            Sign out
          </button>

        </div>

      </aside>

      <main class="main-area">

        <header class="topbar">

          <button
            class="hamburger"
            id="hamburgerBtn"
            aria-label="Menu"
          >
            <span></span>
            <span></span>
            <span></span>
          </button>

          <div class="top-title">

            <div class="top-title-line">

              ${
                showBack
                  ? `
                    <button
                      class="back-btn"
                      id="backBtn"
                      title="Back"
                    >
                      ←
                    </button>
                  `
                  : ''
              }

              <div>
                <h1>${esc(title)}</h1>

                ${
                  subtitle
                    ? `<p>${esc(subtitle)}</p>`
                    : ''
                }
              </div>

            </div>

          </div>

          <div class="top-actions">

            ${liveClockMarkup()}

            <div class="top-gym">
              ${esc(
                gym?.name ||
                (isAdmin()
                  ? 'FITDESK Admin'
                  : 'FITDESK')
              )}
            </div>

            <div class="avatar">
              ${esc(
                (
                  user?.displayName ||
                  user?.email ||
                  'U'
                ).charAt(0).toUpperCase()
              )}
            </div>

          </div>

        </header>

        <section class="page-content">

          ${demoBanner()}

          ${content}

        </section>

      </main>

    </div>
  `;
}

function getNavLabel(id, fallback) {
  const map = {
    dashboard: 'dashboard',
    members: 'members',
    attendance: 'attendance',
    memberships: 'memberships',
    payments: 'payments',
    expenses: 'expenses',
    enquiries: 'enquiries',
    staff: 'staff',
    reports: 'reports',
    'my-plan': 'plan',
    support: 'support',
    settings: 'settings'
  };

  return t(map[id]) || fallback;
}

function startClock() {
  clearInterval(clockTimer);

  clockTimer = setInterval(() => {
    const clock =
      document.getElementById('liveClock');

    if (clock) {
      clock.textContent = nowTime();
    }
  }, 1000);
}

/* =========================
   DASHBOARD
========================= */

async function dashboard() {
  if (demoExpired()) {
    return subscriptionLock();
  }

  const [
    membersSnap,
    attendanceSnap,
    membershipsSnap,
    paymentsSnap,
    expensesSnap,
    enquiriesSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('attendance')),
    getDocs(col('memberships')),
    getDocs(col('payments')),
    getDocs(col('expenses')),
    getDocs(col('enquiries'))
  ]);

  const members = rows(membersSnap);
  const attendance = rows(attendanceSnap);
  const memberships = rows(membershipsSnap);
  const payments = rows(paymentsSnap);
  const expenses = rows(expensesSnap);
  const enquiries = rows(enquiriesSnap);

  const activeMembers =
    members.filter(
      m => m.status === 'active'
    ).length;

  const todayAttendance =
    attendance.filter(
      a => a.date === today()
    ).length;

  const monthKey = today().slice(0, 7);

  const monthRevenue =
    payments
      .filter(p =>
        String(p.date || '')
          .startsWith(monthKey)
      )
      .reduce(
        (sum, p) =>
          sum + Number(p.amount || 0),
        0
      );

  const monthExpenses =
    expenses
      .filter(p =>
        String(p.date || '')
          .startsWith(monthKey)
      )
      .reduce(
        (sum, p) =>
          sum + Number(p.amount || 0),
        0
      );

  const expiring =
    memberships.filter(m => {
      const d = daysLeft(m.endDate);

      return d >= 0 && d <= 7;
    }).length;

  const pending =
    memberships.reduce(
      (sum, m) =>
        sum + Number(m.pendingAmount || 0),
      0
    );

  const firstName =
    user?.displayName?.split(' ')[0] ||
    'there';

  return `
    <div class="dashboard-hero">

      <div>
        <span class="eyebrow">
          ${esc(dashboardDate())}
        </span>

        <h2>
          ${esc(greeting())},
          ${esc(firstName)}.
        </h2>

        <p>
          Here's what's happening at
          <strong>${esc(
            gym?.name || 'your gym'
          )}</strong>
          today.
        </p>
      </div>

      <div class="hero-plan-card">

        <span>Current plan</span>

        <strong>
          ${esc(gym?.plan || 'Demo')}
        </strong>

        <small>
          ${
            subscriptionActive()
              ? 'Active'
              : `${demoRemaining()} days demo`
          }
        </small>

      </div>

    </div>

    <div class="dashboard-grid">

      ${statCard(
        'Total Members',
        members.length,
        'All registered members'
      )}

      ${statCard(
        'Active Members',
        activeMembers,
        'Currently active'
      )}

      ${statCard(
        "Today's Attendance",
        todayAttendance,
        'Check-ins today'
      )}

      ${statCard(
        'Monthly Revenue',
        money(monthRevenue),
        'This month'
      )}

      ${statCard(
        'Monthly Expenses',
        money(monthExpenses),
        'This month'
      )}

      ${statCard(
        'Pending Amount',
        money(pending),
        'Membership dues'
      )}

      ${statCard(
        'Expiring Soon',
        expiring,
        'Next 7 days'
      )}

      ${statCard(
        'Enquiries',
        enquiries.length,
        'Total leads'
      )}

    </div>

    <div class="dashboard-two">

      <section class="panel">

        <div class="panel-head">

          <div>
            <h2>Quick actions</h2>
            <p>Common gym operations</p>
          </div>

        </div>

        <div class="quick-grid">

          <button
            class="quick-card"
            data-nav="members"
          >
            <b>+ Add Member</b>
            <span>Create a new member</span>
          </button>

          <button
            class="quick-card"
            data-nav="attendance"
          >
            <b>✓ Attendance</b>
            <span>Mark today's attendance</span>
          </button>

          <button
            class="quick-card"
            data-nav="payments"
          >
            <b>₹ Payment</b>
            <span>Record a payment</span>
          </button>

          <button
            class="quick-card"
            data-nav="enquiries"
          >
            <b>✉ Enquiry</b>
            <span>Add a new lead</span>
          </button>

          <button
            class="quick-card"
            data-nav="my-plan"
          >
            <b>◇ My Plan</b>
            <span>Subscription & renewal</span>
          </button>

          <button
            class="quick-card"
            data-nav="support"
          >
            <b>? Support</b>
            <span>Get FITDESK help</span>
          </button>

        </div>

      </section>

      <section class="panel">

        <div class="panel-head">

          <div>
            <h2>Membership alerts</h2>
            <p>Members needing attention</p>
          </div>

          <button
            class="small-btn"
            data-nav="memberships"
          >
            View all
          </button>

        </div>

        ${
          memberships
            .filter(
              m => daysLeft(m.endDate) <= 7
            )
            .slice(0, 6)
            .map(m => `
              <div class="list-row">

                <div>
                  <strong>
                    ${esc(
                      m.memberName ||
                      'Member'
                    )}
                  </strong>

                  <span>
                    ${dateText(m.endDate)}
                  </span>
                </div>

                ${statusBadge(
                  daysLeft(m.endDate) < 0
                    ? 'expired'
                    : 'expiring'
                )}

              </div>
            `).join('')
          ||
          emptyState(
            'No membership alerts',
            'Everything looks good right now.'
          )
        }

      </section>

    </div>
  `;
}

function statCard(title, value, caption) {
  return `
    <div class="stat-card">

      <span>${esc(title)}</span>

      <strong>${esc(value)}</strong>

      <small>${esc(caption)}</small>

    </div>
  `;
}

function statusBadge(status) {
  const s =
    String(status || '').toLowerCase();

  let cls = 'neutral';
  let text = status || 'Unknown';

  if (s === 'active') cls = 'success';
  if (s === 'paid') cls = 'success';
  if (s === 'approved') cls = 'success';
  if (s === 'pending') cls = 'warning';
  if (s === 'expired') cls = 'danger';
  if (s === 'expiring') cls = 'warning';
  if (s === 'inactive') cls = 'danger';
  if (s === 'new') cls = 'info';
  if (s === 'demo') cls = 'info';
  if (s === 'rejected') cls = 'danger';

  return `
    <span class="badge ${cls}">
      ${esc(text)}
    </span>
  `;
}

function emptyState(title, text) {
  return `
    <div class="empty-state">
      <strong>${esc(title)}</strong>
      <span>${esc(text)}</span>
    </div>
  `;
}

/* =========================
   MEMBERS
========================= */

async function members() {
  const snap =
    await getDocs(col('members'));

  const data = rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Members</h2>
          <p>Manage your gym members</p>
        </div>

        <button
          class="primary-btn"
          id="addMemberBtn"
        >
          + Add Member
        </button>

      </div>

      <div class="toolbar">

        <input
          id="memberSearch"
          class="search-input"
          placeholder="Search name, phone or email..."
        >

        <select id="memberStatusFilter">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

      </div>

      <div id="membersTable">
        ${memberRows(data)}
      </div>

    </section>
  `;
}

function memberRows(data) {
  if (!data.length) {
    return emptyState(
      'No members yet',
      'Add your first member to start managing your gym.'
    );
  }

  return `
    <div class="table-wrap">

      <table>

        <thead>
          <tr>
            <th>Member</th>
            <th>Phone</th>
            <th>Gender</th>
            <th>Status</th>
            <th>Joined</th>
            <th></th>
          </tr>
        </thead>

        <tbody>

          ${data.map(m => `
            <tr
              data-member-row
              data-name="${esc(
                (m.name || '').toLowerCase()
              )}"
              data-phone="${esc(
                (m.phone || '').toLowerCase()
              )}"
              data-email="${esc(
                (m.email || '').toLowerCase()
              )}"
              data-status="${esc(
                m.status || ''
              )}"
            >

              <td>

                <div class="person-cell">

                  <div class="avatar">
                    ${esc(
                      (
                        m.name || 'M'
                      ).charAt(0).toUpperCase()
                    )}
                  </div>

                  <div>

                    <strong>
                      ${esc(
                        m.name || 'Unnamed'
                      )}
                    </strong>

                    <span>
                      ${esc(
                        m.email ||
                        'No email'
                      )}
                    </span>

                  </div>

                </div>

              </td>

              <td>
                ${esc(m.phone || '—')}
              </td>

              <td>
                ${esc(m.gender || '—')}
              </td>

              <td>
                ${statusBadge(
                  m.status || 'active'
                )}
              </td>

              <td>
                ${dateText(m.joinDate)}
              </td>

              <td>

                <div class="row-actions">

                  <button
                    class="icon-btn"
                    data-edit-member="${m.id}"
                  >
                    Edit
                  </button>

                  <button
                    class="icon-btn danger-btn"
                    data-delete-member="${m.id}"
                  >
                    Delete
                  </button>

                </div>

              </td>

            </tr>
          `).join('')}

        </tbody>

      </table>

    </div>
  `;
}

async function openMemberModal(id = null) {
  let data = {};

  if (id) {
    const snap =
      await getDoc(
        ref('members', id)
      );

    if (snap.exists()) {
      data = snap.data();
    }
  }

  openModal(
    id ? 'Edit Member' : 'Add Member',
    `
      <form id="memberForm">

        ${field(
          'Full name',
          'name',
          data.name || '',
          'text',
          'Member name'
        )}

        ${field(
          'Phone',
          'phone',
          data.phone || '',
          'tel',
          'Phone number'
        )}

        ${field(
          'Email',
          'email',
          data.email || '',
          'email',
          'Email'
        )}

        ${selectField(
          'Gender',
          'gender',
          ['Male', 'Female', 'Other'],
          data.gender || 'Male'
        )}

        ${selectField(
          'Status',
          'status',
          ['active', 'inactive'],
          data.status || 'active'
        )}

        ${field(
          'Join date',
          'joinDate',
          data.joinDate || today(),
          'date'
        )}

        <button class="primary-btn wide">
          ${id ? 'Save Changes' : 'Add Member'}
        </button>

      </form>
    `,
    async fd => {
      const payload = {
        name: String(
          fd.get('name') || ''
        ).trim(),

        phone: String(
          fd.get('phone') || ''
        ).trim(),

        email: String(
          fd.get('email') || ''
        ).trim(),

        gender: String(
          fd.get('gender') || ''
        ),

        status: String(
          fd.get('status') || 'active'
        ),

        joinDate: String(
          fd.get('joinDate') || today()
        ),

        updatedAt:
          new Date().toISOString()
      };

      if (!payload.name) {
        alert('Enter member name.');
        return;
      }

      if (id) {
        await updateDoc(
          ref('members', id),
          payload
        );
      } else {
        await addDoc(
          col('members'),
          {
            ...payload,
            createdAt:
              new Date().toISOString()
          }
        );
      }

      closeModal();
      render();
    }
  );
}

/* =========================
   ATTENDANCE
========================= */

async function attendance() {
  const [
    membersSnap,
    attendanceSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('attendance'))
  ]);

  const membersData =
    rows(membersSnap);

  const attendanceData =
    rows(attendanceSnap);

  const todayRows =
    attendanceData.filter(
      a => a.date === today()
    );

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Attendance</h2>
          <p>Track daily member check-ins</p>
        </div>

        <strong class="page-number">
          ${todayRows.length}
          checked in today
        </strong>

      </div>

      <div class="attendance-grid">

        ${
          membersData.length
            ? membersData.map(m => {

                const checked =
                  todayRows.some(
                    a => a.memberId === m.id
                  );

                return `
                  <div class="attendance-card">

                    <div>
                      <strong>
                        ${esc(m.name)}
                      </strong>

                      <span>
                        ${esc(m.phone || '')}
                      </span>
                    </div>

                    <button
                      class="${
                        checked
                          ? 'small-btn success-btn'
                          : 'small-btn'
                      }"
                      data-attendance="${m.id}"
                      data-checked="${checked}"
                    >
                      ${
                        checked
                          ? 'Present ✓'
                          : 'Mark Present'
                      }
                    </button>

                  </div>
                `;
              }).join('')
            : emptyState(
                'No members',
                'Add members before marking attendance.'
              )
        }

      </div>

    </section>
  `;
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

  const snap =
    await getDocs(q);

  if (checked) {
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } else if (snap.empty) {

    const member =
      await getDoc(
        ref('members', memberId)
      );

    await addDoc(
      col('attendance'),
      {
        memberId,

        memberName:
          member.exists()
            ? member.data().name
            : 'Member',

        date: today(),

        time:
          new Date().toLocaleTimeString(
            'en-IN'
          ),

        createdAt:
          new Date().toISOString()
      }
    );
  }

  render();
}

/* =========================
   MEMBERSHIPS
========================= */

async function memberships() {
  const [
    membershipsSnap,
    membersSnap
  ] = await Promise.all([
    getDocs(col('memberships')),
    getDocs(col('members'))
  ]);

  const membershipsData =
    rows(membershipsSnap);

  const membersData =
    rows(membersSnap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Memberships</h2>
          <p>Plans, expiry and pending dues</p>
        </div>

        <button
          class="primary-btn"
          id="addMembershipBtn"
        >
          + Add Membership
        </button>

      </div>

      <div class="table-wrap">

        ${
          membershipsData.length
            ? `
              <table>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Plan</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Paid</th>
                    <th>Pending</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  ${membershipsData.map(m => {

                    const left =
                      daysLeft(
                        m.endDate
                      );

                    let status = 'active';

                    if (left < 0) {
                      status = 'expired';
                    } else if (left <= 7) {
                      status = 'expiring';
                    }

                    return `
                      <tr>

                        <td>
                          ${esc(
                            m.memberName ||
                            '—'
                          )}
                        </td>

                        <td>
                          ${esc(
                            m.plan || '—'
                          )}
                        </td>

                        <td>
                          ${dateText(
                            m.startDate
                          )}
                        </td>

                        <td>
                          ${dateText(
                            m.endDate
                          )}
                        </td>

                        <td>
                          ${money(
                            m.paidAmount
                          )}
                        </td>

                        <td>
                          ${money(
                            m.pendingAmount
                          )}
                        </td>

                        <td>
                          ${statusBadge(status)}
                        </td>

                      </tr>
                    `;
                  }).join('')}

                </tbody>

              </table>
            `
            : emptyState(
                'No memberships',
                'Create a membership for a member.'
              )
        }

      </div>

    </section>
  `;
}

async function openMembershipModal() {
  const membersSnap =
    await getDocs(col('members'));

  const membersData =
    rows(membersSnap);

  const options =
    membersData.map(m => ({
      value: m.id,
      label: m.name
    }));

  if (!options.length) {
    alert('Add a member first.');
    return;
  }

  openModal(
    'Add Membership',
    `
      <form id="membershipForm">

        ${selectField(
          'Member',
          'memberId',
          options,
          options[0]?.value || ''
        )}

        ${selectField(
          'Plan',
          'plan',
          [
            'Monthly',
            'Quarterly',
            'Half Yearly',
            'Yearly'
          ],
          'Monthly'
        )}

        ${field(
          'Price',
          'price',
          '',
          'number',
          '0'
        )}

        ${field(
          'Paid amount',
          'paidAmount',
          '',
          'number',
          '0'
        )}

        ${field(
          'Start date',
          'startDate',
          today(),
          'date'
        )}

        <button class="primary-btn wide">
          Create Membership
        </button>

      </form>
    `,
    async fd => {
      const memberId =
        String(
          fd.get('memberId') || ''
        );

      const member =
        membersData.find(
          m => m.id === memberId
        );

      const plan =
        String(
          fd.get('plan') || 'Monthly'
        );

      const price =
        Number(
          fd.get('price') || 0
        );

      const paidAmount =
        Number(
          fd.get('paidAmount') || 0
        );

      const startDate =
        String(
          fd.get('startDate') || today()
        );

      const durationMap = {
        Monthly: 1,
        Quarterly: 3,
        'Half Yearly': 6,
        Yearly: 12
      };

      const endDate =
        monthsFrom(
          startDate,
          durationMap[plan] || 1
        );

      await addDoc(
        col('memberships'),
        {
          memberId,
          memberName:
            member?.name || '',
          plan,
          price,
          paidAmount,
          pendingAmount:
            Math.max(
              0,
              price - paidAmount
            ),
          startDate,
          endDate,
          status: 'active',
          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================
   PAYMENTS
========================= */

async function payments() {
  const [
    paymentsSnap,
    membersSnap
  ] = await Promise.all([
    getDocs(col('payments')),
    getDocs(col('members'))
  ]);

  const paymentsData =
    rows(paymentsSnap);

  const total =
    paymentsData.reduce(
      (sum, p) =>
        sum + Number(p.amount || 0),
      0
    );

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Payments</h2>
          <p>Track membership collections</p>
        </div>

        <div class="panel-actions">

          <strong>
            ${money(total)}
          </strong>

          <button
            class="primary-btn"
            id="addPaymentBtn"
          >
            + Record Payment
          </button>

        </div>

      </div>

      ${
        paymentsData.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Member</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Note</th>
                  </tr>
                </thead>

                <tbody>

                  ${paymentsData
                    .sort((a, b) =>
                      String(
                        b.date || ''
                      ).localeCompare(
                        String(
                          a.date || ''
                        )
                      )
                    )
                    .map(p => `
                      <tr>

                        <td>
                          ${dateText(
                            p.date
                          )}
                        </td>

                        <td>
                          ${esc(
                            p.memberName ||
                            '—'
                          )}
                        </td>

                        <td>
                          <strong>
                            ${money(
                              p.amount
                            )}
                          </strong>
                        </td>

                        <td>
                          ${esc(
                            p.method ||
                            'Cash'
                          )}
                        </td>

                        <td>
                          ${esc(
                            p.note || '—'
                          )}
                        </td>

                      </tr>
                    `)
                    .join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No payments yet',
              'Record your first payment.'
            )
      }

    </section>
  `;
}

async function openPaymentModal() {
  const [
    membersSnap,
    membershipsSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('memberships'))
  ]);

  const membersData =
    rows(membersSnap);

  const membershipsData =
    rows(membershipsSnap);

  const options =
    membersData.map(m => ({
      value: m.id,
      label: m.name
    }));

  if (!options.length) {
    alert('Add a member first.');
    return;
  }

  openModal(
    'Record Payment',
    `
      <form id="paymentForm">

        ${selectField(
          'Member',
          'memberId',
          options,
          options[0]?.value || ''
        )}

        ${field(
          'Amount',
          'amount',
          '',
          'number',
          '0'
        )}

        ${selectField(
          'Payment method',
          'method',
          [
            'Cash',
            'UPI',
            'Bank Transfer',
            'Card'
          ],
          'Cash'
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
          Save Payment
        </button>

      </form>
    `,
    async fd => {
      const memberId =
        String(
          fd.get('memberId') || ''
        );

      const member =
        membersData.find(
          m => m.id === memberId
        );

      const amount =
        Number(
          fd.get('amount') || 0
        );

      if (amount <= 0) {
        alert(
          'Enter a valid payment amount.'
        );
        return;
      }

      await addDoc(
        col('payments'),
        {
          memberId,
          memberName:
            member?.name || '',
          amount,

          method:
            String(
              fd.get('method') ||
              'Cash'
            ),

          date:
            String(
              fd.get('date') ||
              today()
            ),

          note:
            String(
              fd.get('note') || ''
            ),

          createdAt:
            new Date().toISOString()
        }
      );

      const activeMembership =
        membershipsData
          .filter(
            m => m.memberId === memberId
          )
          .sort((a, b) =>
            String(
              b.endDate || ''
            ).localeCompare(
              String(
                a.endDate || ''
              )
            )
          )[0];

      if (activeMembership) {

        const paid =
          Number(
            activeMembership.paidAmount ||
            0
          );

        const price =
          Number(
            activeMembership.price ||
            0
          );

        await updateDoc(
          ref(
            'memberships',
            activeMembership.id
          ),
          {
            paidAmount:
              paid + amount,

            pendingAmount:
              Math.max(
                0,
                price -
                  (paid + amount)
              ),

            updatedAt:
              new Date().toISOString()
          }
        );
      }

      closeModal();
      render();
    }
  );
}

/* =========================
   EXPENSES
========================= */

async function expenses() {
  const snap =
    await getDocs(
      col('expenses')
    );

  const data =
    rows(snap);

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
          <h2>Expenses</h2>
          <p>Track gym operating expenses</p>
        </div>

        <div class="panel-actions">

          <strong>
            ${money(total)}
          </strong>

          <button
            class="primary-btn"
            id="addExpenseBtn"
          >
            + Add Expense
          </button>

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
                    <th>Description</th>
                    <th>Amount</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(x => `
                    <tr>

                      <td>
                        ${dateText(x.date)}
                      </td>

                      <td>
                        ${esc(
                          x.category ||
                          'Other'
                        )}
                      </td>

                      <td>
                        ${esc(
                          x.description ||
                          '—'
                        )}
                      </td>

                      <td>
                        <strong>
                          ${money(x.amount)}
                        </strong>
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No expenses',
              'Add your first gym expense.'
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

        ${selectField(
          'Category',
          'category',
          [
            'Rent',
            'Electricity',
            'Equipment',
            'Salary',
            'Maintenance',
            'Marketing',
            'Other'
          ],
          'Other'
        )}

        ${field(
          'Amount',
          'amount',
          '',
          'number',
          '0'
        )}

        ${field(
          'Description',
          'description',
          '',
          'text',
          'Expense description'
        )}

        ${field(
          'Date',
          'date',
          today(),
          'date'
        )}

        <button class="primary-btn wide">
          Save Expense
        </button>

      </form>
    `,
    async fd => {
      const amount =
        Number(
          fd.get('amount') || 0
        );

      if (amount <= 0) {
        alert('Enter a valid amount.');
        return;
      }

      await addDoc(
        col('expenses'),
        {
          category:
            String(
              fd.get('category') ||
              'Other'
            ),

          amount,

          description:
            String(
              fd.get('description') ||
              ''
            ),

          date:
            String(
              fd.get('date') ||
              today()
            ),

          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================
   ENQUIRIES
========================= */

async function enquiries() {
  const snap =
    await getDocs(
      col('enquiries')
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Enquiries</h2>
          <p>Manage leads and follow-ups</p>
        </div>

        <button
          class="primary-btn"
          id="addEnquiryBtn"
        >
          + Add Enquiry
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
                    <th>Source</th>
                    <th>Status</th>
                    <th>Follow-up</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(x => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            x.name || '—'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          x.phone || '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          x.source ||
                          'Walk-in'
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          x.status ||
                          'new'
                        )}
                      </td>

                      <td>
                        ${dateText(
                          x.followUpDate
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No enquiries',
              'Add leads and track your follow-ups.'
            )
      }

    </section>
  `;
}

function openEnquiryModal() {
  openModal(
    'Add Enquiry',
    `
      <form id="enquiryForm">

        ${field(
          'Name',
          'name',
          '',
          'text',
          'Lead name'
        )}

        ${field(
          'Phone',
          'phone',
          '',
          'tel',
          'Phone number'
        )}

        ${selectField(
          'Source',
          'source',
          [
            'Walk-in',
            'WhatsApp',
            'Instagram',
            'Facebook',
            'Referral',
            'Other'
          ],
          'Walk-in'
        )}

        ${selectField(
          'Status',
          'status',
          [
            'new',
            'follow-up',
            'converted',
            'lost'
          ],
          'new'
        )}

        ${field(
          'Follow-up date',
          'followUpDate',
          today(),
          'date'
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
            String(
              fd.get('name') || ''
            ).trim(),

          phone:
            String(
              fd.get('phone') || ''
            ).trim(),

          source:
            String(
              fd.get('source') ||
              'Walk-in'
            ),

          status:
            String(
              fd.get('status') ||
              'new'
            ),

          followUpDate:
            String(
              fd.get('followUpDate') ||
              today()
            ),

          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================
   STAFF
========================= */

async function staff() {
  const snap =
    await getDocs(
      col('staff')
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Staff</h2>
          <p>Manage your gym team and permissions</p>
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
                    <th>Email</th>
                    <th>Role</th>
                    <th>Permissions</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(s => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            s.name || '—'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          s.email || '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          s.role ||
                          'Staff'
                        )}
                      </td>

                      <td>
                        ${esc(
                          Array.isArray(
                            s.permissions
                          )
                            ? s.permissions.join(
                                ', '
                              )
                            : 'Basic'
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No staff members',
              'Add staff and define their permissions.'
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
          'Email',
          'email',
          '',
          'email',
          'staff@gmail.com'
        )}

        ${selectField(
          'Role',
          'role',
          [
            'Manager',
            'Trainer',
            'Reception',
            'Staff'
          ],
          'Staff'
        )}

        <div class="permission-box">

          <label>
            <input
              type="checkbox"
              name="members"
              value="members"
            >
            Members
          </label>

          <label>
            <input
              type="checkbox"
              name="attendance"
              value="attendance"
            >
            Attendance
          </label>

          <label>
            <input
              type="checkbox"
              name="payments"
              value="payments"
            >
            Payments
          </label>

          <label>
            <input
              type="checkbox"
              name="enquiries"
              value="enquiries"
            >
            Enquiries
          </label>

        </div>

        <button class="primary-btn wide">
          Add Staff
        </button>

      </form>
    `,
    async fd => {

      const permissions = [
        'members',
        'attendance',
        'payments',
        'enquiries'
      ].filter(
        x => fd.get(x)
      );

      await addDoc(
        col('staff'),
        {
          name:
            String(
              fd.get('name') || ''
            ),

          email:
            String(
              fd.get('email') || ''
            ),

          role:
            String(
              fd.get('role') ||
              'Staff'
            ),

          permissions,

          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================
   REPORTS
========================= */

async function reports() {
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
    getDocs(col('attendance')),
    getDocs(col('enquiries'))
  ]);

  const membersData =
    rows(membersSnap);

  const paymentsData =
    rows(paymentsSnap);

  const expensesData =
    rows(expensesSnap);

  const attendanceData =
    rows(attendanceSnap);

  const enquiriesData =
    rows(enquiriesSnap);

  const revenue =
    paymentsData.reduce(
      (s, x) =>
        s + Number(x.amount || 0),
      0
    );

  const expensesTotal =
    expensesData.reduce(
      (s, x) =>
        s + Number(x.amount || 0),
      0
    );

  const active =
    membersData.filter(
      x => x.status === 'active'
    ).length;

  const converted =
    enquiriesData.filter(
      x => x.status === 'converted'
    ).length;

  return `
    <div class="dashboard-grid">

      ${statCard(
        'Total Revenue',
        money(revenue),
        'All recorded payments'
      )}

      ${statCard(
        'Total Expenses',
        money(expensesTotal),
        'All recorded expenses'
      )}

      ${statCard(
        'Net',
        money(
          revenue -
          expensesTotal
        ),
        'Revenue minus expenses'
      )}

      ${statCard(
        'Active Members',
        active,
        'Current members'
      )}

      ${statCard(
        'Attendance Records',
        attendanceData.length,
        'Total check-ins'
      )}

      ${statCard(
        'Converted Leads',
        converted,
        'Enquiry conversions'
      )}

    </div>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Business overview</h2>
          <p>High-level FITDESK numbers</p>
        </div>

      </div>

      <div class="report-list">

        <div>
          <span>Members</span>
          <strong>
            ${membersData.length}
          </strong>
        </div>

        <div>
          <span>Payments</span>
          <strong>
            ${paymentsData.length}
          </strong>
        </div>

        <div>
          <span>Expenses</span>
          <strong>
            ${expensesData.length}
          </strong>
        </div>

        <div>
          <span>Enquiries</span>
          <strong>
            ${enquiriesData.length}
          </strong>
        </div>

      </div>

    </section>
  `;
}

/* =========================
   MY PLAN
========================= */

async function myPlan() {
  const plan =
    gym?.plan ||
    (subscriptionActive()
      ? 'FITDESK Pro'
      : 'FITDESK Demo');

  const price =
    Number(
      gym?.planPrice ||
      gym?.price ||
      0
    );

  const validUntil =
    gym?.subscriptionEnd ||
    gym?.validUntil ||
    '';

  const active =
    subscriptionActive();

  const status =
    active
      ? 'active'
      : demoExpired()
        ? 'expired'
        : 'demo';

  return `
    <div class="plan-hero-card">

      <div>

        <span class="eyebrow">
          FITDESK subscription
        </span>

        <h2>
          ${esc(plan)}
        </h2>

        <p>
          ${
            active
              ? 'Your FITDESK workspace is active.'
              : demoExpired()
                ? 'Your demo has expired. Activation is required.'
                : 'You are currently using the FITDESK demo.'
          }
        </p>

      </div>

      ${statusBadge(status)}

    </div>

    <div class="dashboard-grid">

      ${statCard(
        'Plan Price',
        price
          ? money(price)
          : 'Set by Admin',
        active
          ? 'Current plan'
          : 'Activation price'
      )}

      ${statCard(
        'Demo Remaining',
        `${demoRemaining()} days`,
        'Trial period'
      )}

      ${statCard(
        'Validity',
        validUntil
          ? dateText(validUntil)
          : active
            ? 'Active'
            : 'Demo',
        'Subscription validity'
      )}

      ${statCard(
        'Status',
        active
          ? 'Active'
          : demoExpired()
            ? 'Expired'
            : 'Demo',
        'Workspace access'
      )}

    </div>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Renew / Activate</h2>
          <p>
            Submit a payment request to FITDESK admin.
          </p>
        </div>

      </div>

      <div class="activation-info">

        <div>
          <span>Plan</span>
          <strong>
            ${esc(plan)}
          </strong>
        </div>

        <div>
          <span>Amount</span>
          <strong>
            ${
              price
                ? money(price)
                : 'Contact FITDESK'
            }
          </strong>
        </div>

        <div>
          <span>Payment method</span>
          <strong>
            UPI / Bank Transfer
          </strong>
        </div>

      </div>

      <div class="plan-actions">

        <button
          class="primary-btn"
          id="requestPlanPayment"
        >
          Request Activation
        </button>

        <button
          class="small-btn"
          data-nav="support"
        >
          Contact Support
        </button>

      </div>

    </section>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Payment information</h2>
          <p>Use the configured FITDESK payment details.</p>
        </div>

      </div>

      <div class="activation-info">

        <div>
          <span>UPI ID</span>
          <strong>
            ${esc(
              gym?.paymentUpi ||
              'Contact FITDESK'
            )}
          </strong>
        </div>

        <div>
          <span>Account name</span>
          <strong>
            ${esc(
              gym?.paymentName ||
              'FITDESK'
            )}
          </strong>
        </div>

        <div>
          <span>Reference</span>
          <strong>
            Enter after payment
          </strong>
        </div>

      </div>

    </section>
  `;
}

function openPaymentRequestModal() {
  const amount =
    Number(
      gym?.planPrice ||
      gym?.price ||
      0
    );

  openModal(
    'Activation Request',
    `
      <form id="planRequestForm">

        ${field(
          'Plan',
          'plan',
          gym?.plan ||
          'FITDESK Pro'
        )}

        ${field(
          'Amount',
          'amount',
          amount || '',
          'number'
        )}

        ${field(
          'Payment reference',
          'reference',
          '',
          'text',
          'UTR / transaction ID'
        )}

        ${selectField(
          'Payment method',
          'method',
          [
            'UPI',
            'Bank Transfer'
          ],
          'UPI'
        )}

        ${field(
          'Note',
          'note',
          '',
          'text',
          'Optional note'
        )}

        <button class="primary-btn wide">
          Submit Payment Request
        </button>

      </form>
    `,
    async fd => {

      const reference =
        String(
          fd.get('reference') || ''
        ).trim();

      if (!reference) {
        alert(
          'Enter your payment reference.'
        );
        return;
      }

      await addDoc(
        collection(
          db,
          'paymentRequests'
        ),
        {
          gymId,
          ownerId: user.uid,
          gymName:
            gym?.name || '',
          email:
            user?.email || '',

          plan:
            String(
              fd.get('plan') ||
              gym?.plan ||
              'FITDESK Pro'
            ),

          amount:
            Number(
              fd.get('amount') || 0
            ),

          reference,

          method:
            String(
              fd.get('method') ||
              'UPI'
            ),

          note:
            String(
              fd.get('note') || ''
            ),

          status: 'pending',

          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();

      alert(
        'Payment request submitted. FITDESK admin will review it.'
      );

      render();
    }
  );
}

/* =========================
   SUPPORT
========================= */

function support() {
  const supportPhone =
    gym?.supportPhone ||
    gym?.supplierPhone ||
    '';

  const supportEmail =
    gym?.supportEmail ||
    'support@fitdesk.app';

  const supportHours =
    gym?.supportHours ||
    '10:00 AM - 7:00 PM';

  const whatsapp =
    supportPhone
      ? `https://wa.me/${String(
          supportPhone
        ).replace(/\D/g, '')}`
      : '';

  return `
    <section class="support-hero panel">

      <div>
        <span class="eyebrow">
          FITDESK SUPPORT
        </span>

        <h2>
          Need help with your gym workspace?
        </h2>

        <p>
          Our support channels are available during
          the configured support hours.
        </p>
      </div>

      <div class="support-hours-card">

        <span>Support timing</span>

        <strong>
          ${esc(supportHours)}
        </strong>

      </div>

    </section>

    <div class="support-grid">

      ${
        whatsapp
          ? `
            <a
              class="support-card"
              href="${esc(whatsapp)}"
              target="_blank"
              rel="noopener"
            >
              <strong>WhatsApp</strong>
              <span>
                Chat with FITDESK support
              </span>
            </a>
          `
          : `
            <button
              class="support-card"
              id="supportWhatsApp"
            >
              <strong>WhatsApp</strong>
              <span>
                Contact support
              </span>
            </button>
          `
      }

      ${
        supportPhone
          ? `
            <a
              class="support-card"
              href="tel:${esc(
                supportPhone
              )}"
            >
              <strong>Call Support</strong>
              <span>
                ${esc(supportPhone)}
              </span>
            </a>
          `
          : `
            <button
              class="support-card"
              id="supportCall"
            >
              <strong>Call Support</strong>
              <span>
                Support number configured by admin
              </span>
            </button>
          `
      }

      <a
        class="support-card"
        href="mailto:${esc(
          supportEmail
        )}"
      >
        <strong>Email</strong>
        <span>
          ${esc(supportEmail)}
        </span>
      </a>

      <button
        class="support-card"
        id="supportFaq"
      >
        <strong>FAQ</strong>
        <span>
          Common FITDESK questions
        </span>
      </button>

    </div>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Frequently asked</h2>
          <p>Quick answers for gym owners</p>
        </div>

      </div>

      <div class="faq-list">

        ${faqItem(
          'How do I activate FITDESK?',
          'Open My Plan, complete the payment, then submit the payment reference. The FITDESK admin can review and activate the workspace.'
        )}

        ${faqItem(
          'Can I manage members and attendance?',
          'Yes. Members, attendance, memberships, payments, expenses and enquiries are available from the main dashboard.'
        )}

        ${faqItem(
          'Can I change my gym details?',
          'Yes. Open Settings and update the gym profile.'
        )}

        ${faqItem(
          'What happens after the demo expires?',
          'The workspace becomes locked until the subscription is activated.'
        )}

      </div>

    </section>
  `;
}

function faqItem(question, answer) {
  return `
    <details class="faq-item">

      <summary>
        ${esc(question)}
        <span>+</span>
      </summary>

      <p>
        ${esc(answer)}
      </p>

    </details>
  `;
}

/* =========================
   SETTINGS
========================= */

async function settings() {
  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Gym Settings</h2>
          <p>
            Manage your gym profile and FITDESK workspace
          </p>
        </div>

      </div>

      <form
        id="gymSettingsForm"
        class="settings-form"
      >

        ${field(
          'Gym name',
          'name',
          gym?.name || '',
          'text'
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
          gym?.address || '',
          'text'
        )}

        ${field(
          'Opening hours',
          'timings',
          gym?.timings ||
            '06:00 AM - 10:00 PM',
          'text'
        )}

        ${field(
          'Facilities',
          'facilities',
          Array.isArray(
            gym?.facilities
          )
            ? gym.facilities.join(', ')
            : gym?.facilities || '',
          'text',
          'Cardio, weights, steam...'
        )}

        ${selectField(
          'Language',
          'language',
          [
            {
              value: 'en',
              label: 'English'
            },
            {
              value: 'hi',
              label: 'Hindi'
            }
          ],
          gym?.language || 'en'
        )}

        <button class="primary-btn">
          Save Changes
        </button>

      </form>

    </section>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Public Gym Profile</h2>
          <p>
            Information that can be shown on your public enquiry page.
          </p>
        </div>

        <button
          class="small-btn"
          id="previewGymProfile"
        >
          Preview
        </button>

      </div>

      <div class="activation-info">

        <div>
          <span>Gym name</span>
          <strong>
            ${esc(gym?.name || '—')}
          </strong>
        </div>

        <div>
          <span>Timings</span>
          <strong>
            ${esc(
              gym?.timings || 'Not set'
            )}
          </strong>
        </div>

        <div>
          <span>Contact</span>
          <strong>
            ${esc(
              gym?.phone || 'Not set'
            )}
          </strong>
        </div>

      </div>

    </section>

    <section class="panel activation-panel">

      <div class="panel-head">

        <div>
          <h2>FITDESK subscription</h2>
          <p>
            Demo and activation status
          </p>
        </div>

        ${statusBadge(
          subscriptionActive()
            ? 'active'
            : demoExpired()
              ? 'expired'
              : 'demo'
        )}

      </div>

      <div class="activation-info">

        <div>
          <span>Demo remaining</span>
          <strong>
            ${demoRemaining()} days
          </strong>
        </div>

        <div>
          <span>Plan</span>
          <strong>
            ${esc(
              gym?.plan || 'Demo'
            )}
          </strong>
        </div>

        <div>
          <span>Workspace ID</span>
          <strong>
            ${esc(
              gymId || '—'
            )}
          </strong>
        </div>

      </div>

      <button
        class="primary-btn"
        data-nav="my-plan"
      >
        Open My Plan
      </button>

    </section>
  `;
}

async function saveSettings(e) {
  e.preventDefault();

  const fd =
    new FormData(
      e.currentTarget
    );

  const facilities =
    String(
      fd.get('facilities') || ''
    )
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);

  const payload = {
    name:
      String(
        fd.get('name') || ''
      ).trim(),

    phone:
      String(
        fd.get('phone') || ''
      ).trim(),

    email:
      String(
        fd.get('email') || ''
      ).trim(),

    address:
      String(
        fd.get('address') || ''
      ).trim(),

    timings:
      String(
        fd.get('timings') ||
        '06:00 AM - 10:00 PM'
      ).trim(),

    facilities,

    language:
      String(
        fd.get('language') ||
        'en'
      ),

    updatedAt:
      new Date().toISOString()
  };

  await updateDoc(
    doc(db, 'gyms', gymId),
    payload
  );

  gym = {
    ...gym,
    ...payload
  };

  alert('Gym settings saved.');

  render();
}

/* =========================
   PUBLIC GYM PROFILE
========================= */

function publicGymProfile() {
  const facilities =
    Array.isArray(
      gym?.facilities
    )
      ? gym.facilities
      : [];

  return `
    <section class="public-gym-page">

      <div class="public-gym-hero">

        ${brandMark()}

        <span class="eyebrow">
          WELCOME TO
        </span>

        <h1>
          ${esc(
            gym?.name ||
            'Your Gym'
          )}
        </h1>

        <p>
          ${esc(
            gym?.publicGreeting ||
            'Start your fitness journey with us.'
          )}
        </p>

        <div class="public-live-time">
          ${esc(
            dashboardDate()
          )}
          ·
          ${esc(
            nowTime()
          )}
        </div>

      </div>

      <div class="public-gym-grid">

        <div class="public-info-card">
          <span>Address</span>
          <strong>
            ${esc(
              gym?.address ||
              'Address not available'
            )}
          </strong>
        </div>

        <div class="public-info-card">
          <span>Timings</span>
          <strong>
            ${esc(
              gym?.timings ||
              'Contact gym'
            )}
          </strong>
        </div>

        <div class="public-info-card">
          <span>Contact</span>
          <strong>
            ${esc(
              gym?.phone ||
              'Contact gym'
            )}
          </strong>
        </div>

        <div class="public-info-card">
          <span>Plans</span>
          <strong>
            ${esc(
              gym?.publicPlans ||
              'Contact gym for plans'
            )}
          </strong>
        </div>

      </div>

      ${
        facilities.length
          ? `
            <section class="panel">

              <div class="panel-head">
                <div>
                  <h2>Facilities</h2>
                  <p>Available at this gym</p>
                </div>
              </div>

              <div class="quick-grid">
                ${facilities.map(x => `
                  <div class="quick-card">
                    <b>${esc(x)}</b>
                    <span>Available facility</span>
                  </div>
                `).join('')}
              </div>

            </section>
          `
          : ''
      }

      <section class="panel public-enquiry-panel">

        <div class="panel-head">

          <div>
            <h2>Enquire now</h2>
            <p>
              Send your details to the gym.
            </p>
          </div>

        </div>

        <form id="publicEnquiryForm">

          ${field(
            'Your name',
            'name',
            '',
            'text',
            'Full name'
          )}

          ${field(
            'Phone',
            'phone',
            '',
            'tel',
            'Phone number'
          )}

          ${field(
            'Message',
            'message',
            '',
            'text',
            'I want to know about membership...'
          )}

          <button class="primary-btn">
            Send Enquiry
          </button>

        </form>

      </section>

    </section>
  `;
}

async function submitPublicEnquiry(e) {
  e.preventDefault();

  const fd =
    new FormData(
      e.currentTarget
    );

  const name =
    String(
      fd.get('name') || ''
    ).trim();

  const phone =
    String(
      fd.get('phone') || ''
    ).trim();

  const message =
    String(
      fd.get('message') || ''
    ).trim();

  if (!name || !phone) {
    alert(
      'Enter your name and phone number.'
    );
    return;
  }

  await addDoc(
    collection(
      db,
      'gyms',
      gymId,
      'publicEnquiries'
    ),
    {
      name,
      phone,
      message,
      status: 'new',
      source: 'public-profile',
      createdAt:
        new Date().toISOString()
    }
  );

  alert(
    'Your enquiry has been submitted.'
  );

  e.currentTarget.reset();
}

/* =========================
   ADMIN OVERVIEW
========================= */

async function adminOverview() {
  const gymsSnap =
    await getDocs(
      collection(db, 'gyms')
    );

  const usersSnap =
    await getDocs(
      collection(db, 'users')
    );

  const requestsSnap =
    await getDocs(
      collection(db, 'paymentRequests')
    );

  const gymsData =
    rows(gymsSnap);

  const usersData =
    rows(usersSnap);

  const requests =
    rows(requestsSnap);

  const pending =
    requests.filter(
      x => x.status === 'pending'
    ).length;

  return `
    <div class="dashboard-hero">

      <div>
        <span class="eyebrow">
          FITDESK CONTROL CENTER
        </span>

        <h2>
          Super Admin
        </h2>

        <p>
          Manage gyms, plans, activations and platform settings.
        </p>
      </div>

      <div class="hero-plan-card">
        <span>Platform</span>
        <strong>FITDESK</strong>
        <small>Admin Control</small>
      </div>

    </div>

    <div class="dashboard-grid">

      ${statCard(
        'Total Gyms',
        gymsData.length,
        'Registered workspaces'
      )}

      ${statCard(
        'Users',
        usersData.length,
        'FITDESK accounts'
      )}

      ${statCard(
        'Active Gyms',
        gymsData.filter(
          g => g.status === 'active'
        ).length,
        'Activated workspaces'
      )}

      ${statCard(
        'Demo Gyms',
        gymsData.filter(
          g => g.status !== 'active'
        ).length,
        'Trial workspaces'
      )}

      ${statCard(
        'Payment Requests',
        requests.length,
        'All requests'
      )}

      ${statCard(
        'Pending Requests',
        pending,
        'Needs review'
      )}

    </div>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Admin actions</h2>
          <p>Platform management</p>
        </div>

      </div>

      <div class="quick-grid">

        <button
          class="quick-card"
          data-nav="admin-plans"
        >
          <b>◇ Manage Plans</b>
          <span>Set FITDESK pricing</span>
        </button>

        <button
          class="quick-card"
          data-nav="admin-payments"
        >
          <b>₹ Payment Requests</b>
          <span>Review activations</span>
        </button>

        <button
          class="quick-card"
          data-nav="admin-support"
        >
          <b>? Support Settings</b>
          <span>Manage support channels</span>
        </button>

        <button
          class="quick-card"
          data-nav="admin-settings"
        >
          <b>⚙ System Settings</b>
          <span>Platform controls</span>
        </button>

      </div>

    </section>
  `;
}

/* =========================
   ADMIN GYMS
========================= */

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
          <p>Manage FITDESK customers</p>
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
                    <th>Created</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(g => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            g.name || '—'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          g.email || '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          g.phone || '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          g.plan || 'Demo'
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          g.status || 'demo'
                        )}
                      </td>

                      <td>
                        ${dateText(
                          g.createdAt
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No gyms',
              'No customer gyms registered yet.'
            )
      }

    </section>
  `;
}

/* =========================
   ADMIN PLANS
========================= */

async function getPlans() {
  const snap =
    await getDocs(
      collection(db, 'platformPlans')
    );

  return rows(snap);
}

async function adminPlans() {
  const data =
    await getPlans();

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>FITDESK Plans</h2>
          <p>
            Create and manage subscription plans.
          </p>
        </div>

        <button
          class="primary-btn"
          id="addPlanBtn"
        >
          + Add Plan
        </button>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Price</th>
                    <th>Validity</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(p => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            p.name ||
                            'Plan'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${money(
                          p.price
                        )}
                      </td>

                      <td>
                        ${esc(
                          p.validity ||
                          'Monthly'
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          p.status ||
                          'active'
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No plans configured',
              'Create your first FITDESK subscription plan.'
            )
      }

    </section>
  `;
}

function openPlanModal() {
  openModal(
    'Create FITDESK Plan',
    `
      <form id="planForm">

        ${field(
          'Plan name',
          'name',
          '',
          'text',
          'FITDESK Pro'
        )}

        ${field(
          'Price',
          'price',
          '',
          'number',
          '3000'
        )}

        ${selectField(
          'Validity',
          'validity',
          [
            'Monthly',
            'Quarterly',
            'Half Yearly',
            'Yearly'
          ],
          'Monthly'
        )}

        ${selectField(
          'Status',
          'status',
          [
            'active',
            'inactive'
          ],
          'active'
        )}

        <button class="primary-btn wide">
          Save Plan
        </button>

      </form>
    `,
    async fd => {

      const name =
        String(
          fd.get('name') || ''
        ).trim();

      if (!name) {
        alert('Enter plan name.');
        return;
      }

      await addDoc(
        collection(
          db,
          'platformPlans'
        ),
        {
          name,

          price:
            Number(
              fd.get('price') || 0
            ),

          validity:
            String(
              fd.get('validity') ||
              'Monthly'
            ),

          status:
            String(
              fd.get('status') ||
              'active'
            ),

          createdAt:
            new Date().toISOString()
        }
      );

      closeModal();
      render();
    }
  );
}

/* =========================
   ADMIN SUBSCRIPTIONS
========================= */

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
          <p>
            Manage plans and activation.
          </p>
        </div>

      </div>

      <div class="table-wrap">

        <table>

          <thead>
            <tr>
              <th>Gym</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Demo</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>

            ${data.map(g => `
              <tr>

                <td>
                  <strong>
                    ${esc(
                      g.name || '—'
                    )}
                  </strong>
                </td>

                <td>
                  ${esc(
                    g.plan || 'Demo'
                  )}
                </td>

                <td>
                  ${statusBadge(
                    g.status || 'demo'
                  )}
                </td>

                <td>
                  ${
                    g.demoStartedAt
                      ? `${demoDaysFor(g)} days`
                      : '—'
                  }
                </td>

                <td>

                  <button
                    class="small-btn"
                    data-activate-gym="${g.id}"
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

function demoDaysFor(g) {
  if (!g.demoStartedAt) return 0;

  const end =
    new Date(
      g.demoStartedAt
    );

  end.setDate(
    end.getDate() +
    Number(
      g.demoDays || 7
    )
  );

  return Math.max(
    0,
    Math.ceil(
      (end - new Date()) /
      86400000
    )
  );
}

async function activateGym(id) {
  const plan =
    await chooseAdminPlan();

  const payload = {
    status: 'active',
    subscriptionStatus: 'active',
    activatedAt:
      new Date().toISOString()
  };

  if (plan) {
    payload.plan = plan.name;
    payload.planPrice =
      Number(plan.price || 0);
  }

  await updateDoc(
    doc(db, 'gyms', id),
    payload
  );

  await addDoc(
    collection(db, 'adminLogs'),
    {
      action:
        'gym_activated',

      gymId: id,

      adminEmail:
        user.email,

      createdAt:
        new Date().toISOString()
    }
  );

  render();
}

async function chooseAdminPlan() {
  try {
    const plans =
      await getPlans();

    if (!plans.length) {
      return null;
    }

    const activePlans =
      plans.filter(
        p =>
          p.status !== 'inactive'
      );

    if (!activePlans.length) {
      return null;
    }

    const selected =
      prompt(
        `Enter plan number:\n\n${
          activePlans
            .map(
              (p, i) =>
                `${i + 1}. ${p.name} - ${money(p.price)}`
            )
            .join('\n')
        }`
      );

    const index =
      Number(selected) - 1;

    return activePlans[index] || null;
  } catch {
    return null;
  }
}

/* =========================
   ADMIN PAYMENT REQUESTS
========================= */

async function adminPayments() {
  const snap =
    await getDocs(
      collection(
        db,
        'paymentRequests'
      )
    );

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Payment Requests</h2>
          <p>
            Review gym activation and renewal requests.
          </p>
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
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(p => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            p.gymName ||
                            '—'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          p.plan || '—'
                        )}
                      </td>

                      <td>
                        ${money(
                          p.amount
                        )}
                      </td>

                      <td>
                        ${esc(
                          p.reference ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          p.status ||
                          'pending'
                        )}
                      </td>

                      <td>

                        ${
                          p.status ===
                          'pending'
                            ? `
                              <div class="row-actions">

                                <button
                                  class="small-btn"
                                  data-approve-request="${p.id}"
                                >
                                  Approve
                                </button>

                                <button
                                  class="icon-btn danger-btn"
                                  data-reject-request="${p.id}"
                                >
                                  Reject
                                </button>

                              </div>
                            `
                            : '—'
                        }

                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No payment requests',
              'New activation requests will appear here.'
            )
      }

    </section>
  `;
}

async function approvePaymentRequest(id) {
  const requestSnap =
    await getDoc(
      doc(
        db,
        'paymentRequests',
        id
      )
    );

  if (!requestSnap.exists()) {
    alert('Payment request not found.');
    return;
  }

  const request =
    requestSnap.data();

  if (!request.gymId) {
    alert('Gym ID missing.');
    return;
  }

  await updateDoc(
    doc(
      db,
      'gyms',
      request.gymId
    ),
    {
      status: 'active',
      subscriptionStatus: 'active',
      plan:
        request.plan ||
        'FITDESK Pro',
      planPrice:
        Number(
          request.amount || 0
        ),
      activatedAt:
        new Date().toISOString()
    }
  );

  await updateDoc(
    doc(
      db,
      'paymentRequests',
      id
    ),
    {
      status: 'approved',
      reviewedBy:
        user.email,
      reviewedAt:
        new Date().toISOString()
    }
  );

  await addDoc(
    collection(db, 'adminLogs'),
    {
      action:
        'payment_approved',
      gymId:
        request.gymId,
      requestId: id,
      adminEmail:
        user.email,
      createdAt:
        new Date().toISOString()
    }
  );

  render();
}

async function rejectPaymentRequest(id) {
  await updateDoc(
    doc(
      db,
      'paymentRequests',
      id
    ),
    {
      status: 'rejected',
      reviewedBy:
        user.email,
      reviewedAt:
        new Date().toISOString()
    }
  );

  render();
}

/* =========================
   ADMIN SUPPORT
========================= */

async function adminSupport() {
  const snap =
    await getDoc(
      doc(
        db,
        'platformSettings',
        'support'
      )
    );

  const data =
    snap.exists()
      ? snap.data()
      : {};

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Support Settings</h2>
          <p>
            Configure support details shown to gym owners.
          </p>
        </div>

      </div>

      <form
        id="supportSettingsForm"
        class="settings-form"
      >

        ${field(
          'WhatsApp / phone',
          'phone',
          data.phone || '',
          'tel',
          '9876543210'
        )}

        ${field(
          'Support email',
          'email',
          data.email ||
            'support@fitdesk.app',
          'email'
        )}

        ${field(
          'Support timing',
          'hours',
          data.hours ||
            '10:00 AM - 7:00 PM',
          'text'
        )}

        ${field(
          'WhatsApp message',
          'message',
          data.message ||
            'Hi FITDESK Support, I need help.',
          'text'
        )}

        <button class="primary-btn">
          Save Support Settings
        </button>

      </form>

    </section>
  `;
}

async function saveAdminSupport(e) {
  e.preventDefault();

  const fd =
    new FormData(
      e.currentTarget
    );

  await setDoc(
    doc(
      db,
      'platformSettings',
      'support'
    ),
    {
      phone:
        String(
          fd.get('phone') || ''
        ).trim(),

      email:
        String(
          fd.get('email') || ''
        ).trim(),

      hours:
        String(
          fd.get('hours') || ''
        ).trim(),

      message:
        String(
          fd.get('message') || ''
        ).trim(),

      updatedAt:
        new Date().toISOString()
    },
    { merge: true }
  );

  alert(
    'Support settings saved.'
  );

  render();
}

/* =========================
   ADMIN SETTINGS
========================= */

async function adminSettings() {
  const supportSnap =
    await getDoc(
      doc(
        db,
        'platformSettings',
        'support'
      )
    );

  const paymentSnap =
    await getDoc(
      doc(
        db,
        'platformSettings',
        'payment'
      )
    );

  const support =
    supportSnap.exists()
      ? supportSnap.data()
      : {};

  const payment =
    paymentSnap.exists()
      ? paymentSnap.data()
      : {};

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Super Admin Settings</h2>
          <p>
            FITDESK platform configuration
          </p>
        </div>

      </div>

      <div class="activation-info">

        <div>
          <span>Admin account</span>
          <strong>
            ${esc(ADMIN_EMAIL)}
          </strong>
        </div>

        <div>
          <span>Platform</span>
          <strong>FITDESK</strong>
        </div>

        <div>
          <span>Version</span>
          <strong>2026.12</strong>
        </div>

      </div>

    </section>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>UPI / Payment Settings</h2>
          <p>
            Payment details used for FITDESK activation.
          </p>
        </div>

      </div>

      <form
        id="adminPaymentSettingsForm"
        class="settings-form"
      >

        ${field(
          'UPI ID',
          'upi',
          payment.upi || '',
          'text',
          'yourname@upi'
        )}

        ${field(
          'Account name',
          'name',
          payment.name ||
            'FITDESK',
          'text'
        )}

        ${field(
          'Bank details',
          'bank',
          payment.bank || '',
          'text',
          'Optional'
        )}

        <button class="primary-btn">
          Save Payment Settings
        </button>

      </form>

    </section>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Language</h2>
          <p>
            Current UI language foundation.
          </p>
        </div>

      </div>

      <div class="activation-info">

        <div>
          <span>Available</span>
          <strong>
            English / Hindi
          </strong>
        </div>

        <div>
          <span>Architecture</span>
          <strong>
            Centralized labels
          </strong>
        </div>

        <div>
          <span>Future</span>
          <strong>
            More languages
          </strong>
        </div>

      </div>

    </section>

    <section class="panel">

      <div class="warning-box">
        Admin PIN and privileged actions are still
        prototype-level client-side controls.
        Before commercial launch, move privileged
        authorization to Firebase Security Rules /
        server-side validation.
      </div>

    </section>
  `;
}

async function saveAdminPaymentSettings(e) {
  e.preventDefault();

  const fd =
    new FormData(
      e.currentTarget
    );

  await setDoc(
    doc(
      db,
      'platformSettings',
      'payment'
    ),
    {
      upi:
        String(
          fd.get('upi') || ''
        ).trim(),

      name:
        String(
          fd.get('name') ||
          'FITDESK'
        ).trim(),

      bank:
        String(
          fd.get('bank') || ''
        ).trim(),

      updatedAt:
        new Date().toISOString()
    },
    { merge: true }
  );

  alert(
    'Payment settings saved.'
  );

  render();
}

/* =========================
   ADMIN LOGS
========================= */

async function adminLogs() {
  let snap;

  try {
    snap =
      await getDocs(
        query(
          collection(
            db,
            'adminLogs'
          ),
          orderBy(
            'createdAt',
            'desc'
          ),
          limit(100)
        )
      );
  } catch {
    snap =
      await getDocs(
        collection(
          db,
          'adminLogs'
        )
      );
  }

  const data =
    rows(snap);

  return `
    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Admin Logs</h2>
          <p>
            Platform activity
          </p>
        </div>

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Admin</th>
                    <th>Gym ID</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(x => `
                    <tr>

                      <td>
                        ${dateTimeText(
                          x.createdAt
                        )}
                      </td>

                      <td>
                        ${esc(
                          x.action ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          x.adminEmail ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          x.gymId ||
                          '—'
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No logs',
              'Platform activity will appear here.'
            )
      }

    </section>
  `;
}

/* =========================
   MODAL
========================= */

function openModal(
  title,
  body,
  submitHandler
) {
  const wrap =
    document.createElement(
      'div'
    );

  wrap.className =
    'modalback';

  wrap.innerHTML = `
    <div class="modal">

      <div class="modal-head">

        <div>
          <h2>
            ${esc(title)}
          </h2>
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

  document.body.appendChild(
    wrap
  );

  wrap.querySelector(
    '.modal-close'
  ).onclick = () => {
    wrap.remove();
  };

  wrap.onclick = e => {
    if (
      e.target === wrap
    ) {
      wrap.remove();
    }
  };

  const form =
    wrap.querySelector(
      'form'
    );

  if (
    form &&
    submitHandler
  ) {
    form.onsubmit =
      async e => {
        e.preventDefault();

        try {
          const fd =
            new FormData(
              form
            );

          await submitHandler(
            fd
          );
        } catch (error) {
          console.error(
            error
          );

          alert(
            error.message ||
            'Something went wrong.'
          );
        }
      };
  }
}

function closeModal() {
  const modals =
    document.querySelectorAll(
      '.modalback'
    );

  if (modals.length) {
    modals[
      modals.length - 1
    ].remove();
  }
}

/* =========================
   OWNER RENDER
========================= */

async function renderOwner() {
  let content = '';
  let title = '';
  let subtitle = '';

  switch (current) {

    case 'dashboard':
      title = 'Dashboard';
      subtitle =
        'Your gym at a glance';
      content =
        await dashboard();
      break;

    case 'members':
      title = 'Members';
      subtitle =
        'Manage your gym members';
      content =
        await members();
      break;

    case 'attendance':
      title = 'Attendance';
      subtitle =
        'Track member check-ins';
      content =
        await attendance();
      break;

    case 'memberships':
      title = 'Memberships';
      subtitle =
        'Plans, renewals and expiry';
      content =
        await memberships();
      break;

    case 'payments':
      title = 'Payments';
      subtitle =
        'Manage collections';
      content =
        await payments();
      break;

    case 'expenses':
      title = 'Expenses';
      subtitle =
        'Track gym spending';
      content =
        await expenses();
      break;

    case 'enquiries':
      title = 'Enquiries';
      subtitle =
        'Manage leads and follow-ups';
      content =
        await enquiries();
      break;

    case 'staff':
      title = 'Staff';
      subtitle =
        'Manage your gym team';
      content =
        await staff();
      break;

    case 'reports':
      title = 'Reports';
      subtitle =
        'Business insights';
      content =
        await reports();
      break;

    case 'my-plan':
      title = 'My Plan';
      subtitle =
        'Subscription and activation';
      content =
        await myPlan();
      break;

    case 'support':
      title = 'Help & Support';
      subtitle =
        'FITDESK assistance';
      content =
        support();
      break;

    case 'settings':
      title = 'Settings';
      subtitle =
        'Gym and workspace settings';
      content =
        await settings();
      break;

    case 'public-profile':
      title = 'Public Gym Profile';
      subtitle =
        'Gym enquiry page';
      content =
        publicGymProfile();
      break;

    default:
      current =
        'dashboard';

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

/* =========================
   ADMIN RENDER
========================= */

async function renderAdmin() {
  let content = '';
  let title = '';
  let subtitle = '';

  switch (current) {

    case 'admin-overview':
      title = 'Super Admin';
      subtitle =
        'FITDESK platform overview';
      content =
        await adminOverview();
      break;

    case 'admin-gyms':
      title = 'Gyms';
      subtitle =
        'Manage FITDESK customers';
      content =
        await adminGyms();
      break;

    case 'admin-plans':
      title = 'Plans';
      subtitle =
        'Manage FITDESK pricing';
      content =
        await adminPlans();
      break;

    case 'admin-subscriptions':
      title = 'Subscriptions';
      subtitle =
        'Manage plans and activation';
      content =
        await adminSubscriptions();
      break;

    case 'admin-payments':
      title = 'Payment Requests';
      subtitle =
        'Platform billing';
      content =
        await adminPayments();
      break;

    case 'admin-support':
      title = 'Support';
      subtitle =
        'Support configuration';
      content =
        await adminSupport();
      break;

    case 'admin-logs':
      title = 'Logs';
      subtitle =
        'Platform activity';
      content =
        await adminLogs();
      break;

    case 'admin-settings':
      title = 'Settings';
      subtitle =
        'Platform configuration';
      content =
        await adminSettings();
      break;

    default:
      current =
        'admin-overview';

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

/* =========================
   COMMON BINDINGS
========================= */

function bindCommon() {
  document
    .querySelectorAll(
      '[data-nav]'
    )
    .forEach(btn => {

      btn.onclick = () => {

        if (
          current !==
          btn.dataset.nav
        ) {
          previousPage =
            current;
        }

        current =
          btn.dataset.nav;

        mobileMenuOpen =
          false;

        render();
      };
    });

  const hamburger =
    document.getElementById(
      'hamburgerBtn'
    );

  const overlay =
    document.getElementById(
      'mobileOverlay'
    );

  if (hamburger) {
    hamburger.onclick =
      () => {

        mobileMenuOpen =
          !mobileMenuOpen;

        document
          .querySelector(
            '.app-shell'
          )
          ?.classList.toggle(
            'menu-open',
            mobileMenuOpen
          );
      };
  }

  if (overlay) {
    overlay.onclick =
      () => {

        mobileMenuOpen =
          false;

        document
          .querySelector(
            '.app-shell'
          )
          ?.classList.remove(
            'menu-open'
          );
      };
  }

  const backBtn =
    document.getElementById(
      'backBtn'
    );

  if (backBtn) {
    backBtn.onclick =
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
      };
  }

  const signOutBtn =
    document.getElementById(
      'signOutBtn'
    );

  if (signOutBtn) {
    signOutBtn.onclick =
      async () => {

        unlocked =
          false;

        userDoc =
          null;

        gym =
          null;

        gymId =
          null;

        mobileMenuOpen =
          false;

        clearInterval(
          clockTimer
        );

        await signOut(
          auth
        );
      };
  }

  startClock();
}

/* =========================
   OWNER BINDINGS
========================= */

function bindOwner() {

  const addMemberBtn =
    document.getElementById(
      'addMemberBtn'
    );

  if (addMemberBtn) {
    addMemberBtn.onclick =
      () =>
        openMemberModal();
  }

  document
    .querySelectorAll(
      '[data-edit-member]'
    )
    .forEach(btn => {

      btn.onclick =
        () =>
          openMemberModal(
            btn.dataset.editMember
          );
    });

  document
    .querySelectorAll(
      '[data-delete-member]'
    )
    .forEach(btn => {

      btn.onclick =
        async () => {

          const ok =
            confirm(
              'Delete this member? This action cannot be undone.'
            );

          if (!ok) return;

          await deleteDoc(
            ref(
              'members',
              btn.dataset
                .deleteMember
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

  function filterMembers() {

    const q =
      String(
        search?.value || ''
      )
        .toLowerCase()
        .trim();

    const selectedStatus =
      String(
        status?.value || ''
      );

    document
      .querySelectorAll(
        '[data-member-row]'
      )
      .forEach(row => {

        const matchesSearch =
          !q ||
          row.dataset.name
            .includes(q) ||
          row.dataset.phone
            .includes(q) ||
          row.dataset.email
            .includes(q);

        const matchesStatus =
          !selectedStatus ||
          row.dataset.status ===
            selectedStatus;

        row.style.display =
          matchesSearch &&
          matchesStatus
            ? ''
            : 'none';
      });
  }

  if (search) {
    search.oninput =
      filterMembers;
  }

  if (status) {
    status.onchange =
      filterMembers;
  }

  document
    .querySelectorAll(
      '[data-attendance]'
    )
    .forEach(btn => {

      btn.onclick =
        () =>
          markAttendance(
            btn.dataset
              .attendance,
            btn.dataset
              .checked ===
              'true'
          );
    });

  const addMembershipBtn =
    document.getElementById(
      'addMembershipBtn'
    );

  if (addMembershipBtn) {
    addMembershipBtn.onclick =
      openMembershipModal;
  }

  const addPaymentBtn =
    document.getElementById(
      'addPaymentBtn'
    );

  if (addPaymentBtn) {
    addPaymentBtn.onclick =
      openPaymentModal;
  }

  const addExpenseBtn =
    document.getElementById(
      'addExpenseBtn'
    );

  if (addExpenseBtn) {
    addExpenseBtn.onclick =
      openExpenseModal;
  }

  const addEnquiryBtn =
    document.getElementById(
      'addEnquiryBtn'
    );

  if (addEnquiryBtn) {
    addEnquiryBtn.onclick =
      openEnquiryModal;
  }

  const addStaffBtn =
    document.getElementById(
      'addStaffBtn'
    );

  if (addStaffBtn) {
    addStaffBtn.onclick =
      openStaffModal;
  }

  const settingsForm =
    document.getElementById(
      'gymSettingsForm'
    );

  if (settingsForm) {
    settingsForm.onsubmit =
      saveSettings;
  }

  const requestPlanPayment =
    document.getElementById(
      'requestPlanPayment'
    );

  if (requestPlanPayment) {
    requestPlanPayment.onclick =
      openPaymentRequestModal;
  }

  const previewGymProfile =
    document.getElementById(
      'previewGymProfile'
    );

  if (previewGymProfile) {
    previousPage =
      current;

    current =
      'public-profile';

    render();
  }

  const publicForm =
    document.getElementById(
      'publicEnquiryForm'
    );

  if (publicForm) {
    publicForm.onsubmit =
      submitPublicEnquiry;
  }
}

/* =========================
   ADMIN BINDINGS
========================= */

function bindAdmin() {

  document
    .querySelectorAll(
      '[data-activate-gym]'
    )
    .forEach(btn => {

      btn.onclick =
        () =>
          activateGym(
            btn.dataset
              .activateGym
          );
    });

  document
    .querySelectorAll(
      '[data-approve-request]'
    )
    .forEach(btn => {

      btn.onclick =
        () =>
          approvePaymentRequest(
            btn.dataset
              .approveRequest
          );
    });

  document
    .querySelectorAll(
      '[data-reject-request]'
    )
    .forEach(btn => {

      btn.onclick =
        () => {

          const ok =
            confirm(
              'Reject this payment request?'
            );

          if (ok) {
            rejectPaymentRequest(
              btn.dataset
                .rejectRequest
            );
          }
        };
    });

  const addPlanBtn =
    document.getElementById(
      'addPlanBtn'
    );

  if (addPlanBtn) {
    addPlanBtn.onclick =
      openPlanModal;
  }

  const supportForm =
    document.getElementById(
      'supportSettingsForm'
    );

  if (supportForm) {
    supportForm.onsubmit =
      saveAdminSupport;
  }

  const paymentSettingsForm =
    document.getElementById(
      'adminPaymentSettingsForm'
    );

  if (paymentSettingsForm) {
    paymentSettingsForm.onsubmit =
      saveAdminPaymentSettings;
  }
}

/* =========================
   AUTH / STARTUP
========================= */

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

  /*
   * Super Admin gets a dedicated PIN
   * screen. No admin selection option
   * is shown to normal users.
   */

  if (
    user.email ===
    ADMIN_EMAIL
  ) {

    if (!userDoc) {

      userDoc = {
        email:
          user.email,
        role:
          'superAdmin'
      };

      adminPinScreen();
      return;
    }

    if (
      userDoc.role !==
      'superAdmin'
    ) {

      userDoc = {
        ...userDoc,
        role:
          'superAdmin'
      };
    }

    if (!unlocked) {
      adminPinScreen();
      return;
    }

    if (
      !current.startsWith(
        'admin-'
      )
    ) {
      current =
        'admin-overview';
    }

    await renderAdmin();
    return;
  }

  /*
   * Normal owner account
   */

  if (!userDoc) {

    app.innerHTML =
      authCard(
        'Account setup',
        'Your FITDESK account is being prepared.',
        `
          <button
            class="primary-btn wide"
            id="createAccount"
          >
            Continue
          </button>
        `
      );

    document.getElementById(
      'createAccount'
    ).onclick =
      async () => {

        await setDoc(
          doc(
            db,
            'users',
            user.uid
          ),
          {
            email:
              user.email,
            name:
              user.displayName ||
              '',
            role:
              'owner',
            createdAt:
              new Date().toISOString()
          },
          {
            merge: true
          }
        );

        const snap =
          await getDoc(
            doc(
              db,
              'users',
              user.uid
            )
          );

        userDoc =
          snap.data();

        render();
      };

    return;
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
    current.startsWith(
      'admin-'
    )
  ) {
    current =
      'dashboard';
  }

  await renderOwner();
}

onAuthStateChanged(
  auth,
  async currentUser => {

    user =
      currentUser;

    unlocked =
      false;

    userDoc =
      null;

    gym =
      null;

    gymId =
      null;

    mobileMenuOpen =
      false;

    clearInterval(
      clockTimer
    );

    try {
      await render();
    } catch (error) {

      console.error(
        error
      );

      app.innerHTML =
        authCard(
          'Something went wrong',
          'FITDESK could not load this workspace.',
          `
            <div class="error-box">
              ${esc(
                error.message ||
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
