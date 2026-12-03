# XHARE Android login, release signing and notifications

Updated: 30 November 2026. Android application: `cc.xhare.xhare_mobile`, version `1.0.2+3`.

## සහන් දැන් කරන්න ඕන Google Cloud පියවර

**දැනට තියෙන Web client සහ Android Debug client delete කරන්න එපා.** එකම Google project එකේ වෙන වෙනම app builds හඳුනාගැනීමට clients කිහිපයක් තිබීම සාමාන්‍ය දෙයක්. Users සියලු දෙනා existing XHARE backend සහ database එකම භාවිතා කරනවා.

| Client | භාවිතය | Client ID / SHA-1 |
| --- | --- | --- |
| Existing Web client | Website OAuth සහ Android ID token audience | `365738308798-6qpp6u24caiph6keih00dp5otn4u85qi.apps.googleusercontent.com` |
| Android Debug | මේ පරිගණකයේ debug builds | Client ID: `365738308798-ussll9a41koq339ln56gtpbkqc84nm06.apps.googleusercontent.com`; SHA-1: `00:35:7F:A7:ED:C8:3C:A0:99:03:34:A4:33:DB:14:F2:06:C0:C3:00` |
| Android Release | අලුත් production signing key එකෙන් සාදන APK | SHA-1: `B3:88:18:2C:98:3F:FC:5D:6F:14:2B:73:B9:9F:6B:FA:18:A5:EC:1C` |

### 1. Android Release OAuth client එක හදන්න

1. [Google Cloud → Clients](https://console.cloud.google.com/auth/clients) open කරන්න.
2. Project එක `xhare-511507` බව තහවුරු කරන්න.
3. **Create client → Application type: Android** තෝරන්න.
4. **Name:** `XHARE Android Release`
5. **Package name:** `cc.xhare.xhare_mobile`
6. **SHA-1 certificate fingerprint:** `B3:88:18:2C:98:3F:FC:5D:6F:14:2B:73:B9:9F:6B:FA:18:A5:EC:1C`
7. Optional app ownership verification එක දැන් skip කරන්න පුළුවන්.
8. **Create** කරන්න. Existing clients වෙනස් කරන්න අවශ්‍ය නැහැ.

මෙය console එකේ register නොකළ තෙක් අලුත් production APK එකේ native Google login තහවුරු කළ නොහැකියි. Android Client ID එක `serverClientId` ලෙස code එකට දාන්නේ නැහැ; ඒ සඳහා ඉහත **Web client** එක දැනටමත් සකස් කර තිබෙනවා.

### 2. Test users / public launch

Screenshot එකේ OAuth access test users සඳහා සීමා වී තිබෙන බව සඳහන් වෙනවා. Google Auth Platform → **Audience → Test users** තුළ test කරන Google email addresses add කරන්න. Public launch සඳහා Audience publishing status සහ Branding විස්තර පරීක්ෂා කරන්න. App එකේ අවශ්‍ය scopes `openid`, `email`, `profile` පමණයි.

### Web OAuth redirect and return path (2026-11-30)

The server-side callback rewrite bug is fixed and deployed: `https://a.xhare.cc/?code=...&state=xhareg_...` now redirects to `https://a.xhare.cc/api/auth/callback/google?...` instead of `https://localhost:3800/...`.

The live web OAuth request sends `redirect_uri=https://a.xhare.cc`. In Google Cloud, the **Web OAuth client** `365738308798-6qpp6u24caiph6keih00dp5otn4u85qi` must have exactly `https://a.xhare.cc` under **Authorized redirect URIs**, with no trailing slash. Until that console entry is made, it is the only remaining cause of `Error 400: redirect_uri_mismatch`. If the OAuth consent screen is in Testing, add the signing-in account as a test user or publish the app.

Password and Google login preserve a safe relative `next` path, returning users to the article they tried to open. Unsafe or absolute URLs are rejected.

## Phone notifications සඳහා Firebase පියවර

මෙහි Firebase භාවිතා කරන්නේ **Cloud Messaging** සඳහායි. XHARE accounts සහ sessions existing NestJS/PostgreSQL backend එකෙන්ම පවත්වාගෙන යනවා.

### 3. Existing Google project එකට Firebase add කරන්න

1. [Firebase Console](https://console.firebase.google.com/) open කරන්න.
2. **Add/Create project** තුළ existing Google Cloud project භාවිතා කරන option එක තෝරා `xhare-511507` select කරන්න.
3. Analytics දැන් enable කිරීම අවශ්‍ය නැහැ.
4. Project overview → **Add app → Android** click කරන්න.
5. **Package name:** `cc.xhare.xhare_mobile`
6. **Nickname:** `XHARE Android`
7. **Register app → Download google-services.json** කරන්න.
8. ඒ file එක මේ exact path එකට save කරන්න:

   `D:\Shopify\Xbunny Tik Tok\apps\mobile\android\app\google-services.json`

9. Console wizard එක finish කරන්න. SDK configuration එක repository එකේ සකස් කර තිබෙනවා; file එක ලැබුණු පසු අලුත් build එකක් අවශ්‍යයි.

### 4. OVH server එකේ FCM credentials (completed 2026-11-30)

Firebase Admin SDK credentials are deployed to a restricted server-side configuration directory (directory mode `0700`, file mode `0600`). The worker `.env` sets `FCM_SERVICE_ACCOUNT_FILE` to that location, and the restarted worker loads it; the compiled provider reports configured=true. The private key was not pasted into chat and remains excluded from Git and Docker.

Firebase → Project settings → Cloud Messaging තුළ **Firebase Cloud Messaging API (HTTP v1)** enabled කර ඇත. Legacy server keys අවශ්‍ය නැහැ. Service-account OAuth token exchange against `https://oauth2.googleapis.com/token` with the `firebase.messaging` scope returned HTTP 200.

### 5. Phone එකෙන් test කරන්න

1. Release client register කර Firebase configuration සහිත අලුත් APK එක build කරන්න.
2. පැරණි app එක debug certificate එකෙන් sign කර තිබේ නම් අලුත් release key එකෙන් sign කළ APK එක එයට update ලෙස install කළ නොහැකියි. එවැනි අවස්ථාවක පමණක් පැරණි app එක uninstall කර අලුත් APK එක install කරන්න. Server එකේ account/content පවතින අතර local login නැවත කරන්න වෙනවා.
3. Google login button එකෙන් Android account picker එක open වෙන බව පරීක්ෂා කරන්න.
4. Existing website account එකේ profile/content app එකෙන් ලැබෙන බව තහවුරු කරන්න.
5. Android notification permission ඉල්ලූ විට allow කරන්න. Settings → Notifications තුළද enable කළ හැකියි.
6. App එක background කර message/creator alert එකක් controlled test account එකකින් යවන්න.
7. Notification එක tap කළ විට app එකේ Notifications screen එක open විය යුතුයි.
8. Logout කළ පසු ඒ device එකට පරණ account notifications නොලැබෙන බව පරීක්ෂා කරන්න.

## Build and signing

```powershell
cd "D:\Shopify\Xbunny Tik Tok\apps\mobile"
flutter pub get
flutter test
flutter analyze
flutter build apk --release --build-name=1.0.2 --build-number=3
flutter build appbundle --release --build-name=1.0.2 --build-number=3
flutter build web --release --base-href /mobile/
```

Build outputs:

- APK: `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`
- AAB: `apps/mobile/build/app/outputs/bundle/release/app-release.aab`
- Flutter web: `apps/mobile/build/web/`

The live APK is version `1.0.2+3`, signed with upload SHA-1 `B3:88:18:2C:98:3F:FC:5D:6F:14:2B:73:B9:9F:6B:FA:18:A5:EC:1C`, at `https://a.xhare.cc/downloads/xhare-android.apk` (HTTP 200 with the correct package MIME type and length). The new AAB at `apps/mobile/build/app/outputs/bundle/release/app-release.aab` is for Play upload and has not been uploaded.

The upload keystore is `.secrets/xhare-upload.jks`; its alias/password backup is `.secrets/android-signing-backup.json`. `apps/mobile/android/key.properties` connects Gradle to this key. These files are ignored by Git and Docker. Keep an encrypted offline backup of both key and credentials; reuse the same key for subsequent releases.

Release builds require private signing configuration and block cleartext HTTP. Debug builds retain local HTTP support. Android minimum SDK is 24 for the Firebase SDK used here.

When distributing through Google Play App Signing, register **Google Play's app-signing certificate SHA-1** as another Android OAuth client in the same project. The upload certificate used for local APKs and the Play-distributed signing certificate can differ. Upload the AAB to an internal test track before production review.

## Authentication implementation

- `google_sign_in` 7.2 obtains a Google ID token through Android Credential Manager.
- Only that signed token is posted over HTTPS to `/api/v1/auth/oauth/google/token`.
- The API uses Google's supported auth library to validate signature, audience, issuer and expiry; it requires verified email.
- Identity lookup uses Google `sub` before considering email linking. Automatic email linking is limited to Google-controlled Gmail/Workspace addresses; other existing email accounts require separate account linking.
- Deleted/suspended users are rejected. Unique-key races retry identity lookup.
- Web and Android reuse the same identity/account resolution.
- Access and refresh tokens bind to a session ID; refresh uses an atomic single-use claim and logout revokes the session. Existing website tokens remain compatible until refreshed.
- Android persists XHARE credentials through the existing token store and initializes the user's existing profile, sockets and preferences.
- No OAuth client secret or Firebase service-account private key is embedded in the app.

## Article access gate

Deployed to the API and web, and included in the `1.0.2+3` APK.

- A post is gated when it has attachments, is RESOURCE/COLLAB/collab, or has more than 520 plain-text characters. Short posts remain public.
- Anonymous requests receive a teaser of at most 320 characters with `requiresAuth=true`, `isLongForm=true`, and no attachments or collab entries. Authenticated requests receive the full body and attachments. The gated attachment download endpoint returns 401 without auth.
- Applies to `GET /posts`, `/posts/:id` (including related posts), community post/feed endpoints and discovery feeds. Private communities keep their existing lock behavior.
- The web article page shows the teaser and “Sign in to read the full article”; mobile `PostDetailScreen` does the same, refetches the full post on open and after sign-in, and does not record a full read for teaser-only views. Web cache headers are `private, no-store`.

## Email and notification behavior

- New signup queues one welcome/verification email with five attempts and exponential backoff. Google signup queues a welcome email; existing-user login does not send another welcome.
- SES SMTP uses dual-stack `.api.aws` endpoints. The OVH IPv4 route to SES timed out during verification; the IPv6 connection authenticated successfully.
- New public videos and standalone posts notify followers. Private/suspended/deleted creators, blocks and mutes are excluded. Edits do not generate repeated alerts for the same content ID while the retained job exists.
- Active announcements addressed to `ALL` generate product-update alerts. Other announcement audiences are not broadcast by this scheduler.
- Users absent for at least 72 hours and active within the preceding 30 days are eligible for a reminder. Never-used demo accounts are excluded. A reminder is deduplicated by the user's last activity timestamp and retained for 30 days; a returning visit creates a new absence period.
- Promotions and interaction preferences are checked again by the worker. Activity emails require a verified recipient address and `emailDigest` enabled, and are capped at one per user per 24 hours. This is an activity alert rather than an aggregated multi-item digest.
- Activity emails contain preferences and a signed unsubscribe link. GET shows confirmation; POST changes only the email-digest preference. Welcome/verification mail is separate from activity email preferences.
- Worker retries do not create repeated in-app rows, and successful delivery channels have receipts so another channel's retry does not repeat them.
- Android FCM supports permission requests, token registration/refresh, notification taps and logout cleanup. Missing Firebase configuration leaves sign-in usable and does not claim push is enabled.

`ENGAGEMENT_NOTIFICATIONS_ENABLED=true` enables the scheduled creator, product and inactivity jobs. Content cursors start at activation so old content is not broadcast. Inactivity delivery is checked again at processing time to avoid reminding a user who has returned.

SMTP acceptance is verified. AWS SES account status is Healthy in Asia Pacific (Sydney), with production sending at 50,000 emails/24h and 14/s, so production access is confirmed. Inbox placement and deliverability still require monitoring; a mailbox-simulator acceptance does not establish delivery to every real recipient.

## Deployment and verification record

The active site is `https://a.xhare.cc`. OVH source root is `/home/ubuntu/axhare`, with PM2 processes `axhare-api`, `axhare-worker` and `axhare-web`.

Only the selected auth/mail/notification source changes were deployed. The existing live dependency lock was retained and extended on the server. API and worker were first built and tested in `/home/ubuntu/axhare-native-auth-x48l2znr`; no database migrations were required.

Backup: `/home/ubuntu/axhare-backups/native-auth-20261130T104125Z`. It includes the previous selected source files, private environment files, dependency lock and API/worker build outputs. Previous active build directories also remain as `apps/api/dist-before-native-auth` and `apps/worker/dist-before-native-auth`.

The article-gate backup is `/home/ubuntu/axhare-backups/article-gate-20261130T130934Z` (old sources, API dist and web `.next`).

### Completed 2026-11-30

- Firebase Android app `cc.xhare.xhare_mobile` is registered in project `xhare-511507`; `google-services.json` is installed at `apps/mobile/android/app/google-services.json` and remains git-ignored (not committed). Sender ID is `365738308798`; app ID is `1:365738308798:android:b90636e2dfb10eb6475aef`; the web OAuth client audience remains `365738308798-6qpp6u24caiph6keih00dp5otn4u85qi.apps.googleusercontent.com`.
- Firebase Cloud Messaging API (HTTP v1) is enabled. Admin SDK credentials are deployed to a restricted OVH configuration directory (directory mode `0700`, file mode `0600`); the worker `.env` sets `FCM_SERVICE_ACCOUNT_FILE` to that location, and the restarted worker's compiled provider reports configured=true. A service-account OAuth token exchange against `https://oauth2.googleapis.com/token` with the `firebase.messaging` scope returned HTTP 200; no token or key values are recorded.
- Email transport provider reports configured=true; `emailLog` has 3 `WELCOME/SENT` rows (latest `2026-11-30T10:44:16Z`). `ENGAGEMENT_NOTIFICATIONS_ENABLED="true"` is set in the API environment; creator/announcement fan-out runs every minute and the 72-hour inactivity job runs hourly at minute 15. No device tokens were registered at deployment, so phone push receipt still requires a phone login.
- The web callback rewrite is deployed and verified: Google returns to `https://a.xhare.cc/api/auth/callback/google?...`, not `https://localhost:3800/...`.
- The article gate is deployed to the API and web and included in the new APK. A live anonymous check on `cpost_xh_xh_1081` returned a 320-character teaser, `requiresAuth=true`, empty attachments, and attachment download returned 401. An authenticated check with a temporary account returned the full 4,081-character body and one attachment; the temporary account and associated rows were fully removed.
- The live APK is `1.0.2+3`, signed with upload SHA-1 `B3:88:18:2C:98:3F:FC:5D:6F:14:2B:73:B9:9F:6B:FA:18:A5:EC:1C`, at `https://a.xhare.cc/downloads/xhare-android.apk` (HTTP 200, correct package MIME/type/length). It contains `gcm_defaultSenderId=365738308798`, `google_app_id` and `default_web_client_id`; the merged manifest contains `XhareMessagingService`, `POST_NOTIFICATIONS`, channel `xhare_activity` and icon `ic_notification`.
- The new AAB `apps/mobile/build/app/outputs/bundle/release/app-release.aab` is built for Play upload and has not been uploaded.
- AWS SES account status is Healthy in Asia Pacific (Sydney), with production sending at 50,000 emails/24h and 14/s.

Verified:

- 25 API tests covering Google verification, account reuse, blocked accounts, races, session rotation/revocation, scheduling and unsubscribe, plus 10/10 new article-gate tests; API typecheck and build passed.
- 5 worker policy tests covering opt-out, category preferences, HTML escaping and verified-recipient filtering.
- 14/14 Flutter tests passed, covering native-token exchange/cancellation, rejected-session handling, push registration/permission/logout and existing app rendering.
- Flutter analysis passed with no issues.
- Flutter web release build and Next.js web build passed.
- API and worker builds/tests passed in OVH staging.
- Live API readiness reports PostgreSQL and Redis up.
- Public API readiness passed with the actual mobile User-Agent.
- Live simulator signup, mobile password login, profile loading, refresh rotation/replay rejection and logout revocation passed.
- Signup → queue → SES welcome delivery was accepted by the AWS mailbox simulator. The temporary test account was removed.

Still requires user-controlled testing/configuration:

- Add `https://a.xhare.cc` to the Web OAuth client Authorized redirect URIs (no trailing slash), and add the signing-in account as a test user or publish the consent screen.
- Confirm the Android release OAuth client matches the release SHA-1, then test Google sign-in on the phone (and push receipt after a device token registers).
- Register Google Play App Signing SHA-1 and upload the new AAB to an internal test track.
- Monitor SES inbox placement and deliverability.

Official references: [Flutter Google Sign-In](https://pub.dev/packages/google_sign_in_android), [Google ID token verification](https://developers.google.com/identity/sign-in/web/backend-auth), [Firebase Android setup](https://firebase.google.com/docs/android/setup), [Google Play signing](https://developer.android.com/studio/publish/app-signing), [SES IPv6 support](https://aws.amazon.com/about-aws/whats-new/2025/05/amazon-ses-ipv6-calling-ses-outbound-endpoints/).