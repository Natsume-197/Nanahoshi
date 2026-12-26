import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const enabled = process.env.USER_SETTINGS_INTEGRATION === "1";
describe.skipIf(!enabled)("saving a setting over a known revision", () => {
	const connection = {
		host: process.env.DB_HOST,
		port: Number(process.env.DB_PORT),
		user: process.env.DB_USER,
		password: process.env.DB_PASSWORD,
		database: process.env.DB_NAME,
	};
	const schema = `user_settings_${crypto.randomUUID().replaceAll("-", "")}`;
	let admin: Pool;
	let pool: Pool;
	let repo: import("../user-settings.repository").UserSettingsRepository;

	beforeAll(async () => {
		admin = new Pool(connection);
		await admin.query(`CREATE SCHEMA ${schema}`);
		pool = new Pool({ ...connection, options: `-c search_path=${schema}` });
		await pool.query(`
			CREATE TABLE user_settings(
				id serial PRIMARY KEY, user_id text NOT NULL, key text NOT NULL, value jsonb NOT NULL,
				created_at timestamp DEFAULT now() NOT NULL, updated_at timestamp DEFAULT now() NOT NULL,
				UNIQUE (user_id, key)
			);
			-- As now() leaves it, with more digits than a client can send back.
			INSERT INTO user_settings(user_id, key, value, updated_at)
			VALUES ('reader', 'themes', '1', '2026-12-26 14:44:46.94833');
		`);
		mock.module("@nanahoshi/db", () => ({ db: drizzle(pool) }));
		const { UserSettingsRepository } = await import(
			"../user-settings.repository"
		);
		repo = new UserSettingsRepository();
	});

	afterAll(async () => {
		await pool?.end();
		if (admin) {
			await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
			await admin.end();
		}
	});

	/** The revision as a client keeps it, after going through JSON. */
	const known = async () =>
		new Date((await repo.get("reader", "themes"))?.updatedAt.toJSON() ?? "");

	test("a client that saw the last revision can save, and save again", async () => {
		expect(
			await repo.upsert("reader", "themes", 2, await known()),
		).toBeTruthy();
		expect(
			await repo.upsert("reader", "themes", 3, await known()),
		).toBeTruthy();
		expect((await repo.get("reader", "themes"))?.value).toBe(3);
	});

	test("one that saw an older revision cannot", async () => {
		const older = new Date((await known()).getTime() - 1);
		expect(await repo.upsert("reader", "themes", 4, older)).toBeNull();
		expect((await repo.get("reader", "themes"))?.value).toBe(3);
	});
});
