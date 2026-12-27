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
let unlocked = false;
let mobileMenuOpen = false;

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
  ['settings', 'Settings', '⚙']
];

const ADMIN_NAV = [
  ['admin-overview', 'Overview', '⌂'],
  ['admin-gyms', 'Gyms', '▦'],
  ['admin-subscriptions', 'Subscriptions', '◷'],
  ['admin-payments', 'Payments', '₹'],
  ['admin-logs', 'Logs', '≡'],
  ['admin-settings', 'Settings', '⚙']
];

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
  return new Date().toISOString().slice(0, 10);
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

function field(label, name, value = '', type = 'text', placeholder = '') {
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
    settings: '⚙'
  };

  return icons[name] || '•';
}

function authCard(title, subtitle, content) {
  return `
    <main class="auth-page">
      <section class="auth-card">
        <div class="brand-mark">F</div>
        <div class="brand-title">FITDESK</div>
        <div class="brand-subtitle">GYM MANAGEMENT</div>
        <h1>${esc(title)}</h1>
        <p>${esc(subtitle)}</p>
        ${content}
      </section>
    </main>
  `;
}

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

function pinSetup() {
  app.innerHTML = authCard(
    'Create your PIN',
    'Your PIN protects access to your FITDESK workspace.',
    `
      <form id="pinSetupForm">
        ${field('6-digit PIN', 'pin', '', 'password', '••••••')}
        ${field('Confirm PIN', 'confirm', '', 'password', '••••••')}

        <button class="primary-btn wide">Create PIN</button>
      </form>
    `
  );

  document.getElementById('pinSetupForm').onsubmit = async e => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);
    const pin = String(fd.get('pin') || '');
    const confirm = String(fd.get('confirm') || '');

    if (!/^\d{6}$/.test(pin)) {
      alert('PIN must contain exactly 6 digits.');
      return;
    }

    if (pin !== confirm) {
      alert('PINs do not match.');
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
}

function pinLogin() {
  app.innerHTML = authCard(
    'Welcome back',
    'Enter your 6-digit PIN to unlock FITDESK.',
    `
      <form id="pinLoginForm">
        ${field('PIN', 'pin', '', 'password', '••••••')}

        <button class="primary-btn wide">Unlock FITDESK</button>

        <button type="button" class="text-btn" id="useAnother">
          Use another Google account
        </button>
      </form>
    `
  );

  document.getElementById('pinLoginForm').onsubmit = async e => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);
    const pin = String(fd.get('pin') || '');

    if (!/^\d{6}$/.test(pin)) {
      alert('Enter a 6-digit PIN.');
      return;
    }

    const hash = await hashPin(pin);

    if (hash !== userDoc.pinHash) {
      alert('Incorrect PIN.');
      return;
    }

    unlocked = true;
    render();
  };

  document.getElementById('useAnother').onclick = async () => {
    unlocked = false;
    userDoc = null;
    gym = null;
    gymId = null;
    await signOut(auth);
  };
}

function gymSetup() {
  app.innerHTML = authCard(
    'Set up your gym',
    'Add your gym details to start using FITDESK.',
    `
      <form id="gymSetupForm">
        ${field('Gym name', 'name', '', 'text', 'Your Gym')}
        ${field('Phone', 'phone', '', 'tel', '9876543210')}
        ${field('Email', 'email', user.email || '', 'email')}
        ${field('Address', 'address', '', 'text', 'Gym address')}

        <button class="primary-btn wide">
          Complete Setup
        </button>
      </form>
    `
  );

  document.getElementById('gymSetupForm').onsubmit = async e => {
    e.preventDefault();

    const fd = new FormData(e.currentTarget);

    const gymData = {
      ownerId: user.uid,
      name: String(fd.get('name') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      createdAt: new Date().toISOString(),
      demoStartedAt: new Date().toISOString(),
      demoDays: 7,
      status: 'demo'
    };

    const gymRef = await addDoc(collection(db, 'gyms'), gymData);

    gymId = gymRef.id;
    gym = {
      id: gymRef.id,
      ...gymData
    };

    await setDoc(
      doc(db, 'users', user.uid),
      {
        gymId,
        role: user.email === ADMIN_EMAIL ? 'superAdmin' : 'owner'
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

  const snap = await getDoc(doc(db, 'gyms', gymId));

  if (snap.exists()) {
    gym = {
      id: snap.id,
      ...snap.data()
    };
  }
}

function isAdmin() {
  return user?.email === ADMIN_EMAIL || userDoc?.role === 'superAdmin';
}

function demoExpired() {
  if (!gym?.demoStartedAt) return false;

  if (gym.status === 'active' || gym.subscriptionStatus === 'active') {
    return false;
  }

  const start = new Date(gym.demoStartedAt);
  const end = new Date(start);

  end.setDate(end.getDate() + Number(gym.demoDays || 7));

  return new Date() > end;
}

function demoRemaining() {
  if (!gym?.demoStartedAt) return 7;

  const start = new Date(gym.demoStartedAt);
  const end = new Date(start);

  end.setDate(end.getDate() + Number(gym.demoDays || 7));

  return Math.max(
    0,
    Math.ceil((end - new Date()) / 86400000)
  );
}

function demoBanner() {
  if (!gym || gym.status === 'active' || gym.subscriptionStatus === 'active') {
    return '';
  }

  const days = demoRemaining();

  return `
    <div class="demo-banner">
      <div>
        <strong>${days} day${days === 1 ? '' : 's'} left in demo</strong>
        <span>Activate FITDESK to keep your gym workspace unlocked.</span>
      </div>
      <button class="small-btn" data-nav="settings">
        Activate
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
      <p>Your FITDESK demo has ended. Activate your workspace to continue.</p>
      <button class="primary-btn" data-nav="settings">
        Open Activation
      </button>
    </div>
  `;
}

function shell(content, title, subtitle = '') {
  const nav = isAdmin() ? ADMIN_NAV : OWNER_NAV;

  return `
    <div class="app-shell ${mobileMenuOpen ? 'menu-open' : ''}">
      <div class="mobile-overlay" id="mobileOverlay"></div>

      <aside class="sidebar">
        <div class="side-brand">
          <div class="brand-mark small">F</div>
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
              <span>${esc(label)}</span>
            </button>
          `).join('')}
        </nav>

        <div class="side-bottom">
          <div class="profile-mini">
            <div class="avatar">
              ${esc((user?.displayName || user?.email || 'U').charAt(0).toUpperCase())}
            </div>
            <div>
              <strong>${esc(user?.displayName || 'FITDESK User')}</strong>
              <span>${esc(isAdmin() ? 'Super Admin' : 'Gym Owner')}</span>
            </div>
          </div>

          <button class="signout-btn" id="signOutBtn">
            Sign out
          </button>
        </div>
      </aside>

      <main class="main-area">
        <header class="topbar">
          <button class="hamburger" id="hamburgerBtn" aria-label="Menu">
            <span></span>
            <span></span>
            <span></span>
          </button>

          <div class="top-title">
            <h1>${esc(title)}</h1>
            ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
          </div>

          <div class="top-actions">
            <div class="top-gym">
              ${esc(gym?.name || 'FITDESK')}
            </div>
            <div class="avatar">
              ${esc((user?.displayName || user?.email || 'U').charAt(0).toUpperCase())}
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

  const activeMembers = members.filter(m =>
    m.status === 'active'
  ).length;

  const todayAttendance = attendance.filter(a =>
    a.date === today()
  ).length;

  const monthKey = today().slice(0, 7);

  const monthRevenue = payments
    .filter(p => String(p.date || '').startsWith(monthKey))
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const monthExpenses = expenses
    .filter(p => String(p.date || '').startsWith(monthKey))
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const expiring = memberships.filter(m => {
    const d = daysLeft(m.endDate);
    return d >= 0 && d <= 7;
  }).length;

  const pending = memberships.reduce(
    (sum, m) => sum + Number(m.pendingAmount || 0),
    0
  );

  return `
    <div class="dashboard-grid">
      ${statCard('Total Members', members.length, 'All registered members')}
      ${statCard('Active Members', activeMembers, 'Currently active')}
      ${statCard("Today's Attendance", todayAttendance, 'Check-ins today')}
      ${statCard('Monthly Revenue', money(monthRevenue), 'This month')}
      ${statCard('Monthly Expenses', money(monthExpenses), 'This month')}
      ${statCard('Pending Amount', money(pending), 'Membership dues')}
      ${statCard('Expiring Soon', expiring, 'Next 7 days')}
      ${statCard('Enquiries', enquiries.length, 'Total leads')}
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
          <button class="quick-card" data-nav="members">
            <b>+ Add Member</b>
            <span>Create a new member</span>
          </button>

          <button class="quick-card" data-nav="attendance">
            <b>✓ Attendance</b>
            <span>Mark today's attendance</span>
          </button>

          <button class="quick-card" data-nav="payments">
            <b>₹ Payment</b>
            <span>Record a payment</span>
          </button>

          <button class="quick-card" data-nav="enquiries">
            <b>✉ Enquiry</b>
            <span>Add a new lead</span>
          </button>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>Membership alerts</h2>
            <p>Members needing attention</p>
          </div>
          <button class="small-btn" data-nav="memberships">
            View all
          </button>
        </div>

        ${
          memberships
            .filter(m => daysLeft(m.endDate) <= 7)
            .slice(0, 6)
            .map(m => `
              <div class="list-row">
                <div>
                  <strong>${esc(m.memberName || 'Member')}</strong>
                  <span>${dateText(m.endDate)}</span>
                </div>
                ${statusBadge(daysLeft(m.endDate) < 0 ? 'expired' : 'expiring')}
              </div>
            `).join('')
          ||
          emptyState('No membership alerts', 'Everything looks good right now.')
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
  const s = String(status || '').toLowerCase();

  let cls = 'neutral';
  let text = status || 'Unknown';

  if (s === 'active') cls = 'success';
  if (s === 'paid') cls = 'success';
  if (s === 'pending') cls = 'warning';
  if (s === 'expired') cls = 'danger';
  if (s === 'expiring') cls = 'warning';
  if (s === 'inactive') cls = 'danger';
  if (s === 'new') cls = 'info';

  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

function emptyState(title, text) {
  return `
    <div class="empty-state">
      <strong>${esc(title)}</strong>
      <span>${esc(text)}</span>
    </div>
  `;
}

async function members() {
  const snap = await getDocs(col('members'));
  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Members</h2>
          <p>Manage your gym members</p>
        </div>

        <button class="primary-btn" id="addMemberBtn">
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
              data-name="${esc((m.name || '').toLowerCase())}"
              data-phone="${esc((m.phone || '').toLowerCase())}"
              data-email="${esc((m.email || '').toLowerCase())}"
              data-status="${esc(m.status || '')}"
            >
              <td>
                <div class="person-cell">
                  <div class="avatar">
                    ${esc((m.name || 'M').charAt(0).toUpperCase())}
                  </div>
                  <div>
                    <strong>${esc(m.name || 'Unnamed')}</strong>
                    <span>${esc(m.email || 'No email')}</span>
                  </div>
                </div>
              </td>

              <td>${esc(m.phone || '—')}</td>
              <td>${esc(m.gender || '—')}</td>
              <td>${statusBadge(m.status || 'active')}</td>
              <td>${dateText(m.joinDate)}</td>

              <td>
                <div class="row-actions">
                  <button class="icon-btn" data-edit-member="${m.id}">Edit</button>
                  <button class="icon-btn danger-btn" data-delete-member="${m.id}">Delete</button>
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
    const snap = await getDoc(ref('members', id));
    if (snap.exists()) data = snap.data();
  }

  openModal(
    id ? 'Edit Member' : 'Add Member',
    `
      <form id="memberForm">
        ${field('Full name', 'name', data.name || '', 'text', 'Member name')}
        ${field('Phone', 'phone', data.phone || '', 'tel', 'Phone number')}
        ${field('Email', 'email', data.email || '', 'email', 'Email')}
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
        name: String(fd.get('name') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        email: String(fd.get('email') || '').trim(),
        gender: String(fd.get('gender') || ''),
        status: String(fd.get('status') || 'active'),
        joinDate: String(fd.get('joinDate') || today()),
        updatedAt: new Date().toISOString()
      };

      if (!payload.name) {
        alert('Enter member name.');
        return;
      }

      if (id) {
        await updateDoc(ref('members', id), payload);
      } else {
        await addDoc(col('members'), {
          ...payload,
          createdAt: new Date().toISOString()
        });
      }

      closeModal();
      render();
    }
  );
}

async function attendance() {
  const [
    membersSnap,
    attendanceSnap
  ] = await Promise.all([
    getDocs(col('members')),
    getDocs(col('attendance'))
  ]);

  const membersData = rows(membersSnap);
  const attendanceData = rows(attendanceSnap);

  const todayRows = attendanceData.filter(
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
          ${todayRows.length} checked in today
        </strong>
      </div>

      <div class="attendance-grid">
        ${
          membersData.length
            ? membersData.map(m => {
                const checked = todayRows.some(
                  a => a.memberId === m.id
                );

                return `
                  <div class="attendance-card">
                    <div>
                      <strong>${esc(m.name)}</strong>
                      <span>${esc(m.phone || '')}</span>
                    </div>

                    <button
                      class="${checked ? 'small-btn success-btn' : 'small-btn'}"
                      data-attendance="${m.id}"
                      data-checked="${checked}"
                    >
                      ${checked ? 'Present ✓' : 'Mark Present'}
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

async function markAttendance(memberId, checked) {
  const q = query(
    col('attendance'),
    where('memberId', '==', memberId),
    where('date', '==', today()),
    limit(1)
  );

  const snap = await getDocs(q);

  if (checked) {
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } else if (snap.empty) {
    const member = await getDoc(ref('members', memberId));

    await addDoc(col('attendance'), {
      memberId,
      memberName: member.exists()
        ? member.data().name
        : 'Member',
      date: today(),
      time: new Date().toLocaleTimeString('en-IN'),
      createdAt: new Date().toISOString()
    });
  }

  render();
}

async function memberships() {
  const [
    membershipsSnap,
    membersSnap
  ] = await Promise.all([
    getDocs(col('memberships')),
    getDocs(col('members'))
  ]);

  const membershipsData = rows(membershipsSnap);
  const membersData = rows(membersSnap);

  const memberOptions = membersData.map(m => ({
    value: m.id,
    label: m.name
  }));

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Memberships</h2>
          <p>Plans, expiry and pending dues</p>
        </div>

        <button class="primary-btn" id="addMembershipBtn">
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
                    const left = daysLeft(m.endDate);

                    let status = 'active';

                    if (left < 0) status = 'expired';
                    else if (left <= 7) status = 'expiring';

                    return `
                      <tr>
                        <td>${esc(m.memberName || '—')}</td>
                        <td>${esc(m.plan || '—')}</td>
                        <td>${dateText(m.startDate)}</td>
                        <td>${dateText(m.endDate)}</td>
                        <td>${money(m.paidAmount)}</td>
                        <td>${money(m.pendingAmount)}</td>
                        <td>${statusBadge(status)}</td>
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
  const membersSnap = await getDocs(col('members'));
  const membersData = rows(membersSnap);

  const options = membersData.map(m => ({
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
          ['Monthly', 'Quarterly', 'Half Yearly', 'Yearly'],
          'Monthly'
        )}

        ${field('Price', 'price', '', 'number', '0')}
        ${field('Paid amount', 'paidAmount', '', 'number', '0')}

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
      const memberId = String(fd.get('memberId') || '');
      const member = membersData.find(m => m.id === memberId);

      const plan = String(fd.get('plan') || 'Monthly');
      const price = Number(fd.get('price') || 0);
      const paidAmount = Number(fd.get('paidAmount') || 0);
      const startDate = String(fd.get('startDate') || today());

      const durationMap = {
        Monthly: 1,
        Quarterly: 3,
        'Half Yearly': 6,
        Yearly: 12
      };

      const endDate = monthsFrom(
        startDate,
        durationMap[plan] || 1
      );

      await addDoc(col('memberships'), {
        memberId,
        memberName: member?.name || '',
        plan,
        price,
        paidAmount,
        pendingAmount: Math.max(0, price - paidAmount),
        startDate,
        endDate,
        status: 'active',
        createdAt: new Date().toISOString()
      });

      closeModal();
      render();
    }
  );
}

async function payments() {
  const [
    paymentsSnap,
    membersSnap
  ] = await Promise.all([
    getDocs(col('payments')),
    getDocs(col('members'))
  ]);

  const paymentsData = rows(paymentsSnap);
  const membersData = rows(membersSnap);

  const total = paymentsData.reduce(
    (sum, p) => sum + Number(p.amount || 0),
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
          <strong>${money(total)}</strong>
          <button class="primary-btn" id="addPaymentBtn">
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
                      String(b.date || '').localeCompare(
                        String(a.date || '')
                      )
                    )
                    .map(p => `
                      <tr>
                        <td>${dateText(p.date)}</td>
                        <td>${esc(p.memberName || '—')}</td>
                        <td><strong>${money(p.amount)}</strong></td>
                        <td>${esc(p.method || 'Cash')}</td>
                        <td>${esc(p.note || '—')}</td>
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

  const membersData = rows(membersSnap);
  const membershipsData = rows(membershipsSnap);

  const options = membersData.map(m => ({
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

        ${field('Amount', 'amount', '', 'number', '0')}

        ${selectField(
          'Payment method',
          'method',
          ['Cash', 'UPI', 'Bank Transfer', 'Card'],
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
      const memberId = String(fd.get('memberId') || '');
      const member = membersData.find(m => m.id === memberId);

      const amount = Number(fd.get('amount') || 0);

      if (amount <= 0) {
        alert('Enter a valid payment amount.');
        return;
      }

      await addDoc(col('payments'), {
        memberId,
        memberName: member?.name || '',
        amount,
        method: String(fd.get('method') || 'Cash'),
        date: String(fd.get('date') || today()),
        note: String(fd.get('note') || ''),
        createdAt: new Date().toISOString()
      });

      const activeMembership = membershipsData
        .filter(m => m.memberId === memberId)
        .sort((a, b) =>
          String(b.endDate || '').localeCompare(
            String(a.endDate || '')
          )
        )[0];

      if (activeMembership) {
        const paid = Number(activeMembership.paidAmount || 0);
        const price = Number(activeMembership.price || 0);

        await updateDoc(
          ref('memberships', activeMembership.id),
          {
            paidAmount: paid + amount,
            pendingAmount: Math.max(
              0,
              price - (paid + amount)
            ),
            updatedAt: new Date().toISOString()
          }
        );
      }

      closeModal();
      render();
    }
  );
}

async function expenses() {
  const snap = await getDocs(col('expenses'));
  const data = rows(snap);

  const total = data.reduce(
    (sum, x) => sum + Number(x.amount || 0),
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
          <strong>${money(total)}</strong>
          <button class="primary-btn" id="addExpenseBtn">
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
                      <td>${dateText(x.date)}</td>
                      <td>${esc(x.category || 'Other')}</td>
                      <td>${esc(x.description || '—')}</td>
                      <td><strong>${money(x.amount)}</strong></td>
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

        ${field('Amount', 'amount', '', 'number', '0')}
        ${field('Description', 'description', '', 'text', 'Expense description')}
        ${field('Date', 'date', today(), 'date')}

        <button class="primary-btn wide">
          Save Expense
        </button>
      </form>
    `,
    async fd => {
      const amount = Number(fd.get('amount') || 0);

      if (amount <= 0) {
        alert('Enter a valid amount.');
        return;
      }

      await addDoc(col('expenses'), {
        category: String(fd.get('category') || 'Other'),
        amount,
        description: String(fd.get('description') || ''),
        date: String(fd.get('date') || today()),
        createdAt: new Date().toISOString()
      });

      closeModal();
      render();
    }
  );
}

async function enquiries() {
  const snap = await getDocs(col('enquiries'));
  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Enquiries</h2>
          <p>Manage leads and follow-ups</p>
        </div>

        <button class="primary-btn" id="addEnquiryBtn">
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
                      <td><strong>${esc(x.name || '—')}</strong></td>
                      <td>${esc(x.phone || '—')}</td>
                      <td>${esc(x.source || 'Walk-in')}</td>
                      <td>${statusBadge(x.status || 'new')}</td>
                      <td>${dateText(x.followUpDate)}</td>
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
        ${field('Name', 'name', '', 'text', 'Lead name')}
        ${field('Phone', 'phone', '', 'tel', 'Phone number')}

        ${selectField(
          'Source',
          'source',
          ['Walk-in', 'WhatsApp', 'Instagram', 'Facebook', 'Referral', 'Other'],
          'Walk-in'
        )}

        ${selectField(
          'Status',
          'status',
          ['new', 'follow-up', 'converted', 'lost'],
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
      await addDoc(col('enquiries'), {
        name: String(fd.get('name') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        source: String(fd.get('source') || 'Walk-in'),
        status: String(fd.get('status') || 'new'),
        followUpDate: String(fd.get('followUpDate') || today()),
        createdAt: new Date().toISOString()
      });

      closeModal();
      render();
    }
  );
}

async function staff() {
  const snap = await getDocs(col('staff'));
  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Staff</h2>
          <p>Manage your gym team and permissions</p>
        </div>

        <button class="primary-btn" id="addStaffBtn">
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
                      <td><strong>${esc(s.name || '—')}</strong></td>
                      <td>${esc(s.email || '—')}</td>
                      <td>${esc(s.role || 'Staff')}</td>
                      <td>${esc(
                        Array.isArray(s.permissions)
                          ? s.permissions.join(', ')
                          : 'Basic'
                      )}</td>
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
        ${field('Name', 'name', '', 'text', 'Staff name')}
        ${field('Email', 'email', '', 'email', 'staff@gmail.com')}

        ${selectField(
          'Role',
          'role',
          ['Manager', 'Trainer', 'Reception', 'Staff'],
          'Staff'
        )}

        <div class="permission-box">
          <label>
            <input type="checkbox" name="members" value="members">
            Members
          </label>
          <label>
            <input type="checkbox" name="attendance" value="attendance">
            Attendance
          </label>
          <label>
            <input type="checkbox" name="payments" value="payments">
            Payments
          </label>
          <label>
            <input type="checkbox" name="enquiries" value="enquiries">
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
      ].filter(x => fd.get(x));

      await addDoc(col('staff'), {
        name: String(fd.get('name') || ''),
        email: String(fd.get('email') || ''),
        role: String(fd.get('role') || 'Staff'),
        permissions,
        createdAt: new Date().toISOString()
      });

      closeModal();
      render();
    }
  );
}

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

  const membersData = rows(membersSnap);
  const paymentsData = rows(paymentsSnap);
  const expensesData = rows(expensesSnap);
  const attendanceData = rows(attendanceSnap);
  const enquiriesData = rows(enquiriesSnap);

  const revenue = paymentsData.reduce(
    (s, x) => s + Number(x.amount || 0),
    0
  );

  const expensesTotal = expensesData.reduce(
    (s, x) => s + Number(x.amount || 0),
    0
  );

  const active = membersData.filter(
    x => x.status === 'active'
  ).length;

  const converted = enquiriesData.filter(
    x => x.status === 'converted'
  ).length;

  return `
    <div class="dashboard-grid">
      ${statCard('Total Revenue', money(revenue), 'All recorded payments')}
      ${statCard('Total Expenses', money(expensesTotal), 'All recorded expenses')}
      ${statCard('Net', money(revenue - expensesTotal), 'Revenue minus expenses')}
      ${statCard('Active Members', active, 'Current members')}
      ${statCard('Attendance Records', attendanceData.length, 'Total check-ins')}
      ${statCard('Converted Leads', converted, 'Enquiry conversions')}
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
          <strong>${membersData.length}</strong>
        </div>

        <div>
          <span>Payments</span>
          <strong>${paymentsData.length}</strong>
        </div>

        <div>
          <span>Expenses</span>
          <strong>${expensesData.length}</strong>
        </div>

        <div>
          <span>Enquiries</span>
          <strong>${enquiriesData.length}</strong>
        </div>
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
          <p>Manage your gym profile and FITDESK workspace</p>
        </div>
      </div>

      <form id="gymSettingsForm" class="settings-form">
        ${field('Gym name', 'name', gym?.name || '', 'text')}
        ${field('Phone', 'phone', gym?.phone || '', 'tel')}
        ${field('Email', 'email', gym?.email || '', 'email')}
        ${field('Address', 'address', gym?.address || '', 'text')}

        <button class="primary-btn">
          Save Changes
        </button>
      </form>
    </section>

    <section class="panel activation-panel">
      <div class="panel-head">
        <div>
          <h2>FITDESK subscription</h2>
          <p>Demo and activation status</p>
        </div>

        ${statusBadge(
          gym?.status === 'active'
            ? 'active'
            : demoExpired()
              ? 'expired'
              : 'demo'
        )}
      </div>

      <div class="activation-info">
        <div>
          <span>Demo remaining</span>
          <strong>${demoRemaining()} days</strong>
        </div>

        <div>
          <span>Plan</span>
          <strong>${esc(gym?.plan || 'Demo')}</strong>
        </div>

        <div>
          <span>Workspace ID</span>
          <strong>${esc(gymId || '—')}</strong>
        </div>
      </div>

      <button class="primary-btn" id="requestActivation">
        Request Activation
      </button>
    </section>
  `;
}

async function saveSettings(e) {
  e.preventDefault();

  const fd = new FormData(e.currentTarget);

  const payload = {
    name: String(fd.get('name') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    email: String(fd.get('email') || '').trim(),
    address: String(fd.get('address') || '').trim(),
    updatedAt: new Date().toISOString()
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

async function adminOverview() {
  const gymsSnap = await getDocs(collection(db, 'gyms'));
  const usersSnap = await getDocs(collection(db, 'users'));

  const gymsData = rows(gymsSnap);
  const usersData = rows(usersSnap);

  return `
    <div class="dashboard-grid">
      ${statCard('Total Gyms', gymsData.length, 'Registered workspaces')}
      ${statCard('Users', usersData.length, 'FITDESK accounts')}
      ${statCard(
        'Active Gyms',
        gymsData.filter(g => g.status === 'active').length,
        'Activated workspaces'
      )}
      ${statCard(
        'Demo Gyms',
        gymsData.filter(g => g.status !== 'active').length,
        'Trial workspaces'
      )}
    </div>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Platform overview</h2>
          <p>FITDESK super admin</p>
        </div>
      </div>

      <div class="report-list">
        <div>
          <span>Registered gyms</span>
          <strong>${gymsData.length}</strong>
        </div>

        <div>
          <span>Registered users</span>
          <strong>${usersData.length}</strong>
        </div>
      </div>
    </section>
  `;
}

async function adminGyms() {
  const snap = await getDocs(collection(db, 'gyms'));
  const data = rows(snap);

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
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>

                <tbody>
                  ${data.map(g => `
                    <tr>
                      <td><strong>${esc(g.name || '—')}</strong></td>
                      <td>${esc(g.email || '—')}</td>
                      <td>${esc(g.phone || '—')}</td>
                      <td>${statusBadge(g.status || 'demo')}</td>
                      <td>${dateText(g.createdAt)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `
          : emptyState('No gyms', 'No customer gyms registered yet.')
      }
    </section>
  `;
}

async function adminSubscriptions() {
  const snap = await getDocs(collection(db, 'gyms'));
  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Subscriptions</h2>
          <p>Demo and activation management</p>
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
                <td>${esc(g.name || '—')}</td>
                <td>${esc(g.plan || 'Demo')}</td>
                <td>${statusBadge(g.status || 'demo')}</td>
                <td>${g.demoStartedAt ? `${demoDaysFor(g)} days` : '—'}</td>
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

  const end = new Date(g.demoStartedAt);
  end.setDate(end.getDate() + Number(g.demoDays || 7));

  return Math.max(
    0,
    Math.ceil((end - new Date()) / 86400000)
  );
}

async function activateGym(id) {
  await updateDoc(
    doc(db, 'gyms', id),
    {
      status: 'active',
      subscriptionStatus: 'active',
      activatedAt: new Date().toISOString()
    }
  );

  await addDoc(
    collection(db, 'adminLogs'),
    {
      action: 'gym_activated',
      gymId: id,
      adminEmail: user.email,
      createdAt: new Date().toISOString()
    }
  );

  render();
}

async function adminPayments() {
  const snap = await getDocs(collection(db, 'payments'));
  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Platform Payments</h2>
          <p>FITDESK payment records</p>
        </div>
      </div>

      ${emptyState(
        'Payment gateway not connected',
        'Real FITDESK subscription payments will be connected in the next billing phase.'
      )}

      ${
        data.length
          ? `<div class="table-wrap"><table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Member</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                ${data.slice(0, 20).map(p => `
                  <tr>
                    <td>${dateText(p.date)}</td>
                    <td>${esc(p.memberName || '—')}</td>
                    <td>${money(p.amount)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`
          : ''
      }
    </section>
  `;
}

async function adminLogs() {
  const snap = await getDocs(
    query(
      collection(db, 'adminLogs'),
      orderBy('createdAt', 'desc'),
      limit(100)
    )
  );

  const data = rows(snap);

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Admin Logs</h2>
          <p>Platform activity</p>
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
                      <td>${dateText(x.createdAt)}</td>
                      <td>${esc(x.action || '—')}</td>
                      <td>${esc(x.adminEmail || '—')}</td>
                      <td>${esc(x.gymId || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `
          : emptyState('No logs', 'Platform activity will appear here.')
      }
    </section>
  `;
}

function adminSettings() {
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Super Admin Settings</h2>
          <p>FITDESK platform configuration</p>
        </div>
      </div>

      <div class="activation-info">
        <div>
          <span>Admin account</span>
          <strong>${esc(ADMIN_EMAIL)}</strong>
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

      <div class="warning-box">
        Admin PIN is currently configured as a prototype bootstrap value.
        Production security should move role and privileged actions to
        Firebase Security Rules / server-side validation.
      </div>
    </section>
  `;
}

function openModal(title, body, submitHandler) {
  const wrap = document.createElement('div');

  wrap.className = 'modalback';

  wrap.innerHTML = `
    <div class="modal">
      <div class="modal-head">
        <div>
          <h2>${esc(title)}</h2>
        </div>

        <button class="modal-close" type="button">×</button>
      </div>

      <div class="modal-body">
        ${body}
      </div>
    </div>
  `;

  document.body.appendChild(wrap);

  wrap.querySelector('.modal-close').onclick = () => {
    wrap.remove();
  };

  const form = wrap.querySelector('form');

  if (form && submitHandler) {
    form.onsubmit = async e => {
      e.preventDefault();

      try {
        const fd = new FormData(form);
        await submitHandler(fd);
      } catch (error) {
        console.error(error);
        alert(error.message || 'Something went wrong.');
      }
    };
  }
}

function closeModal() {
  const modals = document.querySelectorAll('.modalback');

  if (modals.length) {
    modals[modals.length - 1].remove();
  }
}

async function renderOwner() {
  let content = '';
  let title = '';
  let subtitle = '';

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

    case 'settings':
      title = 'Settings';
      subtitle = 'Gym and workspace settings';
      content = await settings();
      break;

    default:
      current = 'dashboard';
      return renderOwner();
  }

  app.innerHTML = shell(content, title, subtitle);
  bindCommon();
  bindOwner();
}

async function renderAdmin() {
  let content = '';
  let title = '';
  let subtitle = '';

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

    case 'admin-subscriptions':
      title = 'Subscriptions';
      subtitle = 'Manage plans and activation';
      content = await adminSubscriptions();
      break;

    case 'admin-payments':
      title = 'Payments';
      subtitle = 'Platform billing';
      content = await adminPayments();
      break;

    case 'admin-logs':
      title = 'Logs';
      subtitle = 'Platform activity';
      content = await adminLogs();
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

  app.innerHTML = shell(content, title, subtitle);
  bindCommon();
  bindAdmin();
}

function bindCommon() {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.onclick = () => {
      current = btn.dataset.nav;
      mobileMenuOpen = false;
      render();
    };
  });

  const hamburger = document.getElementById('hamburgerBtn');
  const overlay = document.getElementById('mobileOverlay');

  if (hamburger) {
    hamburger.onclick = () => {
      mobileMenuOpen = !mobileMenuOpen;

      document
        .querySelector('.app-shell')
        ?.classList.toggle(
          'menu-open',
          mobileMenuOpen
        );
    };
  }

  if (overlay) {
    overlay.onclick = () => {
      mobileMenuOpen = false;

      document
        .querySelector('.app-shell')
        ?.classList.remove('menu-open');
    };
  }

  const signOutBtn = document.getElementById('signOutBtn');

  if (signOutBtn) {
    signOutBtn.onclick = async () => {
      unlocked = false;
      userDoc = null;
      gym = null;
      gymId = null;
      mobileMenuOpen = false;

      await signOut(auth);
    };
  }
}

function bindOwner() {
  const addMemberBtn =
    document.getElementById('addMemberBtn');

  if (addMemberBtn) {
    addMemberBtn.onclick = () => openMemberModal();
  }

  document
    .querySelectorAll('[data-edit-member]')
    .forEach(btn => {
      btn.onclick = () =>
        openMemberModal(btn.dataset.editMember);
    });

  document
    .querySelectorAll('[data-delete-member]')
    .forEach(btn => {
      btn.onclick = async () => {
        const ok = confirm(
          'Delete this member? This action cannot be undone.'
        );

        if (!ok) return;

        await deleteDoc(
          ref('members', btn.dataset.deleteMember)
        );

        render();
      };
    });

  const search = document.getElementById('memberSearch');
  const status = document.getElementById('memberStatusFilter');

  function filterMembers() {
    const q = String(search?.value || '')
      .toLowerCase()
      .trim();

    const selectedStatus = String(status?.value || '');

    document
      .querySelectorAll('[data-member-row]')
      .forEach(row => {
        const matchesSearch =
          !q ||
          row.dataset.name.includes(q) ||
          row.dataset.phone.includes(q) ||
          row.dataset.email.includes(q);

        const matchesStatus =
          !selectedStatus ||
          row.dataset.status === selectedStatus;

        row.style.display =
          matchesSearch && matchesStatus
            ? ''
            : 'none';
      });
  }

  if (search) search.oninput = filterMembers;
  if (status) status.onchange = filterMembers;

  document
    .querySelectorAll('[data-attendance]')
    .forEach(btn => {
      btn.onclick = () =>
        markAttendance(
          btn.dataset.attendance,
          btn.dataset.checked === 'true'
        );
    });

  const addMembershipBtn =
    document.getElementById('addMembershipBtn');

  if (addMembershipBtn) {
    addMembershipBtn.onclick =
      openMembershipModal;
  }

  const addPaymentBtn =
    document.getElementById('addPaymentBtn');

  if (addPaymentBtn) {
    addPaymentBtn.onclick =
      openPaymentModal;
  }

  const addExpenseBtn =
    document.getElementById('addExpenseBtn');

  if (addExpenseBtn) {
    addExpenseBtn.onclick =
      openExpenseModal;
  }

  const addEnquiryBtn =
    document.getElementById('addEnquiryBtn');

  if (addEnquiryBtn) {
    addEnquiryBtn.onclick =
      openEnquiryModal;
  }

  const addStaffBtn =
    document.getElementById('addStaffBtn');

  if (addStaffBtn) {
    addStaffBtn.onclick =
      openStaffModal;
  }

  const settingsForm =
    document.getElementById('gymSettingsForm');

  if (settingsForm) {
    settingsForm.onsubmit = saveSettings;
  }

  const requestActivation =
    document.getElementById('requestActivation');

  if (requestActivation) {
    requestActivation.onclick = () => {
      alert(
        'Activation request feature will be connected to FITDESK billing in the next phase.'
      );
    };
  }
}

function bindAdmin() {
  document
    .querySelectorAll('[data-activate-gym]')
    .forEach(btn => {
      btn.onclick = () =>
        activateGym(btn.dataset.activateGym);
    });
}

async function render() {
  if (!user) {
    loginScreen();
    return;
  }

  if (!userDoc) {
    const snap = await getDoc(
      doc(db, 'users', user.uid)
    );

    userDoc = snap.exists()
      ? snap.data()
      : null;
  }

  if (!userDoc) {
    if (isAdmin()) {
      userDoc = {
        email: user.email,
        role: 'superAdmin'
      };

      unlocked = false;

      app.innerHTML = authCard(
        'Admin access',
        'Enter your administrator PIN.',
        `
          <form id="adminPinForm">
            ${field(
              'Admin PIN',
              'pin',
              '',
              'password',
              '••••••'
            )}

            <button class="primary-btn wide">
              Unlock Admin
            </button>
          </form>
        `
      );

      document.getElementById('adminPinForm').onsubmit =
        async e => {
          e.preventDefault();

          const fd = new FormData(e.currentTarget);
          const pin = String(fd.get('pin') || '');

          if (pin !== ADMIN_PIN) {
            alert('Incorrect admin PIN.');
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

          render();
        };

      return;
    }

    app.innerHTML = authCard(
      'Account setup',
      'Your FITDESK account is being prepared.',
      `
        <button class="primary-btn wide" id="createAccount">
          Continue
        </button>
      `
    );

    document.getElementById('createAccount').onclick =
      async () => {
        await setDoc(
          doc(db, 'users', user.uid),
          {
            email: user.email,
            name: user.displayName || '',
            role: 'owner',
            createdAt: new Date().toISOString()
          },
          { merge: true }
        );

        const snap = await getDoc(
          doc(db, 'users', user.uid)
        );

        userDoc = snap.data();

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

  if (isAdmin()) {
    if (!current.startsWith('admin-')) {
      current = 'admin-overview';
    }

    await renderAdmin();
    return;
  }

  await ensureGym();

  if (!gym) {
    gymSetup();
    return;
  }

  if (!current || current.startsWith('admin-')) {
    current = 'dashboard';
  }

  await renderOwner();
}

onAuthStateChanged(auth, async currentUser => {
  user = currentUser;
  unlocked = false;
  userDoc = null;
  gym = null;
  gymId = null;
  mobileMenuOpen = false;

  try {
    await render();
  } catch (error) {
    console.error(error);

    app.innerHTML = authCard(
      'Something went wrong',
      'FITDESK could not load this workspace.',
      `
        <div class="error-box">
          ${esc(error.message || 'Unknown error')}
        </div>

        <button class="primary-btn wide" onclick="location.reload()">
          Reload FITDESK
        </button>
      `
    );
  }
});
