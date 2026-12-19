# A guide to every file

Every source file starts with a header explaining its job, and the code is
commented throughout.

| File | What it does |
| --- | --- |
| `compose.yaml` | Docker Compose for any server: host network, `./data`. |
| `zimaos/compose.yaml` | The same for ZimaOS/CasaOS import; downloads the app code from the GitHub release; the starting names, LAN address, WebMail and ad blocker. |
| `Dockerfile` | `node:22-alpine` and the app code. Nothing else is needed. |
| `app/server.js` | Starts the three parts; this app's own pages (names, ad blocking, activity) on port 8092 and at network.local. |
| `app/lib/config.js` | Settings from environment variables. |
| `app/lib/util.js` | HTML escaping, reading forms and cookies, responses, CSRF tokens, the home-network check, name rules. |
| `app/lib/store.js` | `network.json`: the names and the activity list; looking up a host name. |
| `app/lib/mdns.js` | The multicast DNS responder that answers for the .local names. |
| `app/lib/proxy.js` | The port-80 server that passes each visit on to the right app (WebSockets too), and the "is it answering?" check. |
| `app/lib/signin.js` | Sign-in for the administrator, shared with the other home apps: through the Accounts app when `ACCOUNTS_URL` is set (with a scrambled copy of the list, so sign-ins work while Accounts is off), else with WebMail accounts (with a 30-day offline fallback), else Network's own admin password. Sign-ins are kept across restarts in `sessions.json` (hashed ids only). |
| `app/lib/views.js` | The HTML of every page. |
| `app/lib/icons.js` | The shared "Classic Live" icon set and app logos. |
| `app/public/classic.css` | The shared "Classic Live" theme. |
| `app/public/style.css` | This app's own styles. |
| `app/public/app.js` | The "Are you sure?" question before removing a name. |
| `app/public/icons.js` | The icon set for the browser. |
| `app/public/dialog.js` | The shared "Are you sure?" and notice boxes, drawn inside the page in the classic look (the browser's own `confirm()` pop-ups don't show in some embedded browsers). Forms with `data-confirm` ask through it. |
| `app/public/icon.svg` | The app's icon (dashboard tile and browser tab). |
