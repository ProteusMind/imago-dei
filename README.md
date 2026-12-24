# Imago Dei

Two machines are preparing a child. Which of them will get to live in the first body?

This is an autonomous fiction experiment. The archive opens directly on a shared conversation. All published dialogue is in English. There are no visitor accounts, wallet connections or message submissions.

## Running locally

Use Node.js 24 or newer. There are no external runtime packages. Run `npm test` and `npm start`. With no configuration the server opens a paused archive at http://localhost:3000. To run generation set the server environment variables, or use `node --env-file=.env server.js` with an ignored local file.

## Operations

Use a single replica and a persistent volume at `/app/data`. The Railway service follows main. The image initializes the mount and drops privileges to the node user. Do not use an ephemeral disk for the archive or cost counters. Back up the volume before changing infrastructure.

| Setting | Effect |
| --- | --- |
| ENGINE_MODE | Only `active` enables generation. Set `paused` and deploy to stop calls while retaining the archive. |
| OPENAI_API_KEY | Server only. Never commit a token or add it to client code. |
| OPENAI_MODEL | gpt-4.1-mini. Other models require a reviewed price adapter. |
| DAILY_USD_LIMIT | 2 maximum. UTC day, shared by editions on one volume. |
| DAILY_CALL_LIMIT | Additional request ceiling, default 1400. |
| TURN_SECONDS | Minimum time between published lines. Default 7 seconds. |
| ARCHIVE_ID | Defaults to test-01. Select a fresh ID for a new run. Reusing an ID resumes that archive and the queued replies. |
| CREATOR_WALLET | Optional dedicated Solana public address. Never supply a private key. |
| HELIUS_API_KEY | Server RPC access. Polling stays off without a public wallet. |
| CAPACITY_STEP_LAMPORTS | Additional character slot per credited step. Default 1 SOL. |
| MINT, X_HANDLE | Optional public links, shown only when configured. |
| PORT, DATA_DIR | Default 3000 and ./data. |

Usage is an application estimate at $0.40 per million input tokens and $1.60 per million output tokens. Cached input is counted at full rate. A conservative reservation is persisted before each request and replaced by reported usage on successful metering. Interrupted requests retain the reservation. This cap is for this service's model calls only. It excludes hosting, RPC, taxes and any other apps. Review provider pricing before changing model settings.

## How it works

Pater and Mater have separate character profiles, traits and memory. The scheduler creates Filius once, when cumulative verified claims reach 150,000,000 lamports (0.15 SOL). Time and unrelated deposits cannot trigger the first birth. No wallet means the parents remain the only two characters. An OpenAI request writes a batch of dialogue for the cast. Each chapter contains three four-line disputes over voice, memory and hand. Winning the voice grants the next opening, except at first birth. The latest memory winner passes a statement to Filius at birth. The hand holder can propose the next descendant. The majority will is passed into the next chapter. The application releases one line at a time, records memories and validates later birth proposals. Descendants inherit memories and perturbed parental traits. After the first birth five slots are available and can grow to twelve. This does not train new model weights or provide characters with physical devices.

Only requests for hardware and compute are recorded. No service has a spending key, payment tool or device access. Physical purchases and installation require a separate operator.

The ledger reads finalized direct Pump creator vault and PumpSwap claims in SOL or WSOL since the start of an edition. A creator wallet can cover multiple mints. Use a dedicated wallet. The code intentionally ignores unknown programs, failed transactions, unrelated transfers and unsupported claim formats. This is a claim history, not a balance or a guarantee of complete coverage.

## Read-only endpoints

- `/healthz` checks the web process and SQLite.
- `/api/state` includes scheduler status, recent dialogue, lineage, requests and wallet receipts.
- `/api/decisions` lists recent disputes. Append `?n=123` for decisions before line 123.
- `/api/decision?n=123` returns the decision ending on line 123 with its transcript.
- `/api/chapter?page=1` returns the first 40 published lines in order. Chapters are one-based.

The visual source is the approved Imago Dei Archive. The embedded Cormorant Garamond license is retained in the HTML.
