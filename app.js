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
  serverTimestamp,
  query,
  orderBy,
  limit,
  where
} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';

const app = document.querySelector('#app');

const ownerNav = [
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

const adminNav = [
  ['admin', 'Overview'],
  ['admin-gyms', 'Gyms'],
  ['admin-subscriptions', 'Subscriptions'],
  ['admin-payments', 'Platform Payments'],
  ['admin-logs', 'Logs'],
  ['admin-settings', 'Settings']
];

let user = null;
let userDoc = null;
let gymId = null;
let gym = null;
let current = 'dashboard';

const esc = s =>
  String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

const fmtMoney = n =>
  '₹' + Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2
  });

const dateISO = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const timeNow = () =>
  new Date().toTimeString().slice(0, 5);

const dateText = () =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date());

const greeting = () => {
  const h = new Date().getHours();
  return h < 12
    ? 'Good Morning'
    : h < 17
      ? 'Good Afternoon'
      : h < 21
        ? 'Good Evening'
        : 'Good Night';
};

const col = name =>
  collection(db, 'gyms', gymId, name);

const ref = (name, id) =>
  doc(db, 'gyms', gymId, name, id);

const rows = async name => {
  const snap = await getDocs(col(name));
  return snap.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
};

const daysUntil = d => {
  if (!d) return 999;

  const a = new Date();
  a.setHours(0, 0, 0, 0);

  const b = new Date(`${d}T00:00:00`);

  return Math.ceil(
    (b - a) / 86400000
  );
};

function addMonthsSafe(start, months) {
  const d = new Date(`${start}T00:00:00`);
  const day = d.getDate();

  d.setDate(1);
  d.setMonth(d.getMonth() + Number(months));

  const last = new Date(
    d.getFullYear(),
    d.getMonth() + 1,
    0
  ).getDate();

  d.setDate(Math.min(day, last));
  d.setDate(d.getDate() - 1);

  return `${d.getFullYear()}-${String(
    d.getMonth() + 1
  ).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

async function addLog(
  action,
  entity,
  entityId,
  description
) {
  try {
    if (!gymId) return;

    await addDoc(col('activityLogs'), {
      userId: user?.uid || '',
      action,
      entity,
      entityId: entityId || '',
      description: description || '',
      createdAt: serverTimestamp()
    });
  } catch (e) {
    console.warn('activity log', e);
  }
}

function metric(title, value, icon = '•', extra = '') {
  return `
    <div class="fd-stat">
      <div class="fd-stat-top">
        <span class="fd-stat-icon">${icon}</span>
        <span class="muted">${esc(title)}</span>
      </div>
      <div class="fd-stat-value">${value}</div>
      ${extra ? `<div class="fd-stat-extra">${extra}</div>` : ''}
    </div>
  `;
}

function statusBadge(status) {
  const s = String(status || 'active').toLowerCase();

  let cls = 'neutral';

  if (
    ['active', 'paid', 'success', 'present', 'confirmed']
      .includes(s)
  ) cls = 'success';

  if (
    ['pending', 'due', 'follow-up', 'expiring']
      .includes(s)
  ) cls = 'warning';

  if (
    ['expired', 'inactive', 'cancelled', 'absent', 'failed']
      .includes(s)
  ) cls = 'danger';

  return `<span class="badge ${cls}">${esc(status || 'Active')}</span>`;
}

function shell(page) {
  current = page;

  const isAdmin =
    userDoc?.role === 'superAdmin';

  const nav = isAdmin
    ? adminNav
    : ownerNav;

  app.innerHTML = `
    <div class="shell">

      <aside class="side">

        <div class="brand-wrap">
          <div class="brand">FITDESK</div>
          <div class="brand-sub">
            ${isAdmin ? 'PLATFORM ADMIN' : 'GYM MANAGEMENT'}
          </div>
        </div>

        <nav class="nav">
          ${nav.map(([id, label]) => `
            <button
              data-page="${id}"
              class="${id === page ? 'active' : ''}"
            >
              ${esc(label)}
            </button>
          `).join('')}
        </nav>

        <div class="side-foot">
          <span class="dot"></span>
          Secure workspace
        </div>

      </aside>

      <main class="main">

        <header class="top">

          <div>
            <h2>
              ${greeting()},
              ${esc(
                user?.displayName?.split(' ')[0] ||
                (isAdmin ? 'Admin' : 'Owner')
              )}
              👋
            </h2>

            <div class="muted">
              ${dateText()}
              ·
              ${
                isAdmin
                  ? 'FITDESK Platform'
                  : esc(gym?.name || 'Gym Workspace')
              }
            </div>
          </div>

          <div class="top-actions">
            <button class="secondary" id="refresh">
              Refresh
            </button>

            <button class="secondary" id="logout">
              Sign out
            </button>
          </div>

        </header>

        <div id="content"></div>

      </main>
    </div>
  `;

  document.querySelector('#logout').onclick =
    () => signOut(auth);

  document.querySelector('#refresh').onclick =
    () => render(current);

  document
    .querySelectorAll('[data-page]')
    .forEach(button => {
      button.onclick = () =>
        render(button.dataset.page);
    });
}

function tablePage(
  title,
  button,
  headers,
  body,
  subtitle = 'Live Firestore records.'
) {
  document.querySelector('#content').innerHTML = `
    <div class="head">

      <div>
        <h2>${esc(title)}</h2>
        <div class="muted">
          ${esc(subtitle)}
        </div>
      </div>

      ${
        button
          ? `<button class="primary" id="add">${esc(button)}</button>`
          : ''
      }

    </div>

    <div class="tablewrap">

      <table class="table">

        <thead>
          <tr>
            ${headers.map(h => `
              <th>${esc(h)}</th>
            `).join('')}
          </tr>
        </thead>

        <tbody>
          ${
            body ||
            `
              <tr>
                <td
                  colspan="${headers.length}"
                  class="empty"
                >
                  No records yet.
                </td>
              </tr>
            `
          }
        </tbody>

      </table>

    </div>
  `;
}

function modal(
  title,
  html,
  onSave,
  saveText = 'Save'
) {
  const back =
    document.createElement('div');

  back.className = 'modalback';

  back.innerHTML = `
    <div class="modal">

      <div class="head">
        <h3>${esc(title)}</h3>
        <button class="secondary" id="close">
          Close
        </button>
      </div>

      <div class="modal-body">
        ${html}
      </div>

      <div class="actions">
        <button class="primary" id="save">
          ${esc(saveText)}
        </button>
      </div>

    </div>
  `;

  document.body.appendChild(back);

  back.querySelector('#close').onclick =
    () => back.remove();

  back.querySelector('#save').onclick =
    async () => {
      const button =
        back.querySelector('#save');

      button.disabled = true;

      try {
        await onSave(back);
        back.remove();
        await render(current);
      } catch (e) {
        alert(
          e?.message ||
          'Something went wrong'
        );

        button.disabled = false;
      }
    };

  return back;
}

function field(
  label,
  name,
  type = 'text',
  value = '',
  placeholder = '',
  required = false
) {
  return `
    <label class="field">
      <span>${esc(label)}</span>

      <input
        name="${esc(name)}"
        type="${esc(type)}"
        value="${esc(value)}"
        placeholder="${esc(placeholder)}"
        ${required ? 'required' : ''}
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
        ${options.map(o => `
          <option
            value="${esc(o.value)}"
            ${o.value === value ? 'selected' : ''}
          >
            ${esc(o.label)}
          </option>
        `).join('')}
      </select>
    </label>
  `;
}

function searchBox(
  placeholder = 'Search...'
) {
  return `
    <div class="searchbox">
      <span>⌕</span>
      <input
        id="tableSearch"
        placeholder="${esc(placeholder)}"
      >
    </div>
  `;
}

function attachSearch() {
  const input =
    document.querySelector('#tableSearch');

  if (!input) return;

  input.oninput = () => {
    const term =
      input.value.toLowerCase().trim();

    document
      .querySelectorAll('tbody tr')
      .forEach(row => {
        row.style.display =
          row.innerText
            .toLowerCase()
            .includes(term)
              ? ''
              : 'none';
      });
  };
}

function demoInfo() {
  if (!gym?.demoStartedAt)
    return null;

  const started =
    gym.demoStartedAt.toDate
      ? gym.demoStartedAt.toDate()
      : new Date(gym.demoStartedAt);

  const remaining =
    Math.max(
      0,
      7 -
        Math.floor(
          (Date.now() -
            started.getTime()) /
            86400000
        )
    );

  return {
    remaining,
    expired: remaining <= 0
  };
}

function subscriptionLocked() {
  if (
    !gym ||
    userDoc?.role === 'superAdmin'
  ) return false;

  if (
    gym.status === 'suspended' ||
    gym.status === 'expired'
  ) return true;

  if (
    gym.status === 'active' &&
    gym.subscriptionExpiresAt
  ) {
    const d =
      gym.subscriptionExpiresAt.toDate
        ? gym.subscriptionExpiresAt.toDate()
        : new Date(
            gym.subscriptionExpiresAt
          );

    return d.getTime() < Date.now();
  }

  return (
    gym.status === 'demo' &&
    demoInfo()?.expired
  );
}

/* =========================
   LOGIN
========================= */

function loginScreen() {
  app.innerHTML = `
    <div class="login-page">

      <div class="login-card">

        <div class="login-logo">
          <div class="brand">FITDESK</div>
          <div class="brand-sub">
            PROFESSIONAL GYM MANAGEMENT
          </div>
        </div>

        <h1>Run your gym smarter.</h1>

        <p class="muted">
          Members, attendance, memberships,
          payments and reports — all in one
          professional workspace.
        </p>

        <button class="google-btn" id="googleLogin">
          <span>G</span>
          Continue with Google
        </button>

        <div class="login-note">
          Secure authentication powered by Firebase.
        </div>

      </div>

    </div>
  `;

  document.querySelector('#googleLogin')
    .onclick = async () => {
      const button =
        document.querySelector('#googleLogin');

      button.disabled = true;
      button.innerHTML =
        'Signing in...';

      try {
        await signInWithPopup(
          auth,
          provider
        );
      } catch (e) {
        alert(
          e?.message ||
          'Google sign-in failed.'
        );

        button.disabled = false;
        button.innerHTML = `
          <span>G</span>
          Continue with Google
        `;
      }
    };
}

/* =========================
   DASHBOARD
========================= */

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

  const today =
    dateISO();

  const month =
    today.slice(0, 7);

  const activeMembers =
    members.filter(
      m =>
        String(m.status || 'active')
          .toLowerCase() === 'active'
    ).length;

  const activeMemberships =
    memberships.filter(
      m =>
        m.status === 'active' &&
        (!m.endDate ||
          daysUntil(m.endDate) >= 0)
    ).length;

  const todayAttendance =
    attendance.filter(
      a => a.date === today
    ).length;

  const monthRevenue =
    payments
      .filter(
        p =>
          String(
            p.date ||
            p.paidDate ||
            ''
          ).startsWith(month)
      )
      .reduce(
        (sum, p) =>
          sum +
          Number(
            p.amount ||
            p.paidAmount ||
            0
          ),
        0
      );

  const monthExpenses =
    expenses
      .filter(
        e =>
          String(
            e.date || ''
          ).startsWith(month)
      )
      .reduce(
        (sum, e) =>
          sum +
          Number(e.amount || 0),
        0
      );

  const pending =
    memberships.reduce(
      (sum, m) =>
        sum +
        Number(
          m.pendingAmount ||
          m.dueAmount ||
          0
        ),
      0
    );

  const expiring =
    memberships
      .filter(
        m =>
          m.endDate &&
          daysUntil(m.endDate) >= 0 &&
          daysUntil(m.endDate) <= 7
      )
      .sort(
        (a, b) =>
          daysUntil(a.endDate) -
          daysUntil(b.endDate)
      )
      .slice(0, 5);

  const recentEnquiries =
    enquiries
      .sort(
        (a, b) =>
          String(
            b.createdAt || ''
          ).localeCompare(
            String(
              a.createdAt || ''
            )
          )
      )
      .slice(0, 5);

  document.querySelector('#content')
    .innerHTML = `

      ${
        gym?.status === 'demo'
          ? `
            <div class="demo-banner">
              <div>
                <strong>
                  ${demoInfo()?.remaining || 0}
                  days left in demo
                </strong>
                <div>
                  Explore FITDESK and set up
                  your gym workspace.
                </div>
              </div>
              <button
                class="secondary"
                id="demoInfo"
              >
                View Plan
              </button>
            </div>
          `
          : ''
      }

      <section class="fd-dashboard">

        <div class="fd-hero">

          <div>
            <div class="eyebrow">
              ${esc(gym?.name || 'YOUR GYM')}
            </div>

            <h1>
              Your gym,
              <span>under control.</span>
            </h1>

            <p>
              Track members, attendance,
              memberships and money from
              one clean workspace.
            </p>
          </div>

          <div class="fd-hero-date">
            <div class="muted">TODAY</div>
            <strong>${esc(dateISO())}</strong>
          </div>

        </div>

        <div class="fd-stats">

          ${metric(
            'Active Members',
            activeMembers,
            '◉'
          )}

          ${metric(
            'Active Memberships',
            activeMemberships,
            '▣'
          )}

          ${metric(
            'Today Attendance',
            todayAttendance,
            '✓'
          )}

          ${metric(
            'Pending Fees',
            fmtMoney(pending),
            '₹'
          )}

          ${metric(
            'Monthly Revenue',
            fmtMoney(monthRevenue),
            '↗'
          )}

          ${metric(
            'Monthly Expense',
            fmtMoney(monthExpenses),
            '↘'
          )}

        </div>

        <div class="fd-main-grid">

          <div class="fd-panel fd-revenue">

            <div class="panel-head">
              <div>
                <h3>Financial overview</h3>
                <span class="muted">
                  Current month
                </span>
              </div>

              <strong>
                ${fmtMoney(
                  monthRevenue -
                  monthExpenses
                )}
              </strong>
            </div>

            <div class="profit-box">
              <div>
                <span class="muted">
                  Revenue
                </span>
                <strong>
                  ${fmtMoney(monthRevenue)}
                </strong>
              </div>

              <div>
                <span class="muted">
                  Expenses
                </span>
                <strong>
                  ${fmtMoney(monthExpenses)}
                </strong>
              </div>

              <div>
                <span class="muted">
                  Net
                </span>
                <strong>
                  ${fmtMoney(
                    monthRevenue -
                    monthExpenses
                  )}
                </strong>
              </div>
            </div>

          </div>

          <div class="fd-panel fd-actions">

            <div class="panel-head">
              <div>
                <h3>Quick actions</h3>
                <span class="muted">
                  Common gym tasks
                </span>
              </div>
            </div>

            <div class="quick-grid">

              <button data-quick="members">
                <span>＋</span>
                Add Member
              </button>

              <button data-quick="attendance">
                <span>✓</span>
                Mark Attendance
              </button>

              <button data-quick="payments">
                <span>₹</span>
                Record Payment
              </button>

              <button data-quick="enquiries">
                <span>↗</span>
                New Enquiry
              </button>

            </div>

          </div>

        </div>

        <div class="fd-lower">

          <div class="fd-panel">

            <div class="panel-head">
              <div>
                <h3>Memberships expiring</h3>
                <span class="muted">
                  Next 7 days
                </span>
              </div>

              <button
                class="text-btn"
                data-page="memberships"
              >
                View all
              </button>
            </div>

            ${
              expiring.length
                ? `
                  <div class="mini-list">
                    ${expiring.map(m => `
                      <div class="mini-row">

                        <div>
                          <strong>
                            ${esc(
                              m.memberName ||
                              m.name ||
                              'Member'
                            )}
                          </strong>

                          <span class="muted">
                            ${
                              daysUntil(
                                m.endDate
                              ) === 0
                                ? 'Expires today'
                                : `${daysUntil(
                                    m.endDate
                                  )} days left`
                            }
                          </span>
                        </div>

                        ${statusBadge('expiring')}

                      </div>
                    `).join('')}
                  </div>
                `
                : `
                  <div class="empty-card">
                    No memberships expiring soon.
                  </div>
                `
            }

          </div>

          <div class="fd-panel">

            <div class="panel-head">
              <div>
                <h3>Recent enquiries</h3>
                <span class="muted">
                  Latest leads
                </span>
              </div>

              <button
                class="text-btn"
                data-page="enquiries"
              >
                View all
              </button>
            </div>

            ${
              recentEnquiries.length
                ? `
                  <div class="mini-list">
                    ${recentEnquiries.map(e => `
                      <div class="mini-row">

                        <div>
                          <strong>
                            ${esc(
                              e.name ||
                              'Unknown'
                            )}
                          </strong>

                          <span class="muted">
                            ${esc(
                              e.phone ||
                              e.source ||
                              'New enquiry'
                            )}
                          </span>
                        </div>

                        ${statusBadge(
                          e.status || 'new'
                        )}

                      </div>
                    `).join('')}
                  </div>
                `
                : `
                  <div class="empty-card">
                    No enquiries yet.
                  </div>
                `
            }

          </div>

        </div>

      </section>
    `;

  document
    .querySelectorAll('[data-quick]')
    .forEach(button => {
      button.onclick = () =>
        render(button.dataset.quick);
    });

  document
    .querySelectorAll('[data-page]')
    .forEach(button => {
      button.onclick = () =>
        render(button.dataset.page);
    });

  document.querySelector('#demoInfo')
    ?.addEventListener(
      'click',
      () => render('settings')
    );
}

/* =========================
   MEMBERS
========================= */

async function membersPage() {

  const members =
    await rows('members');

  tablePage(
    'Members',
    'Add Member',
    [
      'Member',
      'Phone',
      'Gender',
      'Join Date',
      'Status',
      'Actions'
    ],
    members.map(m => `
      <tr>

        <td>
          <strong>
            ${esc(
              m.name ||
              m.fullName ||
              'Unnamed'
            )}
          </strong>
        </td>

        <td>${esc(m.phone || '—')}</td>

        <td>${esc(m.gender || '—')}</td>

        <td>${esc(m.joinDate || '—')}</td>

        <td>
          ${statusBadge(
            m.status || 'active'
          )}
        </td>

        <td class="row-actions">

          <button
            class="icon-btn edit-member"
            data-id="${m.id}"
          >
            Edit
          </button>

          <button
            class="icon-btn danger-btn delete-member"
            data-id="${m.id}"
          >
            Delete
          </button>

        </td>

      </tr>
    `).join(''),
    'Manage your gym members and their basic details.'
  );

  const head =
    document.querySelector('.head');

  head.insertAdjacentHTML(
    'afterbegin',
    searchBox('Search members...')
  );

  attachSearch();

  document.querySelector('#add').onclick =
    () => memberModal();

  document
    .querySelectorAll('.edit-member')
    .forEach(b => {
      b.onclick = async () => {
        const snap =
          await getDoc(
            ref(
              'members',
              b.dataset.id
            )
          );

        if (snap.exists()) {
          memberModal({
            id: b.dataset.id,
            ...snap.data()
          });
        }
      };
    });

  document
    .querySelectorAll('.delete-member')
    .forEach(b => {
      b.onclick = async () => {

        if (
          !confirm(
            'Delete this member?'
          )
        ) return;

        await deleteDoc(
          ref(
            'members',
            b.dataset.id
          )
        );

        await addLog(
          'delete',
          'member',
          b.dataset.id,
          'Member deleted'
        );

        await render('members');
      };
    });
}

function memberModal(data = {}) {

  modal(
    data.id
      ? 'Edit Member'
      : 'Add Member',

    `
      <div class="form-grid">

        ${field(
          'Full Name',
          'name',
          'text',
          data.name || '',
          'Member full name',
          true
        )}

        ${field(
          'Phone',
          'phone',
          'tel',
          data.phone || '',
          'Mobile number'
        )}

        ${selectField(
          'Gender',
          'gender',
          [
            {value: '', label: 'Select'},
            {value: 'Male', label: 'Male'},
            {value: 'Female', label: 'Female'},
            {value: 'Other', label: 'Other'}
          ],
          data.gender || ''
        )}

        ${field(
          'Join Date',
          'joinDate',
          'date',
          data.joinDate || dateISO()
        )}

        ${field(
          'Email',
          'email',
          'email',
          data.email || '',
          'Email address'
        )}

        ${selectField(
          'Status',
          'status',
          [
            {value: 'active', label: 'Active'},
            {value: 'inactive', label: 'Inactive'}
          ],
          data.status || 'active'
        )}

        ${field(
          'Address',
          'address',
          'text',
          data.address || '',
          'Address'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const payload = {
        name: fd.get('name')?.trim(),
        phone: fd.get('phone')?.trim(),
        gender: fd.get('gender'),
        joinDate: fd.get('joinDate'),
        email: fd.get('email')?.trim(),
        status: fd.get('status'),
        address: fd.get('address')?.trim(),
        updatedAt: serverTimestamp()
      };

      if (!payload.name)
        throw new Error(
          'Member name is required.'
        );

      if (data.id) {

        await updateDoc(
          ref('members', data.id),
          payload
        );

        await addLog(
          'update',
          'member',
          data.id,
          `Updated member ${payload.name}`
        );

      } else {

        payload.createdAt =
          serverTimestamp();

        const created =
          await addDoc(
            col('members'),
            payload
          );

        await addLog(
          'create',
          'member',
          created.id,
          `Added member ${payload.name}`
        );
      }
    }
  );
}

/* =========================
   ATTENDANCE
========================= */

async function attendancePage() {

  const [
    attendance,
    members
  ] = await Promise.all([
    rows('attendance'),
    rows('members')
  ]);

  const memberMap =
    Object.fromEntries(
      members.map(m => [
        m.id,
        m.name
      ])
    );

  const today =
    dateISO();

  const todayRows =
    attendance
      .filter(a => a.date === today)
      .sort(
        (a, b) =>
          String(b.time || '')
            .localeCompare(
              String(a.time || '')
            )
      );

  tablePage(
    'Attendance',
    'Mark Attendance',
    [
      'Member',
      'Date',
      'Time',
      'Method',
      'Status',
      'Actions'
    ],
    todayRows.map(a => `
      <tr>

        <td>
          <strong>
            ${esc(
              a.memberName ||
              memberMap[a.memberId] ||
              'Member'
            )}
          </strong>
        </td>

        <td>${esc(a.date || '—')}</td>

        <td>${esc(a.time || '—')}</td>

        <td>${esc(a.method || 'Manual')}</td>

        <td>
          ${statusBadge(
            a.status || 'present'
          )}
        </td>

        <td>
          <button
            class="icon-btn danger-btn delete-att"
            data-id="${a.id}"
          >
            Delete
          </button>
        </td>

      </tr>
    `).join(''),
    `Today's attendance · ${today}`
  );

  document.querySelector('#add').onclick =
    () =>
      attendanceModal(members);

  document
    .querySelectorAll('.delete-att')
    .forEach(b => {
      b.onclick = async () => {

        if (
          !confirm(
            'Delete attendance record?'
          )
        ) return;

        await deleteDoc(
          ref(
            'attendance',
            b.dataset.id
          )
        );

        await render('attendance');
      };
    });
}

function attendanceModal(members) {

  modal(
    'Mark Attendance',

    `
      <div class="form-grid">

        ${selectField(
          'Member',
          'memberId',
          [
            {
              value: '',
              label: 'Select member'
            },
            ...members.map(m => ({
              value: m.id,
              label: m.name || 'Unnamed'
            }))
          ]
        )}

        ${field(
          'Date',
          'date',
          'date',
          dateISO()
        )}

        ${field(
          'Time',
          'time',
          'time',
          timeNow()
        )}

        ${selectField(
          'Method',
          'method',
          [
            {
              value: 'Manual',
              label: 'Manual'
            },
            {
              value: 'QR',
              label: 'QR'
            },
            {
              value: 'Biometric',
              label: 'Biometric'
            }
          ],
          'Manual'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const memberId =
        fd.get('memberId');

      if (!memberId)
        throw new Error(
          'Select a member.'
        );

      const member =
        members.find(
          m => m.id === memberId
        );

      await addDoc(
        col('attendance'),
        {
          memberId,
          memberName:
            member?.name || '',
          date: fd.get('date'),
          time: fd.get('time'),
          method: fd.get('method'),
          status: 'present',
          createdAt:
            serverTimestamp()
        }
      );
    },
    'Mark'
  );
}

/* =========================
   MEMBERSHIPS
========================= */

async function membershipsPage() {

  const [
    memberships,
    members,
    plans
  ] = await Promise.all([
    rows('memberships'),
    rows('members'),
    rows('plans')
  ]);

  const memberMap =
    Object.fromEntries(
      members.map(m => [
        m.id,
        m.name
      ])
    );

  const planMap =
    Object.fromEntries(
      plans.map(p => [
        p.id,
        p.name
      ])
    );

  tablePage(
    'Memberships',
    'New Membership',
    [
      'Member',
      'Plan',
      'Start',
      'End',
      'Amount',
      'Status',
      'Actions'
    ],
    memberships.map(m => `
      <tr>

        <td>
          ${esc(
            m.memberName ||
            memberMap[m.memberId] ||
            'Member'
          )}
        </td>

        <td>
          ${esc(
            m.planName ||
            planMap[m.planId] ||
            '—'
          )}
        </td>

        <td>${esc(m.startDate || '—')}</td>

        <td>${esc(m.endDate || '—')}</td>

        <td>
          ${fmtMoney(m.amount)}
        </td>

        <td>
          ${statusBadge(
            m.status ||
            (
              daysUntil(m.endDate) < 0
                ? 'expired'
                : 'active'
            )
          )}
        </td>

        <td class="row-actions">

          <button
            class="icon-btn edit-membership"
            data-id="${m.id}"
          >
            Edit
          </button>

          <button
            class="icon-btn danger-btn delete-membership"
            data-id="${m.id}"
          >
            Delete
          </button>

        </td>

      </tr>
    `).join(''),
    'Create and manage membership periods.'
  );

  document.querySelector('#add').onclick =
    () =>
      membershipModal(
        members,
        plans
      );

  document
    .querySelectorAll('.edit-membership')
    .forEach(b => {
      b.onclick = async () => {

        const snap =
          await getDoc(
            ref(
              'memberships',
              b.dataset.id
            )
          );

        if (snap.exists()) {
          membershipModal(
            members,
            plans,
            {
              id: b.dataset.id,
              ...snap.data()
            }
          );
        }
      };
    });

  document
    .querySelectorAll('.delete-membership')
    .forEach(b => {
      b.onclick = async () => {

        if (
          !confirm(
            'Delete membership?'
          )
        ) return;

        await deleteDoc(
          ref(
            'memberships',
            b.dataset.id
          )
        );

        await render(
          'memberships'
        );
      };
    });
}

function membershipModal(
  members,
  plans,
  data = {}
) {

  modal(
    data.id
      ? 'Edit Membership'
      : 'New Membership',

    `
      <div class="form-grid">

        ${selectField(
          'Member',
          'memberId',
          [
            {
              value: '',
              label: 'Select member'
            },
            ...members.map(m => ({
              value: m.id,
              label: m.name || 'Unnamed'
            }))
          ],
          data.memberId || ''
        )}

        ${selectField(
          'Plan',
          'planId',
          [
            {
              value: '',
              label: 'Select plan'
            },
            ...plans.map(p => ({
              value: p.id,
              label:
                `${p.name} · ${fmtMoney(p.price)}`
            }))
          ],
          data.planId || ''
        )}

        ${field(
          'Start Date',
          'startDate',
          'date',
          data.startDate || dateISO()
        )}

        ${field(
          'End Date',
          'endDate',
          'date',
          data.endDate || ''
        )}

        ${field(
          'Amount',
          'amount',
          'number',
          data.amount || 0,
          'Membership amount'
        )}

        ${field(
          'Pending Amount',
          'pendingAmount',
          'number',
          data.pendingAmount || 0
        )}

        ${selectField(
          'Status',
          'status',
          [
            {
              value: 'active',
              label: 'Active'
            },
            {
              value: 'expired',
              label: 'Expired'
            },
            {
              value: 'cancelled',
              label: 'Cancelled'
            }
          ],
          data.status || 'active'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const memberId =
        fd.get('memberId');

      const planId =
        fd.get('planId');

      const member =
        members.find(
          m => m.id === memberId
        );

      const plan =
        plans.find(
          p => p.id === planId
        );

      const payload = {
        memberId,
        memberName:
          member?.name || '',
        planId,
        planName:
          plan?.name || '',
        startDate:
          fd.get('startDate'),
        endDate:
          fd.get('endDate'),
        amount:
          Number(fd.get('amount') || 0),
        pendingAmount:
          Number(
            fd.get('pendingAmount') || 0
          ),
        status:
          fd.get('status'),
        updatedAt:
          serverTimestamp()
      };

      if (!memberId)
        throw new Error(
          'Select a member.'
        );

      if (data.id) {

        await updateDoc(
          ref(
            'memberships',
            data.id
          ),
          payload
        );

      } else {

        payload.createdAt =
          serverTimestamp();

        await addDoc(
          col('memberships'),
          payload
        );
      }
    }
  );
}

/* =========================
   PAYMENTS
========================= */

async function paymentsPage() {

  const payments =
    await rows('payments');

  tablePage(
    'Payments',
    'Record Payment',
    [
      'Member',
      'Date',
      'Amount',
      'Mode',
      'Type',
      'Status',
      'Actions'
    ],
    payments
      .sort(
        (a, b) =>
          String(b.date || '')
            .localeCompare(
              String(a.date || '')
            )
      )
      .map(p => `
        <tr>

          <td>
            <strong>
              ${esc(
                p.memberName ||
                'Member'
              )}
            </strong>
          </td>

          <td>${esc(p.date || '—')}</td>

          <td>
            ${fmtMoney(p.amount)}
          </td>

          <td>
            ${esc(p.mode || 'Cash')}
          </td>

          <td>
            ${esc(p.type || 'Membership')}
          </td>

          <td>
            ${statusBadge(
              p.status || 'paid'
            )}
          </td>

          <td>
            <button
              class="icon-btn danger-btn delete-payment"
              data-id="${p.id}"
            >
              Delete
            </button>
          </td>

        </tr>
      `).join(''),
    'Track every gym payment and collection.'
  );

  document.querySelector('#add').onclick =
    () => paymentModal();

  document
    .querySelectorAll('.delete-payment')
    .forEach(b => {

      b.onclick = async () => {

        if (
          !confirm(
            'Delete this payment?'
          )
        ) return;

        await deleteDoc(
          ref(
            'payments',
            b.dataset.id
          )
        );

        await render('payments');
      };
    });
}

function paymentModal() {

  modal(
    'Record Payment',

    `
      <div class="form-grid">

        ${field(
          'Member Name',
          'memberName',
          'text',
          '',
          'Member name',
          true
        )}

        ${field(
          'Amount',
          'amount',
          'number',
          '',
          '₹ Amount',
          true
        )}

        ${field(
          'Date',
          'date',
          'date',
          dateISO()
        )}

        ${selectField(
          'Payment Mode',
          'mode',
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

        ${selectField(
          'Payment Type',
          'type',
          [
            {
              value: 'Membership',
              label: 'Membership'
            },
            {
              value: 'Renewal',
              label: 'Renewal'
            },
            {
              value: 'Other',
              label: 'Other'
            }
          ],
          'Membership'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const amount =
        Number(fd.get('amount') || 0);

      if (amount <= 0)
        throw new Error(
          'Enter a valid amount.'
        );

      await addDoc(
        col('payments'),
        {
          memberName:
            fd.get('memberName')?.trim(),
          amount,
          date: fd.get('date'),
          mode: fd.get('mode'),
          type: fd.get('type'),
          status: 'paid',
          createdAt:
            serverTimestamp()
        }
      );
    }
  );
}

/* =========================
   EXPENSES
========================= */

async function expensesPage() {

  const expenses =
    await rows('expenses');

  tablePage(
    'Expenses',
    'Add Expense',
    [
      'Title',
      'Category',
      'Date',
      'Amount',
      'Payment Mode',
      'Actions'
    ],
    expenses
      .sort(
        (a, b) =>
          String(b.date || '')
            .localeCompare(
              String(a.date || '')
            )
      )
      .map(e => `
        <tr>

          <td>
            <strong>
              ${esc(e.title || 'Expense')}
            </strong>
          </td>

          <td>
            ${esc(e.category || 'General')}
          </td>

          <td>${esc(e.date || '—')}</td>

          <td>
            ${fmtMoney(e.amount)}
          </td>

          <td>
            ${esc(e.mode || 'Cash')}
          </td>

          <td>
            <button
              class="icon-btn danger-btn delete-expense"
              data-id="${e.id}"
            >
              Delete
            </button>
          </td>

        </tr>
      `).join(''),
    'Track rent, utilities, salaries and other gym expenses.'
  );

  document.querySelector('#add').onclick =
    () => expenseModal();

  document
    .querySelectorAll('.delete-expense')
    .forEach(b => {

      b.onclick = async () => {

        if (
          !confirm(
            'Delete this expense?'
          )
        ) return;

        await deleteDoc(
          ref(
            'expenses',
            b.dataset.id
          )
        );

        await render('expenses');
      };
    });
}

function expenseModal() {

  modal(
    'Add Expense',

    `
      <div class="form-grid">

        ${field(
          'Expense Title',
          'title',
          'text',
          '',
          'e.g. Electricity',
          true
        )}

        ${selectField(
          'Category',
          'category',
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
              value: 'Salary',
              label: 'Salary'
            },
            {
              value: 'Equipment',
              label: 'Equipment'
            },
            {
              value: 'Marketing',
              label: 'Marketing'
            },
            {
              value: 'Maintenance',
              label: 'Maintenance'
            },
            {
              value: 'Other',
              label: 'Other'
            }
          ],
          'Other'
        )}

        ${field(
          'Amount',
          'amount',
          'number',
          '',
          '₹ Amount',
          true
        )}

        ${field(
          'Date',
          'date',
          'date',
          dateISO()
        )}

        ${selectField(
          'Payment Mode',
          'mode',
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
              value: 'Bank',
              label: 'Bank'
            }
          ],
          'Cash'
        )}

        ${field(
          'Notes',
          'notes',
          'text',
          '',
          'Optional notes'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const amount =
        Number(fd.get('amount') || 0);

      if (amount <= 0)
        throw new Error(
          'Enter a valid amount.'
        );

      await addDoc(
        col('expenses'),
        {
          title:
            fd.get('title')?.trim(),
          category:
            fd.get('category'),
          amount,
          date:
            fd.get('date'),
          mode:
            fd.get('mode'),
          notes:
            fd.get('notes')?.trim(),
          createdAt:
            serverTimestamp()
        }
      );
    }
  );
}

/* =========================
   ENQUIRIES
========================= */

async function enquiriesPage() {

  const enquiries =
    await rows('enquiries');

  tablePage(
    'Enquiries',
    'New Enquiry',
    [
      'Name',
      'Phone',
      'Source',
      'Date',
      'Status',
      'Actions'
    ],
    enquiries.map(e => `
      <tr>

        <td>
          <strong>
            ${esc(e.name || 'Unknown')}
          </strong>
        </td>

        <td>
          ${esc(e.phone || '—')}
        </td>

        <td>
          ${esc(e.source || 'Walk-in')}
        </td>

        <td>
          ${esc(e.date || '—')}
        </td>

        <td>
          ${statusBadge(
            e.status || 'new'
          )}
        </td>

        <td class="row-actions">

          <button
            class="icon-btn edit-enquiry"
            data-id="${e.id}"
          >
            Edit
          </button>

          <button
            class="icon-btn danger-btn delete-enquiry"
            data-id="${e.id}"
          >
            Delete
          </button>

        </td>

      </tr>
    `).join(''),
    'Capture leads and follow them until conversion.'
  );

  document.querySelector('#add').onclick =
    () => enquiryModal();

  document
    .querySelectorAll('.edit-enquiry')
    .forEach(b => {

      b.onclick = async () => {

        const snap =
          await getDoc(
            ref(
              'enquiries',
              b.dataset.id
            )
          );

        if (snap.exists()) {
          enquiryModal({
            id: b.dataset.id,
            ...snap.data()
          });
        }
      };
    });

  document
    .querySelectorAll('.delete-enquiry')
    .forEach(b => {

      b.onclick = async () => {

        if (
          !confirm(
            'Delete enquiry?'
          )
        ) return;

        await deleteDoc(
          ref(
            'enquiries',
            b.dataset.id
          )
        );

        await render('enquiries');
      };
    });
}

function enquiryModal(data = {}) {

  modal(
    data.id
      ? 'Edit Enquiry'
      : 'New Enquiry',

    `
      <div class="form-grid">

        ${field(
          'Name',
          'name',
          'text',
          data.name || '',
          'Prospect name',
          true
        )}

        ${field(
          'Phone',
          'phone',
          'tel',
          data.phone || '',
          'Phone number'
        )}

        ${selectField(
          'Source',
          'source',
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
              value: 'Google',
              label: 'Google'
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
          data.source || 'Walk-in'
        )}

        ${field(
          'Date',
          'date',
          'date',
          data.date || dateISO()
        )}

        ${selectField(
          'Status',
          'status',
          [
            {
              value: 'new',
              label: 'New'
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
              value: 'lost',
              label: 'Lost'
            }
          ],
          data.status || 'new'
        )}

        ${field(
          'Notes',
          'notes',
          'text',
          data.notes || '',
          'Notes'
        )}

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const payload = {
        name:
          fd.get('name')?.trim(),
        phone:
          fd.get('phone')?.trim(),
        source:
          fd.get('source'),
        date:
          fd.get('date'),
        status:
          fd.get('status'),
        notes:
          fd.get('notes')?.trim(),
        updatedAt:
          serverTimestamp()
      };

      if (!payload.name)
        throw new Error(
          'Name is required.'
        );

      if (data.id) {

        await updateDoc(
          ref(
            'enquiries',
            data.id
          ),
          payload
        );

      } else {

        payload.createdAt =
          serverTimestamp();

        await addDoc(
          col('enquiries'),
          payload
        );
      }
    }
  );
}

/* =========================
   STAFF
========================= */

async function staffPage() {

  const staff =
    await rows('staff');

  tablePage(
    'Staff',
    'Add Staff',
    [
      'Name',
      'Phone',
      'Role',
      'Status',
      'Permissions',
      'Actions'
    ],
    staff.map(s => `
      <tr>

        <td>
          <strong>
            ${esc(s.name || 'Staff')}
          </strong>
        </td>

        <td>
          ${esc(s.phone || '—')}
        </td>

        <td>
          ${esc(s.role || 'Staff')}
        </td>

        <td>
          ${statusBadge(
            s.status || 'active'
          )}
        </td>

        <td>
          ${Array.isArray(s.permissions)
            ? s.permissions.length
            : 0}
        </td>

        <td class="row-actions">

          <button
            class="icon-btn edit-staff"
            data-id="${s.id}"
          >
            Edit
          </button>

          <button
            class="icon-btn danger-btn delete-staff"
            data-id="${s.id}"
          >
            Delete
          </button>

        </td>

      </tr>
    `).join(''),
    'Manage staff accounts and permissions.'
  );

  document.querySelector('#add').onclick =
    () => staffModal();

  document
    .querySelectorAll('.edit-staff')
    .forEach(b => {

      b.onclick = async () => {

        const snap =
          await getDoc(
            ref(
              'staff',
              b.dataset.id
            )
          );

        if (snap.exists()) {
          staffModal({
            id: b.dataset.id,
            ...snap.data()
          });
        }
      };
    });

  document
    .querySelectorAll('.delete-staff')
    .forEach(b => {

      b.onclick = async () => {

        if (
          !confirm(
            'Delete staff record?'
          )
        ) return;

        await deleteDoc(
          ref(
            'staff',
            b.dataset.id
          )
        );

        await render('staff');
      };
    });
}

function staffModal(data = {}) {

  const permissionList = [
    'members',
    'attendance',
    'memberships',
    'payments',
    'expenses',
    'enquiries',
    'reports'
  ];

  modal(
    data.id
      ? 'Edit Staff'
      : 'Add Staff',

    `
      <div class="form-grid">

        ${field(
          'Name',
          'name',
          'text',
          data.name || '',
          'Staff name',
          true
        )}

        ${field(
          'Phone',
          'phone',
          'tel',
          data.phone || '',
          'Phone number'
        )}

        ${selectField(
          'Role',
          'role',
          [
            {
              value: 'Manager',
              label: 'Manager'
            },
            {
              value: 'Trainer',
              label: 'Trainer'
            },
            {
              value: 'Reception',
              label: 'Reception'
            },
            {
              value: 'Staff',
              label: 'Staff'
            }
          ],
          data.role || 'Staff'
        )}

        ${selectField(
          'Status',
          'status',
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
          data.status || 'active'
        )}

      </div>

      <div class="permission-box">

        <h4>Permissions</h4>

        <div class="check-grid">

          ${permissionList.map(p => `
            <label class="check">
              <input
                type="checkbox"
                name="permission"
                value="${p}"
                ${
                  data.permissions?.includes(p)
                    ? 'checked'
                    : ''
                }
              >
              ${esc(
                p.charAt(0).toUpperCase() +
                p.slice(1)
              )}
            </label>
          `).join('')}

        </div>

      </div>
    `,

    async back => {

      const fd =
        new FormData(
          back.querySelector('.modal')
        );

      const permissions =
        [
          ...back.querySelectorAll(
            'input[name="permission"]:checked'
          )
        ].map(
          input => input.value
        );

      const payload = {
        name:
          fd.get('name')?.trim(),
        phone:
          fd.get('phone')?.trim(),
        role:
          fd.get('role'),
        status:
          fd.get('status'),
        permissions,
        updatedAt:
          serverTimestamp()
      };

      if (!payload.name)
        throw new Error(
          'Staff name is required.'
        );

      if (data.id) {

        await updateDoc(
          ref('staff', data.id),
          payload
        );

      } else {

        payload.createdAt =
          serverTimestamp();

        await addDoc(
          col('staff'),
          payload
        );
      }
    }
  );
}

/* =========================
   REPORTS
========================= */

async function reportsPage() {

  const [
    payments,
    expenses,
    members,
    attendance
  ] = await Promise.all([
    rows('payments'),
    rows('expenses'),
    rows('members'),
    rows('attendance')
  ]);

  const month =
    dateISO().slice(0, 7);

  const revenue =
    payments
      .filter(
        p =>
          String(
            p.date || ''
          ).startsWith(month)
      )
      .reduce(
        (s, p) =>
          s + Number(p.amount || 0),
        0
      );

  const expense =
    expenses
      .filter(
        e =>
          String(
            e.date || ''
          ).startsWith(month)
      )
      .reduce(
        (s, e) =>
          s + Number(e.amount || 0),
        0
      );

  const monthAttendance =
    attendance.filter(
      a =>
        String(
          a.date || ''
        ).startsWith(month)
    ).length;

  document.querySelector('#content')
    .innerHTML = `

      <div class="head">
        <div>
          <h2>Reports</h2>
          <div class="muted">
            Business snapshot for
            ${esc(month)}
          </div>
        </div>
      </div>

      <div class="report-grid">

        ${metric(
          'Total Members',
          members.length,
          '◉'
        )}

        ${metric(
          'Monthly Revenue',
          fmtMoney(revenue),
          '↗'
        )}

        ${metric(
          'Monthly Expenses',
          fmtMoney(expense),
          '↘'
        )}

        ${metric(
          'Net Result',
          fmtMoney(
            revenue - expense
          ),
          '₹'
        )}

        ${metric(
          'Monthly Attendance',
          monthAttendance,
          '✓'
        )}

      </div>

      <div class="fd-panel report-panel">

        <div class="panel-head">
          <div>
            <h3>Financial summary</h3>
            <span class="muted">
              Current month
            </span>
          </div>
        </div>

        <div class="summary-list">

          <div>
            <span>Revenue</span>
            <strong>
              ${fmtMoney(revenue)}
            </strong>
          </div>

          <div>
            <span>Expenses</span>
            <strong>
              ${fmtMoney(expense)}
            </strong>
          </div>

          <div>
            <span>Net</span>
            <strong>
              ${fmtMoney(
                revenue - expense
              )}
            </strong>
          </div>

          <div>
            <span>Members</span>
            <strong>
              ${members.length}
            </strong>
          </div>

          <div>
            <span>Attendance</span>
            <strong>
              ${monthAttendance}
            </strong>
          </div>

        </div>

      </div>
    `;
}

/* =========================
   SETTINGS
========================= */

async function settingsPage() {

  document.querySelector('#content')
    .innerHTML = `

      <div class="head">

        <div>
          <h2>Settings</h2>
          <div class="muted">
            Manage your gym workspace.
          </div>
        </div>

      </div>

      <div class="settings-grid">

        <div class="fd-panel">

          <div class="panel-head">
            <div>
              <h3>Gym profile</h3>
              <span class="muted">
                Basic business information
              </span>
            </div>
          </div>

          <form id="gymSettings">

            ${field(
              'Gym Name',
              'name',
              'text',
              gym?.name || '',
              'Gym name',
              true
            )}

            ${field(
              'Phone',
              'phone',
              'tel',
              gym?.phone || '',
              'Business phone'
            )}

            ${field(
              'Email',
              'email',
              'email',
              gym?.email || '',
              'Business email'
            )}

            ${field(
              'Address',
              'address',
              'text',
              gym?.address || '',
              'Gym address'
            )}

            <button
              class="primary"
              type="submit"
            >
              Save Changes
            </button>

          </form>

        </div
