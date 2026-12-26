#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")/.."

required_variables=(
	DB_HOST
	DB_PORT
	DB_USER
	DB_PASSWORD
	DB_NAME
	REDIS_HOST
	REDIS_PORT
)

for variable in "${required_variables[@]}"; do
	if [[ -z "${!variable:-}" ]]; then
		echo "Missing required environment variable: ${variable}" >&2
		exit 1
	fi
done

export SEARCH_INTEGRATION=1
export RECS_INTEGRATION=1
export SERVER_DELETE_INTEGRATION=1
export SCAN_RECOVERY_INTEGRATION=1
export DYNAMIC_COLLECTION_INTEGRATION=1
export READING_SESSIONS_INTEGRATION=1
export AUDIOBOOK_SERIES_INTEGRATION=1
export AUTHOR_ORDER_INTEGRATION=1
export USER_SETTINGS_INTEGRATION=1

files=(
	packages/api/src/infrastructure/search/pgroonga/__tests__/pgroonga.provider.integration.test.ts
	packages/api/src/infrastructure/search/pgroonga/__tests__/pgroonga.volume-ranking.integration.test.ts
	packages/api/src/modules/scanning/__tests__/scan-recovery.integration.test.ts
	packages/api/src/routers/recommendations/__tests__/recommendations.integration.test.ts
	packages/api/src/routers/collections/__tests__/collections.dynamic.integration.test.ts
	packages/api/src/routers/server-profile/__tests__/server-profile.delete.integration.test.ts
	packages/api/src/routers/reading-sessions/__tests__/reading-sessions.integration.test.ts
	packages/api/src/routers/reading-sessions/__tests__/reading-history-preservation.integration.test.ts
	packages/api/src/routers/audiobooks/metadata/__tests__/metadata.series.integration.test.ts
	packages/api/src/routers/_shared/__tests__/author-order.integration.test.ts
	packages/api/src/routers/user-settings/__tests__/user-settings.integration.test.ts
)

mapfile -t discovered_files < <(
	find packages/api/src -type f -name '*.integration.test.ts' -print | sort
)
mapfile -t listed_files < <(printf '%s\n' "${files[@]}" | sort)

if [[ "${listed_files[*]}" != "${discovered_files[*]}" ]]; then
	echo "Integration test list is out of sync with the repository." >&2
	echo "Update scripts/test-integration.sh before running the suite." >&2
	exit 1
fi

echo "Preparing integration database..."
bun run db:migrate

echo "Running ${#files[@]} integration test files in isolation..."

failed=()
for file in "${files[@]}"; do
	if ! bun test "$file"; then
		failed+=("$file")
	fi
done

echo
if [[ ${#failed[@]} -gt 0 ]]; then
	echo "FAIL: ${#failed[@]} integration test file(s) failed:"
	printf '  %s\n' "${failed[@]}"
	exit 1
fi

echo "PASS: All ${#files[@]} integration test files passed."
