import { SessionsProvider } from "nanahoshi-reader/modules/sessions";
import type { ReactNode } from "react";
import { webSessions } from "./connect";

/** Around the reading history and the statistics, outside the reader. */
export function WebSessions({ children }: { children: ReactNode }) {
	return <SessionsProvider {...webSessions}>{children}</SessionsProvider>;
}
