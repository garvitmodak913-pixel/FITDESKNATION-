import {
  auth,
  provider,
  db,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from './firebase.js?v=20261227';

import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';

const app = document.getElementById('app');

let user = null;
let userDoc = null;
let gymId = null;
let gym = null;
let current = 'dashboard';

const OWNER_NAV = [
  ['dashboard', 'Dashboard'],
  ['members', 'Members'],
  ['attendance', 'Attendance'],
  ['memberships', 'Memberships'],
  ['payments', 'Payments'],
  ['expenses', 'Expenses'],
  ['enquiries', 'Enquiries'],
  ['staff', 'Staff'],
  ['reports', 'Reports'],
  ['settings', 'Settings']
];

const ADMIN_NAV = [
  ['admin-overview', 'Overview'],
  ['admin-gyms', 'Gyms'],
  ['admin-subscriptions', 'Subscriptions'],
  ['admin-payments', 'Platform Payments'],
  ['admin-logs', 'Logs'],
  ['admin-settings', 'Settings']
];

function esc(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function fmtMoney(value = 0) {
  return '₹' + Number(value || 0).toLocaleString('en-IN');
}

function dateISO(d = new Date()) {
  const x = new Date(d);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateText(value) {
  if (!value) return '—';

  try {
    if (value?.toDate) value = value.toDate();

    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);

    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return String(value);
  }
}

function timeNow() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function col(name) {
  return collection(db, 'gyms', gymId, name);
}

function ref(name, id) {
  return doc(db, 'gyms', gymId, name, id);
}

async function rows(name) {
  const snap = await getDocs(col(name));
  return snap.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
}

function daysUntil(date) {
  if (!date) return 99999;

  const end = new Date(date);
  const today = new Date();

  end.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  return Math.ceil((end - today) / 86400000);
}

function addMonthsSafe(start, months) {
  const d = new Date(start + 'T00:00:00');
  const original = d.getDate();

  d.setMonth(d.getMonth() + Number(months || 0));

  if (d.getDate() !== original) {
    d.setDate(0);
  }

  return dateISO(d);
}

async function addLog(action, details = '') {
  if (!gymId || !user) return;

  try {
    await addDoc(col('activityLogs'), {
      action,
      details,
      userId: user.uid,
      userEmail: user.email || '',
      createdAt: serverTimestamp()
    });
  } catch {
    // Logging should never break the app.
  }
}

function metric(label, value, sub = '') {
  return `
    <div class="metric">
      <div class="metric-label">${esc(label)}</div>
      <div class="metric-value">${esc(value)}</div>
      <div class="metric-sub">${esc(sub)}</div>
    </div>
  `;
}

function statusBadge(status = '') {
  const s = String(status).toLowerCase();

  let cls = 'neutral';

  if (
    ['active', 'paid', 'completed', 'present', 'success'].includes(s)
  ) cls = 'success';

  if (
    ['pending', 'expiring', 'follow-up', 'trial'].includes(s)
  ) cls = 'warning';

  if (
    ['inactive', 'expired', 'cancelled', 'absent', 'overdue'].includes(s)
  ) cls = 'danger';

  return `<span class="badge ${cls}">${esc(status || '—')}</span>`;
}

function subscriptionLocked() {
  if (!gym) return false;

  if (gym.subscriptionStatus === 'active') return false;

  if (gym.subscriptionStatus === 'expired') return true;

  if (gym.status === 'active') return false;

  if (gym.status === 'demo') {
    const start = gym.demoStartedAt?.toDate
      ? gym.demoStartedAt.toDate()
      : gym.demoStartedAt
        ? new Date(gym.demoStartedAt)
        : new Date();

    const diff = Math.floor((Date.now() - start.getTime()) / 86400000);

    return diff >= 7;
  }

  return false;
}

function demoInfo() {
  if (!gym || gym.status !== 'demo') return '';

  const start = gym.demoStartedAt?.toDate
    ? gym.demoStartedAt.toDate()
    : gym.demoStartedAt
      ? new Date(gym.demoStartedAt)
      : new Date();

  const used = Math.max(
    0,
    Math.floor((Date.now() - start.getTime()) / 86400000)
  );

  const left = Math.max(0, 7 - used);

  return `
    <div class="demo-banner">
      <div>
        <strong>FITDESK Demo</strong>
        <span>${left} day${left === 1 ? '' : 's'} remaining</span>
      </div>
      <span>Upgrade to continue after demo</span>
    </div>
  `;
}

function shell(content, title = 'Dashboard') {
  const isAdmin = userDoc?.role === 'superAdmin';
  const nav = isAdmin ? ADMIN_NAV : OWNER_NAV;

  return `
    <div class="fd-app">
      <aside class="side">
        <div class="brand">
          <div class="brand-mark">F</div>
          <div>
            <strong>FITDESK</strong>
            <span>Gym Management</span>
          </div>
        </div>

        <div class="nav">
          ${nav.map(([id, label]) => `
            <button class="nav-item ${current === id ? 'active' : ''}" data-nav="${id}">
              <span>${navIcon(id)}</span>
              <b>${esc(label)}</b>
            </button>
          `).join('')}
        </div>

        <div class="side-bottom">
          <div class="user-mini">
            <div class="avatar">
              ${esc((user?.displayName || user?.email || 'U').charAt(0).toUpperCase())}
            </div>
            <div>
              <strong>${esc(user?.displayName || 'User')}</strong>
              <span>${esc(user?.email || '')}</span>
            </div>
          </div>

          <button class="logout-btn" id="logoutBtn">Sign out</button>
        </div>
      </aside>

      <main class="main">
        <header class="top">
          <div>
            <div class="eyebrow">${esc(gym?.name || 'FITDESK')}</div>
            <h1>${esc(title)}</h1>
          </div>

          <div class="top-right">
            <span class="date-chip">${dateText(dateISO())}</span>
            <button class="top-avatar" id="topAvatar">
              ${esc((user?.displayName || user?.email || 'U').charAt(0).toUpperCase())}
            </button>
          </div>
        </header>

        ${content}
      </main>
    </div>
  `;
}

function navIcon(id) {
  const icons = {
    dashboard: '⌂',
    members: '◉',
    attendance: '✓',
    memberships: '◫',
    payments: '₹',
    expenses: '↗',
    enquiries: '✉',
    staff: '♙',
    reports: '▥',
    settings: '⚙',
    'admin-overview': '⌂',
    'admin-gyms': '◉',
    'admin-subscriptions': '◫',
    'admin-payments': '₹',
    'admin-logs': '▤',
    'admin-settings': '⚙'
  };

  return icons[id] || '•';
}

function tablePage(title, subtitle, actionText, actionId, body) {
  return `
    <section class="page-head">
      <div>
        <h2>${esc(title)}</h2>
        <p>${esc(subtitle)}</p>
      </div>
      ${actionText ? `<button class="primary-btn" id="${esc(actionId)}">${esc(actionText)}</button>` : ''}
    </section>

    ${body}
  `;
}

function modal(title, body, id = 'modal') {
  return `
    <div class="modalback" id="${id}">
      <div class="modal">
        <div class="modal-head">
          <div>
            <h3>${esc(title)}</h3>
            <p>Enter the details below.</p>
          </div>
          <button class="icon-btn" data-close-modal="${id}">×</button>
        </div>

        <form id="${id}Form">
          ${body}

          <div class="modal-actions">
            <button type="button" class="secondary-btn" data-close-modal="${id}">
              Cancel
            </button>
            <button type="submit" class="primary-btn">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function field(label, name, value = '', type = 'text', required = false, placeholder = '') {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <input
        type="${esc(type)}"
        name="${esc(name)}"
        value="${esc(value)}"
        placeholder="${esc(placeholder)}"
        ${required ? 'required' : ''}
      >
    </label>
  `;
}

function selectField(label, name, options, value = '', required = false) {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <select name="${esc(name)}" ${required ? 'required' : ''}>
        ${options.map(o => {
          const item = typeof o === 'string'
            ? { value: o, label: o }
            : o;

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

function searchBox(placeholder = 'Search...') {
  return `
    <div class="searchbox">
      <span>⌕</span>
      <input id="pageSearch" placeholder="${esc(placeholder)}">
    </div>
  `;
}

function attachSearch() {
  const input = document.getElementById('pageSearch');

  if (!input) return;

  input.addEventListener('input', () => {
    const q = input.value.toLowerCase().trim();

    document.querySelectorAll('[data-searchable]').forEach(el => {
      el.style.display =
        !q || el.textContent.toLowerCase().includes(q)
          ? ''
          : 'none';
    });
  });
}

async function loginScreen() {
  app.innerHTML = `
    <div class="login-page">
      <div class="login-card">
        <div class="login-logo">F</div>

        <div class="login-brand">
          <strong>FITDESK</strong>
          <span>Professional Gym Management</span>
        </div>

        <h1>Run your gym smarter.</h1>
        <p class="login-copy">
          Manage members, attendance, memberships, payments and expenses
          from one professional dashboard.
        </p>

        <button class="google-btn" id="googleLogin">
          <span>G</span>
          Continue with Google
        </button>

        <div class="login-note">
          Secure sign-in powered by Firebase Authentication.
        </div>
      </div>
    </div>
  `;

  document.getElementById('googleLogin').onclick = async () => {
    const btn = document.getElementById('googleLogin');

    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      console.error(err);

      alert(
        'Google sign-in failed.\n\n' +
        (err?.message || 'Please try again.')
      );

      btn.disabled = false;
      btn.innerHTML = '<span>G</span> Continue with Google';
    }
  };
}

async function ensureUserWorkspace() {
  if (!user) return;

  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    userDoc = {
      uid: user.uid,
      name: user.displayName || 'Gym Owner',
      email: user.email || '',
      role: 'owner',
      createdAt: serverTimestamp()
    };

    await setDoc(userRef, userDoc);
  } else {
    userDoc = {
      id: userSnap.id,
      ...userSnap.data()
    };
  }

  if (userDoc.role === 'superAdmin') {
    gymId = null;
    gym = null;
    return;
  }

  if (!userDoc.gymId) {
    const gymRef = doc(collection(db, 'gyms'));

    const gymData = {
      ownerId: user.uid,
      ownerEmail: user.email || '',
      name: 'My Gym',
      phone: '',
      email: user.email || '',
      address: '',
      status: 'demo',
      subscriptionStatus: 'demo',
      demoStartedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    };

    await setDoc(gymRef, gymData);

    gymId = gymRef.id;

    await updateDoc(userRef, {
      gymId
    });

    userDoc.gymId = gymId;
  } else {
    gymId = userDoc.gymId;
  }

  const gymSnap = await getDoc(doc(db, 'gyms', gymId));

  if (gymSnap.exists()) {
    gym = {
      id: gymSnap.id,
      ...gymSnap.data()
    };
  }
}

async function dashboard() {
  const [
    members,
    memberships,
    payments,
    expenses,
    attendance,
    enquiries
  ] = await Promise.all([
    rows('members'),
    rows('memberships'),
    rows('payments'),
    rows('expenses'),
    rows('attendance'),
    rows('enquiries')
  ]);

  const today = dateISO();
  const month = today.slice(0, 7);

  const activeMembers = members.filter(
    x => (x.status || 'active').toLowerCase() === 'active'
  ).length;

  const activeMemberships = memberships.filter(
    x =>
      x.status === 'active' &&
      daysUntil(x.endDate) >= 0
  ).length;

  const todayAttendance = attendance.filter(
    x => x.date === today
  ).length;

  const monthlyRevenue = payments
    .filter(x => String(x.date || '').startsWith(month))
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const monthlyExpenses = expenses
    .filter(x => String(x.date || '').startsWith(month))
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  const pendingFees = memberships.reduce(
    (sum, x) => sum + Number(x.pendingAmount || 0),
    0
  );

  const expiring = memberships
    .filter(x => {
      const d = daysUntil(x.endDate);
      return d >= 0 && d <= 7;
    })
    .sort((a, b) => daysUntil(a.endDate) - daysUntil(b.endDate))
    .slice(0, 5);

  const recentAttendance = attendance
    .filter(x => x.date === today)
    .slice(-5)
    .reverse();

  const recentEnquiries = enquiries
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 5);

  return shell(`
    ${demoInfo()}

    <section class="fd-hero">
      <div>
        <span class="eyebrow">${esc(greeting())}</span>
        <h2>${esc(user?.displayName?.split(' ')[0] || 'Owner')} 👋</h2>
        <p>Here’s what’s happening at ${esc(gym?.name || 'your gym')} today.</p>
      </div>

      <div class="hero-actions">
        <button class="primary-btn" data-nav="members">+ Add Member</button>
        <button class="secondary-btn" data-nav="attendance">Mark Attendance</button>
      </div>
    </section>

    <section class="fd-stats">
      ${metric('Active Members', activeMembers, `${members.length} total members`)}
      ${metric('Active Memberships', activeMemberships, `${memberships.length} total memberships`)}
      ${metric("Today's Attendance", todayAttendance, today)}
      ${metric('Monthly Revenue', fmtMoney(monthlyRevenue), month)}
      ${metric('Monthly Expenses', fmtMoney(monthlyExpenses), month)}
      ${metric('Pending Fees', fmtMoney(pendingFees), 'Outstanding')}
    </section>

    <section class="fd-grid-two">
      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Financial Overview</h3>
            <p>This month's numbers</p>
          </div>
        </div>

        <div class="fd-revenue">
          <div>
            <span>Revenue</span>
            <strong>${fmtMoney(monthlyRevenue)}</strong>
          </div>
          <div>
            <span>Expenses</span>
            <strong>${fmtMoney(monthlyExpenses)}</strong>
          </div>
          <div>
            <span>Net</span>
            <strong>${fmtMoney(monthlyRevenue - monthlyExpenses)}</strong>
          </div>
        </div>
      </div>

      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Quick Actions</h3>
            <p>Common gym tasks</p>
          </div>
        </div>

        <div class="quick-grid">
          <button data-nav="members">Add Member</button>
          <button data-nav="attendance">Attendance</button>
          <button data-nav="payments">Record Payment</button>
          <button data-nav="enquiries">New Enquiry</button>
        </div>
      </div>
    </section>

    <section class="fd-grid-two">
      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Memberships Expiring</h3>
            <p>Next 7 days</p>
          </div>
          <button class="text-btn" data-nav="memberships">View all</button>
        </div>

        ${
          expiring.length
            ? `<div class="mini-list">
                ${expiring.map(x => `
                  <div class="mini-row">
                    <div>
                      <strong>${esc(x.memberName || 'Member')}</strong>
                      <span>${esc(x.plan || 'Membership')}</span>
                    </div>
                    <div class="right">
                      ${statusBadge(daysUntil(x.endDate) === 0 ? 'Today' : `${daysUntil(x.endDate)} days`)}
                      <small>${dateText(x.endDate)}</small>
                    </div>
                  </div>
                `).join('')}
              </div>`
            : `<div class="empty-state">No memberships expiring in the next 7 days.</div>`
        }
      </div>

      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Today's Attendance</h3>
            <p>${todayAttendance} check-ins</p>
          </div>
          <button class="text-btn" data-nav="attendance">View all</button>
        </div>

        ${
          recentAttendance.length
            ? `<div class="mini-list">
                ${recentAttendance.map(x => `
                  <div class="mini-row">
                    <div>
                      <strong>${esc(x.memberName || 'Member')}</strong>
                      <span>${esc(x.time || '')}</span>
                    </div>
                    ${statusBadge('Present')}
                  </div>
                `).join('')}
              </div>`
            : `<div class="empty-state">No attendance recorded today.</div>`
        }
      </div>
    </section>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Recent Enquiries</h3>
          <p>Latest prospective members</p>
        </div>
        <button class="text-btn" data-nav="enquiries">View all</button>
      </div>

      ${
        recentEnquiries.length
          ? `<div class="mini-list">
              ${recentEnquiries.map(x => `
                <div class="mini-row">
                  <div>
                    <strong>${esc(x.name || 'Enquiry')}</strong>
                    <span>${esc(x.phone || '')} · ${esc(x.source || 'Direct')}</span>
                  </div>
                  ${statusBadge(x.status || 'New')}
                </div>
              `).join('')}
            </div>`
          : `<div class="empty-state">No enquiries yet.</div>`
      }
    </section>
  `, 'Dashboard');
}

async function membersPage() {
  const members = await rows('members');

  return shell(
    tablePage(
      'Members',
      'Manage your gym members.',
      '+ Add Member',
      'addMemberBtn',
      `
        ${searchBox('Search members...')}

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Join Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                members.length
                  ? members.map(m => `
                    <tr data-searchable>
                      <td>
                        <strong>${esc(m.name)}</strong>
                        <small>${esc(m.email || '')}</small>
                      </td>
                      <td>${esc(m.phone || '—')}</td>
                      <td>${dateText(m.joinDate)}</td>
                      <td>${statusBadge(m.status || 'active')}</td>
                      <td>
                        <div class="row-actions">
                          <button class="icon-btn" data-edit-member="${m.id}">Edit</button>
                          <button class="icon-btn danger-btn" data-delete-member="${m.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="5"><div class="empty-state">No members yet. Add your first member.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Members'
  );
}

function memberModal(member = {}) {
  return modal(
    member.id ? 'Edit Member' : 'Add Member',
    `
      <div class="formgrid">
        ${field('Full Name', 'name', member.name || '', 'text', true)}
        ${field('Phone', 'phone', member.phone || '', 'tel', true)}
        ${field('Email', 'email', member.email || '', 'email')}
        ${field('Join Date', 'joinDate', member.joinDate || dateISO(), 'date', true)}
        ${selectField(
          'Status',
          'status',
          ['active', 'inactive'],
          member.status || 'active'
        )}
        ${field('Notes', 'notes', member.notes || '', 'text')}
      </div>
    `,
    'memberModal'
  );
}

async function attendancePage() {
  const [attendance, members] = await Promise.all([
    rows('attendance'),
    rows('members')
  ]);

  const today = dateISO();

  const todayRows = attendance
    .filter(x => x.date === today)
    .reverse();

  return shell(
    tablePage(
      'Attendance',
      'Track daily member check-ins.',
      'Mark Attendance',
      'addAttendanceBtn',
      `
        <div class="summary-strip">
          <div>
            <span>Today</span>
            <strong>${todayRows.length}</strong>
          </div>
          <div>
            <span>Active members</span>
            <strong>${members.filter(x => x.status !== 'inactive').length}</strong>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Date</th>
                <th>Time</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              ${
                todayRows.length
                  ? todayRows.map(a => `
                    <tr>
                      <td><strong>${esc(a.memberName)}</strong></td>
                      <td>${dateText(a.date)}</td>
                      <td>${esc(a.time || '—')}</td>
                      <td>${statusBadge(a.status || 'Present')}</td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="4"><div class="empty-state">No attendance recorded today.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Attendance'
  );
}

function attendanceModal(members = []) {
  return modal(
    'Mark Attendance',
    `
      <div class="formgrid">
        ${selectField(
          'Member',
          'memberId',
          members
            .filter(x => x.status !== 'inactive')
            .map(x => ({
              value: x.id,
              label: x.name
            })),
          '',
          true
        )}

        ${field('Date', 'date', dateISO(), 'date', true)}
        ${field('Time', 'time', timeNow(), 'time', true)}

        ${selectField(
          'Status',
          'status',
          ['Present', 'Late'],
          'Present'
        )}
      </div>
    `,
    'attendanceModal'
  );
}

async function membershipsPage() {
  const memberships = await rows('memberships');

  return shell(
    tablePage(
      'Memberships',
      'Manage plans and membership periods.',
      '+ Add Membership',
      'addMembershipBtn',
      `
        ${searchBox('Search memberships...')}

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Plan</th>
                <th>Period</th>
                <th>Amount</th>
                <th>Pending</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                memberships.length
                  ? memberships.map(m => `
                    <tr data-searchable>
                      <td><strong>${esc(m.memberName || '')}</strong></td>
                      <td>${esc(m.plan || '')}</td>
                      <td>
                        <small>${dateText(m.startDate)} → ${dateText(m.endDate)}</small>
                      </td>
                      <td>${fmtMoney(m.amount)}</td>
                      <td>${fmtMoney(m.pendingAmount)}</td>
                      <td>${statusBadge(m.status || 'active')}</td>
                      <td>
                        <div class="row-actions">
                          <button class="icon-btn" data-edit-membership="${m.id}">Edit</button>
                          <button class="icon-btn danger-btn" data-delete-membership="${m.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="7"><div class="empty-state">No memberships yet.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Memberships'
  );
}

function membershipModal(membership = {}, members = []) {
  return modal(
    membership.id ? 'Edit Membership' : 'Add Membership',
    `
      <div class="formgrid">
        ${selectField(
          'Member',
          'memberId',
          members.map(x => ({
            value: x.id,
            label: x.name
          })),
          membership.memberId || '',
          true
        )}

        ${field('Plan Name', 'plan', membership.plan || 'Monthly', 'text', true)}
        ${field('Start Date', 'startDate', membership.startDate || dateISO(), 'date', true)}
        ${field('Duration (months)', 'duration', membership.duration || 1, 'number', true)}
        ${field('Amount', 'amount', membership.amount || '', 'number', true)}
        ${field('Paid Amount', 'paidAmount', membership.paidAmount || '', 'number')}
        ${selectField(
          'Status',
          'status',
          ['active', 'expired', 'cancelled'],
          membership.status || 'active'
        )}
      </div>
    `,
    'membershipModal'
  );
}

async function paymentsPage() {
  const payments = await rows('payments');

  payments.sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  return shell(
    tablePage(
      'Payments',
      'Record and track member payments.',
      '+ Record Payment',
      'addPaymentBtn',
      `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Amount</th>
                <th>Date</th>
                <th>Mode</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                payments.length
                  ? payments.map(p => `
                    <tr>
                      <td><strong>${esc(p.memberName || '')}</strong></td>
                      <td><strong>${fmtMoney(p.amount)}</strong></td>
                      <td>${dateText(p.date)}</td>
                      <td>${esc(p.mode || 'Cash')}</td>
                      <td>${esc(p.note || '—')}</td>
                      <td>
                        <button class="icon-btn danger-btn" data-delete-payment="${p.id}">
                          Delete
                        </button>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="6"><div class="empty-state">No payments recorded yet.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Payments'
  );
}

function paymentModal(members = []) {
  return modal(
    'Record Payment',
    `
      <div class="formgrid">
        ${selectField(
          'Member',
          'memberId',
          members.map(x => ({
            value: x.id,
            label: x.name
          })),
          '',
          true
        )}

        ${field('Amount', 'amount', '', 'number', true)}
        ${field('Date', 'date', dateISO(), 'date', true)}

        ${selectField(
          'Payment Mode',
          'mode',
          ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Other'],
          'Cash'
        )}

        ${field('Note', 'note', '', 'text')}
      </div>
    `,
    'paymentModal'
  );
}

async function expensesPage() {
  const expenses = await rows('expenses');

  expenses.sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  return shell(
    tablePage(
      'Expenses',
      'Track gym operating expenses.',
      '+ Add Expense',
      'addExpenseBtn',
      `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Expense</th>
                <th>Category</th>
                <th>Amount</th>
                <th>Date</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                expenses.length
                  ? expenses.map(e => `
                    <tr>
                      <td><strong>${esc(e.title || '')}</strong></td>
                      <td>${esc(e.category || '')}</td>
                      <td><strong>${fmtMoney(e.amount)}</strong></td>
                      <td>${dateText(e.date)}</td>
                      <td>${esc(e.note || '—')}</td>
                      <td>
                        <button class="icon-btn danger-btn" data-delete-expense="${e.id}">
                          Delete
                        </button>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="6"><div class="empty-state">No expenses recorded yet.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Expenses'
  );
}

function expenseModal(expense = {}) {
  return modal(
    expense.id ? 'Edit Expense' : 'Add Expense',
    `
      <div class="formgrid">
        ${field('Expense Name', 'title', expense.title || '', 'text', true)}

        ${selectField(
          'Category',
          'category',
          ['Rent', 'Electricity', 'Equipment', 'Salary', 'Maintenance', 'Marketing', 'Other'],
          expense.category || 'Other'
        )}

        ${field('Amount', 'amount', expense.amount || '', 'number', true)}
        ${field('Date', 'date', expense.date || dateISO(), 'date', true)}
        ${field('Note', 'note', expense.note || '', 'text')}
      </div>
    `,
    'expenseModal'
  );
}

async function enquiriesPage() {
  const enquiries = await rows('enquiries');

  enquiries.sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  return shell(
    tablePage(
      'Enquiries',
      'Track prospective members and follow-ups.',
      '+ New Enquiry',
      'addEnquiryBtn',
      `
        ${searchBox('Search enquiries...')}

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Source</th>
                <th>Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                enquiries.length
                  ? enquiries.map(e => `
                    <tr data-searchable>
                      <td><strong>${esc(e.name || '')}</strong></td>
                      <td>${esc(e.phone || '—')}</td>
                      <td>${esc(e.source || 'Direct')}</td>
                      <td>${dateText(e.date)}</td>
                      <td>${statusBadge(e.status || 'New')}</td>
                      <td>
                        <div class="row-actions">
                          <button class="icon-btn" data-edit-enquiry="${e.id}">Edit</button>
                          <button class="icon-btn danger-btn" data-delete-enquiry="${e.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="6"><div class="empty-state">No enquiries yet.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Enquiries'
  );
}

function enquiryModal(enquiry = {}) {
  return modal(
    enquiry.id ? 'Edit Enquiry' : 'New Enquiry',
    `
      <div class="formgrid">
        ${field('Name', 'name', enquiry.name || '', 'text', true)}
        ${field('Phone', 'phone', enquiry.phone || '', 'tel', true)}

        ${selectField(
          'Source',
          'source',
          ['Walk-in', 'Instagram', 'WhatsApp', 'Referral', 'Google', 'Other'],
          enquiry.source || 'Walk-in'
        )}

        ${field('Date', 'date', enquiry.date || dateISO(), 'date', true)}

        ${selectField(
          'Status',
          'status',
          ['New', 'Follow-up', 'Converted', 'Lost'],
          enquiry.status || 'New'
        )}

        ${field('Notes', 'notes', enquiry.notes || '', 'text')}
      </div>
    `,
    'enquiryModal'
  );
}

async function staffPage() {
  const staff = await rows('staff');

  return shell(
    tablePage(
      'Staff',
      'Manage gym team members and permissions.',
      '+ Add Staff',
      'addStaffBtn',
      `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Role</th>
                <th>Status</th>
                <th>Permissions</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              ${
                staff.length
                  ? staff.map(s => `
                    <tr>
                      <td><strong>${esc(s.name || '')}</strong></td>
                      <td>${esc(s.phone || '—')}</td>
                      <td>${esc(s.role || 'Staff')}</td>
                      <td>${statusBadge(s.status || 'active')}</td>
                      <td>${Object.entries(s.permissions || {}).filter(([,v]) => v).map(([k]) => esc(k)).join(', ') || 'None'}</td>
                      <td>
                        <div class="row-actions">
                          <button class="icon-btn" data-edit-staff="${s.id}">Edit</button>
                          <button class="icon-btn danger-btn" data-delete-staff="${s.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="6"><div class="empty-state">No staff added yet.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Staff'
  );
}

function staffModal(staff = {}) {
  const permissions = staff.permissions || {};

  return modal(
    staff.id ? 'Edit Staff' : 'Add Staff',
    `
      <div class="formgrid">
        ${field('Name', 'name', staff.name || '', 'text', true)}
        ${field('Phone', 'phone', staff.phone || '', 'tel')}

        ${selectField(
          'Role',
          'role',
          ['Manager', 'Trainer', 'Reception', 'Staff'],
          staff.role || 'Staff'
        )}

        ${selectField(
          'Status',
          'status',
          ['active', 'inactive'],
          staff.status || 'active'
        )}
      </div>

      <div class="permission-box">
        <h4>Permissions</h4>

        <div class="check-grid">
          ${['members', 'attendance', 'memberships', 'payments', 'expenses', 'enquiries'].map(p => `
            <label>
              <input type="checkbox" name="permission_${p}" ${permissions[p] ? 'checked' : ''}>
              ${esc(p.charAt(0).toUpperCase() + p.slice(1))}
            </label>
          `).join('')}
        </div>
      </div>
    `,
    'staffModal'
  );
}

async function reportsPage() {
  const [payments, expenses, memberships, members] = await Promise.all([
    rows('payments'),
    rows('expenses'),
    rows('memberships'),
    rows('members')
  ]);

  const month = dateISO().slice(0, 7);

  const revenue = payments
    .filter(x => String(x.date || '').startsWith(month))
    .reduce((s, x) => s + Number(x.amount || 0), 0);

  const expenseTotal = expenses
    .filter(x => String(x.date || '').startsWith(month))
    .reduce((s, x) => s + Number(x.amount || 0), 0);

  const pending = memberships.reduce(
    (s, x) => s + Number(x.pendingAmount || 0),
    0
  );

  return shell(`
    <section class="page-head">
      <div>
        <h2>Reports</h2>
        <p>Monthly performance summary.</p>
      </div>
    </section>

    <div class="report-grid">
      ${metric('Members', members.length)}
      ${metric('Revenue', fmtMoney(revenue), month)}
      ${metric('Expenses', fmtMoney(expenseTotal), month)}
      ${metric('Net', fmtMoney(revenue - expenseTotal), month)}
      ${metric('Pending Fees', fmtMoney(pending))}
      ${metric('Memberships', memberships.length)}
    </div>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Monthly Summary</h3>
          <p>${esc(month)}</p>
        </div>
      </div>

      <div class="summary-list">
        <div><span>Total members</span><strong>${members.length}</strong></div>
        <div><span>Total memberships</span><strong>${memberships.length}</strong></div>
        <div><span>Revenue</span><strong>${fmtMoney(revenue)}</strong></div>
        <div><span>Expenses</span><strong>${fmtMoney(expenseTotal)}</strong></div>
        <div><span>Net</span><strong>${fmtMoney(revenue - expenseTotal)}</strong></div>
        <div><span>Pending fees</span><strong>${fmtMoney(pending)}</strong></div>
      </div>
    </section>
  `, 'Reports');
}

async function settingsPage() {
  return shell(`
    <section class="page-head">
      <div>
        <h2>Settings</h2>
        <p>Manage your gym profile and FITDESK workspace.</p>
      </div>
    </section>

    <div class="settings-grid">
      <section class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Gym Profile</h3>
            <p>These details appear across your dashboard.</p>
          </div>
        </div>

        <form id="gymSettingsForm">
          <div class="formgrid">
            ${field('Gym Name', 'name', gym?.name || 'My Gym', 'text', true)}
            ${field('Phone', 'phone', gym?.phone || '', 'tel')}
            ${field('Email', 'email', gym?.email || '', 'email')}
            ${field('Address', 'address', gym?.address || '', 'text')}
          </div>

          <button class="primary-btn" type="submit">
            Save Changes
          </button>
        </form>
      </section>

      <section class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Workspace</h3>
            <p>FITDESK account information.</p>
          </div>
        </div>

        <div class="summary-list">
          <div>
            <span>Account</span>
            <strong>${esc(user?.email || '—')}</strong>
          </div>

          <div>
            <span>Plan status</span>
            <strong>${statusBadge(gym?.subscriptionStatus || gym?.status || 'demo')}</strong>
          </div>

          <div>
            <span>Gym ID</span>
            <strong>${esc(gymId || '—')}</strong>
          </div>
        </div>

        <div class="notice-box">
          <strong>Custom Branding</strong>
          <p>
            FITDESK branding is included by default. Custom gym logo,
            name and branding can be offered as a paid add-on later.
          </p>
        </div>
      </section>
    </div>
  `, 'Settings');
}

async function adminOverview() {
  const gymSnap = await getDocs(collection(db, 'gyms'));
  const gyms = gymSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  const active = gyms.filter(x => x.subscriptionStatus === 'active').length;
  const demo = gyms.filter(x => x.status === 'demo').length;

  return shell(`
    <section class="page-head">
      <div>
        <h2>Platform Overview</h2>
        <p>FITDESK administration dashboard.</p>
      </div>
    </section>

    <div class="report-grid">
      ${metric('Total Gyms', gyms.length)}
      ${metric('Active', active)}
      ${metric('Demo', demo)}
      ${metric('Expired', gyms.filter(x => x.subscriptionStatus === 'expired').length)}
    </div>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Latest Gyms</h3>
          <p>Recently created workspaces.</p>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gym</th>
              <th>Owner</th>
              <th>Status</th>
              <th>Subscription</th>
            </tr>
          </thead>

          <tbody>
            ${
              gyms.length
                ? gyms.slice(-10).reverse().map(g => `
                  <tr>
                    <td><strong>${esc(g.name || 'Unnamed Gym')}</strong></td>
                    <td>${esc(g.ownerEmail || '—')}</td>
                    <td>${statusBadge(g.status || 'active')}</td>
                    <td>${statusBadge(g.subscriptionStatus || 'demo')}</td>
                  </tr>
                `).join('')
                : `<tr><td colspan="4"><div class="empty-state">No gyms found.</div></td></tr>`
            }
          </tbody>
        </table>
      </div>
    </section>
  `, 'Overview');
}

async function adminGyms() {
  const snap = await getDocs(collection(db, 'gyms'));
  const gyms = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return shell(
    tablePage(
      'Gyms',
      'All FITDESK customer workspaces.',
      '',
      '',
      `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gym</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Subscription</th>
                <th>Created</th>
              </tr>
            </thead>

            <tbody>
              ${
                gyms.length
                  ? gyms.map(g => `
                    <tr>
                      <td><strong>${esc(g.name || 'Unnamed')}</strong></td>
                      <td>${esc(g.ownerEmail || '—')}</td>
                      <td>${statusBadge(g.status || 'active')}</td>
                      <td>${statusBadge(g.subscriptionStatus || 'demo')}</td>
                      <td>${dateText(g.createdAt)}</td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="5"><div class="empty-state">No gyms found.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Gyms'
  );
}

async function adminSubscriptions() {
  const snap = await getDocs(collection(db, 'gyms'));
  const gyms = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return shell(
    tablePage(
      'Subscriptions',
      'Manage customer subscription status.',
      '',
      '',
      `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Gym</th>
                <th>Status</th>
                <th>Subscription</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              ${
                gyms.length
                  ? gyms.map(g => `
                    <tr>
                      <td><strong>${esc(g.name || 'Unnamed')}</strong></td>
                      <td>${statusBadge(g.status || 'active')}</td>
                      <td>${statusBadge(g.subscriptionStatus || 'demo')}</td>
                      <td>
                        <button class="icon-btn" data-admin-gym="${g.id}">
                          Manage
                        </button>
                      </td>
                    </tr>
                  `).join('')
                  : `<tr><td colspan="4"><div class="empty-state">No subscriptions found.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      `
    ),
    'Subscriptions'
  );
}

async function adminPayments() {
  return shell(`
    <section class="page-head">
      <div>
        <h2>Platform Payments</h2>
        <p>FITDESK subscription payment records.</p>
      </div>
    </section>

    <section class="fd-panel">
      <div class="empty-state">
        Razorpay/payment gateway integration will be connected here.
        No fake payment data is shown.
      </div>
    </section>
  `, 'Platform Payments');
}

async function adminLogs() {
  const snap = await getDocs(collection(db, 'logs'));
  const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));

  return shell(`
    <section class="page-head">
      <div>
        <h2>Platform Logs</h2>
        <p>System activity and administration records.</p>
      </div>
    </section>

    <section class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Action</th>
              <th>User</th>
              <th>Details</th>
              <th>Time</th>
            </tr>
          </thead>

          <tbody>
            ${
              logs.length
                ? logs.slice(-50).reverse().map(l => `
                  <tr>
                    <td><strong>${esc(l.action || '—')}</strong></td>
                    <td>${esc(l.userEmail || l.userId || '—')}</td>
                    <td>${esc(l.details || '—')}</td>
                    <td>${dateText(l.createdAt)}</td>
                  </tr>
                `).join('')
                : `<tr><td colspan="4"><div class="empty-state">No platform logs yet.</div></td></tr>`
            }
          </tbody>
        </table>
      </div>
    </section>
  `, 'Logs');
}

async function adminSettings() {
  return shell(`
    <section class="page-head">
      <div>
        <h2>Admin Settings</h2>
        <p>FITDESK platform configuration.</p>
      </div>
    </section>

    <section class="fd-panel">
      <div class="summary-list">
        <div>
          <span>Platform</span>
          <strong>FITDESK</strong>
        </div>

        <div>
          <span>Authentication</span>
          <strong>Google / Firebase</strong>
        </div>

        <div>
          <span>Payments</span>
          <strong>Gateway integration pending</strong>
        </div>

        <div>
          <span>Notifications</span>
          <strong>Automation layer pending</strong>
        </div>
      </div>
    </section>
  `, 'Settings');
}

async function loadPage() {
  if (!user) {
    await loginScreen();
    return;
  }

  try {
    if (userDoc?.role === 'superAdmin') {
      if (!current.startsWith('admin-')) {
        current = 'admin-overview';
      }

      await renderAdmin();
      return;
    }

    if (!gymId || !gym) {
      await ensureUserWorkspace();
    }

    await renderOwner();
  } catch (err) {
    console.error(err);

    app.innerHTML = `
      <div class="error-page">
        <div>
          <div class="error-icon">!</div>
          <h2>Something went wrong</h2>
          <p>${esc(err?.message || 'Unable to load FITDESK.')}</p>
          <button class="primary-btn" id="retryBtn">Retry</button>
        </div>
      </div>
    `;

    document.getElementById('retryBtn')?.addEventListener('click', () => {
      loadPage();
    });
  }
}

async function renderOwner() {
  const locked = subscriptionLocked();

  if (
    locked &&
    !['dashboard', 'settings'].includes(current)
  ) {
    current = 'dashboard';
  }

  let html;

  switch (current) {
    case 'members':
      html = await membersPage();
      break;

    case 'attendance':
      html = await attendancePage();
      break;

    case 'memberships':
      html = await membershipsPage();
      break;

    case 'payments':
      html = await paymentsPage();
      break;

    case 'expenses':
      html = await expensesPage();
      break;

    case 'enquiries':
      html = await enquiriesPage();
      break;

    case 'staff':
      html = await staffPage();
      break;

    case 'reports':
      html = await reportsPage();
      break;

    case 'settings':
      html = await settingsPage();
      break;

    default:
      current = 'dashboard';
      html = await dashboard();
      break;
  }

  app.innerHTML = html;
  bindGlobalEvents();
  bindOwnerEvents();
}

async function renderAdmin() {
  let html;

  switch (current) {
    case 'admin-gyms':
      html = await adminGyms();
      break;

    case 'admin-subscriptions':
      html = await adminSubscriptions();
      break;

    case 'admin-payments':
      html = await adminPayments();
      break;

    case 'admin-logs':
      html = await adminLogs();
      break;

    case 'admin-settings':
      html = await adminSettings();
      break;

    default:
      current = 'admin-overview';
      html = await adminOverview();
      break;
  }

  app.innerHTML = html;
  bindGlobalEvents();
  bindAdminEvents();
}

function bindGlobalEvents() {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', async () => {
      current = btn.dataset.nav;
      await loadPage();
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.closeModal;
      document.getElementById(id)?.remove();
    });
  });

  document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    await signOut(auth);
  });

  document.getElementById('topAvatar')?.addEventListener('click', () => {
    current = userDoc?.role === 'superAdmin'
      ? 'admin-settings'
      : 'settings';

    loadPage();
  });

  attachSearch();
}

function bindOwnerEvents() {
  document.getElementById('addMemberBtn')?.addEventListener('click', () => {
    document.body.insertAdjacentHTML('beforeend', memberModal());
    bindMemberModal();
  });

  document.querySelectorAll('[data-edit-member]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.editMember;
      const snap = await getDoc(ref('members', id));

      if (!snap.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        memberModal({
          id,
          ...snap.data()
        })
      );

      bindMemberModal(id);
    });
  });

  document.querySelectorAll('[data-delete-member]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this member?')) return;

      await deleteDoc(ref('members', btn.dataset.deleteMember));
      await addLog('Member deleted', btn.dataset.deleteMember);
      await loadPage();
    });
  });

  document.getElementById('addAttendanceBtn')?.addEventListener('click', async () => {
    const members = await rows('members');

    document.body.insertAdjacentHTML(
      'beforeend',
      attendanceModal(members)
    );

    bindAttendanceModal(members);
  });

  document.getElementById('addMembershipBtn')?.addEventListener('click', async () => {
    const members = await rows('members');

    document.body.insertAdjacentHTML(
      'beforeend',
      membershipModal({}, members)
    );

    bindMembershipModal();
  });

  document.querySelectorAll('[data-edit-membership]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.editMembership;
      const snap = await getDoc(ref('memberships', id));

      if (!snap.exists()) return;

      const members = await rows('members');

      document.body.insertAdjacentHTML(
        'beforeend',
        membershipModal(
          {
            id,
            ...snap.data()
          },
          members
        )
      );

      bindMembershipModal(id);
    });
  });

  document.querySelectorAll('[data-delete-membership]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this membership?')) return;

      await deleteDoc(ref('memberships', btn.dataset.deleteMembership));
      await addLog('Membership deleted', btn.dataset.deleteMembership);
      await loadPage();
    });
  });

  document.getElementById('addPaymentBtn')?.addEventListener('click', async () => {
    const members = await rows('members');

    document.body.insertAdjacentHTML(
      'beforeend',
      paymentModal(members)
    );

    bindPaymentModal();
  });

  document.querySelectorAll('[data-delete-payment]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this payment?')) return;

      await deleteDoc(ref('payments', btn.dataset.deletePayment));
      await addLog('Payment deleted', btn.dataset.deletePayment);
      await loadPage();
    });
  });

  document.getElementById('addExpenseBtn')?.addEventListener('click', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      expenseModal()
    );

    bindExpenseModal();
  });

  document.querySelectorAll('[data-delete-expense]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this expense?')) return;

      await deleteDoc(ref('expenses', btn.dataset.deleteExpense));
      await addLog('Expense deleted', btn.dataset.deleteExpense);
      await loadPage();
    });
  });

  document.getElementById('addEnquiryBtn')?.addEventListener('click', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      enquiryModal()
    );

    bindEnquiryModal();
  });

  document.querySelectorAll('[data-edit-enquiry]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.editEnquiry;
      const snap = await getDoc(ref('enquiries', id));

      if (!snap.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        enquiryModal({
          id,
          ...snap.data()
        })
      );

      bindEnquiryModal(id);
    });
  });

  document.querySelectorAll('[data-delete-enquiry]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this enquiry?')) return;

      await deleteDoc(ref('enquiries', btn.dataset.deleteEnquiry));
      await addLog('Enquiry deleted', btn.dataset.deleteEnquiry);
      await loadPage();
    });
  });

  document.getElementById('addStaffBtn')?.addEventListener('click', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      staffModal()
    );

    bindStaffModal();
  });

  document.querySelectorAll('[data-edit-staff]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.editStaff;
      const snap = await getDoc(ref('staff', id));

      if (!snap.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        staffModal({
          id,
          ...snap.data()
        })
      );

      bindStaffModal(id);
    });
  });

  document.querySelectorAll('[data-delete-staff]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this staff member?')) return;

      await deleteDoc(ref('staff', btn.dataset.deleteStaff));
      await addLog('Staff deleted', btn.dataset.deleteStaff);
      await loadPage();
    });
  });

  document.getElementById('gymSettingsForm')?.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(e.target));

    await updateDoc(doc(db, 'gyms', gymId), {
      name: data.name,
      phone: data.phone,
      email: data.email,
      address: data.address,
      updatedAt: serverTimestamp()
    });

    gym = {
      ...gym,
      ...data
    };

    await addLog('Gym settings updated');

    alert('Gym profile saved.');
    await loadPage();
  });
}

function bindMemberModal(id = null) {
  const form = document.getElementById('memberModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));

    if (id) {
      await updateDoc(ref('members', id), {
        ...data,
        updatedAt: serverTimestamp()
      });

      await addLog('Member updated', data.name);
    } else {
      await addDoc(col('members'), {
        ...data,
        createdAt: serverTimestamp()
      });

      await addLog('Member added', data.name);
    }

    document.getElementById('memberModal')?.remove();
    await loadPage();
  });
}

function bindAttendanceModal(members) {
  const form = document.getElementById('attendanceModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));
    const member = members.find(x => x.id === data.memberId);

    await addDoc(col('attendance'), {
      memberId: data.memberId,
      memberName: member?.name || '',
      date: data.date,
      time: data.time,
      status: data.status,
      createdAt: serverTimestamp()
    });

    await addLog('Attendance marked', member?.name || '');

    document.getElementById('attendanceModal')?.remove();
    await loadPage();
  });
}

function bindMembershipModal(id = null) {
  const form = document.getElementById('membershipModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));

    const members = await rows('members');
    const member = members.find(x => x.id === data.memberId);

    const duration = Number(data.duration || 1);
    const amount = Number(data.amount || 0);
    const paidAmount = Number(data.paidAmount || 0);

    const payload = {
      memberId: data.memberId,
      memberName: member?.name || '',
      plan: data.plan,
      startDate: data.startDate,
      duration,
      endDate: addMonthsSafe(data.startDate, duration),
      amount,
      paidAmount,
      pendingAmount: Math.max(0, amount - paidAmount),
      status: data.status || 'active',
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(ref('memberships', id), payload);
      await addLog('Membership updated', member?.name || '');
    } else {
      await addDoc(col('memberships'), {
        ...payload,
        createdAt: serverTimestamp()
      });

      await addLog('Membership added', member?.name || '');
    }

    document.getElementById('membershipModal')?.remove();
    await loadPage();
  });
}

function bindPaymentModal() {
  const form = document.getElementById('paymentModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));
    const members = await rows('members');
    const member = members.find(x => x.id === data.memberId);

    await addDoc(col('payments'), {
      memberId: data.memberId,
      memberName: member?.name || '',
      amount: Number(data.amount || 0),
      date: data.date,
      mode: data.mode,
      note: data.note || '',
      createdAt: serverTimestamp()
    });

    const memberships = await rows('memberships');
    const activeMembership = memberships
      .filter(x => x.memberId === data.memberId && x.status === 'active')
      .sort((a, b) => daysUntil(a.endDate) - daysUntil(b.endDate))[0];

    if (activeMembership) {
      const newPaid = Number(activeMembership.paidAmount || 0) + Number(data.amount || 0);
      const amount = Number(activeMembership.amount || 0);

      await updateDoc(
        ref('memberships', activeMembership.id),
        {
          paidAmount: newPaid,
          pendingAmount: Math.max(0, amount - newPaid),
          updatedAt: serverTimestamp()
        }
      );
    }

    await addLog('Payment added', member?.name || '');

    document.getElementById('paymentModal')?.remove();
    await loadPage();
  });
}

function bindExpenseModal(id = null) {
  const form = document.getElementById('expenseModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));

    const payload = {
      title: data.title,
      category: data.category,
      amount: Number(data.amount || 0),
      date: data.date,
      note: data.note || '',
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(ref('expenses', id), payload);
      await addLog('Expense updated', data.title);
    } else {
      await addDoc(col('expenses'), {
        ...payload,
        createdAt: serverTimestamp()
      });

      await addLog('Expense added', data.title);
    }

    document.getElementById('expenseModal')?.remove();
    await loadPage();
  });
}

function bindEnquiryModal(id = null) {
  const form = document.getElementById('enquiryModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));

    const payload = {
      name: data.name,
      phone: data.phone,
      source: data.source,
      date: data.date,
      status: data.status,
      notes: data.notes || '',
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(ref('enquiries', id), payload);
      await addLog('Enquiry updated', data.name);
    } else {
      await addDoc(col('enquiries'), {
        ...payload,
        createdAt: serverTimestamp()
      });

      await addLog('Enquiry added', data.name);
    }

    document.getElementById('enquiryModal')?.remove();
    await loadPage();
  });
}

function bindStaffModal(id = null) {
  const form = document.getElementById('staffModalForm');

  if (!form) return;

  form.addEventListener('submit', async e => {
    e.preventDefault();

    const data = Object.fromEntries(new FormData(form));

    const permissions = {};

    [
      'members',
      'attendance',
      'memberships',
      'payments',
      'expenses',
      'enquiries'
    ].forEach(p => {
      permissions[p] = form.querySelector(
        `[name="permission_${p}"]`
      )?.checked || false;
    });

    const payload = {
      name: data.name,
      phone: data.phone || '',
      role: data.role,
      status: data.status,
      permissions,
      updatedAt: serverTimestamp()
    };

    if (id) {
      await updateDoc(ref('staff', id), payload);
      await addLog('Staff updated', data.name);
    } else {
      await addDoc(col('staff'), {
        ...payload,
        createdAt: serverTimestamp()
      });

      await addLog('Staff added', data.name);
    }

    document.getElementById('staffModal')?.remove();
    await loadPage();
  });
}

function bindAdminEvents() {
  document.querySelectorAll('[data-admin-gym]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.adminGym;

      const action = prompt(
        'Enter subscription status:\nactive / demo / expired',
        'active'
      );

      if (!action) return;

      const allowed = ['active', 'demo', 'expired'];

      if (!allowed.includes(action)) {
        alert('Invalid status.');
        return;
      }

      await updateDoc(doc(db, 'gyms', id), {
        subscriptionStatus: action,
        status: action === 'demo' ? 'demo' : 'active',
        updatedAt: serverTimestamp()
      });

      await loadPage();
    });
  });
}

onAuthStateChanged(auth, async currentUser => {
  user = currentUser;

  if (!user) {
    userDoc = null;
    gymId = null;
    gym = null;
    current = 'dashboard';

    await loginScreen();
    return;
  }

  await ensureUserWorkspace();

  if (userDoc?.role === 'superAdmin') {
    current = 'admin-overview';
  } else {
    current = 'dashboard';
  }

  await loadPage();
});
