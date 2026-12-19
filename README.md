# Room

Room draws a rental agreement as a floor plan, so you can see what you are signing before you take the room.

![A rental agreement drawn as a flat with nine rooms. Six rooms are red with their doors shut.](docs/plan.jpg)

## What it does

Open a PDF, a Word file or pasted text of an Indian rental agreement. Each subject in it becomes a room: deposit, rent, lock-in, notice, repairs, visitors, entry, bills and handover.

- A bigger room matters more in your agreement. A ten month deposit gets a big room, a two month one gets a small room.
- A fair clause is a lit room with its door open. A clause worth asking about has the door half shut. A one-sided clause is a shut door.
- A subject the agreement never mentions is drawn in dashed lines, because it was never built.
- Walk into a room and the clause fills it. The sentence that matters is marked, with a plain reading in English or Hindi, what is commonly agreed, and a fairer way to word it.
- Use the fairer wording, or edit the clause yourself, and the agreement is read again. Doors open, lights go on and the walls move.
- See what it costs to get in, and slide along the corridor to see what it costs to leave in any month.
- Get a short message to the owner that asks for the changes you picked.

![On a phone: the plan, the notice room before, and the same room after the fairer wording is used](docs/phone.jpg)

![The deposit room, with its clause filling the floor and a plain reading beside it](docs/room.jpg)

Two sample agreements come with it, one rough and one fair. Both were written for this project and describe no real flat.

## How the plan is made

The reading is done by rules, not by a model. `frontend/src/shared/rules.json` holds everything Room knows: how to find a deposit or a notice period in a sentence, when a clause counts as one-sided, what to say about it in both languages, what to suggest instead, and the source behind each statement. The browser engine is in TypeScript and the server engine is in Python. Both load that one file, and eleven test agreements check that they give the same answer, field for field.

The plan is laid out fresh for each agreement. Room areas come from the reading. The rooms are placed around a central hall, and a search tries different orders and proportions until every room has a wall on the hall for its door, sensible proportions and room for its label. Walls are shared, so when a clause changes the solver finds new positions and the drawing moves from one to the other. The walk through a door is one continuous camera move over the same drawing, and it can be turned back halfway.

![Halfway through the deposit door](docs/walk.jpg)

Statements about law were checked against the published text of the Model Tenancy Act, 2021, the Transfer of Property Act, 1882 and the Registration Act, 1908. The model act only applies where a state has adopted it, so Room says what is common and what to ask about. It never calls a clause illegal. It is a reading aid, not legal advice.

## Privacy

Files are read in the browser. Nothing is uploaded, and nothing is kept after the page closes. The one exception is the optional question box below: with a server connected, pressing Ask sends the agreement and the question to that server, which passes the closest clauses to the model and stores nothing. On Gemini's free plan, Google may use what is sent to improve its products, and the page says so next to the button.

## Run it

You need Node 22 or newer.

```
cd frontend
npm install
npm run dev
```

`npm run build` writes the finished site to `frontend/build`. It is plain static files and works from any folder or host.

## The optional server

The site is complete without it. The server adds written answers to questions such as "Can my parents stay for a week?". It finds the closest clauses with a FAISS index, asks the model to answer from those clauses only, and shows the answer only if its quotations are really in the agreement.

You need Python 3.12 or newer.

```
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
export GEMINI_API_KEY=your-key
uvicorn main:app --port 8000
```

Then build the site with `VITE_API_URL=http://localhost:8000`.

- `GEMINI_API_KEY`, `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is needed for answers, and the first one that is set is used. Keys are read from the environment on the server and never reach the browser. Without one, the question box finds matching clauses in the browser instead.
- `OPENAI_BASE_URL` and `ANTHROPIC_BASE_URL` point to any service that speaks the same API.
- `ROOM_ALLOWED_ORIGINS` lists the sites that may call the server.
- `.env.example` has the rest.

The server answers up to 20 questions an hour for each visitor and 100 for everybody. It has no database, so each running copy counts for itself.

## Put it online

`vercel.json` puts the site and the server in one Vercel project. The site is at the root and the server is under `/api`, so the browser only ever talks to one address.

- Import this repository with the root folder left as it is, and set `GEMINI_API_KEY`.
- Add one rate limit rule in the project's firewall: path starts with `/api/ask`, 10 requests in 10 minutes for each IP address. This is the limit that holds across copies of the server.

This uses Vercel Services, which is in beta.

`docker compose up --build` runs both, with the site on port 3000 and the server on port 8000.

To host the site alone, use `frontend` as the root folder, `npm run build` as the command and `build` as the output folder. The setting that used to be called `REACT_APP_API_URL` is now `VITE_API_URL`.

## Tests

```
cd frontend && npm test && npm run lint
cd backend && python -m pytest
```

After changing anything in `frontend/src/shared`, run `npm run fixtures` there. It updates the expected answers and copies the rules to the server.

## Project structure

- `frontend/src/shared` has the rules, the samples and the test agreements.
- `frontend/src/engine` reads and rewrites the agreement.
- `frontend/src/plan` solves, draws and animates the floor plan.
- `frontend/src/ui` has the rooms, costs, message and question box.
- `backend/room_engine` is the same engine in Python.
- `backend/room_rag` finds clauses and answers questions.
- `backend/main.py` is the API.

## Licence

MIT. The typefaces are Anek Latin, Anek Devanagari and Literata, under the SIL Open Font License. Their licence texts are in `frontend/public/licences`.
