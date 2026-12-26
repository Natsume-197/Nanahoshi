import { db } from "@nanahoshi/db";
import { userSettings } from "@nanahoshi/db/schema/general";
import { and, eq, sql } from "drizzle-orm";

export class UserSettingsRepository {
	async get(
		userId: string,
		key: string,
	): Promise<{ value: unknown; updatedAt: Date } | null> {
		const [row] = await db
			.select({ value: userSettings.value, updatedAt: userSettings.updatedAt })
			.from(userSettings)
			.where(and(eq(userSettings.userId, userId), eq(userSettings.key, key)))
			.limit(1);
		return row ?? null;
	}

	/** Compare-and-swap a setting using the server-authored updatedAt revision. */
	async upsert(
		userId: string,
		key: string,
		value: unknown,
		expectedUpdatedAt?: Date | null,
	): Promise<{ updatedAt: Date } | null> {
		if (expectedUpdatedAt === null) {
			const [created] = await db
				.insert(userSettings)
				.values({ userId, key, value })
				.onConflictDoNothing({
					target: [userSettings.userId, userSettings.key],
				})
				.returning({ updatedAt: userSettings.updatedAt });
			return created ?? null;
		}

		if (expectedUpdatedAt) {
			const [updated] = await db
				.update(userSettings)
				.set({ value, updatedAt: new Date() })
				.where(
					and(
						eq(userSettings.userId, userId),
						eq(userSettings.key, key),
						// PostgreSQL dates a new row to the microsecond, and a client
						// only ever sees milliseconds: compared whole, they never match.
						sql`date_trunc('milliseconds', ${userSettings.updatedAt}) = ${sql.param(expectedUpdatedAt, userSettings.updatedAt)}`,
					),
				)
				.returning({ updatedAt: userSettings.updatedAt });
			return updated ?? null;
		}

		await db
			.insert(userSettings)
			.values({ userId, key, value })
			.onConflictDoUpdate({
				target: [userSettings.userId, userSettings.key],
				set: { value, updatedAt: new Date() },
			});
		return this.get(userId, key);
	}
}

export const userSettingsRepository = new UserSettingsRepository();
