import { type DragEvent, useEffect, useRef, useState } from "react";
import { FolderOpen, Plus } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { guessKind, guessMine, KIND_LABEL, type Paper, papers } from "@/lib/papers";
import { cn } from "@/lib/utils";

/** Drop a PDF or TeX, paste any link, or scan the divisor-wave-papers clone. */
export function AddPaperDialog({
  open,
  onOpenChange,
  defaultMine,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMine: boolean;
  onAdded: (paper?: Paper) => void;
}) {
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [mine, setMine] = useState(defaultMine);
  const [mineTouched, setMineTouched] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [ownRepo, setOwnRepo] = useState("");
  const [ownFound, setOwnFound] = useState<boolean | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const kind = file ? null : guessKind(link);

  useEffect(() => {
    if (!open) return;
    setLink("");
    setTitle("");
    setFile(null);
    setMine(defaultMine);
    setMineTouched(false);
    papers.config().then(
      (c) => {
        setOwnRepo(c.own_repo);
        setOwnFound(c.own_repo_found);
      },
      () => setOwnFound(null),
    );
  }, [open, defaultMine]);

  useEffect(() => {
    if (!mineTouched) setMine(guessMine(link, defaultMine));
  }, [link, mineTouched, defaultMine]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) setFile(f);
    else {
      const text = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
      if (text) setLink(text.trim());
    }
  };

  const done = (p: Paper) => {
    if (p.fetch_error) toast("Added with a problem", { description: p.fetch_error });
    else if (p.sync_error) toast("Saved on this machine only", { description: p.sync_error });
    else toast.success(`Added ${p.title || p.id}`);
    onAdded(p);
    onOpenChange(false);
  };

  const submit = async () => {
    setBusy("add");
    try {
      if (file) done(await papers.upload(file, { mine, title }));
      else if (link.trim()) done(await papers.add({ link: link.trim(), title: title || undefined, mine }));
    } catch (e) {
      toast.error("Couldn't add it", { description: String(e) });
    } finally {
      setBusy(null);
    }
  };

  const scan = async () => {
    setBusy("scan");
    try {
      if (ownRepo) {
        const c = await papers.setOwnRepo(ownRepo);
        setOwnFound(c.own_repo_found);
      }
      const res = await papers.scanOwn();
      const n = res.updated.length;
      toast.success(n ? `Updated ${n} of your papers` : "Your papers are up to date", {
        description:
          res.sync_error ??
          (res.skipped.length ? `${res.skipped.length} belong to another machine` : undefined),
      });
      onAdded();
      onOpenChange(false);
    } catch (e) {
      toast.error("Couldn't scan your papers", { description: String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Add a paper</DialogTitle>
            <DialogDescription>
              PDFs up to 20 MB sync to tester through the lab repo. arXiv PDFs and sources are cached on each
              machine.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => picker.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
              className={cn(
                "flex flex-col items-center gap-1 rounded-surface border border-dashed px-4 py-6 text-sm text-ink-muted transition-colors",
                drag && "border-accent bg-accent/5 text-ink",
              )}
            >
              {file ? (
                <span className="text-ink">
                  {file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB)
                </span>
              ) : (
                <>
                  <span className="text-ink">Drop a PDF or .tex here</span>
                  <span>or click to choose one</span>
                </>
              )}
            </button>
            <input
              ref={picker}
              type="file"
              accept=".pdf,.tex,application/pdf"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <Field>
              <FieldLabel>Or a link</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  value={link}
                  disabled={!!file}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="arXiv id or URL, MIT/DSpace page, github.com/owner/repo, oeis.org/A000292"
                />
                {kind && <Badge>{KIND_LABEL[kind]}</Badge>}
              </div>
            </Field>
            <Field>
              <FieldLabel>Title</FieldLabel>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="From the paper if blank"
              />
            </Field>
            <Switch
              checked={mine}
              onCheckedChange={(v) => {
                setMine(v);
                setMineTouched(true);
              }}
            >
              My work (formulas from it go in as mine, not paper)
            </Switch>
            <div className="flex flex-col gap-2 rounded-surface border p-3">
              <Field>
                <FieldLabel>My papers clone</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input value={ownRepo} onChange={(e) => setOwnRepo(e.target.value)} />
                  <Button variant="secondary" onClick={scan} disabled={!!busy}>
                    {busy === "scan" ? <Spinner size="sm" /> : <FolderOpen />} Scan my papers
                  </Button>
                </div>
                <FieldDescription>
                  {ownFound === false
                    ? "No papers/ folder there yet."
                    : "Every papers/*/paper.tex in divisor-wave-papers, with its built PDF."}
                </FieldDescription>
              </Field>
            </div>
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button type="submit" disabled={!!busy || (!file && !link.trim())}>
              {busy === "add" ? <Spinner size="sm" /> : <Plus />} Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
