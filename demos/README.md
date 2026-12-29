# EXIOM developer demos

Three small, self-contained apps that show the EXIOM Oracle and the EXIOM
credential API in use. They are meant to be read as working examples: the API
calls they make are the ones you would copy into your own app. None of them needs
an account to try — the keyed parts fall back to a simulation or to saved data.

| Demo | What it shows | How to run |
|------|---------------|------------|
| [`oracle-fair-draw`](oracle-fair-draw) | A verifiable random draw built on the Oracle's `random.beacon.v1`, with an independent checker that reads the committee **from the gate on-chain**. | Static — open `index.html`, or `node check.mjs receipt.json` to verify a receipt without the page. |
| [`voting`](voting) | A full secret-ballot demo: EXIOM credentials for ID, blind-signed ballots, two-key counting, and the Oracle for ballot order and tie-breaks. | `node server.mjs` (Node 22+, uses the built-in `node:sqlite`), then open `http://localhost:4600`. |
| [`api-walkthrough`](api-walkthrough) | A guided tour of the credential issue/present/verify calls, with a tiny local proxy that holds your API key so the browser never sees it. | `EXIOM_API_KEY=… node serve.mjs`, then open `http://localhost:4680`. Runs simulated without a key. |

Each demo has its own README with the details.

## A note on what's hosted vs run locally

`oracle-fair-draw` is fully static and can be hosted as-is. `voting` and
`api-walkthrough` run a small local server (the API key for `api-walkthrough`
stays in that process and is never shipped), so they are clone-and-run-local.

The API base is `https://api.exiom.network`; the gate address and chain are pinned
in each demo's `recorded.js`. Point any RPC at your own node for full assurance.
