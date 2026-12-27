# FITDESK — After the Final ZIP

1. Extract the ZIP.
2. Install Firebase CLI on the computer used for deployment.
3. Run `firebase login`.
4. Run `firebase use fitdesknation-5c086`.
5. In `functions/`, run `npm install`.
6. Configure Firebase Functions secrets for the admin email, Razorpay and WhatsApp.
7. Run `firebase deploy --only firestore:rules,storage,functions,hosting`.
8. Open the Firebase Hosting URL.
9. Sign in with the Super Admin email and enable Platform Admin once.
10. Create FITDESK customer subscription plans in Super Admin → Platform Settings.
11. Create a test gym and run through member → membership → payment → attendance → enquiry → staff → reports.
12. Test the 7-day demo and scheduled automation with Firebase's emulator/test strategy before live use.
13. Connect Razorpay test mode and verify a complete subscription payment before live mode.
14. Configure approved WhatsApp Cloud API templates and test a reminder before enabling automatic messaging.
