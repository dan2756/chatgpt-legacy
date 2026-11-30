# ChatGPT Legacy

ChatGPT as it looked on launch day, November 30, 2022, connected to today's models.

The interface is rebuilt from the real launch-week site: its stylesheets, page structure, icons and wording. You chat with current models, or pick older ones, through your own OpenAI account.

**Try it: [chatgpt-legacy.vercel.app](https://chatgpt-legacy.vercel.app)**

> Unofficial fan project for ChatGPT's fourth birthday. Not affiliated with or endorsed by OpenAI.

## Two ways to use it

| | Website | Desktop app |
| --- | --- | --- |
| How | Open [chatgpt-legacy.vercel.app](https://chatgpt-legacy.vercel.app) | `npx github:dan2756/chatgpt-legacy --open` |
| Sign in with ChatGPT (uses your ChatGPT plan) | No | Yes |
| OpenAI API key | Yes | Yes |

Sign in with ChatGPT only works in the desktop app. OpenAI's sign-in flow for open-source apps sends you back to a server on your own computer (`127.0.0.1`), and it doesn't let tokens sit in the browser. A public website would need OpenAI's approval as a partner.

### Desktop app

Requires Node 20 or newer.

```sh
npx github:dan2756/chatgpt-legacy --open
```

Or from a clone:

```sh
git clone https://github.com/dan2756/chatgpt-legacy
cd chatgpt-legacy
npm install
npm start
```

It runs at `http://127.0.0.1:1455`. If that port is busy, it tries the next ones up to 1465. Your sign-in is saved in `~/.chatgpt-legacy/`, which only your user account can read.

### Website

The site works with an OpenAI API key. The key is saved in an encrypted, HttpOnly cookie in your browser. It passes through the site's server on its way to OpenAI and is never stored there. **Log out** deletes the cookie.

## Signing in

**Sign in with ChatGPT** (desktop) follows OpenAI's [ChatGPT plan usage flow](https://developers.openai.com/siwc/token-sharing-open-source):

- The first time, it registers "ChatGPT Legacy" as an app on your account. You approve this on OpenAI's site.
- Messages count toward your ChatGPT plan's usage limits. The app shows "Using ChatGPT plan · Manage usage" in the sidebar.
- It refreshes your session automatically. **Log out** revokes it.

**Use API key** (desktop or website) works with any OpenAI API key. Usage is billed to that API account.

## Models

The sidebar's model item opens a picker with two groups:

- **Latest:** the newest GPT generation available to you.
- **Legacy:** everything older, such as GPT-5.6 next to GPT-6.2 on a ChatGPT plan. An API key can reach as far back as the key allows, for example `gpt-4o`, `gpt-4`, `gpt-3.5-turbo`, `gpt-3.5-turbo-instruct` and the GPT-3 base model `davinci-002`.

Each model is sent to the API it needs:

| Models | API |
| --- | --- |
| GPT-5 and newer, o-series, anything unrecognized | Responses |
| `gpt-3.5-turbo`, `gpt-4`, `gpt-4-turbo`, `gpt-4o`, `gpt-4.1` | Chat Completions |
| `gpt-3.5-turbo-instruct`, `davinci-002`, `babbage-002` | Completions, with a `User:` / `ChatGPT:` transcript |

If OpenAI says a model belongs on a different API, the request is retried there once.

The picker also has **"Answer like Nov 2022 ChatGPT"**. It sends the original ChatGPT system prompt: *"You are ChatGPT, a large language model trained by OpenAI. Answer as concisely as possible. Knowledge cutoff: 2021-09…"*

## How close is the copy?

Nothing is redrawn from screenshots:

- `public/css/tailwind-2022-12-02.css` and `public/css/styled-2022-12-02.css` are the production stylesheets from Dec 2, 2022. They come from copies of `chat.openai.com/chat` that people saved that week.
- The page structure, class names, icons, wording and streaming cursor come from those same saved pages. The launch-day stylesheet from Nov 30, 2022 confirmed details such as the 208px sidebar, which was later widened.
- The login page reuses the styles of `/auth/login`, archived by the Wayback Machine on Dec 1, 2022.

To check it, computed styles were read in the browser console from the originals and from this app, then compared value by value:

- Chat layout: 27 elements in light mode (150 values) and dark mode (24 colors).
- Every chat button, including its hover rules (281 values), plus the ‹ 2 / 2 › branch arrows (39 values, against a saved Dec 8, 2022 copy).
- Login page (106 values) and its button hover color.

Every value matched.

What you get, as on day one:

- The sidebar: **Reset Thread**, **Dark Mode / Light Mode**, **OpenAI Discord**, **Learn More**, **Log out**, plus the added model item. There's no chat history list, because launch ChatGPT didn't have one.
- The start screen with **Examples / Capabilities / Limitations**. Clicking an example asks it. That arrived on Dec 15, 2022, two weeks after launch.
- Edit a message with **Save & Submit** / **Cancel**, and switch between answers with **‹ 2 / 2 ›**.
- **Try again**, thumbs up/down with the **Provide additional feedback** window, **Copy code**, the blinking cursor while it types, and the dots in the send button.
- The mobile layout with its slide-out sidebar.

Known differences:

- The original font, Söhne, is licensed and can't be redistributed. Text uses the same fallback fonts the site listed (`ui-sans-serif, system-ui, Segoe UI, …`).
- The login page says "ChatGPT Legacy", offers **Sign in with ChatGPT** / **Use API key** instead of **Log in** / **Sign up**, and notes that it's unofficial.
- Feedback stays in your browser and is never sent anywhere. The current conversation is also kept in your browser. **Reset Thread** clears it.

## Deploying your own copy to Vercel

1. Import the repository into Vercel. `vercel.json` already sets the build and routing.
2. Add an environment variable `SESSION_SECRET`: a random string of at least 32 characters. It encrypts the API-key cookies.
3. Deploy.

## Development

```sh
npm test           # 18 tests: model routing, both sign-in modes, cookie encryption, CSRF and host checks
npm run mock       # a fake OpenAI API on 127.0.0.1:4010
CHATGPT_LEGACY_API_BASE=http://127.0.0.1:4010/v1 npm run dev
```

With the fake API, any key starting with `sk-` works. Keys starting with `sk-plan` get a ChatGPT-plan style model list.

| File | What it does |
| --- | --- |
| `server/app.js` | Routes, page rendering and streaming, shared by both versions |
| `server/local.js`, `server/index.js` | Desktop app: saved credentials, ChatGPT sign-in, loopback-only server |
| `server/hosted.js`, `api/index.js` | Website: encrypted cookie sessions on Vercel |
| `server/auth.js` | Sign in with ChatGPT (PKCE, ID-token checks, refresh, revoke) and API-key validation |
| `server/inference.js` | Model list, routing to the right API, streaming |
| `public/js/app.js` | The 2022 interface |
