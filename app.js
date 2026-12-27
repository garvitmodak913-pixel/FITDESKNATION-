import {auth,provider,db,signInWithPopup,signOut,onAuthStateChanged,functions,httpsCallable} from './firebase.js?v=20261227';
import {collection,addDoc,getDocs,serverTimestamp,doc,updateDoc,deleteDoc,getDoc,setDoc,runTransaction,query,orderBy,limit} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';

const app=document.querySelector('#app');
const ownerNav=[['dashboard','Dashboard'],['members','Members'],['attendance','Attendance'],['memberships','Memberships'],['payments','Payments'],['expenses','Expenses'],['enquiries','Enquiries'],['staff','Staff'],['reports','Reports'],['settings','Settings']];
const adminNav=[['admin','Overview'],['admin-gyms','Gyms'],['admin-subscriptions','Subscriptions'],['admin-payments','Platform Payments'],['admin-logs','Logs'],['admin-settings','Settings']];
let user=null,userDoc=null,gymId=null,gym=null,current='dashboard';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtMoney=n=>'₹'+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const dateISO=()=>{const d=new Date();const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`};
const timeNow=()=>new Date().toTimeString().slice(0,5);
const dateText=()=>new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
const greeting=()=>{const h=new Date().getHours();return h<12?'Good Morning':h<17?'Good Afternoon':h<21?'Good Evening':'Good Night'};
const col=n=>collection(db,'gyms',gymId,n);
const ref=(n,id)=>doc(db,'gyms',gymId,n,id);
const rows=async n=>{const s=await getDocs(col(n));return s.docs.map(d=>({id:d.id,...d.data()}))};
const daysUntil=d=>{if(!d)return 999;const a=new Date();a.setHours(0,0,0,0);return Math.ceil((new Date(`${d}T00:00:00`)-a)/86400000)};
function addMonthsSafe(start,months){const d=new Date(`${start}T00:00:00`);const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+Number(months));const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));d.setDate(d.getDate()-1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const addLog=async(action,entity,entityId,description)=>{try{await addDoc(col('activityLogs'),{userId:user.uid,action,entity,entityId,description,createdAt:serverTimestamp()})}catch(e){console.warn('activity log',e)}};
function metric(t,v){return `<div class="card"><div class="muted">${t}</div><div class="metric">${v}</div></div>`}
function shell(page){current=page;const nav=userDoc?.role==='superAdmin'?adminNav:ownerNav;app.innerHTML=`<div class="shell"><aside class="side"><div class="brand">FITDESK</div><div class="brand-sub">GYM MANAGEMENT</div><nav class="nav">${nav.map(([id,l])=>`<button data-page="${id}" class="${id===page?'active':''}">${l}</button>`).join('')}</nav><div class="side-foot"><span class="dot"></span> Secure workspace</div></aside><main class="main"><header class="top"><div><h2>${greeting()}, ${esc(user?.displayName?.split(' ')[0]||'Owner')} 👋</h2><div class="muted">${dateText()} · ${userDoc?.role==='superAdmin'?'Super Admin':esc(gym?.name||'Gym Workspace')}</div></div><div class="top-actions"><button class="secondary" id="refresh">Refresh</button><button class="secondary" id="logout">Sign out</button></div></header><div id="content"></div></main></div>`;document.querySelector('#logout').onclick=()=>signOut(auth);document.querySelector('#refresh').onclick=()=>render(current);document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>render(b.dataset.page));}
function tablePage(title,button,headers,body,subtitle='Live Firestore records.'){document.querySelector('#content').innerHTML=`<div class="head"><div><h2>${title}</h2><div class="muted">${subtitle}</div></div>${button?`<button class="primary" id="add">${button}</button>`:''}</div><div class="tablewrap"><table class="table"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${headers.length}" class="empty">No records yet.</td></tr>`}</tbody></table></div>`}
function modal(title,html,onSave,saveText='Save'){const back=document.createElement('div');back.className='modalback';back.innerHTML=`<div class="modal"><div class="head"><h3>${title}</h3><button class="secondary" id="close">Close</button></div>${html}<div class="actions"><button class="primary" id="save">${saveText}</button></div></div>`;document.body.appendChild(back);back.querySelector('#close').onclick=()=>back.remove();back.querySelector('#save').onclick=async()=>{const b=back.querySelector('#save');b.disabled=true;try{await onSave(back);back.remove();await render(current)}catch(e){alert(e?.message||'Something went wrong');b.disabled=false}};return back}
function demoInfo(){if(!gym?.demoStartedAt)return null;const started=gym.demoStartedAt.toDate?gym.demoStartedAt.toDate():new Date(gym.demoStartedAt);const remaining=Math.max(0,7-Math.floor((Date.now()-started.getTime())/86400000));return {remaining,expired:remaining<=0}}
function subscriptionLocked(){if(!gym||userDoc?.role==='superAdmin')return false;if(gym.status==='suspended'||gym.status==='expired')return true;if(gym.status==='active'&&gym.subscriptionExpiresAt){const d=gym.subscriptionExpiresAt.toDate?gym.subscriptionExpiresAt.toDate():new Date(gym.subscriptionExpiresAt);return d.getTime()<Date.now()}return gym.status==='demo'&&demoInfo()?.expired}
async function dashboard(){
  const [m,p,e,a,ms,en]=await Promise.all([
    rows('members'),
    rows('payments'),
    rows('expenses'),
    rows('attendance'),
    rows('memberships'),
    rows('enquiries')
  ]);

  const month=dateISO().slice(0,7);

  const revenue=p
    .filter(x=>{
      const d=x.paidAt?.toDate ? x.paidAt.toDate() : new Date(x.date||0);
      return !isNaN(d) && d.toISOString().slice(0,7)===month;
    })
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const expenses=e
    .filter(x=>String(x.date||'').startsWith(month))
    .reduce((s,x)=>s+Number(x.amount||0),0);

  const pending=ms.reduce((s,x)=>s+Number(x.pendingAmount||0),0);

  const active=ms.filter(x=>
    daysUntil(x.endDate)>=0 &&
    x.status!=='expired'
  ).length;

  const exp=ms.filter(x=>
    daysUntil(x.endDate)>=0 &&
    daysUntil(x.endDate)<=7
  ).length;

  const present=a.filter(x=>
    x.date===dateISO() &&
    x.status==='present'
  ).length;

  const demo=demoInfo();

  const profit=revenue-expenses;

  const firstName=esc(
    user?.displayName?.split(' ')[0]||'Owner'
  );

  const expiring=ms
    .filter(x=>daysUntil(x.endDate)>=0&&daysUntil(x.endDate)<=7)
    .slice(0,6);

  const recentEnquiries=en
    .slice()
    .reverse()
    .slice(0,6);

  document.querySelector('#content').innerHTML=`

  <style>
    .fd-dashboard{
      display:flex;
      flex-direction:column;
      gap:22px;
    }

    .fd-hero{
      padding:26px;
      border-radius:22px;
      background:
        radial-gradient(circle at 90% 10%,rgba(255,255,255,.08),transparent 35%),
        linear-gradient(135deg,#151922,#0b0d12);
      border:1px solid rgba(255,255,255,.08);
      box-shadow:0 18px 50px rgba(0,0,0,.25);
    }

    .fd-hero-top{
      display:flex;
      justify-content:space-between;
      align-items:flex-start;
      gap:20px;
    }

    .fd-eyebrow{
      color:#9ca3af;
      font-size:12px;
      text-transform:uppercase;
      letter-spacing:1.5px;
      margin-bottom:8px;
    }

    .fd-title{
      margin:0;
      font-size:28px;
      font-weight:800;
      letter-spacing:-.6px;
    }

    .fd-subtitle{
      margin-top:7px;
      color:#9ca3af;
      font-size:14px;
    }

    .fd-demo{
      padding:9px 14px;
      border-radius:999px;
      background:rgba(255,255,255,.06);
      border:1px solid rgba(255,255,255,.08);
      color:#e5e7eb;
      font-size:12px;
      white-space:nowrap;
    }

    .fd-stats{
      display:grid;
      grid-template-columns:repeat(4,1fr);
      gap:14px;
    }

    .fd-stat{
      padding:20px;
      border-radius:18px;
      background:#11141b;
      border:1px solid rgba(255,255,255,.07);
      transition:.2s;
    }

    .fd-stat:hover{
      transform:translateY(-2px);
      border-color:rgba(255,255,255,.14);
    }

    .fd-stat-label{
      color:#9ca3af;
      font-size:12px;
      margin-bottom:10px;
    }

    .fd-stat-value{
      font-size:26px;
      font-weight:800;
      letter-spacing:-.5px;
    }

    .fd-stat-small{
      margin-top:7px;
      color:#6b7280;
      font-size:12px;
    }

    .fd-stat-accent{
      color:#fff;
    }

    .fd-main-grid{
      display:grid;
      grid-template-columns:1.5fr 1fr;
      gap:18px;
    }

    .fd-panel{
      padding:22px;
      border-radius:20px;
      background:#11141b;
      border:1px solid rgba(255,255,255,.07);
    }

    .fd-panel-head{
      display:flex;
      justify-content:space-between;
      align-items:center;
      margin-bottom:20px;
    }

    .fd-panel-title{
      font-size:16px;
      font-weight:750;
    }

    .fd-panel-muted{
      color:#6b7280;
      font-size:12px;
    }

    .fd-revenue{
      display:flex;
      align-items:flex-end;
      gap:12px;
      margin-bottom:18px;
    }

    .fd-revenue-number{
      font-size:34px;
      font-weight:850;
      letter-spacing:-1px;
    }

    .fd-profit{
      color:${profit>=0?'#9ca3af':'#f87171'};
      font-size:13px;
      padding-bottom:5px;
    }

    .fd-progress{
      height:8px;
      border-radius:999px;
      background:#20242d;
      overflow:hidden;
    }

    .fd-progress span{
      display:block;
      height:100%;
      width:${Math.min(100,Math.round(
        revenue/Math.max(1,revenue+expenses)*100
      ))}%;
      background:linear-gradient(90deg,#ffffff,#777);
      border-radius:999px;
    }

    .fd-actions{
      display:grid;
      grid-template-columns:1fr 1fr;
      gap:10px;
    }

    .fd-action{
      padding:14px;
      border-radius:14px;
      background:#181c24;
      border:1px solid rgba(255,255,255,.07);
      color:#e5e7eb;
      cursor:pointer;
      text-align:left;
      transition:.2s;
    }

    .fd-action:hover{
      background:#20242d;
      transform:translateY(-1px);
    }

    .fd-action strong{
      display:block;
      font-size:13px;
    }

    .fd-action span{
      display:block;
      color:#6b7280;
      font-size:11px;
      margin-top:4px;
    }

    .fd-lower{
      display:grid;
      grid-template-columns:1fr 1fr;
      gap:18px;
    }

    .fd-list{
      display:flex;
      flex-direction:column;
    }

    .fd-row{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:12px;
      padding:13px 0;
      border-bottom:1px solid rgba(255,255,255,.06);
    }

    .fd-row:last-child{
      border-bottom:0;
    }

    .fd-row-name{
      font-size:13px;
      font-weight:600;
    }

    .fd-row-sub{
      color:#6b7280;
      font-size:11px;
      margin-top:3px;
    }

    .fd-pill{
      padding:5px 9px;
      border-radius:999px;
      background:#1c2028;
      color:#d1d5db;
      font-size:10px;
      white-space:nowrap;
    }

    .fd-empty{
      padding:24px 0;
      color:#6b7280;
      text-align:center;
      font-size:13px;
    }

    @media(max-width:900px){
      .fd-stats{
        grid-template-columns:1fr 1fr;
      }

      .fd-main-grid,
      .fd-lower{
        grid-template-columns:1fr;
      }
    }

    @media(max-width:600px){
      .fd-hero{
        padding:20px;
      }

      .fd-hero-top{
        flex-direction:column;
      }

      .fd-title{
        font-size:23px;
      }

      .fd-stats{
        grid-template-columns:1fr 1fr;
      }

      .fd-stat{
        padding:16px;
      }

      .fd-stat-value{
        font-size:21px;
      }
    }
  </style>

  <div class="fd-dashboard">

    ${demo ? `
      <div class="notice">
        <strong>FITDESK Demo:</strong>
        ${demo.expired
          ? 'Your 7-day demo has expired.'
          : `${demo.remaining} day(s) remaining in your demo.`}
      </div>
    ` : ''}

    <section class="fd-hero">

      <div class="fd-hero-top">

        <div>
          <div class="fd-eyebrow">Gym Overview</div>

          <h1 class="fd-title">
            Good ${greeting().replace('Good ','')}, ${firstName} 👋
          </h1>

          <div class="fd-subtitle">
            ${esc(gym?.name||'Your Gym')} · ${dateText()}
          </div>
        </div>

        <div class="fd-demo">
          ${userDoc?.role==='superAdmin'
            ? 'SUPER ADMIN'
            : String(gym?.status||'ACTIVE').toUpperCase()}
        </div>

      </div>

    </section>


    <section class="fd-stats">

      <div class="fd-stat">
        <div class="fd-stat-label">TOTAL MEMBERS</div>
        <div class="fd-stat-value">${m.length}</div>
        <div class="fd-stat-small">Registered members</div>
      </div>

      <div class="fd-stat">
        <div class="fd-stat-label">ACTIVE MEMBERSHIPS</div>
        <div class="fd-stat-value">${active}</div>
        <div class="fd-stat-small">${exp} expiring within 7 days</div>
      </div>

      <div class="fd-stat">
        <div class="fd-stat-label">TODAY'S ATTENDANCE</div>
        <div class="fd-stat-value">${present}</div>
        <div class="fd-stat-small">Present today</div>
      </div>

      <div class="fd-stat">
        <div class="fd-stat-label">PENDING FEES</div>
        <div class="fd-stat-value">${fmtMoney(pending)}</div>
        <div class="fd-stat-small">Outstanding balance</div>
      </div>

    </section>


    <section class="fd-main-grid">

      <div class="fd-panel">

        <div class="fd-panel-head">
          <div class="fd-panel-title">Financial Overview</div>
          <div class="fd-panel-muted">This month</div>
        </div>

        <div class="fd-revenue">
          <div class="fd-revenue-number">
            ${fmtMoney(revenue)}
          </div>

          <div class="fd-profit">
            ${profit>=0?'Profit':'Loss'} ${fmtMoney(Math.abs(profit))}
          </div>
        </div>

        <div class="fd-progress">
          <span></span>
        </div>

        <div class="fd-panel-muted" style="margin-top:12px">
          Revenue ${fmtMoney(revenue)}
          · Expenses ${fmtMoney(expenses)}
        </div>

      </div>


      <div class="fd-panel">

        <div class="fd-panel-head">
          <div class="fd-panel-title">Quick Actions</div>
          <div class="fd-panel-muted">Shortcuts</div>
        </div>

        <div class="fd-actions">

          <button class="fd-action" data-page="members">
            <strong>+ Add Member</strong>
            <span>Create new member</span>
          </button>

          <button class="fd-action" data-page="memberships">
            <strong>+ Membership</strong>
            <span>Assign a plan</span>
          </button>

          <button class="fd-action" data-page="payments">
            <strong>Collect Fee</strong>
            <span>Record payment</span>
          </button>

          <button class="fd-action" data-page="attendance">
            <strong>Attendance</strong>
            <span>Mark today's entry</span>
          </button>

        </div>

      </div>

    </section>


    <section class="fd-lower">

      <div class="fd-panel">

        <div class="fd-panel-head">
          <div class="fd-panel-title">Expiring Memberships</div>
          <div class="fd-panel-muted">Next 7 days</div>
        </div>

        <div class="fd-list">

          ${
            expiring.map(x=>`
              <div class="fd-row">

                <div>
                  <div class="fd-row-name">
                    ${esc(x.memberName||x.planName||'Membership')}
                  </div>

                  <div class="fd-row-sub">
                    Ends ${esc(x.endDate||'—')}
                  </div>
                </div>

                <div class="fd-pill">
                  ${daysUntil(x.endDate)} day(s)
                </div>

              </div>
            `).join('')
            ||
            '<div class="fd-empty">No memberships expiring soon.</div>'
          }

        </div>

      </div>


      <div class="fd-panel">

        <div class="fd-panel-head">
          <div class="fd-panel-title">Recent Enquiries</div>
          <div class="fd-panel-muted">Latest leads</div>
        </div>

        <div class="fd-list">

          ${
            recentEnquiries.map(x=>`
              <div class="fd-row">

                <div>
                  <div class="fd-row-name">
                    ${esc(x.name||'Unnamed')}
                  </div>

                  <div class="fd-row-sub">
                    ${esc(x.phone||'No phone')}
                  </div>
                </div>

                <div class="fd-pill">
                  ${esc(x.status||'new')}
                </div>

              </div>
            `).join('')
            ||
            '<div class="fd-empty">No enquiries yet.</div>'
          }

        </div>

      </div>

    </section>

  </div>
  `;

  document.querySelectorAll('[data-page]').forEach(b=>{
    b.onclick=()=>render(b.dataset.page);
  });
}
