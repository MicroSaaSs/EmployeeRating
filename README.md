# E-ProRate

E-ProRate is a service for private peer feedback. Sign in with LinkedIn to create an account or return to your existing one. Add your own work history to rate colleagues whose dates overlap at the same company. The React client and NestJS API share one origin, and PostgreSQL stores the account and feedback data.

[Launch plan](E-ProRate_Launch_Plan.md) · [Original investigation](E-ProRate_Adjustment_Plan.md)

## Run locally

Use the Node version in `.nvmrc`. Docker Compose starts a development-only PostgreSQL instance. You can also use an existing development database with a dedicated `DATABASE_URL`.

```sh
nvm use
npm ci --prefix client
npm ci --prefix server
docker compose up -d --wait db
cp server/.env.example server/.env
npm run build --prefix server
npm run db:migrate --prefix server
```

Enter your LinkedIn OpenID Connect app's client ID and secret in `server/.env`. Register `http://localhost:4028/api/auth/linkedin/callback` as its OAuth redirect URL. LinkedIn credentials are needed for live sign-in. The landing page and tests can run with an empty LinkedIn configuration.

Run the API and client in separate terminals.

```sh
npm run dev --prefix server
npm start --prefix client
```

Open `http://localhost:4028`. Vite sends requests under `/api` to the NestJS server on port `3000`. For same-origin production-mode serving, build the client and run the compiled server from the `server` package. The process serves `client/build` by default.

## Administration

Run these commands from the repository root after building the server.

| Task | Command |
| --- | --- |
| Create a single-use participant invite | `npm run pilot:admin --prefix server -- invite` |
| Create a single-use operator invite | `npm run pilot:admin --prefix server -- invite --operator` |
| Prune expired sessions, OAuth attempts, invites, and rate-limit buckets | `npm run pilot:admin --prefix server -- prune` |
| Match a spelling variant to an existing company | `npm run pilot:admin --prefix server -- link-company-name "Company" "Company Inc."` |
| View aggregate activity counts | `npm run pilot:admin --prefix server -- metrics` |
| Fulfill an authenticated account removal request | `npm run pilot:admin --prefix server -- remove-account <user-id>` |

Participant invitations are optional. Accepting a valid single-use invitation links it to the verified LinkedIn account used to sign in. If the member already has an E-ProRate account, their account and work history are reused. Treat invite links like credentials and share each directly with its intended recipient. They expire after seven days. Operator invitations can create an operator account on first sign-in and do not promote an existing participant.

After signing in, the dashboard shows your overall and category averages from received ratings, along with shortcuts to work history and colleagues. LinkedIn profile photos are refreshed at sign-in when available. Any active member can give and receive ratings when saved work dates overlap at the same company. For each rating, choose **Anonymous** or **Show my name to this colleague**. An operator can open **Moderation** to review reports and attribution, hide or reinstate feedback, and pause new submissions. Members can use **Contact support** on their dashboard. Operators can read and reply under **Administration → Support inbox**. The account ID is attached automatically. Confirm any account removal request before running the removal command, which permanently removes the account and its sessions, work history, ratings, and support messages.

Under **Work history → Import from LinkedIn**, choose **Upload a file** for a profile PDF or `Positions.csv`. The browser reads the file and preselects complete new roles. Open a role to edit its details or clear its checkbox to exclude it. Dates shown only as a month or year are estimated, and previously saved roles are marked **Already saved**. Use **Save selected roles** to add the selection together. [Save a profile as a PDF](https://www.linkedin.com/help/linkedin/answer/a541960/) · [Download your LinkedIn data](https://www.linkedin.com/help/linkedin/answer/a1339364/)

Members can add or remove their own LinkedIn profile link under **My work history → LinkedIn profile link**. Search by name or a self-reported LinkedIn profile link returns active colleagues with shared dates at the same employer. Saved employment dates stay private.

**My work history → Import from LinkedIn → Share a LinkedIn tab** uses your normal browser and LinkedIn login:

1. Enter your profile link and select **Open LinkedIn Experience**. This opens the Experience page in a normal new tab.
2. **Share LinkedIn tab** becomes available after step 1. Choose only that tab in the native browser prompt. Windows and entire screens are rejected; audio is disabled.
3. Keep LinkedIn at **100% zoom** for readable text. Drag around the job titles, companies and dates in the preview, excluding logos and the sidebar. Optional zoom controls remain available, with a warning below 85%; shrinking a long history into one screen can lose text.
4. **Continuous — scroll in this preview** is the default. Select **Start reading**, grant the browser's permission to control the shared tab, then scroll over the preview and pause at each job header. There is no need to switch tabs. **Enable scrolling in preview** also lets you enable control before reading. The API forwards real wheel/trackpad gestures and intentionally rejects unattended/synthetic scrolling. Browsers without this feature show a clear fallback. The app requests **no focus change** after tab selection when the browser supports it. **One visible view** remains an optional mode that stops automatically.
   Recognition waits for stable, changed views. It detects date rows and re-reads compact job headers separately at higher resolution so descriptions/media-card captions do not replace job titles. Grouped roles retain their shared employer; locations, skills, compact duration labels and disconnected recommendations are excluded from role fields. Clipped or unreadable date rows prompt another overlapping view instead of adding a false role. Unreadable dated headings remain flagged drafts with required fields to complete, and clearer overlapping captures replace those placeholders. English is the default; English and Russian is also available. Images and recognized text stay in browser memory.
5. Select **Stop and review** at any time, including during recognition. This stops sharing immediately and unlocks draft review. Correct the last recognized view or discard incorrect rows as needed, then select **Review captured roles**. Existing entries are marked **Already saved**. Nothing is added until you save a reviewed entry.

**Stop and review**, **Cancel sharing** during preview, the browser's native stop control, leaving the page, successful handoff to review, a five-minute timeout, or reaching 30 different captured views ends capture and releases its tracks. Draft roles remain available in the current page for review after capture stops. Refreshing or leaving the page discards unsaved captures. Use desktop Chrome or Edge if sharing is unavailable in an embedded browser. Browser permission is required each time; the app cannot silently choose a tab or inspect its cookies/HTML.

The unsuccessful hosted-browser and direct-public-request import routes were removed. No browser worker service, extra LinkedIn login, extension, or browser-launch quota is required for tab sharing. The existing PDF/CSV import remains available. OCR can misread dates or company names, so review is required.

On **Find colleagues**, search for a shared draft by name or LinkedIn profile link. Use **Add a colleague** to start one if needed. Enter the LinkedIn link and name, then add roles manually or import them from a shared tab or saved PDF. Each LinkedIn URL has one shared draft. Members can review its history, edit it, or create their own invitation link to send to the colleague. Ratings still require overlapping dates at the same employer. Ratings to a shared draft are delivered after ownership verification.

Opening a shared invitation and signing in leads to **Claim this profile**. A member who signed in directly can also open the draft and claim it. The claimant reviews the history, places their verification code in the draft’s LinkedIn profile About section, and submits it. Under **Administration → Ownership**, an administrator checks that profile and enters the code displayed there. Approval transfers the roles and ratings to the claimant’s existing account. Draft roles that exactly match saved roles are skipped. Work history then becomes private and editable by its owner.

Earlier private drafts appear in your own colleague search and under **Previously saved drafts**. Use **Rate** when your work dates overlap. The rating is delivered after the colleague verifies ownership, and the draft work history stays private. Choose **Create invitation link** to get a single-use link, then copy it and send it privately. Creating a replacement revokes the previous unused link. Use **Share draft with members** to publish the draft separately.

Use **Check shared work dates** to compare reviewed colleague dates with your saved history. The product must work without installing browser extensions. The local [extension prototype](extension/README.md) is deferred; work-history tab sharing uses an explicit browser capture permission rather than LinkedIn's basic sign-in permissions. See the access investigation in [the launch plan](E-ProRate_Launch_Plan.md).

In **Administration**, operators can issue or revoke participant invitations and check aggregate onboarding, rating, and report activity. Copy a new link when it is issued and share it privately. An opening is counted once per rating when the recipient opens the Received view. Account counts cover participants with active access. Rating and report counts reflect the records currently on file. Sign-in counts begin when the activity migration is applied.

Use **Administration → Accounts** to look up a participant by name or account reference and suspend or restore access. Suspension revokes sessions, blocks sign-in, and removes the participant from the directory while keeping their existing ratings and reports. Restoration requires a fresh sign-in. Operators can review the recorded reasons and timestamps in the account's access history.

Use **Administration → Companies** to find a company by its primary name or an existing alias. Choose the primary name, enter the spelling variant, and preview the link. Confirm only when both names refer to the same employer. The link updates matching work history entries and applies to future entries under that alias.

Participants can track their moderation reports in **My ratings → My reports**. Operators can switch between open and resolved reports and see the internal decision history. Each new report preserves the feedback and eligibility evidence at the time it was filed.

## Verify changes

```sh
npm run typecheck --prefix client
npm test --prefix client
npm run build --prefix client
npm run build --prefix server
DATABASE_URL=postgresql://prorate:prorate@127.0.0.1:5432/prorate npm test --prefix server
```

Integration tests use isolated PostgreSQL schemas and a simulated LinkedIn provider. The test database role needs permission to create schemas. CI starts PostgreSQL, applies migrations, builds both packages, and runs the suite.

## Deploy on Heroku

Local development runs through Vite and the local API. Production runs on two Heroku apps with Neon PostgreSQL. The client serves the Vite build and forwards `/api/*` to the NestJS app over HTTPS. The browser uses the client origin for its session cookies and LinkedIn callback.

| Production app | GitHub deploy branch | Heroku URL | Build and release |
| --- | --- | --- | --- |
| `e-prorate-client` | `main-client` | https://e-prorate-client-001e23c9f3dd.herokuapp.com | Builds Vite and starts the client web server |
| `e-prorate-api` | `main-server` | https://e-prorate-api-0d22d646f7b1.herokuapp.com | Builds NestJS, applies migrations during release, and starts the API |

1. Set `EPRORATE_HEROKU_ROLE=client` on the client and `EPRORATE_HEROKU_ROLE=api` on the API. Set `CLIENT_APP_URL` on both apps to the client HTTPS origin without its trailing slash. Set `API_UPSTREAM_URL` on the client to the API HTTPS origin. Generate a shared 32-byte hex secret and store it as `CLIENT_PROXY_SECRET` in both apps' Config Vars.
2. Use the direct Neon endpoint. Create the `eprorate` schema as the database role that runs the API and migrations. Set `DATABASE_URL` on the API with `sslmode=verify-full` and the URL-encoded connection option `options=-c%20search_path%3Deprorate`. Set `PGSSLMODE=verify-full`, `TRUST_PROXY_HOPS=2`, `LINKEDIN_CLIENT_ID`, and `LINKEDIN_CLIENT_SECRET` on the API. Keep `server/.env.production` local and use Heroku Config Vars at runtime. [Neon connection instructions](https://neon.com/docs/connect/connect-from-any-app)
3. Set `LINKEDIN_REDIRECT_URI` on the API to `https://e-prorate-client-001e23c9f3dd.herokuapp.com/api/auth/linkedin/callback`. Register the same value in the LinkedIn Developer Portal under **Auth → Authorized redirect URLs**. Add `http://localhost:4028/api/auth/linkedin/callback` for local sign-in. Enable `heroku features:enable http-router-no-log-query --app APP_NAME` on both apps. [LinkedIn authorization-code flow](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow) · [Heroku log query redaction](https://devcenter.heroku.com/changelog-items/3646)
4. Connect both apps to the GitHub repository and enable automatic deploys for the branches above. Push the release commit to `main-server` first. Confirm the API release and `/api/health`, then push the same commit to `main-client`. Confirm `/api/health` through the client origin as well.
5. Generate private links with `heroku run --app e-prorate-api -- 'cd server && node dist/cli.js invite'`. Append `--operator` after `invite` inside the command for the operator's link. Before inviting the pilot cohort, use two test accounts to verify real LinkedIn sign-in, session persistence across an API restart, work history, overlap, anonymous ratings, reporting, moderation, and logout.

### Admin app on Heroku

The separate admin frontend uses the existing API and database. It shows daily account and rating activity, the support inbox, API 5xx responses, and operator actions. Error events contain the route template, status, and duration. Heroku router and dyno logs remain in Heroku.

- Configure `e-prorate-admin` with `EPRORATE_HEROKU_ROLE=admin`, `ADMIN_APP_URL=https://e-prorate-admin-ac8ef411028d.herokuapp.com`, and `API_UPSTREAM_URL` matching the member client's API origin. Set the same `ADMIN_APP_URL` on `e-prorate-api`. Generate a separate 32-byte hex `ADMIN_PROXY_SECRET` shared by the admin and API apps.
- Set the same public `ADMIN_APP_URL` on the member frontend so its Administration link opens the admin app. LinkedIn OAuth is used by the member site.
- Enable `http-router-no-log-query` on the admin app. Deploy the API first so migrations `016_admin_operations.sql`, `017_admin_passwords.sql`, and `018_env_admin_credentials.sql` are applied. The `prune` command removes API error and admin action records older than 90 days when run.

Set the credentials under **Settings → Config Vars** on `e-prorate-api`.

| Key | Value |
| --- | --- |
| `ADMIN_USERNAME` | A username of 3–64 letters, numbers, periods, underscores or hyphens |
| `ADMIN_PASSWORD` | A private password of 15–256 characters |

The API release automatically provisions the operator, or adopts an existing operator with the matching admin username during initial setup. Changing either value signs out the previous admin sessions. Removing either value disables admin sign-in. Heroku restarts the API when these settings change.

### Import LinkedIn connections

In **Connection imports**, load LinkedIn's `Connections.csv`. It contains company and title fields without employment dates. Upload saved profile PDFs together to match unique names or attach a PDF to one profile. Review the extracted roles before importing. The importer selects profiles with dated roles by default and fills the work history of your matching private drafts that have no roles or invitation. Turn on **Include profiles without dated work history** to import connection records as private drafts. Each batch holds up to 100 profiles. [Export your LinkedIn connections](https://www.linkedin.com/help/learning/answer/a566336/)

The screen can export the reviewed data as CSV or download a JSON migration file. The CLI validates that file by default. Add `--apply` to write private colleague drafts for the specified active operator. Retrying the same file uses the original batch IDs.

```sh
npm run pilot:admin --prefix server -- import-connections OPERATOR_UUID /absolute/path/to/linkedin-profile-import.json
npm run pilot:admin --prefix server -- import-connections OPERATOR_UUID /absolute/path/to/linkedin-profile-import.json --apply
```

## Deploy with the container

1. Prepare an HTTPS origin and managed PostgreSQL database for each environment. Enable LinkedIn OpenID Connect and register `https://YOUR_DOMAIN/api/auth/linkedin/callback` on the corresponding LinkedIn app.
2. Build the container with `docker build --build-arg VITE_SUPPORT_EMAIL=support@example.com -t e-prorate .`. Supply the database URL, `CLIENT_APP_URL`, LinkedIn client ID and secret, and callback URL through your host's runtime secret store. Set `TRUST_PROXY_HOPS` to the actual number of trusted hops if the host restricts direct access and overwrites forwarded headers. Use the database provider's TLS connection settings. Omit query strings from proxy access logs for the LinkedIn callback.
3. Use `node dist/cli.js migrate` as the pre-deploy command from the image's server directory. Run the image behind the host's TLS endpoint with port `3000` as the default target. Configure readiness checks on `/api/health`.
4. Set up database backups, retention, alert delivery, and scheduled pruning via `node dist/cli.js prune`. Verify a backup restore in an isolated database. Keep the previous image available for rollback and assess database compatibility before rolling back a release.
5. Redeem real LinkedIn invitations with two test accounts before inviting the pilot cohort. Verify sign-in, session persistence across a restart, work history, overlap, anonymous rating, reporting, moderation, and logout.
