import type { ReactNode } from "react";
import { SettingsModalHost } from "@/components/layout/settings-modal-host";
import { AppPlayer } from "@/features/reader-web/app-player";
import { useSession } from "@/hooks/use-session";
import { useSessionLifecycle } from "@/hooks/use-session-lifecycle";

/** Providers and lifecycle work that only authenticated routes need. */
export function AuthenticatedAppProviders({
	children,
}: {
	children: ReactNode;
}) {
	useSessionLifecycle();
	const { data: session } = useSession();

	return (
		<SettingsModalHost>
			<AppPlayer userId={session?.user.id}>{children}</AppPlayer>
		</SettingsModalHost>
	);
}
