# Exiom Vote: a voting demonstration

A working voting system for made-up states and counties. Voters prove their age, citizenship and residency with a digital ID card in the Exiom credential format, without showing a birthday or an address. Ballots are secret, and anyone can check the count. Random choices, such as the order of names on the ballot, come from the XEQM Oracle.

**This is a demonstration. It isn't certified, and it mustn't be used for a real public election.** "What it doesn't solve" below says why.

## Start it

You need [Node.js](https://nodejs.org) 22.13 or newer. There's nothing else to install.

```
cd demo/voting
node server.mjs
```

Only your own computer can reach it. The first start takes about 20 seconds, because it makes about 140 real encrypted ballots. Then open **http://localhost:4600**.

| To do this | Run |
|---|---|
| Start again with fresh sample data | `node server.mjs --reset` |
| Use another port | `node server.mjs --port 4700` |
| Start empty, with one administrator and no samples | `node server.mjs --empty --data ./data/empty` |
| Run without the internet | `node server.mjs --no-oracle` |
| Count an election again without the page | `node check.mjs http://localhost:4600` |
| Run the tests | `node --test` |

## A ten-minute tour

The first page is a ballot of people to be. Fill in an oval to sign in as someone, and use **Switch** to come back.

1. **Vote.** Be Nadia Brandt. Get her ID card, register in Alder, and vote. Then find her tracking code in the ballot box.
2. **Be turned away.** Theo Lindqvist is 17. Marisol Vega isn't a citizen. Owen Pryce moved in 20 days ago. Each gets a card, and each is refused for that reason only. Kit Sorensen is 16 and isn't a citizen, and can vote in Tern, because Tern's rules are different.
3. **Count an election.** Marlow's has closed. Adaeze Quinn and then Felix Brandt use their keys. The passphrase is shown in the box. The result is a tie.
4. **Break the tie** as Adaeze Quinn, with the Oracle's number. The three clerks certify, and then she does.
5. **Check it.** On the election's public page, choose **Count them again**.
6. **Run a county.** June Halloran puts registrations on hold and does spot checks.
7. **Run everything.** Priya Anand adds a state and appoints its administrator.
8. **Try to cheat.** Eleven real attacks against the running server, each with its answer.

## Who can do what

| | Sees | Does |
|---|---|---|
| **Platform administrator** | All states, their totals and the record | Adds and pauses states, appoints state administrators and observers |
| **State administrator** | Their state | Sets who can vote, adds counties, appoints clerks, runs state elections, holds one counting key, certifies |
| **County clerk** | Their county | Adds county questions, runs county elections, puts registrations on hold, does spot checks, certifies the county |
| **Observer** | Their state | Holds the other counting key. Can't change anything else |
| **Voter** | Their own card and registration | Registers and votes |

Observers are appointed by the platform, so a state never holds both counting keys. Nobody on this list can see a voter's name or how anyone voted. The server checks every permission itself. Pausing a state stops new registrations and new elections, but never an election that's already open.

**Signing in, in the demo.** So you can see every role, the front page lets you sign in as any sample person — administrators included — with one click and no password. That is on purpose for the tour, and it is only ever offered in demo mode: the server binds to `127.0.0.1` so only your own computer can reach it, and the one-click sign-in and the sample accounts exist only when the demo data is seeded (`node server.mjs --empty` starts with a single real administrator and no samples). A real deployment uses passwords; the sample shortcut must never ship in one.

## How it works

**The ID card.** The identity office is a separate module with its own database (`office.db`). It issues a card in the Exiom credential format: each fact is hashed with its own salt, and the issuer signs the hashes. The voter's browser hands over only the facts the state's rules ask for, signed with a key that stays in the browser. The voting database (`votes.db`) never holds a name from the card, a birthday or an address.

**One person, one vote.** The card carries a random number for the person, the same on every card they get. It stops a second account, and a second ballot after moving.

**A ballot without a name.** The browser makes a random ballot number and hides it. The county stamps the hidden number (a blind BLS signature), and the browser takes the hiding off. The stamp is genuine, but the county can't tell which voter it belongs to. The ballot goes in without a sign-in, and the server keeps no time or address with it.

**A sealed ballot.** Each choice is encrypted in the browser (ElGamal on Ristretto255), with proofs that it's a 0 or a 1 and that nobody chose too many.

**The count.** Encrypted votes are added together without opening them. The manager and the observer each hold half of the key, made in their own browser and locked with a passphrase. Before using a key, the browser checks the seal on the box and adds up the ballots itself, so it only ever opens totals. Counties with fewer than five ballots are counted together with another.

**The check.** Every sealed ballot, stamp and proof is public. The election page and `check.mjs` both do the whole count again.

**The Oracle.** Its members sign a new random number about every half hour. It decides the order of names, breaks ties and picks registrations for spot checks. The list is locked and its code published before the number exists, and the receipts can be checked with the fair draw demo. **Rehearse now** uses a number that's already public, which shows the method and proves nothing. If the Oracle can't be reached, only rehearsals work.

**The record.** Every action by staff goes in a log. Each entry holds the fingerprint of the one before, so a changed or missing entry shows.

## Use Exiom itself for the cards

By default a built-in office issues the cards, so no account is needed. To have Exiom issue, check and cancel them, set your API key before starting. Don't put it in a file in this repository.

```
$env:EXIOM_API_KEY = "your key"      # PowerShell
node server.mjs --empty --data ./data/exiom
```

Use made-up details only, because the card's facts are sent to Exiom. This way has been tested against a stand-in that answers like `server/src/routes/credentials.ts`, but not yet with a real key.

## What it doesn't solve

- **A device with bad software on it** could change a vote before it's sealed.
- **Someone watching over your shoulder.** Voting from home can't protect against that.
- **Whoever runs the server** could watch requests arrive and guess who cast which ballot, or stamp ballots for people who never voted. Real systems split these jobs between separate organisations.
- **The identity office** is trusted to know who's real.
- **Very small groups.** If only a few people vote on a county question, the total can hint at how they voted. The page says so.
- **The platform administrator** appoints both key holders. Passphrases protect keys that already exist, but someone running the whole platform could put their own people in both jobs.
- **Losing a counting key** or its passphrase means the election can't be counted. Real systems share a key among more people, so that one can be missing.
- **The Oracle's number** depends a little on which members sign, so whoever combines the signatures has a small influence. That's fine for ballot order, ties between two names in a demo, and spot checks.
- The cryptography is written for this demo from well-known designs, on a well-known library. It hasn't been reviewed by anyone independent.

Real public elections also need certification, paper records and independent security reviews.

## Files

| | |
|---|---|
| `server.mjs` | Starts everything |
| `lib/app.mjs`, `lib/api.mjs` | The web server, and every request with its permissions |
| `lib/elections.mjs` | Elections from draft to certified, and the Oracle's draws |
| `lib/office.mjs` | The identity office |
| `lib/db.mjs`, `lib/seed.mjs` | The two databases, and the sample data |
| `lib/ballot.js` | Encryption, proofs, stamps and counting |
| `lib/recount.js` | The check anyone can run |
| `lib/card.js`, `lib/keys.js` | ID cards, and locking a key with a passphrase |
| `lib/draw.js`, `lib/oracle.js`, `lib/recorded.js` | The same files as the fair draw demo |
| `public/` | The pages |
| `test/` | The tests |

The typeface is Libre Franklin, under the licence in `public/libre-franklin-license.txt`.
