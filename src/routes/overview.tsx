import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { appConfig } from "@/app.config";
import { Page } from "@/components/app-shell";
import { BackendBadge } from "@/components/backend-badge";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, useBackend } from "@/lib/backend";
import { inDesktop } from "@/lib/platform";
import { formatBytes } from "@/lib/utils";

export const Route = createFileRoute("/overview")({ component: Overview });

interface SystemInfo {
  python: string;
  platform: string;
  machine: string;
  cpu_count: number;
  memory_total: number | null;
  version: string;
}

function Overview() {
  const status = useBackend((s) => s.status);
  const [info, setInfo] = useState<SystemInfo | null>(null);

  useEffect(() => {
    if (status.state !== "ready") return;
    api<SystemInfo>("/api/system").then(setInfo, () => setInfo(null));
  }, [status]);

  return (
    <Page title="Overview">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{appConfig.name}</CardTitle>
            <CardDescription>{appConfig.tagline}</CardDescription>
          </div>
          <BackendBadge />
        </CardHeader>
        <CardBody className="text-sm text-ink-muted">
          Running {inDesktop ? "inside the desktop shell" : "in a browser tab (web mode)"}.
          {status.state === "failed" && <p className="mt-2 text-bad">{status.message}</p>}
        </CardBody>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Python" value={info?.python} />
        <Stat label="Platform" value={info && `${info.platform} ${info.machine}`} />
        <Stat label="CPU cores" value={info?.cpu_count} />
        <Stat label="Memory" value={info?.memory_total ? formatBytes(info.memory_total) : info && "n/a"} />
      </div>
    </Page>
  );
}

function Stat({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-ink-muted">{label}</div>
      <div className="mt-1 truncate font-mono text-lg">{value ?? "–"}</div>
    </Card>
  );
}
