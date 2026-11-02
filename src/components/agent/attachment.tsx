import type { ReactNode } from "react";
import { File, FileCode, FileText, ImageIcon, X } from "@/components/icons";
import { cn, formatBytes } from "@/lib/utils";

export type AttachmentKind = "image" | "text" | "code" | "file";

const ICONS: Record<AttachmentKind, typeof File> = {
  image: ImageIcon,
  text: FileText,
  code: FileCode,
  file: File,
};

/**
 * A file on its way into, or already in, a message. Shows upload progress while `progress` is
 * below 100, and a remove button on hover when `onRemove` is set.
 */
export function AttachmentChip({
  name,
  kind = "file",
  size,
  thumbnail,
  progress,
  error,
  onRemove,
  onOpen,
  className,
}: {
  name: string;
  kind?: AttachmentKind;
  size?: number;
  /** An image URL; shown instead of the icon. */
  thumbnail?: string;
  /** 0 to 100 while uploading. */
  progress?: number;
  error?: string;
  onRemove?: () => void;
  onOpen?: () => void;
  className?: string;
}) {
  const Icon = ICONS[kind];
  const uploading = progress != null && progress < 100;
  return (
    <div
      data-slot="attachment"
      className={cn(
        "group/attachment relative flex h-12 max-w-60 items-center gap-2.5 overflow-hidden rounded-item border bg-surface py-1.5 pr-3 pl-1.5 text-left",
        "glass:rounded-2xl glass:border-rim glass:bg-ink/5",
        "minimal:h-9 minimal:rounded-none minimal:border-0 minimal:bg-transparent minimal:pl-0",
        error && "border-bad/50",
        className,
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none focus-visible:underline"
      >
        <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[calc(var(--r-item)-2px)] bg-surface-sunken text-ink-muted glass:rounded-xl minimal:size-6 minimal:bg-transparent [&_svg]:size-4">
          {thumbnail ? <img src={thumbnail} alt="" className="size-full object-cover" /> : <Icon />}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-xs font-medium text-ink">{name}</span>
          <span className={cn("truncate text-[11px] text-ink-muted", error && "text-bad")}>
            {error ??
              (uploading ? `Uploading ${Math.round(progress)}%` : size != null ? formatBytes(size) : kind)}
          </span>
        </span>
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
          className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-ink text-surface opacity-0 transition-opacity group-focus-within/attachment:opacity-100 group-hover/attachment:opacity-100 glass:bg-ink/70 [&_svg]:size-2.5"
        >
          <X strokeWidth={3} />
        </button>
      )}
      {uploading && (
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent transition-transform duration-300"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      )}
    </div>
  );
}

export function AttachmentList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap gap-2", className)}>{children}</div>;
}
