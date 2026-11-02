import { createRootRoute, Link } from "@tanstack/react-router";
import { AppShell, Page } from "@/components/app-shell";

export const Route = createRootRoute({
  component: AppShell,
  notFoundComponent: () => (
    <Page title="Not found">
      <p className="text-sm text-ink-muted">
        Nothing lives here.{" "}
        <Link to="/" className="text-accent underline-offset-4 hover:underline">
          Back to overview
        </Link>
      </p>
    </Page>
  ),
});
