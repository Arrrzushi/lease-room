.PHONY: install web api test lint build up down

install:
	cd frontend && npm ci
	cd backend && python3 -m pip install -r requirements-dev.txt

web:
	cd frontend && npm run dev

api:
	cd backend && python3 -m uvicorn main:app --reload --port 8000

test:
	cd frontend && npm test
	cd backend && python3 -m pytest

lint:
	cd frontend && npm run lint
	cd backend && ruff check . && ruff format --check .

build:
	cd frontend && npm run build

up:
	docker compose up --build

down:
	docker compose down
