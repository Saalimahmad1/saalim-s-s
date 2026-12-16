# SAALIM S feature map

| Feature | Backend status | Note |
|---|---|---|
| Register/login/logout | Helper included | Email verification sent; enable provider in Console |
| Profile | Basic helper | Private default; profile image UI not yet connected |
| Posts + image/video upload | Helper included | 8 MB image / 30 MB video client limits |
| Public feed | Realtime listener | Requires Firestore composite index if query asks |
| Likes/comments | Helpers + rules | UI wiring still needed |
| Friend requests | Helpers + rules | Accept/reject helper writes both friendship docs; test rules carefully |
| Chat | Message helpers | Create chat document after accepted friendship; UI not wired |
| Saved posts | Helpers | UI not wired |
| Blocking/reporting | Helpers | Admin review workflow not yet built |
| Groups/events/marketplace | Create helpers | Membership/RSVP/buy/sell UI and workflows incomplete |
| Stories/Reels | UI demo only | Expiring stories and video processing need backend jobs |
| Notifications | Not implemented server-side | Use Cloud Functions + FCM |
| Admin dashboard/verification | Not secure/implemented | Requires server-managed custom claims and review workflow |
| Voice/video calls/live | Not implemented | WebRTC signaling + TURN or streaming provider required |
