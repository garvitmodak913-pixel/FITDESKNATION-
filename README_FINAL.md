# FITDESK FINAL v1.0

Upload the files in this folder to the **root of the GitHub Pages repository**. Keep the filenames exactly as provided.

## Files
- `index.html` — app entry point
- `app.js` — FITDESK application
- `styles.css` — UI + mobile layout
- `firebase.js` / `firebase-config.js` — Firebase client setup
- `manifest.json` — PWA metadata
- `service-worker.js` — basic app-shell caching
- `logo-white.svg`, `icon-192.png`, `icon-512.png` — branding

## Included upgrades
- Mobile sidebar/menu fix
- Robust membership date/expiry handling
- Member add/edit/delete/view
- Member renewal with 1/3/6/12 month options
- WhatsApp quick actions
- Payment validation and pending-amount reduction
- Attendance check-in/undo + recent history + CSV export
- Membership plan management
- Expenses + CSV export
- Enquiries with contacted/convert-to-member workflow
- Staff records with access level field
- Reports with summary export
- Members/payments/expenses CSV exports
- PWA shell/service worker
- Existing owner + Super Admin structure retained

## Firebase setup
The app expects the existing Firebase project and Firestore collections used by the current FITDESK code. Firebase Authentication and Firestore security rules still need to be configured in the Firebase Console for production use. Client-side code alone cannot make a production app secure.

## GitHub Pages
After replacing the root files, wait for GitHub Pages to rebuild and then open the existing FITDESK Pages URL.


Branding: premium matte-black, champagne-gold and platinum-silver logo/icon system.
