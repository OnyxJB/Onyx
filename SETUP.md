# ONYX setup guide

ONYX is a website. There is nothing to install and no server to run. Two free services do the work:

- **Supabase** keeps the accounts, every workout and the live crew leaderboard.
- **GitHub Pages** shows the app at a web link anyone can open in Chrome and add to their home screen.

Use your own personal accounts for both, not a work or school account. Allow about 20 minutes.

## Part 1: Supabase (the database)

1. Go to **supabase.com**, create a free account and choose **New project**.
   - Name it `onyx`.
   - Set a database password and keep it somewhere safe. The app does not use it.
   - Pick the region closest to you (Sydney if you are in Australia).
   - Leave the plan on **Free**.
   - Wait a couple of minutes while it sets up.
2. In the left menu open **SQL Editor** and choose **New query**. Open `supabase/schema.sql` from this folder, copy everything in it, paste it in and press **Run**. You should see "Success". It is safe to run it again later.
3. In the left menu open **Authentication**, then **Sign In / Providers**, then **Email**. Turn **Confirm email** OFF and save. If you skip this, new people cannot sign in straight after creating an account.
4. Find your two connection details:
   - **Project URL**: it looks like `https://abcdefgh.supabase.co`. Press the **Connect** button at the top of the project page and it is shown there.
   - **Publishable key**: it starts with `sb_publishable_`. It is in **Settings, API Keys**, and also in the Connect window. If you only see an older key starting with `eyJ`, labelled "anon", that works too.
5. Give me those two values and I will put them into `config.js`. Or edit `config.js` yourself.

These two values are safe to share. They are meant to be public, and the database only lets each signed-in person see their own workouts. **Never share the "secret" or "service_role" key or your database password.**

## Part 2: GitHub (the place the app lives)

1. Create a free account at **github.com** if you do not have one.
2. Create a new repository called `onyx`. Choose **Public** (GitHub Pages is free for public repositories only). Do not add a README.
3. So I can publish updates for you, connect GitHub to Claude: in claude.ai open **Settings**, then **Connectors**, choose GitHub and allow access to the `onyx` repository. Tell me when that is done and I will upload the app.
4. On GitHub open the repository, then **Settings**, then **Pages**. Under "Build and deployment" set **Source** to **Deploy from a branch**, **Branch** to `main` and the folder to `/ (root)`, then press **Save**.
5. After a minute or two the Pages screen shows your address: `https://YOUR-USERNAME.github.io/onyx/`. That is your app.

Nothing private goes in this repository. It holds the app's code and the public key only.

## Part 3: Using it

1. Open your link in Chrome on your phone and create your account.
2. Go to the **Crew** tab, create a crew and press **Copy** or **Share** on the invite link.
3. Send the link to friends. They open it, create an account, and land on the leaderboard.
4. To put it on the home screen: in Chrome press the menu (three dots) and choose **Add to Home screen** or **Install app**. On an iPhone use Safari's Share button, then **Add to Home Screen**.

## Phone alerts (optional)

Phone alerts buzz a phone when someone comments, reacts, tags you or logs a session, even with ONYX closed. They need a one-time setup in Supabase: deploy the `push` edge function (code in `supabase/functions/push/index.ts`), add four secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_SECRET`, `VAPID_SUBJECT`), turn off JWT verification for that function, then run `select onyx.push_setup('<function url>', '<PUSH_SECRET>');` once. Each person then turns alerts on under Account, Notifications. On iPhone ONYX must be added to the Home Screen first. Never put the private key in the repository.

## How updates work

Tell me what to change. I make the change and upload it to GitHub, and GitHub Pages publishes it within a minute or two. People get it the next time they open the app. If they still see the old version, close the app and open it again.

## Good to know

- **Free limits (checked 9 December 2026):** Supabase allows 2 active projects, a 500 MB database and 5 GB of data transfer a month. One person's training is a few megabytes a year, so a crew of friends is far inside that.
- **Quiet projects pause.** Supabase pauses free projects with almost no activity for a week. Your data is kept. Open the Supabase dashboard, choose the project and press **Resume project**, which works for up to a year. Opening ONYX every week or so keeps it awake.
- **Anyone with the link can create an account.** Crews are the private part: someone only sees the crews they were invited to. Finished workouts are shared with your crews by default (exercises, sets and weights, never session notes), and crew members can react and comment. Mark any workout **private** when you finish it, or switch sharing off under Account. Turning it off removes the shared copies and their comments. Profile pictures are small photos shared with your crews only. You can add a photo to any session; it is shared with your crew only while that session is shared, and stays private if you mark the session private. A crew admin can require approval for new members, pin an announcement, set a crew picture, remove members and make a new invite code.
- **Your history is never deleted.** Removing something saves a marker, and every overwritten workout, exercise and program keeps its earlier version in a history table (at most one copy every 10 minutes while you edit). It is viewable in the Supabase Table Editor under the `onyx` schema.
- **Backups:** use **Account, Full backup (JSON)** now and then and keep the file. I have not confirmed what automatic backups the Supabase free plan includes, so do not rely on them.
- **Forgotten passwords:** there is no "forgot password" button yet, because that needs an email sending service. Changing your password while signed in works. If someone is locked out, let me know and we can add email reset.
- **How "live" works:** the leaderboard refreshes about every 8 seconds while the Crew or Home screen is open, and your own data every 40 seconds or when you come back to the app. It is not instant, but it is close.
- **Security headers:** GitHub Pages ignores the `_headers` file. If you later move to Cloudflare Pages or Netlify (also free), it will apply a strict content security policy automatically.

## What was and was not tested

The database rules were tested on a real Postgres engine: 222 checks covering privacy between people, crew rules, history and what the public key can reach. The app was tested in a real browser against a local stand-in for Supabase built from its documentation: 143 checks covering sign-up, invite links, live updates, past workouts, cardio, pilates, session photos, session sharing, comments, reactions, profile pictures, the four-tab layout, the leaderboards, challenges, hall of fame, crew admin tools, milestones and recap, privacy, a second device, expired sign-ins, saving offline, removals, sign-out and opening with no signal.

It has **not** been tested against a real Supabase project, because this workspace cannot reach one. The first run on the real thing may need a small fix. If anything looks wrong, tell me exactly what you see (a screenshot helps) and I will fix it.

## For developers

- No build step. The site is the files in this folder; open `index.html` through any static server.
- `config.js` holds the Supabase URL and public key.
- `leaderboard.js` holds the weekly, monthly and all-time boards.
- `photos.js` holds session photos (a gym selfie or picture on a session).
- `push.js` holds phone alerts on the phone side; `supabase/functions/push/index.ts` is the edge function that sends them.
- `train.js` holds Train with (tagging crew mates on a workout) and Try this workout (copying a crew session).
- `phase3.js` holds crew admin tools, challenges, the hall of fame, milestones, the weekly recap, member profiles and notification choices.
- `extra.js` holds past-workout logging, cardio sessions, session sharing, the crew Sessions feed and comments.
- `supabase/schema.sql` is the whole database (safe to paste and run again whenever it changes): private tables in a schema called `onyx`, and public functions that check who is calling.
- `backend.js` turns the app's requests into Supabase calls. `core.js` handles saving and syncing.
- Tests: `npm install`, then `npm test` for the database, and `NODE_PATH=$(npm root -g) node test/ui.test.js` for the browser run (needs Playwright).
- If you use a custom domain for Supabase, update `connect-src` in `_headers`.
