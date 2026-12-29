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


// ============================================================
// BASIC HELPERS
// ============================================================

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}


function money(value) {
  const amount = Number(value || 0);

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}


function today() {
  return new Date().toISOString().slice(0, 10);
}


function nowISO() {
  return new Date().toISOString();
}


function dateText(value) {
  const date = asDate(value);

  if (!date) return '—';

  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}


function dateTimeText(value) {
  const date = asDate(value);

  if (!date) return '—';

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}


function col(name) {
  return collection(db, name);
}


function ref(name, id) {
  return doc(db, name, id);
}


function rows(snapshot) {
  return snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));
}


function monthsFrom(dateValue, months) {
  const date = asDate(dateValue) || new Date();

  const result = new Date(date);
  result.setMonth(result.getMonth() + Number(months || 0));

  return result;
}


// ============================================================
// FIRESTORE DATE HELPERS
// ============================================================

function asDate(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return new Date(value);
  }

  if (
    typeof value === 'object' &&
    typeof value.toDate === 'function'
  ) {
    return value.toDate();
  }

  if (
    typeof value === 'object' &&
    value.seconds != null
  ) {
    return new Date(
      Number(value.seconds) * 1000 +
      Math.floor(
        Number(value.nanoseconds || 0) / 1000000
      )
    );
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : date;
}


function daysLeft(date) {
  const end = asDate(date);

  if (!end) return 0;

  end.setHours(23, 59, 59, 999);

  const now = new Date();

  now.setHours(0, 0, 0, 0);

  return Math.ceil(
    (end - now) / 86400000
  );
}


// ============================================================
// PIN
// ============================================================

async function hashPin(pin) {
  const data = new TextEncoder().encode(String(pin));

  const hashBuffer =
    await crypto.subtle.digest(
      'SHA-256',
      data
    );

  return Array.from(
    new Uint8Array(hashBuffer)
  )
    .map(byte =>
      byte.toString(16).padStart(2, '0')
    )
    .join('');
}


// ============================================================
// BRAND
// ============================================================

function icon() {
  return `
    <img
      src="${BRAND.icon}"
      alt="FITDESK"
      class="brand-icon"
      onerror="this.style.display='none'"
    />
  `;
}


function brandMark() {
  return `
    <div class="brand-mark">
      <img
        src="${BRAND.logo}"
        alt="FITDESK"
        onerror="
          this.style.display='none';
          this.nextElementSibling.style.display='flex';
        "
      />

      <span
        class="brand-fallback"
        style="display:none"
      >
        FD
      </span>
    </div>
  `;
}


// ============================================================
// FORM HELPERS
// ============================================================

function field(
  id,
  label,
  type = 'text',
  value = '',
  placeholder = '',
  required = false
) {
  return `
    <div class="field">
      <label for="${esc(id)}">
        ${esc(label)}
      </label>

      <input
        id="${esc(id)}"
        type="${esc(type)}"
        value="${esc(value)}"
        placeholder="${esc(placeholder)}"
        ${required ? 'required' : ''}
      />
    </div>
  `;
}


function selectField(
  id,
  label,
  options = [],
  selected = ''
) {
  return `
    <div class="field">
      <label for="${esc(id)}">
        ${esc(label)}
      </label>

      <select id="${esc(id)}">
        ${options.map(option => `
          <option
            value="${esc(option.value)}"
            ${option.value === selected ? 'selected' : ''}
          >
            ${esc(option.label)}
          </option>
        `).join('')}
      </select>
    </div>
  `;
}


// ============================================================
// AUTH SCREEN
// ============================================================

function authCard() {
  return `
    <div class="auth-screen">
      <div class="auth-card">

        <div class="auth-brand">
          ${brandMark()}

          <div>
            <div class="auth-brand-name">
              FITDESK
            </div>

            <div class="auth-brand-subtitle">
              Gym Management System
            </div>
          </div>
        </div>

        <div class="auth-content">

          <div class="page-kicker">
            PROFESSIONAL GYM MANAGEMENT
          </div>

          <h1>
            Run your gym smarter.
          </h1>

          <p class="muted">
            Manage members, attendance, memberships,
            payments, expenses and reports from one place.
          </p>

          <button
            type="button"
            class="btn btn-primary btn-google"
            data-google-login
          >
            <span class="google-icon">G</span>
            Continue with Google
          </button>

          <div class="auth-note">
            Secure sign-in powered by Google.
          </div>

        </div>

        <div class="auth-footer">
          <span>FITDESK</span>
          <span>•</span>
          <span>Developed by ${esc(BRAND.developer)}</span>
        </div>

      </div>
    </div>
  `;
}


// ============================================================
// PIN KEYPAD
// ============================================================

function pinScreenTemplate({
  title,
  subtitle,
  formId,
  inputId,
  buttonText,
  extra = ''
}) {
  return `
    <div class="auth-screen">
      <div class="auth-card pin-card">

        <div class="auth-brand">
          ${brandMark()}

          <div>
            <div class="auth-brand-name">
              FITDESK
            </div>

            <div class="auth-brand-subtitle">
              Secure Access
            </div>
          </div>
        </div>

        <div class="pin-heading">
          <h1>${esc(title)}</h1>

          <p class="muted">
            ${esc(subtitle)}
          </p>
        </div>

        <form id="${esc(formId)}">

          <div class="pin-wrap">

            <input
              id="${esc(inputId)}"
              class="pin-hidden-input"
              type="password"
              inputmode="numeric"
              maxlength="6"
              autocomplete="off"
            />

            <div class="pin-display-row">
              <div class="pin-dots">
                <span data-pin-dot></span>
                <span data-pin-dot></span>
                <span data-pin-dot></span>
                <span data-pin-dot></span>
                <span data-pin-dot></span>
                <span data-pin-dot></span>
              </div>

              <button
                type="button"
                class="pin-eye"
                data-pin-eye
                aria-label="Show PIN"
              >
                ◉
              </button>
            </div>

            <div class="pin-keypad">

              <button type="button" class="pin-key" data-pin="1">
                1
              </button>

              <button type="button" class="pin-key" data-pin="2">
                2
              </button>

              <button type="button" class="pin-key" data-pin="3">
                3
              </button>

              <button type="button" class="pin-key" data-pin="4">
                4
              </button>

              <button type="button" class="pin-key" data-pin="5">
                5
              </button>

              <button type="button" class="pin-key" data-pin="6">
                6
              </button>

              <button type="button" class="pin-key" data-pin="7">
                7
              </button>

              <button type="button" class="pin-key" data-pin="8">
                8
              </button>

              <button type="button" class="pin-key" data-pin="9">
                9
              </button>

              <button
                type="button"
                class="pin-key pin-clear"
                data-pin-clear
              >
                C
              </button>

              <button type="button" class="pin-key" data-pin="0">
                0
              </button>

              <button
                type="button"
                class="pin-key pin-backspace"
                data-pin-backspace
              >
                ←
              </button>

            </div>

          </div>

          <button
            type="submit"
            class="btn btn-primary btn-full"
          >
            ${esc(buttonText)}
          </button>

          ${extra}

        </form>

      </div>
    </div>
  `;
}


function ownerPinSetup() {
  return `
    <div class="auth-screen">
      <div class="auth-card pin-card">

        <div class="auth-brand">
          ${brandMark()}

          <div>
            <div class="auth-brand-name">
              FITDESK
            </div>

            <div class="auth-brand-subtitle">
              Account Setup
            </div>
          </div>
        </div>

        <div class="pin-heading">
          <div class="page-kicker">
            FIRST-TIME SETUP
          </div>

          <h1>
            Create your PIN
          </h1>

          <p class="muted">
            Create a 6-digit PIN for quick and secure
            access to your FITDESK account.
          </p>
        </div>

        <form id="pin-setup-form">

          <div class="form-grid">

            ${field(
              'owner-pin',
              '6-Digit PIN',
              'password',
              '',
              'Enter 6 digits',
              true
            )}

            ${field(
              'owner-pin-confirm',
              'Confirm PIN',
              'password',
              '',
              'Re-enter PIN',
              true
            )}

          </div>

          <button
            type="submit"
            class="btn btn-primary btn-full"
          >
            Create PIN
          </button>

        </form>

        <button
          type="button"
          class="text-button"
          data-use-another-account
        >
          Use another Google account
        </button>

      </div>
    </div>
  `;
}


function ownerPinLogin() {
  return pinScreenTemplate({
    title: 'Enter your PIN',
    subtitle: 'Enter your 6-digit PIN to continue.',
    formId: 'owner-pin-login-form',
    inputId: 'owner-login-pin',
    buttonText: 'Unlock FITDESK',
    extra: `
      <button
        type="button"
        class="text-button"
        data-use-another-account
      >
        Use another Google account
      </button>
    `
  });
}


function adminPinScreen() {
  return pinScreenTemplate({
    title: 'Super Admin',
    subtitle: 'Enter the admin PIN to access FITDESK administration.',
    formId: 'admin-pin-form',
    inputId: 'admin-pin',
    buttonText: 'Enter Admin Panel'
  });
}


// ============================================================
// PIN BINDING
// ============================================================

function updatePinDisplay(input) {
  const value = input?.value || '';

  document
    .querySelectorAll('[data-pin-dot]')
    .forEach((dot, index) => {
      dot.classList.toggle(
        'filled',
        index < value.length
      );
    });
}


function bindPinButtons() {

  const input =
    document.querySelector(
      '#owner-login-pin, #admin-pin'
    );

  if (!input) return;

  document
    .querySelectorAll('[data-pin]')
    .forEach(button => {
      button.addEventListener('click', () => {

        if (input.value.length >= 6) return;

        input.value += button.dataset.pin;

        updatePinDisplay(input);
      });
    });


  document
    .querySelector('[data-pin-clear]')
    ?.addEventListener('click', () => {

      input.value = '';

      updatePinDisplay(input);
    });


  document
    .querySelector('[data-pin-backspace]')
    ?.addEventListener('click', () => {

      input.value =
        input.value.slice(0, -1);

      updatePinDisplay(input);
    });


  document
    .querySelector('[data-pin-eye]')
    ?.addEventListener('click', () => {

      input.type =
        input.type === 'password'
          ? 'text'
          : 'password';
    });


  input.addEventListener('input', () => {

    input.value =
      input.value
        .replace(/\D/g, '')
        .slice(0, 6);

    updatePinDisplay(input);
  });
}


// ============================================================
// GYM SETUP
// ============================================================

function gymSetup() {
  return `
    <div class="auth-screen">
      <div class="auth-card setup-card">

        <div class="auth-brand">
          ${brandMark()}

          <div>
            <div class="auth-brand-name">
              FITDESK
            </div>

            <div class="auth-brand-subtitle">
              Gym Setup
            </div>
          </div>
        </div>

        <div class="page-kicker">
          WELCOME TO FITDESK
        </div>

        <h1>
          Set up your gym
        </h1>

        <p class="muted">
          Enter your gym details to create your
          management workspace.
        </p>

        <form id="gym-setup-form">

          <div class="form-grid">

            ${field(
              'gym-name',
              'Gym Name',
              'text',
              '',
              'e.g. FitZone Gym',
              true
            )}

            ${field(
              'gym-phone',
              'Phone',
              'tel',
              '',
              'Gym contact number'
            )}

            ${field(
              'gym-email',
              'Email',
              'email',
              user?.email || '',
              'Gym email'
            )}

            <div class="field full">
              <label for="gym-address">
                Address
              </label>

              <textarea
                id="gym-address"
                rows="3"
                placeholder="Gym address"
              ></textarea>
            </div>

          </div>

          <div class="setup-info">
            <strong>7-day free demo</strong>

            <span class="muted">
              Your FITDESK workspace starts with a
              7-day demo period.
            </span>
          </div>

          <button
            type="submit"
            class="btn btn-primary btn-full"
          >
            Create Gym Workspace
          </button>

        </form>

      </div>
    </div>
  `;
}


// ============================================================
// GYM LOADING / CREATION
// ============================================================

async function ensureGym() {

  if (!user || isAdmin()) return;

  if (userDoc?.gymId) {

    gymId = userDoc.gymId;

    const gymSnap = await getDoc(
      doc(db, 'gyms', gymId)
    );

    if (gymSnap.exists()) {

      gym = {
        id: gymSnap.id,
        ...gymSnap.data()
      };

      return;
    }
  }


  const gymQuery = query(
    collection(db, 'gyms'),
    where('ownerId', '==', user.uid),
    limit(1)
  );

  const snap = await getDocs(gymQuery);

  if (!snap.empty) {

    const first = snap.docs[0];

    gymId = first.id;

    gym = {
      id: first.id,
      ...first.data()
    };

    await setDoc(
      doc(db, 'users', user.uid),
      {
        gymId,
        role: 'owner',
        updatedAt: nowISO()
      },
      { merge: true }
    );

    return;
  }

  gymId = null;
  gym = null;
}


// ============================================================
// ADMIN CHECK
// ============================================================

function isAdmin() {
  return (
    user?.email?.toLowerCase() ===
    ADMIN_EMAIL.toLowerCase()
  );
}


// ============================================================
// DEMO / SUBSCRIPTION
// ============================================================

function demoEndDate() {
  const date = new Date();

  date.setDate(date.getDate() + 7);

  return date;
}


function demoExpired() {

  if (!gym) return false;

  if (
    gym.subscriptionStatus === 'active'
  ) {
    return false;
  }

  return daysLeft(gym.demoEnd) <= 0;
}


function demoRemaining() {

  if (!gym) return 0;

  return Math.max(
    0,
    daysLeft(gym.demoEnd)
  );
}


function subscriptionLock() {

  if (!gym) return '';

  const active =
    gym.subscriptionStatus === 'active' &&
    daysLeft(gym.subscriptionEnd) > 0;

  if (active) return '';

  if (!demoExpired()) return '';

  return `
    <div class="subscription-lock">

      <div class="subscription-lock-card">

        <div class="lock-icon">
          🔒
        </div>

        <div>
          <div class="page-kicker">
            SUBSCRIPTION REQUIRED
          </div>

          <h2>
            Your FITDESK demo has ended
          </h2>

          <p class="muted">
            Activate a FITDESK plan to continue using
            your gym management workspace.
          </p>
        </div>

        <button
          type="button"
          class="btn btn-primary"
          data-action="activate"
        >
          Activate FITDESK
        </button>

      </div>

    </div>
  `;
}


// ============================================================
// APP SHELL
// ============================================================

function shell(pageContent) {

  const navigation =
    isAdmin()
      ? ADMIN_NAV
      : OWNER_NAV;


  const pageTitle =
    navigation.find(
      item => item[0] === current
    )?.[1] || 'FITDESK';


  const demoBanner =
    !isAdmin() &&
    gym &&
    gym.subscriptionStatus !== 'active'
      ? `
        <div class="demo-banner">
          <div>
            <strong>
              ${demoRemaining()} days left in your demo
            </strong>

            <span>
              Explore FITDESK and manage your gym.
            </span>
          </div>

          <button
            type="button"
            class="btn btn-primary"
            data-action="activate"
          >
            Activate
          </button>
        </div>
      `
      : '';


  return `
    <div class="app-shell ${mobileMenuOpen ? 'menu-open' : ''}">

      <div
        class="mobile-overlay"
        data-menu-close
      ></div>

      <aside class="sidebar">

        <div class="sidebar-brand">
          ${brandMark()}

          <div class="sidebar-brand-text">
            <strong>FITDESK</strong>
            <span>
              ${isAdmin() ? 'SUPER ADMIN' : 'GYM MANAGEMENT'}
            </span>
          </div>
        </div>


        <nav class="side-nav">

          ${navigation.map(item => `
            <button
              type="button"
              class="nav-item ${
                current === item[0]
                  ? 'active'
                  : ''
              }"
              data-nav="${esc(item[0])}"
            >
              <span class="nav-icon">
                ${item[2]}
              </span>

              <span class="nav-label">
                ${esc(item[1])}
              </span>
            </button>
          `).join('')}

        </nav>


        <div class="sidebar-bottom">

          <div class="sidebar-user">

            <div class="avatar">
              ${esc(
                (
                  user?.displayName ||
                  user?.email ||
                  'U'
                )
                  .charAt(0)
                  .toUpperCase()
              )}
            </div>

            <div class="sidebar-user-info">

              <strong>
                ${esc(
                  user?.displayName ||
                  'FITDESK User'
                )}
              </strong>

              <span>
                ${esc(
                  user?.email ||
                  ''
                )}
              </span>

            </div>

          </div>

          <button
            type="button"
            class="sidebar-signout"
            data-signout
          >
            Sign out
          </button>

        </div>

      </aside>


      <main class="main-area">

        <header class="topbar">

          <div class="topbar-left">

            <button
              type="button"
              class="hamburger"
              data-menu-toggle
              aria-label="Open menu"
            >
              <span></span>
              <span></span>
              <span></span>
            </button>

            <div>
              <div class="page-kicker">
                ${isAdmin() ? 'FITDESK ADMIN' : 'FITDESK'}
              </div>

              <h1 class="topbar-title">
                ${esc(pageTitle)}
              </h1>
            </div>

          </div>


          <div class="topbar-right">

            <div
              class="live-clock"
              data-live-clock
            ></div>

            <div class="top-avatar">
              ${esc(
                (
                  user?.displayName ||
                  user?.email ||
                  'U'
                )
                  .charAt(0)
                  .toUpperCase()
              )}
            </div>

          </div>

        </header>


        <div class="page-content">

          ${demoBanner}

          ${pageContent}

          ${subscriptionLock()}

        </div>

      </main>

    </div>
  `;
}// ============================================================
// DASHBOARD
// ============================================================

async function dashboard() { 

  if (!gymId) {
    return `
      <section class="panel">
        <h2>Gym setup required</h2>
        <p class="muted">
          Complete your gym setup to start using FITDESK.
        </p>
      </section>
    `;
  }

  const membersSnap = await getDocs(
    query(
      collection(db, 'members'),
      where('gymId', '==', gymId)
    )
  );

  const paymentSnap = await getDocs(
    query(
      collection(db, 'payments'),
      where('gymId', '==', gymId)
    )
  );

  const enquirySnap = await getDocs(
    query(
      collection(db, 'enquiries'),
      where('gymId', '==', gymId)
    )
  );

  const expenseSnap = await getDocs(
    query(
      collection(db, 'expenses'),
      where('gymId', '==', gymId)
    )
  );

  const membersData = rows(membersSnap);
  const paymentsData = rows(paymentSnap);
  const enquiriesData = rows(enquirySnap);
  const expensesData = rows(expenseSnap);

  const activeMembers = membersData.filter(member =>
    String(member.status || '').toLowerCase() === 'active'
  ).length;

  const todayAttendance = membersData.filter(member =>
    member.lastAttendance === today()
  ).length;

  const todayPayments = paymentsData.filter(payment => {
    const paymentDate = asDate(
      payment.date || payment.createdAt
    );

    return paymentDate &&
      paymentDate.toISOString().slice(0, 10) === today();
  });

  const todayRevenue = todayPayments.reduce(
    (sum, payment) =>
      sum + Number(payment.amount || 0),
    0
  );

  const totalExpenses = expensesData.reduce(
    (sum, expense) =>
      sum + Number(expense.amount || 0),
    0
  );

  const pendingEnquiries = enquiriesData.filter(enquiry =>
    !['converted', 'closed'].includes(
      String(enquiry.status || '').toLowerCase()
    )
  ).length;

  return `
    <section class="dashboard-hero">

      <div>
        <div class="page-kicker">
          ${isAdmin() ? 'SUPER ADMIN' : 'GYM DASHBOARD'}
        </div>

        <h2>
          Welcome back, ${esc(
            user?.displayName?.split(' ')[0] ||
            'there'
          )}.
        </h2>

        <p class="muted">
          Here's what's happening with
          ${esc(gym?.name || 'your gym')} today.
        </p>
      </div>

      <div class="dashboard-date">
        ${new Date().toLocaleDateString('en-IN', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric'
        })}
      </div>

    </section>


    <section class="stats-grid">

      ${statCard(
        'Active Members',
        activeMembers,
        'Members currently active',
        '♙'
      )}

      ${statCard(
        'Today Attendance',
        todayAttendance,
        'Attendance marked today',
        '✓'
      )}

      ${statCard(
        "Today's Revenue",
        money(todayRevenue),
        'Payments received today',
        '₹'
      )}

      ${statCard(
        'Pending Enquiries',
        pendingEnquiries,
        'Leads requiring follow-up',
        '✉'
      )}

    </section>


    <section class="dashboard-grid">

      <div class="panel">

        <div class="panel-head">

          <div>
            <h2>Quick Actions</h2>

            <p class="muted">
              Common gym management actions.
            </p>
          </div>

        </div>

        <div class="quick-actions">

          ${quickAction(
            'Add Member',
            'Create a new member profile',
            '♙',
            'add-member'
          )}

          ${quickAction(
            'Mark Attendance',
            'Record today's attendance',
            '✓',
            'attendance'
          )}

          ${quickAction(
            'Record Payment',
            'Add a membership payment',
            '₹',
            'add-payment'
          )}

          ${quickAction(
            'New Enquiry',
            'Add a potential member',
            '✉',
            'add-enquiry'
          )}

        </div>

      </div>


      <div class="panel">

        <div class="panel-head">

          <div>
            <h2>Gym Overview</h2>

            <p class="muted">
              Current business snapshot.
            </p>
          </div>

        </div>

        <div class="overview-list">

          <div class="overview-row">
            <span>Total Members</span>
            <strong>${membersData.length}</strong>
          </div>

          <div class="overview-row">
            <span>Active Members</span>
            <strong>${activeMembers}</strong>
          </div>

          <div class="overview-row">
            <span>Today's Revenue</span>
            <strong>${money(todayRevenue)}</strong>
          </div>

          <div class="overview-row">
            <span>Total Expenses</span>
            <strong>${money(totalExpenses)}</strong>
          </div>

        </div>

      </div>

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Recent Payments</h2>

          <p class="muted">
            Latest recorded payments.
          </p>
        </div>

        <button
          type="button"
          class="btn btn-ghost"
          data-nav="payments"
        >
          View All
        </button>

      </div>

      ${
        paymentsData.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Date</th>
                  </tr>
                </thead>

                <tbody>

                  ${paymentsData
                    .sort((a, b) => {
                      const da =
                        asDate(
                          a.createdAt || a.date
                        )?.getTime() || 0;

                      const db =
                        asDate(
                          b.createdAt || b.date
                        )?.getTime() || 0;

                      return db - da;
                    })
                    .slice(0, 5)
                    .map(payment => `
                      <tr>

                        <td>
                          <strong>
                            ${esc(
                              payment.memberName ||
                              'Member'
                            )}
                          </strong>
                        </td>

                        <td>
                          ${money(payment.amount)}
                        </td>

                        <td>
                          ${esc(
                            payment.method ||
                            'Cash'
                          )}
                        </td>

                        <td>
                          ${dateText(
                            payment.date ||
                            payment.createdAt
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
              'Recorded payments will appear here.'
            )
      }

    </section>
  `;
}


// ============================================================
// DASHBOARD COMPONENTS
// ============================================================

function statCard(
  label,
  value,
  description,
  symbol
) {
  return `
    <article class="stat-card">

      <div class="stat-card-top">

        <span class="stat-label">
          ${esc(label)}
        </span>

        <span class="stat-icon">
          ${symbol}
        </span>

      </div>

      <div class="stat-value">
        ${esc(value)}
      </div>

      <div class="stat-description">
        ${esc(description)}
      </div>

    </article>
  `;
}


function quickAction(
  title,
  description,
  symbol,
  action
) {
  return `
    <button
      type="button"
      class="quick-action"
      data-action="${esc(action)}"
    >

      <span class="quick-action-icon">
        ${symbol}
      </span>

      <span class="quick-action-content">

        <strong>
          ${esc(title)}
        </strong>

        <small>
          ${esc(description)}
        </small>

      </span>

      <span class="quick-action-arrow">
        →
      </span>

    </button>
  `;
}


// ============================================================
// MEMBERS
// ============================================================

async function members() {

  const snap = await getDocs(
    query(
      collection(db, 'members'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          MANAGEMENT
        </div>

        <h1>Members</h1>

        <p class="muted">
          Manage your gym members and their memberships.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-member"
      >
        + Add Member
      </button>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Member Directory</h2>

          <p class="muted">
            ${data.length}
            member${data.length === 1 ? '' : 's'}
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search members..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Plan</th>
                    <th>Start</th>
                    <th>Expiry</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(member => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            member.name ||
                            'Unnamed Member'
                          )}
                        </strong>

                        <div class="muted small">
                          ${esc(
                            member.email || ''
                          )}
                        </div>
                      </td>

                      <td>
                        ${esc(
                          member.phone || '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          member.plan || '—'
                        )}
                      </td>

                      <td>
                        ${dateText(
                          member.startDate
                        )}
                      </td>

                      <td>
                        ${dateText(
                          member.endDate
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          member.status || 'active'
                        )}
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

  const value =
    String(status || 'active')
      .toLowerCase();

  let label =
    value.charAt(0).toUpperCase() +
    value.slice(1);

  return `
    <span
      class="status-badge status-${esc(value)}"
    >
      ${esc(label)}
    </span>
  `;
}


function emptyState(
  title,
  description
) {
  return `
    <div class="empty-state">

      <div class="empty-state-icon">
        ◇
      </div>

      <h3>
        ${esc(title)}
      </h3>

      <p class="muted">
        ${esc(description)}
      </p>

    </div>
  `;
}


// ============================================================
// ADD MEMBER
// ============================================================

function openMemberModal() {

  const body = `
    <form id="member-form" class="form-grid">

      ${field(
        'member-name',
        'Full Name',
        'text',
        '',
        'Member name',
        true
      )}

      ${field(
        'member-phone',
        'Phone',
        'tel',
        '',
        'Mobile number',
        true
      )}

      ${field(
        'member-email',
        'Email',
        'email',
        '',
        'Email address'
      )}

      ${field(
        'member-start',
        'Start Date',
        'date',
        today(),
        '',
        true
      )}

      ${field(
        'member-end',
        'Expiry Date',
        'date',
        '',
        '',
        true
      )}

      ${field(
        'member-plan',
        'Membership Plan',
        'text',
        '',
        'e.g. Monthly / Quarterly'
      )}

      ${selectField(
        'member-status',
        'Status',
        [
          {
            value: 'active',
            label: 'Active'
          },
          {
            value: 'inactive',
            label: 'Inactive'
          }
        ],
        'active'
      )}

      <div class="field full">
        <label for="member-notes">
          Notes
        </label>

        <textarea
          id="member-notes"
          rows="3"
          placeholder="Optional notes"
        ></textarea>
      </div>

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Add Member
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'Add New Member',
    body,
    {
      subtitle:
        'Create a complete member profile.'
    }
  );

  modal
    .querySelector('#member-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const member = {
          gymId,

          name:
            document
              .getElementById('member-name')
              .value
              .trim(),

          phone:
            document
              .getElementById('member-phone')
              .value
              .trim(),

          email:
            document
              .getElementById('member-email')
              .value
              .trim(),

          startDate:
            document
              .getElementById('member-start')
              .value,

          endDate:
            document
              .getElementById('member-end')
              .value,

          plan:
            document
              .getElementById('member-plan')
              .value
              .trim(),

          status:
            document
              .getElementById('member-status')
              .value,

          notes:
            document
              .getElementById('member-notes')
              .value
              .trim(),

          createdAt: nowISO(),
          updatedAt: nowISO()
        };

        if (!member.name || !member.phone) {
          alert(
            'Please enter member name and phone.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'members'),
            member
          );

          closeModal();

          alert(
            'Member added successfully.'
          );

          current = 'members';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not add member.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// ATTENDANCE
// ============================================================

async function attendance() {

  const snap = await getDocs(
    query(
      collection(db, 'members'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  const present = data.filter(
    member =>
      member.lastAttendance === today()
  );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          DAILY TRACKING
        </div>

        <h1>Attendance</h1>

        <p class="muted">
          Mark and track today's member attendance.
        </p>
      </div>

      <div class="page-summary">
        <strong>${present.length}</strong>
        <span>Present Today</span>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>
            ${new Date().toLocaleDateString(
              'en-IN',
              {
                weekday: 'long',
                day: '2-digit',
                month: 'long'
              }
            )}
          </h2>

          <p class="muted">
            Tap attendance to mark a member present.
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search members..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Phone</th>
                    <th>Membership</th>
                    <th>Attendance</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(member => {

                    const isPresent =
                      member.lastAttendance === today();

                    return `
                      <tr>

                        <td>
                          <strong>
                            ${esc(
                              member.name ||
                              'Unnamed Member'
                            )}
                          </strong>
                        </td>

                        <td>
                          ${esc(
                            member.phone ||
                            '—'
                          )}
                        </td>

                        <td>
                          ${esc(
                            member.plan ||
                            '—'
                          )}
                        </td>

                        <td>
                          ${
                            isPresent
                              ? statusBadge('present')
                              : statusBadge('absent')
                          }
                        </td>

                        <td>

                          <button
                            type="button"
                            class="btn ${
                              isPresent
                                ? 'btn-ghost'
                                : 'btn-primary'
                            }"
                            data-action="mark-attendance"
                            data-id="${esc(member.id)}"
                          >
                            ${
                              isPresent
                                ? 'Present'
                                : 'Mark Present'
                            }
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
              'No members available',
              'Add members before marking attendance.'
            )
      }

    </section>
  `;
}


async function markAttendance(memberId) {

  if (!memberId) return;

  const memberRef =
    doc(db, 'members', memberId);

  await updateDoc(
    memberRef,
    {
      lastAttendance: today(),
      lastAttendanceAt: nowISO(),
      updatedAt: nowISO()
    }
  );

  await render();
}


// ============================================================
// MEMBERSHIPS
// ============================================================

async function memberships() {

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          MEMBERSHIP MANAGEMENT
        </div>

        <h1>Memberships</h1>

        <p class="muted">
          Manage membership plans for your gym.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-membership"
      >
        + Add Plan
      </button>

    </div>


    <section class="cards-grid">

      ${planCard(
        'Monthly',
        999,
        30,
        'Best for flexible monthly memberships.'
      )}

      ${planCard(
        'Quarterly',
        2499,
        90,
        'Save more with a 3-month membership.'
      )}

      ${planCard(
        'Half Yearly',
        4499,
        180,
        'Long-term membership with better value.'
      )}

      ${planCard(
        'Yearly',
        7999,
        365,
        'Full-year membership for regular members.'
      )}

    </section>
  `;
}


function planCard(
  name,
  price,
  duration,
  description
) {
  return `
    <article class="plan-card">

      <div class="plan-card-top">

        <div>
          <span class="badge">
            ${esc(name)}
          </span>

          <h3>
            ${money(price)}
          </h3>
        </div>

        <span class="muted">
          ${duration} days
        </span>

      </div>

      <p class="muted">
        ${esc(description)}
      </p>

      <div class="plan-card-footer">

        <span>
          ${money(
            Math.round(
              price / Math.max(duration, 1)
            )
          )}
          / day
        </span>

        <button
          type="button"
          class="btn btn-ghost"
          data-action="add-member"
        >
          Use Plan
        </button>

      </div>

    </article>
  `;
}


function openMembershipModal() {

  const body = `
    <form id="membership-form" class="form-grid">

      ${field(
        'membership-name',
        'Plan Name',
        'text',
        '',
        'e.g. Monthly',
        true
      )}

      ${field(
        'membership-price',
        'Price',
        'number',
        '',
        '₹',
        true
      )}

      ${field(
        'membership-duration',
        'Duration',
        'number',
        '30',
        'Days',
        true
      )}

      <div class="field full">
        <label for="membership-description">
          Description
        </label>

        <textarea
          id="membership-description"
          rows="3"
          placeholder="Plan description"
        ></textarea>
      </div>

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Save Plan
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'Create Membership Plan',
    body
  );

  modal
    .querySelector('#membership-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const name =
          document
            .getElementById('membership-name')
            .value
            .trim();

        const price =
          Number(
            document
              .getElementById('membership-price')
              .value
          );

        const duration =
          Number(
            document
              .getElementById('membership-duration')
              .value
          );

        const description =
          document
            .getElementById(
              'membership-description'
            )
            .value
            .trim();

        if (!name || !price || !duration) {
          alert(
            'Please complete the required fields.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'membershipPlans'),
            {
              gymId,
              name,
              price,
              duration,
              description,
              createdAt: nowISO(),
              updatedAt: nowISO()
            }
          );

          closeModal();

          alert(
            'Membership plan created.'
          );

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not create membership plan.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// PAYMENTS
// ============================================================

async function payments() {

  const snap = await getDocs(
    query(
      collection(db, 'payments'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  const total = data.reduce(
    (sum, payment) =>
      sum + Number(payment.amount || 0),
    0
  );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          FINANCE
        </div>

        <h1>Payments</h1>

        <p class="muted">
          Track membership payments and revenue.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-payment"
      >
        + Record Payment
      </button>

    </div>


    <section class="stats-grid">

      ${statCard(
        'Total Revenue',
        money(total),
        'All recorded payments',
        '₹'
      )}

      ${statCard(
        'Transactions',
        data.length,
        'Recorded payment entries',
        '▥'
      )}

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Payment History</h2>

          <p class="muted">
            Complete payment records.
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search payments..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Amount</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Date</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(payment => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            payment.memberName ||
                            'Member'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${money(
                          payment.amount
                        )}
                      </td>

                      <td>
                        ${esc(
                          payment.method ||
                          'Cash'
                        )}
                      </td>

                      <td>
                        ${esc(
                          payment.reference ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${dateText(
                          payment.date ||
                          payment.createdAt
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No payments recorded',
              'Start recording membership payments here.'
            )
      }

    </section>
  `;
}


function openPaymentModal() {

  const body = `
    <form id="payment-form" class="form-grid">

      ${field(
        'payment-member',
        'Member Name',
        'text',
        '',
        'Member name',
        true
      )}

      ${field(
        'payment-amount',
        'Amount',
        'number',
        '',
        '₹',
        true
      )}

      ${selectField(
        'payment-method',
        'Payment Method',
        [
          {
            value: 'Cash',
            label: 'Cash'
          },
          {
            value: 'UPI',
            label: 'UPI'
          },
          {
            value: 'Card',
            label: 'Card'
          },
          {
            value: 'Bank Transfer',
            label: 'Bank Transfer'
          }
        ],
        'Cash'
      )}

      ${field(
        'payment-reference',
        'Reference',
        'text',
        '',
        'Transaction ID / receipt number'
      )}

      ${field(
        'payment-date',
        'Payment Date',
        'date',
        today(),
        '',
        true
      )}

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Save Payment
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'Record Payment',
    body
  );

  modal
    .querySelector('#payment-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const memberName =
          document
            .getElementById('payment-member')
            .value
            .trim();

        const amount =
          Number(
            document
              .getElementById('payment-amount')
              .value
          );

        const method =
          document
            .getElementById('payment-method')
            .value;

        const reference =
          document
            .getElementById('payment-reference')
            .value
            .trim();

        const date =
          document
            .getElementById('payment-date')
            .value;

        if (!memberName || !amount) {
          alert(
            'Please enter member name and amount.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'payments'),
            {
              gymId,
              memberName,
              amount,
              method,
              reference,
              date,
              createdAt: nowISO(),
              updatedAt: nowISO()
            }
          );

          closeModal();

          alert(
            'Payment recorded successfully.'
          );

          current = 'payments';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not record payment.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// EXPENSES
// ============================================================

async function expenses() {

  const snap = await getDocs(
    query(
      collection(db, 'expenses'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  const total = data.reduce(
    (sum, expense) =>
      sum + Number(expense.amount || 0),
    0
  );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          FINANCE
        </div>

        <h1>Expenses</h1>

        <p class="muted">
          Track gym operating expenses.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-expense"
      >
        + Add Expense
      </button>

    </div>


    <section class="stats-grid">

      ${statCard(
        'Total Expenses',
        money(total),
        'All recorded expenses',
        '−'
      )}

      ${statCard(
        'Entries',
        data.length,
        'Expense records',
        '▥'
      )}

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Expense History</h2>

          <p class="muted">
            Monitor where your gym money goes.
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search expenses..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Notes</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(expense => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            expense.title ||
                            'Expense'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          expense.category ||
                          'General'
                        )}
                      </td>

                      <td>
                        ${money(
                          expense.amount
                        )}
                      </td>

                      <td>
                        ${dateText(
                          expense.date ||
                          expense.createdAt
                        )}
                      </td>

                      <td>
                        ${esc(
                          expense.notes ||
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
              'No expenses recorded',
              'Add your first gym expense.'
            )
      }

    </section>
  `;
}


function openExpenseModal() {

  const body = `
    <form id="expense-form" class="form-grid">

      ${field(
        'expense-title',
        'Expense Title',
        'text',
        '',
        'e.g. Electricity',
        true
      )}

      ${field(
        'expense-amount',
        'Amount',
        'number',
        '',
        '₹',
        true
      )}

      ${selectField(
        'expense-category',
        'Category',
        [
          {
            value: 'Rent',
            label: 'Rent'
          },
          {
            value: 'Electricity',
            label: 'Electricity'
          },
          {
            value: 'Equipment',
            label: 'Equipment'
          },
          {
            value: 'Maintenance',
            label: 'Maintenance'
          },
          {
            value: 'Staff',
            label: 'Staff'
          },
          {
            value: 'Marketing',
            label: 'Marketing'
          },
          {
            value: 'Other',
            label: 'Other'
          }
        ],
        'Other'
      )}

      ${field(
        'expense-date',
        'Date',
        'date',
        today(),
        '',
        true
      )}

      <div class="field full">

        <label for="expense-notes">
          Notes
        </label>

        <textarea
          id="expense-notes"
          rows="3"
          placeholder="Optional notes"
        ></textarea>

      </div>

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Save Expense
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'Add Expense',
    body
  );

  modal
    .querySelector('#expense-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const title =
          document
            .getElementById('expense-title')
            .value
            .trim();

        const amount =
          Number(
            document
              .getElementById('expense-amount')
              .value
          );

        const category =
          document
            .getElementById('expense-category')
            .value;

        const date =
          document
            .getElementById('expense-date')
            .value;

        const notes =
          document
            .getElementById('expense-notes')
            .value
            .trim();

        if (!title || !amount) {
          alert(
            'Please enter expense title and amount.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'expenses'),
            {
              gymId,
              title,
              amount,
              category,
              date,
              notes,
              createdAt: nowISO(),
              updatedAt: nowISO()
            }
          );

          closeModal();

          alert(
            'Expense saved successfully.'
          );

          current = 'expenses';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not save expense.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// ENQUIRIES
// ============================================================

async function enquiries() {

  const snap = await getDocs(
    query(
      collection(db, 'enquiries'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          LEAD MANAGEMENT
        </div>

        <h1>Enquiries</h1>

        <p class="muted">
          Track potential members and follow-ups.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-enquiry"
      >
        + New Enquiry
      </button>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Lead Pipeline</h2>

          <p class="muted">
            ${data.length}
            enquiry${data.length === 1 ? '' : 'ies'}
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search enquiries..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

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

                  ${data.map(enquiry => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            enquiry.name ||
                            'Lead'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          enquiry.phone ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${esc(
                          enquiry.source ||
                          'Direct'
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          enquiry.status ||
                          'new'
                        )}
                      </td>

                      <td>
                        ${dateText(
                          enquiry.followUpDate
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No enquiries yet',
              'Add potential members to start your sales pipeline.'
            )
      }

    </section>
  `;
}


function openEnquiryModal() {

  const body = `
    <form id="enquiry-form" class="form-grid">

      ${field(
        'enquiry-name',
        'Name',
        'text',
        '',
        'Potential member name',
        true
      )}

      ${field(
        'enquiry-phone',
        'Phone',
        'tel',
        '',
        'Mobile number',
        true
      )}

      ${selectField(
        'enquiry-source',
        'Source',
        [
          {
            value: 'Walk-in',
            label: 'Walk-in'
          },
          {
            value: 'Instagram',
            label: 'Instagram'
          },
          {
            value: 'WhatsApp',
            label: 'WhatsApp'
          },
          {
            value: 'Referral',
            label: 'Referral'
          },
          {
            value: 'Other',
            label: 'Other'
          }
        ],
        'Walk-in'
      )}

      ${selectField(
        'enquiry-status',
        'Status',
        [
          {
            value: 'new',
            label: 'New'
          },
          {
            value: 'contacted',
            label: 'Contacted'
          },
          {
            value: 'follow-up',
            label: 'Follow-up'
          },
          {
            value: 'converted',
            label: 'Converted'
          },
          {
            value: 'closed',
            label: 'Closed'
          }
        ],
        'new'
      )}

      ${field(
        'enquiry-followup',
        'Follow-up Date',
        'date',
        today(),
        ''
      )}

      <div class="field full">

        <label for="enquiry-notes">
          Notes
        </label>

        <textarea
          id="enquiry-notes"
          rows="3"
          placeholder="Enquiry details"
        ></textarea>

      </div>

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Save Enquiry
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'New Enquiry',
    body
  );

  modal
    .querySelector('#enquiry-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const name =
          document
            .getElementById('enquiry-name')
            .value
            .trim();

        const phone =
          document
            .getElementById('enquiry-phone')
            .value
            .trim();

        const source =
          document
            .getElementById('enquiry-source')
            .value;

        const status =
          document
            .getElementById('enquiry-status')
            .value;

        const followUpDate =
          document
            .getElementById('enquiry-followup')
            .value;

        const notes =
          document
            .getElementById('enquiry-notes')
            .value
            .trim();

        if (!name || !phone) {
          alert(
            'Please enter name and phone.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'enquiries'),
            {
              gymId,
              name,
              phone,
              source,
              status,
              followUpDate,
              notes,
              createdAt: nowISO(),
              updatedAt: nowISO()
            }
          );

          closeModal();

          alert(
            'Enquiry saved successfully.'
          );

          current = 'enquiries';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not save enquiry.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// STAFF
// ============================================================

async function staff() {

  const snap = await getDocs(
    query(
      collection(db, 'staff'),
      where('gymId', '==', gymId)
    )
  );

  const data = rows(snap);

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          TEAM MANAGEMENT
        </div>

        <h1>Staff</h1>

        <p class="muted">
          Manage trainers and gym staff.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="add-staff"
      >
        + Add Staff
      </button>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Staff Directory</h2>

          <p class="muted">
            ${data.length}
            staff member${data.length === 1 ? '' : 's'}
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search staff..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Phone</th>
                    <th>Salary</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(member => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            member.name ||
                            'Staff'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          member.role ||
                          'Trainer'
                        )}
                      </td>

                      <td>
                        ${esc(
                          member.phone ||
                          '—'
                        )}
                      </td>

                      <td>
                        ${
                          member.salary
                            ? money(
                                member.salary
                              )
                            : '—'
                        }
                      </td>

                      <td>
                        ${statusBadge(
                          member.status ||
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
              'No staff added',
              'Add trainers and staff members here.'
            )
      }

    </section>
  `;
}


function openStaffModal() {

  const body = `
    <form id="staff-form" class="form-grid">

      ${field(
        'staff-name',
        'Full Name',
        'text',
        '',
        'Staff name',
        true
      )}

      ${field(
        'staff-phone',
        'Phone',
        'tel',
        '',
        'Mobile number'
      )}

      ${selectField(
        'staff-role',
        'Role',
        [
          {
            value: 'Trainer',
            label: 'Trainer'
          },
          {
            value: 'Manager',
            label: 'Manager'
          },
          {
            value: 'Reception',
            label: 'Reception'
          },
          {
            value: 'Cleaner',
            label: 'Cleaner'
          },
          {
            value: 'Other',
            label: 'Other'
          }
        ],
        'Trainer'
      )}

      ${field(
        'staff-salary',
        'Monthly Salary',
        'number',
        '',
        '₹'
      )}

      ${selectField(
        'staff-status',
        'Status',
        [
          {
            value: 'active',
            label: 'Active'
          },
          {
            value: 'inactive',
            label: 'Inactive'
          }
        ],
        'active'
      )}

      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Add Staff
        </button>

      </div>

    </form>
  `;

  const modal = openModal(
    'Add Staff Member',
    body
  );

  modal
    .querySelector('#staff-form')
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const name =
          document
            .getElementById('staff-name')
            .value
            .trim();

        const phone =
          document
            .getElementById('staff-phone')
            .value
            .trim();

        const role =
          document
            .getElementById('staff-role')
            .value;

        const salary =
          Number(
            document
              .getElementById('staff-salary')
              .value || 0
          );

        const status =
          document
            .getElementById('staff-status')
            .value;

        if (!name) {
          alert(
            'Please enter staff name.'
          );
          return;
        }

        try {

          await addDoc(
            collection(db, 'staff'),
            {
              gymId,
              name,
              phone,
              role,
              salary,
              status,
              createdAt: nowISO(),
              updatedAt: nowISO()
            }
          );

          closeModal();

          alert(
            'Staff member added.'
          );

          current = 'staff';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not add staff member.'
          );
        }
      }
    );


  modal
    .querySelectorAll('[data-modal-close]')
    .forEach(element => {
      element.addEventListener(
        'click',
        closeModal
      );
    });
}


// ============================================================
// REPORTS
// ============================================================

async function reports() {

  const membersSnap = await getDocs(
    query(
      collection(db, 'members'),
      where('gymId', '==', gymId)
    )
  );

  const paymentsSnap = await getDocs(
    query(
      collection(db, 'payments'),
      where('gymId', '==', gymId)
    )
  );

  const expensesSnap = await getDocs(
    query(
      collection(db, 'expenses'),
      where('gymId', '==', gymId)
    )
  );

  const membersData = rows(membersSnap);
  const paymentsData = rows(paymentsSnap);
  const expensesData = rows(expensesSnap);

  const revenue = paymentsData.reduce(
    (sum, item) =>
      sum + Number(item.amount || 0),
    0
  );

  const expenseTotal = expensesData.reduce(
    (sum, item) =>
      sum + Number(item.amount || 0),
    0
  );

  const profit =
    revenue - expenseTotal;

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          BUSINESS INSIGHTS
        </div>

        <h1>Reports</h1>

        <p class="muted">
          Overview of your gym's performance.
        </p>
      </div>

    </div>


    <section class="stats-grid">

      ${statCard(
        'Total Revenue',
        money(revenue),
        'All recorded income',
        '₹'
      )}

      ${statCard(
        'Total Expenses',
        money(expenseTotal),
        'All recorded expenses',
        '−'
      )}

      ${statCard(
        'Net Balance',
        money(profit),
        'Revenue minus expenses',
        '◇'
      )}

      ${statCard(
        'Total Members',
        membersData.length,
        'Member records',
        '♙'
      )}

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Business Summary</h2>

          <p class="muted">
            Current financial overview.
          </p>
        </div>

      </div>

      <div class="overview-list">

        <div class="overview-row">
          <span>Total Revenue</span>
          <strong>
            ${money(revenue)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Total Expenses</span>
          <strong>
            ${money(expenseTotal)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Net Balance</span>
          <strong>
            ${money(profit)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Total Members</span>
          <strong>
            ${membersData.length}
          </strong>
        </div>

      </div>

    </section>
  `;
}


// ============================================================
// MY PLAN
// ============================================================

async function myPlan() {

  const active =
    gym?.subscriptionStatus === 'active';

  const endDate =
    active
      ? gym.subscriptionEnd
      : gym?.demoEnd;

  const remaining =
    endDate
      ? daysLeft(endDate)
      : 0;

  const planName =
    active
      ? gym?.plan || 'FITDESK Plan'
      : '7-Day Demo';

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          ACCOUNT
        </div>

        <h1>My Plan</h1>

        <p class="muted">
          Manage your FITDESK subscription.
        </p>
      </div>

    </div>


    <section class="panel plan-overview">

      <div class="plan-overview-main">

        <span class="badge">
          ${esc(planName)}
        </span>

        <h2>
          ${
            active
              ? 'Your subscription is active'
              : 'Your FITDESK demo'
          }
        </h2>

        <p class="muted">
          ${
            remaining > 0
              ? `${remaining} days remaining`
              : 'Your current access has ended.'
          }
        </p>

      </div>

      <div class="plan-overview-side">

        <div class="plan-date">
          <span>
            ${
              active
                ? 'Subscription Ends'
                : 'Demo Ends'
            }
          </span>

          <strong>
            ${dateText(endDate)}
          </strong>
        </div>

        <button
          type="button"
          class="btn btn-primary"
          data-action="activate"
        >
          ${
            active
              ? 'Change Plan'
              : 'Activate FITDESK'
          }
        </button>

      </div>

    </section>


    <section class="cards-grid">

      ${planCard(
        'Starter',
        999,
        30,
        'Perfect for small gyms starting with FITDESK.'
      )}

      ${planCard(
        'Growth',
        1999,
        90,
        'For growing gyms that need complete management.'
      )}

      ${planCard(
        'Pro',
        2999,
        180,
        'Long-term access for established gyms.'
      )}

    </section>
  `;
}


// ============================================================
// SUPPORT
// ============================================================

async function support() {

  let tickets = [];

  try {

    const snap = await getDocs(
      query(
        collection(db, 'supportTickets'),
        where('gymId', '==', gymId)
      )
    );

    tickets = rows(snap);

  } catch (error) {

    console.warn(
      'Support tickets unavailable:',
      error
    );
  }

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          CUSTOMER SUPPORT
        </div>

        <h1>Help & Support</h1>

        <p class="muted">
          Get help with your FITDESK workspace.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-primary"
        data-action="support"
      >
        + New Support Ticket
      </button>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Support Tickets</h2>

          <p class="muted">
            Track your previous support requests.
          </p>
        </div>

      </div>


      ${
        tickets.length
          ? `
            <div class="table-wrap">

              <table>

                <thead>
                  <tr>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>

                <tbody>

                  ${tickets.map(ticket => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            ticket.subject ||
                            'Support Request'
                          )}
                        </strong>

                        <div class="muted small">
                          ${esc(
                            ticket.message ||
                            ''
                          )}
                        </div>
                      </td>

                      <td>
                        ${statusBadge(
                          ticket.status ||
                          'open'
                        )}
                      </td>

                      <td>
                        ${dateTimeText(
                          ticket.createdAt
                        )}
                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No support tickets',
              'Create a ticket if you need help with FITDESK.'
            )
      }

    </section>


    <section class="support-contact-grid">

      <div class="panel">

        <div class="support-icon">
          ?
        </div>

        <h3>
          FITDESK Support
        </h3>

        <p class="muted">
          For setup, subscription and technical
          assistance, contact your FITDESK support.
        </p>

      </div>


      <div class="panel">

        <div class="support-icon">
          ⚡
        </div>

        <h3>
          Quick Help
        </h3>

        <p class="muted">
          Include screenshots and clear details
          when submitting a support ticket.
        </p>

      </div>

    </section>
  `;
}


// ============================================================
// SETTINGS
// ============================================================

async function settings() {

  const name =
    gym?.name || '';

  const phone =
    gym?.phone || '';

  const email =
    gym?.email ||
    user?.email ||
    '';

  const address =
    gym?.address || '';

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          WORKSPACE
        </div>

        <h1>Settings</h1>

        <p class="muted">
          Manage your gym workspace information.
        </p>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Gym Details</h2>

          <p class="muted">
            Update the information shown in your workspace.
          </p>
        </div>

      </div>


      <form id="settings-form">

        <div class="form-grid">

          ${field(
            'settings-name',
            'Gym Name',
            'text',
            name,
            'Gym name',
            true
          )}

          ${field(
            'settings-phone',
            'Phone',
            'tel',
            phone,
            'Phone number'
          )}

          ${field(
            'settings-email',
            'Email',
            'email',
            email,
            'Email address'
          )}

          <div class="field full">

            <label for="settings-address">
              Address
            </label>

            <textarea
              id="settings-address"
              rows="4"
              placeholder="Gym address"
            >${esc(address)}</textarea>

          </div>

        </div>


        <div class="modal-actions">

          <button
            type="submit"
            class="btn btn-primary"
          >
            Save Changes
          </button>

        </div>

      </form>

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Account</h2>

          <p class="muted">
            Your FITDESK account information.
          </p>
        </div>

      </div>

      <div class="overview-list">

        <div class="overview-row">
          <span>Google Account</span>
          <strong>
            ${esc(user?.email || '—')}
          </strong>
        </div>

        <div class="overview-row">
          <span>Developer</span>
          <strong>
            ${esc(BRAND.developer)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Application</span>
          <strong>
            FITDESK
          </strong>
        </div>

      </div>

    </section>
  `;
}


async function saveSettings() {

  if (!gymId) {
    alert(
      'Gym account not found.'
    );
    return;
  }

  const name =
    document
      .getElementById('settings-name')
      ?.value
      .trim() || '';

  const phone =
    document
      .getElementById('settings-phone')
      ?.value
      .trim() || '';

  const email =
    document
      .getElementById('settings-email')
      ?.value
      .trim() || '';

  const address =
    document
      .getElementById('settings-address')
      ?.value
      .trim() || '';

  if (!name) {
    alert(
      'Gym name is required.'
    );
    return;
  }

  try {

    await updateDoc(
      doc(db, 'gyms', gymId),
      {
        name,
        phone,
        email,
        address,
        updatedAt: nowISO()
      }
    );

    gym = {
      ...gym,
      name,
      phone,
      email,
      address
    };

    alert(
      'Settings saved successfully.'
    );

    await render();

  } catch (error) {

    console.error(error);

    alert(
      'Could not save settings.'
    );
  }
}


// ============================================================
// ADMIN OVERVIEW
// ============================================================

async function adminOverview() {

  const gymsSnap =
    await getDocs(
      collection(db, 'gyms')
    );

  const requestsSnap =
    await getDocs(
      collection(db, 'activationRequests')
    );

  const ticketsSnap =
    await getDocs(
      collection(db, 'supportTickets')
    );

  const gyms =
    rows(gymsSnap);

  const requests =
    rows(requestsSnap);

  const tickets =
    rows(ticketsSnap);

  const activeGyms =
    gyms.filter(
      item =>
        item.subscriptionStatus === 'active'
    ).length;

  const demoGyms =
    gyms.filter(
      item =>
        item.subscriptionStatus === 'demo' ||
        item.status === 'demo'
    ).length;

  const pendingRequests =
    requests.filter(
      item =>
        item.status === 'pending'
    ).length;

  const openTickets =
    tickets.filter(
      item =>
        item.status !== 'resolved'
    ).length;

  const approvedRevenue =
    requests
      .filter(
        item =>
          item.status === 'approved'
      )
      .reduce(
        (sum, item) =>
          sum + Number(item.amount || 0),
        0
      );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>FITDESK Overview</h1>

        <p class="muted">
          Platform-wide gym management overview.
        </p>
      </div>

    </div>


    <section class="stats-grid">

      ${statCard(
        'Total Gyms',
        gyms.length,
        'Registered FITDESK gyms',
        '▦'
      )}

      ${statCard(
        'Active Subscriptions',
        activeGyms,
        'Currently active',
        '✓'
      )}

      ${statCard(
        'Demo Gyms',
        demoGyms,
        'Currently using demo',
        '◷'
      )}

      ${statCard(
        'Pending Requests',
        pendingRequests,
        'Activation requests',
        '₹'
      )}

    </section>


    <section class="dashboard-grid">

      <div class="panel">

        <div class="panel-head">

          <div>
            <h2>Platform Revenue</h2>

            <p class="muted">
              Approved activation requests.
            </p>
          </div>

        </div>

        <div class="large-metric">
          ${money(approvedRevenue)}
        </div>

      </div>


      <div class="panel">

        <div class="panel-head">

          <div>
            <h2>Support</h2>

            <p class="muted">
              Open support tickets.
            </p>
          </div>

        </div>

        <div class="large-metric">
          ${openTickets}
        </div>

      </div>

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Quick Admin Actions</h2>

          <p class="muted">
            Manage the FITDESK platform.
          </p>
        </div>

      </div>

      <div class="quick-actions">

        ${quickAction(
          'View Gyms',
          'Manage registered gym accounts',
          '▦',
          'admin-gyms'
        )}

        ${quickAction(
          'Payment Requests',
          'Review activation requests',
          '₹',
          'admin-payments'
        )}

        ${quickAction(
          'Support',
          'Handle support tickets',
          '?',
          'admin-support'
        )}

      </div>

    </section>
  `;
}// ============================================================
// ADMIN — GYMS
// ============================================================

async function adminGyms() {

  const snap = await getDocs(
    collection(db, 'gyms')
  );

  const data = rows(snap);

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Gyms</h1>

        <p class="muted">
          Manage all FITDESK gym accounts.
        </p>
      </div>

      <button
        type="button"
        class="btn btn-ghost"
        data-action="refresh"
      >
        Refresh
      </button>

    </div>

    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Registered Gyms</h2>

          <p class="muted">
            ${data.length}
            gym${data.length === 1 ? '' : 's'} on FITDESK
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search gyms..."
          data-search
        />

      </div>

      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Owner</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Plan</th>
                    <th>Demo / Subscription</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(item => {

                    const status =
                      item.subscriptionStatus ||
                      item.status ||
                      'demo';

                    const endDate =
                      item.subscriptionStatus === 'active'
                        ? item.subscriptionEnd
                        : item.demoEnd;

                    return `
                      <tr>

                        <td>
                          <strong>
                            ${esc(
                              item.name ||
                              'Unnamed Gym'
                            )}
                          </strong>

                          <div class="muted small">
                            ${esc(
                              item.email ||
                              ''
                            )}
                          </div>
                        </td>

                        <td>
                          ${esc(
                            item.ownerName ||
                            item.ownerEmail ||
                            '—'
                          )}
                        </td>

                        <td>
                          ${esc(
                            item.phone ||
                            '—'
                          )}
                        </td>

                        <td>
                          ${statusBadge(status)}
                        </td>

                        <td>
                          ${esc(
                            item.plan ||
                            'Demo'
                          )}
                        </td>

                        <td>
                          ${dateText(endDate)}
                        </td>

                      </tr>
                    `;
                  }).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No gyms found',
              'Registered FITDESK gyms will appear here.'
            )
      }

    </section>
  `;
}


// ============================================================
// ADMIN — PLANS
// ============================================================

async function adminPlans() {

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Plans</h1>

        <p class="muted">
          Manage FITDESK subscription plans.
        </p>
      </div>

    </div>


    <section class="cards-grid">

      ${adminPlanCard(
        'Starter',
        999,
        30,
        'Basic FITDESK access for small gyms.'
      )}

      ${adminPlanCard(
        'Growth',
        1999,
        90,
        'For growing gyms and active member management.'
      )}

      ${adminPlanCard(
        'Pro',
        2999,
        180,
        'Long-term FITDESK access for established gyms.'
      )}

      ${adminPlanCard(
        'Yearly',
        4999,
        365,
        'Best value for full-year access.'
      )}

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Plan Configuration</h2>

          <p class="muted">
            Current standard FITDESK plans.
          </p>
        </div>

      </div>

      <div class="overview-list">

        <div class="overview-row">
          <span>Starter</span>
          <strong>
            ${money(999)} / 30 days
          </strong>
        </div>

        <div class="overview-row">
          <span>Growth</span>
          <strong>
            ${money(1999)} / 90 days
          </strong>
        </div>

        <div class="overview-row">
          <span>Pro</span>
          <strong>
            ${money(2999)} / 180 days
          </strong>
        </div>

        <div class="overview-row">
          <span>Yearly</span>
          <strong>
            ${money(4999)} / 365 days
          </strong>
        </div>

      </div>

    </section>
  `;
}


function adminPlanCard(
  name,
  price,
  duration,
  description
) {
  return `
    <article class="plan-card">

      <div class="plan-card-top">

        <div>
          <span class="badge">
            ${esc(name)}
          </span>

          <h3>
            ${money(price)}
          </h3>
        </div>

        <span class="muted">
          ${duration} days
        </span>

      </div>

      <p class="muted">
        ${esc(description)}
      </p>

      <div class="plan-card-footer">

        <span>
          ${money(
            Math.round(
              price / duration
            )
          )}
          / day
        </span>

        <span class="status-badge status-active">
          Active
        </span>

      </div>

    </article>
  `;
}


// ============================================================
// ADMIN — SUBSCRIPTIONS
// ============================================================

async function adminSubscriptions() {

  const snap =
    await getDocs(
      collection(db, 'gyms')
    );

  const data =
    rows(snap).filter(
      item =>
        item.subscriptionStatus === 'active'
    );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Subscriptions</h1>

        <p class="muted">
          Monitor active FITDESK subscriptions.
        </p>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Active Subscriptions</h2>

          <p class="muted">
            ${data.length}
            active subscription${data.length === 1 ? '' : 's'}
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search subscriptions..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Plan</th>
                    <th>Started</th>
                    <th>Ends</th>
                    <th>Remaining</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(item => {

                    const remaining =
                      daysLeft(
                        item.subscriptionEnd
                      );

                    return `
                      <tr>

                        <td>
                          <strong>
                            ${esc(
                              item.name ||
                              'Gym'
                            )}
                          </strong>

                          <div class="muted small">
                            ${esc(
                              item.ownerEmail ||
                              item.email ||
                              ''
                            )}
                          </div>
                        </td>

                        <td>
                          ${esc(
                            item.plan ||
                            'FITDESK'
                          )}
                        </td>

                        <td>
                          ${dateText(
                            item.subscriptionStart
                          )}
                        </td>

                        <td>
                          ${dateText(
                            item.subscriptionEnd
                          )}
                        </td>

                        <td>
                          ${
                            remaining > 0
                              ? statusBadge(
                                  `${remaining} days`
                                )
                              : statusBadge(
                                  'expired'
                                )
                          }
                        </td>

                      </tr>
                    `;
                  }).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No active subscriptions',
              'Approved subscriptions will appear here.'
            )
      }

    </section>
  `;
}


// ============================================================
// ADMIN — PAYMENT REQUESTS
// ============================================================

async function adminPayments() {

  const snap =
    await getDocs(
      collection(db, 'activationRequests')
    );

  const data =
    rows(snap).sort(
      (a, b) => {

        const da =
          asDate(
            a.createdAt
          )?.getTime() || 0;

        const db =
          asDate(
            b.createdAt
          )?.getTime() || 0;

        return db - da;
      }
    );

  const pending =
    data.filter(
      item =>
        item.status === 'pending'
    ).length;

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Payment Requests</h1>

        <p class="muted">
          Review FITDESK activation requests.
        </p>
      </div>

      <div class="page-summary">
        <strong>${pending}</strong>
        <span>Pending</span>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Activation Requests</h2>

          <p class="muted">
            Approve a verified payment to activate a gym.
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search requests..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Plan</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Requested</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(request => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            request.gymName ||
                            'Gym'
                          )}
                        </strong>

                        <div class="muted small">
                          ${esc(
                            request.ownerEmail ||
                            ''
                          )}
                        </div>
                      </td>

                      <td>
                        ${esc(
                          request.plan ||
                          'Starter'
                        )}
                      </td>

                      <td>
                        ${money(
                          request.amount
                        )}
                      </td>

                      <td>
                        ${statusBadge(
                          request.status ||
                          'pending'
                        )}
                      </td>

                      <td>
                        ${dateTimeText(
                          request.createdAt
                        )}
                      </td>

                      <td>

                        ${
                          request.status === 'pending'
                            ? `
                              <div class="table-actions">

                                <button
                                  type="button"
                                  class="btn btn-primary"
                                  data-action="approve-request"
                                  data-id="${esc(request.id)}"
                                >
                                  Approve
                                </button>

                                <button
                                  type="button"
                                  class="btn btn-ghost"
                                  data-action="decline-request"
                                  data-id="${esc(request.id)}"
                                >
                                  Decline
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
              'Activation requests from gyms will appear here.'
            )
      }

    </section>
  `;
}


// ============================================================
// ADMIN — APPROVE ACTIVATION
// ============================================================

async function approveActivationRequest(
  requestId
) {

  if (!requestId) return;

  const requestRef =
    doc(
      db,
      'activationRequests',
      requestId
    );

  const requestSnap =
    await getDoc(requestRef);

  if (!requestSnap.exists()) {
    alert(
      'Payment request not found.'
    );
    return;
  }

  const request =
    requestSnap.data();

  if (request.status !== 'pending') {
    alert(
      'This request has already been processed.'
    );
    return;
  }

  const duration =
    Number(
      request.duration ||
      30
    );

  const start =
    new Date();

  const end =
    new Date(start);

  end.setDate(
    end.getDate() + duration
  );

  const startISO =
    start.toISOString();

  const endISO =
    end.toISOString();

  try {

    if (request.gymId) {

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
            'Starter',
          subscriptionStart:
            startISO,
          subscriptionEnd:
            endISO,
          activatedAt:
            startISO,
          updatedAt:
            startISO
        }
      );

    }

    await updateDoc(
      requestRef,
      {
        status: 'approved',
        approvedAt: startISO,
        approvedBy:
          user?.email ||
          ADMIN_EMAIL,
        updatedAt: startISO
      }
    );

    alert(
      'Activation approved successfully.'
    );

    await render();

  } catch (error) {

    console.error(error);

    alert(
      'Could not approve activation.'
    );
  }
}


// ============================================================
// ADMIN — DECLINE ACTIVATION
// ============================================================

async function declineActivationRequest(
  requestId
) {

  if (!requestId) return;

  const confirmed =
    confirm(
      'Decline this activation request?'
    );

  if (!confirmed) return;

  try {

    await updateDoc(
      doc(
        db,
        'activationRequests',
        requestId
      ),
      {
        status: 'declined',
        declinedAt: nowISO(),
        declinedBy:
          user?.email ||
          ADMIN_EMAIL,
        updatedAt: nowISO()
      }
    );

    alert(
      'Activation request declined.'
    );

    await render();

  } catch (error) {

    console.error(error);

    alert(
      'Could not decline request.'
    );
  }
}


// ============================================================
// ADMIN — SUPPORT
// ============================================================

async function adminSupport() {

  const snap =
    await getDocs(
      collection(db, 'supportTickets')
    );

  const data =
    rows(snap).sort(
      (a, b) => {

        const da =
          asDate(
            a.createdAt
          )?.getTime() || 0;

        const db =
          asDate(
            b.createdAt
          )?.getTime() || 0;

        return db - da;
      }
    );

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Support</h1>

        <p class="muted">
          Handle support requests from FITDESK customers.
        </p>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Customer Tickets</h2>

          <p class="muted">
            ${data.length}
            support ticket${data.length === 1 ? '' : 's'}
          </p>
        </div>

        <input
          type="search"
          class="search-input"
          placeholder="Search tickets..."
          data-search
        />

      </div>


      ${
        data.length
          ? `
            <div class="table-wrap">

              <table data-search-target>

                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Subject</th>
                    <th>Message</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  ${data.map(ticket => `
                    <tr>

                      <td>
                        <strong>
                          ${esc(
                            ticket.gymName ||
                            'Gym'
                          )}
                        </strong>
                      </td>

                      <td>
                        ${esc(
                          ticket.subject ||
                          'Support'
                        )}
                      </td>

                      <td>
                        <span class="table-message">
                          ${esc(
                            ticket.message ||
                            '—'
                          )}
                        </span>
                      </td>

                      <td>
                        ${statusBadge(
                          ticket.status ||
                          'open'
                        )}
                      </td>

                      <td>
                        ${dateTimeText(
                          ticket.createdAt
                        )}
                      </td>

                      <td>

                        ${
                          ticket.status !== 'resolved'
                            ? `
                              <button
                                type="button"
                                class="btn btn-primary"
                                data-action="resolve-ticket"
                                data-id="${esc(ticket.id)}"
                              >
                                Resolve
                              </button>
                            `
                            : `
                              <span class="muted">
                                Resolved
                              </span>
                            `
                        }

                      </td>

                    </tr>
                  `).join('')}

                </tbody>

              </table>

            </div>
          `
          : emptyState(
              'No support tickets',
              'Customer support requests will appear here.'
            )
      }

    </section>
  `;
}


// ============================================================
// ADMIN — RESOLVE SUPPORT TICKET
// ============================================================

async function resolveSupportTicket(
  ticketId
) {

  if (!ticketId) return;

  try {

    await updateDoc(
      doc(
        db,
        'supportTickets',
        ticketId
      ),
      {
        status: 'resolved',
        resolvedAt: nowISO(),
        resolvedBy:
          user?.email ||
          ADMIN_EMAIL,
        updatedAt: nowISO()
      }
    );

    alert(
      'Support ticket marked as resolved.'
    );

    await render();

  } catch (error) {

    console.error(error);

    alert(
      'Could not update support ticket.'
    );
  }
}


// ============================================================
// ADMIN — SETTINGS
// ============================================================

async function adminSettings() {

  return `
    <div class="page-head">

      <div>
        <div class="page-kicker">
          SUPER ADMIN
        </div>

        <h1>Admin Settings</h1>

        <p class="muted">
          FITDESK platform configuration.
        </p>
      </div>

    </div>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Platform Information</h2>

          <p class="muted">
            Application and support information.
          </p>
        </div>

      </div>

      <div class="overview-list">

        <div class="overview-row">
          <span>Application</span>
          <strong>
            FITDESK
          </strong>
        </div>

        <div class="overview-row">
          <span>Developer</span>
          <strong>
            ${esc(BRAND.developer)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Admin Account</span>
          <strong>
            ${esc(ADMIN_EMAIL)}
          </strong>
        </div>

        <div class="overview-row">
          <span>Demo Period</span>
          <strong>
            7 Days
          </strong>
        </div>

      </div>

    </section>


    <section class="panel">

      <div class="panel-head">

        <div>
          <h2>Security Notice</h2>

          <p class="muted">
            Admin access is currently controlled by the
            configured administrator account and PIN.
          </p>
        </div>

      </div>

      <div class="notice-box">
        Production deployment should use secure
        server-side role checks and Firestore security
        rules before commercial use.
      </div>

    </section>
  `;
}


// ============================================================
// MODAL SYSTEM
// ============================================================

let activeModal = null;


function openModal(
  title,
  body,
  options = {}
) {

  closeModal();

  const root =
    document.createElement('div');

  root.className =
    'modal-root';

  root.innerHTML = `
    <div class="modal-backdrop"></div>

    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="${esc(title)}"
    >

      <div class="modal-head">

        <div>

          <h2>
            ${esc(title)}
          </h2>

          ${
            options.subtitle
              ? `
                <p class="muted">
                  ${esc(options.subtitle)}
                </p>
              `
              : ''
          }

        </div>

        <button
          type="button"
          class="modal-close"
          data-modal-close
          aria-label="Close"
        >
          ×
        </button>

      </div>

      <div class="modal-body">
        ${body}
      </div>

    </div>
  `;

  document.body.appendChild(root);

  activeModal = root;

  root
    .querySelector('.modal-backdrop')
    .addEventListener(
      'click',
      closeModal
    );

  root
    .querySelectorAll('[data-modal-close]')
    .forEach(button => {

      button.addEventListener(
        'click',
        closeModal
      );

    });

  document.body.classList.add(
    'modal-open'
  );

  return root
    .querySelector('.modal');
}


function closeModal() {

  if (!activeModal) return;

  activeModal.remove();

  activeModal = null;

  document.body.classList.remove(
    'modal-open'
  );
}


// ============================================================
// ACTIVATION FLOW
// ============================================================

function openActivationModal() {

  const currentPlan =
    gym?.plan ||
    'Starter';

  const body = `
    <form id="activation-form" class="form-grid">

      <div class="field full">

        <label>
          Select Plan
        </label>

        <select id="activation-plan">

          <option
            value="Starter"
            data-price="999"
            data-duration="30"
          >
            Starter — ₹999 / 30 Days
          </option>

          <option
            value="Growth"
            data-price="1999"
            data-duration="90"
          >
            Growth — ₹1,999 / 90 Days
          </option>

          <option
            value="Pro"
            data-price="2999"
            data-duration="180"
          >
            Pro — ₹2,999 / 180 Days
          </option>

          <option
            value="Yearly"
            data-price="4999"
            data-duration="365"
          >
            Yearly — ₹4,999 / 365 Days
          </option>

        </select>

      </div>


      <div class="activation-price-card">

        <span>
          Selected Plan
        </span>

        <strong id="activation-price">
          ₹999
        </strong>

        <small id="activation-duration">
          30 days
        </small>

      </div>


      <div class="field full">

        <label for="activation-reference">
          Payment Reference
        </label>

        <input
          id="activation-reference"
          type="text"
          placeholder="UPI transaction ID / reference"
          required
        />

      </div>


      <div class="notice-box full">

        After submitting your payment reference,
        FITDESK admin will verify the payment and
        activate your subscription.

      </div>


      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Submit Activation Request
        </button>

      </div>

    </form>
  `;

  const modal =
    openModal(
      'Activate FITDESK',
      body,
      {
        subtitle:
          'Choose a plan and submit your payment reference.'
      }
    );

  const planSelect =
    modal.querySelector(
      '#activation-plan'
    );

  const priceElement =
    modal.querySelector(
      '#activation-price'
    );

  const durationElement =
    modal.querySelector(
      '#activation-duration'
    );

  function updatePlanPreview() {

    const option =
      planSelect.options[
        planSelect.selectedIndex
      ];

    const price =
      Number(
        option.dataset.price || 0
      );

    const duration =
      Number(
        option.dataset.duration || 0
      );

    priceElement.textContent =
      money(price);

    durationElement.textContent =
      `${duration} days`;
  }

  planSelect.addEventListener(
    'change',
    updatePlanPreview
  );

  planSelect.value =
    [
      ...planSelect.options
    ].some(
      option =>
        option.value === currentPlan
    )
      ? currentPlan
      : 'Starter';

  updatePlanPreview();


  modal
    .querySelector(
      '#activation-form'
    )
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const option =
          planSelect.options[
            planSelect.selectedIndex
          ];

        const plan =
          option.value;

        const amount =
          Number(
            option.dataset.price || 0
          );

        const duration =
          Number(
            option.dataset.duration || 30
          );

        const reference =
          modal
            .querySelector(
              '#activation-reference'
            )
            .value
            .trim();

        if (!reference) {

          alert(
            'Please enter the payment reference.'
          );

          return;
        }

        try {

          await addDoc(
            collection(
              db,
              'activationRequests'
            ),
            {
              gymId,
              gymName:
                gym?.name ||
                'FITDESK Gym',
              ownerId:
                user?.uid ||
                '',
              ownerEmail:
                user?.email ||
                '',
              plan,
              amount,
              duration,
              paymentReference:
                reference,
              status:
                'pending',
              createdAt:
                nowISO(),
              updatedAt:
                nowISO()
            }
          );

          closeModal();

          alert(
            'Activation request submitted. FITDESK admin will verify it.'
          );

          current = 'my-plan';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not submit activation request.'
          );
        }
      }
    );
}


// ============================================================
// SUPPORT TICKET MODAL
// ============================================================

function openSupportTicketModal() {

  const body = `
    <form id="support-form" class="form-grid">

      ${field(
        'support-subject',
        'Subject',
        'text',
        '',
        'What do you need help with?',
        true
      )}

      <div class="field full">

        <label for="support-message">
          Message
        </label>

        <textarea
          id="support-message"
          rows="6"
          placeholder="Explain your issue clearly..."
          required
        ></textarea>

      </div>


      <div class="modal-actions full">

        <button
          type="button"
          class="btn btn-ghost"
          data-modal-close
        >
          Cancel
        </button>

        <button
          type="submit"
          class="btn btn-primary"
        >
          Create Ticket
        </button>

      </div>

    </form>
  `;

  const modal =
    openModal(
      'New Support Ticket',
      body
    );

  modal
    .querySelector(
      '#support-form'
    )
    .addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        const subject =
          modal
            .querySelector(
              '#support-subject'
            )
            .value
            .trim();

        const message =
          modal
            .querySelector(
              '#support-message'
            )
            .value
            .trim();

        if (!subject || !message) {

          alert(
            'Please complete the support request.'
          );

          return;
        }

        try {

          await addDoc(
            collection(
              db,
              'supportTickets'
            ),
            {
              gymId,
              gymName:
                gym?.name ||
                'FITDESK Gym',
              ownerId:
                user?.uid ||
                '',
              ownerEmail:
                user?.email ||
                '',
              subject,
              message,
              status:
                'open',
              createdAt:
                nowISO(),
              updatedAt:
                nowISO()
            }
          );

          closeModal();

          alert(
            'Support ticket created.'
          );

          current = 'support';

          await render();

        } catch (error) {

          console.error(error);

          alert(
            'Could not create support ticket.'
          );
        }
      }
    );
}


// ============================================================
// NAVIGATION
// ============================================================

async function navigateTo(
  page
) {

  if (!page) return;

  if (
    !isAdmin() &&
    page.startsWith('admin-')
  ) {
    current = 'dashboard';
    return render();
  }

  previousPage =
    current;

  current =
    page;

  mobileMenuOpen =
    false;

  await render();
}


// ============================================================
// GLOBAL EVENT BINDING
// ============================================================

function bindEvents() {

  document
    .querySelectorAll(
      '[data-nav]'
    )
    .forEach(button => {

      button.addEventListener(
        'click',
        async () => {

          await navigateTo(
            button.dataset.nav
          );

        }
      );

    });


  document
    .querySelectorAll(
      '[data-action]'
    )
    .forEach(button => {

      button.addEventListener(
        'click',
        async () => {

          const action =
            button.dataset.action;

          const id =
            button.dataset.id;

          try {

            if (
              action ===
              'add-member'
            ) {
              openMemberModal();
              return;
            }

            if (
              action ===
              'mark-attendance'
            ) {
              await markAttendance(id);
              return;
            }

            if (
              action ===
              'add-membership'
            ) {
              openMembershipModal();
              return;
            }

            if (
              action ===
              'add-payment'
            ) {
              openPaymentModal();
              return;
            }

            if (
              action ===
              'add-expense'
            ) {
              openExpenseModal();
              return;
            }

            if (
              action ===
              'add-enquiry'
            ) {
              openEnquiryModal();
              return;
            }

            if (
              action ===
              'add-staff'
            ) {
              openStaffModal();
              return;
            }

            if (
              action ===
              'activate'
            ) {
              openActivationModal();
              return;
            }

            if (
              action ===
              'support'
            ) {
              openSupportTicketModal();
              return;
            }

            if (
              action ===
              'approve-request'
            ) {
              await approveActivationRequest(id);
              return;
            }

            if (
              action ===
              'decline-request'
            ) {
              await declineActivationRequest(id);
              return;
            }

            if (
              action ===
              'resolve-ticket'
            ) {
              await resolveSupportTicket(id);
              return;
            }

            if (
              action ===
              'refresh'
            ) {
              await render();
              return;
            }

          } catch (error) {

            console.error(
              'Action error:',
              error
            );

            alert(
              'Something went wrong.'
            );
          }

        }
      );

    });


  const settingsForm =
    document.getElementById(
      'settings-form'
    );

  if (settingsForm) {

    settingsForm.addEventListener(
      'submit',
      async event => {

        event.preventDefault();

        await saveSettings();

      }
    );

  }


  document
    .querySelectorAll(
      '[data-search]'
    )
    .forEach(input => {

      input.addEventListener(
        'input',
        () => {

          const query =
            input.value
              .trim()
              .toLowerCase();

          const target =
            input
              .closest('.panel')
              ?.querySelector(
                '[data-search-target]'
              );

          if (!target) return;

          target
            .querySelectorAll(
              'tbody tr'
            )
            .forEach(row => {

              row.style.display =
                row.textContent
                  .toLowerCase()
                  .includes(query)
                    ? ''
                    : 'none';

            });

        }
      );

    });


  const menuButton =
    document.querySelector(
      '[data-mobile-menu]'
    );

  if (menuButton) {

    menuButton.addEventListener(
      'click',
      () => {

        mobileMenuOpen =
          !mobileMenuOpen;

        render();

      }
    );

  }


  const overlay =
    document.querySelector(
      '[data-mobile-overlay]'
    );

  if (overlay) {

    overlay.addEventListener(
      'click',
      () => {

        mobileMenuOpen =
          false;

        render();

      }
    );

  }


  document
    .querySelectorAll(
      '[data-back]'
    )
    .forEach(button => {

      button.addEventListener(
        'click',
        async () => {

          if (
            previousPage &&
            previousPage !== current
          ) {

            const target =
              previousPage;

            previousPage =
              null;

            await navigateTo(
              target
            );

          } else {

            await navigateTo(
              'dashboard'
            );

          }

        }
      );

    });


  document
    .querySelectorAll(
      '[data-signout]'
    )
    .forEach(button => {

      button.addEventListener(
        'click',
        async () => {

          try {

            await signOut(auth);

          } catch (error) {

            console.error(error);

            alert(
              'Could not sign out.'
            );

          }

        }
      );

    });


  document
    .querySelectorAll(
      '[data-use-another-account]'
    )
    .forEach(button => {

      button.addEventListener(
        'click',
        async () => {

          try {

            await signOut(auth);

          } catch (error) {

            console.error(error);

          }

        }
      );

    });

}


// ============================================================
// PAGE RENDERER
// ============================================================

async function renderPage() {

  if (isAdmin()) {

    switch (current) {

      case 'admin-gyms':
        return adminGyms();

      case 'admin-plans':
        return adminPlans();

      case 'admin-subscriptions':
        return adminSubscriptions();

      case 'admin-payments':
        return adminPayments();

      case 'admin-support':
        return adminSupport();

      case 'admin-settings':
        return adminSettings();

      case 'admin-overview':
      default:
        return adminOverview();

    }

  }


  switch (current) {

    case 'members':
      return members();

    case 'attendance':
      return attendance();

    case 'memberships':
      return memberships();

    case 'payments':
      return payments();

    case 'expenses':
      return expenses();

    case 'enquiries':
      return enquiries();

    case 'staff':
      return staff();

    case 'reports':
      return reports();

    case 'my-plan':
      return myPlan();

    case 'support':
      return support();

    case 'settings':
      return settings();

    case 'dashboard':
    default:
      return dashboard();

  }

}


// ============================================================
// MAIN RENDER
// ============================================================

async function render() {

  if (!user) {

    app.innerHTML =
      authCard();

    bindAuthEvents();

    return;
  }


  if (isAdmin() && !unlocked) {

    app.innerHTML =
      adminPinScreen();

    bindAdminPinEvents();

    return;
  }


  if (!isAdmin() && !unlocked) {

    const snap =
      await getDoc(
        doc(
          db,
          'users',
          user.uid
        )
      );

    if (
      snap.exists() &&
      snap.data()?.pinHash
    ) {

      app.innerHTML =
        ownerPinLogin();

      bindOwnerPinLogin();

      return;

    }

    app.innerHTML =
      ownerPinSetup();

    bindOwnerPinSetup();

    return;
  }


  if (
    !isAdmin() &&
    (!gymId || !gym)
  ) {

    await ensureGym();

    if (!gymId || !gym) {

      app.innerHTML =
        gymSetup();

      bindGymSetup();

      return;
    }

  }


  const page =
    await renderPage();


  app.innerHTML =
    shell(page);


  bindEvents();

  updateClock();

}


// ============================================================
// AUTH STATE
// ============================================================

onAuthStateChanged(
  auth,
  async currentUser => {

    user =
      currentUser || null;

    unlocked =
      false;

    current =
      isAdmin()
        ? 'admin-overview'
        : 'dashboard';

    previousPage =
      null;

    gym =
      null;

    gymId =
      null;


    if (!user) {

      app.innerHTML =
        authCard();

      bindAuthEvents();

      return;

    }


    try {

      if (isAdmin()) {

        await render();

        return;

      }


      const userRef =
        doc(
          db,
          'users',
          user.uid
        );

      const userSnap =
        await getDoc(userRef);


      if (!userSnap.exists()) {

        await setDoc(
          userRef,
          {
            uid:
              user.uid,
            email:
              user.email ||
              '',
            displayName:
              user.displayName ||
              '',
            photoURL:
              user.photoURL ||
              '',
            role:
              'owner',
            createdAt:
              nowISO(),
            updatedAt:
              nowISO()
          },
          {
            merge:
              true
          }
        );

      }


      const latestUserSnap =
        await getDoc(userRef);

      userDoc =
        latestUserSnap.exists()
          ? latestUserSnap.data()
          : null;


      const existingGymId =
        userDoc?.gymId ||
        null;


      if (existingGymId) {

        gymId =
          existingGymId;

        const gymSnap =
          await getDoc(
            doc(
              db,
              'gyms',
              gymId
            )
          );

        if (gymSnap.exists()) {

          gym = {
            id:
              gymSnap.id,
            ...gymSnap.data()
          };

        }

      }


      await render();

    } catch (error) {

      console.error(
        'Authentication boot error:',
        error
      );

      app.innerHTML = `
        <div class="auth-screen">

          <div class="auth-card">

            ${brandMark()}

            <h1>
              Something went wrong
            </h1>

            <p class="muted">
              FITDESK could not load your account.
            </p>

            <button
              type="button"
              class="btn btn-primary"
              data-retry
            >
              Try Again
            </button>

          </div>

        </div>
      `;
    }
  }
);
