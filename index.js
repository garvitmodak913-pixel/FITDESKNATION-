const {onSchedule}=require('firebase-functions/v2/scheduler');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {defineSecret}=require('firebase-functions/params');
const admin=require('firebase-admin');
const crypto=require('crypto');
const Razorpay=require('razorpay');
admin.initializeApp();
const db=admin.firestore();
const RAZORPAY_KEY_ID=defineSecret('RAZORPAY_KEY_ID');
const RAZORPAY_KEY_SECRET=defineSecret('RAZORPAY_KEY_SECRET');
const WA_TOKEN=defineSecret('WHATSAPP_TOKEN');
const WA_PHONE_ID=defineSecret('WHATSAPP_PHONE_ID');
const ADMIN_EMAIL=defineSecret('FITDESK_ADMIN_EMAIL');

async function notify(gymId,userId,type,title,message,relatedId=''){
  await db.collection('gyms').doc(gymId).collection('notifications').add({userId,type,title,message,relatedId,read:false,createdAt:admin.firestore.FieldValue.serverTimestamp()});
}
async function sendWhatsApp(to,templateName,languageCode='en_US',components=[]){
  const token=WA_TOKEN.value(),phoneId=WA_PHONE_ID.value();
  if(!token||!phoneId) return {skipped:true};
  const res=await fetch(`https://graph.facebook.com/v23.0/${phoneId}/messages`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:String(to).replace(/[^0-9]/g,''),type:'template',template:{name:templateName,language:{code:languageCode},components}})});
  const data=await res.json();
  if(!res.ok) throw new Error(JSON.stringify(data));
  return data;
}
async function allGyms(){const s=await db.collection('gyms').get();return s.docs;}
function dayDiffFromToday(dateString){return Math.ceil((new Date(`${dateString}T00:00:00`)-new Date())/86400000)}
async function markOnce(ref,field){const snap=await ref.get();if(snap.get(field))return false;await ref.update({[field]:admin.firestore.FieldValue.serverTimestamp()});return true}

exports.dailyAutomation=onSchedule({schedule:'0 9 * * *',timeZone:'Asia/Kolkata'},async()=>{
  for(const gd of await allGyms()){
    const gymId=gd.id,g=gd.data(),ownerId=g.ownerId;
    const gymRef=gd.ref;
    const ms=await gymRef.collection('memberships').get();
    const members=await gymRef.collection('members').get();
    const memberMap=new Map(members.docs.map(d=>[d.id,d.data()]));
    const enquiries=await gymRef.collection('enquiries').get();

    if(g.status==='demo'){
      const started=(g.demoStartedAt||g.createdAt)?.toDate?.();
      if(started){
        const age=Math.floor((Date.now()-started.getTime())/86400000),remaining=7-age;
        if(age>=7 && (await markOnce(gymRef,'demoExpiredAt'))){
          await gymRef.update({status:'expired',updatedAt:admin.firestore.FieldValue.serverTimestamp()});
          await notify(gymId,ownerId,'demo_expired','Demo Expired','Your 7-day FITDESK demo has expired. Renew to continue.',gymId);
        }else if((remaining===3||remaining===1) && !g[`demoReminder${remaining}SentAt`]){
          await gymRef.update({[`demoReminder${remaining}SentAt`]:admin.firestore.FieldValue.serverTimestamp()});
          await notify(gymId,ownerId,'demo_reminder','Demo Reminder',`Your FITDESK demo has ${remaining} day(s) remaining.`,gymId);
        }
      }
    }

    for(const d of ms.docs){
      const x=d.data();if(!x.endDate)continue;
      const days=dayDiffFromToday(x.endDate),member=memberMap.get(x.memberId)||{};
      if([7,3,1,0].includes(days)){
        const field=`expiryReminder${days}SentAt`;
        if(!x[field]){
          await d.ref.update({[field]:admin.firestore.FieldValue.serverTimestamp()});
          const msg=days===0?`Your membership expires today.`:`Your membership expires in ${days} day${days===1?'':'s'}.`;
          await notify(gymId,ownerId,'membership_expiry','Membership Expiry',`${member.name||'Member'}: ${msg}`,d.id);
          if(g.settings?.whatsappEnabled&&member.phone&&x.whatsappTemplateName){try{await sendWhatsApp(member.phone,x.whatsappTemplateName,x.whatsappLanguage||'en_US',x.whatsappComponents||[])}catch(e){console.warn('WhatsApp automation failed',e.message)}}
        }
      }
      if(Number(x.pendingAmount||0)>0 && days<=7 && days>=0){
        const todayKey=new Date().toISOString().slice(0,10);
        if(x.pendingReminderDate!==todayKey){
          await d.ref.update({pendingReminderDate:todayKey});
          await notify(gymId,ownerId,'pending_fee','Pending Fee',`${member.name||'Member'} has ${x.pendingAmount} pending on ${x.planName||'membership'}.`,d.id);
        }
      }
      if(days<0&&x.status!=='expired')await d.ref.update({status:'expired',updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    }

    for(const d of enquiries.docs){
      const x=d.data();if(!x.followUpDate||['converted','lost'].includes(x.status))continue;
      const days=dayDiffFromToday(x.followUpDate);if([1,0].includes(days)){
        const key=`followupReminder${x.followUpDate}`;
        if(!x[key]){await d.ref.update({[key]:admin.firestore.FieldValue.serverTimestamp()});await notify(gymId,ownerId,'enquiry_followup','Enquiry Follow-up',`${x.name||'Lead'} is due for follow-up ${days===0?'today':'tomorrow'}.`,d.id)}
      }
    }
  }
  return null;
});

exports.setAdminClaim=onCall({secrets:[ADMIN_EMAIL]},async(req)=>{
  if(!req.auth)throw new HttpsError('unauthenticated','Login required.');
  const configured=ADMIN_EMAIL.value();
  if(!configured||req.auth.token.email!==configured)throw new HttpsError('permission-denied','Not authorized.');
  await admin.auth().setCustomUserClaims(req.auth.uid,{superAdmin:true});
  await db.collection('users').doc(req.auth.uid).set({role:'superAdmin',status:'active',email:req.auth.token.email},{merge:true});
  return {ok:true};
});

exports.createRazorpayOrder=onCall({secrets:[RAZORPAY_KEY_ID,RAZORPAY_KEY_SECRET]},async(req)=>{
  if(!req.auth)throw new HttpsError('unauthenticated','Login required.');
  const {gymId,amount,planName,durationMonths}=req.data||{};
  if(!gymId||!Number.isFinite(Number(amount))||Number(amount)<=0)throw new HttpsError('invalid-argument','Valid gymId and amount required.');
  const u=await db.collection('users').doc(req.auth.uid).get();
  if(!u.exists||u.data().gymId!==gymId||u.data().role!=='owner')throw new HttpsError('permission-denied','Gym access denied.');
  const rzp=new Razorpay({key_id:RAZORPAY_KEY_ID.value(),key_secret:RAZORPAY_KEY_SECRET.value()});
  const order=await rzp.orders.create({amount:Math.round(Number(amount)*100),currency:'INR',receipt:`fd_${Date.now()}`,notes:{gymId,planName:planName||'',durationMonths:String(durationMonths||1)}});
  await db.collection('platform').doc('payments').collection('items').doc(order.id).set({gymId,amount:Number(amount),gateway:'Razorpay',status:'created',orderId:order.id,planName:planName||'',durationMonths:Number(durationMonths||1),createdAt:admin.firestore.FieldValue.serverTimestamp()});
  return {id:order.id,amount:order.amount,currency:order.currency,keyId:RAZORPAY_KEY_ID.value()};
});

exports.verifyRazorpayPayment=onCall({secrets:[RAZORPAY_KEY_ID,RAZORPAY_KEY_SECRET]},async(req)=>{
  if(!req.auth)throw new HttpsError('unauthenticated','Login required.');
  const {gymId,paymentId,orderId,signature}=req.data||{};
  if(!gymId||!paymentId||!orderId||!signature)throw new HttpsError('invalid-argument','Missing payment fields.');
  const u=await db.collection('users').doc(req.auth.uid).get();
  if(!u.exists||u.data().gymId!==gymId||u.data().role!=='owner')throw new HttpsError('permission-denied','Gym access denied.');
  const expected=crypto.createHmac('sha256',RAZORPAY_KEY_SECRET.value()).update(`${orderId}|${paymentId}`).digest('hex');
  if(!crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(signature)))throw new HttpsError('permission-denied','Invalid payment signature.');
  const rzp=new Razorpay({key_id:RAZORPAY_KEY_ID.value(),key_secret:RAZORPAY_KEY_SECRET.value()});
  const order=await rzp.orders.fetch(orderId);
  if(!order||order.status!=='paid')throw new HttpsError('failed-precondition','Razorpay order is not paid.');
  if(order.notes?.gymId!==gymId)throw new HttpsError('permission-denied','Order gym mismatch.');
  const months=Math.max(1,Number(order.notes?.durationMonths||1));
  const gymRef=db.collection('gyms').doc(gymId),gymSnap=await gymRef.get();
  if(!gymSnap.exists)throw new HttpsError('not-found','Gym not found.');
  const current=gymSnap.data().subscriptionExpiresAt?.toDate?.();
  const base=current&&current.getTime()>Date.now()?current:new Date();
  const expiry=new Date(base);expiry.setMonth(expiry.getMonth()+months);
  await gymRef.update({status:'active',subscriptionPlan:order.notes?.planName||'FITDESK',subscriptionExpiresAt:admin.firestore.Timestamp.fromDate(expiry),updatedAt:admin.firestore.FieldValue.serverTimestamp()});
  await db.collection('platform').doc('payments').collection('items').doc(orderId).set({gymId,paymentId,status:'verified',verifiedAt:admin.firestore.FieldValue.serverTimestamp(),expiresAt:expiry.toISOString()},{merge:true});
  await db.collection('platform').doc('subscriptions').collection('items').doc(gymId).set({gymId,planName:order.notes?.planName||'FITDESK',status:'active',expiresAt:expiry.toISOString(),orderId,paymentId,updatedAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
  return {verified:true,expiresAt:expiry.toISOString()};
});

exports.sendWhatsAppTemplate=onCall({secrets:[WA_TOKEN,WA_PHONE_ID]},async(req)=>{
  if(!req.auth)throw new HttpsError('unauthenticated','Login required.');
  const {gymId,to,templateName,languageCode='en_US',components=[]}=req.data||{};
  if(!gymId||!to||!templateName)throw new HttpsError('invalid-argument','Gym, phone and template are required.');
  const u=await db.collection('users').doc(req.auth.uid).get();
  if(!u.exists||u.data().gymId!==gymId||u.data().role!=='owner')throw new HttpsError('permission-denied','Only the gym owner can send WhatsApp templates.');
  try{return await sendWhatsApp(to,templateName,languageCode,components)}catch(e){throw new HttpsError('internal',e.message)}
});
