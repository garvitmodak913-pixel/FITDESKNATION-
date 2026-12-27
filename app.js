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
let gym = null;
let gymId = null;
let current = 'dashboard';
let unlocked = false;

const OWNER_NAV = [
  ['dashboard','Dashboard'],
  ['members','Members'],
  ['attendance','Attendance'],
  ['memberships','Memberships'],
  ['payments','Payments'],
  ['expenses','Expenses'],
  ['enquiries','Enquiries'],
  ['staff','Staff'],
  ['reports','Reports'],
  ['settings','Settings']
];

const ADMIN_NAV = [
  ['admin-overview','Overview'],
  ['admin-gyms','Gyms'],
  ['admin-subscriptions','Subscriptions'],
  ['admin-payments','Platform Payments'],
  ['admin-logs','Logs'],
  ['admin-settings','Settings']
];

const esc = v => String(v ?? '')
  .replaceAll('&','&amp;')
  .replaceAll('<','&lt;')
  .replaceAll('>','&gt;')
  .replaceAll('"','&quot;')
  .replaceAll("'","&#039;");

const money = v => '₹' + Number(v || 0).toLocaleString('en-IN');

function today() {
  return new Date().toISOString().slice(0,10);
}

function dateText(v) {
  if (!v) return '—';
  try {
    if (v?.toDate) v = v.toDate();
    return new Date(v).toLocaleDateString('en-IN',{
      day:'2-digit',month:'short',year:'numeric'
    });
  } catch {
    return String(v);
  }
}

function col(name) {
  return collection(db,'gyms',gymId,name);
}

function ref(name,id) {
  return doc(db,'gyms',gymId,name,id);
}

async function rows(name) {
  const s = await getDocs(col(name));
  return s.docs.map(x => ({id:x.id,...x.data()}));
}

function monthsFrom(date,n) {
  const d = new Date(date + 'T00:00:00');
  d.setMonth(d.getMonth()+Number(n||0));
  return d.toISOString().slice(0,10);
}

function daysLeft(date) {
  if (!date) return 0;
  const d = new Date(date);
  const t = new Date();
  t.setHours(0,0,0,0);
  d.setHours(0,0,0,0);
  return Math.ceil((d-t)/86400000);
}

async function hashPin(pin) {
  const data = new TextEncoder().encode(String(pin));
  const hash = await crypto.subtle.digest('SHA-256',data);
  return [...new Uint8Array(hash)]
    .map(x=>x.toString(16).padStart(2,'0')).join('');
}

function field(label,name,value='',type='text',required=false) {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <input
        name="${esc(name)}"
        type="${esc(type)}"
        value="${esc(value)}"
        ${required?'required':''}
      >
    </label>
  `;
}

function selectField(label,name,options,value='') {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <select name="${esc(name)}">
        ${options.map(x=>`
          <option value="${esc(x)}" ${x===value?'selected':''}>
            ${esc(x)}
          </option>
        `).join('')}
      </select>
    </label>
  `;
}

function authCard(title,text,body) {
  return `
    <div class="login-page">
      <div class="login-card">
        <div class="login-logo">F</div>
        <div class="login-brand">
          <strong>FITDESK</strong>
          <span>Professional Gym Management</span>
        </div>
        <h1>${esc(title)}</h1>
        <p class="login-copy">${esc(text)}</p>
        ${body}
      </div>
    </div>
  `;
}

/* =========================
   LOGIN
========================= */

async function loginScreen() {
  app.innerHTML = authCard(
    'Run your gym smarter.',
    'Manage members, attendance, memberships, payments and expenses from one professional dashboard.',
    `
      <button class="google-btn" id="googleLogin">
        <span>G</span> Continue with Google
      </button>
      <div class="login-note">
        Secure authentication powered by Firebase.
      </div>
    `
  );

  document.getElementById('googleLogin').onclick = async e => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Signing in...';

    try {
      await signInWithPopup(auth,provider);
    } catch(err) {
      alert(err?.message || 'Google sign-in failed.');
      e.currentTarget.disabled = false;
      e.currentTarget.innerHTML = '<span>G</span> Continue with Google';
    }
  };
}

/* =========================
   PIN
========================= */

async function pinSetup() {
  app.innerHTML = authCard(
    'Create your PIN',
    'Create a 6-digit PIN for your FITDESK account.',
    `
      <form id="pinForm" class="pin-form">
        <input class="pin-input" name="pin" type="password"
          inputmode="numeric" maxlength="6"
          placeholder="••••••" required>
        <input class="pin-input" name="confirm" type="password"
          inputmode="numeric" maxlength="6"
          placeholder="Confirm PIN" required>
        <button class="primary-btn" style="width:100%">
          Continue
        </button>
      </form>
    `
  );

  document.getElementById('pinForm').onsubmit = async e => {
    e.preventDefault();

    const d = Object.fromEntries(new FormData(e.target));

    if (!/^\d{6}$/.test(d.pin))
      return alert('PIN must be exactly 6 digits.');

    if (d.pin !== d.confirm)
      return alert('PINs do not match.');

    const pinHash = await hashPin(d.pin);

    await updateDoc(doc(db,'users',user.uid),{
      pinHash,
      pinSetAt:serverTimestamp()
    });

    userDoc.pinHash = pinHash;
    unlocked = true;
    await load();
  };
}

async function pinLogin(admin=false) {
  app.innerHTML = authCard(
    admin ? 'Super Admin' : 'Welcome back',
    'Enter your 6-digit PIN to continue.',
    `
      <form id="pinForm" class="pin-form">
        <input class="pin-input" name="pin" type="password"
          inputmode="numeric" maxlength="6"
          placeholder="••••••" required>
        <button class="primary-btn" style="width:100%">
          Unlock FITDESK
        </button>
        <button type="button" class="text-btn"
          id="otherAccount" style="width:100%;margin-top:10px">
          Use another Google account
        </button>
      </form>
    `
  );

  document.getElementById('pinForm').onsubmit = async e => {
    e.preventDefault();

    const pin = String(
      new FormData(e.target).get('pin') || ''
    );

    if (!/^\d{6}$/.test(pin))
      return alert('Enter your 6-digit PIN.');

    const entered = await hashPin(pin);
    const expected = admin
      ? await hashPin('070809')
      : userDoc?.pinHash;

    if (!expected || entered !== expected)
      return alert('Incorrect PIN.');

    unlocked = true;
    await load();
  };

  document.getElementById('otherAccount').onclick =
    () => signOut(auth);
}

/* =========================
   GYM SETUP
========================= */

async function gymSetup() {
  app.innerHTML = authCard(
    'Set up your gym',
    'Add your gym details to start the 7-day FITDESK demo.',
    `
      <form id="gymForm" class="formgrid">
        ${field('Gym name','name','', 'text',true)}
        ${field('Phone','phone','', 'tel',true)}
        ${field('Email','email',user?.email||'','email')}
        ${field('Address','address')}
        <div style="grid-column:1/-1">
          <button class="primary-btn" style="width:100%">
            Create Gym & Continue
          </button>
        </div>
      </form>
    `
  );

  document.getElementById('gymForm').onsubmit = async e => {
    e.preventDefault();

    const d = Object.fromEntries(new FormData(e.target));

    if (!d.name?.trim())
      return alert('Enter gym name.');

    if (!d.phone?.trim())
      return alert('Enter gym phone number.');

    const r = doc(collection(db,'gyms'));

    await setDoc(r,{
      ownerId:user.uid,
      ownerEmail:user.email||'',
      name:d.name.trim(),
      phone:d.phone.trim(),
      email:d.email?.trim()||'',
      address:d.address?.trim()||'',
      status:'demo',
      subscriptionStatus:'demo',
      demoStartedAt:serverTimestamp(),
      createdAt:serverTimestamp()
    });

    await updateDoc(doc(db,'users',user.uid),{
      gymId:r.id
    });

    gymId = r.id;
    gym = {
      id:r.id,
      name:d.name.trim(),
      phone:d.phone.trim(),
      email:d.email?.trim()||'',
      address:d.address?.trim()||'',
      status:'demo',
      subscriptionStatus:'demo',
      demoStartedAt:new Date()
    };

    userDoc.gymId = r.id;
    unlocked = true;

    await load();
  };
}

/* =========================
   WORKSPACE
========================= */

async function workspace() {
  const ur = doc(db,'users',user.uid);
  const snap = await getDoc(ur);

  const adminEmail =
    String(user.email||'').toLowerCase() ===
    'garvitmodak913@gmail.com';

  if (!snap.exists()) {
    userDoc = {
      uid:user.uid,
      name:user.displayName||'Gym Owner',
      email:user.email||'',
      role:adminEmail?'superAdmin':'owner',
      createdAt:serverTimestamp()
    };

    await setDoc(ur,userDoc);
  } else {
    userDoc = {
      id:snap.id,
      ...snap.data()
    };

    if (adminEmail && userDoc.role !== 'superAdmin') {
      await updateDoc(ur,{role:'superAdmin'});
      userDoc.role='superAdmin';
    }
  }

  if (userDoc.role === 'superAdmin') {
    gymId=null;
    gym=null;
    return;
  }

  gymId=userDoc.gymId||null;

  if (!gymId) {
    gym=null;
    return;
  }

  const gs=await getDoc(doc(db,'gyms',gymId));

  gym=gs.exists()
    ? {id:gs.id,...gs.data()}
    : null;
}

function demoExpired() {
  if (!gym) return false;

  if (
    gym.subscriptionStatus==='active' ||
    gym.status==='active'
  ) return false;

  if (gym.subscriptionStatus==='expired')
    return true;

  if (gym.status!=='demo')
    return false;

  const start =
    gym.demoStartedAt?.toDate
      ? gym.demoStartedAt.toDate()
      : new Date(gym.demoStartedAt||Date.now());

  return Date.now()-start.getTime() >= 7*86400000;
}

function demoBanner() {
  if (!gym || gym.status!=='demo') return '';

  const start =
    gym.demoStartedAt?.toDate
      ? gym.demoStartedAt.toDate()
      : new Date(gym.demoStartedAt||Date.now());

  const used=Math.floor(
    (Date.now()-start.getTime())/86400000
  );

  const left=Math.max(0,7-used);

  return `
    <div class="demo-banner">
      <div>
        <strong>FITDESK Demo</strong>
        <span>${left} day${left===1?'':'s'} remaining</span>
      </div>
      <span>Activate before your demo ends</span>
    </div>
  `;
}

async function subscriptionLock() {
  app.innerHTML = authCard(
    'Demo ended',
    'Your 7-day FITDESK demo has ended.',
    `
      <div class="fd-panel" style="margin-top:18px">
        <div class="summary-list">
          <div>
            <span>Gym</span>
            <strong>${esc(gym?.name||'Your Gym')}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>Demo expired</strong>
          </div>
        </div>

        <button class="primary-btn"
          id="activate"
          style="width:100%;margin-top:18px">
          Contact FITDESK to Activate
        </button>
      </div>

      <button class="text-btn"
        id="logout"
        style="width:100%;margin-top:12px">
        Sign out
      </button>
    `
  );

  document.getElementById('activate').onclick=()=>{
    alert('FITDESK activation/payment flow will be connected here.');
  };

  document.getElementById('logout').onclick=()=>signOut(auth);
}

/* =========================
   SHELL
========================= */

function icon(id) {
  return {
    dashboard:'⌂',
    members:'◉',
    attendance:'✓',
    memberships:'◫',
    payments:'₹',
    expenses:'↗',
    enquiries:'✉',
    staff:'♙',
    reports:'▥',
    settings:'⚙',
    'admin-overview':'⌂',
    'admin-gyms':'◉',
    'admin-subscriptions':'◫',
    'admin-payments':'₹',
    'admin-logs':'▤',
    'admin-settings':'⚙'
  }[id]||'•';
}

function shell(content,title) {
  const admin=userDoc?.role==='superAdmin';
  const nav=admin?ADMIN_NAV:OWNER_NAV;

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
          ${nav.map(x=>`
            <button class="nav-item ${current===x[0]?'active':''}"
              data-nav="${x[0]}">
              <span>${icon(x[0])}</span>
              <b>${esc(x[1])}</b>
            </button>
          `).join('')}
        </div>

        <div class="side-bottom">
          <div class="user-mini">
            <div class="avatar">
              ${esc((user?.displayName||user?.email||'U')[0].toUpperCase())}
            </div>
            <div>
              <strong>${esc(user?.displayName||'User')}</strong>
              <span>${esc(user?.email||'')}</span>
            </div>
          </div>

          <button class="logout-btn" id="logoutBtn">
            Sign out
          </button>
        </div>
      </aside>

      <main class="main">
        <header class="top">
          <div>
            <div class="eyebrow">
              ${esc(gym?.name||'FITDESK')}
            </div>
            <h1>${esc(title)}</h1>
          </div>

          <div class="top-right">
            <span class="date-chip">${dateText(today())}</span>
            <button class="top-avatar">
              ${esc((user?.displayName||user?.email||'U')[0].toUpperCase())}
            </button>
          </div>
        </header>

        ${content}
      </main>
    </div>
  `;
}

function empty(text) {
  return `<div class="empty-state">${esc(text)}</div>`;
}

function pageHead(title,sub,button='',id='') {
  return `
    <section class="page-head">
      <div>
        <h2>${esc(title)}</h2>
        <p>${esc(sub)}</p>
      </div>
      ${button?`
        <button class="primary-btn" id="${id}">
          ${esc(button)}
        </button>
      `:''}
    </section>
  `;
}

function modal(title,body,id) {
  return `
    <div class="modalback" id="${id}">
      <div class="modal">
        <div class="modal-head">
          <div>
            <h3>${esc(title)}</h3>
            <p>Enter the details below.</p>
          </div>
          <button class="icon-btn" data-close="${id}">×</button>
        </div>

        <form id="${id}Form">
          ${body}

          <div class="modal-actions">
            <button type="button"
              class="secondary-btn"
              data-close="${id}">
              Cancel
            </button>
            <button class="primary-btn">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

/* =========================
   DASHBOARD
========================= */

async function dashboard() {
  const [m,ms,p,e,a,q]=await Promise.all([
    rows('members'),
    rows('memberships'),
    rows('payments'),
    rows('expenses'),
    rows('attendance'),
    rows('enquiries')
  ]);

  const month=today().slice(0,7);

  const active=m.filter(x=>
    String(x.status||'active').toLowerCase()==='active'
  ).length;

  const activeMs=ms.filter(x=>
    x.status==='active' && daysLeft(x.endDate)>=0
  ).length;

  const attendance=a.filter(x=>x.date===today()).length;

  const revenue=p
    .filter(x=>String(x.date||'').startsWith(month))
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const expense=e
    .filter(x=>String(x.date||'').startsWith(month))
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const pending=ms.reduce(
    (s,x)=>s+Number(x.pendingAmount||0),0
  );

  return shell(`
    ${demoBanner()}

    <section class="fd-hero">
      <div>
        <span class="eyebrow">WELCOME</span>
        <h2>${esc((user?.displayName||'Owner').split(' ')[0])} 👋</h2>
        <p>
          Here's what's happening at
          ${esc(gym?.name||'your gym')} today.
        </p>
      </div>

      <div class="hero-actions">
        <button class="primary-btn" data-nav="members">
          + Add Member
        </button>
        <button class="secondary-btn" data-nav="attendance">
          Mark Attendance
        </button>
      </div>
    </section>

    <section class="fd-stats">
      <div class="metric">
        <div class="metric-label">Active Members</div>
        <div class="metric-value">${active}</div>
        <div class="metric-sub">${m.length} total</div>
      </div>

      <div class="metric">
        <div class="metric-label">Memberships</div>
        <div class="metric-value">${activeMs}</div>
        <div class="metric-sub">Active</div>
      </div>

      <div class="metric">
        <div class="metric-label">Today's Attendance</div>
        <div class="metric-value">${attendance}</div>
        <div class="metric-sub">${today()}</div>
      </div>

      <div class="metric">
        <div class="metric-label">Revenue</div>
        <div class="metric-value">${money(revenue)}</div>
        <div class="metric-sub">This month</div>
      </div>

      <div class="metric">
        <div class="metric-label">Expenses</div>
        <div class="metric-value">${money(expense)}</div>
        <div class="metric-sub">This month</div>
      </div>

      <div class="metric">
        <div class="metric-label">Pending Fees</div>
        <div class="metric-value">${money(pending)}</div>
        <div class="metric-sub">Outstanding</div>
      </div>
    </section>

    <section class="fd-grid-two">

      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Financial Overview</h3>
            <p>This month's performance</p>
          </div>
        </div>

        <div class="fd-revenue">
          <div>
            <span>Revenue</span>
            <strong>${money(revenue)}</strong>
          </div>
          <div>
            <span>Expenses</span>
            <strong>${money(expense)}</strong>
          </div>
          <div>
            <span>Net</span>
            <strong>${money(revenue-expense)}</strong>
          </div>
        </div>
      </div>

      <div class="fd-panel">
        <div class="panel-head">
          <div>
            <h3>Quick Actions</h3>
            <p>Common tasks</p>
          </div>
        </div>

        <div class="quick-grid">
          <button data-nav="members">Add Member</button>
          <button data-nav="attendance">Attendance</button>
          <button data-nav="payments">Payment</button>
          <button data-nav="enquiries">Enquiry</button>
        </div>
      </div>

    </section>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Memberships Expiring</h3>
          <p>Next 7 days</p>
        </div>
      </div>

      ${
        ms.filter(x=>daysLeft(x.endDate)>=0&&daysLeft(x.endDate)<=7).length
        ? `
          <div class="mini-list">
            ${ms
              .filter(x=>daysLeft(x.endDate)>=0&&daysLeft(x.endDate)<=7)
              .slice(0,8)
              .map(x=>`
                <div class="mini-row">
                  <div>
                    <strong>${esc(x.memberName)}</strong>
                    <span>${esc(x.plan||'Membership')}</span>
                  </div>
                  <div>
                    <strong>${daysLeft(x.endDate)} days</strong>
                    <small>${dateText(x.endDate)}</small>
                  </div>
                </div>
              `).join('')}
          </div>
        `
        : empty('No memberships expiring soon.')
      }
    </section>
  `,'Dashboard');
}

/* =========================
   MEMBERS
========================= */

async function membersPage() {
  const data=await rows('members');

  return shell(`
    ${pageHead('Members','Manage your gym members.','+ Add Member','addBtn')}

    <div class="fd-panel">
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
              data.length
              ? data.map(x=>`
                <tr>
                  <td>
                    <strong>${esc(x.name)}</strong>
                    <small>${esc(x.email||'')}</small>
                  </td>
                  <td>${esc(x.phone||'—')}</td>
                  <td>${dateText(x.joinDate)}</td>
                  <td>${esc(x.status||'active')}</td>
                  <td>
                    <button class="icon-btn"
                      data-edit-member="${x.id}">
                      Edit
                    </button>
                    <button class="icon-btn"
                      data-delete-member="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="5">${empty('No members yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Members');
}

function memberModal(item={}) {
  return modal(
    item.id?'Edit Member':'Add Member',
    `
      ${field('Name','name',item.name||'','text',true)}
      ${field('Phone','phone',item.phone||'','tel',true)}
      ${field('Email','email',item.email||'','email')}
      ${field('Join Date','joinDate',item.joinDate||today(),'date')}
      ${selectField('Status','status',['active','inactive'],item.status||'active')}
    `,
    'memberModal'
  );
}

/* =========================
   ATTENDANCE
========================= */

async function attendancePage() {
  const data=await rows('attendance');

  return shell(`
    ${pageHead(
      'Attendance',
      'Track daily member check-ins.',
      '+ Mark Attendance',
      'attendanceBtn'
    )}

    <div class="fd-panel">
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
              data.length
              ? data.slice().reverse().map(x=>`
                <tr>
                  <td><strong>${esc(x.memberName)}</strong></td>
                  <td>${dateText(x.date)}</td>
                  <td>${esc(x.time||'')}</td>
                  <td>${esc(x.status||'Present')}</td>
                </tr>
              `).join('')
              : `<tr><td colspan="4">${empty('No attendance records.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Attendance');
}

function attendanceModal(members) {
  return modal(
    'Mark Attendance',
    `
      ${selectField(
        'Member',
        'memberId',
        members.map(x=>({value:x.id,label:x.name}))
      )}
      ${field('Date','date',today(),'date',true)}
      ${field('Time','time',
        new Date().toLocaleTimeString('en-IN',{
          hour:'2-digit',minute:'2-digit',hour12:false
        }),
        'time'
      )}
      ${selectField('Status','status',['Present','Absent'],'Present')}
    `,
    'attendanceModal'
  );
}

/* =========================
   MEMBERSHIPS
========================= */

async function membershipsPage() {
  const data=await rows('memberships');

  return shell(`
    ${pageHead(
      'Memberships',
      'Manage plans and expiry dates.',
      '+ Add Membership',
      'membershipBtn'
    )}

    <div class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Plan</th>
              <th>Start</th>
              <th>End</th>
              <th>Amount</th>
              <th>Pending</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${
              data.length
              ? data.map(x=>`
                <tr>
                  <td><strong>${esc(x.memberName)}</strong></td>
                  <td>${esc(x.plan||'')}</td>
                  <td>${dateText(x.startDate)}</td>
                  <td>${dateText(x.endDate)}</td>
                  <td>${money(x.amount)}</td>
                  <td>${money(x.pendingAmount)}</td>
                  <td>
                    <button class="icon-btn"
                      data-edit-membership="${x.id}">
                      Edit
                    </button>
                    <button class="icon-btn"
                      data-delete-membership="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="7">${empty('No memberships yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Memberships');
}

function membershipModal(item={},members=[]) {
  return modal(
    item.id?'Edit Membership':'Add Membership',
    `
      ${selectField(
        'Member',
        'memberId',
        members.map(x=>({value:x.id,label:x.name})),
        item.memberId||''
      )}

      ${field('Plan','plan',item.plan||'Monthly','text',true)}
      ${field('Start Date','startDate',item.startDate||today(),'date',true)}
      ${field('Duration (months)','duration',item.duration||1,'number',true)}
      ${field('Amount','amount',item.amount||0,'number',true)}
      ${field('Paid Amount','paidAmount',item.paidAmount||0,'number')}
      ${selectField(
        'Status',
        'status',
        ['active','expired','cancelled'],
        item.status||'active'
      )}
    `,
    'membershipModal'
  );
}

/* =========================
   PAYMENTS
========================= */

async function paymentsPage() {
  const data=await rows('payments');

  return shell(`
    ${pageHead(
      'Payments',
      'Record and track member payments.',
      '+ Record Payment',
      'paymentBtn'
    )}

    <div class="fd-panel">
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
              data.length
              ? data.slice().reverse().map(x=>`
                <tr>
                  <td>${esc(x.memberName)}</td>
                  <td><strong>${money(x.amount)}</strong></td>
                  <td>${dateText(x.date)}</td>
                  <td>${esc(x.mode||'')}</td>
                  <td>${esc(x.note||'')}</td>
                  <td>
                    <button class="icon-btn"
                      data-delete-payment="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="6">${empty('No payments yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Payments');
}

function paymentModal(members) {
  return modal(
    'Record Payment',
    `
      ${selectField(
        'Member',
        'memberId',
        members.map(x=>({value:x.id,label:x.name}))
      )}
      ${field('Amount','amount','','number',true)}
      ${field('Date','date',today(),'date',true)}
      ${selectField(
        'Payment Mode',
        'mode',
        ['Cash','UPI','Bank Transfer','Card','Other'],
        'Cash'
      )}
      ${field('Note','note')}
    `,
    'paymentModal'
  );
}

/* =========================
   EXPENSES
========================= */

async function expensesPage() {
  const data=await rows('expenses');

  return shell(`
    ${pageHead(
      'Expenses',
      'Track your gym operating expenses.',
      '+ Add Expense',
      'expenseBtn'
    )}

    <div class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Title</th>
              <th>Category</th>
              <th>Amount</th>
              <th>Date</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${
              data.length
              ? data.slice().reverse().map(x=>`
                <tr>
                  <td>${esc(x.title)}</td>
                  <td>${esc(x.category||'')}</td>
                  <td><strong>${money(x.amount)}</strong></td>
                  <td>${dateText(x.date)}</td>
                  <td>
                    <button class="icon-btn"
                      data-delete-expense="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="5">${empty('No expenses yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Expenses');
}

function expenseModal() {
  return modal(
    'Add Expense',
    `
      ${field('Title','title','', 'text',true)}
      ${field('Category','category','', 'text',true)}
      ${field('Amount','amount','', 'number',true)}
      ${field('Date','date',today(),'date',true)}
      ${field('Note','note')}
    `,
    'expenseModal'
  );
}

/* =========================
   ENQUIRIES
========================= */

async function enquiriesPage() {
  const data=await rows('enquiries');

  return shell(`
    ${pageHead(
      'Enquiries',
      'Manage potential members and follow-ups.',
      '+ New Enquiry',
      'enquiryBtn'
    )}

    <div class="fd-panel">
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
              data.length
              ? data.slice().reverse().map(x=>`
                <tr>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td>${esc(x.phone||'')}</td>
                  <td>${esc(x.source||'')}</td>
                  <td>${dateText(x.date)}</td>
                  <td>${esc(x.status||'New')}</td>
                  <td>
                    <button class="icon-btn"
                      data-edit-enquiry="${x.id}">
                      Edit
                    </button>
                    <button class="icon-btn"
                      data-delete-enquiry="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="6">${empty('No enquiries yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Enquiries');
}

function enquiryModal(item={}) {
  return modal(
    item.id?'Edit Enquiry':'New Enquiry',
    `
      ${field('Name','name',item.name||'','text',true)}
      ${field('Phone','phone',item.phone||'','tel',true)}
      ${field('Source','source',item.source||'Instagram')}
      ${field('Date','date',item.date||today(),'date')}
      ${selectField(
        'Status',
        'status',
        ['New','Follow-up','Converted','Lost'],
        item.status||'New'
      )}
      ${field('Notes','notes',item.notes||'')}
    `,
    'enquiryModal'
  );
}

/* =========================
   STAFF
========================= */

async function staffPage() {
  const data=await rows('staff');

  return shell(`
    ${pageHead(
      'Staff',
      'Manage your gym team.',
      '+ Add Staff',
      'staffBtn'
    )}

    <div class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>Role</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${
              data.length
              ? data.map(x=>`
                <tr>
                  <td><strong>${esc(x.name)}</strong></td>
                  <td>${esc(x.phone||'')}</td>
                  <td>${esc(x.role||'Staff')}</td>
                  <td>${esc(x.status||'active')}</td>
                  <td>
                    <button class="icon-btn"
                      data-edit-staff="${x.id}">
                      Edit
                    </button>
                    <button class="icon-btn"
                      data-delete-staff="${x.id}">
                      Delete
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="5">${empty('No staff added.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Staff');
}

function staffModal(item={}) {
  return modal(
    item.id?'Edit Staff':'Add Staff',
    `
      ${field('Name','name',item.name||'','text',true)}
      ${field('Phone','phone',item.phone||'','tel')}
      ${field('Role','role',item.role||'Trainer')}
      ${selectField(
        'Status',
        'status',
        ['active','inactive'],
        item.status||'active'
      )}

      <div style="grid-column:1/-1">
        <p style="margin:0 0 10px;font-weight:600">
          Permissions
        </p>

        ${[
          'members',
          'attendance',
          'memberships',
          'payments',
          'expenses',
          'enquiries'
        ].map(x=>`
          <label style="display:block;margin:8px 0">
            <input type="checkbox"
              name="permission_${x}"
              ${item.permissions?.[x]?'checked':''}>
            ${esc(x)}
          </label>
        `).join('')}
      </div>
    `,
    'staffModal'
  );
}

/* =========================
   REPORTS
========================= */

async function reportsPage() {
  const [p,e,m,ms]=await Promise.all([
    rows('payments'),
    rows('expenses'),
    rows('members'),
    rows('memberships')
  ]);

  const month=today().slice(0,7);

  const revenue=p
    .filter(x=>String(x.date||'').startsWith(month))
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const expense=e
    .filter(x=>String(x.date||'').startsWith(month))
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const pending=ms.reduce(
    (s,x)=>s+Number(x.pendingAmount||0),0
  );

  return shell(`
    ${pageHead(
      'Reports',
      'Monthly business overview.'
    )}

    <section class="fd-stats">
      <div class="metric">
        <div class="metric-label">Revenue</div>
        <div class="metric-value">${money(revenue)}</div>
        <div class="metric-sub">Current month</div>
      </div>

      <div class="metric">
        <div class="metric-label">Expenses</div>
        <div class="metric-value">${money(expense)}</div>
        <div class="metric-sub">Current month</div>
      </div>

      <div class="metric">
        <div class="metric-label">Net</div>
        <div class="metric-value">${money(revenue-expense)}</div>
        <div class="metric-sub">Revenue minus expenses</div>
      </div>

      <div class="metric">
        <div class="metric-label">Pending Fees</div>
        <div class="metric-value">${money(pending)}</div>
        <div class="metric-sub">Outstanding</div>
      </div>
    </section>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Business Snapshot</h3>
          <p>Current gym data</p>
        </div>
      </div>

      <div class="summary-list">
        <div><span>Total Members</span><strong>${m.length}</strong></div>
        <div><span>Total Memberships</span><strong>${ms.length}</strong></div>
        <div><span>Total Payments</span><strong>${p.length}</strong></div>
        <div><span>Total Expenses</span><strong>${e.length}</strong></div>
      </div>
    </section>
  `,'Reports');
}

/* =========================
   SETTINGS
========================= */

async function settingsPage() {
  return shell(`
    ${pageHead(
      'Settings',
      'Manage your gym profile.'
    )}

    <section class="fd-panel">
      <form id="settingsForm" class="formgrid">
        ${field('Gym Name','name',gym?.name||'','text',true)}
        ${field('Phone','phone',gym?.phone||'','tel')}
        ${field('Email','email',gym?.email||'','email')}
        ${field('Address','address',gym?.address||'')}

        <div style="grid-column:1/-1">
          <button class="primary-btn">
            Save Changes
          </button>
        </div>
      </form>
    </section>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Account</h3>
          <p>${esc(user?.email||'')}</p>
        </div>
      </div>

      <button class="secondary-btn" id="settingsLogout">
        Sign out
      </button>
    </section>
  `,'Settings');
}

/* =========================
   ADMIN
========================= */

async function adminOverview() {
  const gs=await getDocs(collection(db,'gyms'));
  const gyms=gs.docs.map(x=>({id:x.id,...x.data()}));

  const active=gyms.filter(x=>
    x.subscriptionStatus==='active'
  ).length;

  const demo=gyms.filter(x=>
    x.subscriptionStatus==='demo'
  ).length;

  const expired=gyms.filter(x=>
    x.subscriptionStatus==='expired'
  ).length;

  return shell(`
    <section class="fd-hero">
      <div>
        <span class="eyebrow">SUPER ADMIN</span>
        <h2>FITDESK Control Center</h2>
        <p>Manage gyms, subscriptions and the FITDESK platform.</p>
      </div>
    </section>

    <section class="fd-stats">
      <div class="metric">
        <div class="metric-label">Total Gyms</div>
        <div class="metric-value">${gyms.length}</div>
        <div class="metric-sub">Registered</div>
      </div>

      <div class="metric">
        <div class="metric-label">Active</div>
        <div class="metric-value">${active}</div>
        <div class="metric-sub">Subscriptions</div>
      </div>

      <div class="metric">
        <div class="metric-label">Demo</div>
        <div class="metric-value">${demo}</div>
        <div class="metric-sub">Trial gyms</div>
      </div>

      <div class="metric">
        <div class="metric-label">Expired</div>
        <div class="metric-value">${expired}</div>
        <div class="metric-sub">Need activation</div>
      </div>
    </section>

    <section class="fd-panel">
      <div class="panel-head">
        <div>
          <h3>Admin Access</h3>
          <p>${esc(user?.email||'')}</p>
        </div>
      </div>

      <div class="summary-list">
        <div>
          <span>Role</span>
          <strong>Super Admin</strong>
        </div>
        <div>
          <span>Authentication</span>
          <strong>Google + Admin PIN</strong>
        </div>
      </div>
    </section>
  `,'Overview');
}

async function adminGyms() {
  const s=await getDocs(collection(db,'gyms'));
  const gyms=s.docs.map(x=>({id:x.id,...x.data()}));

  return shell(`
    ${pageHead(
      'Gyms',
      'All FITDESK customer gyms.'
    )}

    <div class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gym</th>
              <th>Owner</th>
              <th>Phone</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>

          <tbody>
            ${
              gyms.length
              ? gyms.map(x=>`
                <tr>
                  <td><strong>${esc(x.name||'—')}</strong></td>
                  <td>${esc(x.ownerEmail||'—')}</td>
                  <td>${esc(x.phone||'—')}</td>
                  <td>${esc(x.subscriptionStatus||x.status||'—')}</td>
                  <td>
                    <button class="icon-btn"
                      data-admin-gym="${x.id}">
                      Manage
                    </button>
                  </td>
                </tr>
              `).join('')
              : `<tr><td colspan="5">${empty('No gyms yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Gyms');
}

async function adminSubscriptions() {
  const s=await getDocs(collection(db,'gyms'));
  const gyms=s.docs.map(x=>({id:x.id,...x.data()}));

  return shell(`
    ${pageHead(
      'Subscriptions',
      'Manage FITDESK demo and active subscriptions.'
    )}

    <div class="fd-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gym</th>
              <th>Plan</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>

          <tbody>
            ${
              gyms.map(x=>`
                <tr>
                  <td><strong>${esc(x.name||'—')}</strong></td>
                  <td>FITDESK</td>
                  <td>${esc(x.subscriptionStatus||x.status||'demo')}</td>
                  <td>
                    <button class="icon-btn"
                      data-admin-gym="${x.id}">
                      Change
                    </button>
                  </td>
                </tr>
              `).join('')
              || `<tr><td colspan="4">${empty('No subscriptions.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `,'Subscriptions');
}

async function adminPayments() {
  return shell(`
    ${pageHead(
      'Platform Payments',
      'FITDESK subscription payment management.'
    )}

    <section class="fd-panel">
      ${empty(
        'Razorpay/payment verification will be connected here. No fake payment records are shown.'
      )}
    </section>
  `,'Platform Payments');
}

async function adminLogs() {
  let logs=[];

  try {
    const s=await getDocs(collection(db,'logs'));
    logs=s.docs.map(x=>({id:x.id,...x.data()}));
  } catch {}

  return shell(`
    ${pageHead(
      'Platform Logs',
      'FITDESK administration activity.'
    )}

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
              ? logs.slice().reverse().slice(0,100).map(x=>`
                <tr>
                  <td>${esc(x.action||'—')}</td>
                  <td>${esc(x.userEmail||x.userId||'—')}</td>
                  <td>${esc(x.details||'—')}</td>
                  <td>${dateText(x.createdAt)}</td>
                </tr>
              `).join('')
              : `<tr><td colspan="4">${empty('No logs yet.')}</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </section>
  `,'Logs');
}

async function adminSettings() {
  return shell(`
    ${pageHead(
      'Admin Settings',
      'FITDESK platform configuration.'
    )}

    <section class="fd-panel">
      <div class="summary-list">
        <div>
          <span>Platform</span>
          <strong>FITDESK</strong>
        </div>
        <div>
          <span>Admin</span>
          <strong>${esc(user?.email||'')}</strong>
        </div>
        <div>
          <span>Authentication</span>
          <strong>Firebase Google Auth</strong>
        </div>
        <div>
          <span>Payments</span>
          <strong>Gateway integration pending</strong>
        </div>
      </div>
    </section>
  `,'Settings');
}

/* =========================
   EVENT BINDING
========================= */

function bindCommon() {
  document.querySelectorAll('[data-nav]').forEach(x=>{
    x.onclick=async()=>{
      current=x.dataset.nav;
      await load();
    };
  });

  document.querySelectorAll('[data-close]').forEach(x=>{
    x.onclick=()=>{
      document.getElementById(x.dataset.close)?.remove();
    };
  });

  document.getElementById('logoutBtn')?.addEventListener(
    'click',
    ()=>signOut(auth)
  );
}

async function bindOwner() {

  document.getElementById('addBtn')?.addEventListener(
    'click',
    ()=>{
      document.body.insertAdjacentHTML(
        'beforeend',
        memberModal()
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-edit-member]').forEach(x=>{
    x.onclick=async()=>{
      const s=await getDoc(
        ref('members',x.dataset.editMember)
      );

      if(!s.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        memberModal({
          id:s.id,...s.data()
        })
      );

      bindModal(s.id);
    };
  });

  document.querySelectorAll('[data-delete-member]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this member?')) return;
      await deleteDoc(
        ref('members',x.dataset.deleteMember)
      );
      await load();
    };
  });

  document.getElementById('attendanceBtn')?.addEventListener(
    'click',
    async()=>{
      const members=await rows('members');
      document.body.insertAdjacentHTML(
        'beforeend',
        attendanceModal(members)
      );
      bindModal();
    }
  );

  document.getElementById('membershipBtn')?.addEventListener(
    'click',
    async()=>{
      const members=await rows('members');
      document.body.insertAdjacentHTML(
        'beforeend',
        membershipModal({},members)
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-edit-membership]').forEach(x=>{
    x.onclick=async()=>{
      const s=await getDoc(
        ref('memberships',x.dataset.editMembership)
      );

      if(!s.exists()) return;

      const members=await rows('members');

      document.body.insertAdjacentHTML(
        'beforeend',
        membershipModal({
          id:s.id,...s.data()
        },members)
      );

      bindModal(s.id);
    };
  });

  document.querySelectorAll('[data-delete-membership]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this membership?')) return;
      await deleteDoc(
        ref('memberships',x.dataset.deleteMembership)
      );
      await load();
    };
  });

  document.getElementById('paymentBtn')?.addEventListener(
    'click',
    async()=>{
      const members=await rows('members');
      document.body.insertAdjacentHTML(
        'beforeend',
        paymentModal(members)
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-delete-payment]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this payment?')) return;
      await deleteDoc(
        ref('payments',x.dataset.deletePayment)
      );
      await load();
    };
  });

  document.getElementById('expenseBtn')?.addEventListener(
    'click',
    ()=>{
      document.body.insertAdjacentHTML(
        'beforeend',
        expenseModal()
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-delete-expense]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this expense?')) return;
      await deleteDoc(
        ref('expenses',x.dataset.deleteExpense)
      );
      await load();
    };
  });

  document.getElementById('enquiryBtn')?.addEventListener(
    'click',
    ()=>{
      document.body.insertAdjacentHTML(
        'beforeend',
        enquiryModal()
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-edit-enquiry]').forEach(x=>{
    x.onclick=async()=>{
      const s=await getDoc(
        ref('enquiries',x.dataset.editEnquiry)
      );

      if(!s.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        enquiryModal({
          id:s.id,...s.data()
        })
      );

      bindModal(s.id);
    };
  });

  document.querySelectorAll('[data-delete-enquiry]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this enquiry?')) return;
      await deleteDoc(
        ref('enquiries',x.dataset.deleteEnquiry)
      );
      await load();
    };
  });

  document.getElementById('staffBtn')?.addEventListener(
    'click',
    ()=>{
      document.body.insertAdjacentHTML(
        'beforeend',
        staffModal()
      );
      bindModal();
    }
  );

  document.querySelectorAll('[data-edit-staff]').forEach(x=>{
    x.onclick=async()=>{
      const s=await getDoc(
        ref('staff',x.dataset.editStaff)
      );

      if(!s.exists()) return;

      document.body.insertAdjacentHTML(
        'beforeend',
        staffModal({
          id:s.id,...s.data()
        })
      );

      bindModal(s.id);
    };
  });

  document.querySelectorAll('[data-delete-staff]').forEach(x=>{
    x.onclick=async()=>{
      if(!confirm('Delete this staff member?')) return;
      await deleteDoc(
        ref('staff',x.dataset.deleteStaff)
      );
      await load();
    };
  });

  document.getElementById('settingsForm')?.addEventListener(
    'submit',
    async e=>{
      e.preventDefault();

      const d=Object.fromEntries(
        new FormData(e.target)
      );

      await updateDoc(
        doc(db,'gyms',gymId),
        {
          name:d.name,
          phone:d.phone,
          email:d.email,
          address:d.address,
          updatedAt:serverTimestamp()
        }
      );

      gym={...gym,...d};

      alert('Gym profile saved.');
      await load();
    }
  );

  document.getElementById('settingsLogout')?.addEventListener(
    'click',
    ()=>signOut(auth)
  );
}

function bindModal(editId=null) {

  const form =
    document.querySelector('.modalback:last-of-type form');

  if(!form) return;

  form.onsubmit=async e=>{
    e.preventDefault();

    const d=Object.fromEntries(
      new FormData(form)
    );

    const id=form.closest('.modalback')?.id;

    if(id==='memberModal') {

      const data={
        ...d,
        updatedAt:serverTimestamp()
      };

      if(editId)
        await updateDoc(ref('members',editId),data);
      else
        await addDoc(col('members'),{
          ...data,
          createdAt:serverTimestamp()
        });

    } else if(id==='attendanceModal') {

      const members=await rows('members');
      const m=members.find(x=>x.id===d.memberId);

      await addDoc(col('attendance'),{
        memberId:d.memberId,
        memberName:m?.name||'',
        date:d.date,
        time:d.time,
        status:d.status,
        createdAt:serverTimestamp()
      });

    } else if(id==='membershipModal') {

      const members=await rows('members');
      const m=members.find(x=>x.id===d.memberId);

      const amount=Number(d.amount||0);
      const paid=Number(d.paidAmount||0);

      const data={
        memberId:d.memberId,
        memberName:m?.name||'',
        plan:d.plan,
        startDate:d.startDate,
        duration:Number(d.duration||1),
        endDate:monthsFrom(
          d.startDate,
          Number(d.duration||1)
        ),
        amount,
        paidAmount:paid,
        pendingAmount:Math.max(0,amount-paid),
        status:d.status||'active',
        updatedAt:serverTimestamp()
      };

      if(editId)
        await updateDoc(ref('memberships',editId),data);
      else
        await addDoc(col('memberships'),{
          ...data,
          createdAt:serverTimestamp()
        });

    } else if(id==='paymentModal') {

      const members=await rows('members');
      const m=members.find(x=>x.id===d.memberId);
      const amount=Number(d.amount||0);

      await addDoc(col('payments'),{
        memberId:d.memberId,
        memberName:m?.name||'',
        amount,
        date:d.date,
        mode:d.mode,
        note:d.note||'',
        createdAt:serverTimestamp()
      });

      const memberships=await rows('memberships');

      const active=memberships.find(x=>
        x.memberId===d.memberId &&
        x.status==='active'
      );

      if(active) {
        const paid=
          Number(active.paidAmount||0)+amount;

        await updateDoc(
          ref('memberships',active.id),
          {
            paidAmount:paid,
            pendingAmount:Math.max(
              0,
              Number(active.amount||0)-paid
            ),
            updatedAt:serverTimestamp()
          }
        );
      }

    } else if(id==='expenseModal') {

      const data={
        title:d.title,
        category:d.category,
        amount:Number(d.amount||0),
        date:d.date,
        note:d.note||'',
        updatedAt:serverTimestamp()
      };

      if(editId)
        await updateDoc(ref('expenses',editId),data);
      else
        await addDoc(col('expenses'),{
          ...data,
          createdAt:serverTimestamp()
        });

    } else if(id==='enquiryModal') {

      const data={
        name:d.name,
        phone:d.phone,
        source:d.source,
        date:d.date,
        status:d.status,
        notes:d.notes||'',
        updatedAt:serverTimestamp()
      };

      if(editId)
        await updateDoc(ref('enquiries',editId),data);
      else
        await addDoc(col('enquiries'),{
          ...data,
          createdAt:serverTimestamp()
        });

    } else if(id==='staffModal') {

      const permissions={};

      [
        'members',
        'attendance',
        'memberships',
        'payments',
        'expenses',
        'enquiries'
      ].forEach(x=>{
        permissions[x]=!!form.querySelector(
          `[name="permission_${x}"]`
        )?.checked;
      });

      const data={
        name:d.name,
        phone:d.phone||'',
        role:d.role||'Staff',
        status:d.status||'active',
        permissions,
        updatedAt:serverTimestamp()
      };

      if(editId)
        await updateDoc(ref('staff',editId),data);
      else
        await addDoc(col('staff'),{
          ...data,
          createdAt:serverTimestamp()
        });
    }

    document.getElementById(id)?.remove();
    await load();
  };
}

/* =========================
   ADMIN EVENTS
========================= */

function bindAdmin() {
  document.querySelectorAll('[data-admin-gym]').forEach(x=>{
    x.onclick=async()=>{
      const id=x.dataset.adminGym;

      const status=prompt(
        'Enter status:\nactive / demo / expired',
        'active'
      );

      if(!['active','demo','expired'].includes(status))
        return alert('Invalid status.');

      await updateDoc(
        doc(db,'gyms',id),
        {
          subscriptionStatus:status,
          status:status==='demo'?'demo':'active',
          updatedAt:serverTimestamp()
        }
      );

      await load();
    };
  });
}

/* =========================
   RENDER
========================= */

async function renderOwner() {
  if(demoExpired()) {
    await subscriptionLock();
    return;
  }

  let html;

  switch(current) {
    case 'members':
      html=await membersPage();break;
    case 'attendance':
      html=await attendancePage();break;
    case 'memberships':
      html=await membershipsPage();break;
    case 'payments':
      html=await paymentsPage();break;
    case 'expenses':
      html=await expensesPage();break;
    case 'enquiries':
      html=await enquiriesPage();break;
    case 'staff':
      html=await staffPage();break;
    case 'reports':
      html=await reportsPage();break;
    case 'settings':
      html=await settingsPage();break;
    default:
      current='dashboard';
      html=await dashboard();
  }

  app.innerHTML=html;
  bindCommon();
  await bindOwner();
}

async function renderAdmin() {
  let html;

  switch(current) {
    case 'admin-gyms':
      html=await adminGyms();break;
    case 'admin-subscriptions':
      html=await adminSubscriptions();break;
    case 'admin-payments':
      html=await adminPayments();break;
    case 'admin-logs':
      html=await adminLogs();break;
    case 'admin-settings':
      html=await adminSettings();break;
    default:
      current='admin-overview';
      html=await adminOverview();
  }

  app.innerHTML=html;
  bindCommon();
  bindAdmin();
}

/* =========================
   MAIN LOADER
========================= */

async function load() {

  if(!user) {
    await loginScreen();
    return;
  }

  try {

    if(!unlocked) {

      if(userDoc?.role==='superAdmin') {
        await pinLogin(true);
        return;
      }

      if(!userDoc?.pinHash) {
        await pinSetup();
        return;
      }

      await pinLogin(false);
      return;
    }

    if(userDoc?.role==='superAdmin') {
      if(!current.startsWith('admin-'))
        current='admin-overview';

      await renderAdmin();
      return;
    }

    if(!gymId || !gym) {
      await workspace();
    }

    if(!gymId || !gym) {
      await gymSetup();
      return;
    }

    await renderOwner();

  } catch(err) {

    console.error(err);

    app.innerHTML=`
      <div class="error-page">
        <div>
          <div class="error-icon">!</div>
          <h2>Something went wrong</h2>
          <p>${esc(err?.message||'Unable to load FITDESK.')}</p>
          <button class="primary-btn" id="retry">
            Retry
          </button>
        </div>
      </div>
    `;

    document.getElementById('retry').onclick=load;
  }
}

/* =========================
   FIREBASE AUTH
========================= */

onAuthStateChanged(auth,async currentUser=>{

  user=currentUser;
  unlocked=false;

  if(!user) {

    userDoc=null;
    gym=null;
    gymId=null;
    current='dashboard';

    await loginScreen();
    return;
  }

  try {

    await workspace();

    if(userDoc?.role==='superAdmin')
      current='admin-overview';
    else
      current='dashboard';

    await load();

  } catch(err) {

    console.error(err);

    app.innerHTML=`
      <div class="error-page">
        <div>
          <div class="error-icon">!</div>
          <h2>Could not start FITDESK</h2>
          <p>${esc(err?.message||'Please refresh and try again.')}</p>
          <button class="primary-btn"
            onclick="location.reload()">
            Retry
          </button>
        </div>
      </div>
    `;
  }
});
