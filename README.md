<a href="https://lease-room.vercel.app"><img src="docs/hero.webp" width="100%" alt="A rental agreement on paper. Its clauses slide apart and become the rooms of a flat. Six rooms are red with their doors shut. Then every clause is reworded, the doors swing open and the lights go on."></a>

# Room

Room draws a rental agreement as a floor plan. Fair clauses are lit rooms. One-sided clauses are shut doors.

**[Walk in](https://lease-room.vercel.app)** with the sample agreement, or bring your own. Nothing is uploaded when you open a file.

You have found a flat. The rent is fine and the owner wants you to sign today. Let's look round first.

### <img src="docs/here-deposit.svg" width="76" align="middle" alt="You are here: the deposit room"> &nbsp;The deposit is locked

Ten months of deposit, so it gets the biggest room. Push the door and the clause is on the floor, with the sentences that matter marked and a plain reading beside it.

<img src="docs/deposit.webp" width="100%" alt="The view moves from the plan through the deposit door. The clause fills the red floor, and a card says the deposit is 10 months of rent. Then it walks back out.">

### <img src="docs/here-notice.svg" width="76" align="middle" alt="You are here: the notice room"> &nbsp;New words, open door

You must give three months of notice. The owner gives you fifteen days. Use the fairer wording and Room reads the clause again.

<img src="docs/notice.webp" width="100%" alt="In the notice room, one press swaps the clause for one month’s notice from either side. The floor turns from red to yellow and the door opens.">

### <img src="docs/here-bills.svg" width="76" align="middle" alt="You are here: the bills room"> &nbsp;The room nobody built

The agreement says nothing about bills, so that room is only dashed lines. Add the clause and the walls go up. It all works on a phone, in English or Hindi.

<p>
  <img src="docs/bills.webp" width="290" hspace="4" alt="On a phone, the dashed bills room gets its missing clause. Back on the plan it now has walls, a light and an open door.">
  <img src="docs/hindi.webp" width="290" hspace="4" alt="The entry room on a phone in Hindi. The clause stays in English and the plain reading is in Hindi.">
</p>

### <img src="docs/here-corridor.svg" width="76" align="middle" alt="You are here: the hall"> &nbsp;How much to walk out?

Slide along the corridor to the month you leave. Leave after month one and this lease costs ₹6,40,000. Every door but the last is shut.

<img src="docs/corridor.webp" width="100%" alt="A small person with a suitcase walks a corridor of eleven doors, one for each month. The cost of leaving falls from 6,40,000 rupees to 38,000 at month eleven.">

### <img src="docs/here-door.svg" width="76" align="middle" alt="You are here: the front door"> &nbsp;A note for the owner

Pick your points. Room writes a short, polite message to slide under the owner's door before you sign.

<img src="docs/note.webp" width="560" alt="A message to the owner that asks for seven changes, each with its clause number, ready to copy or send.">

<!-- AI SHOT: the question box answering "Can my parents stay for a week?" with a real model. Add it once a key is set and an answer has really been given. -->

## How a sentence becomes a room

<img src="docs/rule.svg" width="100%" alt="Three steps. Find the sentence about the deposit. Check the rule: up to 2 months is fair, up to 3 is worth asking about, over 3 is one-sided. Draw the room: the bigger the deposit, the bigger the room, and the door opens or shuts to match.">

No AI reads your lease. [One file of rules](frontend/src/shared/rules.json) does, and it gives a source for its statements about law. [Read how the plan is drawn and checked](docs/how-it-works.md).

## Bring it home

You need Node 22 or newer.

```
cd frontend
npm install
npm run dev
```

<details>
<summary><b>The optional question box</b>, which does use a model</summary>

The server answers questions such as "Can my parents stay for a week?" from your clauses only, and shows an answer only if its quotations are really in the agreement. You need Python 3.12 or newer.

```
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
export GEMINI_API_KEY=your-key
uvicorn main:app --port 8000
```

Then build the site with `VITE_API_URL=http://localhost:8000`. Without a key, the box finds matching clauses in the browser instead. [Keys, limits and hosting](docs/how-it-works.md#the-optional-server)

</details>

**Built with** React, TypeScript and SVG. The optional server is Python, FastAPI and FAISS.

**Not tested yet.** Written answers have not run with a real model key, so there is no picture of one here.

**Before you rely on it.** Room is a reading aid, not legal advice. It matches words against fixed rules and can miss things a person would catch. It never calls a clause illegal. The agreements in these pictures were written for this project and describe no real flat.

**Privacy.** Files are read in your browser and forgotten when you close the page. The one exception is pressing Ask with a server connected. That sends the agreement and your question to the server and on to the model. On Gemini's free plan, Google may use what is sent to improve its products.

**Licence.** MIT. The typefaces are Anek Latin, Anek Devanagari and Literata, under the SIL Open Font License, with the texts in `frontend/public/licences`.
