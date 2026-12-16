# SAALIM S — Firebase v2 starter

Kun frontend demo kee fi Firebase backend starter qindeessee qaba. Koodiin project Firebase kee (`saalim-s`) irratti qophaa'eera. **Garuu app production-ready ta'e miti; features hundi guutummaatti hojjetu jechuu miti.**

## Faayilota
- `index.html` — frontend demo (local demo views + Firebase panel).
- `firebase-config.js` — Firebase web config.
- `firebase-app.js` — Auth, profile, post, media upload, public feed listener, likes, comments, friend requests, private friend chat helpers, saved posts, block/report, groups/events/marketplace helpers.
- `firestore.rules`, `storage.rules` — security rules jalqabaa.
- `firebase.json`, `.firebaserc` — Firebase CLI config.

## Setup (Android/Acode)
1. ZIP extract godhi.
2. Faayilota keessaa hundaa GitHub repo `saalim-s-s` keessatti upload godhi; `index.html` duraanii bakka buusi.
3. Firebase Console → Authentication → Get started → Email/Password enable godhi.
4. Firestore Database uumi. Rules tab keessatti `firestore.rules` guutuu copy/paste godhi; Publish cuqaasi.
5. Storage uumi. Rules tab keessatti `storage.rules` copy/paste godhi; Publish cuqaasi.
6. GitHub Pages irratti update publish godhi; website HTTPS irratti banuun account fi post yaali.

## Waan amma backend helper qabu
- Email/password register/login/logout; email verification request.
- User profile fields (private default).
- Posts, visibility private/friends/public, media upload.
- Public feed realtime listener; own-post listener.
- Likes, comments, friend request response, saved posts, block/report.
- Chat message helpers (chat doc participant/friendship jalqabatti uumamuu qaba).
- Group/event/marketplace create helpers.

## Waan hin xumuramne / external setup barbaadu
- UI screens guutuu fi integration feature-by-feature; search/indexing; notifications server-side; admin roles/claims and moderation console; account verification workflow.
- Reels video processing/transcoding, live broadcasting, WebRTC voice/video calls + signaling/TURN. Firebase Storage qofa live streaming platform miti.
- Payment/marketplace checkout, email/SMS provider, push notification service, Cloud Functions triggers.
- Automated tests, Firestore composite indexes, security audit, abuse prevention, production monitoring.

**Hubachiisa nageenyaa:** Rules jalqabaa kun review fi Firebase Emulator tests malee production irratti amanamoo jedhamee hin fudhatamu. Chat direct-message fi marketplace dabalataan UX safeguards, block/report moderation, rate limiting fi age-appropriate controls barbaadu. Firebase Admin/service account key browser keessatti hin kaa'in.

## Firebase CLI (PC/terminal yoo jiraate)
`firebase deploy --only firestore:rules,storage`

Android irratti console Rules tab irraa copy/paste gochuun ni danda'ama.
