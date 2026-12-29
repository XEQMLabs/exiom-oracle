# Exiom harbour town

An illustrated, working demo of the Exiom API. Every building is something you could build, chosen to be a little unexpected. You press buttons, the picture changes, and the page shows the exact calls behind it in TypeScript, Python or curl.

## Open it

Open `index.html` in a browser. There is nothing to install or build.

To run the concert hall's calls for real, start the page with your own API key (Node 20 or newer), then open the address it prints:

```
# Windows PowerShell
$env:EXIOM_API_KEY="xeqm_live_…"; node serve.mjs

# Mac or Linux
EXIOM_API_KEY="xeqm_live_…" node serve.mjs
```

The key stays in that process. The page never receives it, and `serve.mjs` only passes on three calls. Each run issues one real credential on your account, containing made-up data.

## What's inside

| Place | What it shows | API |
|---|---|---|
| Concert hall | Prove you're over 18 without showing a birthday | `/v1/credentials`, `/v1/credential-presentations/verify` |
| Post office | Send a letter the carrier can't read | `/v1/recipient-keys`, `/v1/envelopes` |
| Workshop | Give an AI agent a badge that runs out | `/v1/keys/{kid}/cap-tokens`, `/v1/cap-tokens/verify` |
| Coffee shop | A label that proves where something is from | `/v1/attestations`, `/v1/attestations/verify` |
| Share office | Sell shares only to people allowed to buy | `/v1/challenges`, `/v1/verifications`, `/v1/compliance/claims` |
| Lighthouse | A rule no single signer can change | `/v1/oracle/mask/onchain`, `/v1/oracle/duties/{id}` |

The idea mixer below the scenes combines any two of the six building blocks into an app idea with starter code. The ideas are in `ideas.js`.

## What is real

Every answer carries one of these labels.

| Label | Meaning |
|---|---|
| Live | Fetched from `https://api.exiom.network`, or really computed in the browser |
| Recorded | A real answer saved in `recorded.js`, used when the API can't be reached |
| Simulated | Made in the browser, because the real call needs a key. The fields and refusal messages follow the API. Ids and signatures are random |

- The post office really encrypts and decrypts, and the coffee shop really signs and checks.
- "Ask the real API" sends the made-up card, badge or label to the public verify endpoints. They refuse it, as they should.
- In the harbour picture, the lit windows are the countries open now and the buoys are the signers of the latest list.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `art.js` | All the drawings, as SVG |
| `scenes.js` | The six places: state, controls and calls |
| `ideas.js` | The idea mixer's blocks, ideas and starter code |
| `core.js` | API access, code samples, JSON display |
| `hash.js`, `hash.test.mjs` | SHA-256 and Keccak-256, with tests: `node --test` |
| `recorded.js`, `refresh-recorded.mjs` | Saved answers, and the script that saves them again |
| `serve.mjs` | Optional local server for using your own key |
| `vendor/` | The encryption library, copied unchanged from npm |

## Hosting it

Any static host works. Live answers need the API to allow the page's origin; without that, the page shows recorded ones. Fonts come from Google Fonts, with system fonts as the fallback.
