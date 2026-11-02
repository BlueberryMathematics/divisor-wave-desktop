import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Page } from "@/components/app-shell";
import { AppearancePanel } from "@/components/appearance-picker";
import { BackendBadge } from "@/components/backend-badge";
import { RotateCw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { backendLogs, restartBackend, useBackend } from "@/lib/backend";
import { inDesktop } from "@/lib/platform";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

function SettingsPage() {
  return (
    <Page title="Settings">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>
              Pick a style, a color theme, icons, fonts and light or dark. They combine freely; themes are
              defined in src/theme/palettes.ts.
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          <AppearancePanel />
        </CardBody>
      </Card>
      {inDesktop && <BackendPanel />}
    </Page>
  );
}

function BackendPanel() {
  const status = useBackend((s) => s.status);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    const load = () => backendLogs().then(setLogs, () => {});
    void load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  const restart = () =>
    restartBackend().then(
      () => toast("Restarting backend"),
      (e) => toast.error("Something went wrong", { description: String(e) }),
    );

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Backend</CardTitle>
          <CardDescription>
            Python process supervised by the Rust shell
            {status.state === "ready" && <span className="font-mono"> at {status.url}</span>}.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <BackendBadge />
          <Button variant="secondary" size="sm" onClick={restart} disabled={status.state === "disabled"}>
            <RotateCw /> Restart
          </Button>
        </div>
      </CardHeader>
      <CardBody>
        <pre className="max-h-72 overflow-auto rounded-item bg-surface-sunken p-3 font-mono text-xs leading-relaxed">
          {logs.length ? logs.join("\n") : "No output yet."}
        </pre>
      </CardBody>
    </Card>
  );
}
