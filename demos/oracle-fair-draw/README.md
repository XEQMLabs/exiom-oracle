# Fair draw

Pick a name from a list and prove nobody rigged it. The XEQM Oracle's members sign a random number together that nobody can predict or rig on their own. This demo locks your list, uses the Oracle's number to choose, and gives you a receipt that anyone can check.

> **Status:** live draws are paused right now — the Oracle is not signing new numbers — so **Draw for real** is disabled and the page shows recorded examples, marked as historical. **Try it now** and receipt-checking still work.

## Open it

Open `index.html` in a browser. There is nothing to install or build, and no API key is needed.

- **Try it now** uses a number that has already been signed. It shows how a draw works, but it proves nothing about fairness, and the page says so.
- **Draw for real** locks the list for a number that doesn't exist yet, then waits for the Oracle to sign it. It is available only while the Oracle is signing new numbers (paused right now). You can close the page and come back.

## How a draw works

1. **Lock.** The list, the title, how many to pick, the Oracle round and the time are hashed together with SHA-256. The result is the lock code. Send it to everyone before the number arrives.
2. **Wait.** The Oracle's members sign the round. The random number is the Keccak-256 hash of their combined signature.
3. **Pick.** Each ticket's score is SHA-256 of the number, the lock code and the ticket's own number. The lowest scores win.
4. **Check.** The receipt answers six questions:

| Check | What it catches |
|---|---|
| The list matches its lock code | A name added, removed or changed |
| It used the round it promised | Waiting for a luckier round |
| The Oracle signed that round | Too few signers, strangers, or a made-up signature |
| The number comes from that signature | A changed number |
| The number picks this name | A swapped winner |
| The lock code is the one everyone was sent | A changed list that was locked again |

The last check needs the code people were sent. Without it, a cheat who changes the list and locks it again passes the other five.

## Check a receipt from a terminal

```
node check.mjs receipt.json <the lock code you were sent>
```

This needs Node 20 or newer. It exits **0** only when every check passes, the committee was read from the gate on-chain, and your lock code matched (a fully verified result); **1** if a check fails; **2** if the file can't be read; and **3** when the signature checks out but verification is incomplete (no lock code supplied, or the committee could only be read from the saved list rather than the chain).

## Limits

- A receipt can't show that the list was right to begin with, or that nobody was left off it.
- The number depends on which members sign, so whoever combines the signatures has a small influence on it. That is fine for a raffle or a rota. Don't use it for a lottery with real money.
- If a round is missed, the draw is called off and the list has to be locked again.
- The members' public keys come from the Exiom API, which reads them from the Oracle's contract. The contract address is fixed in `recorded.js`.
- Today every committee seat is run by XEQM Labs, so this demo treats XEQM Labs as a trusted coordinator: it can decline to complete a draw, and it sees the number before participants do. The guarantee is that a completed, *verified* result followed the rules locked in advance, not that the operator could not refuse or delay one. Count independent operators, not keys.

## API calls

All are public. The list of names never leaves the browser.

| Call | Used for |
|---|---|
| `GET /v1/oracle/attestations/{type}/latest` | The newest signed number |
| `GET /v1/oracle/attestations/duty/{id}` | An earlier one |
| `GET /v1/oracle/duties` | Whether a round is being signed, and how many have signed |
| `GET /v1/oracle/gate/members` | The members' public keys |
| `GET /v1/oracle/config` | How many must sign |
| `GET /v1/oracle/concentration` | How many seats share one payout address |

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `art.js` | The draw machine, as SVG |
| `draw.js` | Lock codes, scores, the signature check and the receipt checks. The page, the checker and the tests all use this one file |
| `oracle.js` | Reads the API |
| `check.mjs` | Checks a receipt from a terminal |
| `draw.test.mjs` | Tests: `node --test` |
| `recorded.js`, `refresh-recorded.mjs` | Real rounds for use offline, and the script that saves them again |
| `vendor/` | The signature library |

## Hosting it

Any static host works. Live numbers need the API to allow the page's origin; without that, the page uses recorded ones. "Draw for real" is off whenever the Oracle can't be reached or isn't signing new numbers. Fonts come from Google Fonts, with system fonts as the fallback.
