# The main commands of the project; `make` alone lists them. They only call the scripts of
# package.json, and they work with the old make (3.81) of macOS.

HEALTH := http://localhost:3000/api/health

.DEFAULT_GOAL := help
.PHONY: help run fresh dev demo demo-when-up stop install env db-up db-migrate db-reset \
	check check-fix typecheck test test-integration test-e2e build gate docker not-running

help: ## List these commands
	@awk -F ':.*## ' '/^# --/ { print "\n" substr($$0, 6) } /^[a-z0-9-]+:.*## / { printf "  make %-17s %s\n", $$1, $$2 }' Makefile

# -- Run it on your computer
run: not-running install db-up db-migrate env ## Prepare everything and start the app; Ctrl+C stops it
	@$(MAKE) dev

fresh: not-running install db-up db-reset env ## The same, with an emptied local database and demo data
	@$(MAKE) -j2 dev demo-when-up

dev: ## Start only the API (3000) and the app (5173)
	pnpm dev

demo: ## Fill the running app with demo people, lists and events
	pnpm demo-data

stop: docker ## Stop the local database and keep its data
	pnpm db:stop

# -- Parts of it
install: ## Install the dependencies
	pnpm install

env: ## Write .env for the local stack, unless it is there
	pnpm local-env

db-up: docker ## Start the local Supabase
	pnpm db:start

db-migrate: ## Bring the local database up to date
	pnpm db:migrate

db-reset: docker ## Empty the local database
	pnpm db:reset

# -- Checks
check: ## Format, lint and types of the code
	pnpm exec vp check

check-fix: ## The same, and correct what can be corrected
	pnpm exec vp check --fix

typecheck: ## Types of every package
	pnpm typecheck

test: ## Unit tests
	pnpm exec vp run -r test

test-integration: ## API tests; they write to the local database
	pnpm exec vp run api#test:integration

test-e2e: ## Browser tests; they write to the local database
	pnpm exec playwright install chromium
	pnpm e2e

build: ## Build the API and the app
	pnpm exec vp run -r build

gate: check typecheck test ## All checks, unit tests and the build, as in CI
	pnpm knip
	pnpm fallow
	pnpm cspell
	@$(MAKE) build

demo-when-up:
	@curl --silent --fail --output /dev/null --retry 90 --retry-delay 1 --retry-connrefused $(HEALTH)
	@$(MAKE) demo

docker:
	@docker info > /dev/null 2>&1 || (echo "Docker does not run. Start Docker Desktop and try again." && exit 1)

not-running:
	@if curl --silent --fail --output /dev/null $(HEALTH); then \
		echo "The app runs already, in another terminal. Stop it there with Ctrl+C first."; exit 1; \
	fi
