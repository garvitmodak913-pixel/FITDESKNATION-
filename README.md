# FITDESK — FINAL BUILD

Professional multi-gym Gym Management SaaS foundation and production-ready source package.

## Included
- Google Authentication + first-time gym onboarding
- Multi-gym isolation with unique `gymId`
- Owner / Staff / Super Admin roles
- Members and member profiles
- Membership plans, assignment, renewal, history and expiry status
- Full/partial membership payments, pending balances and receipt numbers
- Attendance with present/absent + check-in/check-out
- Expenses + current-month revenue/expense/profit overview
- Enquiry pipeline + follow-up dates
- Staff permission matrix keyed by Firebase Auth UID
- Reports + CSV export
- Notifications + activity logs
- 7-day demo with automatic server-side expiry
- Subscription lock and Razorpay server-side order/signature verification hooks
- Super Admin platform subscription plan management
- Official WhatsApp Cloud API template hook
- Scheduled automation for demo reminders, membership expiry, pending fees and enquiry follow-ups
- Responsive dark premium glassmorphism UI
- Firestore + Storage security rules
- No fake operational/financial demo numbers

## Important security decisions
- Owners cannot edit their own role or `gymId` after the one-time onboarding bind.
- Owners cannot client-side change gym subscription status/expiry; those fields are server-controlled.
- Staff access is resolved from a staff document whose ID equals the Firebase Auth UID.
- Razorpay and WhatsApp secrets never go into frontend code.
- Card-sensitive payment information is not stored in FITDESK.

## Frontend
The frontend uses Firebase's official browser ESM modules from `gstatic`, so it can be hosted directly without a Vite build step.

## Firebase setup before live use
1. Enable Google Authentication in Firebase Authentication.
2. Confirm the Firebase web app's authorized domain includes the deployed domain.
3. Deploy Firestore rules and Storage rules.
4. Install and deploy the `functions` directory with Node.js 20.
5. Configure Firebase Functions secrets:
   - `FITDESK_ADMIN_EMAIL`
   - `RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
   - `WHATSAPP_TOKEN`
   - `WHATSAPP_PHONE_ID`
6. Sign in using the configured admin email and use **Enable Platform Admin** once.
7. In Super Admin → Platform Settings, create the customer subscription plans.
8. Test Razorpay in test mode before switching to live mode.
9. For WhatsApp, use only approved Meta templates and the official Cloud API.

## Deploy
From the project root after installing Firebase CLI:

```bash
firebase login
firebase use fitdesknation-5c086
firebase deploy --only firestore:rules,storage,functions,hosting
```

The ZIP cannot itself create external Razorpay/Meta accounts or secrets; those credentials must be configured in Firebase before live automation/payment messaging can operate.
