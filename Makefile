.PHONY: install dev-backend dev-frontend test build up down seed

install:
	cd backend && python -m venv .venv && .venv/bin/pip install -e . || (cd backend && py -3.12 -m venv .venv && .venv/Scripts/pip install -e .)
	cd frontend && npm install

dev-backend:
	cd backend && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-frontend:
	cd frontend && npm run dev

test:
	cd backend && pytest -v

build:
	cd frontend && npm run typecheck && npm run build

seed:
	curl -X POST http://localhost:8000/api/demo/seed

up:
	docker compose up --build

down:
	docker compose down
