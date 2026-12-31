ITGEL — local learning edition
Use Node.js 26. Double-click start.cmd and keep the window open.
Visit http://127.0.0.1:3002/ on this PC. Stop with Ctrl+C.
Existing local users can still sign in with a password. New accounts use Google and a one-time invitation.
Use a separate private browser window for a second account. Reopen Чат to refresh the people list.
All normal tabs share one login. Reload after switching accounts.
Feed posts are visible to all local visitors. Chat checks participants on the server.
Use fictional data only. No end-to-end encryption. Anyone with access to private.sqlite can read saved content. Never share that file.
Up to 10 attachments per post or message. 25 MB per photo, 250 MB and 3 minutes per video. Try JPEG, PNG, WebP, GIF, MP4 or WebM.
Keep uploads/ and private.sqlite together and private. New attachments stream from disk. Unattached files expire after 24 hours. Keep it small and local. Do not expose this server to the internet.
Start learning in dist/index.html, then style.css and app.js. server.cjs handles accounts and SQLite.


Friends require mutual acceptance. Old follows do not count as friends.
Groups are public. Membership is required to write a post or reply.
Settings can limit new direct messages to friends. Existing chat history remains.
Account reports are saved in private.sqlite. Only trusted PC operators should have filesystem access.
Open reports.cmd to view the open queue. Reports are not sent to any external service.
In a terminal in this folder, replace 42 with a report number:
node review.cjs dismiss 42
node review.cjs suspend 42
node review.cjs restore USERNAME
Suspension prevents access to the account. Existing content remains. Reporters see open/closed only.
New direct messages default to friends only unless a preference was saved. Blocking removes friendship and stops new messages and requests. Public posts and previous messages remain visible. Upload signatures are checked, without malware scanning. No age verification or end-to-end encryption. Keep this version local.
Private chat photos open in a watermarked viewer. View once is optional for photos only and is consumed at first authorized retrieval, even if interrupted. The viewer closes after 15 seconds or on focus loss. This cannot prevent screenshots, recordings or copying by the viewer. Videos and public attachments are excluded.
Unread counts are private. Chat text drafts stay in memory in the current tab only. Switching conversations asks before discarding attachments. Change password in Settings to revoke other sessions. Edit updates your own public post text without changing attachments or original posting time.

Google sign-in setup
1. In Google Cloud, configure Google Auth Platform branding and audience. Add test users while in testing.
2. Create a Web application OAuth client. Add http://127.0.0.1:3002 to Authorized JavaScript origins. Use this exact address to open the app.
3. Save the public client ID alone in google-client-id.txt beside server.cjs. Never include a client secret. Refresh the app after saving. The server needs internet access to verify Google tokens.
4. Run invite.cmd locally as the site operator. It prints one code valid for seven days. Give it privately to one person. Anyone with the code and a verified Gmail account can redeem it first.
5. Sign up with a username, code and Google. Sign in later with Google. Existing users can link a Google identity from Settings with their existing Itgel password.
No mailbox permission or Google account age is requested. This does not verify the age of the person or address.
Keep private.sqlite, uploads and local configuration out of shared archives.
Communities are public, with members-only rosters, posting and replies. Creators can edit cover themes and descriptions. Community UI starts at communityPage() in dist/app.js. Styles are grouped at the end of dist/style.css.

Respect policy
Review rules.json with fluent moderators before inviting others. Restart after editing it. Whole words and phrases are normalized for case, punctuation and Unicode. A match rejects text, ends all sessions and locks the account for 24 hours. A third lifetime strike removes the account from use and public listings indefinitely. This is reversible administrative removal, not database erasure. Stored data, previous references and login reservations may remain. No retroactive scans. Report descriptions are exempt. See the media screening policy below.
Run reports.cmd locally to see incident numbers, time, channel and account. An administrator can correct a false match using node moderation.cjs correct 42 in this folder, substituting the incident number. Other valid strikes and separate suspensions remain.
Only a Google account ID and keyed Gmail fingerprint are used to reserve a linked identity. Keep private.sqlite.mailkey private and backed up with private.sqlite. Gmail dots and plus aliases are normalized. Accounts without a linked Gmail cannot reserve an address.
Night mode uses an original Brooklyn skyline. Switch themes with the sun or moon button beside the language selector. The preference is stored in this browser.


Discussions are public. Anonymous names are hidden from readers. The site operator can identify authors. Reporting works on posts and replies. No public karma, downvotes or adult section.
Media screening applies to new uploads, including private chat. NSFWJS MobileNetV2 runs locally before publication. Still images are resized, videos and animated GIFs sampled at one frame per second, up to 180 frames. Unsupported or unscannable files are rejected. Audio, text inside images, past uploads and unsampled frames are not reviewed. Do not treat this classifier as reliable protection for minors.
A combined Porn + Hentai score of 0.995 or higher on a scanned frame removes the upload and disables the account without waiting for three strikes. Lower flags (0.35 explicit or 0.65 suggestive) reject the file alone. Scores are not guarantees. No flagged image is stored as evidence. Administrative corrections use the existing incident number. Account removal is reversible and Google identity reservations remain.
Signed-in users can open Profile from the header. Profile details default to friends only and are optional. Username and public posts remain public. Initials and built-in cover themes replace profile photos. Sign out from Settings.
Phone navigation uses Home, Friends, Groups, Chat and More. More contains Discussions, Search, Saved, Settings and topic shortcuts. This local server is accessible on this computer only.
