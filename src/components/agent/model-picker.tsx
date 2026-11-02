import type { ReactNode } from "react";
import { Brain, Eye, Sparkle, Wrench } from "@/components/icons";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type Capability = "vision" | "tools" | "reasoning";

export interface ModelOption {
  id: string;
  name: string;
  /** "8B · Q4_K_M · 4.9 GB": the line under the name. */
  meta?: string;
  capabilities?: Capability[];
  group?: string;
  recommended?: boolean;
}

const CAPS: Record<Capability, { label: string; icon: ReactNode }> = {
  vision: { label: "Sees images", icon: <Eye /> },
  tools: { label: "Calls tools", icon: <Wrench /> },
  reasoning: { label: "Thinks before answering", icon: <Brain /> },
};

/** Choose a model, with its size, quantization and what it can do on each row. */
export function ModelPicker({
  models,
  value,
  onValueChange,
  size = "md",
  className,
}: {
  models: ModelOption[];
  value: string | null;
  onValueChange: (id: string) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const groups = [...new Set(models.map((m) => m.group ?? ""))];
  const items = Object.fromEntries(models.map((m) => [m.id, m.name]));
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onValueChange(v as string)}>
      <SelectTrigger size={size} placeholder="Choose a model" className={cn("w-auto min-w-48", className)} />
      <SelectContent className="w-80">
        {groups.map((g) => (
          <SelectGroup key={g || "_"}>
            {g && <SelectGroupLabel>{g}</SelectGroupLabel>}
            {models
              .filter((m) => (m.group ?? "") === g)
              .map((m) => (
                <SelectItem key={m.id} value={m.id} label={m.name} className="items-start py-2">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-medium">{m.name}</span>
                      {m.recommended && (
                        <span className="flex items-center gap-0.5 text-[10px] font-semibold tracking-wide uppercase opacity-80 [&_svg]:size-2.5">
                          <Sparkle className="fill-current" /> Fits
                        </span>
                      )}
                    </span>
                    {m.meta && <span className="truncate text-xs opacity-70">{m.meta}</span>}
                  </span>
                  <ModelCapabilities capabilities={m.capabilities} />
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ModelCapabilities({ capabilities = [] }: { capabilities?: Capability[] }) {
  if (!capabilities.length) return null;
  return (
    <span className="ml-2 flex shrink-0 items-center gap-1 pt-0.5 opacity-70 [&_svg]:size-3.5">
      {capabilities.map((c) => (
        <Tooltip key={c} content={CAPS[c].label}>
          <span role="img" aria-label={CAPS[c].label}>
            {CAPS[c].icon}
          </span>
        </Tooltip>
      ))}
    </span>
  );
}
