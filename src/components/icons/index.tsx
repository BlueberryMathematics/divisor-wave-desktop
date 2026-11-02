import { type ComponentType, type CSSProperties, createContext, type ReactNode, useContext } from "react";
import { useSettings } from "@/stores/settings";
import iconify from "./iconify-sets.json";
import { ICONOIR, type IconName, LUCIDE, PHOSPHOR, TABLER } from "./table";

/**
 * Every icon in the app comes from here, by a semantic name (the Lucide name it started with),
 * so Settings can swap the whole set at once. Import as you would from lucide-react:
 * `import { Check } from "@/components/icons"`. To add an icon, add a row to ./table.ts and a
 * word list in scripts/gen-icon-sets.mjs, then `npm run icons`.
 */
export const ICON_SETS = [
  { id: "lucide", name: "Lucide", description: "Clean 2px strokes. The default." },
  { id: "phosphor", name: "Phosphor", description: "Friendly and slightly rounder." },
  { id: "phosphor-duotone", name: "Phosphor Duotone", description: "Two tones, with a soft fill." },
  { id: "phosphor-bold", name: "Phosphor Bold", description: "Heavy strokes that read at a glance." },
  { id: "phosphor-fill", name: "Phosphor Fill", description: "Solid shapes, no outlines." },
  { id: "tabler", name: "Tabler", description: "Crisp strokes, a little more detail." },
  { id: "iconoir", name: "Iconoir", description: "Light and airy, thinner lines." },
  { id: "solar", name: "Solar Duotone", description: "Chunky filled shapes with a soft second tone." },
  { id: "huge", name: "Hugeicons", description: "Soft, rounded strokes with generous curves." },
  { id: "mingcute", name: "MingCute", description: "Cute and bouncy, rounded ends everywhere." },
  { id: "material", name: "Material Rounded", description: "Google's filled symbols, rounded corners." },
  { id: "fluent", name: "Fluent", description: "Microsoft's thin, precise system icons." },
  { id: "pixel", name: "Pixel", description: "8-bit, drawn on a pixel grid." },
] as const;
export type IconSetId = (typeof ICON_SETS)[number]["id"];
export const DEFAULT_ICON_SET: IconSetId = "lucide";

export interface IconProps {
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  size?: number;
  "aria-hidden"?: boolean;
  "aria-label"?: string;
}
export type IconComponent = ComponentType<IconProps>;
// The libraries type their props differently; render() maps ours onto each.
type AnyIcon = ComponentType<Record<string, unknown>>;
// set -> icon -> [viewBox, svg body]
const ICONIFY = iconify as unknown as Record<
  "solar" | "huge" | "mingcute" | "material" | "fluent" | "pixel",
  Record<IconName, [string, string]>
>;

// Each library names its props a little differently; this keeps the call sites identical.
function render(set: IconSetId, name: IconName, { size = 24, strokeWidth, ...rest }: IconProps) {
  const common = { ...rest, "aria-hidden": rest["aria-hidden"] ?? !rest["aria-label"] };
  switch (set) {
    case "phosphor":
    case "phosphor-duotone":
    case "phosphor-bold":
    case "phosphor-fill": {
      const P = PHOSPHOR[name] as AnyIcon;
      const weight = set === "phosphor" ? "regular" : set.slice("phosphor-".length);
      return <P {...common} size={size} weight={weight} />;
    }
    case "solar":
    case "huge":
    case "mingcute":
    case "material":
    case "fluent":
    case "pixel": {
      // Glyph bodies from Iconify, pulled in by scripts/gen-icon-sets.mjs; they draw in currentColor.
      const [viewBox, body] = ICONIFY[set][name];
      return (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={viewBox}
          width={size}
          height={size}
          shapeRendering={set === "pixel" ? "crispEdges" : undefined}
          {...common}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted, generated from npm packages at build time
          dangerouslySetInnerHTML={{ __html: body }}
        />
      );
    }
    case "tabler": {
      const T = TABLER[name] as AnyIcon;
      return <T {...common} size={size} stroke={strokeWidth ?? 1.75} />;
    }
    case "iconoir": {
      const I = ICONOIR[name] as AnyIcon;
      return <I {...common} width={size} height={size} strokeWidth={strokeWidth ?? 1.6} />;
    }
    default: {
      const L = LUCIDE[name] as AnyIcon;
      return <L {...common} size={size} strokeWidth={strokeWidth} />;
    }
  }
}

const ScopeContext = createContext<IconSetId | null>(null);

/** Renders its children's icons in `setId` instead of the user's set (previews, a brand area). */
export function IconSetScope({ setId, children }: { setId: IconSetId; children: ReactNode }) {
  return <ScopeContext.Provider value={setId}>{children}</ScopeContext.Provider>;
}

function make(name: IconName): IconComponent {
  // biome-ignore lint/correctness/noComponentHookFactories: called once per icon at module load, never during render
  function Icon(props: IconProps) {
    const scoped = useContext(ScopeContext);
    const chosen = useSettings((s) => s.iconSet);
    return render(scoped ?? chosen, name, props);
  }
  Icon.displayName = `Icon(${name})`;
  return Icon;
}

export const Activity = make("Activity");
export const AlertTriangle = make("AlertTriangle");
export const AlignCenter = make("AlignCenter");
export const AlignLeft = make("AlignLeft");
export const AlignRight = make("AlignRight");
export const Archive = make("Archive");
export const ArrowDown = make("ArrowDown");
export const ArrowUp = make("ArrowUp");
export const Ban = make("Ban");
export const Bell = make("Bell");
export const Bold = make("Bold");
export const Bot = make("Bot");
export const Brain = make("Brain");
export const Bug = make("Bug");
export const Check = make("Check");
export const CheckCircle2 = make("CheckCircle2");
export const ChevronDown = make("ChevronDown");
export const ChevronLeft = make("ChevronLeft");
export const ChevronRight = make("ChevronRight");
export const ChevronsUpDown = make("ChevronsUpDown");
export const Code2 = make("Code2");
export const Copy = make("Copy");
export const Download = make("Download");
export const Eye = make("Eye");
export const File = make("File");
export const FileCode = make("FileCode");
export const FileSearch = make("FileSearch");
export const FileText = make("FileText");
export const FolderOpen = make("FolderOpen");
export const FolderPlus = make("FolderPlus");
export const Gauge = make("Gauge");
export const Globe = make("Globe");
export const ImageIcon = make("ImageIcon");
export const Inbox = make("Inbox");
export const Info = make("Info");
export const Italic = make("Italic");
export const KeyRound = make("KeyRound");
export const LayoutDashboard = make("LayoutDashboard");
export const Lightbulb = make("Lightbulb");
export const MessageSquare = make("MessageSquare");
export const Minus = make("Minus");
export const Monitor = make("Monitor");
export const Moon = make("Moon");
export const MoreHorizontal = make("MoreHorizontal");
export const NotebookPen = make("NotebookPen");
export const Paintbrush = make("Paintbrush");
export const Palette = make("Palette");
export const PanelLeft = make("PanelLeft");
export const PanelRight = make("PanelRight");
export const Paperclip = make("Paperclip");
export const Pencil = make("Pencil");
export const Pin = make("Pin");
export const Play = make("Play");
export const Plus = make("Plus");
export const Redo2 = make("Redo2");
export const Undo2 = make("Undo2");
export const RotateCcw = make("RotateCcw");
export const RotateCw = make("RotateCw");
export const Search = make("Search");
export const SearchX = make("SearchX");
export const Send = make("Send");
export const Settings = make("Settings");
export const Settings2 = make("Settings2");
export const Shapes = make("Shapes");
export const Share2 = make("Share2");
export const ShieldQuestion = make("ShieldQuestion");
export const Sparkle = make("Sparkle");
export const Sparkles = make("Sparkles");
export const Square = make("Square");
export const SquareTerminal = make("SquareTerminal");
export const Star = make("Star");
export const Sun = make("Sun");
export const ThumbsUp = make("ThumbsUp");
export const Trash2 = make("Trash2");
export const Underline = make("Underline");
export const User = make("User");
export const WrapText = make("WrapText");
export const Wrench = make("Wrench");
export const X = make("X");
export const XCircle = make("XCircle");

/** Compatibility with code written against lucide-react. */
export type LucideIcon = IconComponent;
